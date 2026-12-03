'use strict';
const {reply,openStore}=require('../lib/shop.cjs');

function createHandler({env=process.env,store,storage}={}){
 return async function stock(req,res){
  if(req.method!=='GET'){res.setHeader('Allow','GET');return reply(res,405,{error:'Method not allowed.'});}
  try{
   const db=store||await openStore({env,storage});
   if(!db)return reply(res,503,{error:'Stock is not configured yet.'});
   return reply(res,200,{stock:await db.stock()},{'Cache-Control':'public, max-age=0, s-maxage=5'});
  }catch{
   return reply(res,502,{error:'Stock is unavailable right now.'});
  }
 };
}
module.exports=createHandler();
module.exports.createHandler=createHandler;
