import assert from 'node:assert/strict'
import * as T from 'three'
import {Walker} from '../src/simulation/navigation.js'
import {
  Hold,sameLanding,sweptWalker,makeV3DryDisk,authoredWater,
  makeAuthoredDryDisk,aimGround,bothEyesCanSee
} from '../src/app/xr-teleport-safety.js'

const b=[1,0,0],ok={visible:true,tracked:true}
assert(sameLanding({x:0,y:0,z:0},{x:.1,y:.05,z:0}))
assert(!sameLanding({x:0,y:0,z:0},{x:.13,y:0,z:0}),'controller flick rejects changed target')
assert(!sameLanding({x:0,y:0,z:0},{x:0,y:.07,z:0}),'vertical target change is rejected')
const hold=new Hold()
const source={targetRayMode:'tracked-pointer',targetRaySpace:{}}
const other={targetRayMode:'tracked-pointer',targetRaySpace:{}}
hold.start(source,0,true)
hold.update(source,b,200,1,ok)
hold.end(source)
assert.equal(hold.select(source,210,1,()=>b,ok),null,'selectend cancellation cannot move')
hold.start(source,0,true)
hold.update(source,b,200,1,ok)
assert.equal(hold.select(other,210,1,()=>b,ok),null)
assert.equal(hold.select(source,210,2,()=>b,ok),null,'rebase invalidates preview')
hold.update(source,b,200,1,ok)
assert.equal(hold.select(source,301,1,()=>b,ok),null,'stale pose rejected')
hold.update(source,b,200,1,ok)
assert.deepEqual(hold.select(source,210,1,()=>b,ok),b,'successful select commits')
hold.start({targetRayMode:'gaze'},0,true)
assert.equal(hold.source,null)
hold.start(source,0,true)
hold.update(source,b,200,1,{visible:false,tracked:true})
assert.equal(hold.source,null,'blur cancels active aim')
hold.start(source,0,true)
hold.update(source,b,200,1,ok)
assert.equal(hold.select(source,210,1,()=>b,{visible:true,tracked:false}),null,'pose loss cancels without moving')

const flatWorld={collision:[],levels:[],travelLimit:20,landmarks:[]}
const walker=new Walker(flatWorld)
const walkArgs={walker,a:[0,0,0],b:[1,0,0],dryDisk:()=>true}
assert.deepEqual(sweptWalker(walkArgs),{x:1,y:0,z:0})
assert.deepEqual(sweptWalker({...walkArgs,b:[2,0,0]}),{x:2,y:0,z:0},'2 m authored y=0 walk')
assert.deepEqual(sweptWalker({...walkArgs,b:[4,0,0]}),{x:4,y:0,z:0},'4 m authored y=0 walk')
assert.equal(sweptWalker({...walkArgs,dryDisk:()=>false}),null,'unknown/water/loading support rejected')
assert.equal(sweptWalker({...walkArgs,dryDisk:x=>!(x>.4&&x<.6)}),null,'water gap rejected')
const blocked=new Walker({...flatWorld,collision:[[.5,1,0,.001,1,.4,1,0]]})
assert.equal(sweptWalker({...walkArgs,walker:blocked}),null,'same Walker collider catches thin wall')
const ceiling=new Walker({...flatWorld,collision:[[.5,2.3,0,.1,.15,.4,1,0]]})
assert.equal(sweptWalker({...walkArgs,walker:ceiling,headHeight:2.2}),null,'tracked head clearance')

// Adjacent triangles share a diagonal; a flat road remains usable across it.
const t1=[[-10,0,-10],[10,0,-10],[-10,0,10]]
const t2=[[10,0,-10],[10,0,10],[-10,0,10]]
const packet=triangles=>({
  xyzQ:new Float32Array(triangles.flatMap(p=>p.map(v=>v*1024))),
  kind:new Uint8Array([1,1]),
  binStart:Uint32Array.from({length:1297},(_,i)=>i*2),
  binTri:Uint32Array.from({length:2592},(_,i)=>i%2)
})
const packed=packet([...t1,...t2])
const dry=makeV3DryDisk([{support:packed,ox:0,oz:0}])
assert.equal(dry(0,0,.28,0),true,'disk across triangle seam stays walkable')
assert.equal(dry(17,0,.28,0),false,'unknown support rejected')
assert.equal(makeV3DryDisk([])(0,0,.28,0),false,'unloaded tile rejected')
packed.kind.fill(3)
assert.equal(dry(0,0,.28,0),false,'nonwalkable/water rejected')

const waterData=new Float32Array(3*16)
for(const [i,p] of [[0,[2,-.8,-.2]],[1,[3,-.8,-.2]],[2,[2,-.8,.2]]]){
  waterData.set(p,i*16)
  waterData[i*16+12]=7
}
const water=authoredWater([{data:waterData,index:new Uint16Array([0,1,2])}])
const authoredDry=makeAuthoredDryDisk(walker,water)
assert.equal(authoredDry(0,0,.28,0),true,'authored y=0 remains supported')
assert.equal(authoredDry(2.1,0,.28,0),false,'visible authored water excluded')
assert.equal(authoredDry(20,0,.28,0),false,'travel limit excluded')
assert.deepEqual(sweptWalker({...walkArgs,b:[1.5,0,0],dryDisk:authoredDry}),{x:1.5,y:0,z:0})
assert.equal(sweptWalker({...walkArgs,b:[3,0,0],dryDisk:authoredDry}),null,'water crossing denied')

const aim=aimGround({origin:[0,1.5,0],direction:[1,-.5,0],walker})
assert.ok(aim&&Math.abs(aim[0]-3)<.002&&aim[1]===0,'pointed ray finds authored y=0 ground')
assert.equal(aimGround({origin:[0,1.5,0],direction:[1,0,0],walker}),null,'horizontal ray cannot place target')
assert.equal(aimGround({origin:[0,1.5,0],direction:[1,1,0],walker}),null,'upward ray cannot place target')
assert.equal(aimGround({origin:[NaN,1,0],direction:[1,-1,0],walker}),null,'lost pose rejected')
const left=new T.PerspectiveCamera(60,1,.1,100),right=new T.PerspectiveCamera(60,1,.1,100)
for(const camera of [left,right])camera.updateMatrixWorld()
assert.equal(bothEyesCanSee([0,0,-4],[left,right]),true,'central ring inside both eyes')
assert.equal(bothEyesCanSee([20,0,-4],[left,right]),false,'offscreen ring rejected')
right.projectionMatrix.elements[8]=-.7
assert.equal(bothEyesCanSee([1.8,0,-4],[left,right]),false,'asymmetric eye rejects ring outside its frustum')
assert.equal(bothEyesCanSee([0,0,-4],[left]),false,'missing eye rejected')

const square=[[-18,0,-18],[18,0,-18],[-18,0,18],[18,0,-18],[18,0,18],[-18,0,18]]
const seamPacket=packet(square)
const dryAcrossTiles=makeV3DryDisk([
  {support:seamPacket,ox:0,oz:0},
  {support:seamPacket,ox:36,oz:0}
])
assert.equal(dryAcrossTiles(18,0,.28,0),true,'supported disk across loaded tile seam remains valid')
assert.equal(makeV3DryDisk([{support:seamPacket,ox:0,oz:0}])(18,0,.28,0),false,'unloaded side rejected')
console.log('XR teleport input, swept paths, support, targeting and stereo checks passed')
