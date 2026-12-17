import {at,box,local,lod,quad,triangle,solid,M,FX,TAU} from '../geometry.js'
import {grassFan} from '../vegetation/understory.js'
import {key,stream} from '../world-seed.js'

const SIZE=36,STEP=1.5,WATER=-.48,DECK=.08
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
const shapeCache=new Map()
function shape(seed){
  const k=seed>>>0
  const hit=shapeCache.get(k)
  if(hit)return hit
  const r=stream(key(k,'lake shape'))
  const s={cx:108+r(-3,3),cz:90+r(-3,3),rx:r(70,75),rz:r(50,55),
    a:r(0,TAU),b:r(0,TAU),c:r(0,TAU)}
  if(shapeCache.size>=16)shapeCache.delete(shapeCache.keys().next().value)
  shapeCache.set(k,s)
  return s
}
function distance(s,x,z){
  const dx=x-s.cx,dz=z-s.cz,a=Math.atan2(dz/s.rz,dx/s.rx)
  const radius=Math.hypot(dx/s.rx,dz/s.rz)
  // Low-frequency radial harmonics give coves without disconnected puddles.
  const edge=1+.052*Math.sin(3*a+s.a)+.033*Math.sin(5*a+s.b)+.018*Math.sin(8*a+s.c)
  return (radius-edge)*Math.min(s.rx,s.rz)
}
export function shoreDistance(seed,x,z){return distance(shape(seed),x,z)}
function jetty(s){
  const z=s.cz+2
  let lo=0,hi=s.cx
  for(let i=0;i<30;i++){
    const x=(lo+hi)/2
    if(distance(s,x,z)>0)lo=x
    else hi=x
  }
  return {start:lo-4,end:lo+10,z,half:1.15}
}
export function landing(seed){const j=jetty(shape(seed));return [j.end-1.1,j.z]}
export function shoreStop(seed,col,row){
  const s=shape(seed),j=jetty(s)
  // Prefer the driest interior point and leave room for the walker's radius.
  let best=null,score=-Infinity
  for(let z=.5;z<=35.5;z+=1)for(let x=.5;x<=35.5;x+=1){
    const X=col*SIZE+x,Z=row*SIZE+z,d=distance(s,X,Z)
    if(d>.6&&d>score){best=[x-18,z-18];score=d}
  }
  if(best)return best
  const [X,Z]=landing(seed)
  if(X>=col*SIZE+1&&X<=col*SIZE+35&&Z>=row*SIZE+1&&Z<=row*SIZE+35)return [X-col*SIZE-18,Z-row*SIZE-18]
  return null
}
const height=d=>WATER+.48*smooth(d/4.5)
function vertex(s,x,z){const d=distance(s,x,z);return {x,z,d,y:height(d)}}
function intersect(a,b){
  const t=a.d/(a.d-b.d)
  return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,d:0,y:WATER}
}
function clip(points,land){
  const out=[]
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],A=land?a.d>=0:a.d<=0,B=land?b.d>=0:b.d<=0
    if(A)out.push(a)
    if(A!==B)out.push(intersect(a,b))
  }
  return out
}
function sampleTri(p,x,z){
  for(let i=1;i<p.length-1;i++){
    const a=p[0],b=p[i],c=p[i+1],den=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z)
    if(Math.abs(den)<1e-10)continue
    const u=((b.z-c.z)*(x-c.x)+(c.x-b.x)*(z-c.z))/den
    const v=((c.z-a.z)*(x-c.x)+(a.x-c.x)*(z-c.z))/den,w=1-u-v
    if(u>=-1e-8&&v>=-1e-8&&w>=-1e-8)return u*a.y+v*b.y+w*c.y
  }
  return null
}
function cell(s,x,z){
  const X=Math.floor(x/STEP)*STEP,Z=Math.floor(z/STEP)*STEP
  const a=vertex(s,X,Z+STEP),b=vertex(s,X+STEP,Z+STEP),c=vertex(s,X+STEP,Z),d=vertex(s,X,Z)
  return [[a,b,c],[a,c,d]]
}
function terrain(s,x,z){
  const tris=cell(s,x,z)
  for(const t of tris){
    const y=sampleTri(clip(t,true),x,z)
    if(y!==null)return y
    if(sampleTri(clip(t,false),x,z)!==null)return WATER
  }
  return WATER
}
function onDeck(j,x,z){return x>=j.start&&x<=j.end&&Math.abs(z-j.z)<=j.half}
function polygon(points,ox,oz,color,mat,fx){
  if(points.length<3)return
  const point=p=>[p.x-ox,p.y,p.z-oz]
  for(let i=1;i<points.length-1;i++)triangle(point(points[0]),point(points[i]),point(points[i+1]),color,mat,fx)
}
// Remove the jetty corridor from each water barrier, including a margin for
// the walker. The remaining rectangles cover the submerged part of the lake.
function barrier(x,z,w,d,j,ox,oz){
  const left=x-w/2,right=x+w/2,back=z-d/2,front=z+d/2
  const a=Math.max(left,j.start-.4),b=Math.min(right,j.end)
  const c=Math.max(back,j.z-j.half-.42),e=Math.min(front,j.z+j.half+.42)
  const emit=(l,r,p,q)=>{if(r-l>.001&&q-p>.001)solid((l+r)/2-ox,.15,(p+q)/2-oz,r-l,1.4,q-p,false)}
  if(a>=b||c>=e){emit(left,right,back,front);return}
  emit(left,a,back,front);emit(b,right,back,front)
  emit(a,b,back,c);emit(a,b,e,front)
}
function jettyMesh(j,ox,oz,proxy){
  const minX=ox-18,maxX=ox+18,minZ=oz-18,maxZ=oz+18
  const z0=Math.max(j.z-j.half,minZ),z1=Math.min(j.z+j.half,maxZ)
  const x0=Math.max(j.start,minX),x1=Math.min(j.end,maxX)
  if(x0>=x1||z0>=z1)return
  if(proxy){box((x0+x1)/2-ox,DECK-.09,(z0+z1)/2-oz,x1-x0,.18,z1-z0,0x80664a,M.wood);return}
  // Planks are anchored to whole-lake coordinates and clipped at tile edges.
  const spacing=.34
  for(let n=0;n<Math.ceil((j.end-j.start)/spacing);n++){
    const a=Math.max(x0,j.start+n*spacing),b=Math.min(x1,j.start+(n+1)*spacing-.018)
    if(b>a)box((a+b)/2-ox,DECK-.045,(z0+z1)/2-oz,b-a,.09,z1-z0,n%4===0?0x987a56:0x82694b,M.wood)
  }
  for(const z of [j.z-j.half+.13,j.z+j.half-.13])if(z>=minZ&&z<=maxZ){
    box((x0+x1)/2-ox,DECK-.14,z-oz,x1-x0,.16,.13,0x66513c,M.wood)
    for(let x=j.start+.5;x<j.end;x+=2.4)if(x>=minX+.1&&x<maxX-.1)
      box(x-ox,-.29,z-oz,.16,.84,.16,0x6e5740,M.wood)
  }
}

function plants(s,j,ox,oz,seed){
  const r=stream(key(seed,`lake plants:${ox}:${oz}`))
  const greens=[0x718549,0x879450,0x697c42,0x9b9d5e]
  for(let i=0;i<125;i++){
    const x=ox+r(-17.4,17.4),z=oz+r(-17.4,17.4),d=distance(s,x,z)
    if(d<.3||onDeck(j,x,z)||Math.abs(z-j.z)<2&&x>j.start-1&&x<j.end+1)continue
    const y=terrain(s,x,z),color=r.pick(greens),u=x-ox,v=z-oz
    if(d<3.6){
      // Ribbons bend from the root; v=1 at the root and v=0 at the tip.
      for(let k=0;k<3;k++){
        const a=r(0,TAU),w=r(.025,.045),h=r(.45,1.05),dx=Math.cos(a)*w,dz=Math.sin(a)*w
        const lean=r(.05,.18)
        quad([u-dx,y,v-dz],[u+dx,y,v+dz],
          [u+dx*.08+Math.cos(a)*lean,y+h,v+dz*.08+Math.sin(a)*lean],
          [u-dx*.08+Math.cos(a)*lean,y+h,v-dz*.08+Math.sin(a)*lean],color,M.plain,FX.blade,0,[0,0,1,1])
      }
    }else{
      local(u,y,v,r(0,TAU),()=>grassFan(r(.45,.9),r(.18,.42),color))
      if(r()<.22){
        const h=r(.18,.34),flower=r.pick([0xe0d8ad,0xe3c984,0xc2a3b4])
        quad([u-.065,y+h,v],[u+.065,y+h,v],[u+.065,y+h+.09,v],[u-.065,y+h+.09,v],flower,M.plain)
      }
    }
  }
  // Small rough stones gather along the bank, not on the walking surface.
  for(let i=0;i<22;i++){
    const x=ox+r(-17.2,17.2),z=oz+r(-17.2,17.2),d=distance(s,x,z)
    if(d<.6||d>4||onDeck(j,x,z))continue
    const y=terrain(s,x,z),w=r(.18,.56),h=r(.12,.31)
    box(x-ox,y+h*.35,z-oz,w,h,w*r(.65,1.1),r.pick([0x898a79,0x777c6c,0x9a9582]),M.stone)
  }
}
export function lakeshore(item,proxy=false){
  const seed=item.seed>>>0,col=item.col,row=item.row,s=shape(seed),j=jetty(s)
  const ox=col*SIZE+18,oz=row*SIZE+18,base=at(0,0,0)[1]
  // A moving window takes 82,944 height samples per cell. Retain only
  // clipped shoreline triangles, using scalars in flat grass/open water.
  const n=SIZE/STEP,samples=new Array(n*n)
  for(let iz=0;iz<n;iz++){
    let run=-1
    for(let ix=0;ix<n;ix++){
      const x=col*SIZE+ix*STEP,z=row*SIZE+iz*STEP
      const a=vertex(s,x,z+STEP),b=vertex(s,x+STEP,z+STEP),c=vertex(s,x+STEP,z),d=vertex(s,x,z)
      const level=a.y===b.y&&a.y===c.y&&a.y===d.y
      const faces=level?a.y:[]
      for(const t of [[a,b,c],[a,c,d]]){
        const land=clip(t,true),water=clip(t,false)
        polygon(land,ox,oz,0x7b8b58,M.moss,0)
        polygon(water,ox,oz,0x526f66,M.plain,FX.pool)
        if(!level)faces.push(land,water)
      }
      samples[ix+iz*n]=faces
      const submerged=Math.max(a.d,b.d,c.d,d.d)<-.08
      if(!proxy){
        if(submerged&&run<0)run=ix
        if(run>=0&&(!submerged||ix===n-1)){
          const end=submerged&&ix===n-1?ix+1:ix
          const left=col*SIZE+run*STEP,right=col*SIZE+end*STEP
          barrier((left+right)/2,z+STEP/2,right-left,STEP,j,ox,oz)
          run=-1
        }
      }
    }
  }
  jettyMesh(j,ox,oz,proxy)
  if(!proxy)lod(1,()=>plants(s,j,ox,oz,seed))
  return (x,z)=>{
    if(x<-18||x>18||z<-18||z>18)return null
    const X=x+ox,Z=z+oz
    if(onDeck(j,X,Z))return base+DECK
    const ix=Math.min(n-1,Math.floor((x+18)/STEP)),iz=Math.min(n-1,Math.floor((z+18)/STEP))
    const sample=samples[ix+iz*n]
    if(typeof sample==='number')return base+sample
    for(const face of sample){
      const y=sampleTri(face,X,Z)
      if(y!==null)return base+y
    }
    return base+terrain(s,X,Z)
  }
}
