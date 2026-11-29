'use strict';
const $=id=>document.getElementById(id);
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const mm=n=>Number(n.toFixed(1)).toLocaleString('es-AR');
const key='taller-vasos-v1';
const instagram='https://www.instagram.com/milyenzo_/';
const workshopNote='Si alguna pieza se superpone con otra o queda en una zona donde no se puede aplicar, ajustaremos su ubicación en el taller. El resultado final puede variar un poco respecto de la vista previa.';
const handwriting=getComputedStyle(document.documentElement).getPropertyValue('--hand').trim();
const base={version:1,scaleRevision:3,cup:{top:94,bottom:67,height:181,color:'taupe'},calibration:1,anchor:'',items:[],custom:[],adjustments:{},dimensions:{},yaw:0};
const clone=structuredClone;
let state=clone(base), selected=null, view='3d', cat='Todas', history=[], pending=null, gesture=null, flatBox=null;
let galleryOpen=false, colorOpen=false;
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
 if(raw?.version!==1||!Array.isArray(raw.items))throw Error('Elegí un archivo de proyecto de milyenzo_ Lab.');
 const v=clone(base);
 for(const [k,min,max] of [['top',40,180],['bottom',32,180],['height',65,370]])v.cup[k]=validNumber(raw.cup?.[k],min,max)??base.cup[k];
 v.cup.color=Object.hasOwn(finish,raw.cup?.color)?raw.cup.color:base.cup.color;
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
  const cap=v.adjustments[p.item]??row.variants.length;
  if(!Number.isInteger(j)||j<0||j>=cap||(totals.get(p.item)||0)>=cap)return [];
  const u=validNumber(p.u,0,1),y=validNumber(p.v,0,1),rot=validNumber(p.rot,-360,360);
  if(u===null||y===null||rot===null)return [];
  used.add(p.slot);totals.set(p.item,(totals.get(p.item)||0)+1);
  const id=typeof p.id==='string'&&!usedPlacements.has(p.id)?p.id:uid();usedPlacements.add(id);
  return [{id,item:p.item,slot:p.slot,u,v:y,rot:mod(rot+180,360)-180}];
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
 catch{if(!storageFailed){storageFailed=true;showToast('Guardá el proyecto como archivo para conservar los cambios.');}}
}
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(save,230)}
addEventListener('pagehide',save);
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
function qty(row){return state.adjustments[row.id]??row.variants.length}
function slots(row){return Array.from({length:qty(row)},(_,j)=>row.id+':'+j)}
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
function controls(){
 document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===view;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active)});
 document.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.color===state.cup.color));
 modelCanvas.hidden=view!=='3d';flat.hidden=view!=='flat';$('artist').hidden=view!=='artist';
 $('turn').hidden=view!=='3d';
 $('color-panel').hidden=!colorOpen||view==='artist';
 $('color-toggle').setAttribute('aria-expanded',String(colorOpen&&view!=='artist'));
 $('current-swatch').style.background=finish[state.cup.color].css;
 $('hint').hidden=view==='artist';
 $('inspector').hidden=view==='artist'||(!current()&&!pending);
 $('viewbox').classList.toggle('turning',view==='3d');
 const degrees=Math.round(mod(state.yaw,360));
 $('angle').textContent=degrees+'°';
 $('hint').firstElementChild.textContent=pending?'Hacé clic sobre el vaso o el desplegado para ubicar la pieza.':view==='flat'?'Arrastrá una pieza para moverla. Los bordes izquierdo y derecho se unen.':'Deslizá hacia los lados para girar · En pantalla táctil, usá dos dedos.';
 $('size-status').textContent=state.anchor?'Escala ajustada con una medida':'Escala fotográfica estimada';
 updateCartHeader();
}
function setGallery(open,focus=false){
 galleryOpen=open;
 if(open&&colorOpen){colorOpen=false;controls();}
 $('gallery-panel').hidden=!open;
 $('gallery-toggle').setAttribute('aria-expanded',String(open));
 if(focus)(open?$('search'):$('gallery-toggle')).focus({preventScroll:true});
}
function switchView(next){
 if(next==='3d'&&!model?.gl){next='flat';showToast('Vista plana disponible. Este navegador no ofrece WebGL.');}
 view=next;if(view==='artist')colorOpen=false;controls();request();
 if(view==='artist'){setGallery(false);showArtist();}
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
  line.append(el('strong',pending?'Ubicá la pieza seleccionada':'Sin pieza seleccionada'));
  line.append(el('small',pending?itemsById.get(pending.item).name:'Elegí una pieza en la galería o usá el botón de mezclar.'));
  node.append(line);
  if(pending) node.append(button('Cancelar',()=>{pending=null;controls();inspector();}));
  return;
 }
 const a=actual(p), line=el('div');
 line.append(el('strong',itemsById.get(p.item).name));
 line.append(el('small',mm(a.w)+' × '+mm(a.h)+' mm '+(a.measured||state.anchor?'· '+Math.round(p.rot)+'°':'estimados · '+Math.round(p.rot)+'°')));
 const actions=el('div',undefined,'row');
 actions.append(button('−15°',()=>rotatePiece(-15)),button('+15°',()=>rotatePiece(15)),button('Al frente',()=>{
  remember();state.items=state.items.filter(v=>v.id!==p.id).concat(p);render();
 }),button('Quitar',removePiece));
 node.append(line,actions);
}
function rotatePiece(diff){
 const p=current();if(!p)return;
 remember();p.rot=mod(p.rot+diff+180,360)-180;fitPiece(p);render();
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
 if(!available(row).includes(slot)){showToast('Esa pieza ya está colocada.');return;}
 const a=actualSlot(row,slot);
 if(a.h>state.cup.height&&a.w>state.cup.height){showToast('La pieza supera la altura útil del vaso.');return;}
 remember();
 const p={id:uid(),item:row.id,slot,u,v,rot:0};
 state.items.push(p);fitPiece(p);selected=p.id;pending=null;
 if(view==='artist')switchView('3d');
 render(true);
}
function previewCandidate(row,slot){
 pending={item:row.id,slot};selected=null;
 if(view==='artist')switchView('3d');
 if(matchMedia('(max-width: 700px)').matches)setGallery(false);
 controls();inspector();(view==='flat'?flat:modelCanvas).focus({preventScroll:true});showToast('Elegí dónde colocar '+row.name+'.');
}
function gallery(){
 const query=normalize($('search').value.trim()),list=$('cards');list.replaceChildren();
 let total=0,free=0;
 for(const row of itemsById.values()){
  const max=qty(row),unused=available(row);total+=max;free+=unused.length;
  if((cat!=='Todas'&&cat!==row.category)||!normalize(row.name).includes(query))continue;
  const sample=actualSlot(row,unused[0]||row.id+':0');
  const card=el('article',undefined,'card'+(unused.length?'':' spent'));
  const add=el('button',undefined,'add');add.type='button';add.disabled=!unused.length;
  add.setAttribute('aria-label','Colocar '+row.name+', '+unused.length+' disponibles');
  add.draggable=!!unused.length;
  add.addEventListener('click',()=>previewCandidate(row,unused[0]));
  add.addEventListener('dragstart',e=>{
   e.dataTransfer.setData('application/dtf-piece',JSON.stringify([row.id,unused[0]]));
   e.dataTransfer.effectAllowed='copy';
  });
  const img=el('img');img.src=sample.v.src;img.alt='';img.draggable=false;img.loading='lazy';
  const art=el('div',undefined,'art');art.append(img);
  const desc=el('div',undefined,'desc');desc.append(el('strong',row.name),el('small',mm(sample.w)+' × '+mm(sample.h)+' mm'));
  add.append(art,desc);
  const count=el('span',unused.length+'/'+max,'count');count.title='Disponibles / total';
  const info=button('···',()=>detail(row.id),'info');info.setAttribute('aria-label','Ver tamaños y cantidad de '+row.name);
  card.append(add,count,info);list.append(card);
 }
 $('stock-summary').textContent=free+' de '+total+' disponibles · '+itemsById.size+' motivos';
 $('empty').hidden=list.children.length!==0;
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
function drawFlat(exporting=false){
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
 const tW=texture.width,tH=texture.height;
 ctx.drawImage(texture,tW/2,0,tW/2,tH,x,y,width/2,height);
 ctx.drawImage(texture,0,0,tW/2,tH,x+width/2,y,width/2,height);
 ctx.strokeStyle='#3922316b';ctx.setLineDash([5,5]);ctx.strokeRect(x,y,width,height);ctx.setLineDash([]);
 ctx.font='12px system-ui';ctx.fillStyle='#493843';ctx.textAlign='center';
 ctx.fillText('Envolvente angular · '+mm(state.cup.height)+' mm de altura útil',w/2,y-13);
 const p=current();
 if(p){
  const a=actual(p),cx=x+mod(p.u+.5,1)*width,cy=y+p.v*height,ww=a.w/(TAU*cupRadius(state.cup,p.v))*width,hh=a.h/state.cup.height*height;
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
 return {u:mod((x-b.x)/b.width-.5,1),v:(y-b.y)/b.height};
}
function findPlacement(loc){
 for(const p of [...state.items].reverse()){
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
 dlg.classList.remove('cart-dialog');
 dlg.replaceChildren(el('h2',title),body);
 if(!dlg.open)dlg.showModal();
}
function closeDialog(){dlg.close()}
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
function fileDownload(value,name){
 const url=URL.createObjectURL(value);
 const a=el('a');a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function canvasBlob(c){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG')), 'image/png'))}
function pngDensity(png,ppm){
 const b=new Uint8Array(png),chunk=new Uint8Array(21);
 const header=new DataView(chunk.buffer);header.setUint32(0,9);
 chunk.set([112,72,89,115],4);
 header.setUint32(8,ppm);header.setUint32(12,ppm);chunk[16]=1;
 let crc=-1;
 for(const x of chunk.subarray(4,17)){
  crc^=x;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
 }
 header.setUint32(17,(crc^-1)>>>0);
 const pieces=[b.slice(0,33),chunk];
 const data=new DataView(b.buffer);
 for(let i=33;i+12<=b.length;){
  const end=i+12+data.getUint32(i);
  if(data.getUint32(i+4)!==0x70485973)pieces.push(b.slice(i,end));
  i=end;
 }
 return new Blob(pieces,{type:'image/png'});
}
async function piecePNG(row,slot){
 const {v,w,h}=actualSlot(row,slot),img=getImage(v.src);
 await img.decode();
 const c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(w*12));c.height=Math.max(1,Math.round(h*12));
 if(c.width>5200||c.height>5200)throw Error('Tamaño alto');
 c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 return pngDensity(await (await canvasBlob(c)).arrayBuffer(),12000);
}
function pieceName(row,slot){
 return normalize(row.name).replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')+'-'+(jOf(slot)+1)+'.png';
}
async function calibratedPNG(row,slot){
 try{fileDownload(await piecePNG(row,slot),pieceName(row,slot));}
 catch{showToast('No pude exportar este PNG con las medidas actuales.');}
}
const crcTable=Uint32Array.from({length:256},(_,x)=>{
 for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0);
 return x>>>0;
});
function zipStore(entries){
 const enc=new TextEncoder(),blocks=[],directory=[];
 let offset=0,dirSize=0;
 for(const [name,data] of entries){
  const crc=data.reduce((c,b)=>(c>>>8)^crcTable[(c^b)&255],0xffffffff)^0xffffffff;
  const filename=enc.encode(name),len=data.length;
  const local=new Uint8Array(30+filename.length),head=new DataView(local.buffer);
  head.setUint32(0,0x04034b50,true);head.setUint16(4,20,true);head.setUint16(6,2048,true);
  head.setUint32(14,crc,true);head.setUint32(18,len,true);head.setUint32(22,len,true);head.setUint16(26,filename.length,true);local.set(filename,30);
  const copy=new Uint8Array(46+filename.length),cd=new DataView(copy.buffer);
  cd.setUint32(0,0x02014b50,true);cd.setUint16(4,20,true);cd.setUint16(6,20,true);cd.setUint16(8,2048,true);
  cd.setUint32(16,crc,true);cd.setUint32(20,len,true);cd.setUint32(24,len,true);cd.setUint16(28,filename.length,true);cd.setUint32(42,offset,true);copy.set(filename,46);
  blocks.push(local,data);directory.push(copy);offset+=local.length+len;dirSize+=copy.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);
 e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);
 e.setUint32(12,dirSize,true);e.setUint32(16,offset,true);
 return new Blob([...blocks,...directory,end],{type:'application/zip'});
}
let bulkBusy=false;
async function bulkPieces(control){
 if(bulkBusy)return;
 bulkBusy=true;control.disabled=true;
 const entries=[],failures=[],encoder=new TextEncoder();
 const rows=['Motivo;Copia;Ancho (mm);Alto (mm);Origen de la medida'];
 const jobs=[...itemsById.values()].flatMap(row=>slots(row).map(slot=>[row,slot]));
 if(!jobs.length){bulkBusy=false;control.disabled=false;showToast('La galería está vacía.');return;}
 const safe=s=>'"'+s.replace(/"/g,'""')+'"';
 try{
  for(const [i,[row,slot]] of jobs.entries()){
   control.textContent='Exportando '+(i+1)+' / '+jobs.length;
   const {w,h,measured}=actualSlot(row,slot);
   const filename=row.id+'-'+pieceName(row,slot);
   try{
    entries.push(['PNG/'+filename,new Uint8Array(await (await piecePNG(row,slot)).arrayBuffer())]);
    rows.push([safe(row.name),jOf(slot)+1,mm(w),mm(h),measured?'Medida individual':state.anchor?'Escala general ajustada':'Estimación fotográfica'].join(';'));
   }catch{failures.push(row.name+' · '+(jOf(slot)+1));}
  }
  if(entries.length){
   entries.push(['Inventario.csv',encoder.encode('﻿'+rows.join('\r\n'))]);
   if(failures.length)entries.push(['Piezas no exportadas.txt',encoder.encode(failures.join('\n'))]);
   fileDownload(zipStore(entries),'piezas-dtf-a-escala.zip');
  }
  showToast(failures.length?failures.length+' piezas superaron el tamaño de exportación o tuvieron errores.':'PNG de las piezas exportados');
 }finally{bulkBusy=false;control.disabled=false;control.textContent='ZIP de piezas PNG';}
}
function detail(id){
 const row=itemsById.get(id),box=el('div'),free=available(row),size=qty(row);
 const used=state.items.filter(p=>p.item===id), min=used.length?Math.max(...used.map(p=>jOf(p.slot)))+1:0;
 box.append(el('p',free.length+' disponibles · '+used.length+' en el vaso'));
 const q=numeric(min,99,size,'1'), countForm=el('form');
 countForm.append(formLabel('Cantidad total en tu film',q),footer(submit('Actualizar cantidad')));
 countForm.addEventListener('submit',e=>{
  e.preventDefault();remember();state.adjustments[id]=+q.value;render(true);detail(id);
 });
 box.append(countForm);
 const list=el('div',undefined,'detail-list');
 for(const s of slots(row).length?slots(row):[row.id+':0']){
  const {v,w,h,measured}=actualSlot(row,s);
  const item=el('div',undefined,'detail-item'),pic=el('img'),meta=el('div');
  pic.src=v.src;pic.alt='';meta.append(el('strong',v.label||'Pieza '+(jOf(s)+1)),el('div',mm(w)+' × '+mm(h)+' mm'+(measured?' · medida':'')));
  const action=el('div',undefined,'row');
  const choose=button(free.includes(s)?'Ubicar':'En uso',()=>{closeDialog();previewCandidate(row,s);});
  choose.disabled=!free.includes(s);action.append(choose,button('PNG',()=>calibratedPNG(row,s)));
  item.append(pic,meta,action);list.append(item);
 }
 box.append(list,footer(button('Cerrar',closeDialog)));
 openDialog(row.name,box);
}
function exports(){
 const box=el('div');
 box.append(el('p','El proyecto conserva posiciones, inventario y medidas. El PNG desplegado es una guía de ubicación. El ZIP de piezas usa las medidas actuales y guarda cada copia del inventario en su propio PNG.'));
 const row=el('div',undefined,'row');
 row.append(button('Guardar proyecto',()=>fileDownload(new Blob([JSON.stringify(state)],{type:'application/json'}),'proyecto-vaso-dtf.json'),'primary'),button('Abrir proyecto',()=>{closeDialog();$('import-json').click();}));
 box.append(row);
 const views=el('div',undefined,'row');views.style.marginTop='10px';
 views.append(button('PNG de la vista 3D',async()=>{
  if(!model?.gl){showToast('La vista 3D requiere WebGL.');return;}
  closeDialog();switchView('3d');draw();
  const c=document.createElement('canvas');c.width=modelCanvas.width;c.height=modelCanvas.height;
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(c.width*.47,c.height*.37,10,c.width*.48,c.height*.48,c.width*.75);
  g.addColorStop(0,'#f8f0ff');g.addColorStop(1,'#ded0ec');ctx.fillStyle=g;ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(modelCanvas,0,0);
  try{fileDownload(await canvasBlob(c),'vista-vaso-dtf.png')}catch{showToast('No pude exportar el PNG.')}
 }),button('PNG del desplegado',async()=>{
  composeAtlas();
  const c=document.createElement('canvas');c.width=texture.width;c.height=texture.height;
  const ctx=c.getContext('2d'),w=c.width,h=c.height;
  ctx.drawImage(texture,w/2,0,w/2,h,0,0,w/2,h);ctx.drawImage(texture,0,0,w/2,h,w/2,0,w/2,h);
  try{fileDownload(await canvasBlob(c),'guia-desplegada-dtf.png')}catch{showToast('No pude exportar el PNG.')}
 }));
 const bulk=button('ZIP de piezas PNG',()=>bulkPieces(bulk));
 views.append(bulk);
 box.append(views,el('p',workshopNote,'fine-print'),footer(button('Cerrar',closeDialog)));
 openDialog('Archivos del diseño',box);
}
function productDetails(){
 const box=el('div');
 box.append(el('p','Vaso térmico con asa, tapa y bombilla. Podés componer el diseño con los motivos de la galería, elegir una selección del artista o agregar tu propia frase.'));
 const specs=el('dl',undefined,'product-specs');
 for(const [label,value] of [
  ['Modelo de referencia','BrüMate Era 30 oz'],
  ['Capacidad útil con tapa','29,7 oz líquidas (aprox. 878 ml)'],
  ['Altura con bombilla','24,9 cm'],
  ['Ancho máximo con asa','13,7 cm'],
  ['Acabados en el editor','Taupe, verde, negro y claro'],
  ['Personalización','Motivos y texto en el cuerpo del vaso']
 ]){
  const row=el('div');row.append(el('dt',label),el('dd',value));specs.append(row);
 }
 const source=el('a','Ficha del modelo de referencia','source-link');
 source.href='https://www.brumate.com/products/era-30oz-biscotti';source.target='_blank';source.rel='noopener noreferrer';
 box.append(specs,source,el('p',workshopNote,'fine-print'));
 box.append(footer(button('Cerrar',closeDialog),button('Pedido personalizado',customOrder,'primary')));
 openDialog('Vaso personalizable',box);
}
function customOrder(){
 const box=el('div');
 box.append(el('p','¿Querés un diseño hecho a medida? Escribinos por Instagram y contanos qué vaso tenés en mente. Podés enviarnos una captura de tu composición como referencia.'));
 const link=el('a','Abrir Instagram · @milyenzo_','order-link');
 link.href=instagram;link.target='_blank';link.rel='noopener noreferrer';
 box.append(footer(button('Cerrar',closeDialog),link));
 openDialog('Pedido personalizado',box);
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
 input.rows=2;input.maxLength=54;input.required=true;input.placeholder='Tu nombre o una frase corta';
 const color=dropdown([['#2b2030','Negro'],['#fff9ee','Marfil'],['#c8a8ed','Lila'],['#f4a8d0','Rosa']]);
 if(state.cup.color==='black'||state.cup.color==='taupe')color.value='#fff9ee';
 const size=dropdown([['13','Chico'],['18','Mediano'],['23','Grande']]);
 size.value='18';
 const options=el('div',undefined,'form-options');options.append(formLabel('Color',color),formLabel('Tamaño',size));
 const preview=el('div','Tu frase','text-preview');
 let piece=null;
 function update(){
  const text=input.value.trim().split(/\n/).slice(0,3).join('\n');
  piece=text?makeLettering(text,color.value,+size.value):null;
  preview.replaceChildren(piece?piece.canvas:document.createTextNode('Tu frase'));
 }
 form.append(formLabel('Tu texto',input),options,preview);
 const order=button('Pedido personalizado',customOrder);
 form.append(footer(order,button('Cancelar',closeDialog),submit('Colocar texto')));
 for(const control of [input,size,color])control.addEventListener('input',update);
 form.addEventListener('submit',event=>{
  event.preventDefault();if(!piece)return;
  if(piece.h>state.cup.height){showToast('Elegí una frase más corta o un tamaño menor.');return;}
  const id='custom-'+uid(),name=input.value.trim().replace(/\s+/g,' ');
  const lettering={id,w:+piece.w.toFixed(1),h:+piece.h.toFixed(1),src:piece.canvas.toDataURL('image/png'),label:'',measured:true};
  remember();state.custom.push({id,name,category:'Frases',variants:[lettering]});
  closeDialog();render(true,true);previewCandidate(itemsById.get(id),id+':0');
 });
 openDialog('Escribir en el vaso',form);
 document.fonts.load('400 24px '+handwriting).then(update);
 input.focus();
}
function importArt(){
 const ff=$('png-file');ff.value='';ff.click();
}
$('png-file').addEventListener('change',async e=>{
 const file=e.target.files?.[0];if(!file)return;
 if(file.type!=='image/png'||file.size>6e6){showToast('Elegí un PNG de hasta 6 MB.');return;}
 const tmp=URL.createObjectURL(file),img=new Image();img.src=tmp;
 try{await img.decode()}catch{URL.revokeObjectURL(tmp);showToast('No pude abrir ese PNG.');return;}
 const scale=Math.min(1,1600/Math.max(img.width,img.height));
 const c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(tmp);
 const data=ctx.getImageData(0,0,c.width,c.height).data;let x0=c.width,y0=c.height,x1=-1,y1=-1;
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(data[(y*c.width+x)*4+3]>18){x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);}
 if(x1<0){showToast('El PNG está vacío.');return;}
 const t=document.createElement('canvas');t.width=x1-x0+1;t.height=y1-y0+1;t.getContext('2d').drawImage(c,x0,y0,t.width,t.height,0,0,t.width,t.height);
 const src=t.toDataURL('image/png'),form=el('form'),name=el('input');
 name.required=true;name.maxLength=100;name.value=file.name.replace(/\.png$/i,'');
 const w=numeric(1,250,35),h=numeric(1,350,clamp(+(35*t.height/t.width).toFixed(1),1,350)),q=numeric(1,99,1,'1');
 w.addEventListener('input',()=>{if(w.value)h.value=clamp(+(w.value*t.height/t.width).toFixed(1),1,350)});
 const category=dropdown(['Íconos','Frases','Formas'].map(x=>[x,x])),dims=el('div',undefined,'units');
 dims.append(formLabel('Ancho (mm)',w),formLabel('Alto (mm)',h),formLabel('Cantidad',q));
 form.append(formLabel('Nombre de la pieza',name),formLabel('Categoría',category),dims,footer(button('Cancelar',closeDialog),submit('Agregar a la galería')));
 form.addEventListener('submit',event=>{
  event.preventDefault();if(!name.value.trim())return;
  remember();const id='custom-'+uid();
  state.custom.push({id,name:name.value.trim(),category:category.value,variants:[{id,w:+w.value,h:+h.value,src,label:'',measured:true}]});
  state.adjustments[id]=+q.value;closeDialog();render(true,true);showToast('Pieza agregada');
 });
 openDialog('Agregar una pieza PNG',form);
});
$('import-json').addEventListener('change',async e=>{
 const f=e.target.files?.[0];e.target.value='';if(!f)return;
 try{
  if(f.size>25e6)throw Error('El archivo de proyecto es demasiado grande.');
  const next=parseProject(JSON.parse(await f.text()));
  remember();state=next;selected=null;pending=null;masks.clear();rotated.clear();render(true,true);if(view==='artist')showArtist();
  showToast('Proyecto abierto');
 }catch(err){showToast(err instanceof SyntaxError?'El archivo no es un proyecto válido.':err.message);}
});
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
const styles=[
 {
  title:'Pinceladas pastel',
  hero:{dark:[2,7,78],light:[3,76,85]},
  echo:{dark:[78,2,53,7],light:[4,85,11,8]},
  sweep:[14,26,50,20,87],shapes:[9,21,44,10,24,25,22],small:[19,84,36,39,47,51,91,92,29,18],
  icons:{dark:[63,82,79,62,65],light:[64,6,61,60,58]},
 },
 {
  title:'Cielos y estrellas',
  hero:{dark:[1,7,68],light:[80,11,85]},
  echo:{dark:[7,78,55,66],light:[4,8,81,13]},
  sweep:[20,50,35,87,34],shapes:[44,28,21,22,23,46],small:[84,19,40,91,29,32,47,49,92],
  icons:{dark:[62,82,65,63,79],light:[61,6,64,60,58]},
 },
 {
  title:'Corazones y lazos',
  hero:{dark:[55,56,68,78],light:[54,57,67,69]},
  echo:{dark:[68,2,75,78],light:[67,13,76,85]},
  sweep:[26,30,14,88,50],shapes:[10,24,25,44,46,9,22],small:[18,36,38,39,49,51,43,92,47,5,15],
  icons:{dark:[79,62,59,73,63],light:[6,58,61,74,64]},
 },
 {
  title:'Energía y color',
  hero:{dark:[1,77,75],light:[81,52,83,80]},
  echo:{dark:[70,75,77,1],light:[83,52,81,85]},
  sweep:[35,87,20,50,86,14],shapes:[22,23,21,44,45,28],small:[31,42,43,84,19,40,32,37,92],
  icons:{dark:[71,72,73,90,65],light:[71,74,60,6,58]},
 },
];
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
 const style=styles[styleIndex], contrast=color==='white'||color==='sage'?'light':'dark';
 const used=new Set(),occupied=[
  {u:1.35/TAU,v:.156,hu:.023,hv:.045},
  {u:1.35/TAU,v:.680,hu:.023,hv:.045}
 ];
 const turn=random()<.5?-1:1;
 function place(ids,u,v,spreadU,spreadV,tilt=10){
  for(const id of randomized(ids,random)){
   const row=itemsById.get(String(id));
   if(!row||used.has(row.id))continue;
   const slot=slots(row)[0];if(!slot)continue;
   for(let n=0;n<25;n++){
    const ru=n?(random()*2-1)*spreadU:0,rv=n?(random()*2-1)*spreadV:0;
    const p={id:uid(),item:row.id,slot,u:mod(turn*u+ru,1),v:v+rv,rot:Math.round((random()*2-1)*tilt)};
    const box=footprint(p,cup);
    if(box.v-box.hv<.038||box.v+box.hv>.959||box.hu>.20||occupied.some(other=>overlaps(box,other)))continue;
    result.push(p);occupied.push(box);used.add(row.id);return;
   }
  }
 }
 // Compose each face around a phrase, then balance the large strokes and small accents.
 place(style.hero[contrast],.011,.222,.05,.05,6);
 place(style.echo[contrast],.492,.267,.054,.12,8);
 for(const [u,v] of [[.02,.53],[.51,.58],[.26,.39],[.75,.71]])place(style.shapes,u,v,.13,.12,29);
 for(const [u,v] of [[-.093,.765],[.405,.815],[.72,.155]])place(style.sweep,u,v,.11,.135,25);
 for(const [u,v] of [[-.135,.345],[.127,.72],[.555,.81],[.635,.367],[.324,.59],[.885,.134]])place(style.icons[contrast],u,v,.14,.18,17);
 for(const [u,v] of [[.114,.116],[.11,.396],[-.11,.553],[.012,.876],[.138,.896],[.3,.129],[.356,.349],[.285,.851],[.418,.474],[.499,.12],[.57,.475],[.676,.595],[.72,.835],[.795,.38],[.91,.265]]){
  place(style.small,u,v,.11,.12,27);
 }
 if(result.length===0){
  const fallback=[...itemsById.values()].map(i=>i.id);
  place(fallback,0,.5,.08,.12);
 }
 return result;
}
function applySuggestion(color,index,items){
 if(!items.length){showToast('No hay piezas disponibles para mezclar.');return;}
 remember();
 state.cup.color=color;
 state.items=clone(items);
 selected=null;pending=null;state.yaw=0;
 if(view==='artist')switchView('3d');
 render(true);
 showToast(styles[index].title+' · '+items.length+' piezas');
}
function shuffleLayout(){
 const styleIndex=randomized(styles.map((_,i)=>i).filter(i=>i!==recentStyle))[0];
 recentStyle=styleIndex;
 const color=state.cup.color;
 applySuggestion(color,styleIndex,suggestLayout(color,styleIndex));
}
const artistPicks=new Map();
const artistCards=new Map();
const artistStyles={taupe:0,sage:3,black:1,white:2};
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
function paintArtist(color){
 const pick=artistPicks.get(color),canvas=artistCards.get(color)?.canvas;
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
function previewArtist(color,pick){
 const imgsToLoad=pick.items.map(p=>getImage(actual(p).v.src).decode().catch(()=>{}));
 return Promise.all(imgsToLoad).then(()=>{
  if(artistPicks.get(color)!==pick)return;
  initArtistRenderer();
  const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=1024;
  composeAtlas(atlas.getContext('2d'),{...state.cup,color},pick.items);
  pick.atlas=atlas;paintArtist(color);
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
 let start=null;
 function begin(){
  const x=touchMidpointX(points)??points.values().next().value;
  const yaw=artistPicks.get(color)?.camera.yaw;
  start=x!==undefined&&yaw!==undefined?{x,yaw}:null;
 }
 canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0||points.size>=2)return;
  points.set(e.pointerId,e.clientX);canvas.setPointerCapture(e.pointerId);begin();
 });
 canvas.addEventListener('pointermove',e=>{
  if(!points.has(e.pointerId)||!start)return;
  points.set(e.pointerId,e.clientX);
  const x=touchMidpointX(points)??e.clientX;
  artistTurn(color,start.yaw-(x-start.x)*.76);
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(points.delete(e.pointerId))begin();});
 canvas.addEventListener('keydown',e=>{
  const cam=artistPicks.get(color)?.camera;if(!cam)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   e.preventDefault();artistTurn(color,cam.yaw+(e.key==='ArrowLeft'?-25:25));
  }
 });
}
function artistArrows(color){
 const item=el('div',undefined,'preview-orbit');
 for(const [dir,id,label] of [[-1,'left','izquierda'],[1,'right','derecha']]){
  const b=button('',()=>{
   const cam=artistPicks.get(color)?.camera;if(cam)artistTurn(color,cam.yaw+dir*30);
  });
  b.append($(id).querySelector('svg').cloneNode(true));
  b.setAttribute('aria-label','Girar vaso '+finish[color].name.toLowerCase()+' a la '+label);item.append(b);
 }
 return item;
}
function mixArtist(color,first=false){
 const previous=artistPicks.get(color);
 const styleIndex=first?artistStyles[color]:randomized(styles.map((_,i)=>i).filter(i=>i!==previous?.styleIndex))[0];
 const finder=first?seeded(4319+styleIndex*6733):Math.random;
 const pick={styleIndex,items:suggestLayout(color,styleIndex,finder),camera:{yaw:9}};
 artistPicks.set(color,pick);
 const card=artistCards.get(color);
 card.style.textContent=styles[pick.styleIndex].title;
 card.apply.disabled=!pick.items.length;
 card.canvas.setAttribute('aria-label',finish[color].name+' con '+styles[pick.styleIndex].title+' · Girá hacia los lados arrastrando o con las flechas');
 previewArtist(color,pick);
}
function showArtist(){
 if(!artistCards.size){
  for(const [color,finishInfo] of Object.entries(finish)){
   const card=el('article',undefined,'artist-card');
   const preview=el('div',undefined,'artist-preview');
   const cv=el('canvas');cv.width=360;cv.height=470;cv.setAttribute('role','img');cv.tabIndex=0;bindArtistOrbit(color,cv);preview.append(cv,artistArrows(color));
   const meta=el('div',undefined,'artist-meta'),style=el('p'), actions=el('div',undefined,'artist-actions');
   const apply=button('Usar selección',()=>{
    const pick=artistPicks.get(color);if(pick)applySuggestion(color,pick.styleIndex,pick.items);
   },'primary');
   apply.setAttribute('aria-label','Usar selección para vaso '+finishInfo.name.toLowerCase());
   const mix=button('',()=>mixArtist(color),'artist-mix');
   mix.append($('shuffle').querySelector('svg').cloneNode(true));mix.title='Mezclar otra vez';mix.setAttribute('aria-label','Mezclar para vaso '+finishInfo.name.toLowerCase());
   actions.append(apply,mix);meta.append(el('h2',finishInfo.name),style,actions);card.append(preview,meta);
   artistCards.set(color,{canvas:cv,style,apply});$('artist-grid').append(card);
  }
 }
 const nextKey=JSON.stringify([state.cup.top,state.cup.bottom,state.cup.height,state.adjustments,state.dimensions,state.calibration,state.custom.map(row=>[row.id,row.variants[0].w,row.variants[0].h])]);
 if(nextKey===artistKey)return;
 artistKey=nextKey;
 for(const color of Object.keys(finish))mixArtist(color,true);
}
function clearLayout(){
 if(state.items.length)remember();
 state.items=[];selected=null;pending=null;state.yaw=0;
 render(true);switchView('3d');showToast('Vaso vacío');
}
$('undo').onclick=()=>{
 if(!history.length)return;
 state=history.pop();selected=null;pending=null;masks.clear();rotated.clear();
 $('undo').disabled=!history.length;render(true,true);if(view==='artist')showArtist();
};
$('new').onclick=clearLayout;
$('shuffle').onclick=shuffleLayout;$('import-art').onclick=importArt;
$('cart-toggle').onclick=openCart;
$('add-to-cart').onclick=addToCart;
$('search').addEventListener('input',gallery);
$('filter').addEventListener('click',e=>{
 const b=e.target.closest('[data-cat]');if(!b)return;
 cat=b.dataset.cat;
 $('filter').querySelectorAll('button').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',x===b);});
 gallery();
});
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view)));
document.querySelectorAll('[data-color]').forEach(b=>b.addEventListener('click',()=>{
 if(b.dataset.color===state.cup.color)return;
 remember();state.cup.color=b.dataset.color;colorOpen=false;controls();request();queueSave();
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
$('add-text').onclick=writeText;
$('custom-order').onclick=customOrder;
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
$('undo').disabled=true;
view=saved?(model?.gl?'3d':'flat'):'artist';
new ResizeObserver(request).observe($('viewbox'));
render(true,true);
if(view==='artist')showArtist();
