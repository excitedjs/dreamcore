import assert from 'node:assert/strict'
import {begin,finish,local,M,FX,stride} from '../src/world/geometry.js'
import {townGround} from '../src/world/districts/town-ground.js'
import {blockPlan} from '../src/world/block.js'
import {makeWorld} from '../src/world/create-world.js'

const edge=18,level=-.071
function ground({north=0,west=0,east=0,south=0,turn=0,seed=71,estate=false,lane,i=-3,row=2,context=[]}={}){
  const lot={a:-18+west,b:18,back:-18+north,front:18,north,west,east,south,
    i,row,estate,lane,family:972,kind:'flats',turn,j:turn===1?1:2}
  begin();let height
  local(0,0,0,0,()=>{height=townGround({chunk:true,lots:[lot],seed},context)})
  return {height,lot,...finish()}
}
const triangles=world=>world.meshes.reduce((n,m)=>n+m.index.length/3,0)
function edgeFaces(world,axis,value){
  const out=[]
  for(const {data,index} of world.meshes)for(let i=0;i<index.length;i+=3){
    const pts=Array.from(index.slice(i,i+3),id=>Array.from(data.slice(id*stride,(id+1)*stride)))
    if(pts.every(p=>Math.abs(p[axis]-value)<1e-5))out.push(pts)
  }
  return out
}
// No road in any direction: paving reaches all four boundaries, with no
// asphalt gutter, kerb or vertical ditch regardless of frontage rotation.
for(let turn=0;turn<4;turn++){
  const world=ground({turn}),{height,meshes}=world
  for(const t of [-14,-9,0,8,14])for(const [x,z] of [[-18,t],[18,t],[t,-18],[t,18]]){
    assert.equal(height(x,z),0,'flush at an open seam')
    const X=x===-18?-17.94:x===18?17.94:x,Z=z===-18?-17.94:z===18?17.94:z
    assert(height(X,Z)>-.03,'no depressed edge beside seam')
  }
  for(const {data} of meshes)for(let k=0;k<data.length;k+=stride)
    assert.notEqual(data[k+11],M.asphalt,'no asphalt when there is no road')
  for(const [axis,value] of [[0,-18],[0,18],[2,-18],[2,18]])
    assert.equal(edgeFaces(world,axis,value).length,0,'no vertical tile boundary')
  assert.equal(height(18.001,0),null)
  assert(triangles(world)<65000)
}
// Real road centres are continuous across x/z; the raised walks run to an
// open tile edge and taper only where a perpendicular road actually exists.
for(const turn of [0,1,2,3]){
  const w=ground({north:5,west:0,turn})
  for(const x of [-17.9,-10,0,10,17.9]){
    assert.equal(w.height(x,-16),level,'north road centre')
    assert(w.height(x,-13.5)>-.03,'sidewalk continues to seam')
  }
  assert.equal(w.height(0,18),0,'no south gutter')
  const t=ground({north:5,west:0,east:4,south:0,turn})
  assert(t.height(16,-13.2)>-.03,'sidewalk before junction')
  assert.equal(t.height(17.8,-13.2),level,'sidewalk tapers into east junction')
  assert.equal(t.height(0,18),0,'no south gutter at T junction')
  const cross=ground({north:5,west:4,east:4,south:5,turn})
  assert.equal(cross.height(0,-16),level)
  assert.equal(cross.height(-16,0),level)
  assert(cross.height(0,-13.5)>-.03,'raised north sidewalk')
  assert(cross.height(-13.5,0)>-.03,'raised west sidewalk')
  for(const {data} of cross.meshes)for(let i=0;i<data.length;i+=stride)
    assert(Math.max(Math.abs(data[i]),Math.abs(data[i+2]))<=18.00001,'geometry stays in tile')
}
// Adjacent roadless courts share level edges even when their turns differ.
for(const a of [0,1,2,3])for(const b of [0,1,2,3]){
  const left=ground({turn:a,seed:29}),right=ground({turn:b,seed:84})
  for(let z=-17.5;z<=17.5;z+=2.5)
    assert.equal(left.height(18,z),right.height(-18,z),'court seam height')
}
// Estate courts have no shopfront stripe. Their pavers use a shared bond,
// while the lane has a distinctly finer brick bond, without kerbs.
function paverTriangles(world,region){
  let n=0
  for(const {data,index} of world.meshes)for(let k=0;k<index.length;k+=3){
    const a=index[k]*stride,b=index[k+1]*stride,c=index[k+2]*stride
    if(data[a+12]!==FX.paver||data[a+4]<.9)continue
    const x=(data[a]+data[b]+data[c])/3,z=(data[a+2]+data[b+2]+data[c+2])/3
    if(region(x,z))n++
  }
  return n
}
const courtyard=ground({estate:true})
const northDensity=paverTriangles(courtyard,(x,z)=>Math.abs(x)<6&&z>-17&&z<-14)
const centerDensity=paverTriangles(courtyard,(x,z)=>Math.abs(x)<6&&z>-2&&z<1)
assert(Math.abs(northDensity-centerDensity)<40,'no repeated residential frontage stripe')
for(const axis of ['x','z']){
  const lane=ground({estate:true,lane:{axis,center:0,width:4.2}})
  const inLane=paverTriangles(lane,(x,z)=>axis==='z'?Math.abs(x)<1.8&&Math.abs(z)<5:Math.abs(z)<1.8&&Math.abs(x)<5)
  const outLane=paverTriangles(lane,(x,z)=>axis==='z'?x>4&&x<7.6&&Math.abs(z)<5:z>4&&z<7.6&&Math.abs(x)<5)
  assert(inLane>outLane*4,'main lane uses finer brick')
  for(const t of [-16,0,16]){
    assert((axis==='z'?lane.height(0,t):lane.height(t,0))>-.03,'lane stays flush')
    assert((axis==='z'?lane.height(2.11,t):lane.height(t,2.11))>-.03,'no lane curb')
  }
  assert(triangles(lane)<65000,'estate geometry budget')
}
const sliver=ground({estate:true,lane:{axis:'z',center:20,width:4.2}})
assert(paverTriangles(sliver,(x,z)=>x>17.91)>0,'lane can clip to less than 0.3 metres')
const masked=ground({estate:true,lane:{axis:'z',center:0,width:4.2},context:[{type:'bench',x:0,z:0,yaw:0}]})
assert.equal(masked.height(0,0),0,'lane respects furniture footing')
// Both cells derive the same pieces and colours for slabs crossing the seam.
function seam(world,x){
  const values=[]
  for(const {data} of world.meshes)for(let k=0;k<data.length;k+=stride)
    if(data[k+12]===FX.paver&&data[k+4]>.9&&Math.abs(data[k]-x)<1e-5)
      values.push([data[k+2],data[k+1],data[k+8],data[k+9],data[k+10]].map(v=>v.toFixed(5)).join(','))
  return [...new Set(values)].sort()
}
const leftEstate=ground({estate:true,i:0,row:0}),rightEstate=ground({estate:true,i:1,row:0,seed:819})
assert.deepEqual(seam(leftEstate,18),seam(rightEstate,-18),'shared court bond across adjacent cells')

// Existing plans with the old .12 placeholder still produce flush edges;
// furniture remains on its authored footing.
let checked=0
for(const seed of [0,1,3,4])for(let i=-1;i<=0;i++)for(let row=-1;row<=0;row++){
  const {plan,lots:[lot]}=blockPlan(seed,i,row)
  if(plan[0].type!=='townGround')continue
  const {surfaces:[height]}=makeWorld([plan[0]],plan)
  const elev=lot.elev??0
  for(const p of plan.slice(1))if(p.type!=='tree')
    assert(Math.abs(height(p.x,p.z)-(p.y??elev))<.03,p.type+' footing')
  const inRange=(v)=>lot.corners?v>=Math.min(elev,...lot.corners)-.01&&v<=Math.max(elev,...lot.corners)+.01:v===elev
  if(!lot.north)assert(inRange(height(0,-18)),'legacy missing north road')
  if(!lot.west)assert(inRange(height(-18,0)),'legacy missing west road')
  checked++
}
assert(checked>0)
console.log('flush open seams, junction sidewalks, roads and footings passed')
