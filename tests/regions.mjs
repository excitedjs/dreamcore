import assert from 'node:assert/strict'
import {townBlock,blockSize} from '../src/world/town.js'
import {makeWorld} from '../src/world/create-world.js'
import {blockProxy} from '../src/world/block-proxy.js'
import {stride} from '../src/world/geometry.js'

// The opening window is always urban; distant cells can instead contain
// fields or river banks. These surfaces have varying elevations and must not
// be tested as level asphalt or as raised urban courtyard paving.
for(const seed of [0,1,1998,0xffffffff])for(let j=-2;j<2;j++)for(let i=-2;i<2;i++)
  assert.equal(townBlock(seed,i,j).plan[0].type,'townGround')

const samples=new Map()
for(const seed of [0,1,1998,0xffffffff])for(let j=-16;j<=16;j++)for(let i=-16;i<=16;i++){
  const block=townBlock(seed,i,j),type=block.plan[0].type
  if((type==='countryGround'||type==='riverBelt')&&!samples.has(type))samples.set(type,{seed,i,j,block})
}
assert.equal(samples.size,2,'Expected both countryside and river terrain')
for(const [type,{seed,i,j,block}] of samples){
  assert.deepEqual(block,townBlock(seed,i,j),type+' is not deterministic')
  const ground=block.plan[0],world=makeWorld([ground],block.plan)
  assert(world.meshes.length&&world.surfaces.length,type+' is missing terrain')
  const triangles=[]
  for(const {data:d,index} of world.meshes){
    assert.equal(d.length%stride,0);assert.equal(index.length%3,0)
    assert(d.every(Number.isFinite)&&index.every(k=>k<d.length/stride))
    for(let k=0;k<index.length;k+=3){
      const a=index[k]*stride,b=index[k+1]*stride,c=index[k+2]*stride
      const p=[[d[a],d[a+2]],[d[b],d[b+2]],[d[c],d[c+2]]]
      const area=(p[1][1]-p[0][1])*(p[2][0]-p[0][0])-(p[1][0]-p[0][0])*(p[2][1]-p[0][1])
      if(area>1e-8)triangles.push(p)
    }
  }
  for(let z=-16.5;z<18;z+=3)for(let x=-16.5;x<18;x+=3){
    assert(world.surfaces.some(sample=>Number.isFinite(sample(x,z))),type+' has missing height coverage')
    assert(triangles.some(p=>p.every(([a,b],k)=>{
      const [c,d]=p[(k+1)%3]
      return (d-b)*(x-a)-(c-a)*(z-b)>=-1e-6
    })),type+' has missing ground geometry near '+x+','+z)
  }
  const proxy=blockProxy(block.plan)
  assert(proxy.meshes.length,type+' has no proxy geometry')
  for(const {data,index} of proxy.meshes){
    assert(data.every(Number.isFinite)&&index.every(k=>k<data.length/stride),type+' invalid proxy')
    for(let k=0;k<data.length;k+=stride)
      assert(Math.max(Math.abs(data[k]),Math.abs(data[k+2]))<=blockSize/2+.001,type+' proxy escapes tile')
  }
}
console.log('Urban opening window and countryside and river coverage passed')
