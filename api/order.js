'use strict';
// Receives a tumbler order: design previews and original photos arrive first in chunks (PUT),
// then the order itself (POST) takes the stickers from shared stock and gets an order number.
const crypto=require('node:crypto');
const {reply,readBytes,readJson,sameOrigin,openStore,linePrice,stockField,addonKinds,config}=require('../lib/shop.cjs');

const chunkBytes=3*1024*1024;
const maxOrderBytes=24*1024*1024;
const maxAttachments=36;
const maxFileBytes=12*1024*1024;
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const attachmentName=/^[a-z0-9_-]{1,110}\.(jpg|png|webp|avif|heic|heif)$/i;
const colors=new Set(['taupe','sage','black','white']);
const phonePattern=/^\+?[\d\s().-]{7,25}$/;

const blobPath=(id,file,part)=>'milyenzo-orders/'+id+'/'+file+'/'+part+'.bin';
const text=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():null;
const isRecord=value=>value&&typeof value==='object'&&!Array.isArray(value);

function validFiles(files){
 return Array.isArray(files)&&files.length>0&&files.length<=maxAttachments&&
  files.every(file=>typeof file?.name==='string'&&attachmentName.test(file.name)&&
   Number.isInteger(file.size)&&file.size>0&&file.size<=maxFileBytes)&&
  files.reduce((total,file)=>total+file.size,0)<=maxOrderBytes;
}
function cleanLine(line){
 if(!isRecord(line)||!colors.has(line.color)||!Number.isInteger(line.qty)||line.qty<1||line.qty>99)return null;
 const palette=text(line.palette??'',20),title=text(line.title??'',160);
 if(palette===null||title===null||!isRecord(line.pieces)||!isRecord(line.addons??{})||!isRecord(line.names??{}))return null;
 const pieces={},names={},addons={};
 for(const [field,count] of Object.entries(line.pieces)){
  if(!stockField.test(field)||!Number.isInteger(count)||count<1||count>60)return null;
  pieces[field]=count;
  const name=text(line.names?.[field]??'',80);if(name===null)return null;names[field]=name;
 }
 if(Object.keys(pieces).length>120)return null;
 for(const [kind,count] of Object.entries(line.addons??{})){
  if(!addonKinds.includes(kind)||!Number.isInteger(count)||count<0||count>20)return null;
  if(count)addons[kind]=count;
 }
 const packs=Array.isArray(config.packs)?config.packs:[];
 if(line.pack!=null&&!packs.includes(line.pack))return null;
 return {color:line.color,palette,title,qty:line.qty,pack:line.pack??null,pieces,names,addons};
}
function orderLink(req,number,token){
 const host=req.headers['x-forwarded-host']||req.headers.host;
 return 'https://'+host+'/api/order-view?n='+number+'&k='+token;
}

function createHandler({env=process.env,store,storage}={}){
 return async function order(req,res){
  if(req.method!=='PUT'&&req.method!=='POST'){res.setHeader('Allow','PUT, POST');return reply(res,405,{error:'Method not allowed.'});}
  if(!sameOrigin(req))return reply(res,403,{error:'Open the order form from the Lab.'});
  if(!storage&&!env.BLOB_READ_WRITE_TOKEN&&!env.BLOB_STORE_ID)return reply(res,503,{error:'Orders are not configured yet.'});
  try{
   const blobs=storage||await import('@vercel/blob');
   const db=store||await openStore({env,storage:blobs});
   if(!db)return reply(res,503,{error:'Orders are not configured yet.'});
   const url=new URL(req.url,'http://lab.local');
   if(req.method==='PUT'){
    const {id,file,part}=Object.fromEntries(url.searchParams);
    if(!idPattern.test(id||'')||!/^\d{1,2}$/.test(file||'')||+file>=maxAttachments||
     !/^[0-3]$/.test(part||'')||req.headers['content-type']!=='application/octet-stream'){
     return reply(res,400,{error:'Invalid attachment.'});
    }
    let bytes;
    try{bytes=await readBytes(req,chunkBytes);}catch{return reply(res,413,{error:'Attachment is too large.'});}
    if(!bytes.length)return reply(res,400,{error:'Attachment is empty.'});
    await blobs.put(blobPath(id,+file,+part),bytes,{access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/octet-stream'});
    return reply(res,200,{uploaded:true});
   }
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reply(res,415,{error:'Unsupported order format.'});
   let body;
   try{body=await readJson(req);}catch{return reply(res,400,{error:'Invalid order.'});}
   const name=text(body?.name,80),phone=text(body?.phone,25),note=text(body?.note??'',300);
   const lines=Array.isArray(body?.lines)&&body.lines.length>=1&&body.lines.length<=12?body.lines.map(cleanLine):[null];
   if(typeof body?.id!=='string'||!idPattern.test(body.id))return reply(res,400,{error:'Invalid order.'});
   if(!name)return reply(res,400,{error:'Add your name.'});
   if(!phone||!phonePattern.test(phone))return reply(res,400,{error:'Add a WhatsApp number with country code.'});
   if(note===null||lines.includes(null)||!validFiles(body.files)||body.files.length<lines.length){
    return reply(res,400,{error:'Check your order and try again.'});
   }
   const {id,files}=body;
   const previous=await db.claim(id);
   if(previous){
    const saved=await db.getOrder(previous);
    if(saved)return reply(res,200,{number:saved.number,link:orderLink(req,saved.number,saved.token),total:saved.total});
   }
   const stored=[];
   for(const [index,file] of files.entries()){
    const parts=[];
    for(let start=0;start<file.size;start+=chunkBytes){
     const path=blobPath(id,index,start/chunkBytes);
     const blob=await blobs.get(path,{access:'private',useCache:false});
     await blob?.stream?.cancel?.().catch?.(()=>{});
     if(blob?.statusCode!==200||blob.blob?.size!==Math.min(chunkBytes,file.size-start)){
      return reply(res,409,{error:'Some attachments are missing. Please send the order again.'});
     }
     parts.push(path);
    }
    stored.push({name:file.name,size:file.size,parts});
   }
   const needed={};
   for(const line of lines)for(const [field,count] of Object.entries(line.pieces))needed[field]=(needed[field]||0)+count*line.qty;
   const short=Object.keys(needed).length?await db.reserve(needed):[];
   if(short.length){
    const names=short.map(field=>lines.find(line=>line.names[field])?.names[field]||field);
    return reply(res,409,{error:'Some stickers just ran out: '+names.join(', ')+'. Remove them and send the order again.',short});
   }
   const prices=lines.map(line=>linePrice(line.addons,line.pack));
   const total=prices.includes(null)?null:Math.round(lines.reduce((sum,line,i)=>sum+prices[i]*line.qty,0)*100)/100;
   const number=await db.nextNumber(),token=crypto.randomBytes(18).toString('base64url');
   const saved={number,token,uploadId:id,createdAt:new Date().toISOString(),name,phone,note,
    lines:lines.map((line,i)=>({...line,unitPrice:prices[i]})),total,files:stored};
   await db.saveOrder(saved);
   return reply(res,200,{number,link:orderLink(req,number,token),total});
  }catch{
   return reply(res,502,{error:'The order could not be sent. Your cart is ready to retry.'});
  }
 };
}
module.exports=createHandler();
module.exports.createHandler=createHandler;
