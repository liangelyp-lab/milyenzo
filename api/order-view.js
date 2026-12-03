'use strict';
// Private page for the studio: opened from the link in the customer's WhatsApp message.
const {reply,openStore,safeEqual,config}=require('../lib/shop.cjs');

const colorNames={taupe:'Taupe',sage:'Sage',black:'Black',white:'Ivory'};
const addonNames={illustration:'Photo illustration',strip:'Polaroid strip',polaroid:'Polaroid'};
const types={jpg:'image/jpeg',png:'image/png',webp:'image/webp',avif:'image/avif',heic:'image/heic',heif:'image/heif'};
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const orderNo=n=>'#'+String(n).padStart(4,'0');
const money=value=>value===null||value===undefined?'to confirm':new Intl.NumberFormat('en-US',{style:'currency',currency:config.currency||'USD'}).format(value);

function page(order,query){
 const fileUrl=i=>'?'+new URLSearchParams({n:String(order.number),k:query.k,file:String(i)});
 const lines=order.lines.map((line,i)=>{
  const pieces=Object.entries(line.pieces).map(([field,count])=>'<li>'+escape(line.names[field]||field)+(count>1?' × '+count:'')+'</li>').join('');
  const addons=Object.entries(line.addons).map(([kind,count])=>escape(count+' × '+(addonNames[kind]||kind))).join(' · ');
  return '<section><h2>Design '+(i+1)+' · '+escape(colorNames[line.color]||line.color)+(line.title?' · '+escape(line.title):'')+'</h2>'+
   '<p>'+line.qty+' '+(line.qty===1?'tumbler':'tumblers')+(line.pack?' · '+line.pack+'-sticker pack':'')+' · '+money(line.unitPrice)+' each'+(addons?' · '+addons:'')+'</p>'+
   (pieces?'<details><summary>Stickers from stock</summary><ul>'+pieces+'</ul></details>':'')+'</section>';
 }).join('');
 const files=order.files.map((file,i)=>/\.jpg$/i.test(file.name)&&/preview/i.test(file.name)
  ?'<figure><img src="'+fileUrl(i)+'" alt="'+escape(file.name)+'"><figcaption>'+escape(file.name)+'</figcaption></figure>'
  :'<p><a href="'+fileUrl(i)+'" download="'+escape(file.name)+'">Download '+escape(file.name)+'</a></p>').join('');
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<meta name="robots" content="noindex"><title>Order '+orderNo(order.number)+' · milyenzo_ lab</title><style>'+
  'body{font-family:system-ui,sans-serif;max-width:860px;margin:0 auto;padding:20px;color:#2c2138;background:#fcfafd}'+
  'h1{margin:0 0 4px}section{border-top:1px solid #e1d5eb;padding:10px 0}h2{font-size:18px;margin:6px 0}'+
  'dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px}dt{color:#64546f}dd{margin:0;font-weight:600}'+
  'img{max-width:100%;border:1px solid #e1d5eb;border-radius:10px}figure{margin:14px 0}figcaption{font-size:12px;color:#64546f}'+
  '</style></head><body><h1>Order '+orderNo(order.number)+'</h1><p>'+escape(new Date(order.createdAt).toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}))+' UTC</p>'+
  '<dl><dt>Name</dt><dd>'+escape(order.name)+'</dd><dt>Phone</dt><dd>'+escape(order.phone)+'</dd>'+
  '<dt>Total</dt><dd>'+money(order.total)+'</dd>'+(order.note?'<dt>Note</dt><dd>'+escape(order.note)+'</dd>':'')+'</dl>'+
  lines+'<section><h2>Previews and photos</h2>'+files+'</section></body></html>';
}

function createHandler({env=process.env,store,storage}={}){
 return async function orderView(req,res){
  if(req.method!=='GET'){res.setHeader('Allow','GET');return reply(res,405,{error:'Method not allowed.'});}
  const query=Object.fromEntries(new URL(req.url,'http://lab.local').searchParams);
  if(!/^\d{1,7}$/.test(query.n||'')||typeof query.k!=='string'||query.k.length>64)return reply(res,404,{error:'Order not found.'});
  try{
   const db=store||await openStore({env,storage});
   if(!db)return reply(res,503,{error:'Orders are not configured yet.'});
   const order=await db.getOrder(Number(query.n));
   if(!order||!safeEqual(query.k,order.token))return reply(res,404,{error:'Order not found.'});
   if(query.file!==undefined){
    const file=order.files[Number(query.file)];
    if(!/^\d{1,2}$/.test(query.file)||!file)return reply(res,404,{error:'File not found.'});
    const blobs=storage||await import('@vercel/blob');
    const chunks=[];
    for(const path of file.parts){
     const blob=await blobs.get(path,{access:'private',useCache:false});
     if(blob?.statusCode!==200||!blob.stream)return reply(res,410,{error:'This file is no longer available.'});
     chunks.push(Buffer.from(await new Response(blob.stream).arrayBuffer()));
    }
    const ext=file.name.split('.').pop().toLowerCase();
    res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Cache-Control':'private, no-store',
     'Content-Disposition':(ext==='jpg'&&/preview/i.test(file.name)?'inline':'attachment')+'; filename="'+file.name+'"'});
    return res.end(Buffer.concat(chunks));
   }
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex'});
   return res.end(page(order,query));
  }catch{
   return reply(res,502,{error:'The order could not be loaded.'});
  }
 };
}
module.exports=createHandler();
module.exports.createHandler=createHandler;
