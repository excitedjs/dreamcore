// Phase 3 Exit Gate 1: 15-Level Semantic Seed Tree, Trace Depth, Cohort Diversity & Sibling Isolation (RFC §5 & §7).
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {begin,finish} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {createSurvey,countyPlan} from '../../src/world/v3/county.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec,COHORT_NAMES,ESTATE_LAYOUTS} from '../../src/world/v3/programs/spec.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'

function hashBuilt(built){
  const h=createHash('sha256')
  for(const m of built.meshes){
    h.update(String(m.detail??0))
    h.update(new Uint8Array(m.data.buffer,m.data.byteOffset,m.data.byteLength))
    h.update(new Uint8Array(m.index.buffer,m.index.byteOffset,m.index.byteLength))
  }
  return h.digest('hex')
}

// 1. Capture full 15-level semantic trace on an estate compound (must demonstrate >= 150 distinct active sub-seeds!).
const root731=world(731)
const survey731=createSurvey(731,root731)
const {home}=survey731
const cNode=child(child(home.node,'district',0,0),'compound',1,2)
const estateSpec=buildCompoundSpec({
  id:cNode.id,node:cNode,kind:'estate',cohort:2,countyName:home.name,
  su:home.seatU+36,sv:home.seatV+18,padY:4.2,w:22.4,d:20.4,floors:4,
},{collectTrace:true})

const uniqueIds=new Set(estateSpec.trace)
assert.equal(uniqueIds.size,estateSpec.trace.length,'Duplicate semantic seed IDs in 15-level estate trace!')
assert.ok(uniqueIds.size>=150,`Expected >= 150 active distinct sub-seeds on one estate, got ${uniqueIds.size}`)

// Verify trace spans from L01 World through L15 Detail/Wear!
const hasLevel=tok=>estateSpec.trace.some(id=>id.includes(tok))
for(const tok of ['region','geoClimate','basin','county','district','compound','zone','building','wing','floor','unit','fixture','detail']){
  assert.ok(hasLevel(tok),`Estate trace missing semantic level '${tok}'`)
}

// 2. Sibling isolation & trace-flag invariance: collectTrace=false MUST emit identical wings/units/fixtures!
const estateNoTrace=buildCompoundSpec({
  id:cNode.id,node:cNode,kind:'estate',cohort:2,countyName:home.name,
  su:home.seatU+36,sv:home.seatV+18,padY:4.2,w:22.4,d:20.4,floors:4,
},{collectTrace:false})
assert.equal(estateNoTrace.building.wings.length,estateSpec.building.wings.length,'collectTrace=false changed wing count!')
assert.equal(
  estateNoTrace.building.wings[0].floors[1].units[0].fixtures.length,
  estateSpec.building.wings[0].floors[1].units[0].fixtures.length,
  'collectTrace=false changed fixture structure!'
)
const wing0Ids=new Set(estateSpec.building.wings[0].floors.flatMap(f=>f.units.map(u=>u.id)))
const wing1Ids=new Set(estateSpec.building.wings[1].floors.flatMap(f=>f.units.map(u=>u.id)))
for(const id of wing0Ids)assert.equal(wing1Ids.has(id),false,'Wing 0 and Wing 1 collided on unit IDs!')
assert.notEqual(estateSpec.props.gate.id,estateSpec.building.id)

// 2b. ACTIVE rendered inheritance: mutating a single household's curtain/AC/rack/wear visibly changes FULL mesh
// while keeping PROXY mesh bit-identical; all 4 layouts and all 6 cohorts emit distinct full meshes!
const compBase={
  id:cNode.id,node:cNode,kind:'estate',cohort:2,countyName:home.name,
  su:home.seatU+36,sv:home.seatV+18,padY:4.2,w:22.4,d:20.4,floors:4,
}
const renderEstate=(sp,proxy)=>{
  begin({diagnostics:false})
  emitEstateCompound(0,0,compBase,sp,0,proxy)
  return hashBuilt(finish())
}
const baseFull=renderEstate(estateNoTrace,false)
const baseProxy=renderEstate(estateNoTrace,true)
// Mutate curtain on wing 0 floor 1 unit 0
const mutCurtain=structuredClone(estateNoTrace)
mutCurtain.building.wings[0].floors[1].units[0].curtain=(mutCurtain.building.wings[0].floors[1].units[0].curtain+3)%9
assert.notEqual(renderEstate(mutCurtain,false),baseFull,'Mutating unit curtain did not change rendered full estate!')
assert.equal(renderEstate(mutCurtain,true),baseProxy,'Mutating unit curtain altered proxy estate!')
// Mutate AC presence on wing 0 floor 1 unit 0
const mutAc=structuredClone(estateNoTrace)
const acFx=mutAc.building.wings[0].floors[1].units[0].fixtures.find(f=>f.role==='ac')
acFx.present=!acFx.present
assert.notEqual(renderEstate(mutAc,false),baseFull,'Mutating unit AC fixture did not change rendered full estate!')
assert.equal(renderEstate(mutAc,true),baseProxy,'Mutating unit AC altered proxy estate!')
// Mutate drying rack on wing 0 floor 1 unit 1
const mutRack=structuredClone(estateNoTrace)
const rackFx=mutRack.building.wings[0].floors[1].units[1].fixtures.find(f=>f.role==='rack')
rackFx.present=!rackFx.present
assert.notEqual(renderEstate(mutRack,false),baseFull,'Mutating unit rack fixture did not change rendered full estate!')
// All 4 layouts -> 4 distinct full mesh hashes
const layoutHashes=new Set(ESTATE_LAYOUTS.map(layout=>renderEstate({...estateNoTrace,layout},false)))
assert.equal(layoutHashes.size,ESTATE_LAYOUTS.length,`Expected ${ESTATE_LAYOUTS.length} distinct rendered layout meshes, got ${layoutHashes.size}`)
// All 6 cohorts -> 6 distinct full mesh hashes
const cohortHashes=new Set([0,1,2,3,4,5].map(family=>renderEstate({...estateNoTrace,family},false)))
assert.equal(cohortHashes.size,6,`Expected 6 distinct rendered cohort meshes, got ${cohortHashes.size}`)

// 3. Corpus diversity across 64 seeds: all 6 cohorts, all 4 estate layouts, all 4 commercial programs,
// all 3 civicShop trades (邮电/供销/新华书店), and distinct adjacent counties!
const cohorts=new Set(), layouts=new Set(), shopProgs=new Set(), civicInst=new Set(), archetypes=new Set()
const seenKinds=new Set()
for(let sd=0;sd<64;sd++){
  const r=world(sd), sv=createSurvey(sd,r)
  const c0=countyPlan(r,0,0), c1=countyPlan(r,1,0)
  archetypes.add(c0.archetype)
  assert.notEqual(c0.id,c1.id,'Adjacent counties must have distinct IDs')
  const comps=compoundsInBounds(r,c0.seatU-180,c0.seatU+180,c0.seatV-90,c0.seatV+90)
  for(const comp of comps){
    assert.ok(comp.id.includes(':sector'),`Compound ${comp.id} must derive under its L06 sector node!`)
    seenKinds.add(comp.kind)
    const sp=buildCompoundSpec(comp)
    assert.ok(sp.displayName&&sp.institutionId,'Compound spec missing displayName/institutionId')
    if(sp.kind==='estate'){cohorts.add(sp.family);layouts.add(sp.layout)}
    if(sp.kind==='commerce'||sp.kind==='market')shopProgs.add(sp.programId)
    if(sp.kind==='civicShop')civicInst.add(sp.institutionId)
  }
}

assert.equal(cohorts.size,COHORT_NAMES.length,`Expected all ${COHORT_NAMES.length} estate cohorts, got ${cohorts.size}`)
assert.equal(layouts.size,ESTATE_LAYOUTS.length,`Expected all ${ESTATE_LAYOUTS.length} estate layouts, got ${layouts.size}`)
assert.equal(shopProgs.size,4,`Expected all 4 commercial street programs, got ${shopProgs.size}`)
assert.equal(civicInst.size,3,`Expected all 3 civic shop institutions (post/coop/books), got ${civicInst.size}`)
assert.ok(archetypes.size>=5,`Expected all 5 county archetypes, got ${archetypes.size}`)
for(const k of ['estate','commerce','civicShop','school','hospital','park','cinema','factory','market','hamlet','infill']){
  assert.ok(seenKinds.has(k),`Compound kind '${k}' never spawned across 64-seed corpus!`)
}

console.log(`v3 Phase 3 Gate 1 (15-level inheritance & corpus diversity) PASS — ${uniqueIds.size} distinct sub-seeds/estate, ${cohorts.size} cohorts, ${seenKinds.size}/11 compound kinds`)
