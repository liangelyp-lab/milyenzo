let foregroundSession;

function embeddedBytes(id){
 const encoded=$(id).textContent.trim();
 return Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
}

async function loadForegroundSession(){
 if(!globalThis.ort){
  const script=document.createElement('script');
  script.textContent=$('ort-module').textContent;
  document.head.append(script);
  script.remove();
 }
 const ort=globalThis.ort;
 const wasmUrl=URL.createObjectURL(new Blob([embeddedBytes('ort-wasm')],{type:'application/wasm'}));
 try{
  ort.env.wasm.numThreads=1;
  ort.env.wasm.initTimeout=15000;
  ort.env.wasm.wasmPaths={'ort-wasm-simd.wasm':wasmUrl};
  const session=await ort.InferenceSession.create(embeddedBytes('foreground-model'),{executionProviders:['wasm'],graphOptimizationLevel:'basic'});
  return {ort,session};
 }finally{URL.revokeObjectURL(wasmUrl);}
}

async function cutoutPhoto(image){
 const source=image.getContext('2d').getImageData(0,0,image.width,image.height);
 // Already transparent PNGs can keep their original artist-made mask.
 let transparent=0;
 for(let i=3;i<source.data.length;i+=4)if(source.data[i]<12)transparent++;
 if(transparent>source.data.length*.015)return image;

 const edge=320,area=edge*edge,sample=snapshotCanvas(edge,edge);
 const ctx=sample.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,0,0,edge,edge);
 const rgba=ctx.getImageData(0,0,edge,edge).data;
 let peak=1;
 for(let i=0;i<rgba.length;i+=4)peak=Math.max(peak,rgba[i],rgba[i+1],rgba[i+2]);
 const tensor=new Float32Array(area*3);
 const mean=[.485,.456,.406],dev=[.229,.224,.225];
 for(let c=0;c<3;c++)for(let i=0;i<area;i++)tensor[c*area+i]=(rgba[i*4+c]/peak-mean[c])/dev[c];

 foregroundSession??=loadForegroundSession().catch(error=>{foregroundSession=null;throw error;});
 const {ort,session}=await foregroundSession;
 const input=new ort.Tensor('float32',tensor,[1,3,edge,edge]);
 let outputs;
 try{
  outputs=await session.run({[session.inputNames[0]]:input},[session.outputNames[0]]);
  const prediction=outputs[session.outputNames[0]].data;
  let low=1,high=0;
  for(const value of prediction){low=Math.min(low,value);high=Math.max(high,value);}
  if(high-low<.18)throw Error('No clear subject');
  const mask=ctx.createImageData(edge,edge);
  for(let i=0;i<area;i++){
   const normalized=(prediction[i]-low)/(high-low);
   const alpha=clamp((normalized-.24)/.56,0,1);
   mask.data[i*4+3]=Math.round(alpha*alpha*(3-2*alpha)*255);
  }
  ctx.putImageData(mask,0,0);
  const result=snapshotCanvas(image.width,image.height),out=result.getContext('2d');
  out.drawImage(image,0,0);
  out.globalCompositeOperation='destination-in';
  out.drawImage(sample,0,0,result.width,result.height);
  out.globalCompositeOperation='source-over';
  return result;
 }finally{
  input.dispose();
  if(outputs)for(const output of Object.values(outputs))output.dispose();
 }
}

function subjectBounds(image){
 const {width,height}=image;
 const {data}=image.getContext('2d').getImageData(0,0,width,height);
 let left=width,top=height,right=-1,bottom=-1;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  if(data[(y*width+x)*4+3]<120)continue;
  left=Math.min(left,x);right=Math.max(right,x);
  top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 if(right-left<3||bottom-top<3)throw Error('Empty subject');
 return [Math.max(0,left-2),Math.max(0,top-2),Math.min(width-1,right+2),Math.min(height-1,bottom+2)];
}

function paintPhotoSubject(image){
 const [left,top,right,bottom]=subjectBounds(image);
 const sourceW=right-left+1,sourceH=bottom-top+1;
 const scale=Math.min(1,560/Math.max(sourceW,sourceH));
 const width=Math.round(sourceW*scale),height=Math.round(sourceH*scale);
 const painted=snapshotCanvas(width,height),ctx=painted.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,left,top,sourceW,sourceH,0,0,width,height);
 const sharp=ctx.getImageData(0,0,width,height);
 ctx.clearRect(0,0,width,height);
 ctx.filter='blur(2px)';
 ctx.drawImage(image,left,top,sourceW,sourceH,0,0,width,height);
 ctx.filter='none';
 const soft=ctx.getImageData(0,0,width,height).data;
 const pixels=sharp.data,luma=new Float32Array(width*height);
 for(let i=0;i<luma.length;i++)luma[i]=.2126*pixels[i*4]+.7152*pixels[i*4+1]+.0722*pixels[i*4+2];
 const shadow=[60,34,72],accent=[225,171,188];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*width+x,k=i*4;
  const left=x?i-1:i,right=x+1<width?i+1:i,up=y?i-width:i,down=y+1<height?i+width:i;
  const edge=Math.hypot(luma[left]-luma[right],luma[up]-luma[down]);
  const line=clamp((edge-15)/83,0,.52);
  const softLuma=.22*soft[k]+.71*soft[k+1]+.07*soft[k+2];
  const level=Math.round(softLuma/30)*30;
  const poster=clamp(level-softLuma,-13,13);
  for(let c=0;c<3;c++){
   const tint=shadow[c]+(accent[c]-shadow[c])*level/255;
   const original=pixels[k+c];
   const mixed=soft[k+3]>240?original*.47+soft[k+c]*.53+poster*.8:original;
   const color=mixed*.82+tint*.18+6;
   pixels[k+c]=color*(1-line)+shadow[c]*line;
  }
 }
 ctx.putImageData(sharp,0,0);
 return painted;
}

function composeIllustration(subject){
 const format=photoFormats.illustration,p=photoDensity,w=format.w*p,h=format.h*p;
 const canvas=snapshotCanvas(w,h),ctx=canvas.getContext('2d');
 const padding=p*1.6;
 const scale=Math.min((w-padding*2)/subject.width,(h-padding*2)/subject.height);
 const sw=subject.width*scale,sh=subject.height*scale;
 ctx.drawImage(subject,(w-sw)/2,(h-sh)/2,sw,sh);
 return canvas;
}
