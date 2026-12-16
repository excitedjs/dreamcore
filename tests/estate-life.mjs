import {estateIdentity} from '../src/world/architecture.js'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import atlas from '../assets/atlas.json' with {type:'json'}
import {estateGate,yardScene} from '../src/world/districts/estate-life.js'
import {begin,finish,seeded,stride,M,FX} from '../src/world/geometry.js'

function build(fn,item,outer=1){
  begin();seeded(outer,()=>fn(item));return finish()
}
function digest(world){
  const hash=createHash('sha256')
  for(const {data,index} of world.meshes){
    hash.update(new Uint8Array(data.buffer,data.byteOffset,data.byteLength))
    hash.update(new Uint8Array(index.buffer,index.byteOffset,index.byteLength))
  }
  return hash.digest('hex')
}
function bounds(world,xmax,zmax){
  for(const {data} of world.meshes)for(let i=0;i<data.length;i+=stride){
    const x=data[i],y=data[i+1],z=data[i+2]
    assert([x,y,z].every(Number.isFinite))
    assert(Math.abs(x)<=xmax+1e-5&&Math.abs(z)<=zmax+1e-5,`outside footprint: ${x}, ${z}`)
    assert(y>=-1e-5,'geometry below ground')
  }
  for(const [x,y,z,hx,hy,hz] of world.collision){
    assert(Math.abs(x)+hx<=xmax+1e-5&&Math.abs(z)+hz<=zmax+1e-5,'collision outside footprint')
    assert(y-hy>=-1e-5,'collision below ground')
  }
}
const count=world=>world.meshes.reduce((n,m)=>n+m.index.length/3,0)
let maxYard=0,maxGate=0
const families=new Map()
for(let i=0;i<64;i++)families.set(estateIdentity(i).type,i)
assert.equal(families.size,6)
const entries=[...[0,1,2].map(variant=>({variant})),
  ...Array.from(families.values(),family=>({variant:estateIdentity(family).gate,family}))]
for(const entry of entries)for(const seed of [0,1,17,731,0xffffffff]){
  const item={...entry,seed},world=build(estateGate,item)
  bounds(world,7.4,1.65)
  maxGate=Math.max(maxGate,count(world))
  assert(count(world)<3700,'gate exceeds triangle budget')
  assert(world.meshes.some(({data})=>Array.from({length:data.length/stride},(_,i)=>data[i*stride+12]).includes(FX.foliage)),'gate has modeled vine leaves')
  assert.equal(world.lights.length,2)
  assert.equal(digest(world),digest(build(estateGate,item,999)))
  for(const [x,,z,hx,,hz] of world.collision){
    assert(Math.abs(x)-hx>=1.85-1e-6,'collision blocks gate opening')
    assert(Math.abs(z)+hz<=1.65+1e-6)
  }
  for(const {data,index} of world.meshes)for(let k=0;k<index.length;k+=3){
    const vertices=[0,1,2].map(n=>index[k+n]*stride)
    const minX=Math.min(...vertices.map(a=>data[a])),maxX=Math.max(...vertices.map(a=>data[a]))
    const minY=Math.min(...vertices.map(a=>data[a+1]))
    assert(!(minX<1.85&&maxX> -1.85&&minY<2.5),'geometry blocks the walkable opening')
  }
}
// Simulate a dynamic atlas entry in memory; never modify an asset on disk.
const previous=atlas.estate0
try{
  atlas.estate0=[.1,.2,.3,.4]
  for(const entry of entries){
    const {meshes}=build(estateGate,{seed:31,...entry,plate:'estate0'})
    const pts=[]
    for(const {data} of meshes)for(let k=0;k<data.length;k+=stride)if(data[k+11]===M.print)pts.push([data[k],data[k+1],data[k+2]])
    assert.equal(pts.length,4,'one name plate on the front')
    const dx=Math.max(...pts.map(p=>p[0]))-Math.min(...pts.map(p=>p[0]))
    const dy=Math.max(...pts.map(p=>p[1]))-Math.min(...pts.map(p=>p[1]))
    assert(Math.abs(dx/dy-4)<1e-5,'plate uses 4:1 aspect ratio')
    assert(pts.every(p=>p[2]>0),'name plate faces local +Z')
    assert(Math.min(...pts.map(p=>p[1]))>2.68,'name plate must remain above the booth roof')
    for(const {data} of meshes)for(let k=0;k<data.length;k+=stride)if(data[k+11]===M.print)
      assert.deepEqual(Array.from(data.slice(k+8,k+11)),[1,1,1],'name texture is untinted')
  }
}finally{if(previous===undefined)delete atlas.estate0;else atlas.estate0=previous}
for(let v=0;v<4;v++){
  const hashes=new Set()
  for(let seed=0;seed<20;seed++){
    const item={variant:v,seed},world=build(yardScene,item)
    bounds(world,2.25,1.12)
    maxYard=Math.max(maxYard,count(world))
    assert(count(world)<2500,`yard variant ${v} is over budget: ${count(world)}`)
    assert(world.collision.length>0)
    assert.equal(digest(world),digest(build(yardScene,item,999)))
    hashes.add(digest(world))
  }
  assert(hashes.size>1,`yard variant ${v} should vary by seed`)
}
console.log(`estate gate and yard: all variants, clear gap, 4:1 plates, seeded geometry; max gate ${maxGate}, yard ${maxYard} triangles`)
