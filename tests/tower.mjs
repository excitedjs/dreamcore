import assert from 'node:assert/strict'
import {begin,finish,local,seeded,stride} from '../src/world/geometry.js'
import {waterTower} from '../src/world/districts/water-tower.js'

function draw(seed,proxy=false,yaw=0){
  begin()
  seeded(seed,()=>local(0,0,0,yaw,()=>waterTower({seed},proxy)))
  return finish()
}
for(const seed of [0,1,42,0xffffffff])for(const proxy of [false,true]){
  const result=draw(seed,proxy)
  assert.deepEqual(result,draw(seed,proxy),'Tower must be repeatable')
  assert.equal(result.collision.length,proxy?0:4)
  let high=-Infinity,low=Infinity,triangles=0
  for(const {data,index} of result.meshes){
    triangles+=index.length/3
    assert(data.every(Number.isFinite))
    assert(index.every(i=>i<data.length/stride))
    for(let i=0;i<data.length;i+=stride){
      assert(Math.hypot(data[i],data[i+2])<=4.001,'Tower exceeds its footprint')
      low=Math.min(low,data[i+1]);high=Math.max(high,data[i+1])
    }
  }
  assert(low>=-.001&&low<=.001)
  assert(high>=20&&high<=25)
  if(proxy)assert(triangles<450,`Proxy has ${triangles} triangles`)
}
const rotated=draw(4,false,Math.PI/4)
for(const {data} of rotated.meshes)for(let i=0;i<data.length;i+=stride)
  assert(Math.hypot(data[i],data[i+2])<=4.001,'Rotated footprint exceeds radius')
console.log('Water tower footprint, height, collision, determinism, and proxy budget passed')
