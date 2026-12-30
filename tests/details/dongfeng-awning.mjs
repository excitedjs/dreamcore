import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {begin,finish,seeded} from '../../src/world/geometry.js'
import {highStreet} from '../../src/world/districts/highstreet.js'

const emit=options=>{begin();seeded(7217,()=>highStreet(options));return finish()}
const digest=w=>{
  const h=createHash('sha256')
  for(const m of w.meshes){
    h.update(Buffer.from(m.data.buffer,m.data.byteOffset,m.data.byteLength))
    h.update(Buffer.from(m.index.buffer,m.index.byteOffset,m.index.byteLength))
    h.update(String(m.detail))
  }
  h.update(JSON.stringify([w.collision,w.levels,w.lights,w.clocks]))
  return h.digest('hex')
}
const fixtures=[
  [{width:8,levels:1,style:1,sign:'street1',variant:'food',family:2,seed:731,lightingSeed:731},'db4760f9c01f3ec3d9eba035a18765b9c5d1a4be086207540e6462d7a86605af'],
  [{width:8,levels:1,style:1,seed:99,variant:'food'},'64d61df6bb781b0efc12ff9d0d50a363e9e1e78f94a2899cc1a96e00d4330b01'],
  [{width:8,levels:1,style:1,family:2,variant:'repair'},'bf097c525c409ef9cc1557e03d72e2b12617a0ae61da749e3e1bf6ca8ff32a5b'],
]
for(const [options,expected] of fixtures)assert.equal(digest(emit(options)),expected,'default output changed')
for(const [options,expected] of fixtures.slice(1))assert.equal(digest(emit({...options,omitAwning:true})),expected,'legacy or unseeded output changed')

// Outside the original shade volume, every emitted triangle must be identical.
function outside(world){
  const result=[]
  for(const m of world.meshes)for(let t=0;t<m.index.length;t+=3){
    const verts=Array.from({length:3},(_,k)=>Array.from(m.data.subarray(m.index[t+k]*16,m.index[t+k]*16+16)))
    if(verts.every(v=>v[1]>1.50&&v[1]<3.15&&v[2]>3.40&&v[2]<5.40))continue
    result.push(JSON.stringify(verts))
  }
  return result.sort()
}
for(const variant of ['food','repair','shutter','produce'])for(const seed of [3,731,1955]){
  const opts={width:8,levels:1,style:1,sign:'street1',variant,family:2,seed,lightingSeed:seed}
  const base=emit(opts),without=emit({...opts,omitAwning:true})
  for(const key of ['collision','levels','lights','clocks'])assert.deepEqual(without[key],base[key],key)
  assert.deepEqual(outside(without),outside(base),`${variant}/${seed} non-awning geometry changed`)
  assert.ok(without.meshes.reduce((n,m)=>n+m.index.length,0)<base.meshes.reduce((n,m)=>n+m.index.length,0))
}
console.log('awning opt-in preserves default/legacy bytes, non-awning geometry and metadata')
