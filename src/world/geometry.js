import {plateUV} from './plates.js'
import rects from '../../assets/atlas.json' with { type: 'json' }

// Coordinates are metres. Local +z is the front of a building and +y is up.
// All static triangles are collected in spatial batches. The exact same generator
// is used for the off-line visibility probes and the browser scene.
export const PI=Math.PI, Q=PI/2, TAU=PI*2
export const M={plain:-1,print:-2,crack:0,asphalt:1,paving:2,plaster:3,moss:4,brick:5,redbrick:6,stone:7,soil:8,bark:9,iron:10,roof:11,paint:12,shutter:13,tile:14,floor:15,wood:16,grain:17}
export const FX={glass:1,wet:2,lamp:3,leaf:4,weed:5,metal:6,pool:7,fabric:8,shop:9,wall:10,lines:11,neon:12,skyline:13,blade:15,cloth:16,bottle:17,paper:18,bark:19,canvas:20,foliage:21,paver:22,earth:23,rainwater:24,stub:25}
export const stride=16
let seed=583, frame=[0,0,0,1,0], detail=0, diagnostics=true
let chunks, collision, levels, lights, clocks, budSites, stand, rayWood, contacts
const sizes=[3.65,2.75,3.2,3.3,4.7,3.45,1.23,2.8,2.6,1.5,2,2.1,1.7,2.25,3.8,4.5,.84,1.37]
const white=0xffffff
export function begin(options={}){
  seed=583;frame=[0,0,0,1,0];detail=0;diagnostics=options.diagnostics!==false
  chunks=new Map;collision=[];levels=[];lights=[];clocks=[];budSites=[];stand=[];rayWood=[];contacts=[]
}
export function finish(){
  const meshes=[]
  for(const ch of chunks.values()){
    meshes.push({data:ch.a.slice(0,ch.n),index:(ch.n/stride>65535?Uint32Array:Uint16Array).from(ch.i),detail:ch.detail})
    ch.i=null
  }
  const result={meshes,collision,levels,lights,clocks,budSites,stand,rayWood,contacts}
  chunks=collision=levels=lights=clocks=budSites=stand=rayWood=contacts=null
  return result
}
export function rand(a=0,b=1){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return a+(b-a)*(seed/4294967296)}
// Decorative detail must not change placement decisions in neighbouring districts.
export function seeded(next,fn){
  const previous=seed
  seed=next>>>0
  try{return fn()}finally{seed=previous}
}
export function skipRandom(n){for(let i=0;i<n;i++)rand()}
export const pick=arr=>arr[Math.floor(rand()*arr.length)]
export const vary=(hex,k=rand(.86,1.12))=>(Math.min(255,(hex>>16)*k)<<16)|(Math.min(255,(hex>>8&255)*k)<<8)|Math.min(255,(hex&255)*k)
export const vadd=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
export const vsub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
export const vmul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s]
export const unit=a=>vmul(a,1/(Math.hypot(...a)||1))
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const rot=(x,y,z)=>[frame[3]*x+frame[4]*z,y,frame[3]*z-frame[4]*x]
export const at=(x,y,z)=>[frame[0]+frame[3]*x+frame[4]*z,frame[1]+y,frame[2]+frame[3]*z-frame[4]*x]
export function local(x,y,z,yaw,fn){
  const prev=frame, t=at(x,y,z),c=Math.cos(yaw),s=Math.sin(yaw)
  frame=[...t,prev[3]*c-prev[4]*s,prev[4]*c+prev[3]*s]
  try{return fn()}finally{frame=prev}
}
export function lod(n,fn){const prev=detail;detail=n;try{return fn()}finally{detail=prev}}
// Thin objects can be smaller than one texel of the district contact map.
// Record the long axis of the part resting on the ground in world space.
export function groundContact(x0,x1,radius){
  const [x,y,z]=at(x0,0,0),[u,,v]=at(x1,0,0)
  contacts.push([x,y,z,radius,u-x,v-z])
}
export function light(x,y,z,power=1,kind=0){
  lights.push([...at(x,y,z),power,kind])
}
export function clock(x,y,z,r){
  clocks.push([...at(x,y,z),Math.atan2(frame[4],frame[3]),r])
}
export function solid(x,y,z,w,h,d,occlude=true){
  const box=[...at(x,y,z),w*.5,h*.5,d*.5,frame[3],frame[4]]
  if(!occlude)box.push(0)
  collision.push(box)
}
export function ground(x,y,z,w,d,rise=0){
  levels.push([...at(x,y,z),w*.5,d*.5,frame[3],frame[4],rise])
}
function batch(x,z,group=0){
  const id=((Math.floor(x/24)+64)*128+Math.floor(z/24)+64)*16+detail*4+group
  let b=chunks.get(id)
  if(!b){b={n:0,a:new Float32Array(4096),i:[],detail};chunks.set(id,b)}
  return b
}
function reserve(b,n){
  if(b.n+n*stride>b.a.length){
    const array=new Float32Array(Math.max(b.n+n*stride,b.a.length*2))
    array.set(b.a);b.a=array
  }
  return b.n/stride
}
function vertex(ch,pos,n,u,v,color,m,fx,glow,s=0,t=0){
  const data=ch.a
  let i=ch.n
  data[i++]=pos[0];data[i++]=pos[1];data[i++]=pos[2]
  data[i++]=n[0];data[i++]=n[1];data[i++]=n[2]
  data[i++]=u;data[i++]=v
  data[i++]=(color>>16)/255;data[i++]=(color>>8&255)/255;data[i++]=(color&255)/255
  data[i++]=m;data[i++]=fx;data[i++]=glow
  data[i++]=s;data[i++]=t
  ch.n=i
}
// A shoot always starts at a real junction on the woody skeleton. Save its
// anchor in world space for the optional close-up leaf geometry.
export function bud(start,dir,kind){
  if(diagnostics)budSites.push([at(...start),rot(...dir),kind])
}
// Secondary rays use the same tapered axes as the bark surface. Recording
// them in world coordinates leaves the mesh order and baked lighting intact.
export function recordWood(paths,bark,paint){
  for(const path of paths){
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      if(Math.max(a[3],b[3])<.014)continue
      rayWood.push(...at(a[0],a[1],a[2]),...at(b[0],b[1],b[2]),a[3],b[3],bark,paint)
    }
  }
}
export function recordTree(model){
  if(diagnostics)stand.push(model)
}
// A folded leaf with a ridge. The base, midrib and tip share positions
// across both halves. UVs run from the petiole (v=1) to the apex (v=0).
export function bladeLeaf(base,tip,side,fold,color,weight=0,kind=0){
  const p=at(...base), ch=batch(p[0],p[2],3)
  const axis=vsub(tip,base), normal=unit(cross(side,axis))
  const left=unit(cross(vadd(side,fold),axis)),right=unit(cross(vsub(side,fold),axis))
  const k=reserve(ch,kind===0?9:7)
  function point(t,s,f,n){
    const q=vadd(base,vadd(vmul(axis,t),vadd(vmul(side,s),vmul(fold,f))))
    vertex(ch,at(...q),rot(...n),.5+.5*s,1-t,color,M.plain,FX.foliage,weight,kind,0)
  }
  point(0,0,0,normal)
  point(.43,0,1,normal)
  point(1,0,-.18,normal)
  for(const s of [-1,1]){
    const n=s===1?right:left
    let prev=k
    const outer=(t,w)=>{
      const id=ch.n/stride
      point(t,s*w,0,n)
      ch.i.push(prev,k+1,id)
      prev=id
    }
    if(kind===0){outer(.24,.82);outer(.42,.68);outer(.62,1)}
    else if(kind===1){outer(.28,1);outer(.59,.82)}
    else {outer(.32,.93);outer(.66,.86)}
    ch.i.push(prev,k+1,k+2)
  }
}
// One batch per tree and LOD, shared vertices at each bark facet. UVs on the
// swept twigs follow their length. The thick wood uses triplanar mapping.
export function woodMesh(pos,normals,index,tint,whitewash,shell,uv=null){
  if(!pos.length)return
  const pos0=at(...pos[0]),ch=batch(pos0[0],pos0[2],2)
  const start=reserve(ch,pos.length)
  for(let i=0;i<pos.length;i++){
    const p=at(...pos[i])
    vertex(ch,p,rot(...normals[i]),uv?uv[i][0]:p[0],uv?uv[i][1]:-p[1],tint,M.bark,FX.bark,shell?whitewash:0)
  }
  for(const i of index)ch.i.push(start+i)
}
function pushQuad(ch,a,b,c,d,n,col,m,fx,glow,u,v,U,V){
  const i=reserve(ch,4)
  const metrics=ch.box||fx===1||fx===9||fx===12
  const w=metrics?.5*Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]):0
  const h=metrics?.5*Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2]):0
  vertex(ch,a,n,u,V,col,m,fx,glow,-w,-h);vertex(ch,b,n,U,V,col,m,fx,glow,w,-h)
  vertex(ch,c,n,U,v,col,m,fx,glow,w,h);vertex(ch,d,n,u,v,col,m,fx,glow,-w,h)
  ch.i.push(i,i+1,i+2,i+2,i+3,i)
}
// Points wind counter-clockwise from bottom-left. Texture v grows down.
export function triangle(a,b,c,col=white,m=-1,fx=0,glow=0,uv=null,edge=null){
  const p=at(...a),q=at(...b),r=at(...c),v=cross(vsub(q,p),vsub(r,p))
  if(Math.hypot(...v)<1e-8)return
  const n=unit(v),ch=batch((p[0]+q[0]+r[0])/3,(p[2]+q[2]+r[2])/3)
  const k=reserve(ch,3)
  for(const [i,t] of [p,q,r].entries())vertex(ch,t,n,uv?uv[2*i]:t[0],uv?uv[2*i+1]:t[2],col,m,fx,glow,edge?.[i]??0)
  ch.i.push(k,k+1,k+2)
}
export function quad(a,b,c,d,col=white,m=-1,fx=0,glow=0,uv=null,normal=null){
  const p=at(...a),q=at(...b),r=at(...c),s=at(...d)
  const n=normal?rot(...normal):unit(cross(vsub(q,p),vsub(s,p)))
  const ch=batch((p[0]+r[0])/2,(p[2]+r[2])/2)
  if(typeof m==='string'){
    uv=rects[m]??plateUV[m]
    if(!uv)throw Error('Missing atlas entry '+m)
    m=-2
  }
  if(!uv){
    if(m<0)uv=[0,0,1,1]
    else {
      const sz=sizes[m],du=Math.hypot(...vsub(a,b))/sz,dv=Math.hypot(...vsub(a,d))/sz
      uv=[0,0,du,dv]
    }
  }
  pushQuad(ch,p,q,r,s,n,col,m,fx,glow,...uv)
}
// Four independent normals keep highlights continuous across curved strips,
// including where an atlas label interrupts the underlying material.
export function smoothQuad(points,normals,col,mat,fx,uv=[0,0,1,1]){
  const [u,v,U,V]=uv,world=points.map(p=>at(...p))
  const ch=batch(world[0][0],world[0][2]),start=reserve(ch,4)
  for(let i=0;i<4;i++)vertex(ch,world[i],rot(...normals[i]),i===0||i===3?u:U,i<2?V:v,col,mat,fx,0)
  ch.i.push(start,start+1,start+2,start+2,start+3,start)
}
export function panel(x,y,z,w,h,mat,col=white,fx=0,glow=0,uv=null){
  const a=x-w/2,b=x+w/2,c=y-h/2,d=y+h/2
  quad([a,c,z],[b,c,z],[b,d,z],[a,d,z],col,mat,fx,glow,uv)
}
export function flat(x,y,z,w,d,col,m=-1,fx=0,size=0){
  const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2,sz=size||sizes[m]
  quad([a,y,e],[b,y,e],[b,y,c],[a,y,c],col,m,fx,0,sz?[a/sz,c/sz,b/sz,e/sz]:null)
}
// Convex fragment, with a chipped perimeter and a skirt embedded in the
// bedding. One indexed ring per level keeps large paved areas inexpensive.
export function pavingBlock(points,col,x,z,w,d,u,v){
  const p=at(x,0,z),ch=batch(p[0],p[2]),n=points.length,k=reserve(ch,n*2)
  const normal=unit(cross(vsub(points[1],points[0]),vsub(points[n-1],points[0])))
  for(let ring=0;ring<2;ring++)for(const [a,h,b,s=(a-x)/w,t=(b-z)/d,tint=col] of points){
    const y=ring?-.081:h
    vertex(ch,at(a,y,b),rot(...normal),u+a/1.87,v+b/1.87,ring?0x4d4132:tint,M.stone,FX.paver,frame[1],s,t)
  }
  for(let i=1;i<n-1;i++)ch.i.push(k,k+i,k+i+1)
  for(let i=0;i<n;i++){
    const a=k+i,b=k+(i+1)%n
    ch.i.push(a,a+n,b,b,a+n,b+n)
  }
}
export function box(x,y,z,w,h,d,col,m=-1,fx=0,glow=0){
  const [X,Y,Z]=at(x,y,z)
  const ch=batch(X,Z)
  const a=x-w*.5,b=x+w*.5,c=y-h*.5,e=y+h*.5,f=z-d*.5,g=z+d*.5
  const p0=at(a,c,g),p1=at(b,c,g),p2=at(b,e,g),p3=at(a,e,g)
  const q0=at(a,c,f),q1=at(b,c,f),q2=at(b,e,f),q3=at(a,e,f)
  const s=sizes[m]||1,off=(Math.round(frame[0]*3)+Math.round(frame[2]*5))%17*.17
  const u=a/s+off,U=b/s+off,v=-e/s,V=-c/s,t=f/s+off,T=g/s+off
  ch.box=true
  pushQuad(ch,p0,p1,p2,p3,rot(0,0,1),col,m,fx,glow,u,v,U,V)
  pushQuad(ch,q1,q0,q3,q2,rot(0,0,-1),col,m,fx,glow,U,v,u,V)
  pushQuad(ch,p1,q1,q2,p2,rot(1,0,0),col,m,fx,glow,T,v,t,V)
  pushQuad(ch,q0,p0,p3,q3,rot(-1,0,0),col,m,fx,glow,t,v,T,V)
  pushQuad(ch,p3,p2,q2,q3,[0,1,0],col,m,fx,glow,u,t,U,T)
  pushQuad(ch,q0,q1,p1,p0,[0,-1,0],col,m,fx,glow,u,T,U,t)
  ch.box=false
}
export function block(x,y,z,w,h,d,col,m=-1,fx=0,glow=0){
  box(x,y,z,w,h,d,col,m,fx,glow);solid(x,y,z,w,h,d)
}
export function rod(a,b,r,col,m=-1,sides=7,r2=r,fx=0,glow=0,cap=true){
  const p=at(...a),q=at(...b),axis=vsub(q,p),len=Math.hypot(...axis)
  if(len<.0001)return
  const y=vmul(axis,1/len),x=unit(cross(y,Math.abs(y[1])<.95?[0,1,0]:[0,0,1])),z=cross(x,y)
  const ch=batch((p[0]+q[0])*.5,(p[2]+q[2])*.5),k=reserve(ch,(sides+1)*2+(cap?sides*2:0))
  const sz=sizes[m]||2, repeats=Math.max(1,Math.round(TAU*Math.max(r,r2)/sz))
  for(let i=0;i<=sides;i++){
    const a=TAU*i/sides,rad=vadd(vmul(x,Math.cos(a)),vmul(z,Math.sin(a)))
    const norm=r===r2?rad:unit(vadd(rad,vmul(y,(r-r2)/len)))
    const u=i/sides*repeats
    vertex(ch,vadd(p,vmul(rad,r)),norm,u,len/sz,col,m,fx,glow)
    vertex(ch,vadd(q,vmul(rad,r2)),norm,u,0,col,m,fx,glow)
    if(i){const t=k+2*i;ch.i.push(t-2,t-1,t,t,t-1,t+1)}
  }
  if(cap){
    for(let j=0;j<2;j++){
      const start=ch.n/stride,n=vmul(y,j?1:-1)
      for(let i=0;i<sides;i++){
        const a=TAU*i/sides,cs=Math.cos(a),sn=Math.sin(a)
        const rad=vadd(vmul(x,cs),vmul(z,sn))
        vertex(ch,vadd(j?q:p,vmul(rad,j?r2:r)),n,cs*r/sz,sn*r/sz,col,m,fx,glow)
        if(i>=2) ch.i.push(start,start+i-(j?0:1),start+i-(j?1:0))
      }
    }
  }
}
export const column=(x,y,z,r,h,col,m=-1,sides=10,r2=r,fx=0,glow=0)=>rod([x,y,z],[x,y+h,z],r,col,m,sides,r2,fx,glow)
export function tube(points,r,col,m=-1,n=6,fx=0){
  for(let i=1;i<points.length;i++)rod(points[i-1],points[i],r,col,m,n,r,fx,0,false)
}
export function loop(x,y,z,r,thick,col,vertical=false,n=28){
  const pts=[]
  for(let i=0;i<=n;i++){
    const t=i/n*TAU,s=r*Math.sin(t)
    pts.push([x+r*Math.cos(t),vertical?y+s:y,vertical?z:z+s])
  }
  tube(pts,thick,col,-1,5,6)
}
// A pinned fabric surface. Independent local coordinates keep wind and folds
// continuous even when an alpha-cut garment uses a subrectangle of the atlas.
export function hangingFabric(x,length,w,h,col,shirt,phase){
  const [u,v,U,V]=shirt?rects.shirt:[0,0,1,1]
  const pos=at(x,0,0),ch=batch(pos[0],pos[2]),nx=12,ny=5
  const k=reserve(ch,(nx+1)*(ny+1))
  const n=rot(0,0,1)
  for(let iy=0;iy<=ny;iy++){
    const t=iy/ny
    for(let ix=0;ix<=nx;ix++){
      const s=ix/nx,a=x+(s-.5)*w
      const rope=.5+a/length
      const y=-.504*rope*(1-rope)-t*h+.017*Math.cos(s*7.8+phase)*t
      const z=(.026+.014*Math.sin(t*3.2))*(Math.sin(s*19.6+phase+.51*t)+.44*Math.sin(s*36.17+phase*2.41))*(.2+.8*t)
      vertex(ch,at(a,y,z),n,u+s*(U-u),v+t*(V-v),col,shirt?-2:-1,FX.cloth,phase,s,t)
      if(ix&&iy){
        const i=k+iy*(nx+1)+ix,j=i-nx-1
        ch.i.push(i-1,i,j,j,j-1,i-1)
      }
    }
  }
}
export function wire(a,b,sag,r=.014,col=0x252424,n=12){
  const p=[]
  for(let i=0;i<=n;i++){
    const s=i/n
    p.push([a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s-sag*4*s*(1-s),a[2]+(b[2]-a[2])*s])
  }
  tube(p,r,col,-1,4)
}
export function card(p,axisX,axisY,col,m,fx=0,glow=0,norm=null){
  const a=vmul(axisX,.5),b=vmul(axisY,.5)
  quad(vsub(vsub(p,a),b),vadd(vsub(p,b),a),vadd(vadd(p,a),b),vadd(vsub(p,a),b),col,m,fx,glow,null,norm)
}
