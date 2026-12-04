const TAU=Math.PI*2;
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const mod=(x,n)=>((x%n)+n)%n;
const rad=d=>d*Math.PI/180;
const HANDLE_ANGLE=1.35, WRAP_SEAM=HANDLE_ANGLE/TAU;
const VIEW_COS=Math.cos(rad(10)),VIEW_SIN=Math.sin(rad(10));
// Bottle colors on offer. css is the body color shown in swatches and the flat wrap, rgb the 3D
// body, lid the 3D lid, spout and carry loop. ink is the sticker ink that reads on the body.
const finish={
 daybreak:{css:'#ead8c8',rgb:[.86,.78,.71],lid:[.93,.9,.86],name:'Daybreak',ink:'black'}
};
function cupRadius(c,v){
 const linear=(c.top+(c.bottom-c.top)*v)/2;
 return linear+Math.sin(Math.PI*v)*Math.max(0,c.top-c.bottom)*.12;
}
class Tumbler {
 constructor(canvas,texture){
  this.canvas=canvas;this.texture=texture;
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});
  if(!gl) return;
  this.gl=gl;
  const vs=`
  attribute vec3 position;attribute vec3 normal;attribute vec2 uv;
  uniform vec2 viewport;uniform float zoom;uniform float mid;uniform float yaw;
  varying vec3 n;varying vec2 st;
  void main(){
    float a=cos(yaw), b=sin(yaw);
    vec3 p=vec3(a*position.x-b*position.z,position.y-mid,b*position.x+a*position.z);
    vec3 d=vec3(a*normal.x-b*normal.z,normal.y,b*normal.x+a*normal.z);
    const float C=${VIEW_COS}, S=${VIEW_SIN};
    n=vec3(d.x,C*d.y-S*d.z,S*d.y+C*d.z);
    st=uv;
    float y=C*p.y-S*p.z;float z=S*p.y+C*p.z;
    gl_Position=vec4(2.*zoom*p.x/viewport.x,2.*zoom*y/viewport.y,-z/420.,1.);
  }`;
  const fs=`
  precision mediump float;
  varying vec3 n; varying vec2 st;
  uniform vec3 color;uniform sampler2D art;uniform float decals;
  void main(){
    vec3 dir=normalize(n);
    vec4 p=texture2D(art,st);
    vec3 albedo=mix(color,p.rgb,p.a*decals);
    vec3 light=normalize(vec3(-.59,.68,.53));
    float sun=max(0.,dot(dir,light));
    float fill=max(0.,dot(dir,normalize(vec3(.73,-.09,-.62))));
    float gloss=pow(max(0.,dot(dir,normalize(light+vec3(0.,0.,1.)))),19.);
    vec3 rgb=albedo*(.65+.45*sun+.16*fill)+.074*gloss;
    gl_FragColor=vec4(rgb,1.);
  }`;
  const compile=(type,value)=>{
   const shader=gl.createShader(type);
   gl.shaderSource(shader,value);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
   return shader;
  };
  const p=gl.createProgram();gl.attachShader(p,compile(gl.VERTEX_SHADER,vs));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  this.attr=Object.fromEntries(['position','normal','uv'].map(x=>[x,gl.getAttribLocation(p,x)]));
  this.u=Object.fromEntries(['viewport','zoom','mid','yaw','color','art','decals'].map(x=>[x,gl.getUniformLocation(p,x)]));
  this.t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.t);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.uniform1i(this.u.art,0);gl.enable(gl.DEPTH_TEST);
  this.parts=[];
 }
 upload(){
  if(!this.gl)return;
  const gl=this.gl;
  gl.bindTexture(gl.TEXTURE_2D,this.t);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,this.texture);
  gl.generateMipmap(gl.TEXTURE_2D);
 }
 build(c){
  if(!this.gl)return;
  const gl=this.gl;
  for(const part of this.parts) gl.deleteBuffer(part.b);
  this.parts=[];this.pickParts=[];
  const store=(a,tint,decals=false,hitKind='')=>{
   const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.STATIC_DRAW);
   this.parts.push({b,length:a.length/8,tint:tint?.lid??tint,lid:tint?.lid!==undefined,decals});
   if(hitKind) this.pickParts.push({points:a,kind:hitKind});
  };
  const tube=(rows,tint,decals=false,hitKind='',segs=112)=>{
   const a=[];
   const pt=(j,i)=>{
    const [y,r,v,cx=0,cz=0]=rows[j], th=i/segs*TAU;
    const prev=rows[Math.max(0,j-1)],next=rows[Math.min(rows.length-1,j+1)];
    const slope=-clamp((next[1]-prev[1])/Math.max(.02,prev[0]-next[0]),-9,9);
    return [cx+r*Math.sin(th),y,cz+r*Math.cos(th),Math.sin(th),-slope,Math.cos(th),i/segs,v];
   };
   for(let j=0;j<rows.length-1;j++)for(let i=0;i<segs;i++){
    const A=pt(j,i),B=pt(j,i+1),C=pt(j+1,i+1),D=pt(j+1,i);
    a.push(...A,...B,...C,...A,...C,...D);
   }
   store(a,tint,decals,hitKind);
  };
  // Owala FreeSip 24 oz: straight insulated body, a domed push-button lid with a
  // flip-up spout at the front and a carry loop over the back. No handle.
  const h=c.height,r=c.top/2,b=c.bottom/2;
  tube(Array.from({length:25},(_,j)=>{const v=j/24;return [h*(1-v),cupRadius(c,v),v]}),1,true,'body');
  // Lid: collar, sides tapering into a rounded top.
  tube([[h+47,0,0],[h+47,r-11,0],[h+45.5,r-6.5,0],[h+42,r-3.2,0],[h+30,r-1.6,0],[h+6,r+.2,0],[h+5.2,r+.9,0],[h+.6,r+.9,0],[h,r,0]],{lid:1});
  // Bottom edge.
  tube([[.05,b,0],[-1,b-.9,0],[-1.5,b-2.8,0],[-1.5,0,0]],.91);
  // Flip-up spout cover at the front of the lid and the push button below it.
  const phi=HANDLE_ANGLE,front=phi+Math.PI;
  const at=(dist,angle)=>[dist*Math.sin(angle),dist*Math.cos(angle)];
  {const [x,z]=at(r*.42,front);tube([[h+52,0,0,x,z],[h+52,9,0,x,z],[h+50.5,11.5,0,x,z],[h+46,12,0,x,z],[h+44,12,0,x,z]],{lid:.9},false,'block',36);}
  {const [x,z]=at(r-3.4,front);tube([[h+36,0,0,x,z],[h+36,4.6,0,x,z],[h+30,4.6,0,x,z],[h+24,3.8,0,x,z],[h+24,0,0,x,z]],{lid:.8},false,'block',24);}
  // Carry loop: an arch over the back of the lid, in the plane through the axis at the seam.
  const path=[];
  for(let i=0;i<=24;i++){const t=Math.PI*i/24;path.push([r*.62+r*.38*Math.cos(t),h+44+26*Math.sin(t)]);}
  const loop=[];
  const pp=(i,j)=>{
   const [x,y]=path[i], A=path[Math.max(0,i-1)],B=path[Math.min(path.length-1,i+1)];
   const len=Math.hypot(B[0]-A[0],B[1]-A[1]),dx=(B[0]-A[0])/len,dy=(B[1]-A[1])/len;
   const th=j/20*TAU, nr=-dy*Math.cos(th),ny=dx*Math.cos(th),nt=Math.sin(th);
   const R=x+nr*3.4,T=nt*6.5;
   return [R*Math.sin(phi)+T*Math.cos(phi),y+ny*3.4,R*Math.cos(phi)-T*Math.sin(phi),nr*Math.sin(phi)+nt*Math.cos(phi),ny,nr*Math.cos(phi)-nt*Math.sin(phi),0,0];
  };
  for(let i=0;i<path.length-1;i++)for(let j=0;j<20;j++){
   const A=pp(i,j),B=pp(i,j+1),C=pp(i+1,j+1),D=pp(i+1,j);
   loop.push(...A,...B,...C,...A,...C,...D);
  }
  store(loop,{lid:.95},false,'block');
 }
 draw(c,yaw,color,viewport){
  if(!this.gl)return;
  const gl=this.gl,cv=this.canvas,dpr=viewport?.dpr??Math.min(devicePixelRatio||1,2),rect=viewport??cv.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const W=Math.round(rect.width*dpr),H=Math.round(rect.height*dpr);
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  this.fit={mid:(c.height+70)/2,zoom:Math.min(rect.height/(c.height+110),rect.width/(c.top+70))*(viewport?.zoomFactor??1),w:rect.width,h:rect.height,yaw};
  const {zoom,mid}=this.fit;
  const lid=finish[c.color]?.lid??color;
  gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform2f(this.u.viewport,W,H);gl.uniform1f(this.u.zoom,zoom*dpr);gl.uniform1f(this.u.mid,mid);gl.uniform1f(this.u.yaw,yaw);
  for(const p of this.parts){
   gl.bindBuffer(gl.ARRAY_BUFFER,p.b);
   for(const [key,num,off] of [['position',3,0],['normal',3,12],['uv',2,24]]){
    gl.enableVertexAttribArray(this.attr[key]);gl.vertexAttribPointer(this.attr[key],num,gl.FLOAT,false,32,off);
   }
   gl.uniform3fv(this.u.color,(p.lid?lid:color).map(v=>v*p.tint));
   gl.uniform1f(this.u.decals,p.decals?1:0);
   gl.drawArrays(gl.TRIANGLES,0,p.length);
  }
 }
 hit(px,py){
  if(!this.fit)return null;
  const {zoom,mid,w,h,yaw}=this.fit;
  const ox=(px-w/2)/zoom,oy=(h/2-py)/zoom;
  const co=Math.cos(yaw),si=Math.sin(yaw);
  const project=(a,i)=>{
   const x=a[i]*co-a[i+2]*si,y=a[i+1]-mid,z=a[i]*si+a[i+2]*co;
   return [x,VIEW_COS*y-VIEW_SIN*z,VIEW_SIN*y+VIEW_COS*z];
  };
  let hit=null;
  for(const {points:a,kind} of this.pickParts) for(let i=0;i<a.length;i+=24){
   const p=project(a,i),q=project(a,i+8),r=project(a,i+16);
   if(ox<Math.min(p[0],q[0],r[0])||ox>Math.max(p[0],q[0],r[0])||oy<Math.min(p[1],q[1],r[1])||oy>Math.max(p[1],q[1],r[1]))continue;
   const ux=q[0]-p[0],uy=q[1]-p[1],vx=r[0]-p[0],vy=r[1]-p[1],x=ox-p[0],y=oy-p[1];
   const den=ux*vy-uy*vx;
   if(Math.abs(den)<1e-9)continue;
   const s=(x*vy-y*vx)/den,t=(ux*y-uy*x)/den;
   if(s<0||t<0||s+t>1)continue;
   const z=p[2]+s*(q[2]-p[2])+t*(r[2]-p[2]);
   if(!hit||z>hit.z)hit={z,kind,u:mod(a[i+6]+s*(a[i+14]-a[i+6])+t*(a[i+22]-a[i+6]),1),v:a[i+7]+s*(a[i+15]-a[i+7])+t*(a[i+23]-a[i+7])};
  }
  return hit?.kind==='body'?hit:null;
 }
}
