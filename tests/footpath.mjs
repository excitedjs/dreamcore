import assert from 'node:assert/strict'
import {neighborhood} from '../src/world/neighborhood.js'
import {createHash} from 'node:crypto'
import {makeWorld,placeAsset} from '../src/world/create-world.js'
import {begin,finish,rand,stride,FX,M} from '../src/world/geometry.js'

const path={type:'footpath',x:0,z:0,width:4,length:12,seed:731}
const area=path.width*path.length
const digest=world=>{
  const hash=createHash('sha256')
  for(const mesh of world.meshes)hash.update(mesh.data).update(mesh.index)
  return hash.digest('hex')
}
const world=makeWorld([path])
assert.equal(digest(world),digest(makeWorld([path])),'Path changed on reload')
begin()
const before=rand(),after=rand()
finish()
begin()
assert.equal(rand(),before)
placeAsset(path,[path])
assert.equal(rand(),after,'Path consumed the surrounding random stream')
assert.equal(digest(finish()),digest(world),'Path depends on the surrounding random stream')

// Use the geometric normal. The skirt and top can share shading vertices.
const up=(a,b,c)=>(b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z)
function read({meshes}){
  const vertices=[],tops=[],soil=[],water=[],roots=[]
  let skirts=0
  for(const {data,index} of meshes){
    assert.equal(data.length%stride,0)
    assert.equal(index.length%3,0)
    assert(data.every(Number.isFinite),'Invalid vertex')
    const points=[]
    for(let i=0;i<data.length;i+=stride){
      const p={x:data[i],y:data[i+1],z:data[i+2],fx:data[i+12],warmth:data[i+8]-data[i+10]}
      if(p.fx===FX.paver)assert.equal(data[i+11],M.stone)
      if(p.fx===FX.earth)assert.equal(data[i+11],M.soil)
      if(p.fx===FX.blade&&data[i+7]===1)roots.push(p)
      points.push(p)
      vertices.push(p)
    }
    assert(index.every(i=>Number.isInteger(i)&&i>=0&&i<points.length),'Invalid triangle index')
    for(let i=0;i<index.length;i+=3){
      const a=points[index[i]],b=points[index[i+1]],c=points[index[i+2]]
      const triangle=[a,b,c]
      if(a.fx===FX.paver){
        if(up(a,b,c)>0)tops.push(triangle)
        else if(Math.max(a.y,b.y,c.y)-Math.min(a.y,b.y,c.y)>.005)skirts++
      }
      if(a.fx===FX.earth&&up(a,b,c)>0)soil.push(triangle)
      if(a.fx===FX.rainwater)water.push(triangle)
    }
  }
  return {vertices,tops,soil,water,roots,skirts}
}
const {vertices,tops,soil,water,roots,skirts}=read(world)
const height=world.surfaces[0]
assert.equal(height(path.width/2+.1,0),null)
const levels=[]
for(let x=-1.8;x<1.8;x+=.12)for(let z=-5.9;z<5.9;z+=.12)levels.push(height(x,z))
assert(levels.every(Number.isFinite)&&Math.min(...levels)<-.025,'Walking surface misses hollows')
const bare=read(makeWorld([{...path,grass:0}]))
assert.equal(bare.roots.length,0)
assert.deepEqual(bare.tops,tops,'Changing ground cover must not reshuffle the brickwork')
assert.throws(()=>makeWorld([{...path,width:-1}]),/footpath/)
assert.throws(()=>makeWorld([{...path,seed:1.2}]),/footpath/)
const projected=tris=>tris.reduce((sum,t)=>sum+up(...t)/2,0)
assert(Math.abs(projected(soil)-area)<.001,'Mud bed does not cover the path')
assert(projected(tops)>.5*area&&projected(tops)<.999*area,'Expected blocks separated by joints')
assert(projected(water)>0,'Missing rainwater surface')
for(const p of water.flat())assert(Math.abs(p.y)<1e-6,'Water must lie at the path datum')

// Adjacent soil triangles share positions across batch boundaries. Only the
// outer rim may have an edge with no opposite edge at the same elevation.
const seams=new Set()
const point=p=>[p.x,p.y,p.z].join()
for(const tri of soil)for(let i=0;i<3;i++){
  const a=tri[i],b=tri[(i+1)%3]
  if(a.x===b.x&&Math.abs(a.x)===path.width/2||a.z===b.z&&Math.abs(a.z)===path.length/2)continue
  if(!seams.delete(point(b)+'/'+point(a)))seams.add(point(a)+'/'+point(b))
}
assert.equal(seams.size,0,'Open seams in the mud bed')

// Find separate connected top faces, even when a spatial batch contains many bricks.
function connectedBlocks(tops){
  const neighbors=new Map()
  for(const [a,b,c] of tops){
    for(const p of [a,b,c])if(!neighbors.has(p))neighbors.set(p,[])
    neighbors.get(a).push(b)
    neighbors.get(b).push(c)
    neighbors.get(c).push(a)
  }
  const blocks=[]
  for(const start of neighbors.keys()){
    const block=new Set([start])
    for(const p of block){
      for(const q of neighbors.get(p))block.add(q)
      neighbors.delete(p)
    }
    blocks.push([...block])
  }
  return blocks
}
const blocks=connectedBlocks(tops)
const clipped=blocks.filter(b=>b.length>4).length
assert(blocks.length>50&&skirts>=blocks.length*3,'Expected separate, solid paving blocks')
assert(clipped>blocks.length*.05,'Missing chipped corners')
const heights=blocks.map(b=>b.reduce((s,p)=>s+p.y,0)/b.length).sort((a,b)=>a-b)
const median=heights[heights.length>>1]
assert(heights.filter(y=>y<-.01&&median-y>.008).length>blocks.length*.01,'Missing depressions below water level')
assert(heights.at(-1)>0,'Expected raised blocks above water level')

// Some grass must start in exposed soil inside the path.
const covers=(p,[a,b,c])=>up(a,b,p)>=0&&up(b,c,p)>=0&&up(c,a,p)>=0
const exposed=roots.filter(p=>Math.abs(p.x)<path.width/2-.05&&Math.abs(p.z)<path.length/2-.05&&
  soil.some(t=>covers(p,t))&&!tops.some(t=>covers(p,t)))
assert(exposed.length>0,'No blades rooted in joints or gaps')

// Sediment can stain or bury a brick but must not change its shape or pose.
for(const mud of [-.01,1.01,NaN,Infinity,'1'])assert.throws(()=>makeWorld([{...path,mud}]),/footpath/)
const muddyPath={...path,grass:0,mud:1}
const deposited=makeWorld([muddyPath]),muddy=read(deposited)
assert.equal(digest(deposited),digest(makeWorld([muddyPath])),'Mud changed on reload')
const positions=tiles=>tiles.map(t=>t.map(point))
assert.deepEqual(positions(muddy.tops),positions(bare.tops),'Mud moved the paving')
assert(Math.abs(projected(muddy.soil)-area)<.001,'Mud bed lost continuous coverage')

// Probe the same face centroids against the actual soil triangles. A finer
// soil mesh on its own should not count as an increase in visible mud.
function buriedFraction({tops,soil}){
  let buried=0
  for(const [p,q,r] of tops){
    const mid={x:(p.x+q.x+r.x)/3,z:(p.z+q.z+r.z)/3}
    const face=soil.find(t=>covers(mid,t))
    assert(face,'Missing soil underneath paving')
    const [a,b,c]=face
    const bed=(a.y*up(b,c,mid)+b.y*up(c,a,mid)+c.y*up(a,b,mid))/up(a,b,c)
    if(bed>(p.y+q.y+r.y)/3)buried+=up(p,q,r)/2
  }
  return buried/projected(tops)
}
const cleanShare=buriedFraction(bare),mudShare=buriedFraction(muddy)
console.log('Buried paving fractions without and with mud',cleanShare.toFixed(3),mudShare.toFixed(3))
assert(mudShare>cleanShare+.15&&mudShare<.65,'Mud should cover additional bricks while leaving others exposed')

// Compare centimetre-scale changes in geometry.
const key=p=>[p.x,p.y,p.z].map(v=>Math.round(v*100)).join()
const alternate=read(makeWorld([{...path,seed:path.seed+1}]))
const other=new Set(alternate.tops.flat().map(key))
const corners=blocks.flat()
assert(corners.filter(p=>!other.has(key(p))).length>corners.length*.05,'Different seeds repeat the same paving')

// Changing pose can split or merge mesh batches. Compare sorted coordinate
// projections for each layer after undoing the rigid transform.
const pose={...path,x:9,y:.25,z:-8,yaw:Math.PI/2}
const moved=read(makeWorld([pose])).vertices
assert.equal(moved.length,vertices.length)
for(const fx of new Set(vertices.map(p=>p.fx))){
  const sorted=(points,fn)=>points.filter(p=>p.fx===fx).map(fn).sort((a,b)=>a-b)
  for(const project of [(x,y,z)=>x,(x,y,z)=>y,(x,y,z)=>z,(x,y,z)=>x+.73*y+.32*z]){
    const a=sorted(vertices,p=>project(p.x,p.y,p.z))
    const b=sorted(moved,p=>project(pose.z-p.z,p.y-pose.y,p.x-pose.x))
    assert.equal(a.length,b.length)
    assert(a.every((v,i)=>Math.abs(v-b[i])<3e-6),`Incorrect transform for layer ${fx}`)
  }
}
console.log({blocks:blocks.length,clipped,skirts,exposedRoots:exposed.length,
  heights:[heights[0],median,heights.at(-1)],waterArea:projected(water)})

// With wear disabled, measure the bond from the actual edges of whole units.
function modules(surface){
  const width=3,length=6
  const sample=makeWorld([{...path,width,length,surface,damage:0,grass:0}])
  return connectedBlocks(read(sample).tops).map(points=>{
    const xs=points.map(p=>p.x),zs=points.map(p=>p.z)
    const w=Math.max(...xs)-Math.min(...xs),d=Math.max(...zs)-Math.min(...zs)
    const center=Math.min(...xs)+w/2+width/2
    const pitch=width/Math.round(width/(surface==='square'?.30:.35))
    const offset=Math.abs(center/pitch-Math.floor(center/pitch)-.5)
    return {w,d,offset,warmth:points[0].warmth}
  })
}
const square=modules('square'),brick=modules('brick')
assert(square.filter(b=>Math.abs(b.w-.30)<.04&&Math.abs(b.d-.30)<.04&&b.offset<.12).length>
  square.length*.9,'Sidewalk tiles should form aligned 30 cm squares')
assert(square.filter(b=>b.warmth>.01).length>square.length*.6,'Missing warm sidewalk tones')
assert(brick.filter(b=>Math.abs(b.w-.35)<.055&&Math.abs(b.d-.18)<.04).length>
  brick.length*.75,'Lane should retain rectangular bricks')
const staggered=brick.filter(b=>b.offset>.35).length/brick.length
assert(staggered>.3&&staggered<.7,'Lane brick joints should alternate by half a brick')

// Inspect only the top triangles along the two kerbs. This also catches a
// level walking surface with a visible step or a cap covering the first tile.
const lane=makeWorld([{type:'lane',x:0,z:0,pathSeed:731}])
const sample=lane.surfaces[0],curb=2.27,half=.0635,edge=curb+half,rise=.072
for(const s of [-1,1]){
  let caps=0,tiles=0
  for(const {data:d,index} of lane.meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride
    if(d[a+11]!==M.stone||Math.abs(s*d[a]-edge)>.5)continue
    const z=d[a+2]
    if(!(z>-20&&z<-8||z>12&&z<30))continue
    const b=index[i+1]*stride,c=index[i+2]*stride
    const ny=(d[b+2]-z)*(d[c]-d[a])-(d[b]-d[a])*(d[c+2]-z)
    if(ny<=0)continue
    const lo=Math.min(s*d[a],s*d[b],s*d[c]),hi=Math.max(s*d[a],s*d[b],s*d[c])
    if(d[a+12]===FX.paver){
      if(lo>edge+.25||hi<=edge)continue
      assert(lo>=edge-.0001,'Raised paver overlaps the kerb cap')
      if(lo<edge+.012&&hi>=edge+.25)tiles++
    }else{
      if(lo>=curb||hi<=curb)continue
      assert(Math.abs(lo-curb+half)<.0001&&Math.abs(hi-edge)<.0001,'Unexpected cap width')
      caps++
    }
    for(const j of [a,b,c])assert(Math.abs(d[j+1]-rise)<.0001,`Step at kerb near ${d[j]},${d[j+2]}`)
  }
  assert(caps>20&&tiles>80,`Missing raised paving along side ${s}`)
  for(const z of [-18,-10,14,25])for(const x of [curb-half,curb,edge,edge+.012,edge+.13,edge+.25]){
    const h=sample(s*x,z)
    assert(Number.isFinite(h)&&Math.abs(h-rise)<.0001,`Walking height diverges from the kerb or first tile at ${s*x},${z}`)
  }
  for(const x of [curb,edge+.15,3.2]){
    const h=sample(s*x,s<0?0:7)
    assert(Number.isFinite(h)&&h>-.08&&h<.01,'Raised pavement blocks the side passage')
  }
}
// A kerb belongs to the lane's local frame. Lifting or turning the entire
// asset must move the step and its collision sampling together.
const movedLane={type:'lane',x:4,y:.18,z:-3,yaw:Math.PI/2,pathSeed:18}
const movedHeight=makeWorld([movedLane]).surfaces[0]
for(const side of [-1,1]){
  for(const x of [curb,edge+.14]){
    assert(Math.abs(movedHeight(movedLane.x+15,movedLane.z-side*x)-movedLane.y-rise)<.0001)
  }
}
assert.throws(()=>makeWorld([{...path,surface:'square',kerbSide:2}]),/footpath/)
console.log('Square tiles, staggered road bricks and flush kerb checks passed')

// Test the actual polygons, including the split units. Sorting along x
// limits separation checks to triangles with overlapping bounds.
function checkFaces(tops,height){
  const faces=tops.map(t=>({
    t,left:Math.min(...t.map(p=>p.x)),right:Math.max(...t.map(p=>p.x)),
    back:Math.min(...t.map(p=>p.z)),front:Math.max(...t.map(p=>p.z))
  })).sort((a,b)=>a.left-b.left)
  const apart=(a,b)=>a.some((p,i)=>b.every(q=>up(p,a[(i+1)%3],q)<=1e-9))
  for(let i=0;i<faces.length;i++){
    const a=faces[i]
    for(const {x,y,z} of a.t)
      assert(Math.abs(height(x,z)-y)<1e-5,`Walking height disagrees with paver at ${x}, ${z}`)
    for(let j=i+1;j<faces.length&&faces[j].left<a.right;j++){
      const b=faces[j]
      if(a.front<=b.back||a.back>=b.front)continue
      assert(apart(a.t,b.t)||apart(b.t,a.t),`Overlapping pavers near ${a.left}, ${a.front}`)
    }
  }
}

for(const surface of ['square','brick','stone'])for(const seed of [7,419,5211]){
  const sample=makeWorld([{...path,seed,surface,width:3,length:9,damage:seed===7?1:.32}])
  const {tops,roots}=read(sample)
  checkFaces(tops,sample.surfaces[0])
  const units=connectedBlocks(tops)
  const skewed=units.filter(b=>b.length===4&&b.some((p,i)=>{
    const q=b[(i+1)%4]
    return Math.abs(q.x-p.x)>.14&&Math.abs(q.z-p.z)>.003&&Math.abs(q.z-p.z)<.037
  }))
  assert(skewed.length>units.length*.11,'Courses lost their irregular edge angles')
  // Blades have two base vertices straddling their stem on the seam.
  const centers=[]
  for(let i=0;i<roots.length;i+=2)
    centers.push({x:(roots[i].x+roots[i+1].x)/2,z:(roots[i].z+roots[i+1].z)/2})
  assert(centers.length&&centers.every(p=>!tops.some(t=>covers(p,t))),'A grass root penetrates a stone')
  if(surface==='square'){
    // Reclaimed grey inserts should occur in groups among the red tiles.
    const grey=units.filter(b=>b[0].warmth<.105)
    const wide=units.filter(b=>Math.max(...b.map(p=>p.x))-Math.min(...b.map(p=>p.x))>.346)
    const paired=grey.filter(([p])=>grey.some(([q])=>p!==q&&Math.hypot(p.x-q.x,p.z-q.z)<.55))
    assert(wide.length>1&&paired.length>4,'Missing clusters of mixed-size replacement tiles')
  }
}
console.log('Deformed courses, patch repairs, grass joints and walking heights passed')

// The stationery shop is set back from the regular sidewalk. Its approach
// should widen into the entrance, leaving a mix of paving and soil to each side.
{
  const shop=neighborhood.find(p=>p.type==='highStreet'&&p.x===-5.25)
  const outside=neighborhood.find(p=>p.type==='outside')
  const [door]=makeWorld([shop],neighborhood).lights.find(l=>l[4]===1)
  const left=shop.x-shop.width/2,right=shop.x+shop.width/2
  const walk=58.92,threshold=shop.z-3.69
  const street=makeWorld([outside],neighborhood),pavers=[],earth=[]
  for(const {data:d,index} of street.meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride,fx=d[a+12]
    if(fx!==FX.paver&&fx!==FX.earth)continue
    const b=index[i+1]*stride,c=index[i+2]*stride
    // Include the meeting course on the old walk, but avoid materialising
    // the entire street's vertices or the vertical skirts of the stones.
    if(Math.max(d[a],d[b],d[c])<left||Math.min(d[a],d[b],d[c])>right||
       Math.max(d[a+2],d[b+2],d[c+2])<walk-.35||Math.min(d[a+2],d[b+2],d[c+2])>threshold)continue
    if((d[b+2]-d[a+2])*(d[c]-d[a])<=(d[b]-d[a])*(d[c+2]-d[a+2]))continue
    const t=[a,b,c].map(k=>({x:d[k],y:d[k+1],z:d[k+2]}))
    if(fx===FX.paver)pavers.push(t)
    else earth.push(t)
  }
  checkFaces(pavers,street.surfaces[0])

  // Sample across courses. Soil under a paver does not count as exposed.
  const entrance=[],west=[],east=[]
  for(let x=left+.12;x<right-.1;x+=.087){
    const row={paved:0,bare:0,reach:0}
    let n=0
    for(let z=walk+.04;z<threshold;z+=.067){
      const point={x,z}
      n++
      if(pavers.some(t=>covers(point,t))){row.paved++;row.reach=(z-walk)/(threshold-walk)}
      else if(earth.some(t=>covers(point,t)))row.bare++
    }
    row.paved/=n;row.bare/=n
    if(Math.abs(x-door)<.65)entrance.push(row)
    else if(x<door-1.2)west.push(row)
    else if(x>door+1.2)east.push(row)
  }
  const mean=(rows,key)=>rows.reduce((v,row)=>v+row[key],0)/rows.length
  assert(mean(entrance,'reach')>.9&&mean(entrance,'paved')>.74,'Paving stops short of the stationery shop door')
  for(const side of [west,east]){
    assert(mean(side,'bare')>.12&&mean(side,'paved')>.08,'Expected old paving interspersed with exposed earth beside the entrance')
    assert(mean(side,'paved')<mean(entrance,'paved')-.1,'The approach should favour the doorway')
  }
  const ends=[...west,...east].filter(row=>row.paved>.05).map(row=>row.reach)
  assert(Math.max(...ends)-Math.min(...ends)>.25,'Paving ends in a straight line across the frontage')
}
console.log('Stationery shop entrance and broken paving margins passed')
