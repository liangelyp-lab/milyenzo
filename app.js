'use strict';
document.addEventListener('contextmenu',event=>{if(event.target.matches('img,canvas'))event.preventDefault();});
const $=id=>document.getElementById(id);
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const mm=n=>Number(n.toFixed(1)).toLocaleString('en-US');
const key='taller-vasos-v1';
const instagram='https://www.instagram.com/milyenzo_/';
const workshopNote='If stickers overlap or fall outside the usable area, we will adjust their placement in the studio. The finished bottle may vary slightly from the preview.';
const handwriting=getComputedStyle(document.documentElement).getPropertyValue('--hand').trim();
const categoryLabels={'Íconos':'Icons',Frases:'Phrases',Formas:'Shapes'};
const base={version:1,scaleRevision:3,cup:{top:80,bottom:77,height:196,color:'daybreak'},palette:'',calibration:1,anchor:'',items:[],custom:[],adjustments:{},dimensions:{},yaw:0};
const clone=structuredClone;
let state=clone(base), selected=null, view='3d', cat='Todas', history=[], pending=null, gesture=null, flatBox=null;
let galleryOpen=false, colorOpen=false, lastStudioView='3d';
const mobileLayout=matchMedia('(max-width: 700px)');
const touches=new Map();
let orbit=null, orbitUsed=false;
let frame=0, dirty=true, modelDirty=true, toastTimer=0, saveTimer=0, storageFailed=false;
let itemsById=new Map(),pieceById=new Map();
const texture=document.createElement('canvas');
texture.width=2048;texture.height=1024;
const tx=texture.getContext('2d'), modelCanvas=$('model'),flat=$('flat'),flatCtx=flat.getContext('2d');
let model;
try{model=new Tumbler(modelCanvas,texture)}catch{model=null}
function uid(){return globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2)+Date.now().toString(36)}
function validNumber(value,min,max){const n=Number(value);return Number.isFinite(n)&&n>=min&&n<=max?n:null}
const validSrc=src=>typeof src==='string'&&/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(src)&&src.length<9e6;
function parseProject(raw){
 if(raw?.version!==1||!Array.isArray(raw.items))throw Error('Choose a milyenzo_ Lab project file.');
 const v=clone(base);
 // The bottle's size is fixed; designs saved on an earlier bottle take the current one.
 v.cup.color=Object.hasOwn(finish,raw.cup?.color)?raw.cup.color:base.cup.color;
 v.palette=typeof raw.palette==='string'&&paletteIndex.has(raw.palette)?raw.palette:'';
 v.calibration=validNumber(raw.calibration,.08,12)??1;
 v.anchor=typeof raw.anchor==='string'?raw.anchor.slice(0,100):'';
 if(raw.scaleRevision!==3&&(v.anchor||v.calibration!==1))v.calibration/=raw.scaleRevision===2?1.12:1.4;
 v.yaw=validNumber(raw.yaw,0,360)??0;
 const custom=Array.isArray(raw.custom)?raw.custom:[];
 const uniqueNames=new Set();
 v.custom=custom.slice(0,150).filter(i=>{
  if(!i||typeof i.id!=='string'||!/^custom-[\w-]+$/.test(i.id)||uniqueNames.has(i.id)||typeof i.name!=='string'||!Array.isArray(i.variants)||!i.variants.length)return false;
  uniqueNames.add(i.id);return validSrc(i.variants[0]?.src)&&validNumber(i.variants[0].w,1,250)&&validNumber(i.variants[0].h,1,350);
 }).map(i=>({
  id:i.id,name:i.name.slice(0,100),category:['Frases','Formas','Íconos'].includes(i.category)?i.category:'Íconos',
  ...(Object.hasOwn(photoAddonNames,i.addon)?{addon:i.addon}:{}),
  variants:[{id:i.id,w:Number(i.variants[0].w),h:Number(i.variants[0].h),src:i.variants[0].src,label:'',measured:true}],
 }));
 const lookup=new Map([...inventory,...v.custom].map(i=>[i.id,i]));
 for(const [id,qty] of Object.entries(raw.adjustments||{})){
  const n=validNumber(qty,0,99);
  if(lookup.has(id)&&n!==null)v.adjustments[id]=Math.floor(n);
 }
 for(const [slot,size] of Object.entries(raw.dimensions||{})){
  const id=slot.slice(0,slot.lastIndexOf(':')),index=jOf(slot);
  if(lookup.has(id)&&Number.isInteger(index)&&index>=0&&index<99&&validNumber(size?.w,1,350)&&validNumber(size?.h,1,350)){
   v.dimensions[slot]={w:Number(size.w),h:Number(size.h)};
  }
 }
 const used=new Set(), usedPlacements=new Set(), totals=new Map();
 v.items=raw.items.slice(0,260).flatMap(p=>{
  if(!p||typeof p.item!=='string'||!lookup.has(p.item)||typeof p.slot!=='string'||!p.slot.startsWith(p.item+':')||used.has(p.slot))return [];
  const row=lookup.get(p.item),j=Number(p.slot.slice(p.item.length+1));
  // Stickers from shared stock are checked against it when the bottle goes to the cart.
  const cap=inventoryIds.has(p.item)?999:v.adjustments[p.item]??row.variants.length;
  if(!Number.isInteger(j)||j<0||j>=cap||(totals.get(p.item)||0)>=cap)return [];
  const u=validNumber(p.u,0,1),y=validNumber(p.v,0,1),rot=validNumber(p.rot,-360,360);
  if(u===null||y===null||rot===null)return [];
  used.add(p.slot);totals.set(p.item,(totals.get(p.item)||0)+1);
  const id=typeof p.id==='string'&&!usedPlacements.has(p.id)?p.id:uid();usedPlacements.add(id);
  return [{id,item:p.item,slot:p.slot,u,v:y,rot:mod(rot+180,360)-180,...(p.base===true&&isBase(row)?{base:true}:{})}];
 });
 return v;
}
function readLocal(){
 try{
  const raw=localStorage.getItem(key);
  if(raw)return parseProject(JSON.parse(raw));
 }catch{}
 return null;
}
function save(){
 try{localStorage.setItem(key,JSON.stringify(state));storageFailed=false;}
 catch{if(!storageFailed){storageFailed=true;showToast('Your design could not be saved in this browser.');}}
}
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(save,230)}
addEventListener('pagehide',save);
// Shareable design links: the bottle color, palette and sticker spots travel in the URL (#d=…),
// so a design can be reopened or sent to a friend without any server storage.
// Photos and lettering stay out: they are too big for a link.
const b64url={
 encode:s=>btoa(Array.from(new TextEncoder().encode(s),c=>String.fromCharCode(c)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),
 decode:s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))),
};
const round=(n,d)=>Math.round(n*d)/d;
function designLink(design=state){
 const items=design.items.filter(p=>inventoryIds.has(p.item)).map(p=>{
  const row=[p.item,jOf(p.slot),round(p.u,1e4),round(p.v,1e4),round(p.rot,10)];
  if(p.base)row.push(1);
  return row;
 });
 const data={c:design.cup.color,p:design.palette,y:Math.round(design.yaw),i:items};
 return {url:location.href.split('#')[0]+'#d='+b64url.encode(JSON.stringify(data)),dropped:design.items.length-items.length};
}
function readDesignLink(){
 const match=/[#&]d=([\w-]+)/.exec(location.hash);
 if(!match)return null;
 try{
  const d=JSON.parse(b64url.decode(match[1]));
  if(!d||!Array.isArray(d.i)||!d.i.length)return null;
  const items=d.i.slice(0,260).map(r=>Array.isArray(r)&&Number.isInteger(r[1])?{item:String(r[0]),slot:String(r[0])+':'+r[1],u:r[2],v:r[3],rot:r[4],...(r[5]===1?{base:true}:{})}:null);
  const design=parseProject({version:1,scaleRevision:3,cup:{color:d.c},palette:d.p,yaw:d.y,items});
  return design.items.length?design:null;
 }catch{return null}
}
function clearDesignHash(){window.history.replaceState(null,'',location.pathname+location.search)}
// Opens a design from the link; the customer's own design stays one Undo away.
function openSharedDesign(design){
 const had=state.items.length>0;
 if(had)remember();
 state=design;selected=null;pending=null;picking=null;
 clearDesignHash();
 render(true,true);switchView(model?.gl?'3d':'flat');
 showToast('Opened a shared design'+(had?' · Undo brings back yours':''));
}
addEventListener('hashchange',()=>{const design=readDesignLink();if(design)openSharedDesign(design);});
async function shareDesign(link){
 if(!link){
  if(!state.items.length){showToast('Add your stickers first, then share your design.');return;}
  link=designLink();
 }
 const {url,dropped}=link,extra=dropped?' · photos and lettering stay out of the link':'';
 if(navigator.share&&mobileLayout.matches){
  try{await navigator.share({title:'My milyenzo_ lab bottle',text:'Look at the bottle I designed at milyenzo_ lab',url});return;}
  catch(error){if(error?.name==='AbortError')return;}
 }
 try{await navigator.clipboard.writeText(url);showToast('Design link copied'+extra);}
 catch{
  const field=el('input',undefined,'share-field');field.readOnly=true;field.value=url;
  const box=el('div');
  box.append(el('p','Copy this link to reopen your design later or send it to a friend.'+(dropped?' Photos and lettering are not included.':'')),field,footer(button('Close',closeDialog)));
  openDialog('Share your design',box);field.select();
 }
}
function showToast(value){
 const el=$('toast');el.textContent=value;el.hidden=false;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,2900);
}
function remember(){history.push(clone(state));if(history.length>30)history.shift();$('undo').disabled=false;}
function refreshData(){
 itemsById=new Map([...inventory,...state.custom].map(i=>[i.id,i]));
 pieceById=new Map();
 for(const row of itemsById.values())for(const [n,variant] of row.variants.entries())pieceById.set(row.id+':'+n,variant);
}
// Shared stock from the studio, per sticker size ("84:2" is the large sun). Until it loads,
// each printed size counts once so the Lab still works; orders wait until stock is known.
const inventoryIds=new Set(inventory.map(row=>row.id));
let remoteStock=null,stockState='loading';
const stockField=(row,slot)=>row.id+':'+(jOf(slot)%row.variants.length);
const liveStock=row=>Boolean(remoteStock)&&inventoryIds.has(row.id);
function cartReserved(){
 const reserved=new Map();
 for(const line of cart)for(const [field,count] of Object.entries(line.pieces||{}))reserved.set(field,(reserved.get(field)||0)+count*line.qty);
 return reserved;
}
function stockLeft(field,reserved=cartReserved()){return Math.max(0,(remoteStock?.[field]||0)-(reserved.get(field)||0))}
function qty(row){return liveStock(row)?slots(row).length:state.adjustments[row.id]??row.variants.length}
function slots(row){
 if(!liveStock(row))return Array.from({length:qty(row)},(_,j)=>row.id+':'+j);
 const reserved=cartReserved(),list=[],len=row.variants.length;
 for(let k=0;k<len;k++)for(let n=0;n<stockLeft(row.id+':'+k,reserved);n++)list.push(row.id+':'+(k+len*n));
 return list;
}
// Stickers from stock on a design, by size, with names the studio can read.
function stockPieces(items){
 const pieces={},names={};
 for(const p of items){
  const row=itemsById.get(p.item);
  if(!row||!inventoryIds.has(row.id))continue;
  const field=stockField(row,p.slot),v=variantFor(row,p.slot);
  pieces[field]=(pieces[field]||0)+1;
  names[field]=row.name+(row.variants.length>1?' · '+(v.label||mm(v.w)+' × '+mm(v.h)+' mm'):'');
 }
 return {pieces,names};
}
// Names of stickers that would run out if these pieces were added `times` more times.
function stockShortfall(pieces,names,times=1){
 if(!remoteStock)return [];
 const reserved=cartReserved();
 return Object.entries(pieces).filter(([field,count])=>stockLeft(field,reserved)<count*times).map(([field])=>names[field]||field);
}
function shortList(names){return names.slice(0,3).join(', ')+(names.length>3?' and '+(names.length-3)+' more':'');}
async function loadStock(){
 if(location.protocol==='file:'){remoteStock=shopStock;stockState='static';render(true);return;}
 try{
  const response=await fetch('/api/stock',{cache:'no-store'});
  const payload=await response.json();
  if(!response.ok||!payload?.stock||typeof payload.stock!=='object')throw Error('stock');
  remoteStock=payload.stock;stockState='ready';
 }catch{
  // Without the shared store, the stock list kept in the project (stock.json) is shown
  // and orders go straight to the chat without an order number.
  remoteStock=shopStock;stockState='static';
 }
 artistKey='';render(true);if(inPicker())showPicker();
}
function variantFor(row,slot){return pieceById.get(slot)||row.variants[jOf(slot)%row.variants.length]}
function jOf(slot){return Number(slot.slice(slot.lastIndexOf(':')+1))}
function available(row){const used=new Set(state.items.map(p=>p.slot));return slots(row).filter(x=>!used.has(x))}
function actualSlot(row,slot){
 const v=variantFor(row,slot),m=state.dimensions[slot],factor=v.measured?1:state.calibration;
 return {v,w:m?.w??v.w*factor,h:m?.h??v.h*factor,measured:Boolean(m||v.measured)};
}
function actual(p){return actualSlot(itemsById.get(p.item),p.slot)}
function current(){return state.items.find(p=>p.id===selected)}
function render(updateGallery=false,rebuild=false){
 if(rebuild){refreshData();modelDirty=true;}
 if(updateGallery) gallery();
 dirty=true;inspector();controls();queueSave();request();
}
function request(){if(!frame)frame=requestAnimationFrame(draw)}
function el(tag,text,cls){
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 if(cls)node.className=cls;
 return node;
}
function button(label,fn,cls){
 const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b;
}
// Guided steps: 1 choose the bottle, 2 choose a palette, 3 add stickers, 4 order.
const inPicker=()=>view==='artist'||view==='tumbler';
function showPicker(){if(view==='tumbler')showTumblers();else if(view==='artist')showArtist();}
function goStickers(){
 switchView(lastStudioView);
 if(!mobileLayout.matches||!packStickers().length)setGallery(true);
}
function updateSteps(){
 const current=view==='tumbler'?1:view==='artist'?2:3;
 document.body.dataset.step=String(current);
 for(const b of document.querySelectorAll('#steps [data-step]')){
  const n=Number(b.dataset.n);
  if(n===current)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
  b.classList.toggle('done',n<current);
 }
}
function updateMobileNavigation(){
 const screen=galleryOpen?'gallery':inPicker()?'picks':'studio';
 document.body.dataset.screen=screen;
 $('viewbox').inert=mobileLayout.matches&&galleryOpen;
 for(const [id,section] of [['artist-toggle','picks'],['gallery-toggle','gallery'],['studio-tab','studio']]){
  // On phones the Studio tab also covers the bottle and palette steps.
  if(section===screen||(id==='studio-tab'&&screen==='picks'))$(id).setAttribute('aria-current','page');
  else $(id).removeAttribute('aria-current');
 }
}
function controls(){
 document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===view;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active)});
 document.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.color===state.cup.color));
 modelCanvas.hidden=view!=='3d';flat.hidden=view!=='flat';$('artist').hidden=view!=='artist';$('tumbler-step').hidden=view!=='tumbler';
 $('turn').hidden=view!=='3d';
 $('color-panel').hidden=!colorOpen||inPicker();
 $('color-toggle').setAttribute('aria-expanded',String(colorOpen&&!inPicker()));
 $('current-swatch').style.background=finish[state.cup.color].css;
 $('hint').hidden=inPicker();
 $('inspector').hidden=inPicker()||(!current()&&!pending);
 $('viewbox').classList.toggle('turning',view==='3d');
 const degrees=Math.round(mod(state.yaw,360));
 $('angle').textContent=degrees+'°';
 $('hint').firstElementChild.textContent=pending?'Click the bottle or flat wrap to place the sticker.':view==='flat'?'Drag a sticker to move it. Both edges meet at the back, under the carry loop.':'Drag sideways to rotate. On a touchscreen, use two fingers.';
 updateCartHeader();updateMobileNavigation();updateSteps();
}
function setGallery(open,focus=false){
 galleryOpen=open;
 if(open&&colorOpen){colorOpen=false;controls();}
 $('gallery-panel').hidden=!open;
 $('gallery-toggle').setAttribute('aria-expanded',String(open));
 updateMobileNavigation();
 if(focus)(open?$(mobileLayout.matches?'gallery-heading':'search'):$('gallery-toggle')).focus({preventScroll:true});
}
function switchView(next){
 if(next==='3d'&&!model?.gl){next='flat';showToast('Flat wrap is available. This browser does not support WebGL.');}
 view=next;
 if(inPicker())colorOpen=false;
 else lastStudioView=view;
 controls();request();
 if(inPicker()){setGallery(false);showPicker();}
}
function setYaw(value){
 const yaw=mod(value,360);
 if(state.yaw===yaw)return;
 state.yaw=yaw;controls();queueSave();request();
}
function inspector(){
 const p=current(), node=$('inspector');node.replaceChildren();
 if(!p){
  const line=el('div');
  line.append(el('strong',pending?'Place the selected sticker':'No sticker selected'));
  line.append(el('small',pending?itemsById.get(pending.item).name:'Choose a sticker from the gallery or use Shuffle.'));
  node.append(line);
  if(pending) node.append(button('Cancel',()=>{pending=null;controls();inspector();}));
  return;
 }
 const a=actual(p), line=el('div');
 line.append(el('strong',itemsById.get(p.item).name));
 const inches=n=>(Math.round(n/25.4*10)/10)+'″';
 line.append(el('small',(a.v.label?a.v.label+' · ':'')+inches(a.w)+' wide × '+inches(a.h)+' tall · '+Math.round(p.rot)+'°'));
 const actions=el('div',undefined,'row');
 actions.append(button('−15°',()=>rotatePiece(-15)),button('+15°',()=>rotatePiece(15)),button('Bring to front',()=>{
  remember();state.items=state.items.filter(v=>v.id!==p.id).concat(p);render();
 }),button('Remove',removePiece));
 if(itemsById.get(p.item)?.addon)actions.prepend(button('Smaller',()=>resizePhoto(1/1.15)),button('Larger',()=>resizePhoto(1.15)));
 node.append(line,actions);
}
function rotatePiece(diff){
 const p=current();if(!p)return;
 remember();p.rot=mod(p.rot+diff+180,360)-180;fitPiece(p);render();
}
function resizePhoto(factor){
 const p=current();if(!p||!itemsById.get(p.item)?.addon)return;
 const a=actual(p),base=variantFor(itemsById.get(p.item),p.slot);
 const max=Math.min(state.cup.height*.9/a.h,Math.PI*state.cup.top*.9/a.w,2/Math.min(a.w/base.w,a.h/base.h)*1);
 const min=.5/Math.max(a.w/base.w,a.h/base.h);
 const k=Math.min(Math.max(factor,min),Math.max(max,1));
 if(Math.abs(k-1)<.001){showToast(factor>1?'That is the largest size that fits the bottle.':'That is the smallest size.');return;}
 remember();state.dimensions[p.slot]={w:+(a.w*k).toFixed(1),h:+(a.h*k).toFixed(1)};
 fitPiece(p);render();
}
function removePiece(){
 if(!current())return;
 remember();state.items=state.items.filter(x=>x.id!==selected);selected=null;render(true);
}
function fitPiece(p){
 const a=actual(p),t=rad(p.rot),side=(Math.abs(a.w*Math.sin(t))+Math.abs(a.h*Math.cos(t)))/2/state.cup.height;
 const room=Math.min(.48,side+.002);
 p.v=clamp(p.v,room,1-room);p.u=mod(p.u,1);
}
function addPiece(row,slot,u=mod(state.yaw/360,1),v=.49){
 if(!packRoom(row))return;
 if(!available(row).includes(slot)){showToast('That sticker is already placed.');return;}
 const a=actualSlot(row,slot);
 if(a.h>state.cup.height&&a.w>state.cup.height){showToast('The sticker exceeds the usable height of the bottle.');return;}
 remember();
 const p={id:uid(),item:row.id,slot,u,v,rot:0};
 state.items.push(p);fitPiece(p);selected=p.id;pending=null;
 if(view==='artist')switchView('3d');
 render(true);
}
function previewCandidate(row,slot){
 if(!packRoom(row))return;
 pending={item:row.id,slot};selected=null;
 if(view==='artist')switchView('3d');
 if(mobileLayout.matches)setGallery(false);
 controls();inspector();(view==='flat'?flat:modelCanvas).focus({preventScroll:true});showToast('Choose where to place '+row.name+'.');
}
// Stickers: the customer marks up to maxStickers phrases and icons in the gallery, and the Lab
// places them on the bottle over the palette; they can be moved, shuffled or changed after.
let picking=null;
// Phrases and icons come in white or black ink: white reads on the taupe and black bottles,
// black on ivory and sage. The gallery shows the ink that suits the chosen bottle.
let showAllInks=false;
const inkFor=color=>finish[color]?.ink||'black';
const inkName={white:'White',black:'Black'};
function inkMismatch(row){
 const families=stickerColors.get(row.id)||[],ink=inkFor(state.cup.color),other=ink==='white'?'black':'white';
 return families.includes(other)&&!families.includes(ink)&&families.length===1;
}
function inkNote(){
 const box=$('ink-note'),ink=inkFor(state.cup.color),other=ink==='white'?'black':'white';
 const toggle=button(showAllInks?'Show only '+ink:'Show '+other+' too',()=>{showAllInks=!showAllInks;gallery();},'ink-toggle');
 const dot=el('i',undefined,'ink-dot '+ink);
 box.replaceChildren(dot,el('span',showAllInks?'All inks shown · '+inkName[ink]+' suits your '+finish[state.cup.color].name+' bottle':inkName[ink]+' stickers for your '+finish[state.cup.color].name+' bottle'),toggle);
}
const isPackSticker=row=>Boolean(row)&&inventoryIds.has(row.id)&&!isBase(row);
const packStickers=(items=state.items)=>items.filter(p=>isPackSticker(itemsById.get(p.item)));
function packRoom(row){
 if(!isPackSticker(row))return true;
 if(packStickers().length>=maxStickers){showToast('Up to '+maxStickers+' stickers per bottle. Remove one to add another.');return false;}
 return true;
}
function startPicking(){
 picking={chosen:[...new Set(packStickers().map(p=>p.item))].slice(0,maxStickers)};
 gallery();
}
function toggleChosen(row){
 const at=picking.chosen.indexOf(row.id);
 if(at>=0)picking.chosen.splice(at,1);
 else if(picking.chosen.length<maxStickers)picking.chosen.push(row.id);
 else{showToast('Up to '+maxStickers+' stickers per bottle. Tap one to remove it.');return;}
 gallery();
}
// Places pack stickers ([rowId, slot] pairs) at free spots over the palette, away from the back seam
// and from text, photos and each other. The palette pieces stay where they are.
function scatterStickers(picks){
 const keep=state.items.filter(p=>!isPackSticker(itemsById.get(p.item)));
 state.items=keep;
 // Stickers are spread evenly around the whole wrap, apart from the back seam. They may land on a
 // palette stroke or beside it, but never on each other, on text or on photos.
 const occupied=[{u:WRAP_SEAM,v:.5,hu:.07,hv:.5},...keep.filter(p=>!p.base).map(p=>footprint(p))];
 const order=randomized(picks).sort((a,b)=>area(b)-area(a));
 const start=Math.random(),span=1-.16,count=order.length;
 // One evenly spaced column per sticker, handed out in random order so big ones are not bunched.
 const columns=randomized(order.map((_,k)=>mod(WRAP_SEAM+.08+span*(k+.5)/count,1)));
 const rows=randomized(order.map((_,k)=>.2+.6*((k*0.618+start)%1)));
 for(const [i,[id,wanted]] of order.entries()){
  // A sticker being shuffled keeps its own copy, even if the cart now holds the rest of the stock.
  const row=itemsById.get(id),slot=wanted&&!state.items.some(p=>p.slot===wanted)?wanted:available(row)[0];if(!slot)continue;
  // Near its own column first, then anywhere around the bottle except the back seam; if nothing is
  // free, the spot that overlaps least.
  let best=null,fewest=Infinity;
  for(let n=0;n<240&&fewest>0;n++){
   const near=n<80,du=near?(Math.random()*2-1)*.4/count:0;
   const u=near?mod(columns[i]+du,1):mod(WRAP_SEAM+.08+Math.random()*span,1);
   const v=n===0?rows[i]:near?clamp(rows[i]+(Math.random()*2-1)*.25,.12,.88):.12+Math.random()*.76;
   const p={id:uid(),item:row.id,slot,u,v,rot:Math.round((Math.random()*2-1)*8)};
   fitPiece(p);
   const box=footprint(p);
   if(box.v-box.hv<.038||box.v+box.hv>.959)continue;
   const hits=occupied.filter(other=>overlaps(box,other,.006)).length;
   if(hits<fewest){fewest=hits;best=[p,box];}
  }
  if(!best){const p={id:uid(),item:row.id,slot,u:columns[i],v:.5,rot:0};fitPiece(p);best=[p,footprint(p)];}
  state.items.push(best[0]);occupied.push(best[1]);
 }
}
// Larger stickers are placed first so the small ones fill the gaps.
function area([id]){const v=itemsById.get(id)?.variants[0];return v?v.w*v.h:0;}
function placeChosen(){
 const {chosen}=picking;
 remember();
 scatterStickers(chosen.map(id=>[id,null]));
 picking=null;selected=null;pending=null;
 if(inPicker())switchView(lastStudioView);
 if(mobileLayout.matches)setGallery(false);
 render(true);
 showToast(chosen.length+(chosen.length===1?' sticker':' stickers')+' on your bottle · drag to move them');
}
function packBar(){
 const bar=$('pack-bar');bar.replaceChildren();
 const placed=packStickers().length;
 // With nothing placed yet, the gallery opens ready to mark stickers.
 if(!picking&&!placed)picking={chosen:[]};
 const actions=el('div',undefined,'pack-actions');
 if(picking){
  const n=picking.chosen.length;
  const place=button('Place on bottle',placeChosen,'primary');place.disabled=!n;
  if(placed)actions.append(button('Cancel',()=>{picking=null;gallery();}));
  actions.append(place);
  bar.append(el('strong','Choose up to '+maxStickers+' stickers'),actions,
   el('p',n?n+' of '+maxStickers+' chosen':'Tap the stickers you like below.','pack-status'));
 }else{
  actions.append(button('Change stickers',startPicking));
  bar.append(el('strong',placed+(placed===1?' sticker':' stickers')+' on your bottle'),actions,
   el('p',placed<maxStickers?'Up to '+maxStickers+' · tap a sticker to add it':'That is the most per bottle','pack-status'));
 }
 bar.classList.toggle('picking',Boolean(picking));
}
function gallery(){
 packBar();inkNote();
 const query=normalize($('search').value.trim()),list=$('cards');list.replaceChildren();
 let total=0,free=0;
 for(const row of itemsById.values()){
  if(isBase(row))continue;
  const max=qty(row),unused=available(row);total+=max;free+=unused.length;
  const families=stickerColors.get(row.id)||[];
  if((!showAllInks&&inkMismatch(row)&&!picking?.chosen.includes(row.id)&&!state.items.some(p=>p.item===row.id))||(cat!=='Todas'&&cat!==row.category)||!normalize(row.name).includes(query))continue;
  const sample=actualSlot(row,unused[0]||row.id+':0');
  // While choosing a pack, stickers already on this design count as free to choose again.
  const ready=picking?slots(row).length>0:unused.length>0,chosen=Boolean(picking?.chosen.includes(row.id));
  const card=el('article',undefined,'card'+(ready?'':' spent')+(chosen?' chosen':''));
  const add=el('button',undefined,'add');add.type='button';add.disabled=!ready;
  add.setAttribute('aria-label',(picking?(chosen?'Unselect ':'Select '):'Place ')+row.name+', '+sizeSummary(row)+', '+unused.length+' available');
  if(picking)add.setAttribute('aria-pressed',String(chosen));
  add.draggable=!picking&&!!unused.length;
  add.addEventListener('click',()=>{
   if(picking)toggleChosen(row);
   else previewCandidate(row,unused[0]);
  });
  add.addEventListener('dragstart',e=>{
   e.dataTransfer.setData('application/dtf-piece',JSON.stringify([row.id,unused[0]]));
   e.dataTransfer.effectAllowed='copy';
  });
  const img=el('img');img.src=sample.v.src;img.alt='';img.draggable=false;img.loading='lazy';
  const art=el('div',undefined,'art');art.append(img);
  art.style.background=finish[state.cup.color].css; // preview on the chosen bottle color
  // Cards show the art only; the name and sizes appear once the sticker is on the bottle.
  add.title=row.name;
  add.append(art);
  const left=picking?slots(row).length:unused.length;
  const count=el('span',chosen?'✓ '+(picking.chosen.indexOf(row.id)+1):left?left+' left':'Out of stock','count');count.title='Copies you can still add';
  const info=button('···',()=>detail(row.id),'info');info.setAttribute('aria-label','See sizes and quantity for '+row.name);
  card.append(add,count,info);list.append(card);
 }
 const designs=[...itemsById.values()].filter(row=>!isBase(row)).length;
 $('stock-summary').textContent=stockState==='offline'?'Live stock is unavailable · '+designs+' phrases and icons':free+' copies in stock · '+designs+' phrases and icons';
 $('empty').hidden=list.children.length!==0;
}
function sizeSummary(row){
 const seen=new Set(),parts=[];
 for(const slot of slots(row).length?slots(row):[row.id+':0']){
  // Widths in inches, as on Mily's size sheet.
  const {v,w}=actualSlot(row,slot),size=Number((w/25.4).toFixed(1)).toLocaleString('en-US')+'″';
  if(seen.has(size))continue;seen.add(size);
  parts.push((['Small','Medium','Large'].includes(v.label)?v.label[0]+' ':'')+size);
 }
 return parts.join(' · ')+' wide';
}
const imgs=new Map(), rotated=new Map(), masks=new Map();
function getImage(src){
 if(imgs.has(src))return imgs.get(src);
 const img=new Image();
 img.onload=()=>{dirty=true;request()};
 img.src=src;imgs.set(src,img);
 return img;
}
function drawable(v,deg,w,h){
 const a=getImage(v.src);
 if(!a.complete||!a.naturalWidth)return null;
 const cache=v.src.length+'/'+v.id+'/'+deg+'/'+w+'/'+h;
 if(rotated.has(cache))return rotated.get(cache);
 const t=rad(deg);
 const rw=Math.abs(w*Math.cos(t))+Math.abs(h*Math.sin(t)),rh=Math.abs(w*Math.sin(t))+Math.abs(h*Math.cos(t));
 const density=clamp(5,1,1050/Math.max(rw,rh));
 const cv=document.createElement('canvas');cv.width=Math.max(1,Math.ceil(rw*density)+2);cv.height=Math.max(1,Math.ceil(rh*density)+2);
 const ct=cv.getContext('2d');ct.translate(cv.width/2,cv.height/2);ct.rotate(t);ct.drawImage(a,-w*density/2,-h*density/2,w*density,h*density);
 const stored={cv,w:cv.width/density,h:cv.height/density};
 if(rotated.size>100)rotated.clear();rotated.set(cache,stored);
 return stored;
}
function composeAtlas(txContext=tx,cup=state.cup,items=state.items,measure=actual){
 const W=txContext.canvas.width,H=txContext.canvas.height;
 txContext.clearRect(0,0,W,H);
 for(const p of items){
  const {v,w,h}=measure(p),art=drawable(v,p.rot,w,h);
  if(!art)continue;
  const top=(p.v-art.h/2/cup.height)*H;
  const height=art.h/cup.height*H;
  const lo=Math.max(0,Math.floor(top)),hi=Math.min(H,Math.ceil(top+height));
  for(let y=lo;y<hi;y+=2){
   const x=p.u*W,wide=art.w/(TAU*cupRadius(cup,(y+1)/H))*W;
   const sy=clamp((y-top)/height*art.cv.height,0,art.cv.height-.001);
   const sh=Math.min(art.cv.height-sy,2/height*art.cv.height);
   if(sh<=0)continue;
   const dh=Math.min(2,hi-y);
   const draw=offset=>txContext.drawImage(art.cv,0,sy,art.cv.width,sh,x-wide/2+offset,y,wide,dh);
   draw(0);if(x-wide/2<0)draw(W);if(x+wide/2>W)draw(-W);
  }
 }
}
function drawHandleWrap(ctx,atlas,x,y,w,h){
 const split=atlas.width*WRAP_SEAM,firstWidth=w*(1-WRAP_SEAM);
 ctx.drawImage(atlas,split,0,atlas.width-split,atlas.height,x,y,firstWidth,h);
 ctx.drawImage(atlas,0,0,split,atlas.height,x+firstWidth,y,w-firstWidth,h);
}
function drawFlat(){
 const cv=flat, ctx=flatCtx,rect=cv.getBoundingClientRect();if(!rect.width||!rect.height)return;
 const dpr=Math.min(devicePixelRatio||1,2),w=rect.width,h=rect.height;
 const W=Math.round(w*dpr),H=Math.round(h*dpr);
 if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const ratio=state.cup.top*Math.PI/state.cup.height;
 const width=Math.max(40,Math.min(w-57,(h-112)*ratio));
 const height=width/ratio;
 const x=(w-width)/2,y=(h-height)/2-6;
 flatBox={x,y,width,height};
 ctx.fillStyle=finish[state.cup.color].css;ctx.fillRect(x,y,width,height);
 drawHandleWrap(ctx,texture,x,y,width,height);
 ctx.strokeStyle='#3922316b';ctx.setLineDash([5,5]);ctx.strokeRect(x,y,width,height);ctx.setLineDash([]);
 ctx.font='12px system-ui';ctx.fillStyle='#493843';ctx.textAlign='center';
 ctx.fillText('Flat bottle wrap',w/2,y-13);
 ctx.textAlign='left';ctx.fillText('Back',x,y+height+18);
 ctx.textAlign='right';ctx.fillText('Back',x+width,y+height+18);
 const p=current();
 if(p){
  const a=actual(p),cx=x+mod(p.u-WRAP_SEAM,1)*width,cy=y+p.v*height,ww=a.w/(TAU*cupRadius(state.cup,p.v))*width,hh=a.h/state.cup.height*height;
  ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();
  for(const off of [-width,0,width]){
   ctx.save();ctx.translate(cx+off,cy);ctx.rotate(rad(p.rot));
   ctx.lineWidth=1.5;ctx.strokeStyle='#f3e7f6';ctx.setLineDash([4,3]);
   ctx.strokeRect(-ww/2-3,-hh/2-3,ww+6,hh+6);ctx.restore();
  }
  ctx.restore();
 }
}
function draw(){
 frame=0;
 if(dirty){composeAtlas();model?.upload();dirty=false;}
 if(view==='3d'&&model?.gl){
  if(modelDirty){model.build(state.cup);modelDirty=false;}
  model.draw(state.cup,rad(state.yaw),finish[state.cup.color].rgb,{width:modelCanvas.clientWidth,height:modelCanvas.clientHeight,zoomFactor:modelCanvas.clientWidth<650?.95:.90});
 }else if(view==='flat'){drawFlat();}
}
function pointer(e){
 const box=e.currentTarget.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
 if(e.currentTarget===modelCanvas)return model?.hit(x,y);
 const b=flatBox;if(!b)return null;
 if(x<b.x||x>b.x+b.width||y<b.y||y>b.y+b.height)return null;
 return {u:mod((x-b.x)/b.width+WRAP_SEAM,1),v:(y-b.y)/b.height};
}
function findPlacement(loc){
 for(const p of [...state.items].reverse()){
  if(p.base)continue;
  const a=actual(p),angle=rad(p.rot);
  const x=(mod(loc.u-p.u+.5,1)-.5)*TAU*cupRadius(state.cup,loc.v),y=(loc.v-p.v)*state.cup.height;
  const rx=x*Math.cos(angle)+y*Math.sin(angle),ry=-x*Math.sin(angle)+y*Math.cos(angle);
  if(Math.abs(rx)>a.w/2||Math.abs(ry)>a.h/2)continue;
  const img=getImage(a.v.src);
  if(!img.complete||!img.naturalWidth)return p;
  if(!masks.has(a.v.src)){
   const c=document.createElement('canvas');c.width=Math.min(128,img.naturalWidth);c.height=Math.min(128,img.naturalHeight);
   const ct=c.getContext('2d',{willReadFrequently:true});ct.drawImage(img,0,0,c.width,c.height);
   masks.set(a.v.src,{w:c.width,h:c.height,arr:ct.getImageData(0,0,c.width,c.height).data});
  }
  const m=masks.get(a.v.src);
  const nx=clamp(Math.floor((rx/a.w+.5)*m.w),0,m.w-1),ny=clamp(Math.floor((ry/a.h+.5)*m.h),0,m.h-1);
  for(let d=-2;d<=2;d++)for(let e=-2;e<=2;e++){
   const i=clamp(nx+d,0,m.w-1),j=clamp(ny+e,0,m.h-1);
   if(m.arr[(j*m.w+i)*4+3]>65)return p;
  }
 }
 return null;
}
function touchMidpointX(points=touches){
 const [a,b]=points.values();
 return b===undefined?null:(a+b)/2;
}
for(const c of [modelCanvas,flat]){
 c.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  const touch=e.pointerType==='touch';
  if(touch&&c===modelCanvas){
   if(touches.size>=2)return;
   touches.set(e.pointerId,e.clientX);c.setPointerCapture(e.pointerId);
   const x=touchMidpointX();
   if(x!==null){
    if(!orbit)orbit={x,yaw:state.yaw};
    orbitUsed=true;gesture=null;return;
   }
   if(orbitUsed)return;
  }
  const loc=pointer(e);
  if(pending&&loc&&!touch){addPiece(itemsById.get(pending.item),pending.slot,loc.u,loc.v);return;}
  const placing=Boolean(touch&&pending);
  const p=!placing&&loc&&findPlacement(loc);
  selected=p?.id||null;inspector();controls();request();
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:state.yaw,p,loc,placing,started:false,uv:p?{u:p.u,v:p.v}:null};
  c.setPointerCapture(e.pointerId);
 });
 c.addEventListener('pointermove',e=>{
  if(touches.has(e.pointerId)){
   touches.set(e.pointerId,e.clientX);
   if(orbit){
    const x=touchMidpointX();
    if(x!==null)setYaw(orbit.yaw-(x-orbit.x)*.63);
    return;
   }
   if(orbitUsed)return;
  }
  if(!gesture||gesture.id!==e.pointerId)return;
  const g=gesture;
  if(Math.hypot(e.clientX-g.x,e.clientY-g.y)<3&&!g.started)return;
  if(g.placing){g.started=true;return;}
  if(g.p){
   const loc=pointer(e);if(!loc)return;
   if(!g.started){remember();g.started=true;}
   g.p.u=mod(g.uv.u+(loc.u-g.loc.u),1);g.p.v=g.uv.v+(loc.v-g.loc.v);fitPiece(g.p);
   dirty=true;request();
  }else if(c===modelCanvas){
   g.started=true;setYaw(g.yaw-(e.clientX-g.x)*.52);
  }
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])c.addEventListener(event,e=>{
  if(touches.delete(e.pointerId)){
   if(touches.size<2)orbit=null;
   if(touches.size===0)orbitUsed=false;
  }
  if(gesture?.id!==e.pointerId)return;
  const g=gesture;gesture=null;
  if(event==='pointerup'&&g.placing&&!g.started&&pending){
   const loc=pointer(e);
   if(loc)addPiece(itemsById.get(pending.item),pending.slot,loc.u,loc.v);
  }
  queueSave();
 });
 c.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('application/dtf-piece')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
 c.addEventListener('drop',e=>{
  const loc=pointer(e);if(!loc)return;
  const payload=e.dataTransfer.getData('application/dtf-piece');if(!payload)return;
  e.preventDefault();
  try{const [id,slot]=JSON.parse(payload);if(itemsById.has(id))addPiece(itemsById.get(id),slot,loc.u,loc.v);}catch{}
 });
 c.addEventListener('keydown',e=>{
  if(pending&&(e.key==='Enter'||e.key===' ')){
   e.preventDefault();addPiece(itemsById.get(pending.item),pending.slot);return;
  }
  const p=current(), arrows={ArrowLeft:[-.008,0],ArrowRight:[.008,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]};
  if(p&&arrows[e.key]){
   e.preventDefault();remember();p.u+=arrows[e.key][0];p.v+=arrows[e.key][1];fitPiece(p);render();
  }else if(c===modelCanvas&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
   e.preventDefault();setYaw(state.yaw+(e.key==='ArrowLeft'?-10:10));
  }
  else if(['Backspace','Delete'].includes(e.key)&&p){e.preventDefault();removePiece();}
  else if(e.key==='Escape'){pending=null;controls();inspector();}
 });
}
const dlg=$('dialog');
function openDialog(title,body){
 dlg.classList.remove('cart-dialog','portraits-dialog');
 dlg.replaceChildren(el('h2',title),body);
 if(!dlg.open)dlg.showModal();
}
function closeDialog(){dlg.close()}
// On phones dialogs are bottom sheets: drag the top edge down to close.
{
 let start=null;
 dlg.addEventListener('pointerdown',e=>{
  if(!mobileLayout.matches||dlg.scrollTop>0||e.clientY-dlg.getBoundingClientRect().top>36)return;
  start={y:e.clientY,id:e.pointerId};dlg.setPointerCapture(e.pointerId);dlg.classList.add('dragging');
 });
 dlg.addEventListener('pointermove',e=>{
  if(start?.id===e.pointerId)dlg.style.translate='0 '+Math.max(0,e.clientY-start.y)+'px';
 });
 const end=e=>{
  if(start?.id!==e.pointerId)return;
  const moved=e.clientY-start.y;start=null;dlg.classList.remove('dragging');dlg.style.translate='';
  if(e.type==='pointerup'&&moved>90)closeDialog();
 };
 dlg.addEventListener('pointerup',end);dlg.addEventListener('pointercancel',end);
}
function formLabel(text,input){
 const l=el('label',text);l.append(input);return l;
}
function numeric(min,max,value,step='.1'){
 const i=el('input');i.type='number';i.min=min;i.max=max;i.step=step;i.required=true;i.value=value;return i;
}
function dropdown(options){
 const select=el('select');
 for(const [v,name] of options){const o=el('option',name);o.value=v;select.append(o);}
 return select;
}
function footer(...children){const f=el('footer');f.append(...children);return f}
function submit(label){const b=el('button',label,'primary');b.type='submit';return b}
function detail(id){
 const row=itemsById.get(id),box=el('div'),free=available(row);
 const used=state.items.filter(p=>p.item===id);
 box.append(el('p',(liveStock(row)?free.length+' in stock':free.length+' available')+' · '+used.length+' on the bottle'));
 const list=el('div',undefined,'detail-list');
 for(const [k,variant] of row.variants.entries()){
  const left=free.filter(slot=>jOf(slot)%row.variants.length===k);
  const {v,w,h,measured}=actualSlot(row,left[0]||row.id+':'+k);
  const item=el('div',undefined,'detail-item'),pic=el('img'),meta=el('div');
  pic.src=v.src;pic.alt='';pic.draggable=false;
  meta.append(el('strong',variant.label||(row.variants.length>1?'Size '+(k+1):'Sticker')),
   el('div',mm(w)+' × '+mm(h)+' mm'+(measured?' · measured':'')+' · '+(left.length?left.length+' left':'out of stock')));
  const action=el('div',undefined,'row');
  const choose=button('Place',()=>{closeDialog();previewCandidate(row,left[0]);});
  choose.disabled=!left.length;action.append(choose);
  item.append(pic,meta,action);list.append(item);
 }
 box.append(list,footer(button('Close',closeDialog)));
 openDialog(row.name,box);
}
function productDetails(){
 const box=el('div');
 box.append(el('p','Insulated stainless steel water bottle with a push-button lid: sip through the built-in straw or tilt back and swig from the spout. Start with a color palette, then add phrases and icons on top.'));
 const specs=el('dl',undefined,'product-specs');
 for(const [label,value] of [
  ['Bottle','Owala FreeSip 24 oz'],
  ['Capacity','24 fl oz (approx. 710 mL)'],
  ['Height','27.1 cm (10.7 in)'],
  ['Diameter','7.9 cm (3.1 in)'],
  ['Lid','Push-button flip lid with straw and spout, carry loop'],
  ['Color',Object.values(finish).map(f=>f.name).join(', ')],
  ['Personalization','Color palette, phrases and icons on the bottle body']
 ]){
  const row=el('div');row.append(el('dt',label),el('dd',value));specs.append(row);
 }
 const source=el('a','Owala FreeSip specifications','source-link');
 source.href='https://owalalife.com/products/freesip';source.target='_blank';source.rel='noopener noreferrer';
 box.append(specs,source,el('p',workshopNote,'fine-print'));
 box.append(footer(button('Close',closeDialog),button('Custom order',customOrder,'primary')));
 openDialog('Personalized bottle',box);
}
function customOrder(){
 const box=el('div');
 const chat=whatsappLink('Hi milyenzo_! I would like a made-to-order bottle design.');
 box.append(el('p','Want a made-to-order design? Tell us what you have in mind'+(chat?' on WhatsApp':' on Instagram')+'. You can send a screenshot of your design as a reference.'));
 const link=el('a',chat?'Open WhatsApp':'Open Instagram · @milyenzo_','order-link');
 link.href=chat||instagram;link.target='_blank';link.rel='noopener noreferrer';
 box.append(footer(button('Close',closeDialog),button('Custom portraits',customPortraits),link));
 openDialog('Custom order',box);
}
// Custom portraits: a promo preview of Mily's painted portraits. Add new examples here (files go in promo/).
const portraitExamples=[
 {src:'promo/portrait-pug.webp',alt:'Painted pug portrait on a cream tumbler, next to the original photo'},
 {src:'promo/portrait-girl.webp',alt:'Painted portrait of a girl with a tiara on a black tumbler, next to the original photo'},
 {src:'promo/portrait-poodle.webp',alt:'Painted poodle portrait on a mauve tumbler, next to the original photo'},
];
function customPortraits(){
 const box=el('div');
 const grid=el('div',undefined,'portrait-grid');grid.hidden=!portraitExamples.length;
 grid.dataset.count=portraitExamples.length;
 for(const [k,ex] of portraitExamples.entries()){
  const card=el('figure',undefined,'portrait-card'+(k===1||portraitExamples.length===1?' featured':''));
  const img=el('img');img.src=ex.src;img.alt=ex.alt;img.loading='lazy';img.decoding='async';img.width=1122;img.height=1402;
  card.append(img);grid.append(card);
 }
 const tagline=el('p',undefined,'portrait-tagline');tagline.hidden=!portraitExamples.length;
 typeTagline(tagline,'From your photo to your tumbler');
 const chat=whatsappLink('Hi milyenzo_! I would like a custom portrait from my photo.');
 const link=el('a',chat?'Order on WhatsApp':'Order on Instagram · @milyenzo_','order-link');
 link.href=chat||instagramChat;link.target='_blank';link.rel='noopener noreferrer';
 box.append(grid,tagline,el('p','Your favorite photo, turned into a painted-style portrait and printed on your tumbler. A gift they\'ll keep forever.','portrait-text'),footer(button('Close',closeDialog),link));
 openDialog('Custom portraits',box);
 dlg.classList.add('portraits-dialog');
}
// Types the tagline letter by letter (shows it at once for people who prefer less motion).
function typeTagline(node,text){
 node.setAttribute('aria-label',text);
 const shown=el('span');shown.setAttribute('aria-hidden','true');node.append(shown);
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){shown.textContent=text;node.classList.add('done');return;}
 let i=0;
 const step=()=>{if(!node.isConnected)return;shown.textContent=text.slice(0,++i);if(i<text.length)setTimeout(step,text[i-1]===' '?55:32);else node.classList.add('done');};
 setTimeout(step,250);
}
function makeLettering(text,ink,size){
 const maxWidth=Math.min(92,Math.PI*state.cup.top*.33);
 const density=12,cv=document.createElement('canvas'),ctx=cv.getContext('2d');
 const fontSize=size*density,fontSpec='400 '+fontSize+'px '+handwriting;
 const lineHeight=Math.round(fontSize*.94);
 const width=Math.ceil(maxWidth*density);
 ctx.font=fontSpec;
 const lines=[];
 for(const key of text.split(/\n/)){
  let line='';
  for(const word of key.trim().split(/\s+/)){
   if(ctx.measureText([line,word].filter(Boolean).join(' ')).width>width-24&&line){
    lines.push(line);line=word;
   }else line=[line,word].filter(Boolean).join(' ');
  }
  lines.push(line);
 }
 const pad=14;
 cv.width=width;cv.height=lines.length*lineHeight+fontSize+pad;
 ctx.font=fontSpec;ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='alphabetic';
 lines.forEach((line,i)=>ctx.fillText(line,width/2,Math.round(fontSize*.94)+i*lineHeight,width-pad*2));
 const data=ctx.getImageData(0,0,cv.width,cv.height).data;
 let x0=cv.width,y0=cv.height,x1=-1,y1=-1;
 for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++)if(data[(y*cv.width+x)*4+3]>17){
  x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
 }
 if(x1<0)return null;
 const trimmed=document.createElement('canvas');trimmed.width=x1-x0+3;trimmed.height=y1-y0+3;
 trimmed.getContext('2d').drawImage(cv,x0,y0,x1-x0+1,y1-y0+1,1,1,x1-x0+1,y1-y0+1);
 return {canvas:trimmed,w:trimmed.width/density,h:trimmed.height/density};
}
function writeText(){
 const form=el('form'),input=el('textarea',undefined,'text-input');
 input.rows=2;input.maxLength=54;input.required=true;input.placeholder='Your name or a short phrase';
 const color=dropdown([['#2b2030','Black'],['#fff9ee','Ivory'],['#c8a8ed','Lilac'],['#f4a8d0','Pink']]);
 if(inkFor(state.cup.color)==='white')color.value='#fff9ee';
 const size=dropdown([['13','Small'],['18','Medium'],['23','Large']]);
 size.value='18';
 const options=el('div',undefined,'form-options');options.append(formLabel('Color',color),formLabel('Size',size));
 const preview=el('div','Your phrase','text-preview');
 let piece=null;
 function update(){
  const text=input.value.trim().split(/\n/).slice(0,3).join('\n');
  piece=text?makeLettering(text,color.value,+size.value):null;
  preview.replaceChildren(piece?piece.canvas:document.createTextNode('Your phrase'));
 }
 form.append(formLabel('Your text',input),options,preview);
 const order=button('Custom order',customOrder);
 form.append(footer(order,button('Cancel',closeDialog),submit('Place text')));
 for(const control of [input,size,color])control.addEventListener('input',update);
 form.addEventListener('submit',event=>{
  event.preventDefault();if(!piece)return;
  if(piece.h>state.cup.height){showToast('Choose a shorter phrase or a smaller size.');return;}
  const id='custom-'+uid(),name=input.value.trim().replace(/\s+/g,' ');
  const lettering={id,w:+piece.w.toFixed(1),h:+piece.h.toFixed(1),src:piece.canvas.toDataURL('image/png'),label:'',measured:true};
  remember();state.custom.push({id,name,category:'Frases',variants:[lettering]});
  closeDialog();render(true,true);previewCandidate(itemsById.get(id),id+':0');
 });
 openDialog('Add lettering',form);
 document.fonts.load('400 24px '+handwriting).then(update);
 input.focus();
}
const formerExample=[
 [14,.936,.135,-23],[3,.028,.183,0],[19,.136,.11,4],[63,.133,.313,-12],
 [9,.012,.442,13],[62,.959,.409,-5],[51,.086,.448,0],[54,.014,.456,-4],[18,.219,.438,7],
 [47,.155,.516,8],[29,.873,.511,-12],[46,.07,.639,8],[2,.949,.669,-12],[5,.165,.68,-12],
 [50,.023,.838,19],[82,.029,.916,-3],[39,.113,.789,10],[55,.616,.366,2],
 [10,.522,.575,-12],[71,.641,.622,4],[71,.700,.662,-7],[84,.345,.37,6],[84,.405,.29,0],[84,.463,.421,3],
 [20,.559,.826,-5],[61,.357,.809,5],[32,.753,.35,0],[65,.323,.595,-9],[7,.604,.164,-7]
];
function removeUneditedExample(){
 if(state.anchor||state.calibration!==1||state.custom.length||Object.keys(state.adjustments).length||Object.keys(state.dimensions).length)return;
 const seen=new Set();
 const original=formerExample.filter(([id])=>{
  const row=itemsById.get(String(id));if(!row)return false;
  const count=[...seen].filter(slot=>slot.startsWith(row.id+':')).length;
  if(count>=row.variants.length)return false;
  seen.add(row.id+':'+count);return true;
 });
 if(state.items.length!==original.length)return;
 const unchanged=state.items.every((p,i)=>{
  const [id,u,v,rot]=original[i];
  if(p.item!==String(id)||Math.abs(u-p.u)>1e-7||rot!==p.rot)return false;
  const a=actual(p),t=rad(rot),side=(Math.abs(a.w*Math.sin(t))+Math.abs(a.h*Math.cos(t)))/2/state.cup.height/1.4;
  const room=Math.min(.48,side+.002);
  return Math.abs(p.v-clamp(v,room,1-room))<.001;
 });
 if(unchanged)state.items=[];
}
// Color palettes: fixed combos of strokes, drops, hearts and shapes that go together.
// They form the base of every bottle; phrases and icons from the gallery go on top.
const baseIds=new Set([9,10,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,84,86,87,88,89,91,92].map(String));
const isBase=row=>Boolean(row)&&baseIds.has(row.id);
const styles=[
 {id:'pastel',title:'Pastel Dream',cup:'white',colors:['mint','lilac','pink','yellow','blue'],
  sweep:[26,87,20,27],shapes:[22,24,25,21,10,44,23],small:[18,15,16,42,89,91,29,19,39,43]},
 {id:'citrus',title:'Sunny Citrus',cup:'sage',colors:['yellow','peach'],
  sweep:[35,87,14,34],shapes:[9,21,28],small:[84,19,15,29,31,36,41,92,40]},
 {id:'berry',title:'Berry Bloom',cup:'taupe',colors:['berry','pink','lilac'],
  sweep:[86,30,88,26],shapes:[48,10,24,25,46],small:[37,17,47,49,38,39,43,89,18,91]},
 {id:'ocean',title:'Ocean Breeze',cup:'black',colors:['blue','mint','lilac'],
  sweep:[50,20,27],shapes:[44,22,23,45,25],small:[42,49,91,32,19,16,29]},
 {id:'sunset',title:'Sunset',cup:'taupe',colors:['peach','pink','lilac'],
  sweep:[14,26],shapes:[9,10,24,25],small:[36,41,92,38,47,15,18,89]},
 {id:'none',title:'No palette',cup:'white',colors:[],sweep:[],shapes:[],small:[]},
];
const paletteIndex=new Map(styles.map((style,i)=>[style.id,i]));
const cupOf=key=>styles[paletteIndex.get(key)].cup;
const titleOf=key=>styles[paletteIndex.get(key)].title;
const paletteLabel=key=>paletteIndex.has(key)&&key!=='none'?titleOf(key)+' palette':'';
// Color families of the stickers in stock, shown and filterable in the gallery.
const colorFamilies={
 yellow:{name:'Yellow',css:'#f4d65e'},peach:{name:'Peach',css:'#f6a77c'},red:{name:'Red',css:'#d9564f'},
 pink:{name:'Pink',css:'#f6b3cf'},berry:{name:'Berry',css:'#9c2f5f'},lilac:{name:'Lilac',css:'#b79be0'},
 mint:{name:'Mint',css:'#9fe0c8'},blue:{name:'Blue',css:'#4fa9dc'},black:{name:'Black',css:'#25222b'},white:{name:'White',css:'#ffffff'},
};
const stickerColors=(()=>{
 const groups={
  yellow:[15,19,21,28,29,31,34,35,40,51,80,84,87,94],
  peach:[9,14,31,36,41,80,92],
  red:[5,51,94],
  pink:[10,16,18,24,26,38,40,43,67,88,89],
  berry:[17,37,47,48,49,86],
  lilac:[25,30,32,39,46,91],
  mint:[22,23,27,42,49,50,71],
  blue:[20,44,45,50,51,94],
  black:[3,4,6,8,11,13,33,52,54,57,58,60,61,64,67,69,74,76,80,81,83,85,93],
  white:[1,2,7,12,53,55,56,59,62,63,65,66,68,70,72,73,75,77,78,79,82,90],
 };
 const map=new Map();
 for(const [family,ids] of Object.entries(groups))for(const id of ids){
  const list=map.get(String(id))||[];list.push(family);map.set(String(id),list);
 }
 return map;
})();
let recentStyle=-1;
const randomized=(values,random=Math.random)=>values.map(value=>[random(),value]).sort((a,b)=>a[0]-b[0]).map(entry=>entry[1]);
function footprint(p,cup=state.cup){
 const a=actual(p),t=rad(p.rot),sin=Math.abs(Math.sin(t)),cos=Math.abs(Math.cos(t));
 const halfV=(a.w*sin+a.h*cos)/(2*cup.height);
 const radius=Math.min(cupRadius(cup,p.v-halfV),cupRadius(cup,p.v+halfV));
 return {u:p.u,v:p.v,hu:(a.w*cos+a.h*sin)/(2*TAU*radius),hv:halfV};
}
function overlaps(a,b,pad=.010){
 return Math.abs(mod(a.u-b.u+.5,1)-.5)<a.hu+b.hu+pad&&Math.abs(a.v-b.v)<a.hv+b.hv+pad;
}
function suggestLayout(color,styleIndex,random=Math.random){
 const result=[],cup={...state.cup,color};
 const style=styles[styleIndex];
 const taken=new Set(state.items.filter(p=>!p.base).map(p=>p.slot));
 const used=new Set(),occupied=[
  {u:WRAP_SEAM,v:.156,hu:.023,hv:.045},
  {u:WRAP_SEAM,v:.680,hu:.023,hv:.045}
 ];
 const turn=random()<.5?-1:1;
 function place(ids,u,v,spreadU,spreadV,tilt=10){
  for(const id of randomized(ids,random)){
   const row=itemsById.get(String(id));
   if(!isBase(row)||used.has(row.id))continue;
   const slot=slots(row).find(x=>!taken.has(x));if(!slot)continue;
   for(let n=0;n<25;n++){
    const ru=n?(random()*2-1)*spreadU:0,rv=n?(random()*2-1)*spreadV:0;
    const p={id:uid(),item:row.id,slot,u:mod(turn*u+ru,1),v:v+rv,rot:Math.round((random()*2-1)*tilt),base:true};
    const box=footprint(p,cup);
    if(box.v-box.hv<.038||box.v+box.hv>.959||box.hu>.20||occupied.some(other=>overlaps(box,other)))continue;
    result.push(p);occupied.push(box);used.add(row.id);return;
   }
  }
 }
 // Modeled on Mily's finished bottles: about nine color pieces around the whole wrap. A few
 // large strokes and blots alternate top and bottom (phrases sit on them), a few mid-size shapes,
 // and a handful of hearts, stars and spirals big enough to read; no confetti of tiny accents.
 for(const [u,v] of [[-.093,.765],[.405,.815],[.72,.155],[.2,.2]])place(style.sweep,u,v,.11,.135,25);
 for(const [u,v] of [[.02,.53],[.51,.58],[.75,.71]])place(style.shapes,u,v,.13,.12,29);
 const readable=style.small.filter(id=>{const v=itemsById.get(String(id))?.variants.at(-1);return v&&Math.max(v.w,v.h)>=14;});
 for(const [u,v] of [[.3,.4],[.88,.36],[.6,.3]])place(readable.length>=2?readable:style.small,u,v,.12,.14,27);
 return result;
}
function applySuggestion(color,index,items){
 const palette=styles[index];
 remember();
 state.cup.color=color;state.palette=palette.id;
 // The palette sits behind; phrases and icons the customer already placed stay on top.
 state.items=[...clone(items),...state.items.filter(p=>!p.base)];
 selected=null;pending=null;state.yaw=0;
 if(view==='artist')switchView('3d');
 render(true);
 showToast(palette.id==='none'?'Plain bottle · add phrases and icons from the Gallery':palette.title+' · '+items.length+' color pieces');
}
// Shuffle moves the chosen stickers to new spots; the palette and the sticker choice stay the same.
function shuffleLayout(){
 const stickers=packStickers();
 if(!stickers.length){showToast('Choose your stickers first.');goStickers();setGallery(true);return;}
 remember();
 scatterStickers(stickers.map(p=>[p.item,p.slot]));
 selected=null;pending=null;
 if(inPicker())switchView(lastStudioView);
 render(true);
 showToast('Stickers shuffled · same stickers, new spots');
}
const artistPicks=new Map();
const artistCards=new Map();
const artistLikesKey='milyenzo-artist-likes-v2';
const artistLikes=new Set();
try{
 const savedLikes=JSON.parse(localStorage.getItem(artistLikesKey)||'[]');
 if(Array.isArray(savedLikes))for(const key of savedLikes)if(paletteIndex.has(key))artistLikes.add(key);
}catch{}
let selectedArtistColor=null;
let artistRenderer=null,artistTexture=null,artistContext=null,artistKey='',artistModelKey='',uploadedPick=null;
function seeded(seed){
 return ()=>{
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
 };
}
function initArtistRenderer(){
 if(artistRenderer)return;
 artistTexture=document.createElement('canvas');artistTexture.width=1024;artistTexture.height=1024;
 artistContext=artistTexture.getContext('2d');
 try{artistRenderer=new Tumbler(document.createElement('canvas'),artistTexture);}catch{artistRenderer={};}
}
function paintArtist(key){
 const pick=artistPicks.get(key),canvas=artistCards.get(key)?.canvas,color=state.cup.color;
 if(!pick?.atlas||!canvas?.isConnected)return;
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d');
 ctx.clearRect(0,0,w,h);
 const cup={...state.cup,color};
 const shadow=ctx.createRadialGradient(w/2,h*.909,2,w/2,h*.909,w*.23);
 shadow.addColorStop(0,'#402b5d45');shadow.addColorStop(1,'#402b5d00');
 ctx.save();ctx.translate(0,h*.909);ctx.scale(1,.25);ctx.translate(0,-h*.909);
 ctx.fillStyle=shadow;ctx.fillRect(w*.2,h*.74,w*.6,h*.35);ctx.restore();
 if(artistRenderer.gl){
  const modelKey=[cup.top,cup.bottom,cup.height].join('/');
  if(modelKey!==artistModelKey){artistRenderer.build(cup);artistModelKey=modelKey;}
  if(uploadedPick!==pick){
   artistContext.clearRect(0,0,artistTexture.width,artistTexture.height);
   artistContext.drawImage(pick.atlas,0,0);artistRenderer.upload();uploadedPick=pick;
  }
  artistRenderer.draw(cup,rad(pick.camera.yaw),finish[color].rgb,{width:w,height:h,dpr:1});
  ctx.drawImage(artistRenderer.canvas,0,0);
 }else{
  const x=85,y=88,width=190,height=285,tw=pick.atlas.width,th=pick.atlas.height;
  const u=mod(pick.camera.yaw/360-.27,1),slice=.54;
  const first=Math.min(1-u,slice);
  ctx.fillStyle=finish[color].css;ctx.fillRect(x,y,width,height);
  ctx.drawImage(pick.atlas,u*tw,0,first*tw,th,x,y,width*first/slice,height);
  if(first<slice)ctx.drawImage(pick.atlas,0,0,(slice-first)*tw,th,x+width*first/slice,y,width*(slice-first)/slice,height);
 }
}
function previewArtist(key,pick){
 const imgsToLoad=pick.items.map(p=>getImage(actual(p).v.src).decode().catch(()=>{}));
 return Promise.all(imgsToLoad).then(()=>{
  if(artistPicks.get(key)!==pick)return;
  initArtistRenderer();
  const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=1024;
  composeAtlas(atlas.getContext('2d'),state.cup,pick.items);
  pick.atlas=atlas;paintArtist(key);
 });
}
function artistTurn(color,yaw){
 const pick=artistPicks.get(color),angle=mod(yaw,360);
 if(!pick||pick.camera.yaw===angle)return;
 pick.camera.yaw=angle;
 if(!pick.frame)pick.frame=requestAnimationFrame(()=>{
  pick.frame=0;if(artistPicks.get(color)===pick)paintArtist(color);
 });
}
function bindArtistOrbit(color,canvas){
 const points=new Map();
 let start=null,press=null;
 function begin(){
  const x=touchMidpointX(points)??points.values().next().value;
  const yaw=artistPicks.get(color)?.camera.yaw;
  start=x!==undefined&&yaw!==undefined?{x,yaw}:null;
 }
 canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||points.size>=2)return;
  press=points.size?null:{id:e.pointerId,x:e.clientX,y:e.clientY};
  points.set(e.pointerId,e.clientX);canvas.setPointerCapture(e.pointerId);begin();
 });
 canvas.addEventListener('pointermove',e=>{
  if(!points.has(e.pointerId)||!start)return;
  points.set(e.pointerId,e.clientX);
  if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>=6)press=null;
  if(press)return;
  const x=touchMidpointX(points)??e.clientX;
  artistTurn(color,start.yaw-(x-start.x)*.76);
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{
  if(press?.id===e.pointerId){
   if(event==='pointerup'&&Math.hypot(e.clientX-press.x,e.clientY-press.y)<6)selectArtist(color);
   press=null;
  }
  if(points.delete(e.pointerId))begin();
 });
 canvas.addEventListener('keydown',e=>{
  const cam=artistPicks.get(color)?.camera;if(!cam)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   e.preventDefault();artistTurn(color,cam.yaw+(e.key==='ArrowLeft'?-25:25));
  }
 });
}
function artistArrows(color){
 const item=el('div',undefined,'preview-orbit');
 for(const [dir,id,label] of [[-1,'left','left'],[1,'right','right']]){
  const b=button('',()=>{
   const cam=artistPicks.get(color)?.camera;if(cam)artistTurn(color,cam.yaw+dir*30);
  });
  b.append($(id).querySelector('svg').cloneNode(true));
  b.setAttribute('aria-label','Rotate the '+titleOf(color)+' bottle '+label);item.append(b);
 }
 return item;
}
function selectArtist(color){
 selectedArtistColor=color;
 for(const [key,card] of artistCards){
  const active=key===color;
  card.root.classList.toggle('is-selected',active);
  card.select.setAttribute('aria-pressed',String(active));
  card.badge.hidden=!active;
 }
 const open=$('artist-open'),shuffle=$('artist-shuffle');
 $('artist-action-bar').hidden=false;
 open.disabled=!artistPicks.has(color);
 open.setAttribute('aria-label','Use '+titleOf(color)+' and add stickers');
 shuffle.setAttribute('aria-label','Shuffle the '+titleOf(color)+' design');
}
function mixArtist(key,first=false){
 const styleIndex=paletteIndex.get(key),cup=state.cup.color;
 const finder=first?seeded(4319+styleIndex*6733):Math.random;
 const pick={styleIndex,items:suggestLayout(cup,styleIndex,finder),camera:{yaw:9}};
 artistPicks.set(key,pick);
 const card=artistCards.get(key);
 card.style.textContent=key==='none'?'Only your phrases and icons':pick.items.length+' color pieces';
 card.canvas.setAttribute('aria-label',titleOf(key)+' palette, '+finish[cup].name.toLowerCase()+' bottle · Drag sideways or use the arrows to rotate');
 previewArtist(key,pick);
}
function paletteSwatches(families){
 const row=el('span',undefined,'swatches');row.setAttribute('aria-hidden','true');
 for(const family of families){const dot=el('i');dot.style.background=colorFamilies[family].css;dot.title=colorFamilies[family].name;row.append(dot);}
 return row;
}
// Step 1: the bottle, shown plain in each color.
const tumblerCards=new Map();
function paintTumbler(color){
 const canvas=tumblerCards.get(color)?.canvas;
 if(!canvas?.isConnected)return;
 initArtistRenderer();
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d'),cup={...state.cup,color};
 ctx.clearRect(0,0,w,h);
 if(artistRenderer.gl){
  const modelKey=[cup.top,cup.bottom,cup.height].join('/');
  if(modelKey!==artistModelKey){artistRenderer.build(cup);artistModelKey=modelKey;}
  if(uploadedPick!=='blank'){artistContext.clearRect(0,0,artistTexture.width,artistTexture.height);artistRenderer.upload();uploadedPick='blank';}
  artistRenderer.draw(cup,rad(9),finish[color].rgb,{width:w,height:h,dpr:1});
  ctx.drawImage(artistRenderer.canvas,0,0);
 }else{ctx.fillStyle=finish[color].css;ctx.fillRect(85,88,190,285);}
}
function chooseTumbler(color){
 if(color!==state.cup.color){remember();state.cup.color=color;artistKey='';controls();request();queueSave();gallery();}
 for(const [key,card] of tumblerCards){
  const active=key===color;
  card.root.classList.toggle('is-selected',active);card.select.setAttribute('aria-pressed',String(active));card.badge.hidden=!active;
 }
}
function showTumblers(){
 if(!tumblerCards.size){
  for(const [color,info] of Object.entries(finish)){
   const card=el('article',undefined,'artist-card');card.dataset.finish=color;
   const preview=el('div',undefined,'artist-preview');
   const cv=el('canvas');cv.width=360;cv.height=470;cv.setAttribute('role','img');cv.setAttribute('aria-label',info.name+' bottle');
   cv.addEventListener('click',()=>chooseTumbler(color));
   const badge=el('span','Selected','artist-selected');badge.hidden=true;preview.append(cv,badge);
   const select=button('',()=>chooseTumbler(color),'artist-meta');
   const name=el('span',undefined,'artist-color'),dot=el('i',undefined,'color-dot');dot.style.background=info.css;
   name.append(dot,document.createTextNode(info.name));
   const n=bottlesInStock(color);
   select.append(name,el('span','Owala FreeSip 24 oz · straw, spout and carry loop'+(n===Infinity?'':n?' · '+n+' available':' · Sold out'),'artist-style'));
   card.append(preview,select);$('tumbler-grid').append(card);
   tumblerCards.set(color,{root:card,canvas:cv,select,badge});
  }
 }
 chooseTumbler(state.cup.color);
 for(const color of Object.keys(finish))paintTumbler(color);
}
function showArtist(){
 if(!artistCards.size){
  for(const palette of styles){
   const color=palette.id;
   const card=el('article',undefined,'artist-card');card.dataset.palette=color;
   const preview=el('div',undefined,'artist-preview');
   const cv=el('canvas');cv.width=360;cv.height=470;cv.setAttribute('role','img');cv.tabIndex=0;bindArtistOrbit(color,cv);preview.append(cv,artistArrows(color));
   const badge=el('span','Selected','artist-selected');badge.hidden=true;preview.append(badge);
   const like=button('',()=>{
    if(artistLikes.has(color))artistLikes.delete(color);else artistLikes.add(color);
    like.setAttribute('aria-pressed',String(artistLikes.has(color)));
    try{localStorage.setItem(artistLikesKey,JSON.stringify([...artistLikes]));}
    catch{showToast('Likes will stay available in this tab.');}
   },'artist-like');
   like.setAttribute('aria-label','Like '+palette.title);
   like.setAttribute('aria-pressed',String(artistLikes.has(color)));
   like.append($('artist-heart-icon').content.cloneNode(true));preview.append(like);
   const style=el('span',undefined,'artist-style'),select=button('',()=>selectArtist(color),'artist-meta');
   select.setAttribute('aria-pressed','false');
   select.append(el('span',palette.title,'artist-color'),paletteSwatches(palette.colors),style);
   card.append(preview,select);
   artistCards.set(color,{root:card,canvas:cv,style,select,badge});$('artist-grid').append(card);
  }
 }
 for(const card of artistCards.values())card.root.dataset.finish=state.cup.color;
 const nextKey=JSON.stringify([state.cup.color,state.cup.top,state.cup.bottom,state.cup.height,state.adjustments,state.dimensions,state.calibration,state.custom.map(row=>[row.id,row.variants[0].w,row.variants[0].h])]);
 if(nextKey===artistKey)return;
 artistKey=nextKey;
 for(const palette of styles)mixArtist(palette.id,true);
}
function clearLayout(){
 if(state.items.length)remember();
 state.items=[];state.palette='';picking=null;selected=null;pending=null;state.yaw=0;
 render(true);switchView('tumbler');showToast('Start by choosing your bottle');
}
$('undo').onclick=()=>{
 if(!history.length)return;
 state=history.pop();selected=null;pending=null;masks.clear();rotated.clear();
 $('undo').disabled=!history.length;render(true,true);if(inPicker())showPicker();
};
$('new').onclick=clearLayout;
$('shuffle').onclick=shuffleLayout;$('gallery-request').onclick=openGalleryRequest;
$('artist-open').onclick=()=>{
 const pick=artistPicks.get(selectedArtistColor);
 if(!pick)return;
 applySuggestion(state.cup.color,pick.styleIndex,pick.items);
 if(!mobileLayout.matches||!packStickers().length)setGallery(true);
};
$('artist-shuffle').prepend($('shuffle').querySelector('svg').cloneNode(true));
$('tumbler-next').onclick=()=>switchView('artist');
document.querySelectorAll('#steps [data-step]').forEach(b=>b.addEventListener('click',()=>{
 const step=b.dataset.step;
 if(step==='tumbler'||step==='artist')switchView(step);
 else if(step==='stickers'){if(inPicker())goStickers();}
 else addToCart();
}));
$('artist-shuffle').onclick=()=>{if(selectedArtistColor)mixArtist(selectedArtistColor);};
$('cart-toggle').onclick=openCart;
$('bag-tab').onclick=openCart;
$('studio-tab').onclick=()=>{
 setGallery(false);
 if(inPicker())switchView(lastStudioView);
};
mobileLayout.addEventListener('change',updateMobileNavigation);
$('add-to-cart').onclick=addToCart;
$('search').addEventListener('input',gallery);
$('filter').addEventListener('click',e=>{
 const b=e.target.closest('[data-cat]');if(!b)return;
 cat=b.dataset.cat;
 $('filter').querySelectorAll('button').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',x===b);});
 gallery();
});
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view)));
for(const [key,info] of Object.entries(finish)){
 const b=el('button',undefined);b.type='button';b.dataset.color=key;
 const dot=el('i',undefined,'color-dot');dot.style.background=info.css;b.append(dot,document.createTextNode(info.name));$('colors').append(b);
}
document.querySelectorAll('[data-color]').forEach(b=>b.addEventListener('click',()=>{
 if(b.dataset.color===state.cup.color)return;
 remember();state.cup.color=b.dataset.color;colorOpen=false;controls();request();queueSave();gallery();
}));
$('left').onclick=()=>setYaw(state.yaw-30);$('right').onclick=()=>setYaw(state.yaw+30);
$('front').onclick=()=>setYaw(0);
$('color-toggle').onclick=()=>{
 if(view==='artist')switchView('3d');
 colorOpen=!colorOpen;
 if(colorOpen)setGallery(false);
 controls();
};
$('color-close').onclick=()=>{colorOpen=false;controls();$('color-toggle').focus()};
$('product').onclick=productDetails;
$('add-text')&&($('add-text').onclick=writeText);
$('photo-toggle')&&($('photo-toggle').onclick=openPhotoPersonalization);
$('custom-order').onclick=customOrder;
$('portraits').onclick=customPortraits;
$('portraits-tab').onclick=customPortraits;
$('chat-tab').onclick=customOrder;
$('gallery-toggle').onclick=()=>setGallery(!galleryOpen,true);
$('gallery-close').onclick=()=>setGallery(false,true);
addEventListener('keydown',e=>{
 if(e.key!=='Escape'||dlg.open)return;
 if(galleryOpen)setGallery(false,true);
 else if(colorOpen){colorOpen=false;controls();$('color-toggle').focus();}
});
const saved=readLocal();if(saved)state=saved;
refreshData();
if(saved)removeUneditedExample();
const sharedDesign=readDesignLink();
if(sharedDesign){
 if(state.items.length)history.push(clone(state));
 state=sharedDesign;refreshData();clearDesignHash();
}else if(/[#&]d=/.test(location.hash)){clearDesignHash();setTimeout(()=>showToast('That design link could not be opened.'),0);}
loadStock();
$('undo').disabled=!history.length;
view=state.items.length?(model?.gl?'3d':'flat'):'tumbler';
if(sharedDesign)setTimeout(()=>showToast('Opened a shared design'+(history.length?' · Undo brings back yours':'')),0);
$('share').onclick=$('share-tray').onclick=()=>shareDesign();
new ResizeObserver(request).observe($('viewbox'));
render(true,true);
if(inPicker())showPicker();
