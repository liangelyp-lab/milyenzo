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
   return true;
  });
 }catch{return []}
}
function cartUnits(){return cart.reduce((total,line)=>total+line.qty,0);}
function unitsLabel(n){return n+' '+(n===1?'vaso':'vasos');}
function updateCartHeader(){
 const units=cartUnits(),counter=$('cart-count'),toggle=$('cart-toggle');
 counter.hidden=!units;counter.textContent=units>99?'99+':String(units);
 toggle.setAttribute('aria-label',units?'Abrir carrito, '+unitsLabel(units):'Abrir carrito');
 const add=$('add-to-cart');
 add.disabled=cartBusy||view==='artist';
 add.title=view==='artist'?'Elegí una selección para agregar el vaso':'Agregar al carrito';
}
function saveCart(){
 try{localStorage.setItem(cartKey,JSON.stringify(cart));}
 catch{showToast('El carrito sigue disponible en esta pestaña.');}
 updateCartHeader();
}
function dialogForCart(title,body){
 openDialog(title,body);
 dlg.classList.add('cart-dialog');
}
function showProof(line){
 const box=el('div'),image=el('img',undefined,'checkout-preview');
 image.src=line.proof;image.alt='Frente, reverso y desplegado del diseño guardado en el carrito';
 const download=el('a','Descargar diseño','order-link');
 download.href=line.proof;download.download='diseno-'+finish[line.color].name.toLowerCase()+'-milyenzo.jpg';
 box.append(image,footer(button('Volver al carrito',openCart),download));
 dialogForCart('Diseño · '+finish[line.color].name,box);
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
  box.append(el('p','Todavía no agregaste ningún vaso.'),footer(
   button('Archivos del diseño',exports,'order-secondary'),button('Volver al editor',closeDialog,'primary')));
  dialogForCart('Carrito',box);return;
 }
 const list=el('div',undefined,'cart-list');
 for(const line of cart){
  const item=el('article',undefined,'cart-line');item.id='line-'+line.id;
  const thumb=button('',()=>showProof(line),'cart-thumb'),image=el('img');
  image.src=line.thumbnail;image.alt='';thumb.setAttribute('aria-label','Ver diseño en '+finish[line.color].name.toLowerCase());
  thumb.append(image);
  const meta=el('div',undefined,'cart-meta');
  meta.append(el('h3','Vaso · '+finish[line.color].name),
   el('p',line.pieceCount?line.pieceCount+' '+(line.pieceCount===1?'pieza':'piezas')+' en el diseño':'Sin motivos'),
   button('Quitar',()=>{
    cart=cart.filter(x=>x.id!==line.id);saveCart();openCart();
   },'cart-remove'));
  const amount=el('div',undefined,'cart-qty');
  const less=button('−',()=>changeQuantity(line,-1,0)),more=button('+',()=>changeQuantity(line,1,1));
  less.disabled=line.qty<=1;more.disabled=line.qty>=99;
  less.setAttribute('aria-label','Disminuir cantidad');more.setAttribute('aria-label','Aumentar cantidad');
  const count=el('output',String(line.qty));count.setAttribute('aria-label','Cantidad');amount.append(less,count,more);
  item.append(thumb,meta,amount);list.append(item);
 }
 const bottom=el('div',undefined,'cart-end');
 bottom.append(el('strong',unitsLabel(n)),button('Enviar pedido',openCheckout,'primary'));
 box.append(list,bottom,el('p',workshopNote,'fine-print'),
  footer(button('Archivos del diseño',exports,'order-secondary'),button('Seguir diseñando',closeDialog)));
 dialogForCart('Carrito',box);
}
function snapshotCanvas(width,height){
 const c=document.createElement('canvas');c.width=width;c.height=height;return c;
}
function snapshotDesign(current){
 const {cup,items,art}=current;
 const atlas=snapshotCanvas(1440,800);
 composeAtlas(atlas.getContext('2d'),cup,items,p=>art.get(p.id));
 const cover=snapshotCanvas(1000,970),ctx=cover.getContext('2d');
 const background='#f8f1fd';
 ctx.fillStyle=background;ctx.fillRect(0,0,cover.width,cover.height);
 ctx.fillStyle='#39214f';ctx.font='600 38px system-ui';
 ctx.fillText('Vaso · '+finish[cup.color].name,36,58);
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
   ctx.fillText(i?'Reverso':'Frente',left+181,542);
   if(!i)small.drawImage(artistRenderer.canvas,0,-5,146,171);
  }
 }else{
  ctx.fillStyle=finish[cup.color].css;ctx.fillRect(107,138,786,385);
  ctx.drawImage(atlas,107,138,786,385);
  ctx.fillStyle='#39214f';ctx.fillText('Vista de distribución',500,550);
  small.fillStyle=finish[cup.color].css;small.fillRect(10,16,144,140);small.drawImage(atlas,10,16,144,140);
 }
 const area={x:36,y:592,w:928,h:323};
 ctx.fillStyle='#39214f';ctx.fillText('Desplegado · guía de ubicación',500,576);
 ctx.fillStyle=finish[cup.color].css;ctx.fillRect(area.x,area.y,area.w,area.h);
 const hw=atlas.width/2, h=atlas.height;
 ctx.drawImage(atlas,hw,0,hw,h,area.x,area.y,area.w/2,area.h);
 ctx.drawImage(atlas,0,0,hw,h,area.x+area.w/2,area.y,area.w/2,area.h);
 ctx.fillStyle='#65546f';ctx.font='15px system-ui';ctx.fillText('Vista previa para el armado en taller',500,942);
 return {proof:cover.toDataURL('image/jpeg',.87),thumbnail:thumb.toDataURL('image/jpeg',.84)};
}
async function addToCart(){
 if(cartBusy||view==='artist')return;
 if(pending){showToast('Ubicá la pieza pendiente antes de agregar el vaso.');return;}
 const cup=clone(state.cup),items=clone(state.items),art=new Map(items.map(p=>[p.id,actual(p)]));
 const signature=JSON.stringify([cup,items.map(p=>{
  const a=art.get(p.id);
  return [p.item,p.slot,p.u,p.v,p.rot,a.w,a.h];
 })]);
 const existing=cart.find(line=>line.signature===signature);
 if(existing){
  if(existing.qty<99)existing.qty++;
  saveCart();openCart();return;
 }
 if(cart.length>=maxLines){showToast('Prepará este pedido antes de sumar más diseños.');openCart();return;}
 cartBusy=true;updateCartHeader();
 try{
  await Promise.all([...art.values()].map(({v})=>getImage(v.src).decode()));
  const visual=snapshotDesign({cup,items,art});
  cart.push({id:uid(),color:cup.color,pieceCount:items.length,signature,qty:1,...visual});
  saveCart();openCart();
 }catch{showToast('No pude preparar la vista del vaso. Probá agregarlo de nuevo.');}
 finally{cartBusy=false;updateCartHeader();}
}
function orderMessage(note){
 const counts=cart.map((line,i)=>'• Diseño '+(i+1)+' · '+finish[line.color].name+' · '+unitsLabel(line.qty));
 return ['Hola, milyenzo_! Quiero enviar este pedido de vasos personalizados:',...counts,
  'Total: '+unitsLabel(cartUnits())+(note?'\nNota: '+note:''),
  'Adjunto la ficha con las vistas de cada diseño.'].join('\n');
}
async function copyOrder(message){
 try{
  await navigator.clipboard.writeText(message.value);
 }catch{
  message.focus();message.select();
  try{if(!document.execCommand('copy'))throw Error('clipboard');}
  catch{showToast('El mensaje quedó seleccionado para copiar.');return;}
 }
 showToast('Mensaje copiado');
}
async function downloadOrder(buttonEl){
 const lines=cart.map(line=>({...line}));
 if(!lines.length)return;
 buttonEl.disabled=true;
 try{
  const loaded=await Promise.all(lines.map(line=>{
   const img=new Image();img.src=line.proof;return img.decode().then(()=>img);
  }));
  const n=lines.length,columns=n>1?2:1, cell=columns===1?900:625;
  const gutter=22,w=cell*columns+gutter*(columns+1),top=88;
  const imageHeight=Math.round(cell*.97),rowHeight=imageHeight+46;
  const c=snapshotCanvas(w,top+Math.ceil(n/columns)*rowHeight+61),ctx=c.getContext('2d');
  ctx.fillStyle='#fdfaff';ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='#352344';ctx.font='650 30px system-ui';ctx.fillText('Pedido · milyenzo_',gutter,41);
  ctx.font='17px system-ui';ctx.fillText(unitsLabel(lines.reduce((total,line)=>total+line.qty,0)),gutter,69);
  for(const [i,line] of lines.entries()){
   const x=gutter+(i%columns)*(cell+gutter),y=top+Math.floor(i/columns)*rowHeight;
   ctx.font='600 19px system-ui';ctx.fillText('Diseño '+(i+1)+' · '+finish[line.color].name+' · '+unitsLabel(line.qty),x,y+23);
   ctx.drawImage(loaded[i],x,y+33,cell,imageHeight);
  }
  ctx.fillStyle='#625271';ctx.font='14px system-ui';
  ctx.fillText('El taller puede ajustar la ubicación de piezas superpuestas.',gutter,c.height-24);
  await new Promise((resolve,reject)=>c.toBlob(blob=>{
   if(!blob){reject(Error('jpeg'));return;}
   fileDownload(blob,'pedido-milyenzo.jpg');resolve();
  },'image/jpeg',.92));
 }catch{showToast('No pude descargar la ficha. Podés abrir cada diseño desde el carrito.');}
 finally{buttonEl.disabled=false;}
}
function openCheckout(){
 if(!cart.length){openCart();return;}
 const box=el('div');
 box.append(el('p','Copiá el mensaje, descargá la ficha y adjuntala cuando escribas a @milyenzo_ por Instagram.'));
 const notes=el('textarea',undefined,'order-note');
 notes.maxLength=160;notes.rows=2;notes.value=orderNote;notes.placeholder='Indicaciones para el taller';
 const message=el('textarea',undefined,'checkout-message');message.readOnly=true;message.rows=5;
 const refresh=()=>{orderNote=notes.value;message.value=orderMessage(orderNote.trim());};
 notes.addEventListener('input',refresh);refresh();
 box.append(formLabel('Nota opcional',notes),formLabel('Mensaje del pedido',message));
 const copy=button('Copiar mensaje',()=>copyOrder(message),'checkout-copy');
 const download=button('Descargar ficha',()=>downloadOrder(download),'checkout-copy');
 const chat=el('a','Abrir chat de Instagram','order-link');chat.href=instagramChat;chat.target='_blank';chat.rel='noopener noreferrer';
 const profile=el('a','Ver perfil','source-link');
 profile.href=instagram;profile.target='_blank';profile.rel='noopener noreferrer';
 box.append(profile,footer(button('Volver al carrito',openCart),copy,download,chat));
 box.lastElementChild.classList.add('checkout-footer');
 dialogForCart('Enviar pedido',box);
}
