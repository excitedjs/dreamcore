// Phase 3 Exit Gate 2: Whole-Compound Programmes, Rotations, Budgets & Dongfeng Streetlife (RFC §7).
import assert from 'node:assert/strict'
import {begin,finish,M} from '../../src/world/geometry.js'
import {Walker} from '../../src/simulation/navigation.js'
import {world,child} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {compileV3Tile,V3WindowBuilder} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'
import {emitCommerceCompound} from '../../src/world/v3/programs/commerce.js'
import {emitCivicCompound} from '../../src/world/v3/programs/civic.js'
import {COMPOUNDS,compoundsInBounds} from '../../src/world/v3/zoning.js'
import {plateUV} from '../../src/world/plates.js'

const root=world(731)
const survey=createSurvey(731,root)

// 1. Assemble ALL 10 compound kinds in BOTH full and proxy LOD across all 4 rotations!
for(const kind of COMPOUNDS){
  const cNode=child(child(survey.home.node,'district',1,0),'compound',kind,0)
  const comp={
    id:cNode.id,node:cNode,kind,cohort:3,countyName:survey.home.name,
    su:survey.home.seatU,sv:survey.home.seatV,padY:4.2,w:22.4,d:20.4,floors:4,faceU:0,faceV:1,
  }
  const spec=buildCompoundSpec(comp)
  // Verify sign plate consistency: if plateId is a plates.js slot, it MUST exist!
  if(spec.plateId&&spec.kind!=='commerce'&&spec.kind!=='factory'){
    assert.ok(plateUV[spec.plateId],`Compound ${kind} plateId '${spec.plateId}' missing from plates.js!`)
  }
  for(const rot of [0,1,2,3]){
    const yaw=rot*Math.PI*0.5
    for(const proxy of [false,true]){
      begin({diagnostics:false})
      if(kind==='estate')emitEstateCompound(0,0,comp,spec,yaw,proxy)
      else if(kind==='commerce'||kind==='market'||kind==='civicShop')emitCommerceCompound(0,0,comp,spec,yaw,proxy)
      else emitCivicCompound(0,0,comp,spec,yaw,proxy)
      const built=finish()
      const tris=built.meshes.reduce((s,m)=>s+m.index.length/3,0)
      assert.ok(tris>0,`Compound ${kind} rot=${rot} proxy=${proxy} emitted 0 triangles`)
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
for(const [seed,i,j] of budgetTiles){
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
let checkedCompounds=0
for(const sd of [4,16,42,51,731]){
  const wb=new V3WindowBuilder(sd)
  const msg=wb.build(0,0,[],{needRays:false}).message
  const surfs=[]
  for(const b of msg.blocks)if(b.tile?.support)surfs.push(createSupportSampler(b.tile.support,b.x,b.z))
  const wk=new Walker({...msg,surfaces:surfs})
  const sv=wb.survey
  const cs=compoundsInBounds(sv.root,sv.home.seatU-140,sv.home.seatU+140,sv.home.seatV-140,sv.home.seatV+140)
  for(const c of cs){
    const [dxQ,dzQ]=sv.frame.pointToDisplay(toQ(c.su),toQ(c.sv))
    const dx=fromQ(dxQ), dz=fromQ(dzQ)
    const ta=Math.floor(dx/36), tb=Math.floor(dz/36)
    if(ta<-1||ta>1||tb<-1||tb>1)continue // strictly interior full-ring compounds
    checkedCompounds++
    const [fx,fz]=sv.frame.vecToDisplay(c.faceU,c.faceV)
    const zLoc=(c.kind==='estate'||c.kind==='park'||c.kind==='school')?6.0:c.kind==='cinema'?10.2:4.5
    const px=dx+fx*zLoc, pz=dz+fz*zLoc
    const fy=wk.floor(px,pz,Infinity)
    assert.ok(Number.isFinite(fy)&&fy>=c.padY-0.02&&fy<=c.padY+0.55,`Seed ${sd} ${c.kind} terrace foot sink: padY=${c.padY} vs fy=${fy}`)
    const gZ=c.kind==='estate'?8.8:c.kind==='school'?11.8:c.kind==='cinema'?9.2:c.kind==='hospital'?5.2:c.kind==='civicShop'?4.8:6.0
    const gx=dx+fx*gZ, gz=dz+fz*gZ
    const gfy=wk.floor(gx,gz,Infinity)
    const [grx,,grz]=wk.resolve(gx,gz,gfy)
    assert.ok(Math.hypot(grx-gx,grz-gz)<=0.05,`Seed ${sd} ${c.kind} gate/threshold blocked: disp=${Math.hypot(grx-gx,grz-gz)}`)
  }
}
assert.ok(checkedCompounds>=15,`Compound verification loop checked too few compounds: ${checkedCompounds}`)

// Seed 51 (2,-2) school teaching gallery stays completely clear of collision!
{
  const wb51=new V3WindowBuilder(51)
  const msg51=wb51.build(2,-2,[],{needRays:false}).message
  const s51=[]
  for(const b of msg51.blocks)if(b.tile?.support)s51.push(createSupportSampler(b.tile.support,b.x,b.z))
  const wk51=new Walker({...msg51,surfaces:s51})
  const gx=83.8-72, gz=-53.743945+72
  const fy51=wk51.floor(gx,gz,Infinity)
  const [rx51,,rz51]=wk51.resolve(gx,gz,fy51)
  assert.ok(Math.hypot(rx51-gx,rz51-gz)<0.01,`Seed 51 school gallery collision push: ${Math.hypot(rx51-gx,rz51-gz)}`)
}

// Program-coherent commerce trades, market purity & factory sign match (zero 'bikes' 存车处 in 修理铺街!)
const workshopSigns=new Set(['workshop','locks','electric','radio','supply','civicGoods'])
for(let sd=0;sd<24;sd++){
  const r=world(sd), sv=createSurvey(sd,r)
  for(const c of compoundsInBounds(r,sv.home.seatU-180,sv.home.seatU+180,sv.home.seatV-90,sv.home.seatV+90)){
    const sp=buildCompoundSpec(c)
    if(sp.kind==='commerce'){
      assert.notEqual(sp.shops[0].sign,sp.shops[1].sign,`Seed ${sd} commerce duplicated sign '${sp.shops[0].sign}'`)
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

// Grounded curb precision checks:
// (a) Seed 224 (0,1) junction cap near (2.806055, 37.333984) plunges well below actual 4.932 m moss!
{
  const t224=compileV3Tile(createSurvey(224,world(224)),0,1,true)
  const lx=2.806055-18, lz=37.333984-54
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
// (c) Streetlife: Seed 731 (-1,0) check ALL actual dark-tinted M.plain (-1) overhead conductor triangles (exact count & 0 dupes!)
// & Seed 731 (1,-3) zero drains on bare moss!
{
  const tW=compileV3Tile(survey,-1,0,true)
  const seenW=new Set()
  let wireTris=0
  for(const m of tW.tile.meshes){
    const d=m.data, idx=m.index
    for(let k=0;k<idx.length;k+=3){
      const ia=idx[k]*16, ib=idx[k+1]*16, ic=idx[k+2]*16
      // wire() uses M.plain (-1) with dark conductor tint (r,g,b < 0.25) above 12.5 m!
      if(d[ia+1]>12.5&&d[ib+1]>12.5&&d[ic+1]>12.5&&Math.round(d[ia+11])===M.plain&&d[ia+8]<0.25&&d[ia+9]<0.25&&d[ia+10]<0.25){
        wireTris++
        const key=[[d[ia],d[ia+1],d[ia+2]],[d[ib],d[ib+1],d[ib+2]],[d[ic],d[ic+1],d[ic+2]]]
          .map(p=>p.map(v=>Math.round(v*1000)).join(',')).sort().join('|')
        assert.equal(seenW.has(key),false,'Duplicate overhead conductor triangle in Seed 731 (-1,0)!')
        seenW.add(key)
      }
    }
  }
  assert.ok(wireTris>=256,`Expected real dark-tinted overhead conductor triangles in Seed 731 (-1,0), got ${wireTris}`)
  const tD=compileV3Tile(survey,1,-3,true)
  const lx=51.802734-54, lz=-98.933594-(-90)
  for(const m of tD.tile.meshes){
    const d=m.data, idx=m.index
    for(let k=0;k<idx.length;k+=3){
      const ia=idx[k]*16
      assert.ok(!(Math.hypot(d[ia]-lx,d[ia+2]-lz)<1.0&&Math.round(d[ia+11])===M.iron),'Storm drain landed on bare moss in Seed 731 (1,-3)!')
    }
  }
}

console.log(`v3 Phase 3 Gate 2 (programs, streetlife & budgets) PASS — proxyPeak=${maxProxyTris}, fullPeak=${maxFullTris}, detailPeak=${(maxDetailB/1048576).toFixed(2)}MiB, urbanLights=${totalLights}, compounds=${checkedCompounds}`)
