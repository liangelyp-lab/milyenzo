// Most phrases and icons a customer can put on one bottle (shop-config.json).
const maxStickers=Number.isInteger(shopConfig.maxStickers)&&shopConfig.maxStickers>0&&shopConfig.maxStickers<=40?shopConfig.maxStickers:10;
const cartKey='milyenzo-cart-v1';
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
   if(!(Number.isInteger(line.pack)&&line.pack>=0&&line.pack<=maxStickers))line.pack=null;
   if(!(line.share&&typeof line.share.url==='string'&&line.share.url.length<12000&&/#d=[\w-]+$/.test(line.share.url)))delete line.share;
   // Lines saved before shared stock have no sticker list and cannot be ordered.
   if(!line.pieces||typeof line.pieces!=='object'||!line.names||typeof line.names!=='object')return false;
   return true;
  });
 }catch{return []}
}
function money(value){return new Intl.NumberFormat('en-US',{style:'currency',currency:shopConfig.currency||'USD'}).format(value);}
function shopPrice(key){const value=shopConfig.prices?.[key];return Number.isFinite(value)&&value>=0?value:null;}
// Price of one bottle with its photo add-ons; null until the studio sets prices.
function linePrice(line){
 let total=shopPrice('tumbler');
 if(total===null)return null;
 for(const [kind,count] of Object.entries(line.addons||{})){
  if(!count)continue;
  const each=shopPrice(kind);if(each===null)return null;
  total+=each*count;
 }
 return Math.round(total*100)/100;
}
function cartTotal(){
 const prices=cart.map(linePrice);
 return prices.includes(null)?null:Math.round(cart.reduce((sum,line,i)=>sum+prices[i]*line.qty,0)*100)/100;
}
// Orders go to WhatsApp once the studio sets its number in shop-config.json; until then, to the Instagram chat.
const instagramChat='https://ig.me/m/milyenzo_';
const orderChannel=()=>shopConfig.whatsapp?'WhatsApp':'Instagram';
function whatsappLink(text,to=shopConfig.whatsapp){
 const number=String(to||'').replace(/\D/g,'');
 return number?'https://wa.me/'+number+'?text='+encodeURIComponent(text):'';
}
function lineTitle(line){
 const palette=paletteLabel(line.palette);
 return 'Bottle · '+finish[line.color].name+(palette?' · '+palette:'')+(line.pack?' · '+line.pack+(line.pack===1?' sticker':' stickers'):'');
}
// Phrases and icons on a line (the palette pieces are left out), e.g. "Blessed · Small ×2".
function lineStickers(line){
 return Object.entries(line.names||{}).filter(([field])=>{const row=itemsById.get(field.split(':')[0]);return row&&!isBase(row);})
  .map(([field,name])=>name+((line.pieces?.[field]||1)>1?' ×'+line.pieces[field]:''));
}
function cartUnits(){return cart.reduce((total,line)=>total+line.qty,0);}
function unitsLabel(n){return n+' '+(n===1?'bottle':'bottles');}
// Bottles in stock per color (shop-config.json "bottles"); a color not listed has no limit.
// The count is lowered by hand when bottles sell, like stock.json.
function bottlesInStock(color){const n=shopConfig.bottles?.[color];return Number.isInteger(n)&&n>=0?n:Infinity;}
function bottlesLeft(color,except=null){
 return bottlesInStock(color)-cart.filter(line=>line.color===color&&line!==except).reduce((sum,line)=>sum+line.qty,0);
}
function bottleShortMessage(color){
 const n=bottlesInStock(color),name=finish[color].name;
 return n?'Only '+n+' '+name+' '+(n===1?'bottle':'bottles')+' available right now, and '+(n===1?'it is':'they are')+' in your cart.':name+' bottles are sold out right now.';
}
function updateCartHeader(){
 const units=cartUnits(),counter=$('cart-count'),toggle=$('cart-toggle');
 counter.hidden=!units;counter.textContent=units>99?'99+':String(units);
 toggle.setAttribute('aria-label',units?'Open cart, '+unitsLabel(units):'Open cart');
 const bag=$('bag-tab'),bagCount=$('bag-count');
 bag.setAttribute('aria-label',toggle.getAttribute('aria-label'));
 bagCount.hidden=!units;bagCount.textContent=counter.textContent;
 const add=$('add-to-cart');
 add.disabled=cartBusy||inPicker();
 add.title=inPicker()?'Finish the steps to add your bottle':'Add to cart';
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
// Design summary: the bottle from the front and back, its palette and stickers, and a link to share it.
// The same image goes to the studio with the order.
function showProof(line,added=false){
 const box=el('div',undefined,'design-summary'),image=el('img',undefined,'checkout-preview');
 image.src=line.proof;image.draggable=false;image.alt='Front and back of the bottle, its flat wrap and the list of stickers';
 const stickers=lineStickers(line),palette=paletteLabel(line.palette),facts=el('dl',undefined,'summary-facts');
 const unit=linePrice(line);
 for(const [term,value] of [['Bottle','Owala FreeSip 24 oz · '+finish[line.color].name],['Palette',palette?titleOf(line.palette):'No palette'],
   ['Stickers',stickers.length?String(stickers.length)+(stickers.length===1?' design':' designs'):'None'],['Price',unit===null?'To be confirmed in the chat':money(unit)+' each']]){
  facts.append(el('dt',term),el('dd',value));
 }
 box.append(image,facts);
 if(stickers.length){
  const list=el('ul',undefined,'summary-stickers');
  for(const name of stickers)list.append(el('li',name));
  box.append(list);
 }
 const actions=[];
 if(line.share){const share=button('Share design',()=>shareDesign(line.share));share.prepend($('share').querySelector('svg').cloneNode(true));share.classList.add('summary-share');actions.push(share);}
 if(added)actions.unshift(button('Keep designing',closeDialog)),actions.push(button('View cart',openCart,'primary'));
 else actions.unshift(button('Back to cart',openCart));
 box.append(el('p',workshopNote,'fine-print'),footer(...actions));
 dialogForCart(added?'Added to your cart':lineTitle(line).replace('Bottle','Design'),box);
}
function changeQuantity(line,delta,focus){
 const next=clamp(line.qty+delta,1,99);
 if(next===line.qty)return;
 if(delta>0&&bottlesLeft(line.color)<=0){showToast(bottleShortMessage(line.color));return;}
 const short=delta>0?stockShortfall(line.pieces,line.names):[];
 if(short.length){showToast('Not enough stock for another one: '+shortList(short));return;}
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
   el('p',line.pieceCount?line.pieceCount+' '+(line.pieceCount===1?'piece':'pieces')+' on the bottle, palette included':'No stickers'),
   button('Remove',()=>{
    cart=cart.filter(x=>x.id!==line.id);saveCart();openCart();
   },'cart-remove'));
  const addons=photoAddonLabel(line.addons),unit=linePrice(line);
  if(addons)meta.insertBefore(el('p',addons,'cart-addons'),meta.lastElementChild);
  meta.insertBefore(el('p',unit===null?'Price to be confirmed':money(unit)+' each','cart-price'),meta.lastElementChild);
  const amount=el('div',undefined,'cart-qty');
  const less=button('−',()=>changeQuantity(line,-1,0)),more=button('+',()=>changeQuantity(line,1,1));
  less.disabled=line.qty<=1;more.disabled=line.qty>=99||bottlesLeft(line.color)<=0;
  less.setAttribute('aria-label','Decrease quantity');more.setAttribute('aria-label','Increase quantity');
  const count=el('output',String(line.qty));count.setAttribute('aria-label','Quantity');amount.append(less,count,more);
  item.append(thumb,meta,amount);list.append(item);
 }
 const bottom=el('div',undefined,'cart-end');
 const total=cartTotal();
 bottom.append(el('strong',unitsLabel(n)+(total===null?'':' · '+money(total))),button('Send order',openCheckout,'primary'));
 box.append(list,bottom,el('p',workshopNote,'fine-print'),
  footer(button('Keep designing',closeDialog)));
 dialogForCart('Cart',box);
}
function snapshotCanvas(width,height){
 const c=document.createElement('canvas');c.width=width;c.height=height;return c;
}
function snapshotDesign(current){
 const {cup,items,art,palette,stickers=[]}=current;
 const atlas=snapshotCanvas(1440,800);
 composeAtlas(atlas.getContext('2d'),cup,items,p=>art.get(p.id));
 const rows=Math.ceil(stickers.length/2),listTop=962,extra=stickers.length?62+rows*32:0;
 const cover=snapshotCanvas(1000,970+extra),ctx=cover.getContext('2d');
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
 ctx.fillStyle='#39214f';ctx.fillText('Flat wrap · both edges meet at the back',500,576);
 ctx.fillStyle=finish[cup.color].css;ctx.fillRect(area.x,area.y,area.w,area.h);
 drawHandleWrap(ctx,atlas,area.x,area.y,area.w,area.h);
 if(stickers.length){
  ctx.textAlign='left';ctx.fillStyle='#39214f';ctx.font='600 22px system-ui';
  ctx.fillText('Stickers ('+stickers.length+')',36,listTop);
  ctx.font='18px system-ui';
  for(const [k,name] of stickers.entries()){
   const x=36+(k%2)*470,y=listTop+40+Math.floor(k/2)*32;
   ctx.fillStyle='#b48fd6';ctx.beginPath();ctx.arc(x+7,y-6,5,0,TAU);ctx.fill();
   ctx.fillStyle='#39214f';
   let text=name;while(ctx.measureText(text).width>420&&text.length>4)text=text.slice(0,-2);
   ctx.fillText(text===name?name:text+'…',x+22,y);
  }
  ctx.textAlign='center';
 }
 ctx.fillStyle='#65546f';ctx.font='15px system-ui';ctx.fillText('Placement preview for the studio',500,942+extra);
 return {proof:cover.toDataURL('image/jpeg',.87),thumbnail:thumb.toDataURL('image/jpeg',.84)};
}
async function addToCart(){
 if(cartBusy)return;
 if(inPicker()){
  if(!state.items.length){showToast('Add your stickers first, then order.');goStickers();return;}
  switchView(lastStudioView);
 }
 if(pending){showToast('Place the pending sticker before adding the bottle.');return;}
 if(picking?.chosen?.length){showToast('Place your chosen stickers on the bottle first.');setGallery(true);return;}
 const cup=clone(state.cup),items=clone(state.items),art=new Map(items.map(p=>[p.id,actual(p)]));
 const addons=photoAddons(items);
 const {pieces,names}=stockPieces(items);
 const signature=JSON.stringify([cup,items.map(p=>{
  const a=art.get(p.id);
  return [p.item,p.slot,p.u,p.v,p.rot,a.w,a.h];
 })]);
 const existing=cart.find(line=>line.signature===signature);
 if(bottlesLeft(cup.color)<=0){showToast(bottleShortMessage(cup.color));openCart();return;}
 const short=stockShortfall(pieces,names);
 if(short.length){showToast('Out of stock: '+shortList(short)+'. Remove '+(short.length===1?'it':'them')+' to continue.');return;}
 if(existing){
  if(existing.qty<99)existing.qty++;
  saveCart();openCart();return;
 }
 if(cart.length>=maxLines){showToast('Send this order before adding more designs.');openCart();return;}
 cartBusy=true;updateCartHeader();
 try{
  await Promise.all([...art.values()].map(({v})=>getImage(v.src).decode()));
  const stickers=lineStickers({pieces,names});
  const visual=snapshotDesign({cup,items,art,palette:state.palette,stickers});
  const line={id:uid(),color:cup.color,palette:state.palette,pack:packStickers().length,pieces,names,pieceCount:items.length,signature,qty:1,addons,photoItems:orderPhotoItems(items),share:designLink(),...visual};
  cart.push(line);
  saveCart();showProof(line,true);
 }catch{showToast('Could not prepare the bottle preview. Try adding it again.');}
 finally{cartBusy=false;updateCartHeader();}
}
function orderMessage({name='',phone='',note='',number=null,link='',total=cartTotal()}={},lines=cart){
 const counts=lines.map((line,i)=>{
  const addons=photoAddonLabel(line.addons),palette=paletteLabel(line.palette),unit=linePrice(line);
  const chosen=lineStickers(line);
  return '• Design '+(i+1)+' · '+finish[line.color].name+(palette?' · '+palette:'')+(line.pack?' · '+line.pack+(line.pack===1?' sticker':' stickers'):'')+' · '+unitsLabel(line.qty)+
   (unit===null?'':' · '+money(unit)+' each')+(chosen.length?'\n  Stickers: '+chosen.join(', '):'')+(addons?'\n  Per bottle: '+addons:'');
 });
 const units=lines.reduce((sum,line)=>sum+line.qty,0);
 return [
  'Hi milyenzo_! '+(number?'Here is my bottle order #'+String(number).padStart(4,'0'):'I would like to order these custom bottles')+':',
  ...(name?['Name: '+name]:[]),...(phone?['Phone: '+phone]:[]),
  ...counts,
  'Total: '+unitsLabel(units)+(total===null?' · price to be confirmed':' · '+money(total)),
  ...(note?['Note: '+note]:[]),
  ...(link?['Order details: '+link]:[]),
 ].join('\n');
}
// Without the shared order store, the order goes straight to the chat: the customer sends the
// message and then the design images (and any original photos) in the same conversation.
function chatOrder(lines,customer,files){
 const text=orderMessage(customer,lines)+'\nI will send '+(files.length>1?'the '+files.length+' design images':'the design image')+' in this chat.';
 const box=el('div');
 const copy=el('textarea',undefined,'checkout-message');copy.readOnly=true;copy.rows=6;copy.value=text;
 const open=el('a','','order-link');open.target='_blank';open.rel='noopener noreferrer';
 const first=shopConfig.whatsapp?'1. Send the order on WhatsApp.':'1. Copy the order and paste it in the Instagram chat with @milyenzo_.';
 if(shopConfig.whatsapp){open.textContent='Send on WhatsApp';open.href=whatsappLink(text);}
 else{
  open.textContent='Copy and open Instagram';open.href=instagramChat;
  open.addEventListener('click',()=>{navigator.clipboard?.writeText(text).then(()=>showToast('Order copied · paste it in the chat'),()=>{});});
 }
 const shared=files.map(({name,blob})=>new File([blob],name,{type:blob.type||'image/jpeg'}));
 const canShare=navigator.canShare?.({files:shared});
 const images=button(canShare?'Share design images':'Save design images',async()=>{
  if(canShare){try{await navigator.share({files:shared});}catch{}return;}
  for(const file of shared){
   const link=el('a');link.href=URL.createObjectURL(file);link.download=file.name;link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }
 });
 const done=button('Done',()=>{
  const sent=new Set(lines.map(line=>line.id));cart=cart.filter(line=>!sent.has(line.id));saveCart();
  orderNote='';updateCartHeader();render(true);closeDialog();
 });
 box.append(el('p',first),copy,el('p','2. Send the design images'+(files.length>1?' ('+files.length+')':'')+' in the same chat, so the studio sees your bottle'+(lines.some(line=>photoAddonLabel(line.addons))?' and your original photos':'')+'.'),
  el('p','We will confirm the stickers, price, payment and delivery with you there.'),footer(done,images,open));
 dialogForCart('Your order is ready',box);
}
function openCheckout(){
 if(!cart.length){openCart();return;}
 const form=el('form',undefined,'gallery-request-form');
 form.append(el('p','Send your order to the studio on '+orderChannel()+'. We will confirm the price, payment and delivery with you in the chat.'));
 const name=el('input');name.required=true;name.maxLength=80;name.autocomplete='name';name.placeholder='Your name';
 const phone=el('input');phone.type='tel';phone.required=true;phone.maxLength=25;phone.autocomplete='tel';phone.placeholder='+1 305 555 0100';
 phone.pattern='\\+?[\\d\\s\\(\\)\\.\\-]{7,25}';phone.title='Your phone or WhatsApp number with country code';
 const notes=el('textarea',undefined,'order-note');
 notes.maxLength=300;notes.rows=2;notes.value=orderNote;notes.placeholder='Notes for the studio';
 const message=el('textarea',undefined,'checkout-message');message.readOnly=true;message.rows=6;
 const details=()=>({name:name.value.trim(),phone:phone.value.trim(),note:notes.value.trim()});
 const refresh=()=>{orderNote=notes.value;message.value=orderMessage(details());};
 for(const input of [name,phone,notes])input.addEventListener('input',refresh);refresh();
 form.append(formLabel('Name',name),formLabel('Phone / WhatsApp',phone),formLabel('Optional note',notes),formLabel('Order summary',message));
 const status=el('p',undefined,'gallery-request-status');status.setAttribute('role','status');
 const send=submit('Send order on '+orderChannel()),back=button('Back to cart',openCart);
 const blocked=stockState==='loading'?'Stock is still loading. Try again in a moment.':'';
 if(blocked){status.textContent=blocked;send.disabled=true;}
 const actions=footer(back,send);actions.classList.add('checkout-footer');
 form.append(status,actions);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(send.disabled)return;
  const lines=clone(cart),customer=details();
  for(const input of [name,phone,notes])input.readOnly=true;
  send.disabled=true;back.disabled=true;
  try{
   if(stockState==='static'){
    status.textContent='Preparing your design images…';
    const files=await collectOrderFiles(lines);
    status.textContent='';
    if(form.isConnected)chatOrder(lines,customer,files);
    return;
   }
   const placed=await submitOrder(lines,customer,status);
   const sent=new Set(lines.map(line=>line.id));cart=cart.filter(line=>!sent.has(line.id));saveCart();
   orderNote='';updateCartHeader();loadStock();
   const text=orderMessage({...customer,number:placed.number,link:placed.link,total:placed.total},lines);
   const confirmation=el('div');
   const open=el('a','','order-link');open.target='_blank';open.rel='noopener noreferrer';
   if(shopConfig.whatsapp){
    open.textContent='Send on WhatsApp';open.href=whatsappLink(text);
    confirmation.append(el('p','Your stickers are reserved. Tap the button to send the order to the studio on WhatsApp; we will confirm the price, payment and delivery there.'));
   }else{
    // Instagram cannot prefill a message, so the order is copied for the customer to paste.
    open.textContent='Copy and open Instagram';open.href=instagramChat;
    open.addEventListener('click',()=>{navigator.clipboard?.writeText(text).then(()=>showToast('Order copied · paste it in the chat'),()=>{});});
    const copy=el('textarea',undefined,'checkout-message');copy.readOnly=true;copy.rows=6;copy.value=text;
    confirmation.append(el('p','Your stickers are reserved. Copy this message and send it to @milyenzo_ on Instagram; we will confirm the price, payment and delivery there.'),copy);
   }
   confirmation.append(footer(button('Done',closeDialog),open));
   if(form.isConnected)dialogForCart('Order #'+String(placed.number).padStart(4,'0')+' saved',confirmation);
  }catch(error){
   status.textContent=error.message||'The order could not be sent.';
   if(error.short)loadStock();
  }finally{for(const input of [name,phone,notes])input.readOnly=false;send.disabled=!!blocked;back.disabled=false;}
 });
 dialogForCart('Send order',form);
}
