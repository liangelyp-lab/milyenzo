function openGalleryRequest(){
 const form=el('form',undefined,'gallery-request-form');
 const request=el('textarea'),email=el('input'),honeypot=el('input');
 request.required=true;request.maxLength=1200;request.rows=4;
 request.placeholder='Tell us what you would like to see in the gallery';
 email.type='email';email.required=true;email.maxLength=254;email.autocomplete='email';email.placeholder='you@example.com';
 honeypot.tabIndex=-1;honeypot.autocomplete='off';
 const trap=formLabel('Website',honeypot);trap.hidden=true;
 const status=el('p',undefined,'gallery-request-status');status.setAttribute('role','status');
 const send=submit('Send request'),cancel=button('Cancel',closeDialog);
 form.append(formLabel('Your request',request),formLabel('Contact email',email),trap,status,footer(cancel,send));
 let receipt;
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(send.disabled)return;
  const message=request.value.trim(),address=email.value.trim();
  if(!message){status.textContent='Enter your request.';request.focus();return;}
  if(location.protocol==='file:'){
   status.textContent='Email delivery is available on the hosted Lab.';
   return;
  }
  if(receipt?.request!==message||receipt?.email!==address){
   receipt={request:message,email:address,id:crypto.randomUUID(),website:honeypot.value};
  }
  request.readOnly=true;email.readOnly=true;send.disabled=true;
  status.textContent='Sending your request…';
  try{
   const response=await fetch('/api/gallery-request',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(receipt),
    signal:AbortSignal.timeout(12000)
   });
   const result=await response.json().catch(()=>null);
   if(!response.ok||result?.sent!==true)throw Error(result?.error||'Your request could not be sent. Please try again.');
   status.textContent='Request sent. We’ll reply to the email you provided.';
   cancel.textContent='Done';send.hidden=true;
   request.value='';email.value='';receipt=null;
  }catch(error){
   status.textContent=error instanceof TypeError||error.name==='TimeoutError'?
    'Your request could not be sent. Please try again.':error.message;
  }finally{
   request.readOnly=false;email.readOnly=false;send.disabled=send.hidden;
  }
 });
 openDialog('Leave a request',form);
 request.focus();
}
