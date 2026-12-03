const cartKey='milyenzo-cart-v1';
const instagramChat='https://ig.me/m/milyenzo_';
const maxLines=12;
const jpegData=s=>typeof s==='string'&&s.length<1500000&&/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(s);
let cart=readCart(), cartBusy=false, orderNote='';
function readCart(){
 try{
  const saved=JSON.parse(localStorage.getItem(cartKey)||'[]');
  if(!Array.isArray(saved))return [];
  const ids=new Set();
  return saved.slice(0,maxLines).filter(line=>{
   if(!line||!Object.hasOwn(finish,line.color)||typeof line.id!=='string'||!/^[-\w]+$/.test(line.id)||ids.has(line.id)||
      typeof line.signature!=='string'||line.signature.length>40000||
      !Number.isInteger(line.qty)||line.qty<1||line.qty>99||
      !Number.isInteger(line.pieceCount)||line.pieceCount<0||line.pieceCount>260||
      !jpegData(line.proof)||!jpegData(line.thumbnail))return false;
   ids.add(line.id);
   if(typeof line.palette!=='string'||line.palette.length>20)line.palette='';
   return true;
  });
 }catch{return []}
}
function lineTitle(line){
 const palette=paletteLabel(line.palette);
 return 'Tumbler · '+finish[line.color].name+(palette?' · '+palette:'');
}
function cartUnits(){return cart.reduce((total,line)=>total+line.qty,0);}
function unitsLabel(n){return n+' '+(n===1?'tumbler':'tumblers');}
function updateCartHeader(){
 const units=cartUnits(),counter=$('cart-count'),toggle=$('cart-toggle');
 counter.hidden=!units;counter.textContent=units>99?'99+':String(units);
 toggle.setAttribute('aria-label',units?'Open cart, '+unitsLabel(units):'Open cart');
 const bag=$('bag-tab'),bagCount=$('bag-count');
 bag.setAttribute('aria-label',toggle.getAttribute('aria-label'));
 bagCount.hidden=!units;bagCount.textContent=counter.textContent;
 const add=$('add-to-cart');
 add.disabled=cartBusy||view==='artist';
 add.title=view==='artist'?'Choose a design from Artist’s picks to add a tumbler':'Add to cart';
}
function saveCart(){
 try{localStorage.setItem(cartKey,JSON.stringify(cart));}
 catch{showToast('Your cart is available in this tab.');}
 updateCartHeader();
}
function dialogForCart(title,body){
 openDialog(title,body);
 dlg.classList.add('cart-dialog');
}
function showProof(line){
 const box=el('div'),image=el('img',undefined,'checkout-preview');
 image.src=line.proof;image.draggable=false;image.alt='Front, back, and flat wrap of the design in your cart';
 box.append(image,footer(button('Back to cart',openCart)));
 dialogForCart(lineTitle(line).replace('Tumbler','Design'),box);
}
function changeQuantity(line,delta,focus){
 const next=clamp(line.qty+delta,1,99);
 if(next===line.qty)return;
 line.qty=next;saveCart();openCart();
 const row=document.getElementById('line-'+line.id);
 const controls=row?.querySelectorAll('.cart-qty button');
 const target=controls?.[focus]?.disabled?controls[1-focus]:controls?.[focus];
 target?.focus();
}
function openCart(){
 const box=el('div'),n=cartUnits();
 if(!n){
  box.append(el('p','Your cart is empty.'),footer(
   button('Back to editor',closeDialog,'primary')));
  dialogForCart('Cart',box);return;
 }
 const list=el('div',undefined,'cart-list');
 for(const line of cart){
  const item=el('article',undefined,'cart-line');item.id='line-'+line.id;
  const thumb=button('',()=>showProof(line),'cart-thumb'),image=el('img');
  image.src=line.thumbnail;image.draggable=false;image.alt='';thumb.setAttribute('aria-label','View design in '+finish[line.color].name.toLowerCase());
  thumb.append(image);
  const meta=el('div',undefined,'cart-meta');
  meta.append(el('h3',lineTitle(line)),
   el('p',line.pieceCount?line.pieceCount+' '+(line.pieceCount===1?'sticker':'stickers')+' on the tumbler':'No stickers'),
   button('Remove',()=>{
    cart=cart.filter(x=>x.id!==line.id);saveCart();openCart();
   },'cart-remove'));
  const addons=photoAddonLabel(line.addons);
  if(addons)meta.insertBefore(el('p',addons+' · '+photoFee,'cart-addons'),meta.lastElementChild);
  const amount=el('div',undefined,'cart-qty');
  const less=button('−',()=>changeQuantity(line,-1,0)),more=button('+',()=>changeQuantity(line,1,1));
  less.disabled=line.qty<=1;more.disabled=line.qty>=99;
  less.setAttribute('aria-label','Decrease quantity');more.setAttribute('aria-label','Increase quantity');
  const count=el('output',String(line.qty));count.setAttribute('aria-label','Quantity');amount.append(less,count,more);
  item.append(thumb,meta,amount);list.append(item);
 }
 const bottom=el('div',undefined,'cart-end');
 bottom.append(el('strong',unitsLabel(n)),button('Send order',openCheckout,'primary'));
 box.append(list,bottom,el('p',workshopNote,'fine-print'),
  footer(button('Keep designing',closeDialog)));
 dialogForCart('Cart',box);
}
function snapshotCanvas(width,height){
 const c=document.createElement('canvas');c.width=width;c.height=height;return c;
}
function snapshotDesign(current){
 const {cup,items,art,palette}=current;
 const atlas=snapshotCanvas(1440,800);
 composeAtlas(atlas.getContext('2d'),cup,items,p=>art.get(p.id));
 const cover=snapshotCanvas(1000,970),ctx=cover.getContext('2d');
 const background='#f8f1fd';
 ctx.fillStyle=background;ctx.fillRect(0,0,cover.width,cover.height);
 ctx.fillStyle='#39214f';ctx.font='600 38px system-ui';
 ctx.fillText(lineTitle({color:cup.color,palette}),36,58);
 ctx.font='18px system-ui';ctx.fillText('@milyenzo_',36,91);
 ctx.font='600 18px system-ui';ctx.textAlign='center';
 initArtistRenderer();
 const thumb=snapshotCanvas(164,172),small=thumb.getContext('2d');
 small.fillStyle='#ede1f6';small.fillRect(0,0,thumb.width,thumb.height);
 if(artistRenderer.gl){
  artistContext.clearRect(0,0,artistTexture.width,artistTexture.height);
  artistContext.drawImage(atlas,0,0,artistTexture.width,artistTexture.height);
  artistRenderer.upload();uploadedPick=null;
  artistRenderer.build(cup);artistModelKey='';
  for(const [i,yaw] of [12,192].entries()){
   artistRenderer.draw(cup,rad(yaw),finish[cup.color].rgb,{width:427,height:500,dpr:1});
   const left=123+i*392;
   ctx.drawImage(artistRenderer.canvas,left,101,362,438);
   ctx.fillText(i?'Back':'Front',left+181,542);
   if(!i)small.drawImage(artistRenderer.canvas,0,-5,146,171);
  }
 }else{
  ctx.fillStyle=finish[cup.color].css;ctx.fillRect(107,138,786,385);
  ctx.drawImage(atlas,107,138,786,385);
  ctx.fillStyle='#39214f';ctx.fillText('Layout preview',500,550);
  small.fillStyle=finish[cup.color].css;small.fillRect(10,16,144,140);small.drawImage(atlas,10,16,144,140);
 }
 const area={x:36,y:592,w:928,h:323};
 ctx.fillStyle='#39214f';ctx.fillText('Flat wrap · both edges meet at the handle',500,576);
 ctx.fillStyle=finish[cup.color].css;ctx.fillRect(area.x,area.y,area.w,area.h);
 drawHandleWrap(ctx,atlas,area.x,area.y,area.w,area.h);
 ctx.fillStyle='#65546f';ctx.font='15px system-ui';ctx.fillText('Placement preview for the studio',500,942);
 return {proof:cover.toDataURL('image/jpeg',.87),thumbnail:thumb.toDataURL('image/jpeg',.84)};
}
async function addToCart(){
 if(cartBusy||view==='artist')return;
 if(pending){showToast('Place the pending sticker before adding the tumbler.');return;}
 const cup=clone(state.cup),items=clone(state.items),art=new Map(items.map(p=>[p.id,actual(p)]));
 const addons=photoAddons(items);
 const signature=JSON.stringify([cup,items.map(p=>{
  const a=art.get(p.id);
  return [p.item,p.slot,p.u,p.v,p.rot,a.w,a.h];
 })]);
 const existing=cart.find(line=>line.signature===signature);
 if(existing){
  if(existing.qty<99)existing.qty++;
  saveCart();openCart();return;
 }
 if(cart.length>=maxLines){showToast('Send this order before adding more designs.');openCart();return;}
 cartBusy=true;updateCartHeader();
 try{
  await Promise.all([...art.values()].map(({v})=>getImage(v.src).decode()));
  const visual=snapshotDesign({cup,items,art,palette:state.palette});
  cart.push({id:uid(),color:cup.color,palette:state.palette,pieceCount:items.length,signature,qty:1,addons,photoItems:orderPhotoItems(items),...visual});
  saveCart();openCart();
 }catch{showToast('Could not prepare the tumbler preview. Try adding it again.');}
 finally{cartBusy=false;updateCartHeader();}
}
function orderMessage(note){
 const counts=cart.map((line,i)=>{
  const addons=photoAddonLabel(line.addons);
  const palette=paletteLabel(line.palette);
  return '• Design '+(i+1)+' · '+finish[line.color].name+(palette?' · '+palette:'')+' · '+unitsLabel(line.qty)+(addons?'\n  Per tumbler: '+addons+' · '+photoFee:'');
 });
 return ['Hi, milyenzo_! I would like to order these custom tumblers:',...counts,
  'Total: '+unitsLabel(cartUnits())+(note?'\nNote: '+note:'')].join('\n');
}
async function copyOrder(message){
 try{
  await navigator.clipboard.writeText(message.value);
 }catch{
  message.focus();message.select();
  try{if(!document.execCommand('copy'))throw Error('clipboard');}
  catch{showToast('The message is selected and ready to copy.');return;}
 }
 showToast('Message copied');
}
function openCheckout(){
 if(!cart.length){openCart();return;}
 const needsPhotos=cart.some(line=>photoAddonLabel(line.addons));
 const form=el('form',undefined,'gallery-request-form');
 const intro=needsPhotos?'Send your designs and original photos directly to the studio.':'Send your designs directly to the studio.';
 form.append(el('p',intro));
 const email=el('input');email.type='email';email.required=true;email.maxLength=254;email.autocomplete='email';email.placeholder='you@example.com';
 const notes=el('textarea',undefined,'order-note');
 notes.maxLength=160;notes.rows=2;notes.value=orderNote;notes.placeholder='Notes for the studio';
 const message=el('textarea',undefined,'checkout-message');message.readOnly=true;message.rows=5;
 const refresh=()=>{orderNote=notes.value;message.value=orderMessage(orderNote.trim());};
 notes.addEventListener('input',refresh);refresh();
 form.append(formLabel('Contact email',email),formLabel('Optional note',notes),formLabel('Order summary',message));
 const status=el('p',undefined,'gallery-request-status');status.setAttribute('role','status');
 const send=submit('Send order by email'),back=button('Back to cart',openCart);
 const actions=footer(back,send);
 if(!needsPhotos){
  const copy=button('Copy message',()=>copyOrder(message),'checkout-copy');
  const chat=el('a','Open Instagram chat','order-link');chat.href=instagramChat;chat.target='_blank';chat.rel='noopener noreferrer';
  actions.prepend(copy,chat);
 }
 actions.classList.add('checkout-footer');
 form.append(status,actions);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(send.disabled)return;
  const lines=clone(cart);
  email.readOnly=true;notes.readOnly=true;send.disabled=true;back.disabled=true;
  try{
   await emailOrder(lines,email.value.trim(),message.value,status);
   const sent=new Set(lines.map(line=>line.id));cart=cart.filter(line=>!sent.has(line.id));saveCart();
   const confirmation=el('div');
   confirmation.append(el('p','Order sent. The studio will reply to the email you provided.'),footer(button('Done',closeDialog,'primary')));
   if(form.isConnected)dialogForCart('Order sent',confirmation);
  }catch(error){
   status.textContent=error.message||'The order could not be sent.';
  }finally{email.readOnly=false;notes.readOnly=false;send.disabled=false;back.disabled=false;}
 });
 dialogForCart('Send order',form);
}
