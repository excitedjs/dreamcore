import {survey,county} from '../src/world/region.js'
import {compass} from '../src/world/town.js'
import assert from 'node:assert/strict'
import {makeWorld} from '../src/world/create-world.js'
import {neighborhood} from '../src/world/neighborhood.js'
import {generateTown,parseTownSeed,townBlock} from '../src/world/town.js'
import {FX,M,stride} from '../src/world/geometry.js'

// No arguments exercises the authored neighborhood as before.
const args=process.argv.slice(2)
const seed=args.length===2&&['--town','--estate'].includes(args[0])?parseTownSeed('seed='+encodeURIComponent(args[1])):null
assert(!args.length||seed!==null,'Usage: node tests/intersections.mjs [--town|--estate <uint32>]')
// A gate can be far from the centre of its parcel. Include the whole
// property, so we check both wings and the back lane even on long sites.
function completeEstate(seed){
  const {estateI,estateJ}=county(seed,0,0)
  const {left,right,top,bottom}=survey(seed,estateI,estateJ)
  const {toWorld}=compass(seed)
  const cell=(i,j)=>toWorld(i+.5,j+.5).map(Math.floor)
  const {parcel}=townBlock(seed,...cell(estateI,estateJ)).lots[0]
  const result=[]
  for(let row=top;row<bottom;row++)for(let col=left;col<right;col++){
    const [i,j]=cell(col,row)
    const {plan,lots:[lot]}=townBlock(seed,i,j)
    if(lot.parcel===parcel)for(const p of plan)result.push({...p,cell:i+','+j,x:p.x+36*i+18,z:p.z+36*j+18})
  }
  assert.equal(result.filter(p=>p.type==='estateGate').length,1)
  return result
}
const estate=args[0]==='--estate'
const plan=seed===null?neighborhood:estate?completeEstate(seed):generateTown(seed).plan
// Match the local context used at runtime, including the neighbour
// silhouettes carried on each cell's ground. Compare all cells afterwards.
const groups=new Map()
for(const p of plan){
  if(!groups.has(p.cell))groups.set(p.cell,[])
  groups.get(p.cell).push(p)
}
if(seed!==null)console.log('Checking',estate?'estate':'town',seed,plan.length,'assets')
const ground=new Set(['lane','outside','townGround'])

// Checks non-coplanar triangle surface crossings between distinct authored assets.
// It cannot detect coplanar overlap, containment without a surface crossing, or
// conflicts within one asset. Two leaf deflections supplement the rest pose
// without attempting to cover every phase of the animation. Ground
// intersections at or below 0.17 m are ignored as ground/curb clutter.
const CELL=2, floor=Math.floor
function extract(item,id,gust=0) {
  const world=makeWorld([item],groups.get(item.cell)), meshes=[], bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]
  for(const mesh of world.meshes) {
    const d=mesh.data, ix=mesh.index, triangles=new Float32Array(ix.length*3)
    // Match leafPower and windOffset in materials/wind.glsl. Deform once
    // per unique vertex, keeping the petioles pinned throughout each gust.
    if(gust)for(let i=0;i<d.length;i+=stride)if(d[i+12]===FX.foliage){
      const power=.034*d[i+13]*(1-d[i+7])*gust
      d[i]+=.72*power
      d[i+2]+=.52*power
    }
    let used=0
    const gTop=item.lots?.[0]?.corners?Math.max(item.y??0,...item.lots[0].corners):(item.y??0)
    for(let i=0;i<ix.length;i+=3) {
      const p=ix[i]*stride,q=ix[i+1]*stride,r=ix[i+2]*stride
      const maxY=Math.max(d[p+1],d[q+1],d[r+1])
      if(ground.has(item.type)&&maxY<=gTop+0.17)continue
      for(const offset of [p,q,r]) for(let axis=0;axis<3;axis++) {
        const value=d[offset+axis]; triangles[used++]=value
        bounds[axis]=Math.min(bounds[axis],value); bounds[axis+3]=Math.max(bounds[axis+3],value)
      }
    }
    if(used) meshes.push(triangles.subarray(0,used))
  }
  return {id,item,meshes,bounds}
}
function candidates(asset,box) {
  const result=[]
  for(const triangles of asset.meshes) for(let i=0;i<triangles.length;i+=9) {
    const lx=Math.min(triangles[i],triangles[i+3],triangles[i+6]), hx=Math.max(triangles[i],triangles[i+3],triangles[i+6])
    const ly=Math.min(triangles[i+1],triangles[i+4],triangles[i+7]), hy=Math.max(triangles[i+1],triangles[i+4],triangles[i+7])
    const lz=Math.min(triangles[i+2],triangles[i+5],triangles[i+8]), hz=Math.max(triangles[i+2],triangles[i+5],triangles[i+8])
    if(lx<=box[3]&&hx>=box[0]&&ly<=box[4]&&hy>=box[1]&&lz<=box[5]&&hz>=box[2])
      result.push({t:triangles.subarray(i,i+9),lo:[lx,ly,lz],hi:[hx,hy,hz]})
  }
  return result
}
const overlap=(a,b)=>a[0]<=b[3]&&a[3]>=b[0]&&a[1]<=b[4]&&a[4]>=b[1]&&a[2]<=b[5]&&a[5]>=b[2]
const key=(x,y,z)=>`${x},${y},${z}`
// Segment-triangle Möller–Trumbore. Return point for non-coplanar crossings.
function segment(a,b,t) {
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
  const e1x=t[3]-t[0],e1y=t[4]-t[1],e1z=t[5]-t[2],e2x=t[6]-t[0],e2y=t[7]-t[1],e2z=t[8]-t[2]
  const px=dy*e2z-dz*e2y,py=dz*e2x-dx*e2z,pz=dx*e2y-dy*e2x, det=e1x*px+e1y*py+e1z*pz
  if(Math.abs(det)<1e-9)return null
  const inv=1/det,tx=a[0]-t[0],ty=a[1]-t[1],tz=a[2]-t[2],u=(tx*px+ty*py+tz*pz)*inv
  if(u < -1e-6||u>1.000001)return null
  const qx=ty*e1z-tz*e1y,qy=tz*e1x-tx*e1z,qz=tx*e1y-ty*e1x,v=(dx*qx+dy*qy+dz*qz)*inv
  if(v < -1e-6||u+v>1.000001)return null
  const s=(e2x*qx+e2y*qy+e2z*qz)*inv
  if(s < -1e-6||s>1.000001)return null
  return [a[0]+s*dx,a[1]+s*dy,a[2]+s*dz]
}
function intersect(a,b,minY) {
  const av=[[a[0],a[1],a[2]],[a[3],a[4],a[5]],[a[6],a[7],a[8]]], bv=[[b[0],b[1],b[2]],[b[3],b[4],b[5]],[b[6],b[7],b[8]]]
  for(let i=0;i<3;i++){const p=segment(av[i],av[(i+1)%3],b);if(p && p[1]>minY)return p}
  for(let i=0;i<3;i++){const p=segment(bv[i],bv[(i+1)%3],a);if(p && p[1]>minY)return p}
  return null
}
function cross(a,b) {
  const box=[Math.max(a.bounds[0],b.bounds[0]),Math.max(a.bounds[1],b.bounds[1]),Math.max(a.bounds[2],b.bounds[2]),Math.min(a.bounds[3],b.bounds[3]),Math.min(a.bounds[4],b.bounds[4]),Math.min(a.bounds[5],b.bounds[5])]
  const aa=candidates(a,box),bb=candidates(b,box)
  if(!aa.length||!bb.length)return null
  const grid=new Map()
  for(let i=0;i<bb.length;i++) {
    const t=bb[i]
    for(let x=floor(Math.max(t.lo[0],box[0])/CELL);x<=floor(Math.min(t.hi[0],box[3])/CELL);x++)
    for(let y=floor(Math.max(t.lo[1],box[1])/CELL);y<=floor(Math.min(t.hi[1],box[4])/CELL);y++)
    for(let z=floor(Math.max(t.lo[2],box[2])/CELL);z<=floor(Math.min(t.hi[2],box[5])/CELL);z++) {
      const k=key(x,y,z);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(i)
    }
  }
  const seen=new Int32Array(bb.length); let hits=0, first=null
  const topOf=o=>o.item.lots?.[0]?.corners?Math.max(o.item.y??0,...o.item.lots[0].corners):(o.item.y??0)
  const minY=[a,b].some(o=>ground.has(o.item.type))?Math.max(topOf(a),topOf(b))+0.24:-Infinity
  for(let i=0;i<aa.length;i++) {
    const t=aa[i],id=i+1
    for(let x=floor(Math.max(t.lo[0],box[0])/CELL);x<=floor(Math.min(t.hi[0],box[3])/CELL);x++)
    for(let y=floor(Math.max(t.lo[1],box[1])/CELL);y<=floor(Math.min(t.hi[1],box[4])/CELL);y++)
    for(let z=floor(Math.max(t.lo[2],box[2])/CELL);z<=floor(Math.min(t.hi[2],box[5])/CELL);z++) for(const j of grid.get(key(x,y,z))||[]) {
      if(seen[j]===id)continue;seen[j]=id
      const u=bb[j]
      if(t.lo[0]>u.hi[0]||t.hi[0]<u.lo[0]||t.lo[1]>u.hi[1]||t.hi[1]<u.lo[1]||t.lo[2]>u.hi[2]||t.hi[2]<u.lo[2])continue
      const p=intersect(t.t,u.t,minY);if(!p)continue
      hits++; if(!first)first=p.map(n=>+n.toFixed(2))
    }
  }
  return hits?{hits,first}:null
}
const assets=plan.map((item,i)=>extract(item,i))
// Check feet and wheels against the rendered paving, independently of the
// placement helper. A prop can straddle a kerb even when its centre is clear.
// Index the contact samples. Allow a tyre to bridge a 12 mm joint and
// broader feet to bridge up to 15 mm at a chipped edge. Keep the vertical
// tolerance at 2 mm and prefer a direct hit to any nearby edge.
const contacts=new Map(),joint=.015,bin=v=>floor(v/.5)
const onPaving=new Set(['bench','planters','iceCart','bicycle','pot'])
// The town planner also puts the trikes, lamps and market stalls on pavers.
// Keep the authored neighborhood's ground checks unchanged.
if(seed!==null)for(const type of ['deliveryTrike','lamp','marketStall','marketTent','busStop'])onPaving.add(type)
for(const {item,bounds,meshes} of assets){
  if(!onPaving.has(item.type)||item.y!==undefined)continue
  const seen=new Set()
  for(const tri of meshes)for(let i=0;i<tri.length;i+=3){
    if(tri[i+1]>bounds[1]+.0001)continue
    const x=tri[i],y=tri[i+1],z=tri[i+2],id=key(x,y,z)
    if(seen.has(id))continue
    seen.add(id)
    const cell=key(bin(x),0,bin(z))
    if(!contacts.has(cell))contacts.set(cell,[])
    contacts.get(cell).push({item,x,y,z,distance:Infinity,ground:-Infinity})
  }
}
function sample(p,d,a,b,c,det){
  const dx=p.x-d[a],dz=p.z-d[a+2]
  const u=(dx*(d[c+2]-d[a+2])-dz*(d[c]-d[a]))/det
  const v=((d[b]-d[a])*dz-(d[b+2]-d[a+2])*dx)/det
  if(u>=0&&v>=0&&u+v<=1){
    const y=d[a+1]+u*(d[b+1]-d[a+1])+v*(d[c+1]-d[a+1])
    p.ground=p.distance===0?Math.max(p.ground,y):y
    p.distance=0
  }else if(p.distance>0){
    // Use the nearest point on the actual top perimeter at a joint.
    for(const [i,j] of [[a,b],[b,c],[c,a]]){
      const x=d[j]-d[i],z=d[j+2]-d[i+2]
      const t=Math.min(1,Math.max(0,((p.x-d[i])*x+(p.z-d[i+2])*z)/(x*x+z*z)))
      const distance=Math.hypot(d[i]+t*x-p.x,d[i+2]+t*z-p.z)
      if(distance<p.distance){
        p.ground=d[i+1]+t*(d[j+1]-d[i+1])
        p.distance=distance
      }
    }
  }
}
// A pivot inside the window can put feet on the neighbouring cell.
const pavements=plan.filter(o=>ground.has(o.type)||o.type==='footpath').map(lane=>[lane,groups.get(lane.cell)])
if(seed!==null&&!estate){
  const outer=new Set()
  for(const feet of contacts.values())for(const {x,z} of feet){
    const i=Math.floor(x/36),j=Math.floor(z/36),k=i+','+j
    if((i>=-2&&i<2&&j>=-2&&j<2)||outer.has(k))continue
    outer.add(k)
    const next=townBlock(seed,i,j).plan.map(o=>({...o,x:o.x+36*i+18,z:o.z+36*j+18}))
    pavements.push([next[0],next])
  }
}
for(const [lane,context] of pavements){
  for(const {data:d,index} of makeWorld([lane],context).meshes){
    for(let i=0;i<index.length;i+=3){
      const a=index[i]*stride,b=index[i+1]*stride,c=index[i+2]*stride
      const isGround=d[a+12]===FX.paver||(lane.type==='townGround'&&Math.abs(d[a+1]-(lane.y??0))<1e-4&&(d[a+11]===M.soil||d[a+11]===M.moss||d[a+11]===M.stone))
      if(!isGround)continue
      const det=(d[b]-d[a])*(d[c+2]-d[a+2])-(d[b+2]-d[a+2])*(d[c]-d[a])
      if(det>=-1e-8)continue // Ignore skirts sharing the top vertices.
      const x0=bin(Math.min(d[a],d[b],d[c])-joint),x1=bin(Math.max(d[a],d[b],d[c])+joint)
      const z0=bin(Math.min(d[a+2],d[b+2],d[c+2])-joint),z1=bin(Math.max(d[a+2],d[b+2],d[c+2])+joint)
      for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
        const points=contacts.get(key(x,0,z))
        if(points)for(const p of points)sample(p,d,a,b,c,det)
      }
    }
  }
}
const unsupported=[]
assert(contacts.size>0,'Missing prop contact samples')
for(const points of contacts.values())for(const {item,x,y,z,distance,ground} of points){
  const tolerance=item.type==='bicycle'||item.type==='deliveryTrike'?.012:joint
  if(distance>tolerance||Math.abs(y-ground)>=.002){
    unsupported.push({prop:`${item.type} at ${item.x},${item.z}`,foot:[x,y,z],distance,ground})
  }
}
if(unsupported.length)console.error(unsupported)
function audit(scene,pose){
  let offenders=0
  for(let i=0;i<scene.length;i++)for(let j=i+1;j<scene.length;j++) {
    const a=scene[i],b=scene[j]
    if(ground.has(a.item.type)&&ground.has(b.item.type))continue
    if(pose!=='rest'&&a.item.type!=='tree'&&b.item.type!=='tree')continue
    if(!overlap(a.bounds,b.bounds))continue
    const result=cross(a,b)
    if(result) {
      const label=o=>`${o.id}:${o.item.type}(${o.item.x},${o.item.z})`
      console.error(`${label(a)} / ${label(b)}: ${result.hits} crossings; first (${result.first.join(', ')})`)
      offenders++
    }
  }
  assert.equal(offenders,0,`${offenders} asset pairs have surface crossings (${pose})`)
}
audit(assets,'rest')
for(const gust of [-1.382,(1.382+.63)*1.57]){
  const scene=assets.map(o=>o.item.type==='tree'?extract(o.item,o.id,gust):o)
  audit(scene,'leaf gust '+gust)
}
assert.equal(unsupported.length,0,'Feet or wheels unsupported by the rendered pavers')
console.log('No cross-asset surface crossings at rest or in two tree wind poses')
