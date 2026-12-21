// Phase 3 Exit Gate 2: Whole-Compound Programmes, Rotations, Budgets & Dongfeng Streetlife (RFC §7).
import assert from 'node:assert/strict'
import {begin,finish,M} from '../../src/world/geometry.js'
import {Walker} from '../../src/simulation/navigation.js'
import {world,child} from '../../src/world/v3/seed.js'
import {countyPlan,createSurvey} from '../../src/world/v3/county.js'
import {settlementRank,nextCounty} from '../../src/world/v3/settlements.js'
import {siteU,SITE_U_REACH,AXIS_REACH} from '../../src/world/v3/sites.js'
import {BASIN_PITCH} from '../../src/world/v3/limits.js'
import {compileV3Tile,V3WindowBuilder} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {toQ,fromQ,createFrame} from '../../src/world/v3/frame.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitInfill} from '../../src/world/v3/programs/infill.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'
import {emitCommerceCompound} from '../../src/world/v3/programs/commerce.js'
import {emitCivicCompound,hamletCottageLayouts} from '../../src/world/v3/programs/civic.js'
import {COMPOUNDS,compoundsInBounds,isUrbanPavedAt} from '../../src/world/v3/zoning.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {valleyAxisV,watershedAt} from '../../src/world/v3/watershed.js'
import {streetV,streetFrame,crossStation} from '../../src/world/v3/alignment.js'
import {roadAt,roadRibbonsInBounds} from '../../src/world/v3/roads.js'
import {plateUV} from '../../src/world/plates.js'

const root=world(731)
const survey=createSurvey(731,root)

// Local +Z faces the street; local +X is its clockwise perpendicular.
// Match the emitter's atan2 yaw while checking the promised unit-vector input.
function face(c){
  const length=Math.hypot(c.faceU,c.faceV)
  assert.ok(Number.isFinite(length)&&Math.abs(length-1)<1e-6,`Invalid compound facing: ${c.faceU},${c.faceV}`)
  return [c.faceU/length,c.faceV/length]
}
function displayFace(sv,c){
  return sv.frame.vecToDisplay(...face(c))
}
// Separating-axis test in survey metres. Contact is not an overlap; the
// existing micrometre tolerance absorbs arithmetic noise on shared edges.
function compoundsOverlap(a,b){
  const [au,av]=face(a),[bu,bv]=face(b)
  const axesA=[[av,-au],[au,av]],axesB=[[bv,-bu],[bu,bv]]
  const du=b.su-a.su,dv=b.sv-a.sv
  for(const [u,v] of [...axesA,...axesB]){
    const project=(axes,c)=>c.w*.5*Math.abs(u*axes[0][0]+v*axes[0][1])+
      c.d*.5*Math.abs(u*axes[1][0]+v*axes[1][1])
    if(Math.abs(du*u+dv*v)>=project(axesA,a)+project(axesB,b)-1e-6)return false
  }
  return true
}

// Regression fixtures exercise real rotated rectangles, including the case
// where their axis-aligned bounding boxes intersect but the pads do not.
{
  const s=Math.SQRT1_2, a={su:0,sv:0,w:2,d:10,faceU:s,faceV:s}
  for(const [distance,expected] of [[3,false],[2,false],[2.0001,false],[1.9999,true],[1,true]]){
    const b={...a,su:distance*s,sv:-distance*s}
    assert.equal(compoundsOverlap(a,b),expected,`Rotated pad separation ${distance}`)
    assert.equal(compoundsOverlap(b,a),expected,`Reversed rotated pad separation ${distance}`)
  }
  const crossing={...a,faceU:-s,faceV:s}
  assert.ok(compoundsOverlap(a,crossing),'Crossing rotated pads must overlap')
  assert.ok(compoundsOverlap(crossing,a),'Overlap must be symmetric')
  const separated={...a,su:3*s,sv:-3*s}
  const bound=(a.w+a.d)*s*.5
  assert.ok(Math.abs(separated.su)<2*bound&&Math.abs(separated.sv)<2*bound,'Fixture must have overlapping AABBs')
  assert.equal(compoundsOverlap(a,separated),false,'Disjoint rotated pads must not be rejected for overlapping AABBs')
  const remote={...a,su:1e9,sv:-1e9}
  const remoteOverlap={...remote,su:remote.su+1.9999*s,sv:remote.sv-1.9999*s}
  const remoteGap={...remote,su:remote.su+2.0001*s,sv:remote.sv-2.0001*s}
  assert.ok(compoundsOverlap(remote,remoteOverlap),'Remote rotated overlap must remain detectable')
  assert.equal(compoundsOverlap(remote,remoteGap),false,'Remote rotated separation must remain detectable')
  for(const angle of [1e-8,Math.PI/7,Math.PI/3,-2.2]){
    const rect={...a,faceU:Math.sin(angle),faceV:Math.cos(angle)}
    const moved=d=>({...rect,su:rect.faceV*d,sv:-rect.faceU*d})
    assert.ok(compoundsOverlap(rect,moved(1.9)),`Expected overlap at angle ${angle}`)
    assert.equal(compoundsOverlap(rect,moved(2.1)),false,`Expected separation at angle ${angle}`)
  }

  // Compare the local offset with an independently transformed survey point
  // for every display-frame quarter turn and several non-cardinal facings.
  for(let turn=0;turn<4;turn++)for(const angle of [0,Math.PI/7,Math.PI/3,-2.2]){
    const frame=createFrame(toQ(12.5),toQ(-8.25),turn)
    const c={su:25.125,sv:-31.25,faceU:Math.sin(angle),faceV:Math.cos(angle)}
    const x=3.7,z=-2.3,[dx,dz]=location({frame},c,x,z)
    const [xq,zq]=frame.pointToDisplay(toQ(c.su+c.faceV*x+c.faceU*z),toQ(c.sv-c.faceU*x+c.faceV*z))
    assert.ok(Math.hypot(dx-fromQ(xq),dz-fromQ(zq))<.001,`Rotated local probe mismatch, turn ${turn}, angle ${angle}`)
  }
}

// Include the whole planned town even when its regional site or river axis
// is displaced. Keep the former seat-centred search rectangle as well.
function townSearchBounds(root,k,j){
  const county=countyPlan(root,k,j),plan=townPlan(root,k,j)
  let uMin=county.seatU-400,uMax=county.seatU+300
  let vMin=county.seatV-200,vMax=county.seatV+400
  assert.ok(plan.streets.length>0,`County ${k},${j} has no streets`)
  for(const street of plan.streets){
    const lo=Math.min(street.lo,street.hi),hi=Math.max(street.lo,street.hi)
    uMin=Math.min(uMin,lo-60);uMax=Math.max(uMax,hi+60)
    for(let u=lo;u<hi;u+=24){
      const v=streetV(root,j,u,street.v)
      vMin=Math.min(vMin,v-60);vMax=Math.max(vMax,v+60)
    }
    const v=streetV(root,j,hi,street.v)
    vMin=Math.min(vMin,v-60);vMax=Math.max(vMax,v+60)
  }
  return [uMin,uMax,vMin,vMax]
}

// Search the actual seat plan rather than assuming a particular tile owns a site.
function findCompound(kind,predicate=()=>true){
  for(let seed=0;seed<24;seed++){
    const r=world(seed), sv=createSurvey(seed,r)
    const c=compoundsInBounds(r,...townSearchBounds(r,0,0))
      .find(c=>c.kind===kind&&predicate(c))
    if(c)return {seed,sv,c}
  }
  assert.fail(`Missing ${kind} fixture matching requested layout`)
}
function location(sv,c,x=0,z=0){
  const [xq,zq]=sv.frame.pointToDisplay(toQ(c.su),toQ(c.sv))
  const [fx,fz]=displayFace(sv,c)
  return [fromQ(xq)+fz*x+fx*z,fromQ(zq)-fx*x+fz*z]
}
function owner(sv,c){
  const [x,z]=location(sv,c)
  return [Math.floor(x/36),Math.floor(z/36)]
}
function roadAtDisplay(sv,x,z){
  const [u,v]=sv.frame.pointToSurvey(toQ(x),toQ(z))
  return roadAt(sv.root,fromQ(u),fromQ(v))
}
// Sample a through crossing or the missing arm of a planned T junction.
function trunkProbe(seed,crossing){
  const r=world(seed),sv=createSurvey(seed,r),plan=townPlan(r,0,0)
  const crosses=plan.crossings.filter(c=>c.from===120||c.to===120)
  // The two ends of a diagonal cross street meet different U coordinates.
  const endpoint=c=>c.from===120?c.u:(c.endU??c.u)
  const mouths=[...new Set(crosses.map(endpoint))].sort((a,b)=>a-b)
  const mouth=mouths.find(u=>{
    const at=crosses.filter(c=>endpoint(c)===u)
    return crossing?at.some(c=>c.from===120)&&at.some(c=>c.to===120):at.length===1
  })
  assert.notEqual(mouth,undefined,`Seed ${seed} lacks ${crossing?'through':'T'} junction fixture`)
  const arm=crosses.find(c=>endpoint(c)===mouth)
  const station=mouth+1.23, {nx,nv}=streetFrame(r,0,station,120)
  const side=crossing?.31:arm.from===120?-.31:.31
  const u=station+nx*side, v=streetV(r,0,station,120)+nv*side
  const [xq,zq]=sv.frame.pointToDisplay(toQ(u),toQ(v)),x=fromQ(xq),z=fromQ(zq)
  const ti=Math.floor(x/36),tj=Math.floor(z/36)
  return {sv,ti,tj,lx:x-(ti*36+18),lz:z-(tj*36+18)}
}

// 1. Assemble all compound kinds in both LODs at cardinal and oblique rotations.
for(const kind of COMPOUNDS){
  const cNode=child(child(survey.home.node,'district',1,0),'compound',kind,0)
  const comp={
    id:cNode.id,node:cNode,kind,cohort:3,countyName:survey.home.name,
    su:survey.home.seatU,sv:survey.home.seatV,padY:4.2,w:22.4,d:20.4,floors:4,faceU:0,faceV:1,
  }
  if(kind==='infill')Object.assign(comp,{use:'shop',w:9.5,d:6.2,floors:2})
  const spec=buildCompoundSpec(comp)
  // Verify sign plate consistency: if plateId is a plates.js slot, it MUST exist!
  if(spec.plateId&&spec.kind!=='commerce'&&spec.kind!=='factory'){
    assert.ok(plateUV[spec.plateId],`Compound ${kind} plateId '${spec.plateId}' missing from plates.js!`)
  }
  for(const yaw of [0,Math.PI/7,Math.PI/2,Math.PI,3*Math.PI/2,-.73]){
    for(const proxy of [false,true]){
      begin({diagnostics:false})
      if(kind==='infill')emitInfill(0,0,comp,spec,yaw,proxy)
      else if(kind==='estate')emitEstateCompound(0,0,comp,spec,yaw,proxy)
      else if(kind==='commerce'||kind==='market'||kind==='civicShop')emitCommerceCompound(0,0,comp,spec,yaw,proxy)
      else emitCivicCompound(0,0,comp,spec,yaw,proxy)
      const built=finish()
      const tris=built.meshes.reduce((s,m)=>s+m.index.length/3,0)
      assert.ok(tris>0,`Compound ${kind} yaw=${yaw} proxy=${proxy} emitted 0 triangles`)
      if(proxy){
        assert.equal(built.collision.length,0,`Proxy compound ${kind} emitted collisions!`)
        assert.equal(built.levels.length,0,`Proxy compound ${kind} emitted levels!`)
        assert.equal(built.lights.length,0,`Proxy compound ${kind} emitted lights!`)
        assert.ok(tris<=2200,`Proxy compound ${kind} exceeded 2200 tris: ${tris}`)
      }else{
        assert.ok(tris<=85000,`Full compound ${kind} exceeded 85k tris: ${tris}`)
        for(const l of built.lights){
          assert.ok(l[1]<25.0,`Full compound ${kind} light y=${l[1]} exceeded 25 m probe ceiling`)
          assert.ok(l[3]>0&&l[3]<10,`Full compound ${kind} light power=${l[3]} out of physical range`)
        }
      }
    }
  }
}

// 2. Verify full live Phase 3 county-seat streaming tiles satisfy ALL budgets (including RFC §6.4 65*verts+indexBytes <= 5 MiB)!
let totalLights=0, maxFullTris=0, maxDetailB=0, maxProxyTris=0
const budgetTiles=[
  [731,0,0],[731,-1,0],[731,0,-1],[731,-1,-1],[731,1,0],[731,-2,0],
  [42,0,0],[42,-1,0],[2025,0,0],
  [268,0,1],[103,0,-3],[244,-2,-3],[93,-1,2],[254,1,-1],[207,1,0],
]
// Add dense owner tiles and large civic sites discovered from each actual plan.
for(const seed of [0,42,731]){
  const r=world(seed),sv=createSurvey(seed,r)
  const cs=compoundsInBounds(r,...townSearchBounds(r,0,0))
  const counts=new Map()
  for(const c of cs){
    const [i,j]=owner(sv,c),key=`${i},${j}`
    counts.set(key,(counts.get(key)??0)+1)
    if(c.large&&['school','hospital','factory'].includes(c.kind))budgetTiles.push([seed,i,j])
  }
  const busiest=[...counts].sort((a,b)=>b[1]-a[1])[0]
  assert.ok(busiest&&busiest[1]>=4,`Seed ${seed} lacks a four-compound tile`)
  budgetTiles.push([seed,...busiest[0].split(',').map(Number)])
}
// Exercise market and park in dense four-owner tiles, searching the actual
// home and neighbouring county plans rather than historical tile addresses.
for(const kind of ['market','park']){
  let found=false
  for(let seed=0;seed<128&&!found;seed++){
    const r=world(seed),sv=createSurvey(seed,r)
    const counties=[0,nextCounty(r,0,0,-1),nextCounty(r,0,0,1)]
    for(const k of counties){
      const county=countyPlan(r,k,0),byTile=new Map()
      for(const c of compoundsInBounds(r,...townSearchBounds(r,k,0))){
        if(!c.id.startsWith(`${county.id}/`))continue
        const [i,j]=owner(sv,c),key=`${i},${j}`
        if(!byTile.has(key))byTile.set(key,[])
        byTile.get(key).push(c.kind)
      }
      for(const [key,kinds] of byTile)if(kinds.filter(k=>k!=='infill').length>=4&&kinds.includes(kind)){
        budgetTiles.push([seed,...key.split(',').map(Number)]);found=true;break
      }
      if(found)break
    }
  }
  assert.ok(found,`Expected a four-compound tile containing ${kind}`)
}
const seenBudget=new Set()
for(const [seed,i,j] of budgetTiles){
  const tileKey=`${seed}:${i},${j}`
  if(seenBudget.has(tileKey))continue
  seenBudget.add(tileKey)
  const sv=createSurvey(seed,world(seed))
  const pt=compileV3Tile(sv,i,j,false)
  assert.equal(pt.tile.meshes.length,1,`Phase 3 proxy (${seed}:${i},${j}) must merge to 1 mesh`)
  assert.equal(pt.collision.length,0)
  assert.equal(pt.lights.length,0)
  const pTris=pt.tile.meshes[0].index.length/3
  if(pTris>maxProxyTris)maxProxyTris=pTris
  assert.ok(pTris<=3500,`Phase 3 proxy (${seed}:${i},${j}) exceeded 3500 tris: ${pTris}`)

  const ft=compileV3Tile(sv,i,j,true)
  const fTris=ft.tile.meshes.reduce((s,m)=>s+m.index.length/3,0)
  let baseB=0, detailB=0
  for(const m of ft.tile.meshes){
    const verts=m.data.length/16
    const b=verts*65+m.index.byteLength
    if(m.detail)detailB+=b; else baseB+=b
  }
  if(fTris>maxFullTris)maxFullTris=fTris
  if(detailB>maxDetailB)maxDetailB=detailB
  totalLights+=ft.lights.length
  assert.ok(fTris<=250000,`Phase 3 full (${seed}:${i},${j}) exceeded 250k tris: ${fTris}`)
  assert.ok(baseB<=12*1024*1024,`Phase 3 full (${seed}:${i},${j}) base bytes > 12 MiB: ${baseB}`)
  assert.ok(detailB<=5*1024*1024,`Phase 3 full (${seed}:${i},${j}) detail bytes (65*verts+idx) > 5 MiB: ${detailB}`)
  assert.ok(ft.rays.count<=42000,`Phase 3 full (${seed}:${i},${j}) rays > 42000: ${ft.rays.count}`)
}
assert.ok(totalLights>0,'Expected Dongfeng streetlife & compound lights in urban core!')

// 3. Real adversarial regressions (actually checking full-ring compounds, school gallery, curbs, wires, drains & signage!):
let checkedCompounds=0, checkedCourtGates=0, checkedCourtPassages=0
for(const sd of [4,16,42,51,731]){
  const wb=new V3WindowBuilder(sd)
  const msg=wb.build(0,0,[],{needRays:false}).message
  const surfs=[]
  for(const b of msg.blocks)if(b.tile?.support)surfs.push(createSupportSampler(b.tile.support,b.x,b.z))
  const wk=new Walker({...msg,surfaces:surfs})
  const recentered=new Map()
  const sv=wb.survey
  const cs=compoundsInBounds(sv.root,sv.home.seatU-140,sv.home.seatU+140,sv.home.seatV-140,sv.home.seatV+140)
  for(const c of cs){
    const [dxQ,dzQ]=sv.frame.pointToDisplay(toQ(c.su),toQ(c.sv))
    const dx=fromQ(dxQ), dz=fromQ(dzQ)
    const ta=Math.floor(dx/36), tb=Math.floor(dz/36)
    if(ta<-1||ta>1||tb<-1||tb>1)continue // strictly interior full-ring compounds
    checkedCompounds++
    const [fx,fz]=displayFace(sv,c)
    const zLoc=c.kind==='infill'?c.d*.5-.08:(c.kind==='estate'||c.kind==='park'||c.kind==='school')?Math.min(6.0,c.d*0.5-3.2):c.kind==='cinema'?10.2:c.kind==='commerce'?7.4:4.5
    const px=dx+fx*zLoc, pz=dz+fz*zLoc
    const fy=wk.floor(px,pz,Infinity)
    assert.ok(Number.isFinite(fy)&&fy>=c.padY-0.02&&fy<=c.padY+0.55,`Seed ${sd} ${c.kind} terrace foot sink: padY=${c.padY} vs fy=${fy}`)
    const gZ=c.kind==='infill'?zLoc:c.large&&['school','hospital','factory'].includes(c.kind)?21.8:c.kind==='estate'?(c.d*0.5-1.2):c.kind==='school'?11.8:c.kind==='cinema'?9.2:c.kind==='hospital'?5.2:c.kind==='civicShop'?4.8:c.kind==='commerce'?7.8:6.0
    let probes=[[0,gZ,'gate/threshold']]
    if(c.court){
      const b=buildCompoundSpec(c).building
      probes=[[b.offset,b.setback+(b.depth-c.d)*.5,'slab passage']]
      checkedCourtPassages++
      if(c.court.gate){probes.push([0,c.d*.5-.17,'court gate']);checkedCourtGates++}
    }
    for(const [x,z,label] of probes){
      const gx=dx+fz*x+fx*z, gz=dz-fx*x+fz*z
      // Walker clamps to the current window; recenter a probe near its edge.
      let testWk=wk, qx=gx, qz=gz
      if(Math.abs(gx)>68||Math.abs(gz)>68){
        const key=`${ta},${tb}`
        if(!recentered.has(key)){
          const m=wb.build(ta,tb,[],{needRays:false}).message
          const surfaces=m.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
          recentered.set(key,new Walker({...m,surfaces}))
        }
        testWk=recentered.get(key); qx-=ta*36; qz-=tb*36
      }
      const gfy=testWk.floor(qx,qz,Infinity)
      const [grx,,grz]=testWk.resolve(qx,qz,gfy)
      assert.ok(Math.hypot(grx-qx,grz-qz)<=0.05,`Seed ${sd} ${c.kind} ${label} blocked: disp=${Math.hypot(grx-qx,grz-qz)}`)
    }
  }
}
assert.ok(checkedCompounds>=40,`Dense urban layout expected >=40 checked interior compounds across 5 seeds, got ${checkedCompounds}`)
assert.ok(checkedCourtGates>0&&checkedCourtPassages>0,'Expected real shared-court gate and passage fixtures')

// Sample the actual ground-floor teaching corridor in both campus sizes.
for(const large of [false,true]){
  const {seed,sv,c}=findCompound('school',c=>!!c.large===large)
  const [ti,tj]=owner(sv,c), wb=new V3WindowBuilder(seed)
  const msg=wb.build(ti,tj,[],{needRays:false}).message
  const surfs=msg.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
  const wk=new Walker({...msg,surfaces:surfs})
  // Center of an unobstructed bay: school building offset plus gallery midpoint.
  const [wx,wz]=location(sv,c,large?2.625:2.75,large?-15.2+4.575:-6.6+4.175)
  const gx=wx-ti*36,gz=wz-tj*36,fy=wk.floor(gx,gz,Infinity)
  assert.ok(Number.isFinite(fy)&&Math.abs(fy-(c.padY+.24))<.08,`Seed ${seed} ${large?'large':'small'} school gallery lacks support: ${fy}`)
  const [rx,,rz]=wk.resolve(gx,gz,fy)
  assert.ok(Math.hypot(rx-gx,rz-gz)<.01,`Seed ${seed} school gallery collision push: ${Math.hypot(rx-gx,rz-gz)}`)
}

// Program-coherent commerce trades (3 distinct signs!), market purity, factory sign match & zero pairwise compound overlaps!
const workshopSigns=new Set(['workshop','locks','electric','radio','supply','civicGoods'])
let totalCoreCompounds=0
for(let sd=0;sd<24;sd++){
  const r=world(sd), sv=createSurvey(sd,r)
  const cs=compoundsInBounds(r,sv.home.seatU-180,sv.home.seatU+180,sv.home.seatV-120,sv.home.seatV+120)
  for(let i=0;i<cs.length;i++){
    const c=cs[i]
    const [dxQ,dzQ]=sv.frame.pointToDisplay(toQ(c.su),toQ(c.sv))
    if(Math.abs(fromQ(dxQ))<=54&&Math.abs(fromQ(dzQ))<=54)totalCoreCompounds++
    for(let j=i+1;j<cs.length;j++){
      const o=cs[j]
      assert.ok(!compoundsOverlap(c,o),`Seed ${sd} overlapping compounds: ${c.kind} ${c.id} & ${o.kind} ${o.id}`)
    }
    const sp=buildCompoundSpec(c)
    if(sp.kind==='commerce'){
      assert.equal(sp.shops.length,(c.w??19.8)>=22?3:2,`Unexpected shop count for ${c.w} m lot`)
      assert.equal(new Set(sp.shops.map(s=>s.sign)).size,sp.shops.length,`Seed ${sd} commerce duplicated signs: ${sp.shops.map(s=>s.sign)}`)
      if(sp.programId==='workshop'){
        for(const sh of sp.shops)assert.ok(workshopSigns.has(sh.sign),`Seed ${sd} 修理铺街 emitted incompatible sign '${sh.sign}'`)
      }
    }
    if(sp.kind==='market'){
      assert.ok(sp.plateId.startsWith('bazaar'),`Seed ${sd} market missing bazaar plate: ${sp.plateId}`)
      for(const sh of sp.shops){
        assert.notEqual(sh.sign,'hospitalClinic',`Seed ${sd} market emitted hospitalClinic!`)
        assert.notEqual(sh.sign,'marketSign',`Seed ${sd} market emitted conflicting secondary marketSign!`)
      }
    }
    if(sp.kind==='factory'){
      assert.equal(sp.displayName,'市第二棉纺织厂',`Factory displayName '${sp.displayName}' disagrees with 'cotton' plate!`)
    }
  }
}
assert.ok(totalCoreCompounds/24>=10,`Expected dense urban core (>=10 compounds per 108x108m), got ${(totalCoreCompounds/24).toFixed(1)}`)

// Exercise overlap detection at actual full county seats, including both
// adjacent rows. Intermediate sites can be rural and have no urban plan.
{
  const r=world(731),seen=new Set()
  const counties=[[0,0],[nextCounty(r,0,0,-1),0],[nextCounty(r,0,0,1),0],
    [nextCounty(r,0,-1,-1),-1],[nextCounty(r,0,-1,1),-1],
    [nextCounty(r,0,1,-1),1],[nextCounty(r,0,1,1),1]]
  let shiftedSites=0,shiftedValleys=0
  for(const [k,j] of counties){
    assert.ok(Number.isInteger(k),`Invalid county index on row ${j}`)
    assert.equal(settlementRank(r,k,j),'county',`Site ${k},${j} is not a county`)
    const key=`${k},${j}`
    assert.ok(!seen.has(key),`Duplicate county fixture ${key}`);seen.add(key)
    const u=siteU(r,k,j),du=Math.abs(u-k*BASIN_PITCH)
    const dv=Math.abs(valleyAxisV(r,j,u)-j*BASIN_PITCH)
    assert.ok(du<=SITE_U_REACH,`County ${key} exceeds site reach`)
    assert.ok(dv<=AXIS_REACH+1e-6,`County ${key} exceeds river-axis reach`)
    if(du>1)shiftedSites++
    if(dv>40)shiftedValleys++
    const cs=compoundsInBounds(r,...townSearchBounds(r,k,j))
    const countyId=countyPlan(r,k,j).id
    const own=cs.filter(c=>c.id.startsWith(`${countyId}/`))
    assert.ok(own.length>=10,`Expected compound fixtures in county ${key}; got ${own.length}`)
    for(let i=0;i<cs.length;i++)for(let n=i+1;n<cs.length;n++)
      assert.ok(!compoundsOverlap(cs[i],cs[n]),`County ${key} overlapping compounds: ${cs[i].id} & ${cs[n].id}`)
  }
  assert.ok(shiftedSites>0&&shiftedValleys>0,'Expected displaced regional sites and river axes')
}

// Grounded curb precision checks:
// (a) Seed 224 (0,1) junction cap near (2.806055, 37.333984) plunges well below actual 4.932 m moss!
{
  const t224=compileV3Tile(createSurvey(224,world(224)),0,1,true)
  const lx=2.806055-18, lz=37.333984-54
  const junction=roadAtDisplay(createSurvey(224,world(224)),2.806055,37.333984)
  assert.ok(junction.kind==='lane'&&junction.dist<=junction.halfW+.1,'Expected a lane at the curb regression fixture')
  let minCurbY=Infinity
  for(const m of t224.tile.meshes){
    if(m.detail)continue
    const d=m.data, idx=m.index
    for(let k=0;k<idx.length;k+=3){
      const ia=idx[k]*16, ib=idx[k+1]*16, ic=idx[k+2]*16
      if(Math.round(d[ia+11])!==M.stone||Math.abs(d[ia+4])>0.15)continue
      const mx=(d[ia]+d[ib]+d[ic])/3, mz=(d[ia+2]+d[ib+2]+d[ic+2])/3
      if(Math.hypot(mx-lx,mz-lz)<1.5)minCurbY=Math.min(minCurbY,d[ia+1],d[ib+1],d[ic+1])
    }
  }
  assert.ok(minCurbY<4.85,`Seed 224 (0,1) sidewalk junction cap floated above 4.932 m moss: minCurbY=${minCurbY}`)
}
// (b) Seed 731 (0,0) seam curb top vertex at x=+18 matches top-slab packed Float32 coordinates directly (< 1e-5 m)!
{
  const urban00=compileV3Tile(survey,0,0,true)
  const seam=roadAtDisplay(survey,36,2.799805)
  assert.ok(seam.kind==='lane'&&seam.dist<=seam.halfW+.1,'Expected a lane at the curb seam fixture')
  const topVerts=[]
  let seamCurbVerts=0
  for(const m of urban00.tile.meshes){
    if(m.detail)continue
    const d=m.data, idx=m.index
    for(let k=0;k<idx.length;k+=3){
      const ia=idx[k]*16, ib=idx[k+1]*16, ic=idx[k+2]*16
      if(Math.round(d[ia+11])!==M.stone||Math.abs(d[ia+4])<=0.85)continue
      for(const ii of [ia,ib,ic])topVerts.push([d[ii],d[ii+1],d[ii+2]])
    }
  }
  for(const m of urban00.tile.meshes){
    if(m.detail)continue
    const d=m.data, idx=m.index
    for(let k=0;k<idx.length;k+=3){
      const ia=idx[k]*16, ib=idx[k+1]*16, ic=idx[k+2]*16
      if(Math.round(d[ia+11])!==M.stone||Math.abs(d[ia+4])>0.15)continue
      const maxY=Math.max(d[ia+1],d[ib+1],d[ic+1])
      for(const ii of [ia,ib,ic]){
        if(Math.abs(d[ii+1]-maxY)<1e-4&&Math.abs(d[ii]-18)<0.01&&Math.abs(d[ii+2]-(2.799805-18))<1.0){
          seamCurbVerts++
          const matched=topVerts.some(([tx,ty,tz])=>Math.hypot(tx-d[ii],ty-d[ii+1],tz-d[ii+2])<1e-5)
          assert.ok(matched,`Seed 731 (0,0) packed Float32 curb/top seam mismatch at (${d[ii]},${d[ii+1]},${d[ii+2]})`)
        }
      }
    }
  }
  assert.ok(seamCurbVerts>0,'Expected curb seam vertex on Seed 731 (0,0) east border')
}
// (c) Check dense overhead conductors for duplicates and roadside moss for stray drains.
{
  // Search planned core tiles for a genuine dense conductor span.
  let wireTris=0, wireTile=null
  for(const [ti,tj] of [[-1,-1],[-1,0],[0,0],[0,-1],[1,0],[-2,0]]){
    const tW=compileV3Tile(survey,ti,tj,true), seenW=new Set()
    let count=0
    for(const m of tW.tile.meshes){
      const d=m.data, idx=m.index
      for(let k=0;k<idx.length;k+=3){
        const ia=idx[k]*16, ib=idx[k+1]*16, ic=idx[k+2]*16
        // wire() uses M.plain (-1) with dark conductor tint (r,g,b < 0.25) above 12.5 m!
        if(d[ia+1]>12.5&&d[ib+1]>12.5&&d[ic+1]>12.5&&Math.round(d[ia+11])===M.plain&&d[ia+8]<0.25&&d[ia+9]<0.25&&d[ia+10]<0.25){
          count++
          const key=[[d[ia],d[ia+1],d[ia+2]],[d[ib],d[ib+1],d[ib+2]],[d[ic],d[ic+1],d[ic+2]]]
            .map(p=>p.map(v=>Math.round(v*1000)).join(',')).sort().join('|')
          assert.equal(seenW.has(key),false,`Duplicate overhead conductor triangle in Seed 731 (${ti},${tj})!`)
          seenW.add(key)
        }
      }
    }
    if(count>=256){wireTris=count;wireTile=[ti,tj];break}
  }
  assert.ok(wireTile&&wireTris>=256,`Expected dense dark-tinted overhead conductor span, got ${wireTris}`)
  // Select an actual moss triangle beside a road; the old coordinate is now paving.
  let moss=null
  const mossTiles=[[-3,-4],[-4,-4],[-3,-3],[-4,-3],[-2,-4],[-6,6]]
  for(const street of townPlan(root,0,0).streets){
    for(let u=street.lo;u<=street.hi;u+=36){
      const f=streetFrame(root,0,u,street.v)
      for(const side of [-1,1]){
        const [x,z]=survey.frame.pointToDisplay(toQ(u+side*f.nx*(street.halfW+3.5)),toQ(f.v+side*f.nv*(street.halfW+3.5)))
        mossTiles.push([Math.floor(fromQ(x)/36),Math.floor(fromQ(z)/36)])
      }
    }
  }
  const seenMossTiles=new Set()
  for(const [ti,tj] of mossTiles){
    const key=`${ti},${tj}`
    if(seenMossTiles.has(key))continue
    seenMossTiles.add(key)
    const tile=compileV3Tile(survey,ti,tj,true).tile
    for(const m of tile.meshes){
      if(m.detail)continue
      const d=m.data,idx=m.index
      for(let k=0;k<idx.length;k+=3){
        const a=idx[k]*16,b=idx[k+1]*16,c=idx[k+2]*16
        if(Math.round(d[a+11])!==M.moss||d[a+5]<.8)continue
        const x=(d[a]+d[b]+d[c])/3,z=(d[a+2]+d[b+2]+d[c+2])/3
        if(Math.abs(x)>16.8||Math.abs(z)>16.8)continue
        const [u,v]=survey.frame.pointToSurvey(toQ(x+ti*36+18),toQ(z+tj*36+18))
        const rd=roadAt(root,fromQ(u),fromQ(v))
        if(rd.kind!=='none'&&rd.dist>rd.halfW+.4&&rd.dist<rd.halfW+5){moss={tile,x,z};break}
      }
      if(moss)break
    }
    if(moss)break
  }
  assert.ok(moss,'Expected an actual moss surface beside a road')
  for(const m of moss.tile.meshes){
    const d=m.data,idx=m.index
    for(let k=0;k<idx.length;k+=3){
      const ia=idx[k]*16
      assert.ok(!(Math.hypot(d[ia]-moss.x,d[ia+2]-moss.z)<1.0&&Math.round(d[ia+11])===M.iron),'Storm drain landed on roadside moss!')
    }
  }
}

const vertRayTop=(tile,lx,lz)=>{
  let bestY=-Infinity, bestMat=-99
  for(const m of tile.meshes){
    const d=m.data, idx=m.index
    for(let k=0;k<idx.length;k+=3){
      const ia=idx[k]*16, ib=idx[k+1]*16, ic=idx[k+2]*16
      const ax=d[ia], az=d[ia+2], bx=d[ib], bz=d[ib+2], cx=d[ic], cz=d[ic+2]
      const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az)
      if(Math.abs(det)<1e-8)continue
      const u=((lx-ax)*(cz-az)-(cx-ax)*(lz-az))/det
      const v=((bx-ax)*(lz-az)-(lx-ax)*(bz-az))/det
      if(u<-1e-5||v<-1e-5||u+v>1+1e-5)continue
      const y=d[ia+1]*(1-u-v)+d[ib+1]*u+d[ic+1]*v
      if(y>bestY){bestY=y;bestMat=Math.round(d[ia+11])}
    }
  }
  return {y:bestY,mat:bestMat}
}

// (d) Proxy building consistency (exact vertical raycast at actual factory roof + unique upper storefront facade!):
{
  let checkedFactory=0, checkedCommerce=0
  for(let sd=0;sd<24&&(!checkedFactory||!checkedCommerce);sd++){
    const r=world(sd), sv=createSurvey(sd,r)
    const cs=compoundsInBounds(r,sv.home.seatU-180,sv.home.seatU+180,sv.home.seatV-120,sv.home.seatV+120)
    for(const c of cs){
      const [dxQ,dzQ]=sv.frame.pointToDisplay(toQ(c.su),toQ(c.sv))
      const ti=Math.floor(dxQ/(36*1024)), tj=Math.floor(dzQ/(36*1024))
      const cxT=ti*36+18, czT=tj*36+18
      const [fx,fz]=displayFace(sv,c)
      if(c.kind==='factory'&&!checkedFactory){
        const pf=compileV3Tile(sv,ti,tj,false)
        const px=fromQ(dxQ)+fx*(-2.0)-cxT, pz=fromQ(dzQ)+fz*(-2.0)-czT
        const top=vertRayTop(pf.tile,px,pz)
        assert.equal(top.mat,M.roof,`Seed ${sd} proxy factory roof obscured by mat=${top.mat} at y=${top.y}`)
        checkedFactory++
      }
      if(c.kind==='commerce'&&!checkedCommerce){
        const pc=compileV3Tile(sv,ti,tj,false)
        // Check zero stone triangles above padY+3.0 across commerce upper storefront!
        let upperStone=0
        const px=fromQ(dxQ)+fx*(2.2)-cxT, pz=fromQ(dzQ)+fz*(2.2)-czT
        for(const m of pc.tile.meshes){
          const d=m.data, idx=m.index
          for(let k=0;k<idx.length;k+=3){
            const ia=idx[k]*16
            if(Math.round(d[ia+11])!==M.stone||Math.abs(d[ia+4])>0.2)continue
            if(d[ia+1]>c.padY+3.2&&Math.hypot(d[ia]-px,d[ia+2]-pz)<4.5)upperStone++
          }
        }
        assert.equal(upperStone,0,`Seed ${sd} proxy commerce had ${upperStone} duplicate upper stone wall tris`)
        checkedCommerce++
      }
    }
  }
  assert.ok(checkedFactory>0&&checkedCommerce>0)
}

// Regression guards for trunk clearance, curved-county factory parity, 2-storey hamlet proxy & signed urban paving!
{
  for(const sd of [2589,5797,4929]){
    const probe=trunkProbe(sd,true),{sv,ti,tj,lx,lz}=probe
    const [uq,vq]=sv.frame.pointToSurvey(toQ(lx+ti*36+18),toQ(lz+tj*36+18))
    const rd=roadAt(sv.root,fromQ(uq),fromQ(vq))
    assert.equal(rd.kind,'trunk',`Seed ${sd} clearance fixture is no longer on trunk`)
    assert.ok(rd.dist<rd.halfW,`Seed ${sd} clearance fixture is outside road`)
    const msg=new V3WindowBuilder(sd).build(ti,tj,[],{needRays:false}).message
    const surfs=msg.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
    const wk=new Walker({...msg,surfaces:surfs})
    const x=lx+18,z=lz+18,fy=wk.floor(x,z,Infinity)
    const [rx,,rz]=wk.resolve(x,z,fy)
    assert.ok(Math.hypot(rx-x,rz-z)<0.01,`Seed ${sd} trunk road obstructed by compound!`)
  }
  // Check the actual factory shell and chimney, in both campus sizes.
  for(const large of [false,true]){
    const {seed,sv,c}=findCompound('factory',c=>!!c.large===large)
    const [ti,tj]=owner(sv,c), tile=compileV3Tile(sv,ti,tj,false).tile
    const [x,z]=location(sv,c,large?22:21.2*.38,large?-14:-2-12.4*.28)
    const [cx,cz]=location(sv,c),[fx,fz]=displayFace(sv,c)
    const lx=x-(ti*36+18),lz=z-(tj*36+18)
    let redWall=0,chimney=0
    for(const m of tile.meshes){
      const d=m.data,idx=m.index
      for(let k=0;k<idx.length;k+=3){
        const a=idx[k]*16
        if(Math.round(d[a+11])!==M.redbrick)continue
        const dx=d[a]+ti*36+18-cx,dz=d[a+2]+tj*36+18-cz
        const localX=fz*dx-fx*dz,localZ=fx*dx+fz*dz
        if(Math.abs(localX)<(large?24.1:10.7)&&localZ>(large?-20.1:-8.3)&&localZ<(large?2.1:4.3)&&d[a+1]<c.padY+9)redWall++
        if(Math.hypot(d[a]-lx,d[a+2]-lz)<2&&d[a+1]>c.padY+10)chimney++
      }
    }
    assert.ok(redWall>0&&chimney>0,`Seed ${seed} ${large?'large':'small'} proxy factory missing redbrick shell or chimney`)
  }
  // An undeveloped stretch of the opposite river bank stays unpaved.
  const bankU=survey.home.seatU+240, bankV=valleyAxisV(root,0,bankU)-240
  const bank=watershedAt(root,bankU,bankV)
  assert.ok(bank.v<0&&bank.d>bank.halfW+18,'Expected a dry opposite-bank fixture')
  assert.equal(isUrbanPavedAt(root,bankU,bankV),false,'Undeveloped opposite bank received urban paving!')

  // Keep both historical stress tiles and the dense retail rows where
  // matching oblique lot cuts to the public surface costs extra triangles.
  for(const [sd,ti,tj] of [
    [249,0,1],[116,-1,5],
    [12345,-96,14],[0,-2,133],[2,-126,-5],[8931,-93,-5],
  ]){
    const pTris=compileV3Tile(createSurvey(sd,world(sd)),ti,tj,false).tile.meshes[0].index.length/3
    assert.ok(pTris<=3500,`Proxy (${sd}:${ti},${tj}) exceeded 3500 tris: ${pTris}`)
  }
  // A real small-factory front wall must survive area-prioritized reflection selection.
  {
    const {seed,sv,c}=findCompound('factory',c=>!c.large)
    const [ti,tj]=owner(sv,c),t=compileV3Tile(sv,ti,tj,true)
    const [x,z]=location(sv,c,7.1,-2+12.4*.5)
    const lx=x-(ti*36+18),lz=z-(tj*36+18), y=c.padY+3
    const b=t.rays.bounds
    let hit=false
    for(let p=0;p<t.rays.count;p++){
      if(((t.rays.words[p*16+7]&255)-3)!==M.redbrick)continue
      if(lx>=b[p*6]-.01&&lx<=b[p*6+3]+.01&&y>=b[p*6+1]-.01&&y<=b[p*6+4]+.01&&lz>=b[p*6+2]-.01&&lz<=b[p*6+5]+.01){hit=true;break}
    }
    assert.ok(hit,`Seed ${seed} factory front wall dropped from reflection rays`)
  }
  // Tall hamlet roofs must cover their proxy wall box at the actual cottage.
  {
    const {seed,sv,c}=findCompound('hamlet',c=>c.w>=18&&hamletCottageLayouts(c,buildCompoundSpec(c)).some(x=>x.tall))
    const ct=hamletCottageLayouts(c,buildCompoundSpec(c)).find(x=>x.tall)
    const [ti,tj]=owner(sv,c),t=compileV3Tile(sv,ti,tj,false)
    // Offset from the ridge and compose cottage yaw with compound orientation.
    const x=ct.cx+Math.cos(ct.cyaw)*ct.offset+Math.sin(ct.cyaw)*1.1
    const z=ct.cz-Math.sin(ct.cyaw)*ct.offset+Math.cos(ct.cyaw)*1.1
    const [wx,wz]=location(sv,c,x,z)
    const top=vertRayTop(t.tile,wx-(ti*36+18),wz-(tj*36+18))
    assert.equal(top.mat,M.roof,`Seed ${seed} tall hamlet proxy roof pierced by mat=${top.mat}`)
  }
  // Seed 25 (0,3) landmark 0 sightline approach (along actual eye->look vector) stays clear of utility poles!
  {
    const m25=new V3WindowBuilder(25).build(0,3,[],{needRays:false}).message
    const surfs=m25.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
    const wk=new Walker({...m25,surfaces:surfs})
    const [,at,look]=m25.landmarks[0]
    const dx=look[0]-at[0], dz=look[2]-at[2], len=Math.hypot(dx,dz)
    for(let d=0;d<=3.0;d+=0.25){
      const px=at[0]+(dx/len)*d, pz=at[2]+(dz/len)*d, fy=wk.floor(px,pz,Infinity)
      const [rx,,rz]=wk.resolve(px,pz,fy)
      assert.ok(Math.hypot(rx-px,rz-pz)<0.01,`Seed 25 (0,3) landmark approach blocked at d=${d}: push=${Math.hypot(rx-px,rz-pz)}`)
    }
  }
  // Diagonal cross-street centreline must agree with the road query and have
  // exactly one asphalt layer, with no sidewalk covering the carriageway.
  {
    let checked=0
    for(const seed of [0,1,42,731]){
      let found=false
      const r=world(seed),sv=createSurvey(seed,r),plan=townPlan(r,0,0)
      for(const cross of plan.crossings){
        if(cross.bridge||Math.abs(cross.endU-cross.u)<6)continue
        const va=streetV(r,0,cross.u,cross.from),vb=streetV(r,0,cross.endU,cross.to)
        const {ribbons}=roadRibbonsInBounds(r,Math.min(cross.u,cross.endU)-12,Math.max(cross.u,cross.endU)+12,Math.min(va,vb)-12,Math.max(va,vb)+12)
        const rib=ribbons.find(x=>x.id===cross.id&&x.axis==='cross')
        if(!rib)continue
        for(let n=0;n<rib.pts.length-1;n++){
          const a=rib.pts[n],b=rib.pts[n+1], mid=(rib.cross.vLo+rib.cross.vHi)*.5
          if(Math.abs((a.v+b.v)*.5-mid)>5)continue
          const expected=crossStation({u:cross.u,endU:cross.endU,vLo:rib.cross.vLo,vHi:rib.cross.vHi},a.v)
          assert.ok(Math.abs(a.u-expected.u)<1e-6&&Math.abs(a.u-cross.u)>1,`Seed ${seed} diagonal ribbon ignores planned endpoint`)
          const u=a.u+(b.u-a.u)*.37+a.nx*.21,v=a.v+(b.v-a.v)*.37+a.nv*.21
          const [xq,zq]=sv.frame.pointToDisplay(toQ(u),toQ(v)),x=fromQ(xq),z=fromQ(zq)
          const ti=Math.floor(x/36),tj=Math.floor(z/36),lx=x-(ti*36+18),lz=z-(tj*36+18)
          if(Math.abs(lx)>16||Math.abs(lz)>16)continue
          const rd=roadAt(r,u,v)
          assert.equal(rd.id,cross.id,`Seed ${seed} diagonal centre selects ${rd.id}`)
          assert.ok(rd.dist<.5,`Seed ${seed} diagonal centre is ${rd.dist} m from road query`)
          const tile=compileV3Tile(sv,ti,tj,true).tile
          let asphalt=0,stone=0
          for(const m of tile.meshes){
            if(m.detail)continue
            const d=m.data,idx=m.index
            for(let k=0;k<idx.length;k+=3){
              const i=idx[k]*16,j=idx[k+1]*16,l=idx[k+2]*16
              if(d[i+4]<.5)continue
              const det=(d[j]-d[i])*(d[l+2]-d[i+2])-(d[l]-d[i])*(d[j+2]-d[i+2])
              if(Math.abs(det)<1e-9)continue
              const p=((lx-d[i])*(d[l+2]-d[i+2])-(d[l]-d[i])*(lz-d[i+2]))/det
              const q=((d[j]-d[i])*(lz-d[i+2])-(lx-d[i])*(d[j+2]-d[i+2]))/det
              if(p>=-1e-5&&q>=-1e-5&&p+q<=1+1e-5){
                const mat=Math.round(d[i+11])
                if(mat===M.asphalt)asphalt++
                if(mat===M.stone)stone++
              }
            }
          }
          assert.equal(asphalt,1,`Seed ${seed} diagonal cross-street has ${asphalt} asphalt layers`)
          assert.equal(stone,0,`Seed ${seed} diagonal cross-street has ${stone} sidewalk layers`)
          found=true;checked++;break
        }
        if(found)break
      }
      assert.ok(found,`Seed ${seed} lacks a sampled diagonal cross-street`)
    }
    assert.equal(checked,4,'Expected diagonal cross-street samples across four seeds')
  }
  // Planned through junction: single asphalt layer, no sidewalk over the trunk.
  {
    const probe=trunkProbe(4929,true)
    const t4929=compileV3Tile(probe.sv,probe.ti,probe.tj,true)
    const {lx,lz}=probe
    let asph=0, stone=0
    for(const m of t4929.tile.meshes){
      if(m.detail)continue
      const d=m.data, idx=m.index
      for(let k=0;k<idx.length;k+=3){
        const a=idx[k]*16, b=idx[k+1]*16, c=idx[k+2]*16
        if(d[a+4]<0.5)continue
        const det=(d[b]-d[a])*(d[c+2]-d[a+2])-(d[c]-d[a])*(d[b+2]-d[a+2])
        if(Math.abs(det)<1e-9)continue
        const u=((lx-d[a])*(d[c+2]-d[a+2])-(d[c]-d[a])*(lz-d[a+2]))/det
        const v=((d[b]-d[a])*(lz-d[a+2])-(lx-d[a])*(d[b+2]-d[a+2]))/det
        if(u>=-1e-5&&v>=-1e-5&&u+v<=1+1e-5){
          const mat=Math.round(d[a+11])
          if(mat===M.asphalt)asph++
          if(mat===M.stone)stone++
        }
      }
    }
    assert.equal(asph,1,`Seed 4929 planned trunk crossing trunk centerline expected 1 asphalt layer, got ${asph}`)
    assert.equal(stone,0,`Seed 4929 planned trunk crossing sidewalk crossed trunk centerline: ${stone} stone hits`)
    // Also verify zero asphalt T-junctions across the shared road rail.
    const aTris=[]
    for(const m of t4929.tile.meshes){
      if(m.detail)continue
      const d=m.data, idx=m.index
      for(let k=0;k<idx.length;k+=3){
        const a=idx[k]*16, b=idx[k+1]*16, c=idx[k+2]*16
        if(Math.round(d[a+11])===M.asphalt)aTris.push([[d[a],d[a+1],d[a+2]],[d[b],d[b+1],d[b+2]],[d[c],d[c+1],d[c+2]]])
      }
    }
    const vMap=new Map()
    for(const tr of aTris)for(const p of tr)vMap.set(p.map(n=>Math.round(n*1024)).join(','),p)
    let tJuncs=0
    for(const tr of aTris)for(let e=0;e<3;e++){
      const p0=tr[e], p1=tr[(e+1)%3], dx=p1[0]-p0[0], dz=p1[2]-p0[2], l2=dx*dx+dz*dz
      if(l2<1e-6)continue
      for(const v of vMap.values()){
        const s=((v[0]-p0[0])*dx+(v[2]-p0[2])*dz)/l2
        if(s>0.002&&s<0.998&&Math.hypot(v[0]-(p0[0]+s*dx),v[2]-(p0[2]+s*dz))<0.005)tJuncs++
      }
    }
    assert.equal(tJuncs,0,`Seed 4929 planned trunk crossing had ${tJuncs} asphalt T-junctions!`)
  }
  // Planned T junction: the absent cross-street arm must not cover the trunk.
  {
    const probe=trunkProbe(731,false)
    const t6767=compileV3Tile(probe.sv,probe.ti,probe.tj,true)
    const {lx,lz}=probe
    let asph=0, stone=0
    for(const m of t6767.tile.meshes){
      if(m.detail)continue
      const d=m.data, idx=m.index
      for(let k=0;k<idx.length;k+=3){
        const a=idx[k]*16, b=idx[k+1]*16, c=idx[k+2]*16
        if(d[a+4]<0.5)continue
        const det=(d[b]-d[a])*(d[c+2]-d[a+2])-(d[c]-d[a])*(d[b+2]-d[a+2])
        if(Math.abs(det)<1e-9)continue
        const u=((lx-d[a])*(d[c+2]-d[a+2])-(d[c]-d[a])*(lz-d[a+2]))/det
        const v=((d[b]-d[a])*(lz-d[a+2])-(lx-d[a])*(d[b+2]-d[a+2]))/det
        if(u>=-1e-5&&v>=-1e-5&&u+v<=1+1e-5){
          const mat=Math.round(d[a+11])
          if(mat===M.asphalt)asph++
          if(mat===M.stone)stone++
        }
      }
    }
    assert.equal(asph,1,`Seed 731 T junction trunk expected 1 asphalt layer, got ${asph}`)
    assert.equal(stone,0,`Seed 731 T junction sidewalk crossed trunk: ${stone}`)
  }
}

console.log(`v3 Phase 3 Gate 2 (programs, streetlife & budgets) PASS — proxyPeak=${maxProxyTris}, fullPeak=${maxFullTris}, detailPeak=${(maxDetailB/1048576).toFixed(2)}MiB, urbanLights=${totalLights}, compounds=${checkedCompounds}`)
