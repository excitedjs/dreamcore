// Phase 1 Exit Gate 4: Independent 0.025 m vertical raycast across EVERY stair opening!
// Asserts ZERO overhead paver/curb/receiver triangles above any stair tread or landing,
// and physical support agreement with rendered upward triangles within 1 mm!
import assert from 'node:assert/strict'
import {compileFixtureTile} from '../../src/world/v3/fixture.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {solveStairProfile,buildStairGeometry,buildApronGeometry} from '../../src/world/v3/transitions.js'
import {solveBorder} from '../../src/world/v3/borders.js'
import {toQ} from '../../src/world/v3/frame.js'
import {stride} from '../../src/world/geometry.js'

const tiles=[]
for(const i of [0,1])for(const j of [0,1]){
  const t=compileFixtureTile(i,j,false)
  tiles.push({...t,sampler:createSupportSampler(t.support,t.ox,t.oz)})
}

// Independently raycast all upward-facing emitted mesh triangles across all 4 tiles at world (x, z).
function raycastUpwardMesh(x,z){
  const hits=[]
  const eps=1e-5
  for(const t of tiles){
    const lx=x-t.ox, lz=z-t.oz
    // Match strict half-open tile ownership [-18, +18) x [-18, +18) so a riser on z=36 isn't double-hit from both tiles!
    if(lx<-18||lx>=18||lz<-18||lz>=18)continue
    for(const {data,index} of t.meshes){
      for(let k=0;k<index.length;k+=3){
        const a=index[k]*stride, b=index[k+1]*stride, c=index[k+2]*stride
        const ax=data[a], ay=data[a+1], az=data[a+2]
        const bx=data[b], by=data[b+1], bz=data[b+2]
        const cx=data[c], cy=data[c+1], cz=data[c+2]
        // Upward normal Y = (bz-az)*(cx-ax) - (bx-ax)*(cz-az)
        const ny=(bz-az)*(cx-ax)-(bx-ax)*(cz-az)
        if(ny<=1e-6)continue // vertical wall or downward face
        const den=(bx-ax)*(cz-az)-(bz-az)*(cx-ax)
        if(Math.abs(den)<=1e-9)continue
        const wA=((bx-lx)*(cz-lz)-(bz-lz)*(cx-lx))/den
        const wB=((cx-lx)*(az-lz)-(cz-lz)*(ax-lx))/den
        const wC=1-wA-wB
        if(wA>=-eps&&wB>=-eps&&wC>=-eps){
          hits.push(wA*ay+wB*by+wC*cy)
        }
      }
    }
  }
  return hits
}

function supportAt(x,z){
  let best=-Infinity
  for(const t of tiles){
    const h=t.sampler(x,z)
    if(h!==null&&h>best)best=h
  }
  return best
}

// 1. West 8.0 -> 9.5 m staircase split across tile seam z=36: sample every 0.025 m along centerline & offsets!
let samples=0
for(const x of [13.0,14.0,15.0]){
  for(let z=33.45;z<=38.55;z+=0.025){
    const sup=supportAt(x,z)
    const hits=raycastUpwardMesh(x,z)
    assert(hits.length>=1,`Missing visual mesh at west stair (${x.toFixed(2)},${z.toFixed(3)})`)
    const maxHit=Math.max(...hits)
    // ZERO overhead paver/curb/receiver triangle above the stair support (tightened to 1.0 mm)!
    assert(maxHit<=sup+0.001,`OVERHEAD COVER above west stair at (${x.toFixed(2)},${z.toFixed(3)}): mesh=${maxHit.toFixed(4)} vs support=${sup.toFixed(4)}`)
    assert(Math.abs(maxHit-sup)<=0.001,`Visual/support mismatch at west stair: ${maxHit.toFixed(4)} vs ${sup.toFixed(4)}`)
    samples++
  }
}

// 2. East descending 11-rise courtyard staircase (731 counterexample condition): every 0.025 m!
for(const z of [43.0,44.0,45.0]){
  for(let x=46.85;x<=53.55;x+=0.025){
    const sup=supportAt(x,z)
    const hits=raycastUpwardMesh(x,z)
    assert(hits.length>=1,`Missing visual mesh at east stair (${x.toFixed(3)},${z.toFixed(2)})`)
    const maxHit=Math.max(...hits)
    assert(maxHit<=sup+0.001,`OVERHEAD COVER above east stair at (${x.toFixed(3)},${z.toFixed(2)}): mesh=${maxHit.toFixed(4)} vs support=${sup.toFixed(4)}`)
    assert(Math.abs(maxHit-sup)<=0.001,`Visual/support mismatch at east stair: ${maxHit.toFixed(4)} vs ${sup.toFixed(4)}`)
    samples++
  }
}

// 3. Transition & border edge-case rejection checks!
assert.equal(solveStairProfile(toQ(9),toQ(8),toQ(5)).ok,false,'Negative rise must be rejected!')
assert.equal(solveStairProfile(toQ(8),toQ(9.5),toQ(2)).ok,false,'Insufficient run must be rejected!')
const zZero=solveStairProfile(toQ(8),toQ(8),toQ(0.5))
assert(zZero.ok&&zZero.totalRunQ===toQ(0.5)&&zZero.segments[0].index===0,'Zero rise must fit exact availRunQ with defined index!')
// Reject 200% longitudinal apron!
assert.equal(buildApronGeometry({
  id:'steep-apron',
  a0:[0,0],a1:[0,toQ(2)],b0:[toQ(4),0],b1:[toQ(4),toQ(2)],
  yA0:toQ(8),yA1:toQ(12),yB0:toQ(8),yB1:toQ(12),
}).ok,false,'200% longitudinal apron must be rejected!')
// 1-degree rotated minimum-length stair MUST keep every tread Euclidean run >= 0.300 m!
{
  const ang=Math.PI/180, rot1=buildStairGeometry({
    id:'rot1',oxQ:toQ(10),ozQ:toQ(10),fx:Math.cos(ang),fz:Math.sin(ang),
    halfWidthQ:toQ(1.4),loQ:toQ(8),hiQ:toQ(9.5),runQ:toQ(4.95),
  })
  assert(rot1.ok)
  for(const f of rot1.faces){
    if(f.role!=='stairTread')continue
    const [p00,,p11,p01]=f.quad
    const runM=Math.hypot(p01[0]-p00[0],p01[2]-p00[2])/1024
    assert(runM>=0.30,`1-deg rotated tread fell below 0.30 m: ${runM}`)
  }
}
assert.throws(()=>solveBorder({
  id:'uncertified',a:[0,0],b:[toQ(10),0],
  profileA:[{sQ:0,yQ:toQ(8)},{sQ:toQ(10),yQ:toQ(8)}],
  profileB:[{sQ:0,yQ:toQ(9.5)},{sQ:toQ(10),yQ:toQ(9.5)}],
  openings:[{id:'bad',s0Q:toQ(3),s1Q:toQ(7)}],
}),RangeError,'solveBorder must reject uncertified open height jump!')

console.log(`v3 Phase 1 Gate 4 (${samples} independent 2.5 cm opening raycasts, <=1 mm tol, 0 overhead covers) passed`)
