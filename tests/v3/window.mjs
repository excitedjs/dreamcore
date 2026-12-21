// Phase 2 Exit Gate 3: Streaming V3WindowBuilder, Warm Reuse, Structured Transfer & Walker Seam Walk (RFC §7).
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Walker} from '../../src/simulation/navigation.js'
import {V3WindowBuilder,compileV3Tile} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {sectorAt,compoundsInBounds} from '../../src/world/v3/zoning.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {streetV} from '../../src/world/v3/alignment.js'
import {valleyAxisV} from '../../src/world/v3/watershed.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {roadAt} from '../../src/world/v3/roads.js'
import {toQ,fromQ,createFrame} from '../../src/world/v3/frame.js'
import {begin,finish,local,at} from '../../src/world/geometry.js'

// Search the planned town itself, rather than assuming a fixed region grid or
// a fixed distance from the river to the county seat.
function townCompounds(sv,k=sv.home.k,j=sv.home.j){
  const {root}=sv, plan=townPlan(root,k,j)
  let uMin=Infinity,uMax=-Infinity,vMin=Infinity,vMax=-Infinity
  for(const street of plan.streets){
    uMin=Math.min(uMin,street.lo);uMax=Math.max(uMax,street.hi)
    for(let u=street.lo;u<street.hi;u+=6){
      const v=streetV(root,j,u,street.v)
      vMin=Math.min(vMin,v);vMax=Math.max(vMax,v)
    }
    const v=streetV(root,j,street.hi,street.v)
    vMin=Math.min(vMin,v);vMax=Math.max(vMax,v)
  }
  return compoundsInBounds(root,uMin-64,uMax+64,vMin-64,vMax+64)
}

// Match the emitter: snap the survey centre to ticks, turn the facing vector
// into yaw, then use local +Z for the front and local +X for the right.
function compoundFrame(sv,c,sd=sv.seed){
  const [dxQ,dzQ]=sv.frame.pointToDisplay(toQ(c.su),toQ(c.sv))
  let dx=fromQ(dxQ),dz=fromQ(dzQ)
  // Shared courts restore sub-tick survey offsets so adjoining rotated pads
  // meet exactly; tile ownership still uses the snapped centre above.
  if(c.court){
    const [x,z]=sv.frame.vecToDisplay(c.su-fromQ(toQ(c.su)),c.sv-fromQ(toQ(c.sv)))
    dx+=x;dz+=z
  }
  const [faceX,faceZ]=sv.frame.vecToDisplay(c.faceU??0,c.faceV??1)
  const length=Math.hypot(faceX,faceZ)
  assert.ok(Number.isFinite(length)&&length>0,`invalid compound facing: ${c.id}`)
  const fx=faceX/length,fz=faceZ/length,rx=fz,rz=-fx
  const ti=Math.floor(dxQ/(36*1024)),tj=Math.floor(dzQ/(36*1024))
  const toWorld=(x,z)=>[dx+rx*x+fx*z,dz+rz*x+fz*z]
  return {sd,sv,c,dx,dz,fx,fz,rx,rz,ti,tj,toWorld}
}

// Exercise arbitrary angles in every display orientation even before zoning
// happens to place a particular institution on an angled plot.
for(let turn=0;turn<4;turn++)for(const yaw of [-2.2,-.47,.31,1.8]){
  const sv={seed:0,frame:createFrame(toQ(43.17),toQ(-71.25),turn)}
  const c={id:'frame-fixture',su:101.12345,sv:-219.87654,faceU:Math.sin(yaw),faceV:Math.cos(yaw)}
  const f=compoundFrame(sv,c),angle=Math.atan2(f.fx,f.fz)
  begin({diagnostics:false})
  const expected=local(f.dx,0,f.dz,angle,()=>at(7.25,0,-11.5))
  finish()
  const actual=f.toWorld(7.25,-11.5)
  assert.ok(Math.hypot(actual[0]-expected[0],actual[1]-expected[2])<1e-10,
    `compound frame differs from emitted geometry for turn=${turn}, yaw=${yaw}`)
}

function hashMessage(msg){
  const h=createHash('sha256')
  h.update(String(msg.seed)+'|'+msg.gen+'|'+msg.a+'|'+msg.b)
  for(const b of msg.blocks){
    h.update(b.key+':'+b.x+':'+b.z)
    if(b.tile){
      for(const m of b.tile.meshes){
        h.update(new Uint8Array(m.data.buffer,m.data.byteOffset,m.data.byteLength))
        h.update(new Uint8Array(m.index.buffer,m.index.byteOffset,m.index.byteLength))
      }
      if(b.tile.support){
        h.update(new Uint8Array(b.tile.support.xyzQ.buffer))
        h.update(new Uint8Array(b.tile.support.heights.buffer))
      }
    }
  }
  for(const k of Object.keys(msg.fields).sort()){
    const v=msg.fields[k]
    h.update(k); h.update(new Uint8Array(v.buffer,v.byteOffset,v.byteLength))
  }
  h.update(JSON.stringify(msg.landmarks))
  return h.digest('hex')
}

const builder=new V3WindowBuilder(731)

// 1. Cold build at (0, 0): 144 unique addresses (16 full + 128 single-mesh proxies).
const cold0=builder.build(0,0,[],{needRays:true})
const msg0=cold0.message
assert.equal(msg0.gen,'v3')
assert.equal(msg0.blocks.length,144)
const keys0=new Set(msg0.blocks.map(b=>b.key))
assert.equal(keys0.size,144,'Duplicate block keys in window')
let fullCount=0, proxyCount=0
for(const b of msg0.blocks){
  assert.ok(b.tile,'Cold build must populate every tile')
  if(b.key.startsWith('near/')){
    fullCount++
    assert.ok(b.tile.support,'Full tile missing packed support')
    assert.ok(b.tile.heights,'Full tile missing heights raster')
  }else{
    proxyCount++
    assert.equal(b.tile.meshes.length,1,`Proxy ${b.key} must have exactly 1 merged mesh, got ${b.tile.meshes.length}`)
    assert.equal(b.tile.meshes[0].detail,0,`Proxy ${b.key} mesh must be detail 0`)
    assert.equal(b.tile.support,null,`Proxy ${b.key} must not carry support`)
  }
}
assert.equal(fullCount,16)
assert.equal(proxyCount,128)
assert.ok(msg0.landmarks.length>=1,'Window must provide at least one dry landmark')
assert.ok(msg0.rays&&msg0.rays.data.byteLength>0,'Eager ray tree missing')

// Check transfer list has zero duplicate ArrayBuffers and survives real structuredClone({transfer})!
const tSet=new Set(cold0.transfers)
assert.equal(tSet.size,cold0.transfers.length,'Duplicate ArrayBuffer in transfer list!')
const eagerRayBytes=new Uint8Array(msg0.rays.data.buffer.slice(0))
const cloned=structuredClone(msg0,{transfer:cold0.transfers})
assert.equal(cloned.blocks.length,144)

// 2. Deferred buildRays(0, 0) produces byte-identical ray tree to eager build!
const defRays=builder.buildRays(0,0)
assert.deepEqual(new Uint8Array(defRays.message.rays.data.buffer),eagerRayBytes,'Deferred rays differ from eager rays!')

// 3. Warm stationary rebuild: ZERO tiles rebuilt!
const resident0=[...keys0]
const warm0=builder.build(0,0,resident0,{needRays:false})
let rebuiltStationary=0
for(const b of warm0.message.blocks)if(b.tile)rebuiltStationary++
assert.equal(rebuiltStationary,0,`Warm stationary move rebuilt ${rebuiltStationary} tiles`)

// 4. Axial move (0,0) -> (1,0): 12 full tiles survive, 4 promote from proxy!
const axial=builder.build(1,0,resident0,{needRays:false})
let axialFullSurvive=0, axialFullBuilt=0
for(const b of axial.message.blocks){
  if(b.key.startsWith('near/')){
    if(b.tile)axialFullBuilt++
    else axialFullSurvive++
  }
}
assert.equal(axialFullSurvive,12,`Axial move should preserve 12 full tiles, got ${axialFullSurvive}`)
assert.equal(axialFullBuilt,4,`Axial move should build 4 full tiles, got ${axialFullBuilt}`)

// 5. Diagonal move (0,0) -> (1,1): 9 full tiles survive, 7 promote from proxy!
const diag=builder.build(1,1,resident0,{needRays:false})
let diagFullSurvive=0, diagFullBuilt=0
for(const b of diag.message.blocks){
  if(b.key.startsWith('near/')){
    if(b.tile)diagFullBuilt++
    else diagFullSurvive++
  }
}
assert.equal(diagFullSurvive,9,`Diagonal move should preserve 9 full tiles, got ${diagFullSurvive}`)
assert.equal(diagFullBuilt,7,`Diagonal move should build 7 full tiles, got ${diagFullBuilt}`)

// 6. Cold vs warm full determinism equality at (1, 0)!
const coldBuilder=new V3WindowBuilder(731)
const cold10=coldBuilder.build(1,0,[],{needRays:false}).message
const warmBuilder=new V3WindowBuilder(731)
warmBuilder.build(0,0,[],{needRays:false})
const warm10=warmBuilder.build(1,0,[],{needRays:false}).message
assert.equal(hashMessage(cold10),hashMessage(warm10),'Cold vs warm window hash mismatch at (1,0)!')

// 7. Attach transferred exact support samplers to real Walker and walk across tile seams (x=0, z=0)!
const surfaces=[]
for(const b of cloned.blocks){
  if(b.tile?.support)surfaces.push(createSupportSampler(b.tile.support,b.x,b.z))
}
assert.equal(surfaces.length,16)
const walker=new Walker({...cloned,surfaces})
walker.go(0)
assert.ok(Number.isFinite(walker.floorY),'Spawn landmark floor not finite!')
// Walk 40 m along the E-W road crossing tile boundaries smoothly!
let curX=walker.x, curZ=walker.z, feet=walker.floorY
const [dx,dz]=builder.survey.frame.vecToDisplay(1,0)
for(let step=1;step<=400;step++){
  const nx=curX+dx*0.09, nz=curZ+dz*0.09
  const [rx,ry,rz]=walker.resolve(nx,nz,feet)
  assert.ok(Number.isFinite(ry),`Lost support walking from spawn at step ${step}`)
  assert.ok(Math.abs(ry-feet)<=0.12,`Height jump ${Math.abs(ry-feet)} > 0.12 m at step ${step}`)
  curX=rx; curZ=rz; feet=ry
}

// 8. Regression checks for all gpt-astra Phase 2 blockers!
{
  // (a) Seed 731 (-3,-8) fallback landmark MUST stand on finite walkable support (never underwater!).
  const w731=new V3WindowBuilder(731)
  const mWater=w731.build(-3,-8,[],{needRays:false}).message
  const sWater=[]
  for(const b of mWater.blocks)if(b.tile?.support)sWater.push(createSupportSampler(b.tile.support,b.x,b.z))
  const wkWater=new Walker({...mWater,surfaces:sWater})
  for(const [name,eye] of mWater.landmarks){
    const fy=wkWater.floor(eye[0],eye[2],Infinity)
    assert.ok(Number.isFinite(fy),`Landmark ${name} at (-3,-8) has non-finite floor ${fy}`)
  }

  // (b) Seed 731 (-2,-2) lamp power must be realistic (never RGB hex 16,766,878!)
  const sv731=createSurvey(731,world(731))
  const tHome=compileV3Tile(sv731,-2,-2,true)
  for(const l of tHome.lights){
    assert.ok(l[3]>0&&l[3]<20,`Invalid lamp power in (-2,-2): ${l[3]}`)
  }

  // (c) Seed 731 (-3,-7) ground36 matches exact createSupportSampler at metre centers!
  const t37=compileV3Tile(sv731,-3,-7,true)
  const s37=createSupportSampler(t37.tile.support,0,0)
  for(let lz=0;lz<36;lz++)for(let lx=0;lx<36;lx++){
    const ex=s37(-17.5+lx,-17.5+lz)
    if(Number.isFinite(ex)){
      assert.ok(Math.abs(t37.ground36[lz*36+lx]-ex)<1e-4,`ground36 mismatch at (${lx},${lz}): ${t37.ground36[lz*36+lx]} vs ${ex}`)
    }
  }

  // (d) Dynamic paired full/proxy Walker equivalence, exact Moller-Trumbore proxy raycast vs Walker checks,
  // full-detail school dais/plinth/terrace-perimeter support & proxy-overhang collision equivalence!
  const mkWalker=msg=>{
    const surfs=[]
    for(const b of msg.blocks)if(b.tile?.support)surfs.push(createSupportSampler(b.tile.support,b.x,b.z))
    return new Walker({...msg,surfaces:surfs})
  }
  const rayHitWall=(msg,ox,oy,oz,dx,dz,maxD)=>{
    let best=Infinity
    const eps=1e-7
    for(const b of msg.blocks){
      if(!b.tile)continue
      for(const m of b.tile.meshes){
        const d=m.data, idx=m.index
        for(let k=0;k<idx.length;k+=3){
          const ia=idx[k]*16, ib=idx[k+1]*16, ic=idx[k+2]*16
          if(Math.abs(d[ia+4])>0.35)continue
          const ax=b.x+d[ia], ay=d[ia+1], az=b.z+d[ia+2]
          const e1x=(b.x+d[ib])-ax, e1y=d[ib+1]-ay, e1z=(b.z+d[ib+2])-az
          const e2x=(b.x+d[ic])-ax, e2y=d[ic+1]-ay, e2z=(b.z+d[ic+2])-az
          const hx=-dz*e2y, hy=dz*e2x-dx*e2z, hz=dx*e2y
          const a=e1x*hx+e1y*hy+e1z*hz
          if(Math.abs(a)<eps)continue
          const f=1/a
          const sx=ox-ax, sy=oy-ay, sz=oz-az
          const u=f*(sx*hx+sy*hy+sz*hz)
          if(u<-1e-5||u>1+1e-5)continue
          const qx=sy*e1z-sz*e1y, qy=sz*e1x-sx*e1z, qz=sx*e1y-sy*e1x
          const v=f*(dx*qx+dz*qz)
          if(v<-1e-5||u+v>1+1e-5)continue
          const t=f*(e2x*qx+e2y*qy+e2z*qz)
          if(t>0.01&&t<maxD&&t<best)best=t
        }
      }
    }
    return best
  }
  const w1=new V3WindowBuilder(1)
  const m1=w1.build(0,0,[],{needRays:false}).message
  assert.ok(m1.roads.length>0,'Seed 1 window (0,0) must emit road descriptors!')

  // Keep the tested point inside the active support ring while the compound's
  // owning tile is a proxy; large pads may reach well beyond their center tile.
  const proxyShiftAt=(ti,tj,wx,wz,limit=69)=>{
    const candidates=[]
    for(let a=ti-3;a<=ti+3;a++)for(let b=tj-3;b<=tj+3;b++){
      if(ti-a>=-2&&ti-a<2&&tj-b>=-2&&tj-b<2)continue
      const distance=Math.max(Math.abs(wx-a*36),Math.abs(wz-b*36))
      if(distance<=limit)candidates.push({a,b,distance})
    }
    candidates.sort((a,b)=>a.distance-b.distance||a.a-b.a||a.b-b.b)
    return candidates.length?[candidates[0].a,candidates[0].b]:null
  }

  // Locate an actual compound and derive its display-space frame from the plan.
  const findCompound=(kind,accept=()=>true,sites=[[0,0]])=>{
    let fallback=null
    for(const [dk,dj] of sites)for(let sd=0;sd<48;sd++){
      const r=world(sd), sv=createSurvey(sd,r)
      const cs=townCompounds(sv,sv.home.k+dk,sv.home.j+dj)
      for(const c of cs){
        if(c.kind!==kind)continue
        const match=compoundFrame(sv,c,sd)
        if(!accept(c,match))continue
        if(Math.abs(match.fx)>1e-6&&Math.abs(match.fz)>1e-6)return match
        fallback??=match
      }
    }
    if(fallback)return fallback
    throw new Error(`No compound of kind ${kind} found`)
  }

  // (1) Full-detail school support: upper flag dais (+0.38), school plinth outer rim (+0.24), & terrace perimeter (+0.00)!
  {
    const pierContact=sc=>sc.toWorld(2.35,(sc.c.large?21.8:11.8)+.48)
    for(const sc of [false,true].map(large=>findCompound('school',(c,m)=>{
      if(!!c.large!==large)return false
      const [x,z]=pierContact(m)
      return !large||!!proxyShiftAt(m.ti,m.tj,x,z)
    }))){
      const wb=new V3WindowBuilder(sc.sd)
      const msg=wb.build(sc.ti,sc.tj,[],{needRays:false}).message
      const wk=mkWalker(msg)
      const ox=sc.ti*36, oz=sc.tj*36
      const probe=(lx,lz,expOff,label)=>{
        const [wx,wz]=sc.toWorld(lx,lz)
        const fy=wk.floor(wx-ox,wz-oz,Infinity)
        assert.ok(Math.abs(fy-(sc.c.padY+expOff))<0.02,`School ${label} mismatch: got ${fy} expected ${sc.c.padY+expOff}`)
      }
      probe(0,sc.c.large?-8.2:-0.4,0.38,'upper flag dais')
      probe(0,sc.c.large?-15.2+5.65:-6.6+5.25,0.24,'plinth outer rim')
      probe(sc.c.w*0.5+0.10,0,0.00,'terrace perimeter')
      // Approach the pier from the street. Starting at the centre of a
      // square collider ties its exit directions and makes rebasing roundoff
      // select different depenetration axes.
      const [gx,gz]=pierContact(sc)
      const shift=proxyShiftAt(sc.ti,sc.tj,gx,gz)
      // If a compact gate never overhangs a full tile, still verify its
      // proxy pier against the full-detail collider at the actual local gate.
      if(!shift){
        assert.ok(!sc.c.large)
        const fF=wk.floor(gx-ox,gz-oz,Infinity)
        const [fx,,fz]=wk.resolve(gx-ox,gz-oz,fF)
        assert.ok(Number.isFinite(fF)&&Math.hypot(fx-(gx-ox),fz-(gz-oz))>.05,
          'Compact school gate pier must block the full-detail Walker')
        const pa=sc.ti-3,pb=sc.tj
        const mProxy=wb.build(pa,pb,[],{needRays:false}).message
        assert.ok(mProxy.blocks.some(b=>b.key===`far/${sc.ti}/${sc.tj}`&&b.tile),
          'Compact school gate must render in a proxy tile')
        const [sx,sz]=sc.toWorld(2.35,11.8+1.5)
        const hit=rayHitWall(mProxy,sx-pa*36,sc.c.padY+1.5,sz-pb*36,-sc.fx,-sc.fz,3)
        assert.ok(hit>1&&hit<2,`Compact school proxy gate pier missing at t=${hit}`)
        continue
      }
      const [pa,pb]=shift
      const mProxy=wb.build(pa,pb,[],{needRays:false}).message
      const wkP=mkWalker(mProxy)
      const fF=wk.floor(gx-ox,gz-oz,Infinity), fP=wkP.floor(gx-pa*36,gz-pb*36,Infinity)
      assert.ok(Math.abs(fF-fP)<0.02,`Paired school full/proxy floor mismatch: full=${fF} proxy=${fP}`)
      const [fx,,fz]=wk.resolve(gx-ox,gz-oz,fF)
      const [px,,pz]=wkP.resolve(gx-pa*36,gz-pb*36,fP)
      const fullPush=Math.hypot(fx-(gx-ox),fz-(gz-oz))
      const delta=Math.hypot(fx+ox-(px+pa*36),fz+oz-(pz+pb*36))
      assert.ok(fullPush>.05&&delta<1e-6,
        `School gate pier collision differs for ${sc.c.id}: full push=${fullPush}, endpoint delta=${delta}`)
    }
  }

  // (2) A neighboring town can supply a cinema whose landing overhangs its
  // owner tile far enough for the paired full/proxy Walker probes.
  {
    const cm=findCompound('cinema',(c,m)=>{
      const [x,z]=m.toWorld(0,8.4)
      return !!proxyShiftAt(m.ti,m.tj,x,z)
    },[[0,0],[0,-1],[0,1],[-1,0],[1,0]])
    const [lx,lz]=cm.toWorld(0,8.4),[pa,pb]=proxyShiftAt(cm.ti,cm.tj,lx,lz)
    const wb=new V3WindowBuilder(cm.sd)
    const wkF=mkWalker(wb.build(cm.ti,cm.tj,[],{needRays:false}).message)
    const wkP=mkWalker(wb.build(pa,pb,[],{needRays:false}).message)
    const yF=wkF.floor(lx-cm.ti*36,lz-cm.tj*36,Infinity)
    const yP=wkP.floor(lx-pa*36,lz-pb*36,Infinity)
    assert.ok(Math.abs(yF-yP)<0.02,`Cinema proxy landing Y mismatch: full=${yF} proxy=${yP}`)
    const [px,,pz]=wkP.resolve(lx-pa*36,lz-pb*36,yP)
    assert.ok(Math.hypot(px-(lx-pa*36),pz-(lz-pb*36))<0.02,'Cinema proxy landing pushed Walker!')
  }

  // (3) Test both estate gate models. A pier hit proves the ray actually
  // crosses emitted gate geometry before the center opening is checked.
  {
    for(const es of [findCompound('estate',c=>!c.court),findCompound('estate',c=>!!c.court?.gate)]){
      const gateZ=es.c.d*.5-(es.c.court?.gate ? .17 : 1.55)
      const [gateX,gateWorldZ]=es.toWorld(0,gateZ)
      const gateTi=Math.floor(gateX/36),gateTj=Math.floor(gateWorldZ/36)
      const pa=gateTi-3,pb=gateTj
      const mProxy=new V3WindowBuilder(es.sd).build(pa,pb,[],{needRays:false}).message
      assert.ok(mProxy.blocks.some(b=>b.key===`far/${gateTi}/${gateTj}`&&b.tile),
        'Estate gate geometry must be in a proxy tile')
      const ox=pa*36, oz=pb*36, fy=es.c.padY+(es.c.court?.gate ? .012 : 0)
      assert.ok(Number.isFinite(fy),'Estate gate pad elevation must be finite')
      const rayAt=x=>{
        const [wx,wz]=es.toWorld(x,gateZ+1.5)
        return rayHitWall(mProxy,wx-ox,fy+1.5,wz-oz,-es.fx,-es.fz,3.0)
      }
      const hitPier=rayAt(es.c.court?2.17:2.25)
      assert.ok(Number.isFinite(hitPier),`Proxy estate gate pier missing: ${es.c.id}`)
      const hitGate=rayAt(0)
      assert.equal(hitGate,Infinity,`Proxy estate gate center visually blocked at t=${hitGate}`)
    }
  }

  // (4) Park pavilion full-detail collision agrees with the same bench
  // rendered in a proxy tile, including at an angled compound.
  {
    const pk=findCompound('park')
    const [sx,sz]=pk.toWorld(3.2,-1.8)
    const benchTi=Math.floor(sx/36),benchTj=Math.floor(sz/36)
    const pa=benchTi-3,pb=benchTj
    const wb=new V3WindowBuilder(pk.sd)
    const wkF=mkWalker(wb.build(pk.ti,pk.tj,[],{needRays:false}).message)
    const mProxy=wb.build(pa,pb,[],{needRays:false}).message
    assert.ok(mProxy.blocks.some(b=>b.key===`far/${benchTi}/${benchTj}`&&b.tile),
      'Park bench must be rendered in a proxy tile')
    let x=sx-pk.ti*36,z=sz-pk.tj*36
    const x0=x,z0=z,y0=wkF.floor(x,z,Infinity)
    assert.ok(Number.isFinite(y0),'Park bench must have full-tile support')
    for(let i=0;i<25;i++){
      const fy=wkF.floor(x,z,Infinity)
      const res=wkF.resolve(x-pk.rx*.08,z-pk.rz*.08,fy)
      x=res[0];z=res[2]
    }
    const walked=Math.hypot(x-x0,z-z0)
    const hit=rayHitWall(mProxy,sx-pa*36,y0+.7,sz-pb*36,-pk.rx,-pk.rz,2.2)
    assert.ok(Number.isFinite(hit)&&Math.abs((hit-walked)-.26)<.12,
      `Proxy park pavilion bench stop (${walked}) disagreed with raycast (${hit})`)
  }

  // (e) Seed 69 county seat sector is NOT wilderness + industrial compounds exist across seeds!
  const r69=world(69), s69=createSurvey(69,r69)
  const sec69=sectorAt(r69,s69.home.seatU,s69.home.seatV)
  assert.notEqual(sec69.sector,'wilderness','Seed 69 home county seat misclassified as wilderness!')
  let indCount=0
  for(let sd=0;sd<24;sd++){
    const r=world(sd), sv=createSurvey(sd,r)
    const comps=townCompounds(sv)
    for(const c of comps)if(c.kind==='factory')indCount++
  }
  assert.ok(indCount>0,'Expected industrial factory compounds across 24-seed census')
  // (f) Find wet and dry points on the current river in one tile. Classify
  // independently using all four 3 m terrain-grid corners, away from roads;
  // this remains valid when regional sites move the valley alignment.
  {
    const points=new Map(),{root,home,frame}=sv731
    let pair=null
    for(let du=-179.63;du<=180&&!pair;du+=9){
      const u=home.seatU+du,axis=valleyAxisV(root,home.j,u)
      for(let dv=-25;dv<=25;dv+=.75){
        const v=axis+dv,rd=roadAt(root,u,v)
        if(rd.kind!=='none'&&(rd.isBridge||rd.blendT>0||rd.dist<rd.halfW+4))continue
        const [x,z]=frame.pointToDisplay(toQ(u),toQ(v)).map(fromQ)
        const ti=Math.floor(x/36),tj=Math.floor(z/36)
        const tx=x-ti*36,tz=z-tj*36
        if(tx<.1||tz<.1||tx>35.9||tz>35.9)continue
        const x0=Math.floor(x/3)*3,z0=Math.floor(z/3)*3,diffs=[]
        for(const xx of [x0,x0+3])for(const zz of [z0,z0+3]){
          const [uq,vq]=frame.pointToSurvey(toQ(xx),toQ(zz))
          const h=heightAt(root,fromQ(uq),fromQ(vq))
          diffs.push(h.bedY-h.stageY)
        }
        const kind=diffs.every(d=>d<-.1)?'wet':diffs.every(d=>d>.1)?'dry':null
        if(!kind)continue
        const key=`${ti},${tj}`,entry=points.get(key)??{ti,tj}
        entry[kind]??=[x,z]
        points.set(key,entry)
        if(entry.wet&&entry.dry){pair=entry;break}
      }
    }
    assert.ok(pair,'Expected wet and dry independently classified points in one riverbank tile')
    const tile=compileV3Tile(sv731,pair.ti,pair.tj,true)
    const sample=createSupportSampler(tile.tile.support,(pair.ti+.5)*36,(pair.tj+.5)*36)
    assert.equal(sample(...pair.wet),-Infinity,'Underwater point must return -Infinity')
    assert.ok(Number.isFinite(sample(...pair.dry)),'Dry bank must remain walkable')
  }

  // (g) buildRays eviction preserves supportCopy & landmarks on subsequent warm build!
  const wRay=new V3WindowBuilder(731)
  const rInit=wRay.build(0,0,[],{needRays:false}).message
  const K=rInit.blocks.map(b=>b.key)
  wRay.buildRays(10,0); wRay.buildRays(20,0); wRay.buildRays(0,0)
  const rAfter=wRay.build(0,0,K,{needRays:false}).message
  assert.equal(rAfter.landmarks.length,rInit.landmarks.length,'buildRays cache eviction lost landmarks!')

  // (h) Seed 88 origin landmarks MUST have 0.000 m collision push!
  const w88=new V3WindowBuilder(88)
  const m88=w88.build(0,0,[],{needRays:false}).message
  const s88=m88.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
  const wk88=new Walker({...m88,surfaces:s88})
  for(let idx=0;idx<m88.landmarks.length;idx++){
    wk88.go(idx)
    const [rx,ry,rz]=wk88.resolve(wk88.x,wk88.z,wk88.floorY)
    assert.ok(Number.isFinite(ry)&&Math.hypot(rx-wk88.x,rz-wk88.z)<0.01,`Seed 88 landmark ${idx} collided`)
  }
}

console.log('v3 Phase 2 Gate 3 (streaming window, transfer & seam walk) PASS')
