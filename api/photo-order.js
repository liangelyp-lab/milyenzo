const chunkBytes=3*1024*1024;
const maxOrderBytes=24*1024*1024;
const maxAttachments=36;
const maxFileBytes=12*1024*1024;
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u;
const attachmentName=/^[a-z0-9_-]{1,110}\.(jpg|png|webp|avif|heic|heif)$/i;

function reply(res,status,payload){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(payload));
}
async function readBytes(req,limit){
 const chunks=[];
 let size=0;
 for await(const chunk of req){
  size+=chunk.length;
  if(size>limit)throw Error('Request too large');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks);
}
async function manifest(req){
 if(req.body!==undefined){
  return typeof req.body==='string'?JSON.parse(req.body):req.body;
 }
 return JSON.parse((await readBytes(req,16384)).toString('utf8'));
}
function blobPath(id,file,part){return 'milyenzo-orders/'+id+'/'+file+'/'+part+'.bin';}
function validFiles(files){
 return Array.isArray(files)&&files.length>0&&files.length<=maxAttachments&&
  files.every(file=>typeof file?.name==='string'&&attachmentName.test(file.name)&&
   Number.isInteger(file.size)&&file.size>0&&file.size<=maxFileBytes)&&
  files.reduce((total,file)=>total+file.size,0)<=maxOrderBytes;
}

function createHandler({env=process.env,storage,transport=globalThis.fetch}={}){
 return async function photoOrder(req,res){
  if(req.method!=='PUT'&&req.method!=='POST'){
   res.setHeader('Allow','PUT, POST');
   return reply(res,405,{error:'Method not allowed.'});
  }
  const url=new URL(req.url,'http://lab.local');
  if(req.headers.origin){
   let sameOrigin=false;
   try{sameOrigin=new URL(req.headers.origin).host===req.headers.host;}catch{}
   if(!sameOrigin)return reply(res,403,{error:'Open the order form from the Lab.'});
  }
  const sender=env.GALLERY_REQUEST_FROM?.trim(),token=env.RESEND_API_KEY?.trim();
  const recipient=env.GALLERY_REQUEST_TO?.trim()||'creators@liadesign.site';
  if(!sender||!token||(!storage&&!env.BLOB_READ_WRITE_TOKEN&&!env.BLOB_STORE_ID)){
   return reply(res,503,{error:'Email orders are not configured yet.'});
  }
  try{
   const blobs=storage||await import('@vercel/blob');
   if(req.method==='PUT'){
    const {id,file,part}=Object.fromEntries(url.searchParams);
    if(!idPattern.test(id||'')||!/^\d{1,2}$/.test(file||'')||+file>=maxAttachments||
     !/^[0-3]$/.test(part||'')||req.headers['content-type']!=='application/octet-stream'){
     return reply(res,400,{error:'Invalid attachment.'});
    }
    let bytes;
    try{bytes=await readBytes(req,chunkBytes);}catch{return reply(res,413,{error:'Attachment is too large.'});}
    if(!bytes.length)return reply(res,400,{error:'Attachment is empty.'});
    await blobs.put(blobPath(id,+file,+part),bytes,{
     access:'private',addRandomSuffix:false,allowOverwrite:true,ttlDays:1,
     contentType:'application/octet-stream'
    });
    return reply(res,200,{uploaded:true});
   }
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')){
    return reply(res,415,{error:'Unsupported order format.'});
   }
   let order;
   try{order=await manifest(req);}catch{return reply(res,400,{error:'Invalid order.'});}
   const {id,email,message,files}=order||{};
   if(typeof id!=='string'||!idPattern.test(id)||typeof email!=='string'||email.length>254||!emailPattern.test(email)||
    typeof message!=='string'||!message.trim()||message.length>6000||!validFiles(files)){
    return reply(res,400,{error:'Check your order, contact email, and attachments.'});
   }
   const attachments=[],paths=[];
   for(const [index,file] of files.entries()){
    const chunks=[];
    for(let start=0;start<file.size;start+=chunkBytes){
     const path=blobPath(id,index,start/chunkBytes);
     const blob=await blobs.get(path,{access:'private',useCache:false});
     if(blob?.statusCode!==200||!blob.stream||blob.blob?.size!==Math.min(chunkBytes,file.size-start)){
      return reply(res,409,{error:'Some attachments are missing. Please try sending the order again.'});
     }
     const bytes=Buffer.from(await new Response(blob.stream).arrayBuffer());
     if(bytes.length!==blob.blob.size){
      return reply(res,409,{error:'Some attachments are incomplete. Please try sending the order again.'});
     }
     chunks.push(bytes);paths.push(path);
    }
    attachments.push({filename:file.name,content:Buffer.concat(chunks).toString('base64')});
   }
   const delivery=await transport('https://api.resend.com/emails',{
    method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':'tumbler-order/'+id},
    body:JSON.stringify({from:sender,to:[recipient],reply_to:email,subject:'milyenzo_ lab · Tumbler order',text:message,attachments}),
    signal:AbortSignal.timeout(15000)
   });
   if(!delivery.ok||!(await delivery.json()).id)throw Error('Mail not accepted');
   // Uploaded bytes are also configured to expire if cleanup fails.
   await blobs.del(paths).catch(()=>{});
   return reply(res,200,{sent:true});
  }catch{
   return reply(res,502,{error:'The order could not be sent. Your cart is ready to retry.'});
  }
 };
}
module.exports=createHandler();
module.exports.createHandler=createHandler;
