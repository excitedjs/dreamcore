import assert from 'node:assert/strict'
import {county,survey} from '../src/world/region.js'
import {blockPlan} from '../src/world/block.js'
import {key} from '../src/world/world-seed.js'
import {Atmosphere} from '../src/simulation/atmosphere.js'

const markets=new Set(),courts=new Set(),towers=new Set(),gateVariants=new Set()
let cities=0,withoutGate=0
const missingGates=[]
for(const seed of [0,731,1998,4294967295,...Array.from({length:128},(_,i)=>i*30000001)]){
  for(const [x,z] of [[0,0],[-4,17],[927,-143]]){
    const c=county(seed,x,z),market=survey(seed,c.market,c.j)
    const court=survey(seed,c.estateI,c.estateJ),village=survey(seed,c.tower,c.j)
    assert.equal(market.kind,'market')
    assert.equal(court.kind,'flats')
    assert.equal(court.family,market.family)
    assert.equal(court.family,key(court.districtSeed,'estate'))
    assert.equal(village.kind,'village')
    assert(village.tower)
    cities++
    const central=blockPlan(seed,c.estateI,c.estateJ).lots[0]
    const parts=[]
    for(let j=court.top;j<court.bottom;j++)for(let i=court.left;i<court.right;i++){
      const block=blockPlan(seed,i,j),lot=block.lots[0]
      if(lot.parcel===central.parcel&&lot.estate)parts.push({i,j,block,lot})
    }
    const gates=parts.flatMap(({i,j,block})=>block.plan.filter(p=>p.type==='estateGate').map(p=>({i,j,p})))
    if(!central.estate||gates.length!==1){
      withoutGate++
      missingGates.push({seed,county:[x,z],estate:[c.estateI,c.estateJ],estateParcel:!!central.estate,gates:gates.length})
    }else{
      const [{i,j,p}]=gates
      gateVariants.add(p.variant)
      assert(parts.length>=4,'Central estate should occupy at least four cells')
      for(const part of parts){
        assert.equal(part.lot.family,court.family,'Central estate family differs')
        assert(part.lot.gate&&Math.abs(part.lot.gate[0]+36*part.i-p.x-36*i)<1e-6&&
          Math.abs(part.lot.gate[1]+36*part.j-p.z-36*j)<1e-6,'Central gate coordinates differ')
      }
    }
    for(let i=court.left;i<court.right;i++){
      const {lots:[lot]}=blockPlan(seed,i,c.j)
      if(lot.street!==undefined&&lot.turn===0)
        assert.equal(lot.street,key(c.id,'street/'+c.j),'Central street identity changed across cells')
    }
    markets.add(c.market-c.i)
    courts.add([c.estateI-c.i,c.estateJ-c.j].join('/'))
    towers.add(c.tower-c.channel)
    for(const [i,j] of [[c.i,c.j],[c.market,c.j],[c.estateI,c.estateJ],[c.tower,c.j]]){
      const {plan}=blockPlan(seed,i,j)
      const ids=plan.map(p=>p.seed)
      assert(ids.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff))
      assert.equal(new Set(ids).size,ids.length,'Reused asset seed at '+[seed,i,j])
      if(i===c.tower)assert(plan.some(p=>p.type==='waterTower'))
    }
  }
}
console.log({cities,withoutCentralEstateGate:withoutGate,examples:missingGates.slice(0,5)})
assert.equal(withoutGate,0,'Cities without exactly one central estate gate: '+JSON.stringify(missingGates.slice(0,10)))
assert.equal(gateVariants.size,3,'Missing estate gate variants')
assert.equal(markets.size,4)
assert.equal(courts.size,4)
assert.equal(towers.size,2)
function weather(seed,dt){
  const a=new Atmosphere(seed),result=[]
  for(let m=0;m<32;m++){
    for(let t=0;t<60;t+=dt)a.update(dt)
    result.push([a.weather,a.nextWeather])
  }
  return result
}
for(const seed of [0,731,0xffffffff]){
  const a=weather(seed,.25)
  assert.deepEqual(a,weather(seed,60))
  assert.notDeepEqual(a,weather((seed+1)>>>0,1))
}
console.log('Independent market, estate, tower and asset seeds, and frame-rate independent forecasts passed')
