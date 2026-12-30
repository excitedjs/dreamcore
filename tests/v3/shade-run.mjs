// Shared shelters follow real surveyed frontages without changing physics,
// shop stock or the ordinary fallback when a pair is unsuitable.
import assert from 'node:assert/strict'
import {begin,finish,lod} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts,emitCommerceCompound,emitStoreLifeDetails} from '../../src/world/v3/programs/commerce.js'
import {shadeRun,emitShadeRun} from '../../src/world/v3/programs/shade-run.js'

function detail(comp,spec){begin({diagnostics:false});lod(1,()=>emitStoreLifeDetails(comp,spec));return finish()}
function model(comp,spec,proxy){begin({diagnostics:false});emitCommerceCompound(0,0,comp,spec,0,proxy);return finish()}
const tris=out=>out.meshes.reduce((n,m)=>n+m.index.length/3,0)
let selected=0,screened=0,maxFullDelta=-Infinity,maxProxyDelta=-Infinity
for(const seed of [0,42,731,1998,5435,0xffffffff]){
  const root=world(seed),county=countyPlan(root,0,0)
  const parcels=compoundsInBounds(root,county.seatU-180,county.seatU+180,county.seatV-180,county.seatV+180)
  for(const comp of parcels){
    if(comp.kind!=='commerce')continue
    const spec=buildCompoundSpec(comp),layouts=commerceShopLayouts(comp,spec).layouts
    const run=shadeRun(comp,layouts,spec.shadeRun),base={...spec,shadeRun:undefined}
    screened++
    if(!run)continue
    assert.deepEqual(detail(comp,spec),detail(comp,base),`${comp.id} shop details changed`)
    for(const proxy of [false,true]){
      begin({diagnostics:false});emitShadeRun(run,proxy);const geometry=finish()
      assert.equal(geometry.collision.length,0);assert.equal(geometry.levels.length,0);assert.equal(geometry.lights.length,0)
      for(const {data} of geometry.meshes)for(let i=0;i<data.length;i+=16){
        assert.ok(Math.abs(data[i])<=comp.w/2+1e-4&&Math.abs(data[i+2])<=comp.d/2+1e-4,`${comp.id} shelter out of pad`)
        assert.ok(data[i+1]>=2.2-1e-4,`${comp.id} shelter below headroom`)
      }
      const original=model(comp,base,proxy),shared=model(comp,spec,proxy)
      for(const key of ['collision','levels','lights','clocks','contacts'])assert.deepEqual(shared[key],original[key],`${comp.id} ${key} changed`)
      const delta=tris(shared)-tris(original)
      if(proxy){maxProxyDelta=Math.max(maxProxyDelta,delta);assert.ok(delta<=6,`${comp.id} proxy delta ${delta}`)}
      else{maxFullDelta=Math.max(maxFullDelta,delta);assert.ok(delta<=512,`${comp.id} full delta ${delta}`)}
    }
    selected++
  }
}
assert.ok(screened>20&&selected>=10,`insufficient real frontage coverage ${screened}/${selected}`)
assert.equal(shadeRun({kind:'commerce',frontage:120,w:20,d:16},[],{start:0,count:2,style:'canvas',seed:1}),null)
console.log(`shade-run passed ${selected}/${screened} parcels; max full/proxy delta ${maxFullDelta}/${maxProxyDelta} triangles`)
