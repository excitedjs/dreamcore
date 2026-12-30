import assert from 'node:assert/strict'
import {makeDongfengDetails} from '../../src/world/details/dongfeng-models.js'
import {makeWorld} from '../../src/world/create-world.js'

const details=makeDongfengDetails(), again=makeDongfengDetails()
assert.ok(details.length>0 && details.length<=5)
assert.deepEqual(details,again,'detail geometry must be deterministic')
let triangles=0
for(const mesh of details){
  assert.equal(mesh.detail,1)
  assert.equal(mesh.data.length%16,0)
  assert.equal(mesh.index.length%3,0)
  triangles+=mesh.index.length/3
  for(const index of mesh.index)assert.ok(index<mesh.data.length/16)
  for(let i=0;i<mesh.data.length;i+=16){
    const [x,y,z]=mesh.data.subarray(i,i+3)
    assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
    const shelter=(Math.abs(x+20.64)<1.6 && Math.abs(z-9.3)<4)||(Math.abs(x-20.86)<1.6 && Math.abs(z+1.54)<4)
    const cart=Math.abs(x-3.24)<.8 && Math.abs(z-21.75)<.85
    const bike=Math.abs(x-2.01)<.8 && Math.abs(z-16.521)<1
    assert.ok(shelter || cart || bike,'details stay within their existing footprints')
    assert.ok(shelter ? y>1.5 && y<2.6 : y>.3 && y<1.2,'details stay off the walking surface')
  }
}
assert.ok(triangles<=1500,'bounded detail budget')
// A separate generation must not perturb the authored generator's result.
const original=makeWorld(), extra=makeDongfengDetails(), after=makeWorld()
assert.deepEqual(after.meshes,original.meshes)
assert.deepEqual(after.collision,original.collision)
assert.ok(extra.length)
console.log(`Dongfeng details: ${details.length} batches, ${triangles} triangles; authored meshes and collisions unchanged`)
