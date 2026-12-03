'use strict';
const {reply,readJson,openStore,safeEqual,stockField}=require('../lib/shop.cjs');

function validValues(values,min,max){
 return values&&typeof values==='object'&&!Array.isArray(values)&&Object.keys(values).length<=400&&
  Object.entries(values).every(([field,n])=>stockField.test(field)&&Number.isInteger(n)&&n>=min&&n<=max);
}
function createHandler({env=process.env,store,storage}={}){
 return async function adminStock(req,res){
  if(req.method!=='GET'&&req.method!=='POST'){res.setHeader('Allow','GET, POST');return reply(res,405,{error:'Method not allowed.'});}
  const password=env.ADMIN_PASSWORD?.trim();
  const given=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  if(!password)return reply(res,503,{error:'Set ADMIN_PASSWORD in Vercel to use the stock panel.'});
  if(!given||!safeEqual(given,password))return reply(res,401,{error:'Wrong password.'});
  try{
   const db=store||await openStore({env,storage});
   if(!db)return reply(res,503,{error:'Connect the Vercel Blob store to keep stock.'});
   if(req.method==='POST'){
    let body;
    try{body=await readJson(req);}catch{return reply(res,400,{error:'Invalid request.'});}
    const {set,add}=body||{};
    if(set!==undefined&&!validValues(set,0,999))return reply(res,400,{error:'Stock must be a whole number from 0 to 999.'});
    if(add!==undefined&&!validValues(add,-999,999))return reply(res,400,{error:'Invalid stock change.'});
    if(set)await db.setStock(set);
    if(add)await db.addStock(add);
   }
   return reply(res,200,{stock:await db.stock()});
  }catch{
   return reply(res,502,{error:'Stock could not be updated. Try again.'});
  }
 };
}
module.exports=createHandler();
module.exports.createHandler=createHandler;
