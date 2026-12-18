'use strict';
const by=id=>document.getElementById(id), canvas=by('obj'),pic=by('photo'),range=by('slide');
let draw,mode='detail',busy=false,start=null,base=12;
function change(id){
 mode=id;
 for(const key of ['detail','set','turn'])by(key).setAttribute('aria-pressed',key===id);
 by('tips').hidden=true;canvas.hidden=true;pic.hidden=false;
 if(id!=='turn'){
  pic.src=id+'.webp';pic.alt=id==='detail'?'Мышонок с сердечком':'Подставка с карточкой игры';return
 }
 pic.src='stand.webp';pic.alt='Подставка с мышонком';
 if(draw){canvas.hidden=false;pic.hidden=true;by('tips').hidden=false;draw();return}
 if(!busy){
  busy=true;
  const script=document.createElement('script');script.src='object.js';script.onerror=fallback;document.body.append(script);
 }
}
function fallback(){
 draw=undefined;busy=true;by('turn').textContent='Подставка';
 canvas.hidden=true;pic.hidden=false;by('tips').hidden=true;
}
for(const key of ['detail','set','turn'])by(key).onclick=()=>change(key);
window.drawStand=encoded=>{
 try{
 const W=840,H=630,scale=W/186;
 canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext('2d'),buf=Uint8Array.from(atob(encoded),x=>x.charCodeAt(0));
 const image=ctx.createImageData(W,H),pix=image.data,depth=new Float32Array(W*H);
 const points=new Int16Array(buf.buffer),normals=new Int8Array(buf.buffer),len=buf.length/12;
 const X=new Float32Array(len),Y=new Float32Array(len),Z=new Float32Array(len),L=new Float32Array(len);
 function render(){
  const a=range.value*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  depth.fill(999);pix.fill(0);
  for(let i=0;i<len;i++){
   let j=6*i,x=points[j]/256,y=points[j+1]/256,z=points[j+2]/256-29;
   let r=y*c-x*s;
   X[i]=W/2+(x*c+y*s)*scale;Y[i]=H/2-(r*.33+.944*z)*scale;Z[i]=r*.944-.33*z;
   j=i*12+6;x=normals[j]/127;y=normals[j+1]/127;z=normals[j+2]/127;
   r=y*c-x*s;
   let nx=x*c+y*s,ny=r*.33+.944*z,nz=r*.944-.33*z;
   let diff=Math.max(0,-nx*.44+ny*.59-nz*.68);
   L[i]=.7+.38*diff+.078*ny+.14*Math.pow(Math.max(0,-nx*.24+ny*.33-nz*.912),26);
  }
  for(let i=0;i<len;i+=3){
   const x=X[i],y=Y[i],x1=X[i+1],y1=Y[i+1],x2=X[i+2],y2=Y[i+2];
   const ax=x1-x,ay=y1-y,bx=x2-x,by=y2-y,det=ax*by-ay*bx;
   if(Math.abs(det)<.00001)continue;
   const left=Math.max(0,Math.ceil(Math.min(x,x1,x2))),right=Math.min(W-1,Math.max(x,x1,x2)),top=Math.max(0,Math.ceil(Math.min(y,y1,y2))),bottom=Math.min(H-1,Math.max(y,y1,y2));
   const p=i*12+9;
   for(let yy=top;yy<=bottom;yy++)for(let xx=left;xx<=right;xx++){
    const u=((xx-x)*by-(yy-y)*bx)/det,v=((yy-y)*ax-(xx-x)*ay)/det,w=1-u-v;
    if(u<-.00001||v<-.00001||w<-.00001)continue;
    let j=yy*W+xx,d=Z[i]*w+Z[i+1]*u+Z[i+2]*v;
    if(d>depth[j])continue;
    depth[j]=d;const k=L[i]*w+L[i+1]*u+L[i+2]*v;
    j*=4;pix[j]=buf[p]*k+4;pix[j+1]=buf[p+1]*k+3;pix[j+2]=buf[p+2]*k+2;pix[j+3]=255;
   }
  }
  ctx.putImageData(image,0,0);
 }
 let queued=false;
 draw=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;if(mode==='turn')render()})};
 range.oninput=()=>draw?.();
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);start=e.clientX;base=Number(range.value)};
 canvas.onpointermove=e=>{if(start===null)return;range.value=((base-(e.clientX-start)*320/canvas.clientWidth+1620)%360)-180;draw?.()};
 canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=()=>{start=null};
 if(mode==='turn')change('turn');
 }catch{fallback()}
};
