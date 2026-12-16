import assert from 'node:assert/strict'
import {begin,finish,rand,seeded,stride} from '../src/world/geometry.js'
import {house,houseFinish} from '../src/world/districts/houses.js'
import {highStreet,shopLayout} from '../src/world/districts/highstreet.js'

function draw(fn){
  begin()
  seeded(837,fn)
  return finish()
}
const home=family=>draw(()=>house(0,0,0,1,3,5,false,9.4,family))
const shop=options=>draw(()=>highStreet({width:9,levels:3,style:2,...options}))
const signature=world=>world.meshes.map(m=>[...m.data,...m.index])
assert.deepEqual(home(undefined),draw(()=>house(0,0,0,1,3,5,false,9.4)))
assert.deepEqual(shop({}),shop({family:undefined,seed:undefined}))
assert.deepEqual(home({family:0,seed:0}),home({family:0,seed:0}))
assert.deepEqual(shop({family:0,seed:0}),shop({family:0,seed:0}))
assert.notDeepEqual(signature(home({family:7,seed:1})),signature(home({family:7,seed:2})))
assert.notDeepEqual(signature(shop({family:7,seed:1})),signature(shop({family:7,seed:2})))

const finishes=Array.from({length:32},(_,i)=>houseFinish(7,i))
assert.equal(new Set(finishes.map(f=>f[1])).size,1,'Masonry belongs to the neighborhood')
assert(new Set(finishes.map(f=>f[0])).size>4,'Buildings vary within a neighborhood')
assert(new Set(Array.from({length:32},(_,i)=>houseFinish(i,1)[1])).size>1)
const layout=(family,seed)=>seeded(123,()=>shopLayout({width:9,style:2,family,seed}))
assert.deepEqual(layout(7,1),layout(7,1))
assert.equal(new Set(Array.from({length:32},(_,i)=>layout(7,i).mat)).size,1)
assert(new Set(Array.from({length:32},(_,i)=>layout(7,i).wall)).size>4)
assert.equal(seeded(123,()=>{houseFinish(1,2);return rand()}),seeded(123,rand))
for(const world of [home({family:0,seed:0}),shop({family:0,seed:0})]){
  for(const {data,index} of world.meshes){
    assert(data.every(Number.isFinite))
    assert(index.every(i=>i<data.length/stride))
  }
}
console.log('Family finishes and household generation are deterministic and varied')

// Extra draws in a curtain component must not change another component's
// properties or geometry, nor the next household's keys.
const {householdKey,householdProfile,componentKey,property,component}=await import('../src/world/household.js')
const {box}=await import('../src/world/geometry.js')
const unit=householdKey(123,'front',2,3),nextUnit=householdKey(123,'front',2,4)
assert.notEqual(unit,nextUnit)
assert.notEqual(unit,householdKey(123,'back',2,3))
assert.notEqual(unit,householdKey(123,'front',3,3))
function isolated(extra){
  const curtain=componentKey(unit,'curtain'),guard=componentKey(unit,'guard'),ac=componentKey(unit,'ac')
  const fabric=property(curtain,'fabric')
  for(let i=0;i<extra;i++)fabric()
  const style=property(guard,'style')(),color=property(ac,'color')()
  const meshes=draw(()=>{
    component(unit,'curtain geometry',()=>{for(let i=0;i<extra;i++)rand()})
    component(unit,'guard geometry',()=>box(0,1,0,rand(.1,.3),1,.1,0x777777))
    component(nextUnit,'window geometry',()=>box(2,1,0,rand(.5,1),1,.1,0xaaaaaa))
  })
  return {style,color,meshes,other:householdProfile(nextUnit)}
}
assert.deepEqual(isolated(0),isolated(47),'Curtain draws changed guard, AC or another household')
function atRandomSeed(randomSeed,fn){begin();seeded(randomSeed,fn);return finish()}
assert.deepEqual(atRandomSeed(1,()=>house(0,0,0,1,3,5,false,9.4,{family:7,seed:42})),
  atRandomSeed(999,()=>house(0,0,0,1,3,5,false,9.4,{family:7,seed:42})))
assert.deepEqual(atRandomSeed(1,()=>highStreet({width:9,levels:3,style:2,family:7,seed:42})),
  atRandomSeed(999,()=>highStreet({width:9,levels:3,style:2,family:7,seed:42})))
assert.deepEqual(seeded(1,()=>shopLayout({width:9,style:2,family:7,seed:42})),
  seeded(999,()=>shopLayout({width:9,style:2,family:7,seed:42})))
console.log('Building, facade, floor, household, component and property streams are isolated')

// The authored (unseeded) mesh, collision, lights, and downstream RNG remain
// byte-for-byte as they were before estate roof variations were introduced.
const {createHash}=await import('node:crypto')
begin()
let afterLegacy
seeded(837,()=>{house(0,0,0,1,3,5,false,9.4);afterLegacy=rand()})
const legacy=finish(),hash=createHash('sha256')
for(const mesh of legacy.meshes){
  hash.update(Buffer.from(mesh.data.buffer,mesh.data.byteOffset,mesh.data.byteLength))
  hash.update(Buffer.from(mesh.index.buffer,mesh.index.byteOffset,mesh.index.byteLength))
  hash.update(`${mesh.detail};`)
}
hash.update(JSON.stringify([legacy.collision,legacy.lights,legacy.levels,afterLegacy]))
assert.equal(hash.digest('hex'),'973bd7c7f8956683a09eaa3bbbdd3f1123a06fadd490eafb4a8fa9fae939020c')

function roofSignature(world){
  const values=new Set()
  for(const {data:d} of world.meshes)for(let i=0;i<d.length;i+=stride)
    if(d[i+11]===11&&d[i+1]>9.6&&Math.abs(d[i+4])>.2&&Math.abs(d[i+4])<.999)
      values.add([d[i+4],d[i+8],d[i+9],d[i+10]].join(','))
  return [...values].sort().join(';')||'flat parapet'
}
const roofs=new Set()
for(let family=0;family<24;family++){
  const a=home({family,seed:1}),b=home({family,seed:2})
  roofs.add(roofSignature(a))
  assert.equal(roofSignature(a),roofSignature(b),'Estate roof family changed between buildings')
  assert.deepEqual(a.lights,legacy.lights,'Estate details changed passage lighting')
  for(const [x,y,z,w,h,d] of a.collision)
    assert(!(Math.abs(x)<w&&Math.abs(z)<d&&Math.abs(1.5-y)<h),'Through-passage was blocked')
  for(const {data:d} of a.meshes)for(let i=0;i<d.length;i+=stride)if(d[i+1]>9.6){
    assert(Math.abs(d[i])<=9.301,'Roof exceeds the existing width')
    assert(Math.abs(d[i+2])<=5.021,'Roof exceeds the existing depth')
    assert(d[i+1]<=13.221,'Roof exceeds the old aerial height')
  }
}
assert(roofs.has('flat parapet')&&roofs.size>=3,'Missing distinctive flat and pitched roof families')
const buildingRoofs=new Set(Array.from({length:12},(_,seed)=>{
  const w=home({family:4,seed})
  const coordinates=[]
  for(const {data:d} of w.meshes)for(let i=0;i<d.length;i+=stride)
    if(d[i+1]>10.2)coordinates.push(d[i],d[i+1],d[i+2])
  return createHash('sha256').update(new Float32Array(coordinates)).digest('hex')
}))
assert(buildingRoofs.size>4,'Roof details must vary between buildings of the same estate')
console.log('Estate roof, entry, lighting, passage, footprint, and legacy regression passed')
