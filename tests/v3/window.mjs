// Phase 2 Exit Gate 3: Streaming V3WindowBuilder, Warm Reuse, Structured Transfer & Walker Seam Walk (RFC §7).
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Walker} from '../../src/simulation/navigation.js'
import {V3WindowBuilder,compileV3Tile} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {sectorAt,compoundsInBounds} from '../../src/world/v3/zoning.js'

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

  // (d) Paired full/proxy Walker equivalence & exact door/wall/landing ownership:
  //   - Seed 1 (0,0) has non-empty roads; Seed 1 (1,0) proxy school gate pier & park wall match (0,0) full collision!
  //   - Seed 28 (0,0) proxy cinema landing at world (-68.48515625,-18) matches (-1,0) full landing (0 push, exact Y)!
  //   - Seed 4 (0,0) actual commerce doors at z=-12.316905 and -22.638667 stay open (0 redundant halo wall)!
  //   - Seed 11 (0,-3) proxy cinema rear wall blocks Walker inside playable bounds!
  const mkWalker=msg=>{
    const surfs=[]
    for(const b of msg.blocks)if(b.tile?.support)surfs.push(createSupportSampler(b.tile.support,b.x,b.z))
    return new Walker({...msg,surfaces:surfs})
  }
  const w1=new V3WindowBuilder(1)
  const m1=w1.build(0,0,[],{needRays:false}).message
  assert.ok(m1.roads.length>0,'Seed 1 window (0,0) must emit road descriptors!')
  const m1Shift=w1.build(1,0,[],{needRays:false}).message
  const wk1Full=mkWalker(m1), wk1Proxy=mkWalker(m1Shift)
  // Walk toward -X into school gate pier from world (-23,-56.35) -> BOTH windows stop identically near x=-26!
  let xFull=-23, xProxy=-23
  for(let step=0;step<95;step++){
    const fF=wk1Full.floor(xFull,-56.35,Infinity)
    xFull=wk1Full.resolve(xFull-0.08,-56.35,fF)[0]
    const fP=wk1Proxy.floor(xProxy-36,-56.35,Infinity)
    xProxy=wk1Proxy.resolve(xProxy-36-0.08,-56.35,fP)[0]+36
  }
  assert.ok(Math.abs(xFull-xProxy)<0.02&&xProxy>-26.5,`Seed 1 (1,0) proxy school pier diverged from (0,0): full=${xFull} proxy=${xProxy}`)
  // Park wall at world (-28.616016,-23.5) blocks in BOTH windows!
  const pfY=wk1Proxy.floor(-28.616016-36,-23.5,Infinity)
  const [prx,,prz]=wk1Proxy.resolve(-28.616016-36,-23.5,pfY)
  assert.ok(Math.hypot(prx-(-28.616016-36),prz-(-23.5))>0.05,'Seed 1 (1,0) proxy park wall lost collision!')

  // Seed 28 (0,0) vs (-1,0) at world (-68.48515625,-18): exact cinema landing Y & 0 push!
  const w28=new V3WindowBuilder(28)
  const wk28P=mkWalker(w28.build(0,0,[],{needRays:false}).message)
  const wk28F=mkWalker(w28.build(-1,0,[],{needRays:false}).message)
  const y28P=wk28P.floor(-68.48515625,-18,Infinity), y28F=wk28F.floor(-68.48515625+36,-18,Infinity)
  assert.ok(Math.abs(y28P-y28F)<0.01,`Seed 28 proxy cinema landing Y mismatch: proxy=${y28P} full=${y28F}`)
  const [r28x,,r28z]=wk28P.resolve(-68.48515625,-18,y28P)
  assert.ok(Math.hypot(r28x-(-68.48515625),r28z-(-18))<0.01,`Seed 28 proxy cinema landing pushed Walker: (${r28x},${r28z})`)

  // Seed 4 (0,0) actual commerce doors at z=-12.316905 & z=-22.638667 permit entry past x=-31.5!
  const wk4=mkWalker(new V3WindowBuilder(4).build(0,0,[],{needRays:false}).message)
  for(const dz of [-12.316905,-22.638667]){
    const fy4=wk4.floor(-31.5,dz,Infinity)
    assert.ok(Number.isFinite(fy4))
    const [rx4]=wk4.resolve(-31.5,dz,fy4)
    assert.ok(rx4<-31.4,`Seed 4 (0,0) commerce door z=${dz} blocked at x=${rx4}`)
  }

  // Seed 11 (0,-3) proxy cinema rear wall blocks Walker strictly inside playable bounds!
  const wk11=mkWalker(new V3WindowBuilder(11).build(0,-3,[],{needRays:false}).message)
  const fy11=wk11.floor(-18,64.64,Infinity)
  assert.ok(Number.isFinite(fy11))
  const [rx11,,rz11]=wk11.resolve(-18,64.64,fy11)
  assert.ok(rz11<63.8&&Math.abs(rx11-(-18))<0.1,`Seed 11 (0,-3) proxy cinema rear wall failed to push Walker out: (${rx11},${rz11})`)

  // Paired proxy mesh-raycast (exact Moller-Trumbore!) vs Walker traversal consistency checks:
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
  // Full-detail school support on Seed 1 (-1,-1): upper flag dais (5.1919), school plinth rim (5.0519) & terrace perimeter (4.8119)!
  {
    const m1s=w1.build(-1,-1,[],{needRays:false}).message
    const wk1s=mkWalker(m1s)
    assert.ok(Math.abs(wk1s.floor(-38.816016+36,-54.5+36,Infinity)-5.1919)<0.01,'Seed 1 school flag dais missing upper ground()')
    assert.ok(Math.abs(wk1s.floor(-39.766016+36,-56.5+36,Infinity)-5.0519)<0.01,'Seed 1 school plinth outer rim missing ground()')
    assert.ok(Math.abs(wk1s.floor(-25.816016+36,-44+36,Infinity)-4.8119)<0.01,'Seed 1 terrace perimeter (-25.82,-44) missing ground()')
    assert.ok(Math.abs(wk1s.floor(-39.216016+36,-66.9+36,Infinity)-4.8119)<0.01,'Seed 1 terrace perimeter (-39.22,-66.9) missing ground()')
  }
  // Seed 40 (-3,0): proxy estate ground-floor passage at x=-43.76, z=19.2 MUST be visually open (exact raycast!)
  {
    const m40=new V3WindowBuilder(40).build(-3,0,[],{needRays:false}).message
    const wk40=mkWalker(m40)
    const fy40=wk40.floor(61.0,19.2,Infinity)
    const hit=rayHitWall(m40,61.0,fy40+1.5,19.2,1,0,8.0)
    assert.equal(hit,Infinity,`Seed 40 (-3,0) proxy estate passage blocked visually at t=${hit}`)
  }
  // Paired raycast vs Walker checks across proxy market stall, bikeShed, washStand, brickStores, commerce wares,
  // projecting estate entrance pillars (Seed 40 -3,0) & park pavilion bench (Seed 40 -1,-4)!
  for(const [label,sd,a,b,gx0,gz0,dx,dz,dist,expectOpen] of [
    ['Seed 180 (1,0) proxy market stall',180,1,0,-33.55,-18.0,0,-1,4.8,true],
    ['Seed 1 (1,-1) proxy school bikeShed',1,1,-1,-30.916016,-62.1,0,-1,1.1,true],
    ['Seed 40 (0,7) proxy hamlet washStand',40,0,7,68.5,238.6,1,0,1.1,false],
    ['Seed 89 (0,1) proxy estate brickStores',89,0,1,-67.692383,21.5,0,1,2.0,false],
    ['Seed 66 (-1,-2) proxy commerce wares',66,-1,-2,-45.0,-3.0,-1,0,2.5,false],
    ['Seed 40 (-3,0) proxy estate pillar south',40,-3,0,-46.0,17.14,1,0,3.0,false],
    ['Seed 40 (-3,0) proxy estate pillar north',40,-3,0,-46.0,21.26,1,0,3.0,false],
    ['Seed 40 (-1,-4) proxy pavilion bench',40,-1,-4,33.8,-126.0,0,-1,2.5,false],
  ]){
    const m=new V3WindowBuilder(sd).build(a,b,[],{needRays:false}).message
    const wk=mkWalker(m)
    let x=gx0-a*36, z=gz0-b*36
    const x0=x, z0=z, y0=wk.floor(x,z,Infinity)
    const steps=Math.round(dist/0.08)
    for(let i=0;i<steps;i++){
      const fy=wk.floor(x,z,Infinity)
      const r=wk.resolve(x+dx*0.08,z+dz*0.08,fy)
      x=r[0]; z=r[2]
    }
    const walked=Math.hypot(x-x0,z-z0)
    const hit=Math.min(rayHitWall(m,x0,y0+0.6,z0,dx,dz,dist),rayHitWall(m,x0,y0+1.1,z0,dx,dz,dist))
    if(expectOpen){
      assert.ok(walked>=dist-0.1&&!Number.isFinite(hit),`${label}: expected open traversal & open raycast, got walked=${walked} hit=${hit}`)
    }else{
      assert.ok(Number.isFinite(hit)&&Math.abs((hit-walked)-0.26)<0.08,`${label}: Walker stop (${walked}) disagreed with proxy wall raycast (${hit})`)
    }
  }

  // (e) Seed 69 county seat sector is NOT wilderness + industrial compounds exist across seeds!
  const r69=world(69), s69=createSurvey(69,r69)
  const sec69=sectorAt(r69,s69.home.seatU,s69.home.seatV)
  assert.notEqual(sec69.sector,'wilderness','Seed 69 home county seat misclassified as wilderness!')
  let indCount=0
  for(let sd=0;sd<24;sd++){
    const r=world(sd), sv=createSurvey(sd,r)
    const comps=compoundsInBounds(r,sv.home.seatU-180,sv.home.seatU+180,sv.home.seatV-90,sv.home.seatV+90)
    for(const c of comps)if(c.kind==='factory')indCount++
  }
  assert.ok(indCount>0,'Expected industrial factory compounds across 24-seed census')
  // (f) Exact mixed wet/dry shoreline clipping: 731 (-4,-5) underwater is -Infinity & dry bank is finite!
  const t45=compileV3Tile(sv731,-4,-5,true)
  const s45=createSupportSampler(t45.tile.support,-4*36+18,-5*36+18)
  assert.equal(s45(-110.9,-161.95),-Infinity,'731 (-4,-5) underwater point must return -Infinity')
  assert.ok(Number.isFinite(s45(-108.09,-153.045)),'731 (-4,-5) dry bank must remain walkable')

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
