import {estateIdentity} from '../src/world/architecture.js'
import {journeys} from '../src/world/journeys.js'
import {compass,blockSize} from '../src/world/town.js'
import assert from 'node:assert/strict'
import {county,survey} from '../src/world/region.js'
import {blockPlan} from '../src/world/block.js'
import {makeWorld} from '../src/world/create-world.js'
import {Walker} from '../src/simulation/navigation.js'

// Follow the reserved spine from the outside of the entrance to the back
// of the complete parcel. All cells in the containing district contribute
// surfaces and colliders, including buildings owned across a tile seam.
const failures=[],axes=new Set()
for(const seed of [0,1,5,8]){
  const city=county(seed,0,0),site=survey(seed,city.estateI,city.estateJ)
  const home=blockPlan(seed,city.estateI,city.estateJ).lots[0]
  assert(home.estate,`seed ${seed}: central parcel is not an estate`)
  const blocks=[],members=[]
  for(let j=site.top;j<site.bottom;j++)for(let i=site.left;i<site.right;i++){
    const block=blockPlan(seed,i,j)
    blocks.push({i,j,block})
    if(block.lots[0].parcel===home.parcel&&block.lots[0].estate)members.push({i,j,block})
  }
  assert(members.length>=4,`seed ${seed}: expected a multi-cell estate`)
  const gates=members.flatMap(({i,j,block})=>block.plan.filter(p=>p.type==='estateGate').map(p=>({i,j,p})))
  assert.equal(gates.length,1,`seed ${seed}: expected one estate gate`)
  const [{i:gi,j:gj,p:gate}]=gates
  const gx=(gi+.5)*36+gate.x,gz=(gj+.5)*36+gate.z
  const turn=home.gate[2],axis=turn?'x':'z'
  axes.add(axis)
  const direction=turn?[1,0]:[0,1]
  const min=Math.min(...members.map(p=>turn?p.i:p.j))*36
  const back=min+2
  const start=[gx+5*direction[0],gz+5*direction[1]]
  const end=turn?[back,gz]:[gx,back]
  const collision=[],levels=[],surfaces=[]
  for(const {i,j,block} of blocks){
    const plan=block.plan.map(p=>({...p,x:p.x+(i+.5)*36,z:p.z+(j+.5)*36}))
    const world=makeWorld(plan)
    collision.push(...world.collision);levels.push(...world.levels);surfaces.push(...world.surfaces)
  }
  const walker=new Walker({collision,levels,surfaces,travelLimit:1000})
  const crossed=new Set(),distance=Math.hypot(end[0]-start[0],end[1]-start[1])
  assert(distance>36,`seed ${seed}: route must cross at least one tile`)
  let failure
  const n=Math.ceil(distance/.09)
  for(const [from,to,label] of [[start,end,'inbound'],[end,start,'outbound']]){
    let feet=walker.floor(...from,Infinity)
    for(let k=0;k<=n;k++){
      const t=k/n,x=from[0]+(to[0]-from[0])*t,z=from[1]+(to[1]-from[1])*t
      crossed.add(Math.floor((turn?x:z)/36))
      if(!surfaces.some(sample=>sample(x,z)!=null)){
        failure=`${label}: missing ground at ${x.toFixed(3)},${z.toFixed(3)}`;break
      }
      const [X,y,Z]=walker.resolve(x,z,feet)
      if(Math.hypot(X-x,Z-z)>1e-4||y<feet-.44||y>feet+.345){
        failure=`${label}: blocked at ${x.toFixed(3)},${z.toFixed(3)} (resolved ${X.toFixed(3)},${y.toFixed(3)},${Z.toFixed(3)}; previous height ${feet.toFixed(3)})`;break
      }
      feet=y
    }
    if(failure)break
  }
  if(failure)failures.push(`seed ${seed}, ${axis} axis, gate cell ${gi},${gj}: ${failure}`)
  else assert(crossed.size>=2,`seed ${seed}: did not cross a tile seam`)
}
assert.deepEqual([...axes].sort(),['x','z'],'Expected both estate orientations')
assert.equal(failures.length,0,'Estate navigation failures:\n'+failures.join('\n'))
console.log('Four seeded estate entrances connect to their back lanes across cells on both axes')

// The optional comparison stops are addresses of real gates in the city.
// Test the inverse transform too, including negative gate cells.
function checkStops(seed){
  const {stops}=journeys(seed,0,0,{neighbours:true}),{fromWorld}=compass(seed)
  const names=new Set(),styles=new Set()
  for(const p of stops.filter(s=>s.code==='estate'||s.code.startsWith('neighbour'))){
    const [u,v]=fromWorld(p.a+p.x/blockSize,p.b+p.z/blockSize)
    const i=Math.floor(u),j=Math.floor(v)
    const lot=blockPlan(seed,i,j).lots[0]
    assert(lot.estate&&lot.gate)
    const [x,z,turn]=lot.gate,dx=blockSize*(u-i-.5)-x,dz=blockSize*(v-j-.5)-z
    assert(Math.abs((turn?dx:dz)-7.67)<1e-6&&Math.abs((turn?-dz:dx)-1.01)<1e-6)
    const {type}=estateIdentity(lot.family)
    assert.equal(lot.name,p.label)
    assert(!names.has(lot.name)&&!styles.has(type))
    names.add(lot.name);styles.add(type)
  }
  return names.size
}
assert.equal(checkStops(731),4)
for(const seed of [1998,0xffffffff,...Array.from({length:128},(_,i)=>i*45671)])assert(checkStops(seed)>=1)
console.log('Same-city estate names, architecture and mapped gate approaches passed')
