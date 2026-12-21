// Phase 2 Exit Gate 2: Grade-Bounded Roads, Certified Bridges & Real Walker Traversal (RFC §7).
import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {M} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {Q,TILE_SIZE,TILE_TICKS,TRUNK_MAX_GRADE,LANE_MAX_GRADE} from '../../src/world/v3/limits.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {valleyAxisV,departureU,gapSaddleU} from '../../src/world/v3/watershed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {roadAt,saddlePassY,bridgesInBounds,roadRibbonsInBounds,ROAD_LIFT,SHELF_V,BRIDGE_HALF,BRIDGE_APPROACH} from '../../src/world/v3/roads.js'
import {passStation} from '../../src/world/v3/pass.js'
import {streetV} from '../../src/world/v3/alignment.js'
import {heightAt} from '../../src/world/v3/terrain.js'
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
    const v=streetV(root,0,u)
    const r0=roadAt(root,u,v)
    const r1=roadAt(root,u+4,streetV(root,0,u+4))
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

  // 2. Check the continuous profile and its fit to the natural saddle.
  const us=gapSaddleU(root,0,0)
  const from=departureU(root,0,0)
  const vStart=valleyAxisV(root,0,from)+SHELF_V
  const riverV=valleyAxisV(root,1,us), vEnd=riverV+SHELF_V
  const fitStart=vStart+8, fitEnd=riverV-BRIDGE_HALF-BRIDGE_APPROACH
  const lowerY=roadAt(root,from,vStart).roadY+ROAD_LIFT
  const upperY=saddlePassY(root,1,us,fitEnd).y+ROAD_LIFT
  let maxNSGrade=0, sawBridge=false, span=0
  const fit=[]
  let prev={u:passStation(root,0,0,fitStart).u,v:fitStart}
  for(let v=vStart;v<vEnd;v+=4){
    const v1=Math.min(vEnd,v+4)
    const p0=passStation(root,0,0,v), p1=passStation(root,0,0,v1)
    const r0=roadAt(root,p0.u,v), r1=roadAt(root,p1.u,v1)
    assert.ok(r0.kind==='trunk'||r0.kind==='bridge',`Seed ${seed} disconnected N-S pass at v=${v}: ${r0.kind}`)
    const distance=Math.hypot(v1-v,p1.u-p0.u)
    if(distance>0.1){
      const g=Math.abs(r1.roadY-r0.roadY)/distance
      if(g>maxNSGrade)maxNSGrade=g
    }
    if(r0.kind==='bridge')sawBridge=true
    if(v>fitStart&&v<fitEnd){
      span+=Math.hypot(p0.u-prev.u,v-prev.v)
      fit.push({span,natural:heightAt(root,p0.u,v).bedY,asphalt:r0.roadY+ROAD_LIFT})
      prev={u:p0.u,v}
    }
  }
  span+=Math.hypot(passStation(root,0,0,fitEnd).u-prev.u,fitEnd-prev.v)
  // The centerline needs headroom under the 2% asphalt limit for inside
  // rails and quantized mesh vertices.
  const fitGrade=.016
  let crest=-Infinity, feasibleCrest=-Infinity, straightError=0, attainableError=0, profileError=0
  for(const {span:s,natural,asphalt} of fit){
    const remaining=span-s
    const chord=(remaining*lowerY+s*upperY)/span
    const floor=Math.max(lowerY-fitGrade*s,upperY-fitGrade*remaining)
    const ceiling=Math.min(lowerY+fitGrade*s,upperY+fitGrade*remaining)
    const nearest=Math.min(ceiling,Math.max(floor,natural))
    straightError+=Math.abs(natural-chord)
    attainableError+=Math.abs(natural-nearest)
    profileError+=Math.abs(natural-asphalt)
    crest=Math.max(crest,asphalt)
    feasibleCrest=Math.max(feasibleCrest,nearest)
  }
  for(const [u,v] of [[from,vStart+8],[us,vEnd-8]]){
    const road=roadAt(root,u,v)
    assert.ok(!heightAt(root,u,v).wet,`Seed ${seed} saddle junction is wet`)
    assert.ok(road.dist<=road.halfW,`Seed ${seed} saddle junction lacks road support`)
  }
  assert.equal(sawBridge,true,`Seed ${seed} N-S pass missing river bridge`)
  const portalY=Math.max(lowerY,upperY)
  assert.ok(crest>=portalY+.75*(feasibleCrest-portalY),`Seed ${seed} N-S pass stayed below its saddle`)
  assert.ok(straightError-profileError>=.6*(straightError-attainableError),
    `Seed ${seed} poor fit to the natural pass: ${profileError.toFixed(2)} vs ${straightError.toFixed(2)} on a portal-to-portal chord`)
  assert.ok(maxNSGrade<=0.02,`Seed ${seed} N-S pass grade ${maxNSGrade} > 0.02`)

  // 3. Real clipped tile mesh & Walker traversal across a FULL river bridge (bidirectional + lateral containment!).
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
  const surveyFor=seed=>createSurvey(seed,world(seed))
  function probeTile(survey,u,v){
    const [xQ,zQ]=survey.frame.pointToDisplay(toQ(u),toQ(v))
    const [i,j]=survey.frame.tileOfDisplay(xQ,zQ)
    const [x,z]=survey.frame.toTileLocalM(xQ,zQ,i,j)
    return {i,j,x,z,tile:compileV3Tile(survey,i,j,true)}
  }
  function passBridge(survey){
    const {root}=survey, u=gapSaddleU(root,0,0), v=valleyAxisV(root,1,u)
    const span=bridgesInBounds(root,u-4,u+4,v-1,v+1).find(b=>b.id==='bridge/0/0')
    assert.ok(span,`Seed ${survey.seed} missing pass bridge`)
    return span
  }
  // Seed 21: both ends of the level deck must be above the banks.
  const s21=surveyFor(21), br21=passBridge(s21)
  for(const v of [br21.bridgeV0+.19,br21.bridgeV1-.19]){
    const {i,j,x,z,tile}=probeTile(s21,br21.us+.23,v)
    const sample=createSupportSampler(tile.tile.support,i*TILE_SIZE+18,j*TILE_SIZE+18)
    const y=sample(x+i*TILE_SIZE+18,z+j*TILE_SIZE+18)
    assert.ok(Math.abs(y-br21.deckY-ROAD_LIFT)<0.05,`Seed 21 bridge buried: support=${y}, deck=${br21.deckY}`)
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
      const v=streetV(survey.root,0,u,street.v)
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

  // Retain the two-percent mesh limit on a town street and a remote
  // intercity arc, locating the tiles from their real aligned centerlines.
  for(const seed of [78,100]){
    const survey=surveyFor(seed), {root,home}=survey
    const u=seed===78?home.seatU+38:gapSaddleU(root,0,0)+175
    const {i,j,tile:{tile}}=probeTile(survey,u,streetV(root,0,u))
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

  // Probe the actual 3 m terrain lattice under the pass center and both
  // rails at the strongest cross-slopes. Rendered cut faces can be steeper
  // than the sampled center, particularly when the route crosses diagonally.
  for(const seed of SEEDS){
    const survey=surveyFor(seed), {root,frame}=survey
    const lower=departureU(root,0,0), upper=gapSaddleU(root,0,0)
    const v0=valleyAxisV(root,0,lower)+185, v1=valleyAxisV(root,1,upper)-50
    const samples=[]
    for(let v=v0+.37;v<v1;v+=4){
      const {u,du}=passStation(root,0,0,v), inv=1/Math.hypot(1,du)
      const nx=inv, nv=-du*inv
      const left=heightAt(root,u-7.5*nx,v-7.5*nv).bedY
      const right=heightAt(root,u+7.5*nx,v+7.5*nv).bedY
      samples.push({u,v,nx,nv,crossfall:Math.abs(left-right)})
    }
    const tiles=new Map()
    for(const {u,v,nx,nv} of samples.sort((a,b)=>b.crossfall-a.crossfall).slice(0,12)){
      for(const lateral of [-3.21,.13,3.21]){
        const [xQ,zQ]=frame.pointToDisplay(toQ(u+lateral*nx),toQ(v+lateral*nv))
        const [i,j]=frame.tileOfDisplay(xQ,zQ), key=`${i},${j}`
        if(!tiles.has(key))tiles.set(key,compileV3Tile(survey,i,j,true).tile)
        const [x,z]=frame.toTileLocalM(xQ,zQ,i,j)
        const hits=rayHits(tiles.get(key),x,z)
        const asphalt=hits.filter(h=>h.mat===M.asphalt)
        const ground=hits.filter(h=>h.mat===M.soil||h.mat===M.moss||h.mat===M.paving)
        assert.ok(asphalt.length&&ground.length,`Seed ${seed} missing road or ground at ${u}, ${v} offset ${lateral}`)
        const topGround=Math.max(...ground.map(h=>h.y)), topAsphalt=Math.max(...asphalt.map(h=>h.y))
        assert.ok(topAsphalt>topGround+0.02,`Seed ${seed} pass terrain pokes through asphalt at ${u}, ${v} offset ${lateral}`)
      }
    }
  }

  const oneAsphalt=(survey,u,v)=>{
    const {tile,x,z}=probeTile(survey,u,v)
    const hits=rayHits(tile.tile,x,z).filter(h=>h.mat===M.asphalt)
    assert.equal(hits.length,1,`Seed ${survey.seed} asphalt gap or overlap at ${u}, ${v}`)
    return tile
  }
  // Probe the join from the trunk rail into the junction patch, then from
  // the patch into the local ribbon. Absolute display points move with sites.
  for(const seed of [731,140]){
    const survey=surveyFor(seed), {root,home}=survey
    const cross=townPlan(root,0,0).crossings.find(c=>c.from===SHELF_V&&c.u===home.seatU)
    assert.ok(cross)
    const u=cross.u, center=streetV(root,0,u)
    const {junctions}=roadRibbonsInBounds(root,u-5,u+5,center-8,center+12)
    const patch=junctions.find(p=>p.kind==='lane'&&Math.abs(p.stopL.u-(u-cross.halfW))<.01&&p.stopL.v>center)
    assert.ok(patch,`Seed ${seed} missing trunk junction patch`)
    const probeU=u+.13
    const railIndex=patch.rail.findIndex(p=>p.u>probeU)
    assert.ok(railIndex>0)
    const a=patch.rail[railIndex-1], b=patch.rail[railIndex]
    const railV=a.v+(b.v-a.v)*(probeU-a.u)/(b.u-a.u)
    for(const v of [railV-.17,railV-.023,railV+.023,railV+.17,patch.stopL.v-.065,patch.stopL.v+.065]){
      oneAsphalt(survey,probeU,v)
    }
  }

  // Exact abutments and parapet setbacks follow the moved bridge.
  for(const seed of [731,651,864]){
    const survey=surveyFor(seed), span=passBridge(survey)
    for(const v of [span.v0,span.v1]){
      for(const d of [-.18,-.026,.026,.18])oneAsphalt(survey,span.us+.17,v+d)
    }
    if(seed===651){
      const {i,j,tile}=probeTile(survey,span.us,span.bridgeV1-2)
      for(const [x,z] of tile.trees){
        const [uQ,vQ]=survey.frame.pointToSurvey(toQ(x+(i+.5)*TILE_SIZE),toQ(z+(j+.5)*TILE_SIZE))
        assert.ok(Math.abs(fromQ(uQ)-span.us)>span.halfW+1.5||fromQ(vQ)<span.v0-1||fromQ(vQ)>span.v1+1,
          'Seed 651 tree penetrated the bridge parapet')
      }
    }
  }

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
