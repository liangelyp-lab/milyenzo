const photoDensity=12;
const photoFee=(()=>{
 const set=['illustration','strip'].map(kind=>[kind,shopConfig.prices?.[kind]]).filter(([,value])=>Number.isFinite(value)&&value>=0);
 if(!set.length)return 'Additional charge · to be confirmed';
 const names={illustration:'Illustration',strip:'Polaroid strip'};
 return 'Additional charge · '+set.map(([kind,value])=>names[kind]+' +'+new Intl.NumberFormat('en-US',{style:'currency',currency:shopConfig.currency||'USD'}).format(value)).join(' · ');
})();
const photoFormats={
 illustration:{name:'Photo illustration',w:42,h:50,count:1},
 strip:{name:'Polaroid strip',w:92,h:44,count:3}
};
const photoAddonNames={...photoFormats,polaroid:{name:'Polaroid (previous design)'}};
const photoAccept='image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif';
const photoTypes=new Set(photoAccept.split(','));
const maximumSinglePhoto=12*1024*1024;
const polaroidHolders=[[21.8,27.1,.105],[45.2,31,-.055],[70,26.8,.283]];
const polaroidWindow={x:-9,y:-10.7,w:18,h:17.8};
const centeredPolaroid=()=>({x:.5,y:.5,zoom:1.1});
function photoCropSize(image,w,h,zoom){
 const scale=Math.max(w/image.width,h/image.height)*zoom;
 return {w:w/scale,h:h/scale,scale};
}
let photoDatabase;

function photoAddons(items){
 const counts={};
 for(const item of items){
  const kind=itemsById.get(item.item)?.addon;
  if(Object.hasOwn(photoAddonNames,kind))counts[kind]=(counts[kind]||0)+1;
 }
 return counts;
}
function photoAddonLabel(addons){
 return Object.entries(photoAddonNames).flatMap(([kind,format])=>{
  const count=addons?.[kind];
  return Number.isInteger(count)&&count>0&&count<=260?[count+' × '+format.name]:[];
 }).join(' · ');
}
function photoStore(){
 photoDatabase??=new Promise((resolve,reject)=>{
  const open=indexedDB.open('milyenzo-original-photos',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('photos');
  open.onsuccess=()=>resolve(open.result);
  open.onerror=()=>reject(open.error);
 }).catch(error=>{photoDatabase=null;throw error;});
 return photoDatabase;
}
async function saveOriginalPhotos(id,files){
 const db=await photoStore();
 await new Promise((resolve,reject)=>{
  const transaction=db.transaction('photos','readwrite');
  transaction.objectStore('photos').put(files,id);
  transaction.oncomplete=resolve;
  transaction.onabort=()=>reject(transaction.error);
 });
}
async function getOriginalPhotos(id){
 const db=await photoStore();
 return new Promise((resolve,reject)=>{
  const request=db.transaction('photos').objectStore('photos').get(id);
  request.onsuccess=()=>resolve(request.result||[]);
  request.onerror=()=>reject(request.error);
 });
}
function cropPhoto(ctx,image,x,y,w,h,position){
 const crop=photoCropSize(image,w,h,position.zoom);
 ctx.drawImage(image,(image.width-crop.w)*position.x,(image.height-crop.h)*position.y,crop.w,crop.h,x,y,w,h);
}
function polaroidLocalPoint(index,x,y){
 const [cx,cy,angle]=polaroidHolders[index],dx=x-cx,dy=y-cy;
 return {x:dx*Math.cos(angle)+dy*Math.sin(angle),y:-dx*Math.sin(angle)+dy*Math.cos(angle)};
}
function polaroidHit(x,y){
 const {x:left,y:top,w,h}=polaroidWindow;
 for(let index=polaroidHolders.length-1;index>=0;index--){
  const point=polaroidLocalPoint(index,x,y);
  if(point.x>=left&&point.x<=left+w&&point.y>=top&&point.y<=top+h)return index;
 }
 return -1;
}
function movePolaroidCrop(position,image,start,dx,dy){
 const {w,h}=polaroidWindow,crop=photoCropSize(image,w,h,position.zoom);
 const maxX=image.width-crop.w,maxY=image.height-crop.h;
 position.x=maxX>.001?clamp(start.x-dx/crop.scale/maxX,0,1):.5;
 position.y=maxY>.001?clamp(start.y-dy/crop.scale/maxY,0,1):.5;
}
async function loadPhoto(file){
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  const scale=Math.min(1,1200/Math.max(image.width,image.height));
  const source=snapshotCanvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));
  source.getContext('2d').drawImage(image,0,0,source.width,source.height);
  return source;
 }finally{URL.revokeObjectURL(url);}
}
function composePolaroidStrip(images,frame,positions=[],target){
 const {w,h}=photoFormats.strip,p=photoDensity;
 const canvas=target||snapshotCanvas(w*p,h*p),ctx=canvas.getContext('2d');
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
 const dark=frame==='black',ink=dark?'#fffdf7':'#24212a';
 ctx.scale(p,p);ctx.lineWidth=.42;ctx.lineJoin='round';ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(1,3);ctx.bezierCurveTo(16,11,32,20,45,19);
 ctx.bezierCurveTo(63,19,77,8,91,3);
 ctx.strokeStyle=dark?'#1c1a20':'#fdfbf6';ctx.lineWidth=.95;ctx.stroke();
 ctx.strokeStyle=dark?'#e9e6e1':'#24212a';ctx.lineWidth=.3;ctx.stroke();
 const {x:left,y:top,w:windowW,h:windowH}=polaroidWindow;
 for(const [i,[x,y,angle]] of polaroidHolders.entries()){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.fillStyle=dark?'#18171c':'#fffefa';ctx.strokeStyle=ink;
  ctx.lineWidth=.34;ctx.beginPath();ctx.roundRect(-10.1,-11.8,20.2,23.6,.25);ctx.fill();ctx.stroke();
  ctx.fillStyle='#141218';ctx.fillRect(left,top,windowW,windowH);
  if(images[i])cropPhoto(ctx,images[i],left,top,windowW,windowH,positions[i]);
  ctx.restore();
 }
 const clips=[[22,15,.18],[45,18,-.025],[68.3,14,-.31]];
 for(const [x,y,angle] of clips){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.fillStyle=dark?'#27252a':'#fffefa';ctx.strokeStyle=ink;ctx.lineWidth=.32;
  ctx.beginPath();ctx.roundRect(-.95,-6.3,1.9,9.5,.21);ctx.fill();ctx.stroke();
  ctx.beginPath();ctx.moveTo(-.95,.7);ctx.lineTo(.95,.7);ctx.stroke();ctx.restore();
 }
 return canvas;
}
function openPhotoPersonalization(){
 const form=el('form',undefined,'photo-form'),types=el('div',undefined,'photo-types two-options');
 types.setAttribute('role','group');types.setAttribute('aria-label','Sticker format');
 const frame=dropdown([['white','White'],['black','Black']]),frameField=formLabel('Frame color',frame);
 const inputs=el('div',undefined,'photo-inputs'),preview=el('div',undefined,'photo-preview');
 const cropIndex=dropdown([['0','Photo 1'],['1','Photo 2'],['2','Photo 3']]);
 const zoom=el('input');zoom.type='range';zoom.min='100';zoom.max='200';zoom.step='1';
 const cropControls=el('div',undefined,'polaroid-crop-controls');
 cropControls.append(formLabel('Adjust photo',cropIndex),formLabel('Zoom',zoom));
 const stripCanvas=snapshotCanvas(photoFormats.strip.w*photoDensity,photoFormats.strip.h*photoDensity);
 stripCanvas.tabIndex=0;
 stripCanvas.setAttribute('aria-label','Polaroid preview. Drag a photo, or select a photo and use the arrow keys.');
 let drag=null;
 const guide=el('p',undefined,'photo-guide'),status=el('p',undefined,'photo-status');
 status.setAttribute('role','status');
 const add=submit('Place sticker');
 let active='illustration',piece=null,saving=false;
 const drafts=Object.fromEntries(Object.keys(photoFormats).map(key=>[key,{files:[],images:[],positions:[],pending:false,error:''}]));
 function update(){
  const draft=drafts[active];
  const ready=draft.images.length===photoFormats[active].count&&!draft.pending;
  const isStrip=active==='strip';
  if(isStrip){
   composePolaroidStrip(ready?draft.images:[],frame.value,draft.positions,stripCanvas);
   stripCanvas.classList.toggle('photo-repositionable',ready);
   if(preview.firstChild!==stripCanvas)preview.replaceChildren(stripCanvas);
   piece=ready?stripCanvas:null;
  }else{
   piece=ready?composeIllustration(draft.images[0]):null;
   preview.replaceChildren(piece||el('span','Preview'));
  }
  preview.classList.add('transparent-photo');
  cropControls.hidden=!isStrip||!ready;
  if(isStrip&&ready)zoom.value=String(Math.round(draft.positions[+cropIndex.value].zoom*100));
  status.textContent=draft.error||(draft.pending?(active==='illustration'?'Removing background…':'Preparing photos…'):'');
  add.disabled=!piece||saving;
 }
 function select(kind){
  active=kind;
  const isStrip=kind==='strip',draft=drafts[kind];
  frameField.hidden=!isStrip;
  guide.textContent=isStrip?'Select all three photos at once. Drag each photo inside its frame to adjust the crop.':'Your subjects are cut out and illustrated on a transparent background.';
  for(const choice of types.children)choice.setAttribute('aria-pressed',String(choice.dataset.format===kind));
  inputs.replaceChildren();
  const input=el('input');input.type='file';input.accept=photoAccept;input.multiple=isStrip;input.hidden=true;
  input.setAttribute('aria-label',isStrip?'Choose three photos':'Choose photo');
  const choose=button(isStrip?'Choose three photos':'Choose photo',()=>input.click());
  choose.disabled=draft.pending||saving;
  const filesList=el('ol',undefined,'photo-selection');
  for(const file of draft.files)filesList.append(el('li',file.name));
  inputs.append(input,choose,filesList);
  input.addEventListener('change',async()=>{
   const files=[...input.files];
   input.value='';
   if(!files.length)return;
   if(files.length!==photoFormats[kind].count){
    draft.error='Select exactly three photos together.';update();return;
   }
   if(files.some(file=>!photoTypes.has(file.type)||!file.size||file.size>maximumSinglePhoto)){
    draft.error='Choose photos up to 12 MB each in a supported image format.';update();return;
   }
   draft.pending=true;draft.error='';choose.disabled=true;update();
   try{
    const sources=await Promise.all(files.map(loadPhoto));
    const images=isStrip?sources:[paintPhotoSubject(await cutoutPhoto(sources[0]))];
    draft.files=files;draft.images=images;
    if(isStrip){draft.positions=images.map(centeredPolaroid);cropIndex.value='0';}
   }catch{
    draft.error=isStrip?'One of these photos could not be opened. Try JPG, PNG, or WebP.':'Could not isolate the subject. Try a clearer photo or a transparent PNG.';
   }finally{
    draft.pending=false;
    if(active===kind)select(kind);else update();
   }
  });
  update();
 }
 for(const [kind,format] of Object.entries(photoFormats)){
  const choice=button(format.name,()=>select(kind));choice.dataset.format=kind;types.append(choice);
 }
 frame.addEventListener('input',update);
 cropIndex.addEventListener('input',update);
 zoom.addEventListener('input',()=>{
  drafts.strip.positions[+cropIndex.value].zoom=+zoom.value/100;
  update();
 });
 function stripPoint(event){
  const bounds=stripCanvas.getBoundingClientRect();
  return {x:(event.clientX-bounds.left)/bounds.width*photoFormats.strip.w,
   y:(event.clientY-bounds.top)/bounds.height*photoFormats.strip.h};
 }
 stripCanvas.addEventListener('pointerdown',event=>{
  if(event.button!==0||active!=='strip'||!piece||drag)return;
  const point=stripPoint(event),index=polaroidHit(point.x,point.y);
  if(index<0)return;
  event.preventDefault();
  cropIndex.value=String(index);
  drag={pointer:event.pointerId,index,start:polaroidLocalPoint(index,point.x,point.y),
   position:{...drafts.strip.positions[index]}};
  stripCanvas.setPointerCapture(event.pointerId);
  stripCanvas.classList.add('photo-dragging');
  update();
 });
 stripCanvas.addEventListener('pointermove',event=>{
  if(!drag||drag.pointer!==event.pointerId||active!=='strip')return;
  const point=stripPoint(event),local=polaroidLocalPoint(drag.index,point.x,point.y);
  const draft=drafts.strip;
  movePolaroidCrop(draft.positions[drag.index],draft.images[drag.index],drag.position,local.x-drag.start.x,local.y-drag.start.y);
  update();
 });
 stripCanvas.addEventListener('lostpointercapture',()=>{
  drag=null;stripCanvas.classList.remove('photo-dragging');
 });
 stripCanvas.addEventListener('keydown',event=>{
  const moves={ArrowLeft:[-.55,0],ArrowRight:[.55,0],ArrowUp:[0,-.55],ArrowDown:[0,.55]};
  const delta=moves[event.key];
  if(!delta||active!=='strip'||!piece)return;
  event.preventDefault();
  const index=+cropIndex.value,draft=drafts.strip,position=draft.positions[index];
  movePolaroidCrop(position,draft.images[index],{...position},...delta);
  update();
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!piece||saving)return;
  const kind=active,draft=drafts[kind],id='custom-'+uid(),{name,w,h}=photoFormats[kind];
  const variant={id,w,h,src:piece.toDataURL('image/png'),label:'',measured:true};
  saving=true;update();
  try{
   await saveOriginalPhotos(id,draft.files);
   remember();state.custom.push({id,name,category:'Íconos',addon:kind,variants:[variant]});
   if(form.isConnected)closeDialog();
   render(true,true);previewCandidate(itemsById.get(id),id+':0');
  }catch{
   draft.error='Your original photos could not be saved in this browser. Try again.';
  }finally{saving=false;if(form.isConnected)update();}
 });
 const fields=el('div',undefined,'photo-fields');fields.append(inputs,frameField,cropControls,status);
 const layout=el('div',undefined,'photo-layout');layout.append(fields,preview);
 form.append(types,el('p',photoFee,'photo-fee'),guide,layout,footer(button('Cancel',closeDialog),add));
 openDialog('Personalize with photos',form);
 select(active);
}
