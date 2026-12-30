import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {commercialCenter} from '../../src/world/v3/commercial.js'
import {countyCompounds,compoundsInBounds} from '../../src/world/v3/zoning.js'
import {coordinateCornerTrades,canonicalShopSign} from '../../src/world/v3/composition.js'
import {buildCompoundSpec,cornerTradeChoices} from '../../src/world/v3/programs/spec.js'

// Printed names from tools/materials/{street-signs,atlas}.mjs and plates.js.
const names={pharmacy:'怀仁堂大药房',food:'家常菜馆',radio:'新声电器',noodle:'清真牛肉拉面',
  photo:'东风照相馆',clinic:'东风照相馆',supply:'日用百货批发',wash:'洁美干洗店',electric:'五金交电',
  book:'新知书店',bun:'老郑灌汤包',locks:'自行车修配',workshop:'修鞋 配钥匙',video:'光明录像厅',
  barber:'大众理发店',civicBooks:'新华书店',civicGoods:'农资日杂',civicNews:'报刊零售',
  shopProduce:'蔬菜副食',shopTailor:'裁缝铺'}
const label=id=>{assert.ok(names[id],`unknown printed sign ${id}`);return names[id]}
assert.equal(canonicalShopSign('clinic'),canonicalShopSign('photo'))
const repeated=a=>a.length-new Set(a).size
const totals={design:[0,0],holdout:[0,0]}
for(const seed of [...Array.from({length:16},(_,i)=>i),42,731,999,1998,...Array.from({length:16},(_,i)=>100+i)]){
  const root=world(seed),county=countyPlan(root,0,0),plan=townPlan(root,0,0)
  const pads=countyCompounds(root,0,0),center=commercialCenter(root,county,plan)
  const corners=pads.filter(p=>p.kind==='commerce'&&p.corner&&p.composition)
  const namesFor=rotation=>corners.flatMap(p=>{
    const c=rotation===null?cornerTradeChoices(p):cornerTradeChoices(p,rotation)
    return [label(c.main),label(c.side)]
  })
  const before=repeated(namesFor(0)),after=repeated(namesFor(null))
  const bucket=seed>=100&&seed<116?'holdout':'design'
  totals[bucket][0]+=before;totals[bucket][1]+=after
  assert.ok(pads.some(p=>p.kind==='commerce'&&p.frontage===120&&Math.abs(p.su-county.seatU)<150&&
    buildCompoundSpec(p).shops.some(s=>s.sign==='radio'||s.sign==='electric')),'lost nearby electrical service')
  for(const p of corners){
    const spec=buildCompoundSpec(p),actual=cornerTradeChoices(p)
    assert.equal(actual.main,(p.corner.side>0?spec.shops.at(-1):spec.shops[0]).sign)
    assert.equal(actual.side,spec.cornerShop.sign)
    for(let shift=0;shift<actual.period;shift++){
      const candidate={...p,composition:{...p.composition,cornerRotation:shift}}
      const generated=buildCompoundSpec(candidate),preview=cornerTradeChoices(p,shift)
      assert.equal(preview.main,(p.corner.side>0?generated.shops.at(-1):generated.shops[0]).sign)
      assert.equal(preview.side,generated.cornerShop.sign)
    }
  }
  // Reconstruct uncoordinated blocks and permute their traversal order. Their
  // addresses and dimensions must be retained, with identical final tenants.
  const byOriginal=new Map(),copy=[]
  for(const p of pads){
    if(!p.composition)continue
    let composition=byOriginal.get(p.composition)
    if(!composition){const {cornerRotation,...base}=p.composition;composition=Object.freeze(base);byOriginal.set(p.composition,composition)}
    copy.push({...p,composition})
  }
  const group=()=>{const result=new Map();for(const p of copy){if(!result.has(p.composition))result.set(p.composition,[]);result.get(p.composition).push(p)}return result}
  const groups=group()
  coordinateCornerTrades(new Map([...groups].reverse()),center)
  const original=new Map(corners.map(p=>[p.id,cornerTradeChoices(p)]))
  for(const p of copy.filter(p=>p.corner&&original.has(p.id)))
    assert.deepEqual(cornerTradeChoices(p),original.get(p.id),'block traversal changed corner programme')
  const first=copy.filter(p=>p.corner&&original.has(p.id)).map(p=>[p.id,cornerTradeChoices(p)])
  coordinateCornerTrades(group(),center)
  assert.deepEqual(copy.filter(p=>p.corner&&original.has(p.id)).map(p=>[p.id,cornerTradeChoices(p)]),first,'coordination is not stable')
  const sample=corners[0]
  if(sample){
    const other=world(seed),reloaded=compoundsInBounds(other,sample.su-36,sample.su+36,sample.sv-36,sample.sv+36)
      .find(p=>p.id===sample.id)
    assert.ok(reloaded)
    assert.deepEqual(cornerTradeChoices(reloaded),cornerTradeChoices(sample),'tile query changed corner choices')
  }
}
for(const [name,[before,after]] of Object.entries(totals))
  assert.ok(after<before,`${name} repeated printed names did not decrease (${before} → ${after})`)
console.log(`corner programmes PASS — design ${totals.design.join('→')}, holdout ${totals.holdout.join('→')} repeated printed names`)
