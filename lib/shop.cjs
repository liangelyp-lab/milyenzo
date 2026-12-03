'use strict';
// Shared server helpers: shop settings, request parsing, and the Redis-backed stock and order store.
const crypto=require('node:crypto');
const config=require('../shop-config.json');

const stockField=/^\d{1,4}:\d{1,2}$/;
const addonKinds=['illustration','strip','polaroid'];

function reply(res,status,body,headers={}){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});
 res.end(JSON.stringify(body));
}
async function readBytes(req,limit){
 const chunks=[];let size=0;
 for await(const chunk of req){
  size+=chunk.length;
  if(size>limit)throw Error('Request too large');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks);
}
async function readJson(req,limit=65536){
 if(req.body!==undefined)return typeof req.body==='string'?JSON.parse(req.body):req.body;
 return JSON.parse((await readBytes(req,limit)).toString('utf8'));
}
function sameOrigin(req){
 if(!req.headers.origin)return true;
 try{return new URL(req.headers.origin).host===req.headers.host;}catch{return false;}
}
function price(key){
 const value=config.prices?.[key];
 return Number.isFinite(value)&&value>=0?value:null;
}
// Price of one tumbler with its photo add-ons, or null while prices are not set.
function linePrice(addons,pack=null){
 const base=price('tumbler');
 if(base===null)return null;
 let total=base;
 if(pack){const each=price('pack'+pack);if(each===null)return null;total+=each;}
 for(const kind of addonKinds){
  const count=addons?.[kind]||0;
  if(!count)continue;
  const each=price(kind);
  if(each===null)return null;
  total+=each*count;
 }
 return Math.round(total*100)/100;
}
function safeEqual(a,b){
 const x=Buffer.from(String(a)),y=Buffer.from(String(b));
 return x.length===y.length&&crypto.timingSafeEqual(x,y);
}

// Checks every field and only then takes the pieces, so an order never takes part of its stock.
const reserveScript=`
local short={}
for i=1,#ARGV,2 do
 local have=tonumber(redis.call('HGET',KEYS[1],ARGV[i]) or '0')
 if have<tonumber(ARGV[i+1]) then table.insert(short,ARGV[i]) end
end
if #short>0 then return short end
for i=1,#ARGV,2 do redis.call('HINCRBY',KEYS[1],ARGV[i],-tonumber(ARGV[i+1])) end
return {}
`;

function redisStore({env=process.env,transport=globalThis.fetch}={}){
 const url=(env.KV_REST_API_URL||env.UPSTASH_REDIS_REST_URL||'').trim().replace(/\/$/,'');
 const token=(env.KV_REST_API_TOKEN||env.UPSTASH_REDIS_REST_TOKEN||'').trim();
 if(!url||!token)return null;
 async function call(args){
  const response=await transport(url,{
   method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(args.map(String)),signal:AbortSignal.timeout(10000)
  });
  const payload=await response.json().catch(()=>null);
  if(!response.ok||!payload||payload.error)throw Error(payload?.error||'Store unavailable');
  return payload.result;
 }
 const toStock=list=>{
  const stock={};
  for(let i=0;i<(list||[]).length;i+=2)if(stockField.test(list[i]))stock[list[i]]=Number(list[i+1])||0;
  return stock;
 };
 return {
  async stock(){return toStock(await call(['HGETALL','stock']));},
  async reserve(pieces){
   const args=Object.entries(pieces).flat();
   const short=await call(['EVAL',reserveScript,1,'stock',...args]);
   return Array.isArray(short)?short:[];
  },
  async setStock(values){
   const args=Object.entries(values).flat();
   if(args.length)await call(['HSET','stock',...args]);
  },
  async addStock(values){
   for(const [field,delta] of Object.entries(values))await call(['HINCRBY','stock',field,delta]);
  },
  async claim(uploadId){
   // Returns the order number already created for this upload, if any, so a retry never orders twice.
   const existing=await call(['GET','order:upload:'+uploadId]);
   return existing?Number(existing):null;
  },
  async nextNumber(){return Number(await call(['INCR','order:seq']));},
  async saveOrder(order){
   await call(['SET','order:'+order.number,JSON.stringify(order)]);
   await call(['SET','order:upload:'+order.uploadId,order.number]);
  },
  async getOrder(number){
   const raw=await call(['GET','order:'+number]);
   return raw?JSON.parse(raw):null;
  },
 };
}

// Stock and orders kept as small private JSON files in the Vercel Blob store the Lab already uses.
// Two orders in the very same moment could both take the last copy; for a small shop that risk is accepted.
function blobStore(blobs){
 const base='milyenzo-data/';
 async function read(path){
  const blob=await blobs.get(base+path,{access:'private',useCache:false});
  if(blob?.statusCode!==200||!blob.stream)return null;
  return JSON.parse(Buffer.from(await new Response(blob.stream).arrayBuffer()).toString('utf8'));
 }
 const write=(path,value)=>blobs.put(base+path,JSON.stringify(value),{
  access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json'
 });
 const stock=async()=>{
  const saved=await read('stock.json')||{},clean={};
  for(const [field,n] of Object.entries(saved))if(stockField.test(field)&&Number.isInteger(n))clean[field]=n;
  return clean;
 };
 return {
  stock,
  async reserve(pieces){
   const current=await stock();
   const short=Object.entries(pieces).filter(([field,n])=>(current[field]||0)<n).map(([field])=>field);
   if(short.length)return short;
   for(const [field,n] of Object.entries(pieces))current[field]-=n;
   await write('stock.json',current);
   return [];
  },
  async setStock(values){await write('stock.json',{...await stock(),...values});},
  async addStock(values){
   const current=await stock();
   for(const [field,delta] of Object.entries(values))current[field]=Math.max(0,(current[field]||0)+delta);
   await write('stock.json',current);
  },
  async claim(uploadId){return (await read('uploads/'+uploadId+'.json'))?.number??null;},
  async nextNumber(){
   const next=((await read('sequence.json'))?.last||0)+1;
   await write('sequence.json',{last:next});
   return next;
  },
  async saveOrder(order){
   await write('orders/'+order.number+'.json',order);
   await write('uploads/'+order.uploadId+'.json',{number:order.number});
  },
  getOrder:number=>read('orders/'+number+'.json'),
 };
}
// Uses Upstash Redis when it is connected, otherwise the Blob store.
async function openStore({env=process.env,storage}={}){
 const redis=redisStore({env});
 if(redis)return redis;
 if(storage)return blobStore(storage);
 if(env.BLOB_READ_WRITE_TOKEN||env.BLOB_STORE_ID)return blobStore(await import('@vercel/blob'));
 return null;
}

module.exports={blobStore,openStore,config,stockField,addonKinds,reply,readBytes,readJson,sameOrigin,price,linePrice,safeEqual,redisStore,reserveScript};
