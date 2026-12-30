// Short, conservative target checks using the existing Walker and support samplers.
import {createSupportSampler} from '../world/v3/support.js'
import {TILE_SIZE} from '../world/v3/limits.js'
import {WALKER_RADIUS,collisionGridKey} from '../simulation/navigation.js'
import {Frustum,Matrix4,Vector3} from 'three'
const EPS=1e-8
// Segment vs conservatively enlarged oriented box. Inflating both local axes
// over-approximates the circular collision radius and errs toward rejection.
function crossesBox(a,b,wall,r,low,high){
  const [x,y,z,w,h,d,c,s]=wall
  if(y-h>high||y+h<low)return false
  const local=p=>[c*(p[0]-x)-s*(p[2]-z),s*(p[0]-x)+c*(p[2]-z)]
  const p=local(a),q=local(b),half=[w+r,d+r]
  let enter=0,exit=1
  for(let j=0;j<2;j++){
    const delta=q[j]-p[j]
    if(Math.abs(delta)<EPS){if(Math.abs(p[j])>half[j])return false;continue}
    let t0=(-half[j]-p[j])/delta,t1=(half[j]-p[j])/delta
    if(t0>t1)[t0,t1]=[t1,t0]
    enter=Math.max(enter,t0);exit=Math.min(exit,t1)
    if(enter>exit)return false
  }
  return true
}
export class Hold{
  constructor(){this.cancel()}
  cancel(){this.source=null;this.preview=null;this.started=0}
  start(source,now,visible){
    if(!visible||this.source||source?.targetRayMode!=='tracked-pointer'||!source.targetRaySpace)return
    this.source=source
    this.started=now
  }
  update(source,preview,now,generation,{visible,tracked}){
    if(source!==this.source)return
    if(!visible||!tracked){this.cancel();return}
    this.preview=preview?{preview,now,generation}:null
  }
  select(source,now,generation,recheck,{visible,tracked}){
    const p=this.preview
    if(!visible||!tracked){this.cancel();return null}
    if(source!==this.source||!p||now-this.started<150||now-p.now>100||generation!==p.generation)return null
    const result=recheck(p.preview)
    this.cancel()
    return result
  }
  end(source){if(source===this.source)this.cancel()}
}

// A release must confirm the marker the user actually saw, not a different
// destination produced by a last-moment controller movement.
export function sameLanding(a,b){
  return !!a&&!!b&&Math.hypot(a.x-b.x,a.z-b.z)<=.12&&Math.abs(a.y-b.y)<=.06
}

// Same Walker solver and collision index as ordinary walking. `dryDisk` is a
// mandatory world-specific certificate: undefined/unknown means reject. This
// routine itself makes no claim about a world's water or loading classifier.
export function sweptWalker({walker,a,b,dryDisk,headHeight=1.73,radius=WALKER_RADIUS,maxRange=4,maxSlope=.3}){
  if(typeof dryDisk!=='function')return null
  const dx=b[0]-a[0],dz=b[2]-a[2],distance=Math.hypot(dx,dz)
  if(!Number.isFinite(distance)||distance<.15||distance>maxRange||!Number.isFinite(headHeight)||headHeight<.5||headHeight>2.5)return null
  const count=Math.ceil(distance/.04),walls=new Set()
  let y=a[1],minY=y,maxY=y
  for(let i=0;i<=count;i++){
    const x=a[0]+dx*i/count,z=a[2]+dz*i/count
    // Inflate the probed footprint by half the .04 m segment step. Point
    // probes are still an approximation, not a proof for arbitrary slivers.
    if(!dryDisk(x,z,radius+.02,y))return null
    const [rx,ry,rz]=walker.resolve(x,z,y)
    if(!Number.isFinite(ry)||Math.hypot(rx-x,rz-z)>.002||Math.abs(ry-y)>maxSlope*distance/count+.005)return null
    y=ry;minY=Math.min(minY,y);maxY=Math.max(maxY,y)
    if(maxY-minY>.3)return null
    for(const wall of walker.walls.get(collisionGridKey(x,z))??[])walls.add(wall)
  }
  // Use an analytic swept test against every nearby blocker, not only point
  // samples; this catches arbitrarily thin walls and ceilings.
  if([...walls].some(wall=>crossesBox(a,b,wall,radius,minY+.186,maxY+headHeight+.1)))return null
  return {x:b[0],y,z:b[2]}
}

// V3 support samplers are the same packed structural surfaces as Walker.
// Any unloaded or non-walkable sample rejects; samples cannot prove the
// absence of water slivers narrower than their spacing.
export function makeV3DryDisk(tiles){
  const available=tiles.filter(t=>t.support)
  if(!available.length)return ()=>false
  const baseX=available[0].ox,baseZ=available[0].oz,samplers=new Map()
  for(const {support,ox,oz} of available){
    const ix=Math.round((ox-baseX)/TILE_SIZE),iz=Math.round((oz-baseZ)/TILE_SIZE)
    samplers.set(ix+','+iz,createSupportSampler(support,ox,oz))
  }
  const points=[[0,0]]
  for(const [fraction,count] of [[.5,8],[1,16]])for(let i=0;i<count;i++){
    const theta=i*Math.PI*2/count;points.push([fraction*Math.cos(theta),fraction*Math.sin(theta)])
  }
  return (x,z,r,expectedY)=>{
    for(const [dx,dz] of points){
      const px=x+r*dx,pz=z+r*dz
      const ix=Math.floor((px-baseX+TILE_SIZE/2)/TILE_SIZE),iz=Math.floor((pz-baseZ+TILE_SIZE/2)/TILE_SIZE)
      const sample=samplers.get(ix+','+iz),y=sample?.(px,pz)
      if(!Number.isFinite(y)||Math.abs(y-expectedY)>=.06)return false
    }
    return true
  }
}

// Authored-world classifier: walker's authored y=0 fallback is valid,
// while actual visible FX.pool triangles are conservatively excluded (even
// where a bridge passes above them). Build only on demand, not every frame.
export function authoredWater(meshes){
  const result=[]
  for(const {data,index} of meshes){
    let hasWater=false
    for(let i=12;i<data.length;i+=16)if(data[i]===7){hasWater=true;break}
    if(!hasWater)continue
    for(let i=0;i<index.length;i+=3){
      const a=index[i]*16,b=index[i+1]*16,c=index[i+2]*16
      if(data[a+12]!==7&&data[b+12]!==7&&data[c+12]!==7)continue
      result.push([[data[a],data[a+2]],[data[b],data[b+2]],[data[c],data[c+2]]])
    }
  }
  return result
}
function diskTouchesTriangle(x,z,r,tri){
  const cross=(a,b)=>(b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0])
  const signs=[cross(tri[0],tri[1]),cross(tri[1],tri[2]),cross(tri[2],tri[0])]
  if(signs.every(v=>v>=0)||signs.every(v=>v<=0))return true
  for(let i=0;i<3;i++){
    const a=tri[i],b=tri[(i+1)%3],dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz
    const t=len?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/len)):0
    if(Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<=r)return true
  }
  return false
}
export function makeAuthoredDryDisk(walker,water){
  return (x,z,r,expectedY)=>{
    if(!Number.isFinite(walker.limit)||Math.abs(x)+r>=walker.limit||Math.abs(z)+r>=walker.limit)return false
    if(water.some(tri=>diskTouchesTriangle(x,z,r,tri)))return false
    for(const [fraction,count] of [[0,1],[.5,8],[1,16]])for(let i=0;i<count;i++){
      const angle=i*Math.PI*2/count,px=x+r*fraction*Math.cos(angle),pz=z+r*fraction*Math.sin(angle)
      const y=walker.floor(px,pz,expectedY+.345)
      if(!Number.isFinite(y)||Math.abs(y-expectedY)>.06)return false
    }
    return true
  }
}

// The ray only proposes a point; the full Walker/dry/visibility checks must
// still approve it. The cap prevents a high overhead floor being selected.
export function aimGround({origin,direction,walker,maxRay=8}){
  if(!origin||!direction||![...origin,...direction].every(Number.isFinite))return null
  const length=Math.hypot(...direction)
  if(length<1e-6||direction[1]/length>-.08)return null
  const d=direction.map(v=>v/length),cap=origin[1]+.05
  let prior=null
  for(let t=.05;t<=maxRay;t+=.05){
    const x=origin[0]+d[0]*t,z=origin[2]+d[2]*t,rayY=origin[1]+d[1]*t
    const floor=walker.floor(x,z,cap)
    if(!Number.isFinite(floor)){prior=null;continue}
    if(rayY<=floor&&prior){
      let lo=prior,hi=t
      for(let j=0;j<8;j++){
        const m=(lo+hi)/2,mx=origin[0]+d[0]*m,mz=origin[2]+d[2]*m,my=origin[1]+d[1]*m,h=walker.floor(mx,mz,cap)
        if(!Number.isFinite(h))return null
        if(my>h)lo=m;else hi=m
      }
      const u=(lo+hi)/2,px=origin[0]+d[0]*u,pz=origin[2]+d[2]*u,y=walker.floor(px,pz,cap)
      return Number.isFinite(y)?[px,y,pz]:null
    }
    prior=t
  }
  return null
}

// Require the complete ring bounds within both actual eye frusta. Depth
// occlusion remains ordinary per-eye rendering, not a claimed CPU test.
export function bothEyesCanSee(point,cameras,ringRadius=.23){
  if(!point||point.length!==3||!point.every(Number.isFinite)||cameras.length<2)return false
  const center=new Vector3(point[0],point[1]+.025,point[2])
  return cameras.every(camera=>{
    const f=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    return f.planes.every(plane=>plane.distanceToPoint(center)>=ringRadius)
  })
}
