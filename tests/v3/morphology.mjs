// Real, spec-derived building envelopes, not labels or terrace-pad areas.
// The windows are 144/288/432m squares in each generator's unrotated frame.
// Run from the repository root: node tests/v3/morphology.mjs
import assert from 'node:assert/strict'
import {loadSurvey,legacySurvey,v3Survey,metrics,clippedArea} from '../../tools/town-survey.mjs'

// Geometry boundary regression: a centred 4x2 rectangle, then half and quarter clips.
assert.equal(clippedArea([[-2,-1],[2,-1],[2,1],[-2,1]],10),8)
assert.equal(clippedArea([[-2,-1],[2,-1],[2,1],[-2,1]],1),4)
assert.equal(clippedArea([[1,1],[3,1],[3,3],[1,3]],2),1)

const api=await loadSurvey()
// Measure the same population on every run, including both uint32 endpoints.
const small=Array.from({length:64},(_,i)=>i)
const seeds=[...small,731,1998,2025,5435,12345,4294967295]
const failures=[],signatures=new Set(),allKinds=new Set()
let legacyCore=0,v3Core=0,infill432=0
function check(ok,message){if(!ok)failures.push(message)}
for(const seed of seeds){
  const legacy=metrics(legacySurvey(api,seed)),town=v3Survey(api,seed),m=metrics(town)
  const ratio=m.coverage[144]/legacy.coverage[144]
  legacyCore+=legacy.coverage[144];v3Core+=m.coverage[144]
  // Measure the additional built frontage inside the wider town. Counting
  // nominal pads or outlying plots would hide gaps in this window.
  const infill=town.shapes.filter(p=>p.kind.startsWith('infill/'))
    .reduce((sum,p)=>sum+clippedArea(p.points,216),0)/(432*432)
  check(infill>.01,`seed ${seed}: too little infill inside the 432m window (${infill})`)
  infill432+=infill
  // Individual towns can reserve more room for water, parks and campuses.
  check(ratio>=1,`seed ${seed}: 144m coverage ${(m.coverage[144]*100).toFixed(2)}%, legacy ${(legacy.coverage[144]*100).toFixed(2)}%, ratio ${ratio.toFixed(3)} < 1`)
  check(m.coverage[288]>=.22,`seed ${seed}: 288m coverage ${(m.coverage[288]*100).toFixed(2)}% < 22%`)
  check(m.coverage[432]>=.14,`seed ${seed}: 432m coverage ${(m.coverage[432]*100).toFixed(2)}% < 14%`)
  for(const size of [144,288,432])check(m.coverage[size]<.75,`seed ${seed}: implausible ${size}m building area`)
  // Extent uses the actual clipped building polygons, never a semantic district radius.
  check(m.anisotropy>=.38,`seed ${seed}: 432m built-footprint extent ratio ${m.anisotropy.toFixed(3)} < .38`)
  check(m.spreadRatio>=.55,`seed ${seed}: area-weighted 432m axis spread ratio ${m.spreadRatio.toFixed(3)} < .55`)
  const home=town.compounds.filter(c=>c.id.startsWith(town.home.id+'/'))
  const ids=new Set(home.map(c=>c.id))
  check(ids.size===home.length,`seed ${seed}: duplicate compound owners`)
  const groups=new Map()
  for(const c of home){
    allKinds.add(c.kind)
    if(c.court){let g=groups.get(c.court.id);if(!g)groups.set(c.court.id,g=[]);g.push(c)}
  }
  const multi=[...groups.values()].filter(g=>g.length>=2)
  check(multi.length>=2,`seed ${seed}: fewer than two multi-building housing courts`)
  for(const g of multi){
    check(g.every(c=>c.kind==='estate')&&new Set(g.map(c=>c.court.index)).size===g.length,`seed ${seed}: court members have invalid kind or duplicate slab index`)
    check(g.filter(c=>c.court.gate).length===1,`seed ${seed}: multi-building court lacks one shared gate`)
  }
  for(const kind of ['school','hospital','factory'])
    check(home.some(c=>c.kind===kind&&c.large===true),`seed ${seed}: missing large ${kind} campus within 400m`)
  // Compare real building centers, not random labels, for cross-seed variety.
  signatures.add(town.shapes.filter(p=>clippedArea(p.points,144)>0).map(p=>{
    const x=p.points.reduce((a,q)=>a+q[0],0)/4,z=p.points.reduce((a,q)=>a+q[1],0)/4
    return `${p.kind}:${Math.round(x/5)},${Math.round(z/5)}`
  }).sort().join('|'))
  if([42,731,2025,5435].includes(seed))console.log(JSON.stringify({seed,legacy:legacy.coverage,v3:m.coverage,coreRatio:ratio,extent:m.extent,anisotropy:m.anisotropy,spreadRatio:m.spreadRatio,courts:multi.length,campuses:m.campuses}))
}
check(v3Core/legacyCore>=1.20,`Corpus mean 144m coverage ratio ${(v3Core/legacyCore).toFixed(3)} < 1.20`)
check(infill432/seeds.length>=.025,'Infill adds less than 2.5 percentage points of coverage in the 432m window')
console.log(`Mean 432m infill ${(infill432*100/seeds.length).toFixed(2)}%`)
check(signatures.size>=6,`Only ${signatures.size} distinct physical layouts across ${seeds.length} seeds`)
for(const kind of ['estate','commerce','market','hamlet','school','hospital','factory'])check(allKinds.has(kind),`Missing ${kind} across samples`)
assert.equal(failures.length,0,`Town morphology regressions (${failures.length}):\n${failures.join('\n')}`)
console.log(`v3 morphology PASS — ${seeds.length} seeds, core ${(v3Core*100/seeds.length).toFixed(2)}% vs. legacy ${(legacyCore*100/seeds.length).toFixed(2)}%`)
