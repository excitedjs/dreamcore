// Drive the emitted centrelines, including the extra knots at street mouths.
import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {BASIN_PITCH as P} from '../../src/world/v3/limits.js'
import {siteU} from '../../src/world/v3/sites.js'
import {passOpen} from '../../src/world/v3/settlements.js'
import {valleyAxisV} from '../../src/world/v3/watershed.js'
import {roadRibbonsInBounds} from '../../src/world/v3/roads.js'

// Allow one isolated 8° return in the whole sample. Even a single 14°
// return or abrupt change between consecutive chords is too sharp.
const SHARP=8, SEVERE=14
function headings(seed,{axis,pts,id}){
  // Measure from each road's forward axis so angles never wrap at +/-180.
  const alongU=axis==='ew'||axis==='back'
  const samples=[]
  let distance=0
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1], b=pts[i], du=b.u-a.u, dv=b.v-a.v
    const length=Math.hypot(du,dv)
    const angle=Math.atan2(alongU?dv:du,alongU?du:dv)*180/Math.PI
    const jump=i===1?0:Math.abs(angle-samples.at(-1).angle)
    assert.ok(jump<SEVERE,`seed ${seed} ${id} jumps ${jump.toFixed(1)}° at (${a.u}, ${a.v})`)
    samples.push({s:distance+length/2,angle,urban:a.isUrban||b.isUrban})
    distance+=length
  }
  return samples
}

// For each pair of headings up to 100 travelled metres apart, the excursion
// beyond BOTH endpoints is the smaller of the outward and return turns.
// A long one-way curve scores zero. Count disjoint episodes, as many windows
// can describe a single kink. Adjacent episodes may share an endpoint.
function steering(samples){
  let count=0, free=0, worst=0, at=0
  for(let end=1;end<samples.length;end++){
    const b=samples[end]
    let low=b.angle, high=b.angle
    for(let i=end-1;i>=0&&b.s-samples[i].s<=100;i--){
      const a=samples[i]
      const swing=Math.max(high-Math.max(a.angle,b.angle),Math.min(a.angle,b.angle)-low)
      if(swing>worst){worst=swing;at=end}
      if(swing>=SHARP&&i>=free){count++;free=end}
      low=Math.min(low,a.angle)
      high=Math.max(high,a.angle)
    }
  }
  return {count,worst,at}
}

const probe=(angles,step)=>steering(angles.map((angle,i)=>({angle,s:i*step}))).count
assert.equal(probe([0,10,20],30),0)
assert.equal(probe([0,12,6],30),0)
assert.equal(probe([0,10,0],51),0)
assert.equal(probe([0,0,10,0,0],20),1)
assert.equal(probe([0,10,0,-10,0],50),2)

function straightReach(samples){
  for(let i=0;i<samples.length;i++){
    let low=Infinity, high=-Infinity
    for(let j=i;j<samples.length&&!samples[j].urban;j++){
      low=Math.min(low,samples[j].angle)
      high=Math.max(high,samples[j].angle)
      if(high-low>2)break
      if(samples[j].s-samples[i].s>=200)return true
    }
  }
  return false
}

const incidents=[], passLayouts=new Set()
let straight=0, sweeping=0, diagonal=0, backStreets=0
function check(seed,ribbons){
  for(const road of ribbons){
    const samples=headings(seed,road)
    const {count,worst,at}=steering(samples)
    const {u,v}=road.pts[at]
    const where=`seed ${seed} ${road.id} near (${Math.round(u)}, ${Math.round(v)}), ${worst.toFixed(1)}°`
    assert.ok(worst<SEVERE,`severe steering reversal on ${where}`)
    assert.ok(count<=1,`repeated steering reversals on ${where}`)
    if(count)incidents.push(where)
    if(road.axis==='ew'){
      if(straightReach(samples))straight++
      const angles=samples.map(p=>p.angle)
      if(Math.max(...angles)-Math.min(...angles)>15)sweeping++
    }
    if(road.axis==='back')backStreets++
    if(road.axis==='cross'&&Math.abs(samples[0].angle)>5)diagonal++
  }
}

// Compare the same multi-kilometre reach across seeds. Read pass openings
// from the plan so clipping a curved road at the survey edge can't change
// which connections we count.
for(const seed of [42,731,1998,2025]){
  const root=world(seed)
  const {ribbons}=roadRibbonsInBounds(root,-2*P,2*P,-.22*P,1.17*P)
  check(seed,ribbons)
  assert.ok(ribbons.some(r=>r.axis==='ns'&&r.pts.at(-1).v-r.pts[0].v>P/2),`no long pass at seed ${seed}`)
  passLayouts.add([-2,-1,0,1,2].filter(k=>passOpen(root,k,0)).join(','))
}

// Former trouble spots outside the home reach. Tight approaches, back
// streets on both banks and a quay that hit the river setback abruptly.
for(const [seed,k,j] of [
  [731,7,0],[2025,1,4],[42,-8,4],
  [1,-7,-2],[1,-6,4],[106,-6,-3],[1,4,3],
]){
  const root=world(seed), u=siteU(root,k,j), v=valleyAxisV(root,j,u)
  const {ribbons}=roadRibbonsInBounds(root,u-295,siteU(root,k+1,j)+2,v-220,v+330)
  check(seed,ribbons)
}

assert.ok(incidents.length<=1,`recurrent 100 m steering reversals: ${incidents.join(', ')}`)
assert.ok(straight>=3,'lost long straight rural sightlines')
assert.ok(sweeping>=3,'lost broad changes of direction on east-west trunks')
assert.ok(passLayouts.size>=2,'identical pass connections across seeds')
assert.ok(backStreets>0&&diagonal>0,'missing back streets or diagonal links')
console.log(`v3 sightlines: ${straight} straight rural reaches, ${passLayouts.size} pass layouts, short reversals=${incidents.length}`)
