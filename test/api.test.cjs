'use strict';
// Run with: node --test test/
const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const config=require('../shop-config.json');

function memoryStore(initial={}){
 const stock={...initial},orders=new Map(),uploads=new Map();let seq=0;
 return {
  stock:async()=>({...stock}),
  async reserve(pieces){
   const short=Object.entries(pieces).filter(([f,n])=>(stock[f]||0)<n).map(([f])=>f);
   if(!short.length)for(const [f,n] of Object.entries(pieces))stock[f]-=n;
   return short;
  },
  async setStock(v){Object.assign(stock,v);},
  async addStock(v){for(const [f,d] of Object.entries(v))stock[f]=(stock[f]||0)+d;},
  claim:async id=>uploads.get(id)??null,
  nextNumber:async()=>++seq,
  async saveOrder(o){orders.set(o.number,structuredClone(o));uploads.set(o.uploadId,o.number);},
  getOrder:async n=>structuredClone(orders.get(n)??null),
  _stock:stock,
 };
}
function memoryBlobs(){
 const files=new Map();
 return {
  async put(path,bytes){files.set(path,Buffer.from(bytes));},
  async get(path){
   const bytes=files.get(path);
   if(!bytes)return null;
   return {statusCode:200,blob:{size:bytes.length},stream:Readable.toWeb(Readable.from([bytes]))};
  },
  files,
 };
}
function request(method,url,{body,headers={}}={}){
 const raw=body===undefined?[]:[Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body))];
 const req=Readable.from(raw);
 Object.assign(req,{method,url,headers:{host:'lab.test',...headers}});
 return req;
}
function call(handler,req){
 return new Promise(resolve=>{
  const res={headers:{},status:0,setHeader(k,v){this.headers[k]=v;},writeHead(s,h){this.status=s;Object.assign(this.headers,h||{});},
   end(data){const text=Buffer.isBuffer(data)?data:String(data??'');let json;try{json=JSON.parse(text);}catch{}resolve({status:this.status,headers:this.headers,body:text,json});}};
  handler(req,res);
 });
}
const env={ADMIN_PASSWORD:'secret',BLOB_READ_WRITE_TOKEN:'x'};
const id='0f8c2a7e-1b2c-4d5e-8f90-123456789abc';
const preview=Buffer.from('preview-bytes');
function orderBody(overrides={}){
 return {id,name:'Ana',phone:'+1 305 555 0100',note:'',files:[{name:'Design-1-preview.jpg',size:preview.length}],
  lines:[{color:'taupe',palette:'berry',title:'Berry Bloom palette',qty:2,pieces:{'37:0':1,'1:0':1},names:{'37:0':'Burgundy heart','1:0':'Unstoppable'},addons:{}}],...overrides};
}
async function upload(handler){
 const r=await call(handler,request('PUT','/api/order?id='+id+'&file=0&part=0',{body:preview,headers:{'content-type':'application/octet-stream'}}));
 assert.equal(r.status,200);
}

test('stock lists the shared counts',async()=>{
 const handler=require('../api/stock.js').createHandler({store:memoryStore({'1:0':3})});
 const r=await call(handler,request('GET','/api/stock'));
 assert.equal(r.status,200);assert.deepEqual(r.json.stock,{'1:0':3});
});

test('an order takes stock for every tumbler, gets a number and a private link',async()=>{
 const store=memoryStore({'37:0':2,'1:0':5}),storage=memoryBlobs();
 const handler=require('../api/order.js').createHandler({env,store,storage});
 await upload(handler);
 const r=await call(handler,request('POST','/api/order',{body:orderBody(),headers:{'content-type':'application/json'}}));
 assert.equal(r.status,200,r.body);
 assert.equal(r.json.number,1);
 assert.match(r.json.link,/^https:\/\/lab\.test\/api\/order-view\?n=1&k=/);
 assert.deepEqual(store._stock,{'37:0':0,'1:0':3});
 const expected=config.prices.tumbler===null?null:config.prices.tumbler*2;
 assert.equal(r.json.total,expected);
 // A retry of the same upload returns the same order and takes nothing more.
 const again=await call(handler,request('POST','/api/order',{body:orderBody(),headers:{'content-type':'application/json'}}));
 assert.equal(again.json.number,1);assert.deepEqual(store._stock,{'37:0':0,'1:0':3});
});

test('an order is refused, and takes nothing, when a sticker runs out',async()=>{
 const store=memoryStore({'37:0':1,'1:0':5}),storage=memoryBlobs();
 const handler=require('../api/order.js').createHandler({env,store,storage});
 await upload(handler);
 const r=await call(handler,request('POST','/api/order',{body:orderBody(),headers:{'content-type':'application/json'}}));
 assert.equal(r.status,409);assert.match(r.json.error,/Burgundy heart/);
 assert.deepEqual(store._stock,{'37:0':1,'1:0':5});
});

test('orders need a name, a WhatsApp number and uploaded previews',async()=>{
 const handler=require('../api/order.js').createHandler({env,store:memoryStore({'37:0':9,'1:0':9}),storage:memoryBlobs()});
 const post=body=>call(handler,request('POST','/api/order',{body,headers:{'content-type':'application/json'}}));
 assert.equal((await post(orderBody({name:''}))).status,400);
 assert.equal((await post(orderBody({phone:'abc'}))).status,400);
 assert.equal((await post(orderBody())).status,409);
 const cross=await call(handler,request('POST','/api/order',{body:orderBody(),headers:{'content-type':'application/json',origin:'https://evil.test'}}));
 assert.equal(cross.status,403);
});

test('the order page and its files need the private token',async()=>{
 const store=memoryStore({'37:0':2,'1:0':2}),storage=memoryBlobs();
 const order=require('../api/order.js').createHandler({env,store,storage});
 await upload(order);
 const placed=await call(order,request('POST','/api/order',{body:orderBody(),headers:{'content-type':'application/json'}}));
 const view=require('../api/order-view.js').createHandler({env,store,storage});
 const query=new URL(placed.json.link).search;
 const page=await call(view,request('GET','/api/order-view'+query));
 assert.equal(page.status,200);assert.match(page.body,/Order #0001/);assert.match(page.body,/Burgundy heart/);assert.match(page.body,/Ana/);
 const file=await call(view,request('GET','/api/order-view'+query+'&file=0'));
 assert.equal(file.status,200);assert.equal(Buffer.from(file.body).toString(),'preview-bytes');
 assert.equal((await call(view,request('GET','/api/order-view?n=1&k=wrong'))).status,404);
});

test('the stock panel needs the password and validates changes',async()=>{
 const store=memoryStore({'1:0':1});
 const handler=require('../api/admin-stock.js').createHandler({env,store});
 const auth={authorization:'Bearer secret','content-type':'application/json'};
 assert.equal((await call(handler,request('GET','/api/admin-stock'))).status,401);
 assert.equal((await call(handler,request('GET','/api/admin-stock',{headers:{authorization:'Bearer nope'}}))).status,401);
 const set=await call(handler,request('POST','/api/admin-stock',{body:{set:{'84:2':4},add:{'1:0':2}},headers:auth}));
 assert.equal(set.status,200);assert.deepEqual(set.json.stock,{'1:0':3,'84:2':4});
 assert.equal((await call(handler,request('POST','/api/admin-stock',{body:{set:{'1:0':-1}},headers:auth}))).status,400);
});

test('without Redis, stock and orders are kept in the Blob store',async()=>{
 const storage=memoryBlobs(),blobEnv={ADMIN_PASSWORD:'secret',BLOB_READ_WRITE_TOKEN:'x'};
 const admin=require('../api/admin-stock.js').createHandler({env:blobEnv,storage});
 const auth={authorization:'Bearer secret','content-type':'application/json'};
 const set=await call(admin,request('POST','/api/admin-stock',{body:{set:{'37:0':2,'1:0':2}},headers:auth}));
 assert.equal(set.status,200);assert.deepEqual(set.json.stock,{'37:0':2,'1:0':2});
 const order=require('../api/order.js').createHandler({env:blobEnv,storage});
 await upload(order);
 const placed=await call(order,request('POST','/api/order',{body:orderBody(),headers:{'content-type':'application/json'}}));
 assert.equal(placed.status,200,placed.body);assert.equal(placed.json.number,1);
 const stock=require('../api/stock.js').createHandler({env:blobEnv,storage});
 assert.deepEqual((await call(stock,request('GET','/api/stock'))).json.stock,{'37:0':0,'1:0':0});
 const again=await call(order,request('POST','/api/order',{body:orderBody(),headers:{'content-type':'application/json'}}));
 assert.equal(again.json.number,1);
 const view=require('../api/order-view.js').createHandler({env:blobEnv,storage});
 const page=await call(view,request('GET','/api/order-view'+new URL(placed.json.link).search));
 assert.equal(page.status,200);assert.match(page.body,/Order #0001/);
 // A second, different order finds the stickers gone.
 const other=orderBody({id:'1f8c2a7e-1b2c-4d5e-8f90-123456789abc'});
 await call(order,request('PUT','/api/order?id='+other.id+'&file=0&part=0',{body:preview,headers:{'content-type':'application/octet-stream'}}));
 assert.equal((await call(order,request('POST','/api/order',{body:other,headers:{'content-type':'application/json'}}))).status,409);
});
