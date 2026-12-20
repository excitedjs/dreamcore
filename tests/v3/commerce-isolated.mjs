// Check commerce geometry and deterministic shop layouts independently of zoning.
import assert from 'node:assert/strict'
import {begin,finish} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts,emitCommerceCompound} from '../../src/world/v3/programs/commerce.js'

let maxFull=0,maxProxy=0
for(const kind of ['commerce','market'])for(const w of [19.8,22,24.4,27])for(let seed=0;seed<12;seed++){
  const node=child(world(seed),'compound',kind,0)
  const comp={node,id:node.id,kind,cohort:seed%6,countyName:'东风',w,d:16.4,padY:0}
  const spec=buildCompoundSpec(comp)
  assert.deepEqual(spec,buildCompoundSpec(comp))
  assert.equal(spec.shops.length,w>=22?3:2)
  assert.equal(new Set(spec.shops.map(s=>s.sign)).size,spec.shops.length)
  const {totalW,layouts}=commerceShopLayouts(comp,spec)
  assert.ok(totalW<=w-.8)
  for(const sh of layouts)assert.ok(sh.w>=5)
  for(const proxy of [false,true]){
    begin({diagnostics:false})
    emitCommerceCompound(0,0,comp,spec,0,proxy)
    const mesh=finish()
    const triangles=mesh.meshes.reduce((n,m)=>n+m.index.length/3,0)
    if(proxy){maxProxy=Math.max(maxProxy,triangles);assert.equal(mesh.collision.length,0)}
    else {maxFull=Math.max(maxFull,triangles);assert.ok(mesh.collision.length>0)}
  }
}
assert.ok(maxFull*4<250000,`four full compounds: ${maxFull*4} triangles`)
assert.ok(maxProxy*4<3500,`four proxy compounds: ${maxProxy*4} triangles`)
console.log(`isolated commerce/market passed; max per compound full=${maxFull}, proxy=${maxProxy} triangles`)
