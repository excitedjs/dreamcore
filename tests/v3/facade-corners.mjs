import assert from 'node:assert/strict'
import atlas from '../../assets/atlas.json' with {type:'json'}
import {begin,finish,M} from '../../src/world/geometry.js'
import {plateUV} from '../../src/world/plates.js'
import {world} from '../../src/world/v3/seed.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts,emitCornerShopWrap} from '../../src/world/v3/programs/commerce.js'

let checked=0
for(const seed of [0,42,731,1998,5435,0xffffffff]){
  const root=world(seed),county=countyPlan(root,0,0)
  const parcels=compoundsInBounds(root,county.seatU-400,county.seatU+400,county.seatV-400,county.seatV+400)
  for(const comp of parcels.filter(c=>c.corner&&c.kind==='commerce')){
    const spec=buildCompoundSpec(comp),{layouts}=commerceShopLayouts(comp,spec)
    const main=layouts.filter(l=>!l.cornerWing),wing=layouts.find(l=>l.cornerWing)
    assert.ok(wing&&spec.cornerShop)
    assert.equal(wing.sh.sign,spec.cornerShop.sign)
    assert.equal(wing.sh.variant,spec.cornerShop.variant)
    assert.equal(wing.sh.levels,1,'open-block ground storey changed')
    assert.ok(main.every(l=>l.sh.sign!==wing.sh.sign&&l.sh.variant!==wing.sh.variant),
      `${comp.id} repeats a primary tenant at the return`)
    assert.deepEqual(commerceShopLayouts(comp,spec).layouts,layouts)
    const legacy=commerceShopLayouts(comp,{...spec,cornerShop:undefined}).layouts.find(l=>l.cornerWing)
    const edge=comp.corner.side>0?main.at(-1):main[0]
    assert.equal(legacy.sh.sign,edge.sh.sign,'legacy fallback changed')

    // Original sign remains as a modest direction plaque, independently of
    // the tenant; the larger adjacent panel is a notice or advertisement.
    begin({diagnostics:false});emitCornerShopWrap(comp,layouts)
    const result=finish(),uv=atlas[edge.sh.sign]??plateUV[edge.sh.sign],zs=[]
    for(const {data} of result.meshes)for(let i=0;i<data.length;i+=16){
      if(data[i+11]!==M.print)continue
      if(Math.min(Math.abs(data[i+6]-uv[0]),Math.abs(data[i+6]-uv[2]))<1e-5&&
        Math.min(Math.abs(data[i+7]-uv[1]),Math.abs(data[i+7]-uv[3]))<1e-5)zs.push(data[i+2])
    }
    assert.ok(zs.length>=4,'missing side direction plaque')
    assert.ok(Math.max(...zs)-Math.min(...zs)<.9,'oversized duplicate corner sign')
    assert.equal(result.collision.length,0)
    checked++
  }
}
assert.ok(checked>=12,`only ${checked} corners`)
console.log(`facade-corners passed ${checked} corners`)
