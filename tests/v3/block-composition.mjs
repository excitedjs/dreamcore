import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {countyCompounds,compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts} from '../../src/world/v3/programs/commerce.js'
import {plates} from '../../src/world/plates.js'

const trades=new Set(),characters=new Set(),heights=new Set(),sequences=new Set()
let corners=0,shadeRuns=0
const plateNames=new Map(plates.map(p=>[p.id,p.text]))
// Atlas text is authored in tools/materials/street-signs.mjs; the library
// plate and the ordinary bookstore have distinct printed names.
plateNames.set('book','新知书店')
for(const seed of [0,1,2,3,4,5,6,7,42,731,1998,2025,4294967295]){
  const root=world(seed),c=countyPlan(root,0,0),pads=countyCompounds(root,0,0)
  const groups=new Map()
  for(const p of pads){
    if(p.openBlock)heights.add(p.openBlock.floors)
    if(!p.composition)continue
    const district=p.id.slice(0,p.id.indexOf('/s8:compound'))
    const previous=groups.get(district)
    if(previous)assert.deepEqual(p.composition,previous)
    else groups.set(district,p.composition)
    trades.add(p.composition.trade);characters.add(p.composition.character)
    if(p.kind==='commerce'||p.kind==='market'){
      const spec=buildCompoundSpec(p)
      assert.equal(spec.programId,p.composition.trade)
      if(spec.shadeRun){
        shadeRuns++
        assert.equal(p.kind,'commerce')
        assert.ok(p.frontage!=null&&!p.corner)
        assert.equal(spec.shadeRun.style,p.composition.shade)
        assert.equal(spec.shadeRun.count,2)
        assert.ok(spec.shadeRun.start>=0&&spec.shadeRun.start+2<=spec.shops.length)
        const noShade=buildCompoundSpec({...p,composition:{...p.composition,shade:undefined}})
        assert.equal(noShade.shadeRun,undefined)
        assert.deepEqual(noShade.shops,spec.shops,'shade grammar changed shop tenants')
      }
      if(p.corner){
        corners++
        assert.ok(spec.cornerShop)
        for(const shop of spec.shops){
          assert.notEqual(spec.cornerShop.sign,shop.sign,'corner repeats a main-wing sign')
          assert.notEqual(spec.cornerShop.variant,shop.variant,'corner repeats main-wing display props')
          assert.notEqual(plateNames.get(spec.cornerShop.sign)??spec.cornerShop.sign,plateNames.get(shop.sign)??shop.sign)
        }
      }
    }
  }
  assert.ok(groups.size>4,`seed ${seed}: too few composed blocks`)
  assert.ok(pads.some(p=>p.kind==='commerce'&&p.frontage===120&&Math.abs(p.su-c.seatU)<150&&
    buildCompoundSpec(p).shops.some(s=>s.sign==='radio'||s.sign==='electric')),
    `seed ${seed}: main street lacks nearby electrical repair`)
  const rows=new Map()
  for(const p of pads){
    if(p.kind!=='commerce'||!Number.isInteger(p.tradeOffset))continue
    const district=p.id.slice(0,p.id.indexOf('/s8:compound'))
    const key=district+'/'+p.frontage
    if(!rows.has(key))rows.set(key,[])
    rows.get(key).push(p)
  }
  for(const row of rows.values()){
    const {faceU,faceV}=row[0]
    const storefronts=[]
    for(const p of row){
      const spec=buildCompoundSpec(p)
      for(const lay of commerceShopLayouts(p,spec).layouts){
        if(lay.cornerWing)continue
        const u=p.su+p.faceV*lay.sx+p.faceU*lay.sz
        const v=p.sv-p.faceU*lay.sx+p.faceV*lay.sz
        storefronts.push({at:u*faceV-v*faceU,shop:lay.sh})
      }
    }
    storefronts.sort((a,b)=>a.at-b.at)
    sequences.add(storefronts.map(x=>x.shop.sign).join(','))
    for(let i=1;i<storefronts.length;i++){
      const a=storefronts[i-1].shop,b=storefronts[i].shop
      assert.notEqual(a.variant,b.variant,`adjacent stores repeat ${a.variant} props`)
      assert.notEqual(plateNames.get(a.sign)??a.sign,plateNames.get(b.sign)??b.sign,'adjacent stores repeat displayed names')
    }
  }
  // Repeat from a separate root, and recover the same parcel through a
  // streaming-bounds query on either side of its centre.
  const p=pads.find(p=>p.composition&&p.kind==='commerce')
  assert.ok(p)
  const other=world(seed)
  const repeat=countyCompounds(other,0,0).find(q=>q.id===p.id)
  assert.deepEqual(repeat.composition,p.composition)
  for(const [lo,hi] of [[p.su-36,p.su],[p.su,p.su+36]]){
    const tile=compoundsInBounds(other,lo,hi,p.sv-36,p.sv+36).find(q=>q.id===p.id)
    assert.deepEqual(tile?.composition,p.composition)
  }
  assert.ok(Number.isFinite(c.seatU))
}
assert.deepEqual([...trades].sort(),['leisure','market','neighborhood','workshop'])
assert.ok(characters.size>=4)
assert.deepEqual([...heights].sort(),[4,5,6])
assert.ok(sequences.size>=12,'storefront schedules lack cross-seed variation')
assert.ok(corners>=20,'missing real corner fixtures')
assert.ok(shadeRuns>=20,'missing shared-shelter fixtures')
console.log('block composition PASS — coherent programmes, physical storefront adjacency, streaming seams and stepped rooflines across 13 seeds')
