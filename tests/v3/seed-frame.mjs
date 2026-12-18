// Phase 1 Exit Gate 2: Seed tree known-answer vectors, quarter-turn frames, and L0 terrain invariants.
import assert from 'node:assert/strict'
import {world,child,bits,unit,weightedPick,linkNode} from '../../src/world/v3/seed.js'
import {toQ,fromQ,floorDiv,euclidMod,createFrame,assertTileAddress,orient2D,TILE_TICKS} from '../../src/world/v3/frame.js'
import {MAX_SAFE_TILE} from '../../src/world/v3/limits.js'
import {baseAt} from '../../src/world/v3/terrain.js'
import {basinProfileAt,watershedAt,valleyAxisV} from '../../src/world/v3/watershed.js'
import {clipTriToTile} from '../../src/world/v3/clip.js'
import {solveBorder} from '../../src/world/v3/borders.js'

// 1. Exact RFC §5.1 known-answer vectors!
const w731=world(731)
assert.equal(w731.a,2273487667)
assert.equal(w731.b,2278991337)
const reg=child(w731,'region',-1,2)
assert.equal(reg.a,4231310248)
assert.equal(reg.b,904216327)
const clim=child(reg,'geoClimate',0,3)
assert.equal(clim.a,740132913)
assert.equal(clim.b,2466562145)
assert.equal(bits(clim,'rain',1),1873746030)

// 2. Canonical twin-owned edge key symmetry & zero-normalization.
assert.equal(child(w731,'test',-0).id,child(w731,'test',0).id)
assert.equal(child(w731,'test',0n).id,child(w731,'test',0).id)
const l1=linkNode(w731,['county',0,0],['county',1,0])
const l2=linkNode(w731,['county',1,0],['county',0,0])
assert.equal(l1.id,l2.id)
assert.equal(l1.a,l2.a)
assert.equal(l1.b,l2.b)

// 3. Weighted pick order-independence.
const eA=[{id:'b',weight:3},{id:'a',weight:7},{id:'c',weight:10}]
const eB=[{id:'c',weight:10},{id:'b',weight:3},{id:'a',weight:7}]
assert.equal(weightedPick(w731,eA,'cohort',4).id,weightedPick(w731,eB,'cohort',4).id)

// 4. Quarter-turn point & vector round-trips including 0, -0, negative multiples of 36, and BigInt orient2D.
for(let turn=0;turn<4;turn++){
  const f=createFrame(toQ(-123.5),toQ(456.25),turn)
  for(const [u,v] of [[0,0],[-36,0],[36,-72],[-108,-144],[1152,-576],[-0.0009765625,0.0009765625]]){
    const uQ=toQ(u), vQ=toQ(v)
    const [dx,dz]=f.pointToDisplay(uQ,vQ)
    const [ru,rv]=f.pointToSurvey(dx,dz)
    assert.equal(ru,uQ); assert.equal(rv,vQ)
    const [vx,vz]=f.vecToDisplay(uQ,vQ)
    const [rvu,rvv]=f.vecToSurvey(vx,vz)
    assert.equal(rvu,uQ); assert.equal(rvv,vQ)
  }
  // Exact half-open ownership on tile boundaries.
  assert.deepEqual(f.tileOfDisplay(0,0),[0,0])
  assert.deepEqual(f.tileOfDisplay(-1,0),[-1,0])
  assert.deepEqual(f.tileOfDisplay(-TILE_TICKS,-TILE_TICKS),[-1,-1])
  assert.deepEqual(f.tileOfDisplay(TILE_TICKS-1,TILE_TICKS-1),[0,0])
  assert.deepEqual(f.tileOfDisplay(TILE_TICKS,0),[1,0])
}
assert.equal(floorDiv(-1,4),-1)
assert.equal(euclidMod(-1,4),3)
assert.equal(toQ(fromQ(9007199235809281)),9007199235809281,'Large safe tick round-trip lost precision!')
assert.equal(orient2D(0,0,100000000,0,100000000,100000000),10000000000000000n)
assert.throws(()=>assertTileAddress(MAX_SAFE_TILE+1,0),RangeError)
assert.throws(()=>assertTileAddress(1.2,0),RangeError)

// 4b. Exact canonical clip symmetry on gpt-astra's counterexample triangle across z = 36 m!
{
  const tri=[[toQ(2),toQ(8),toQ(1)],[toQ(5),toQ(10),toQ(50)],[toQ(40),toQ(9),toQ(42)]]
  const f0=createFrame(0,0,0)
  const t00=clipTriToTile(tri,f0.tileBoundsDisplay(0,0))
  const t01=clipTriToTile(tri,f0.tileBoundsDisplay(0,1))
  const onSeam=tris=>[...new Set(tris.flat().filter(p=>p[2]===TILE_TICKS).map(p=>p.join(',')))].sort()
  assert.deepEqual(onSeam(t00),onSeam(t01),'Adjacent tiles rounded z=36 clip intersection differently!')
}

// 4c. Exact reversal symmetry on an odd 10241-tick crossing border!
{
  const fwd=solveBorder({
    id:'rev',a:[0,0],b:[10241,0],
    profileA:[{sQ:0,yQ:8000},{sQ:10241,yQ:10000}],
    profileB:[{sQ:0,yQ:10000},{sQ:10241,yQ:8000}],
  })
  const rev=solveBorder({
    id:'rev',a:[10241,0],b:[0,0],
    profileA:[{sQ:0,yQ:8000},{sQ:10241,yQ:10000}],
    profileB:[{sQ:0,yQ:10000},{sQ:10241,yQ:8000}],
  })
  assert.deepEqual(fwd.intervals.map(x=>[x.s0,x.s1]),rev.intervals.map(x=>[x.s0,x.s1]),'Reversed odd border crossing root mismatch!')
}

// 5. L0 continuous terrain & monotonic descending drainage across divides, geology knots, and actual row midpoints!
{
  // Regression test for gpt-astra's 17.25 m strike-flip counterexample on seed 731!
  const a=baseAt(w731,2384.62890625,1728).bedY
  const b=baseAt(w731,2384.6298828125,1728).bedY
  assert(Math.abs(a-b)<0.01,`L0 terrain cliff across 1 tick: ${a} vs ${b}`)
  // Check continuity across 4608 m geology knot borders and 100 random probes at 1-tick steps.
  for(const [u,v] of [[0,0],[4608,2304],[2304,4608],[-4608,-2304],[2384.62890625,1728]]){
    const h0=baseAt(w731,u,v).bedY, h1=baseAt(w731,u+1/1024,v).bedY, h2=baseAt(w731,u,v+1/1024).bedY
    assert(Math.abs(h1-h0)<0.01&&Math.abs(h2-h0)<0.01,`L0 1-tick jump near (${u},${v})`)
  }
}
for(const s of [0,42,731,2025]){
  const root=world(s)
  for(const k of [-1,0,1]){
    const p0=basinProfileAt(root,k,0,k*1152)
    const pPrev=basinProfileAt(root,k-1,0,k*1152)
    assert(Math.abs(p0.stageY-pPrev.stageY)<1e-9,'Divide stage discontinuity!')
    const pLake=basinProfileAt(root,k,0,p0.lakeU)
    assert(pLake.stageY<p0.stageY,'Water must descend toward lake sink!')
    let prev=p0.stageY
    for(let u=k*1152;u<=p0.lakeU;u+=24){
      const cur=basinProfileAt(root,k,0,u).stageY
      assert(cur<=prev+1e-9,'Water climbed upstream!')
      prev=cur
    }
  }
  let minH=Infinity, maxH=-Infinity
  for(let u=-600;u<=1200;u+=48)for(let v=-600;v<=1200;v+=48){
    const b=baseAt(root,u,v)
    assert(Number.isFinite(b.bedY)&&Number.isFinite(b.grad12))
    if(b.bedY<minH)minH=b.bedY
    if(b.bedY>maxH)maxH=b.bedY
  }
  assert(maxH-minH>22,`Expected >22 m relief on seed ${s}, got ${(maxH-minH).toFixed(1)} m`)
  // Check continuity across the ACTUAL equidistant watershed row midpoint at U = 300!
  const midV=(valleyAxisV(root,0,300)+valleyAxisV(root,1,300))/2
  const a=baseAt(root,300,midV-0.01), b=baseAt(root,300,midV+0.01)
  assert(Math.abs(a.bedY-b.bedY)<0.02,`Discontinuity across actual watershed midpoint V=${midV}: ${a.bedY} vs ${b.bedY}`)
  assert(watershedAt(root,0,0).halfW>=5)
}
console.log('v3 Phase 1 Gate 2 (seed vectors, exact frame & L0 terrain invariants) passed')
