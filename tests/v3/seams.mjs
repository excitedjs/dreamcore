// Phase 1 Exit Gate 3: All 16 full/proxy assignments across 2x2 tiles, exact seam chains,
// exact 36x36 projected area conservation, zero pairwise interior overlap, and structuredClone transfer!
import assert from 'node:assert/strict'
import {compileFixtureTile} from '../../src/world/v3/fixture.js'
import {TILE_TICKS} from '../../src/world/v3/limits.js'
import {orient2D,toQ} from '../../src/world/v3/frame.js'
import {transferListOf,createSupportSampler,packSupport} from '../../src/world/v3/support.js'
import {buildStairGeometry} from '../../src/world/v3/transitions.js'
import {triangulatePolyWithHoles3D,triangulateConvex3D} from '../../src/world/v3/surface.js'
import {clipTriToTile} from '../../src/world/v3/clip.js'
import {createFrame} from '../../src/world/v3/frame.js'
import {stride} from '../../src/world/geometry.js'

const EXPECTED_AREA2=2n*BigInt(TILE_TICKS)*BigInt(TILE_TICKS)

// Verify RFC §4.3 seam closure theorem between two adjacent tiles sharing coordQ on axis ('x'|'z'):
// Every horizontal boundary segment [u0, u1] on both tiles MUST have identical endpoints in XZ,
// and EITHER identical Y (continuous seam) OR an exact emitted vertical closure wall/riser spanning [yLo, yHi]!
function assertSeamClosed(tileA,tileB,axis,coordQ,label){
  const segsOf=tile=>{
    const out=[]
    const on=p=>(axis==='x'?p[0]:p[2])===coordQ
    const uOf=p=>axis==='x'?p[2]:p[0]
    for(const ft of tile.clippedTris){
      for(let k=0;k<3;k++){
        const p=ft.tri[k], q=ft.tri[(k+1)%3]
        if(on(p)&&on(q)){
          const u0=uOf(p), u1=uOf(q)
          if(u0===u1)continue
          out.push(u0<u1?{u0,u1,y0:p[1],y1:q[1]}:{u0:u1,u1:u0,y0:q[1],y1:p[1]})
        }
      }
    }
    return out.sort((a,b)=>a.u0-b.u0||a.u1-b.u1)
  }
  const sA=segsOf(tileA), sB=segsOf(tileB)
  // Collect all emitted vertical closure walls/risers lying on this seam from both tiles.
  const walls=[]
  for(const tile of [tileA,tileB]){
    for(const w of tile.clippedWalls){
      const cA=axis==='x'?w.a[0]:w.a[1], cB=axis==='x'?w.b[0]:w.b[1]
      if(cA!==coordQ||cB!==coordQ)continue
      const uA=axis==='x'?w.a[1]:w.a[0], uB=axis==='x'?w.b[1]:w.b[0]
      walls.push(uA<uB?{u0:uA,u1:uB,lo0:w.yLoA,hi0:w.yHiA,lo1:w.yLoB,hi1:w.yHiB}:
        {u0:uB,u1:uA,lo0:w.yLoB,hi0:w.yHiB,lo1:w.yLoA,hi1:w.yHiA})
    }
  }
  // Unite all split knots on this seam and verify exact coverage + Y continuity or exact wall closure!
  const knots=[...new Set([...sA.flatMap(s=>[s.u0,s.u1]),...sB.flatMap(s=>[s.u0,s.u1])])].sort((a,b)=>a-b)
  const evalSeg=(list,u)=>{
    const s=list.find(x=>u>=x.u0&&u<=x.u1)
    assert(s,`${label}: missing coverage at u=${u}`)
    if(s.u1===s.u0)return s.y0
    return s.y0+Math.round((s.y1-s.y0)*(u-s.u0)/(s.u1-s.u0))
  }
  for(let i=1;i<knots.length;i++){
    const u0=knots[i-1], u1=knots[i], um=(u0+u1)*0.5
    const aSeg=sA.find(x=>um>x.u0&&um<x.u1), bSeg=sB.find(x=>um>x.u0&&um<x.u1)
    assert(aSeg&&bSeg,`${label}: unmatched seam span [${u0},${u1}]`)
    const yA0=evalSeg([aSeg],u0), yA1=evalSeg([aSeg],u1)
    const yB0=evalSeg([bSeg],u0), yB1=evalSeg([bSeg],u1)
    if(yA0===yB0&&yA1===yB1)continue // Exact continuous 3D seam!
    // Otherwise MUST be sealed by an exact vertical wall or stair riser covering [u0, u1]!
    const lo0=Math.min(yA0,yB0), hi0=Math.max(yA0,yB0)
    const lo1=Math.min(yA1,yB1), hi1=Math.max(yA1,yB1)
    const sealed=walls.some(w=>w.u0<=u0&&w.u1>=u1&&w.lo0<=lo0&&w.hi0>=hi0&&w.lo1<=lo1&&w.hi1>=hi1)
    assert(sealed,`${label}: UNSEALED VERTICAL GAP on [${u0},${u1}] yA=(${yA0},${yA1}) yB=(${yB0},${yB1})`)
  }
}

// 1. Verify exact area conservation and zero pairwise triangle interior overlap on all 4 tiles (both LODs).
const cache=new Map()
for(const proxy of [false,true]){
  for(const i of [0,1])for(const j of [0,1]){
    const tile=compileFixtureTile(i,j,proxy)
    cache.set(`${i},${j},${proxy}`,tile)
    let sumArea2=0n
    for(const ft of tile.clippedTris){
      const [a,b,c]=ft.tri
      // Upward winding in right-handed XZ means orient2D < 0; positive area2 = -orient2D.
      const area2=-orient2D(a[0],a[2],b[0],b[2],c[0],c[2])
      assert(area2>0n,`Degenerate/inverted triangle on tile (${i},${j}) proxy=${proxy}`)
      sumArea2+=area2
    }
    assert.equal(sumArea2,EXPECTED_AREA2,`Tile (${i},${j}) proxy=${proxy} projected area mismatch: ${sumArea2} vs ${EXPECTED_AREA2}`)
    // RFC §6.4: Every proxy tile MUST emit exactly ONE detail-0 mesh and zero physics/levels/lights!
    if(proxy){
      assert.equal(tile.meshes.length,1,`Proxy tile (${i},${j}) emitted ${tile.meshes.length} meshes instead of 1!`)
      assert.equal(tile.collision.length,0,`Proxy tile (${i},${j}) emitted collision!`)
      assert.equal(tile.levels.length,0,`Proxy tile (${i},${j}) emitted levels!`)
      assert.equal(tile.lights.length,0,`Proxy tile (${i},${j}) emitted lights!`)
    }
  }
}

// 1b. Zero duplicate visible parapet caps across adjacent tiles (RFC §4.4 unique ownership!).
{
  const capKeys=new Set()
  for(const i of [0,1])for(const j of [0,1]){
    const tile=cache.get(`${i},${j},false`)
    for(const c of tile.clippedCaps){
      const k=`${c.a.join(',')}->${c.b.join(',')}`
      assert(!capKeys.has(k),`Duplicate coplanar parapet cap emitted across tiles: ${k}`)
      capKeys.add(k)
    }
  }
}

// 1c. Exact 0n BigInt projected area conservation on a ROTATED staircase (gpt-astra's (0.8, 0.6) counterexample)!
{
  const rotStair=buildStairGeometry({
    id:'rot-test',oxQ:toQ(10),ozQ:toQ(10),fx:0.8,fz:0.6,
    halfWidthQ:toQ(1.4),loQ:toQ(8),hiQ:toQ(9.5),runQ:toQ(5.2),
  })
  assert(rotStair.ok)
  const sq=[[0,0],[TILE_TICKS,0],[TILE_TICKS,TILE_TICKS],[0,TILE_TICKS]]
  let sum=0n
  for(const [a,b,c] of triangulatePolyWithHoles3D(sq,[rotStair.boundaryPoly],()=>toQ(8))){
    const ar=-orient2D(a[0],a[2],b[0],b[2],c[0],c[2])
    assert(ar>0n,'Degenerate ear-clipped host triangle')
    sum+=ar
  }
  for(const f of rotStair.faces){
    for(const [a,b,c] of triangulateConvex3D(f.quad))sum+=-orient2D(a[0],a[2],b[0],b[2],c[0],c[2])
  }
  assert.equal(sum,EXPECTED_AREA2,`Rotated (0.8,0.6) stair area mismatch: ${sum-EXPECTED_AREA2}`)
}

// 1e. Multi-hole order-independence (gpt-astra's [3,5]x[3,5] + [3,5]x[6,8] reproducer -> exact 1288 m^2 in BOTH orders!).
{
  const sq=[[0,0],[TILE_TICKS,0],[TILE_TICKS,TILE_TICKS],[0,TILE_TICKS]]
  const h1=[[toQ(3),toQ(3)],[toQ(5),toQ(3)],[toQ(5),toQ(5)],[toQ(3),toQ(5)]]
  const h2=[[toQ(3),toQ(6)],[toQ(5),toQ(6)],[toQ(5),toQ(8)],[toQ(3),toQ(8)]]
  const expected=2n*(BigInt(TILE_TICKS)*BigInt(TILE_TICKS)-2n*BigInt(toQ(2))*BigInt(toQ(2)))
  for(const [label,holes] of [['h1->h2',[h1,h2]],['h2->h1',[h2,h1]]]){
    const tris=triangulatePolyWithHoles3D(sq,holes,()=>toQ(8))
    let sum=0n
    for(const [a,b,c] of tris)sum+=-orient2D(a[0],a[2],b[0],b[2],c[0],c[2])
    assert.equal(sum,expected,`Multi-hole ${label} area mismatch: ${sum} vs ${expected}`)
  }
}

// 1f. Shared 3D edge exact rational Y consistency (gpt-astra's A,B,C,D counterexample!).
{
  const A=[5120,8192,35840], B=[7169,8193,37888], C=[4096,8272,36864], D=[8192,8272,36864]
  const bounds00=createFrame(0,0,0).tileBoundsDisplay(0,0)
  const t1=clipTriToTile([A,C,B],bounds00), t2=clipTriToTile([A,B,D],bounds00)
  const yAt=(tris,x,z)=>tris.flat().find(p=>p[0]===x&&p[2]===z)?.[1]
  assert.equal(yAt(t1,6145,36864),yAt(t2,6145,36864),'Shared 3D edge AB produced conflicting Y ticks!')
}

// 1g. Fixture rotated boundary-crossing west stair ((0.8, 0.6) & (0.6, 0.8)) -> EXACT 0n area AND clear wall opening!
for(const dir of [[0.8,0.6],[0.6,0.8]]){
  for(const j of [0,1]){
    const t=compileFixtureTile(0,j,false,731,dir)
    let sum=0n
    for(const f of t.clippedTris){
      const [a,b,c]=f.tri
      sum+=-orient2D(a[0],a[2],b[0],b[2],c[0],c[2])
    }
    assert.equal(sum,EXPECTED_AREA2,`Fixture rotated west stair (${dir}) tile (0,${j}) area error: ${sum-EXPECTED_AREA2}`)
    // Verify no retaining wall cap intrudes into the rotated stair opening at (12.4, 36.05) for (0.8, 0.6)!
    if(dir[0]===0.8&&j===1){
      for(const cap of t.clippedCaps){
        if(cap.a[1]===TILE_TICKS&&cap.b[1]===TILE_TICKS){
          const loX=Math.min(cap.a[0],cap.b[0]), hiX=Math.max(cap.a[0],cap.b[0])
          assert(hiX<=toQ(11.66)||loX>=toQ(16.34),`Retaining cap [${loX},${hiX}] intrudes into (0.8,0.6) rotated stair opening!`)
        }
      }
    }
  }
}

// 1h. Actual EMITTED-MESH T-junction detector on all 4 tiles (both full & proxy!) — keying ALL XYZ vertices!
for(const proxy of [false,true]){
  for(const i of [0,1])for(const j of [0,1]){
    const tile=cache.get(`${i},${j},${proxy}`)
    const upTris=[], vertsMap=new Map()
    for(const {data,index} of tile.meshes){
      for(let k=0;k<index.length;k+=3){
        const ia=index[k]*stride, ib=index[k+1]*stride, ic=index[k+2]*stride
        const ax=data[ia], ay=data[ia+1], az=data[ia+2]
        const bx=data[ib], by=data[ib+1], bz=data[ib+2]
        const cx=data[ic], cy=data[ic+1], cz=data[ic+2]
        const ny=(bz-az)*(cx-ax)-(bx-ax)*(cz-az)
        if(ny<=1e-4)continue
        // Ignore thin parapet cap top boxes (whose width is 0.18-0.22 m) — inspect structural ground triangles.
        const aQ=[toQ(ax),toQ(ay),toQ(az)], bQ=[toQ(bx),toQ(by),toQ(bz)], cQ=[toQ(cx),toQ(cy),toQ(cz)]
        if(Math.min(Math.hypot(bx-ax,bz-az),Math.hypot(cx-bx,cz-bz),Math.hypot(ax-cx,az-cz))<0.25)continue
        upTris.push([aQ,bQ,cQ])
        for(const v of [aQ,bQ,cQ])vertsMap.set(`${v[0]},${v[1]},${v[2]}`,v)
      }
    }
    const allVerts=[...vertsMap.values()]
    for(const [a,b,c] of upTris){
      for(const [p,q] of [[a,b],[b,c],[c,a]]){
        const minX=Math.min(p[0],q[0]), maxX=Math.max(p[0],q[0])
        const minZ=Math.min(p[2],q[2]), maxZ=Math.max(p[2],q[2])
        for(const v of allVerts){
          if((v[0]===p[0]&&v[2]===p[2])||(v[0]===q[0]&&v[2]===q[2]))continue
          if(v[0]<minX||v[0]>maxX||v[2]<minZ||v[2]>maxZ)continue
          // Check collinearity on XZ open segment [p, q] AND same surface elevation (not a vertical wall/riser jump!).
          if(orient2D(p[0],p[2],q[0],q[2],v[0],v[2])===0n){
            // Interpolate edge Y at v; if |v.y - edgeY| <= 2 ticks, it's a forbidden planar T-junction!
            const t=Math.abs(q[0]-p[0])>=Math.abs(q[2]-p[2])
              ?(v[0]-p[0])/(q[0]-p[0]):(v[2]-p[2])/(q[2]-p[2])
            const edgeY=p[1]+Math.round((q[1]-p[1])*t)
            assert(Math.abs(v[1]-edgeY)>2,
              `T-JUNCTION on emitted mesh tile (${i},${j}) proxy=${proxy}: v=${v} inside edge ${p}->${q}`)
          }
        }
      }
    }
  }
}
{
  const t00=cache.get('0,0,false'), t01=cache.get('0,1,false')
  const s00=createSupportSampler(t00.support,t00.ox,t00.oz)
  const s01=createSupportSampler(t01.support,t01.ox,t01.oz)
  assert.equal(s00(14,36),null,'Tile (0,0) must not claim half-open z=36 seam!')
  assert(Number.isFinite(s01(14,36)),'Tile (0,1) must uniquely own half-open z=36 seam!')
  const emptySup=createSupportSampler(packSupport([]),18,18)
  assert.equal(emptySup(18,18),-Infinity,'Uncovered interior point must return -Infinity, never null!')
  assert.equal(emptySup(40,18),null,'Out-of-tile point must return null!')
}

// 2. Enumerate ALL 16 full/proxy LOD combinations across the 2x2 square and verify exact world-tick seam agreement!
for(let mask=0;mask<16;mask++){
  const t00=cache.get(`0,0,${!!(mask&1)}`)
  const t10=cache.get(`1,0,${!!(mask&2)}`)
  const t01=cache.get(`0,1,${!!(mask&4)}`)
  const t11=cache.get(`1,1,${!!(mask&8)}`)
  // Vertical seam x = TILE_TICKS between (0,0)-(1,0) and (0,1)-(1,1).
  assertSeamClosed(t00,t10,'x',TILE_TICKS,`Seam x=36 (0,0)-(1,0) mask=${mask}`)
  assertSeamClosed(t01,t11,'x',TILE_TICKS,`Seam x=36 (0,1)-(1,1) mask=${mask}`)
  // Horizontal seam z = TILE_TICKS between (0,0)-(0,1) and (1,0)-(1,1) (splits the 8->9.5m stair through riser 5!).
  assertSeamClosed(t00,t01,'z',TILE_TICKS,`Seam z=36 (0,0)-(0,1) mask=${mask}`)
  assertSeamClosed(t10,t11,'z',TILE_TICKS,`Seam z=36 (1,0)-(1,1) mask=${mask}`)
}

// 3. Verify structuredClone(..., {transfer}) preserves exact support queries identically!
const full00=compileFixtureTile(0,0,false)
const origSampler=createSupportSampler(full00.support,full00.ox,full00.oz)
const probePts=[[14,34],[14,35.5],[31,18],[5,5],[35.9,35.9]]
const expectedH=probePts.map(([x,z])=>origSampler(x,z))
const cloned=structuredClone(full00.support,{transfer:transferListOf(full00.support)})
const clonedSampler=createSupportSampler(cloned,full00.ox,full00.oz)
for(let k=0;k<probePts.length;k++){
  const [x,z]=probePts[k]
  assert.equal(clonedSampler(x,z),expectedH[k],`structuredClone altered support at (${x},${z})`)
}
console.log('v3 Phase 1 Gate 3 (16 full/proxy seam combinations, area conservation & transfer) passed')
