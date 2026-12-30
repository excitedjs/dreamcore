// Street-level infill dressing is a near detail; structural mass, entrances
// and collision remain in the base geometry across seeds and orientations.
import assert from 'node:assert/strict'
import {begin,finish,FX} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {emitInfill} from '../../src/world/v3/programs/infill.js'
import {openBlockLayouts,emitOpenBlockUpper} from '../../src/world/v3/programs/open-block.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts} from '../../src/world/v3/programs/commerce.js'

function render(use,seed,yaw,proxy=false){
  const node=child(world(seed),'compound',use,0)
  begin({diagnostics:false})
  emitInfill(7,-12,{kind:'infill',use,w:8.2,d:6.1,floors:2,node,padY:4.7},{},yaw,proxy)
  return finish()
}
for(const use of ['shop','home','shed'])for(const seed of [0,42,731,1998])for(const yaw of [0,.71]){
  const a=render(use,seed,yaw),b=render(use,seed,yaw),far=render(use,seed,yaw,true)
  assert.deepEqual(a,b,`${use}/${seed} is not deterministic`)
  assert.equal(a.collision.length,1)
  assert.equal(a.levels.length,2)
  assert.equal(far.collision.length,0)
  assert.ok(a.meshes.some(m=>m.detail===0),'missing base shell')
  const near=a.meshes.filter(m=>m.detail===1)
  assert.ok(near.length>0,'missing near dressing')
  assert.ok(!far.meshes.some(m=>m.detail===1),'proxy includes near dressing')
  let papers=0
  for(const m of near)for(let i=12;i<m.data.length;i+=16)if(m.data[i]===FX.paper)papers++
  assert.ok(papers>0,'near dressing lacks paper notices')
}
// Shared block character selects a consistent construction family without
// changing section position, height, or its proxy/full layout contract.
const layouts=[{sx:0,sz:0,syaw:0,w:8,sh:{width:8,seed:42}}]
for(const character of ['workUnit','riverside','oldStreet','civic','residential']){
  const comp={openBlock:{id:'test',seed:731,floors:5},composition:{character}}
  const a=openBlockLayouts(comp,{kind:'shops'},layouts)
  const fallback=openBlockLayouts({...comp,composition:undefined},{kind:'shops'},layouts)
  assert.deepEqual(a,openBlockLayouts(comp,{kind:'shops'},layouts))
  for(const key of ['sx','sz','syaw','w','d','roofY','front','back','floors'])
    assert.equal(a[0][key],fallback[0][key],`${character} changed ${key}`)
}
// Every balcony slab belongs to the bottom of its household floor, and the
// exact same cantilever is represented in both near and proxy geometry.
let balconies=0
for(let seed=0;seed<30;seed++){
  const comp={openBlock:{id:'test',seed,floors:5}}
  const [section]=openBlockLayouts(comp,{kind:'shops'},layouts)
  for(const proxy of [false,true]){
    begin({diagnostics:false})
    emitOpenBlockUpper(section,proxy)
    const result=finish()
    for(const balcony of section.balconies){
      const y=section.baseY+(balcony.floor-1)*section.pitch+.10
      assert.ok(balcony.depth>=.62&&balcony.depth<=.78)
      // Full slabs are boxes centered at y; proxy slabs are flat at y.
      const target=proxy?y:y+.065
      let found=false
      for(const mesh of result.meshes)for(let i=0;i<mesh.data.length;i+=16){
        const x=mesh.data[i],vy=mesh.data[i+1],z=mesh.data[i+2]
        if(Math.abs(vy-target)<1e-4&&Math.abs(z-(section.front+balcony.depth))<1e-4&&
          Math.abs(Math.abs(x-balcony.x)-balcony.w*.5)<1e-4)found=true
      }
      assert.ok(found,`missing ${proxy?'proxy':'full'} balcony at floor ${balcony.floor}`)
      balconies++
    }
  }
}
assert.ok(balconies>20)
let corners=0
for(const seed of [0,42,731,1998]){
  const root=world(seed),county=countyPlan(root,0,0)
  const parcels=compoundsInBounds(root,county.seatU-400,county.seatU+400,county.seatV-400,county.seatV+400)
  for(const parcel of parcels.filter(p=>p.openBlock)){
    const spec=buildCompoundSpec(parcel)
    for(const sec of openBlockLayouts(parcel,spec,commerceShopLayouts(parcel,spec).layouts))
      for(const bal of sec.balconies)for(const x of [bal.x-bal.w/2,bal.x+bal.w/2]){
        const z=sec.front+bal.depth,c=Math.cos(sec.syaw),s=Math.sin(sec.syaw)
        const X=sec.sx+c*x+s*z,Z=sec.sz-s*x+c*z
        assert.ok(Math.abs(X)<=parcel.w/2+1e-3&&Math.abs(Z)<=parcel.d/2+1e-3,
          `balcony crosses parcel ${parcel.id}`)
        corners++
      }
  }
}
assert.ok(corners>100)
console.log('facade-lod passed')
