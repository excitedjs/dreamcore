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
import {COMPOUNDS,compoundsInBounds,isUrbanPavedAt} from '../../src/world/v3/zoning.js'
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
    const zLoc=(c.kind==='estate'||c.kind==='park'||c.kind==='school')?Math.min(6.0,c.d*0.5-3.2):c.kind==='cinema'?10.2:c.kind==='commerce'?7.4:4.5
    const px=dx+fx*zLoc, pz=dz+fz*zLoc
    const fy=wk.floor(px,pz,Infinity)
    assert.ok(Number.isFinite(fy)&&fy>=c.padY-0.02&&fy<=c.padY+0.55,`Seed ${sd} ${c.kind} terrace foot sink: padY=${c.padY} vs fy=${fy}`)
    const gZ=c.kind==='estate'?(c.d*0.5-1.2):c.kind==='school'?11.8:c.kind==='cinema'?9.2:c.kind==='hospital'?5.2:c.kind==='civicShop'?4.8:c.kind==='commerce'?7.8:6.0
    const gx=dx+fx*gZ, gz=dz+fz*gZ
    const gfy=wk.floor(gx,gz,Infinity)
    const [grx,,grz]=wk.resolve(gx,gz,gfy)
    assert.ok(Math.hypot(grx-gx,grz-gz)<=0.05,`Seed ${sd} ${c.kind} gate/threshold blocked: disp=${Math.hypot(grx-gx,grz-gz)}`)
  }
}
assert.ok(checkedCompounds>=40,`Dense urban layout expected >=40 checked interior compounds across 5 seeds, got ${checkedCompounds}`)

// Dynamic school teaching gallery check: gallery stays completely clear of collision!
{
  let checkedGallery=0
  for(let sd=0;sd<24&&!checkedGallery;sd++){
    const r=world(sd), sv=createSurvey(sd,r)
    const cs=compoundsInBounds(r,sv.home.seatU-180,sv.home.seatU+180,sv.home.seatV-120,sv.home.seatV+120)
    const sc=cs.find(c=>c.kind==='school')
    if(!sc)continue
    const [dxQ,dzQ]=sv.frame.pointToDisplay(toQ(sc.su),toQ(sc.sv))
    const ti=Math.floor(dxQ/(36*1024)), tj=Math.floor(dzQ/(36*1024))
    const wb=new V3WindowBuilder(sd)
    const msg=wb.build(ti,tj,[],{needRays:false}).message
    const surfs=[]
    for(const b of msg.blocks)if(b.tile?.support)surfs.push(createSupportSampler(b.tile.support,b.x,b.z))
    const wk=new Walker({...msg,surfaces:surfs})
    const [fx,fz]=sv.frame.vecToDisplay(sc.faceU,sc.faceV)
    const gx=fromQ(dxQ)+fx*(-6.6+4.2)-ti*36, gz=fromQ(dzQ)+fz*(-6.6+4.2)-tj*36
    const fy=wk.floor(gx,gz,Infinity)
    const [rx,,rz]=wk.resolve(gx,gz,fy)
    assert.ok(Math.hypot(rx-gx,rz-gz)<0.01,`Seed ${sd} school gallery collision push: ${Math.hypot(rx-gx,rz-gz)}`)
    checkedGallery++
  }
  assert.ok(checkedGallery>0)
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
      assert.ok(!(Math.abs(c.su-o.su)<(c.w+o.w)*0.5&&Math.abs(c.sv-o.sv)<(c.d+o.d)*0.5),`Seed ${sd} overlapping compounds: ${c.kind} & ${o.kind}`)
    }
    const sp=buildCompoundSpec(c)
    if(sp.kind==='commerce'){
      assert.equal(sp.shops.length,2,`Expected 2 tight storefronts per 20 m Dongfeng commerce lot`)
      assert.equal(new Set(sp.shops.map(s=>s.sign)).size,2,`Seed ${sd} commerce duplicated signs: ${sp.shops.map(s=>s.sign)}`)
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
      const [fx,fz]=sv.frame.vecToDisplay(c.faceU,c.faceV)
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
  for(const [sd,ti,tj,wx,wz] of [[2589,5,1,206.1582,50.1543],[5797,-6,-1,-195.6846,-27.6785],[4929,1,-4,54.8799,-117.7871]]){
    const msg=new V3WindowBuilder(sd).build(ti,tj,[],{needRays:false}).message
    const surfs=msg.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
    const wk=new Walker({...msg,surfaces:surfs})
    const lx=wx-ti*36, lz=wz-tj*36, fy=wk.floor(lx,lz,Infinity)
    const [rx,,rz]=wk.resolve(lx,lz,fy)
    assert.ok(Math.hypot(rx-lx,rz-lz)<0.01,`Seed ${sd} trunk road obstructed by compound!`)
  }
  // Seed 44 (34,-25) proxy MUST emit the visible factory redbrick + chimney matching window collision!
  const p44=compileV3Tile(createSurvey(44,world(44)),34,-25,false).tile.meshes[0]
  let red44=0
  for(let k=0;k<p44.index.length;k+=3)if(Math.round(p44.data[p44.index[k]*16+11])===M.redbrick)red44++
  assert.ok(red44>0,'Seed 44 (34,-25) proxy missed visible factory!')
  // Seed 731 (-7,-2) opposite river bank MUST NOT receive urban paving!
  const [u731,v731]=survey.frame.pointToSurvey((-7*36+18)*1024,(-2*36+18)*1024)
  assert.equal(isUrbanPavedAt(root,fromQ(u731),fromQ(v731)),false,'Opposite river bank received unintended urban paving!')

  // Worst-case 2-market+2-park proxy tiles stay strictly <= 3500 tris (RFC §6.4)!
  for(const [sd,ti,tj] of [[249,0,1],[116,-1,5]]){
    const pTris=compileV3Tile(createSurvey(sd,world(sd)),ti,tj,false).tile.meshes[0].index.length/3
    assert.ok(pTris<=3500,`Proxy (${sd}:${ti},${tj}) exceeded 3500 tris: ${pTris}`)
  }
  // Seed 4845 (0,-3) area-prioritized structural reflections preserve the -25.18 brick wall!
  {
    const t4845=compileV3Tile(createSurvey(4845,world(4845)),0,-3,true)
    const b=t4845.rays.bounds
    let bestZ=-Infinity
    for(let p=0;p<t4845.rays.count;p++){
      if(20.7>=b[p*6]&&20.7<=b[p*6+3]&&6>=b[p*6+1]&&6<=b[p*6+4]&&b[p*6+5]<-23.5&&b[p*6+5]>bestZ)bestZ=b[p*6+5]
    }
    assert.ok(bestZ>-25.5,`Seed 4845 (0,-3) structural brick wall dropped from rays: bestZ=${bestZ}`)
  }
  // Seed 1 (-1,3) double-cottage proxy roof covers stone box completely (bit-exact RNG eaves)!
  {
    const p1=compileV3Tile(createSurvey(1,world(1)),-1,3,false)
    const top=vertRayTop(p1.tile,-31.966337-(-1*36+18),134.760023-(3*36+18))
    assert.equal(top.mat,M.roof,`Seed 1 (-1,3) hamlet proxy roof pierced by mat=${top.mat}`)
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
  // Seed 4929 (1,-4) back-street saddle trunk junction: single asphalt layer, zero sidewalk over trunk!
  {
    const t4929=compileV3Tile(createSurvey(4929,world(4929)),1,-4,true)
    const lx=38.335938-(1*36+18), lz=-117.787109-(-4*36+18)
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
    assert.equal(asph,1,`Seed 4929 (1,-4) trunk centerline expected 1 asphalt layer, got ${asph}`)
    assert.equal(stone,0,`Seed 4929 (1,-4) sidewalk crossed trunk centerline: ${stone} stone hits`)
    // Also verify ZERO asphalt T-junctions across the shared saddle-trunk x back-street rail!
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
    assert.equal(tJuncs,0,`Seed 4929 (1,-4) back-street saddle junction had ${tJuncs} asphalt T-junctions!`)
  }
  // Seed 6767 (-1,3) suppressed cross-street: single asphalt layer, zero curb over trunk!
  {
    const t6767=compileV3Tile(createSurvey(6767,world(6767)),-1,3,true)
    const lx=-25.502930-(-1*36+18), lz=141.989258-(3*36+18)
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
    assert.equal(asph,1,`Seed 6767 (-1,3) trunk expected 1 asphalt layer, got ${asph}`)
    assert.equal(stone,0,`Seed 6767 (-1,3) sidewalk crossed trunk: ${stone}`)
  }
}

console.log(`v3 Phase 3 Gate 2 (programs, streetlife & budgets) PASS — proxyPeak=${maxProxyTris}, fullPeak=${maxFullTris}, detailPeak=${(maxDetailB/1048576).toFixed(2)}MiB, urbanLights=${totalLights}, compounds=${checkedCompounds}`)
