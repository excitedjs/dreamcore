// Survey and walk the unrotated arterial. The existing window tests cover
// transforms, keyboard travel, negative coordinates and rebasing.
import assert from 'node:assert/strict'
import {blockPlan} from '../src/world/block.js'
import {county,survey,basinSite} from '../src/world/region.js'
import {journeys} from '../src/world/journeys.js'
import {makeWorld} from '../src/world/create-world.js'
import {FX,stride} from '../src/world/geometry.js'
import {Walker} from '../src/simulation/navigation.js'
import {countryRoadZ} from '../src/world/districts/countryside.js'

for(let seed=0;seed<1024;seed++){
  const {stops,next}=journeys(seed)
  assert.equal(stops.length,12,'missing stops '+seed)
  const dest=stops.find(s=>s.code==='next')
  const onward=journeys(seed,dest.a,dest.b)
  assert.deepEqual(onward.home,next)
  assert.deepEqual(onward.prev,county(seed,0,0))
  for(const k of [-1,0]){
    const city=county(seed,k,k),other=county(seed,k+1,k)
    const width=survey(seed,city.i,city.j).north
    for(let i=city.i;i<=other.i;i++)assert.equal(survey(seed,i,city.j).north,width)
    const lake=basinSite(seed,k,k)
    for(let x=0;x<6;x++)for(let z=0;z<5;z++){
      const p=survey(seed,lake.i+x,lake.j+z)
      assert(p.kind==='lake'&&p.lake.id===lake.id&&!p.west&&!p.north)
    }
  }
}

for(const seed of [731,1998]){
  const {home,next}=journeys(seed)
  let last=null
  const types=new Set()
  for(let col=home.i;col<=next.i;col++){
    const {plan,lots:[site]}=blockPlan(seed,col,home.j)
    types.add(site.kind)
    const world=makeWorld(plan),w=new Walker(world)
    const isRural=site.kind==='fields'||site.kind==='village'
    if(site.kind==='river'){
      assert(world.collision.length>10,'Water and bridge barriers missing in full detail')
      assert(plan[0].seed===home.river)
    }
    if(site.kind==='fields'||site.kind==='river'){
      // A context array passed as the proxy flag used to silently remove
      // the farm crops and the railings even in the closest four blocks.
      const field=makeWorld([plan[0]],plan)
      assert(field.meshes.some(({data})=>{
        for(let k=12;k<data.length;k+=stride)if(data[k]===FX.blade)return true
        return false
      }),site.kind+' near detail missing')
    }
    for(let k=0;k<=360;k++){
      const x=k/10-18
      const z=isRural?countryRoadZ(plan[0],x):-18+site.north/2
      if(last===null)last=w.floor(x,z,Infinity)
      const [px,y,pz]=w.resolve(x,z,last)
      assert(Math.hypot(px-x,pz-z)<.0001&&Number.isFinite(y)&&y>=last-.44&&y<=last+.345&&Math.abs(y-last)<=.22,
        'Blocked on the road between cities at '+JSON.stringify([seed,col,x,z,y,last]))
      last=y
    }
  }
  for(const key of ['market','village','fields','river'])assert(types.has(key))
  console.log(home.name+' to '+next.name+', '+(next.i-home.i)*36+' m continuous road passed')
}
