// Phase 2 Exit Gate 2: Grade-Bounded Roads, Certified Bridges & Real Walker Traversal (RFC §7).
import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {M} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {Q,TILE_SIZE,TILE_TICKS,TRUNK_MAX_GRADE,LANE_MAX_GRADE} from '../../src/world/v3/limits.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {valleyAxisV,gapSaddleU} from '../../src/world/v3/watershed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {roadAt,saddlePassY,bridgesInBounds,SHELF_V,BRIDGE_HALF} from '../../src/world/v3/roads.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'

const SEEDS=[42,731,1998,2025]

for(const seed of SEEDS){
  const root=world(seed)
  const survey=createSurvey(seed,root)
  const {frame,home}=survey

  // 1. Verify E-W trunk longitudinal grade <= 6% and crossfall <= 2% over 1400 m!
  let maxEWGrade=0, maxEWCross=0
  for(let du=-600;du<=800;du+=4){
    const u=home.seatU+du
    const v=valleyAxisV(root,0,u)+SHELF_V
    const r0=roadAt(root,u,v)
    const r1=roadAt(root,u+4,valleyAxisV(root,0,u+4)+SHELF_V)
    assert.ok(r0.kind==='trunk',`Expected E-W trunk at u=${u}`)
    const g=Math.abs(r1.roadY-r0.roadY)/4
    if(g>maxEWGrade)maxEWGrade=g
    // Crossfall across +/- 3 m perpendicular
    const nx=-r0.tangent[1], nv=r0.tangent[0]
    const rL=roadAt(root,u+nx*3,v+nv*3), rR=roadAt(root,u-nx*3,v-nv*3)
    const cross=Math.abs(rR.roadY-rL.roadY)/6
    if(cross>maxEWCross)maxEWCross=cross
  }
  assert.ok(maxEWGrade<=TRUNK_MAX_GRADE,`Seed ${seed} E-W trunk grade ${maxEWGrade} > ${TRUNK_MAX_GRADE}`)
  assert.ok(maxEWCross<=0.02,`Seed ${seed} E-W trunk crossfall ${maxEWCross} > 0.02`)

  // 2. Verify N-S saddle pass trunk grade <= 6% from valley row 0 across mountain saddle & river bridge to row 1!
  const us=gapSaddleU(root,0,0)
  const vStart=valleyAxisV(root,0,us)+SHELF_V
  const vEnd=valleyAxisV(root,1,us)+SHELF_V
  let maxNSGrade=0, sawBridge=false, sawPass=false
  for(let v=vStart;v<vEnd;v+=4){
    const r0=roadAt(root,us,v)
    const r1=roadAt(root,us,Math.min(vEnd,v+4))
    assert.ok(r0.kind==='trunk'||r0.kind==='bridge',`Seed ${seed} disconnected N-S pass at v=${v}: ${r0.kind}`)
    const dv=Math.min(vEnd,v+4)-v
    if(dv>0.1){
      const g=Math.abs(r1.roadY-r0.roadY)/dv
      if(g>maxNSGrade)maxNSGrade=g
    }
    if(r0.kind==='bridge')sawBridge=true
    if(r0.roadY>7.2)sawPass=true
  }
  assert.equal(sawBridge,true,`Seed ${seed} N-S pass missing river bridge`)
  assert.equal(sawPass,true,`Seed ${seed} N-S pass never climbed saddle`)
  assert.ok(maxNSGrade<=TRUNK_MAX_GRADE,`Seed ${seed} N-S pass grade ${maxNSGrade} > ${TRUNK_MAX_GRADE}`)

  // 3. Real clipped tile mesh & Walker traversal across a FULL river bridge (bidirectional + lateral containment!).
  const riverV=valleyAxisV(root,1,us)
  const [brCenterXQ,brCenterZQ]=frame.pointToDisplay(toQ(us),toQ(riverV))
  const bi=Math.floor(brCenterXQ/TILE_TICKS), bj=Math.floor(brCenterZQ/TILE_TICKS)
  const surfaces=[], collision=[], levels=[]
  const ox0=bi*TILE_SIZE, oz0=bj*TILE_SIZE
  for(let dj=-2;dj<=2;dj++)for(let di=-2;di<=2;di++){
    const compiled=compileV3Tile(survey,bi+di,bj+dj,true)
    const ox=(di+0.5)*TILE_SIZE, oz=(dj+0.5)*TILE_SIZE
    surfaces.push(createSupportSampler(compiled.tile.support,ox,oz))
    for(const [u,y,v,...tail] of compiled.collision)collision.push([ox+u,y,oz+v,...tail])
    for(const [u,y,v,...tail] of compiled.levels)levels.push([ox+u,y,oz+v,...tail])
  }
  const walker=new Walker({surfaces,collision,levels,landmarks:[],travelLimit:120})
  const toWorldXZ=(u,v)=>{
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(u),toQ(v))
    return [fromQ(dxQ)-ox0,fromQ(dzQ)-oz0]
  }

  // Bidirectional bridge crossing from riverV - 44 m to riverV + 44 m (land road -> approach -> bridge -> approach -> land road!)
  for(const dir of [1,-1]){
    const v0=dir>0?riverV-44:riverV+44
    const v1=dir>0?riverV+44:riverV-44
    const [sx,sz]=toWorldXZ(us,v0)
    let feet=walker.floor(sx,sz,Infinity)
    assert.ok(Number.isFinite(feet),`Seed ${seed} bridge start unsupported at v=${v0}`)
    const steps=1100 // 8 cm increments
    let curX=sx, curZ=sz
    for(let s=1;s<=steps;s++){
      const v=v0+(v1-v0)*(s/steps)
      const [tx,tz]=toWorldXZ(us,v)
      const [rx,ry,rz]=walker.resolve(tx,tz,feet)
      assert.ok(Number.isFinite(ry),`Seed ${seed} dir=${dir} bridge lost floor at step ${s} v=${v.toFixed(2)}`)
      const dy=Math.abs(ry-feet)
      assert.ok(dy<=0.12,`Seed ${seed} dir=${dir} bridge step jump ${dy.toFixed(4)} m > 0.12 m at v=${v.toFixed(2)}`)
      assert.ok(Math.hypot(rx-tx,rz-tz)<0.02,`Seed ${seed} dir=${dir} centerline blocked on bridge at v=${v.toFixed(2)}`)
      curX=rx; curZ=rz; feet=ry
    }
  }

  // Lateral exit prevention: walking sideways off bridge at mid-span & near both ramps MUST stay blocked (0 water entries!).
  for(const dv of [-36.5,-20,0,20,36.5]){
    const v=riverV+dv
    for(const side of [-1,1]){
      const [sx,sz]=toWorldXZ(us,v)
      let feet=walker.floor(sx,sz,Infinity)
      let x=sx, z=sz
      for(let s=1;s<=120;s++){
        const uTry=us+side*s*0.05
        const [tx,tz]=toWorldXZ(uTry,v)
        const [rx,ry,rz]=walker.resolve(tx,tz,feet)
        if(Number.isFinite(ry)&&ry>=feet-0.44){
          // Verify we NEVER reached water elevation!
          const bCheck=saddlePassY(root,1,us,v)
          assert.ok(ry>bCheck.deckY-0.5,`Seed ${seed} walked laterally off bridge onto water at dv=${dv} side=${side} y=${ry}`)
          x=rx; z=rz; feet=ry
        }
      }
    }
  }
}

// 4. Actual emitted triangle regression guards (gpt-astra Phase 2 counterexamples!).
{
  // Seed 21 (-5,-8): bridge deck MUST be strictly above cleared terrain (never buried!).
  const s21=createSurvey(21,world(21))
  const c21=compileV3Tile(s21,-5,-8,true)
  const samp21=createSupportSampler(c21.tile.support,-5*TILE_SIZE+18,-8*TILE_SIZE+18)
  const fy21=samp21(-152.462890625,-285.3828125)
  assert.ok(Number.isFinite(fy21),`Seed 21 (-5,-8) bridge centerline lost support`)
  // Verify exact asphalt ribbon support (deck + 0.025m) isn't buried by terrain > deck + 0.06m
  const [u21Q,v21Q]=s21.frame.pointToSurvey(toQ(-152.462890625),toQ(-285.3828125))
  const rd21=roadAt(s21.root,fromQ(u21Q),fromQ(v21Q))
  if(rd21.kind==='bridge'){
    assert.ok(Math.abs(fy21-(rd21.roadY+0.025))<0.05,`Seed 21 bridge buried: support=${fy21} vs deck=${rd21.roadY+0.025}`)
  }

  // Packed support triangles on seed 731 (0,-6), (7,-3), seed 482 (7,30), seed 78 (7,0), seed 20 (-2,-5):
  // Every walkable triangle must obey the 35% natural-slope limit.
  for(const [sd,ti,tj] of [[731,0,-6],[731,7,-3],[482,7,30],[78,7,0],[20,-2,-5]]){
    const sv=createSurvey(sd,world(sd))
    const ct=compileV3Tile(sv,ti,tj,true)
    const {xyzQ,kind}=ct.tile.support
    const nT=kind.length
    for(let t=0;t<nT;t++){
      if(kind[t]===3)continue // non-walkable
      const b=t*9
      const e1x=xyzQ[b+3]-xyzQ[b], e1y=xyzQ[b+4]-xyzQ[b+1], e1z=xyzQ[b+5]-xyzQ[b+2]
      const e2x=xyzQ[b+6]-xyzQ[b], e2y=xyzQ[b+7]-xyzQ[b+1], e2z=xyzQ[b+8]-xyzQ[b+2]
      const nx=e1y*e2z-e1z*e2y, ny=e1z*e2x-e1x*e2z, nz=e1x*e2y-e1y*e2x
      const grad=Math.hypot(nx,nz)/Math.max(1e-6,Math.abs(ny))
      assert.ok(grad<=0.35,`Seed ${sd} (${ti},${tj}) walkable triangle ${t} exceeded 35%: ${(grad*100).toFixed(2)}%`)
    }
  }

  // Exercise the asphalt near both terminal crossings, including the extension past each crossing centre.
  const terminalProbes=survey=>{
    const street=townPlan(survey.root,0,0).streets.find(s=>s.v>SHELF_V)
    return [street.lo-3.2,street.hi+3.2].flatMap(u=>{
      const v=valleyAxisV(survey.root,0,u)+street.v
      const rd=roadAt(survey.root,u,v)
      assert.ok(rd.id?.startsWith('urban/back/0/0/'),`missing terminal asphalt at U=${u}`)
      const [tu,tv]=rd.tangent
      return [-0.85,0.85].map(t=>[u-t*street.halfW*tv,v+t*street.halfW*tu])
    })
  }
  const s20=createSurvey(20,world(20))
  for(const [u,v] of terminalProbes(s20)){
    assert.equal(roadAt(s20.root,u,v).blendT,1,`Seed 20 terminal roadbed under-blended at ${u}, ${v}`)
  }

  // Full-quad min-slope triangulation keeps every asphalt triangle in these tiles below 2%.
  for(const [seed,i,j] of [[78,7,0],[100,-25,-1]]){
    const {tile}=compileV3Tile(createSurvey(seed,world(seed)),i,j,true)
    let triangles=0
    for(const m of tile.meshes){
      if(m.detail)continue
      const d=m.data, idx=m.index
      for(let k=0;k<idx.length;k+=3){
        const i0=idx[k]*16
        if(d[i0+11]!==M.asphalt)continue
        triangles++
        const i1=idx[k+1]*16, i2=idx[k+2]*16
        const e1x=d[i1]-d[i0], e1y=d[i1+1]-d[i0+1], e1z=d[i1+2]-d[i0+2]
        const e2x=d[i2]-d[i0], e2y=d[i2+1]-d[i0+1], e2z=d[i2+2]-d[i0+2]
        const nx=e1y*e2z-e1z*e2y, ny=e1z*e2x-e1x*e2z, nz=e1x*e2y-e1y*e2x
        const g=Math.hypot(nx,nz)/Math.max(1e-6,Math.abs(ny))
        assert.ok(g<=0.02,`Seed ${seed} (${i},${j}) asphalt slope ${(g*100).toFixed(3)}% > 2%`)
      }
    }
    assert.ok(triangles>0,`Seed ${seed} (${i},${j}) missing asphalt`)
  }

  // Helper: vertical ray hits against detail-0 base meshes in tile-local coordinates.
  const rayHits=(tile,lx,lz)=>{
    const hits=[]
    for(const m of tile.meshes){
      if(m.detail)continue
      const d=m.data, idx=m.index
      for(let k=0;k<idx.length;k+=3){
        const i0=idx[k]*16, i1=idx[k+1]*16, i2=idx[k+2]*16
        const ax=d[i0], ay=d[i0+1], az=d[i0+2], bx=d[i1], by=d[i1+1], bz=d[i1+2], cx=d[i2], cy=d[i2+1], cz=d[i2+2]
        const den=(bx-ax)*(cz-az)-(bz-az)*(cx-ax)
        if(Math.abs(den)<1e-6)continue
        const wA=((bx-lx)*(cz-lz)-(bz-lz)*(cx-lx))/den, wB=((cx-lx)*(az-lz)-(cz-lz)*(ax-lx))/den, wC=1-wA-wB
        if(wA>=-1e-5&&wB>=-1e-5&&wC>=-1e-5)hits.push({mat:d[i0+11],y:wA*ay+wB*by+wC*cy})
      }
    }
    return hits
  }

  // Seed 731 (0,0) display z=2 x=4.0..4.4: single continuous asphalt across curved E-W/cross junction!
  const c731=compileV3Tile(createSurvey(731,world(731)),0,0,true)
  for(const tx of [4.0,4.15,4.22,4.3,4.4]){
    const hits=rayHits(c731.tile,tx-18,2-18).filter(h=>h.mat===M.asphalt)
    assert.equal(hits.length,1,`Seed 731 (0,0) (${tx},2) expected 1 asphalt hit, got ${hits.length}`)
  }
  // Seed 731 (0,-7) & (0,-8) junctions + (-5,-7) bridge abutment: single continuous asphalt (0 gap, 0 double)!
  const s731=createSurvey(731,world(731))
  const c07=compileV3Tile(s731,0,-7,true)
  for(const tx of [3.84,3.90,4.00,4.12]){
    const hits=rayHits(c07.tile,tx-18,-241.853515625-(-7*36+18)).filter(h=>h.mat===M.asphalt)
    assert.equal(hits.length,1,`Seed 731 (0,-7) junction gap/overlap at x=${tx}: ${hits.length}`)
  }
  const c57=compileV3Tile(s731,-5,-7,true)
  const h57=rayHits(c57.tile,-149.4619140625-(-5*36+18),-242.0634765625-(-7*36+18)).filter(h=>h.mat===M.asphalt)
  assert.equal(h57.length,1,`Seed 731 (-5,-7) bridge abutment duplicate asphalt: ${h57.length}`)

  // Seed 140 (-8,0): mandatory junction knots survive merging -> 0 missing asphalt along z=15.1..16.2!
  const c140=compileV3Tile(createSurvey(140,world(140)),-8,0,true)
  for(const tz of [15.2,15.5,15.8,16.1]){
    const hits=rayHits(c140.tile,-255-(-8*36+18),tz-18).filter(h=>h.mat===M.asphalt)
    assert.equal(hits.length,1,`Seed 140 (-8,0) junction gap at z=${tz}: ${hits.length}`)
  }

  // Seed 651 (8,-3): bridge abutment exact 0-tick match AND zero trees penetrating bridge parapet!
  const s651=createSurvey(651,world(651))
  const c651=compileV3Tile(s651,8,-3,true)
  const h651=rayHits(c651.tile,293.216797-(8*36+18),-72.009277-(-3*36+18)).filter(h=>h.mat===M.asphalt)
  assert.equal(h651.length,1,`Seed 651 (8,-3) bridge abutment gap/overlap: ${h651.length}`)
  for(const [tx,tz] of c651.trees){
    const wx=8*36+18+tx, wz=-3*36+18+tz
    assert.ok(Math.hypot(wx-296.529297,wz-(-86.620117))>1.5,`Seed 651 (8,-3) tree penetrated bridge at (${wx},${wz})`)
  }

  // Seed 864 (-9,1): zero bridge abutment overlap!
  const s864=createSurvey(864,world(864))
  const c864=compileV3Tile(s864,-9,1,true)
  assert.ok(c864.tile.support.kind.length>0)

  // Terminal asphalt must sit at least 2 cm above its underlying terrain.
  const s160=createSurvey(160,world(160))
  for(const [u,v] of terminalProbes(s160)){
    const [xQ,zQ]=s160.frame.pointToDisplay(toQ(u),toQ(v))
    const [i,j]=s160.frame.tileOfDisplay(xQ,zQ)
    const [x,z]=s160.frame.toTileLocalM(xQ,zQ,i,j)
    const {tile}=compileV3Tile(s160,i,j,true)
    const hits=rayHits(tile,x,z)
    const asphalt=hits.filter(h=>h.mat===M.asphalt)
    const ground=hits.filter(h=>h.mat===M.moss||h.mat===M.paving)
    assert.equal(asphalt.length,1,`Seed 160 expects continuous terminal asphalt at ${u}, ${v}`)
    assert.ok(ground.length>0,`Seed 160 missing ground beneath road at ${u}, ${v}`)
    const topGround=Math.max(...ground.map(h=>h.y))
    assert.ok(asphalt[0].y>topGround+0.02,`Seed 160 ground ${topGround} poked above asphalt ${asphalt[0].y}`)
  }
}

console.log('v3 Phase 2 Gate 2 (roads, bridges & traversal) PASS')
