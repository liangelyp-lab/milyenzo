const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u;

function reply(res,status,body){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 res.end(JSON.stringify(body));
}

async function readRequest(req){
 if(req.body!==undefined){
  return typeof req.body==='string'?JSON.parse(req.body):req.body;
 }
 const chunks=[];
 let length=0;
 for await(const chunk of req){
  length+=chunk.length;
  if(length>8192)throw Error('Request too large');
  chunks.push(chunk);
 }
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function sendEmail({email,request,id},env,transport){
 const token=env.RESEND_API_KEY?.trim(),from=env.GALLERY_REQUEST_FROM?.trim();
 const to=env.GALLERY_REQUEST_TO?.trim()||'creators@liadesign.site';
 if(!token||!from)return false;
 const response=await transport('https://api.resend.com/emails',{
  method:'POST',
  headers:{
   Authorization:'Bearer '+token,
   'Content-Type':'application/json',
   'Idempotency-Key':'gallery-request/'+id
  },
  body:JSON.stringify({
   from,to:[to],reply_to:email,subject:'milyenzo_ lab · Gallery request',
   text:'Gallery request\n\n'+request+'\n\nContact email: '+email
  }),
  signal:AbortSignal.timeout(8000)
 });
 if(!response.ok)return false;
 const result=await response.json();
 return typeof result.id==='string'&&result.id.length>0;
}

function createHandler({env=process.env,transport=globalThis.fetch}={}){
 return async function galleryRequest(req,res){
  if(req.method!=='POST'){
   res.setHeader('Allow','POST');
   return reply(res,405,{error:'Method not allowed.'});
  }
  const origin=req.headers.origin;
  if(origin){
   let sameOrigin=false;
   try{sameOrigin=new URL(origin).host===req.headers.host;}catch{}
   if(!sameOrigin)return reply(res,403,{error:'Open the request form from the Lab.'});
  }
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')){
   return reply(res,415,{error:'Unsupported request format.'});
  }
  let body;
  try{body=await readRequest(req);}
  catch{return reply(res,400,{error:'Invalid request.'});}
  const email=typeof body?.email==='string'?body.email.trim():'';
  const request=typeof body?.request==='string'?body.request.trim():'';
  const id=typeof body?.id==='string'?body.id:'';
  if(email.length>254||!emailPattern.test(email)||!request||request.length>1200||!/^[\da-f-]{36}$/i.test(id)){
   return reply(res,400,{error:'Enter a request and a valid contact email.'});
  }
  if(body.website)return reply(res,400,{error:'Unable to send this request.'});
  if(!env.RESEND_API_KEY?.trim()||!env.GALLERY_REQUEST_FROM?.trim()){
   return reply(res,503,{error:'Request delivery is not configured yet.'});
  }
  let delivered=false;
  try{delivered=await sendEmail({email,request,id},env,transport);}catch{}
  if(!delivered)return reply(res,502,{error:'Your request could not be sent. Please try again.'});
  return reply(res,200,{sent:true});
 };
}

module.exports=createHandler();
module.exports.createHandler=createHandler;
