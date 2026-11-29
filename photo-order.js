const orderChunkBytes=3*1024*1024;
const maxOrderBytes=24*1024*1024;
const maxOrderAttachments=36;
let orderReceipt;

function orderPhotoItems(items){
 const photoItems=new Map();
 for(const item of items){
  const row=itemsById.get(item.item);
  if(row&&Object.hasOwn(photoAddonNames,row.addon))photoItems.set(row.id,row.addon);
 }
 return [...photoItems].map(([id,kind])=>({id,kind}));
}

async function collectOrderFiles(lines){
 const files=[];
 const photoExtensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','image/heic':'heic','image/heif':'heif'};
 for(const [index,line] of lines.entries()){
  const prefix='Design-'+(index+1);
  files.push({name:prefix+'-preview.jpg',blob:await fetch(line.proof).then(response=>response.blob())});
  if(!photoAddonLabel(line.addons))continue;
  if(!line.photoItems?.length)throw Error('A previous design is missing its originals. Recreate its photo sticker before ordering.');
  for(const [group,{id,kind}] of line.photoItems.entries()){
   const originals=await getOriginalPhotos(id);
   if(originals.length!==photoFormats[kind]?.count)throw Error('Your original photos are missing. Recreate the photo sticker before ordering.');
   for(const [num,file] of originals.entries()){
    const ext=photoExtensions[file.type];
    if(!ext)throw Error('An original photo has an unsupported format.');
    const base=(file.name||'photo').replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,45)||'photo';
    files.push({name:prefix+'-sticker-'+(group+1)+'-photo-'+(num+1)+'-'+base+'.'+ext,blob:file});
   }
  }
 }
 if(files.length>maxOrderAttachments||files.reduce((n,file)=>n+file.blob.size,0)>maxOrderBytes){
  throw Error('This order exceeds the email attachment limit. Split it into smaller orders or choose smaller photos.');
 }
 return files;
}

async function orderFetch(url,options){
 let response;
 try{response=await fetch(url,{...options,signal:AbortSignal.timeout(45000)});}
 catch{throw Error('The connection was interrupted. Your cart is ready to retry.');}
 if(!response.ok){
  const payload=await response.json().catch(()=>null);
  throw Error(payload?.error||'The order could not be sent. Please try again.');
 }
 return response.json();
}

async function emailOrder(lines,email,message,status){
 if(location.protocol==='file:')throw Error('Email delivery is available on the hosted Lab.');
 const signature=JSON.stringify([lines.map(({id,qty})=>[id,qty]),email,message]);
 if(orderReceipt?.signature!==signature)orderReceipt={signature,id:crypto.randomUUID()};
 const {id}=orderReceipt;
 status.textContent='Preparing original photos and design previews…';
 const files=await collectOrderFiles(lines);
 for(const [index,{blob}] of files.entries()){
  status.textContent='Uploading attachment '+(index+1)+' of '+files.length+'…';
  for(let start=0;start<blob.size;start+=orderChunkBytes){
   const query=new URLSearchParams({id,file:String(index),part:String(start/orderChunkBytes)});
   await orderFetch('/api/photo-order?'+query,{
    method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:blob.slice(start,start+orderChunkBytes)
   });
  }
 }
 status.textContent='Sending your order…';
 const result=await orderFetch('/api/photo-order',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({id,email,message,files:files.map(({name,blob})=>({name,size:blob.size}))})
 });
 if(result.sent!==true)throw Error('The order could not be confirmed. Please try again.');
 orderReceipt=null;
}
