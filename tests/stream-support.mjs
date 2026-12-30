import assert from 'node:assert/strict'
import {packSupport,transferListOf,createSupportSampler} from '../src/world/v3/support.js'
import {installLazySupport} from '../src/world/v3/support-lazy.js'
import {makeV3DryDisk} from '../src/app/xr-teleport-safety.js'

const Q=1024,triangles=[
  {tri:[[-18*Q,0,-18*Q],[18*Q,0,-18*Q],[-18*Q,0,18*Q]]},
  {tri:[[18*Q,0,-18*Q],[18*Q,0,18*Q],[-18*Q,0,18*Q]]},
]
const eager=packSupport(triangles),packed=packSupport(triangles,{raster:false})
for(const field of ['xyzQ','tri','kind','binStart','binTri'])assert.deepEqual(packed[field],eager[field])
assert.equal(transferListOf(eager).reduce((n,b)=>n+b.byteLength,0)-
  transferListOf(packed).reduce((n,b)=>n+b.byteLength,0),288*288*4)
const transferred=structuredClone(packed,{transfer:transferListOf(packed)})
const tile={support:transferred,heights:null}
installLazySupport(tile)
assert.equal(typeof Object.getOwnPropertyDescriptor(tile,'heights').get,'function')
assert.equal(createSupportSampler(tile.support)(0,0),0)
assert(makeV3DryDisk([{support:tile.support,ox:0,oz:0}])(0,0,.28,0))
assert.equal(typeof Object.getOwnPropertyDescriptor(tile,'heights').get,'function','Navigation or XR read the raster')
const raster=tile.support.heights
assert.deepEqual(raster,eager.heights)
assert.strictEqual(tile.heights,raster)
assert.strictEqual(tile.support.heights,raster)
assert.equal(Object.getOwnPropertyDescriptor(tile,'heights').get,undefined,'Raster must be memoized')
const proxy={meshes:[]};installLazySupport(proxy);assert.equal(Object.hasOwn(proxy,'heights'),false)

// The worker protocol defaults to its historical full packet; only the app's
// explicit opt-in omits the compatibility raster from its transfer.
let received
globalThis.self={postMessage:(message,transfers)=>{received=structuredClone(message,{transfer:transfers})}}
await import('../src/world/town-worker.js')
for(const [requestId,exactSupportOnly] of [[1,true],[2,false]]){
  self.onmessage({data:{kind:'build',requestId,seed:731,gen:'v3',a:0,b:0,resident:[],needRays:false,exactSupportOnly}})
  assert(!received.error,received.error)
  assert.equal(received.requestId,requestId)
  const full=received.blocks.find(block=>block.tile?.support).tile
  if(exactSupportOnly){
    assert.equal(full.heights,null)
    assert(!Object.hasOwn(full.support,'heights'))
    installLazySupport(full)
    assert.strictEqual(full.support.heights,full.heights)
  }else{
    assert(full.heights instanceof Int32Array)
    assert.strictEqual(full.support.heights,full.heights)
  }
}
console.log('Exact support, lazy compatibility raster and worker defaults passed')
