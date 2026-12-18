// Phase 1 Exit Gate 5: Real Walker.resolve() bidirectional traversal through transferred v3 tiles!
// Proves smooth walking across split stairs, descending courtyard stairs, skewed sloped road,
// diagonal approaches, and 100% blocked safety barriers beside retaining walls & stair cheeks!
import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {compileFixtureTile,buildPhase1FixturePlan} from '../../src/world/v3/fixture.js'
import {createSupportSampler,transferListOf} from '../../src/world/v3/support.js'

// Compile all 4 tiles independently, run real structuredClone({transfer}) on every support buffer,
// and assemble a Walker-compatible world object!
const surfaces=[], collision=[], levels=[]
for(const i of [0,1])for(const j of [0,1]){
  const raw=compileFixtureTile(i,j,false)
  const transferred=structuredClone(raw.support,{transfer:transferListOf(raw.support)})
  surfaces.push(createSupportSampler(transferred,raw.ox,raw.oz))
  for(const box of raw.collision){
    collision.push([box[0]+raw.ox,box[1],box[2]+raw.oz,box[3],box[4],box[5],box[6],box[7]])
  }
  for(const lv of raw.levels){
    levels.push([lv[0]+raw.ox,lv[1],lv[2]+raw.oz,lv[3],lv[4]])
  }
}

const walker=new Walker({surfaces,collision,levels,travelLimit:72})
const {routes}=buildPhase1FixturePlan()

function walkLine([x0,z0],[x1,z1],maxStepDelta,label){
  const dist=Math.hypot(x1-x0,z1-z0)
  const steps=Math.max(1,Math.ceil(dist/0.09))
  let h=walker.floor(x0,z0,Infinity)
  assert(Number.isFinite(h),`${label}: non-finite start floor at (${x0},${z0})`)
  for(let k=1;k<=steps;k++){
    const x=x0+(x1-x0)*k/steps, z=z0+(z1-z0)*k/steps
    const [px,py,pz]=walker.resolve(x,z,h)
    const disp=Math.hypot(px-x,pz-z)
    assert(disp<0.001,`${label}: blocked at step ${k}/${steps} (${x.toFixed(2)},${z.toFixed(2)}), disp=${disp.toFixed(4)}`)
    assert(Number.isFinite(py),`${label}: fell into void at (${x.toFixed(2)},${z.toFixed(2)})`)
    assert(Math.abs(py-h)<=maxStepDelta,`${label}: step jump ${Math.abs(py-h).toFixed(4)} > ${maxStepDelta} at (${x.toFixed(2)},${z.toFixed(2)})`)
    h=py
  }
  return h
}

function assertBlocked([x0,z0],[x1,z1],label){
  const dist=Math.hypot(x1-x0,z1-z0)
  const steps=Math.max(1,Math.ceil(dist/0.08))
  let x=x0, z=z0, h=walker.floor(x0,z0,Infinity), blocked=false
  assert(Number.isFinite(h),`${label}: non-finite start`)
  for(let k=1;k<=steps;k++){
    const tx=x0+(x1-x0)*k/steps, tz=z0+(z1-z0)*k/steps
    const [px,py,pz]=walker.resolve(tx,tz,h)
    if(Math.hypot(px-tx,pz-tz)>0.02){blocked=true;break}
    x=px; z=pz; h=py
  }
  assert(blocked,`${label}: Walker walked straight through retaining/cheek barrier!`)
}

// 1. West 1.5 m split staircase (across z=36 tile boundary!) — bidirectional + offset + diagonal (<= 0.17 m step)!
for(const off of [-0.6,0,0.6]){
  const hUp=walkLine([14+off,32.5],[14+off,39.5],0.17,`west-stair-up(${off})`)
  assert(Math.abs(hUp-routes.westStair.yHi)<0.002)
  const hDn=walkLine([14+off,39.5],[14+off,32.5],0.17,`west-stair-down(${off})`)
  assert(Math.abs(hDn-routes.westStair.yLo)<0.002)
}
walkLine([13.4,32.5],[14.6,39.5],0.17,'west-stair-diagonal')

// 2. East descending 1.7 m courtyard staircase (11 rises + mid landing) — bidirectional (<= 0.17 m step)!
for(const off of [-0.6,0,0.6]){
  const hUp=walkLine([46.0,44+off],[54.4,44+off],0.17,`east-stair-up(${off})`)
  assert(Math.abs(hUp-routes.eastStair.yHi)<0.002)
  const hDn=walkLine([54.4,44+off],[46.0,44+off],0.17,`east-stair-down(${off})`)
  assert(Math.abs(hDn-routes.eastStair.yLo)<0.002)
}

// 3. Certified east road apron crossing at z=39 (previously jumped 0.135 m!) — bidirectional ordinary route (<= 0.04 m/step)!
walkLine(routes.eastRoadApron.from,routes.eastRoadApron.to,0.04,'east-road-apron-forward')
walkLine(routes.eastRoadApron.to,routes.eastRoadApron.from,0.04,'east-road-apron-return')

// 4. Skewed sloped road across all 4 tiles — bidirectional!
walkLine(routes.skewRoad.from,routes.skewRoad.to,0.05,'skew-road-forward')
walkLine(routes.skewRoad.to,routes.skewRoad.from,0.05,'skew-road-return')

// 5. Retaining walls, stair cheek barriers & apron short-end return curbs MUST block drops from BOTH sides!
assertBlocked(routes.blockedWestWall.from,routes.blockedWestWall.to,'west-retaining-wall-from-low')
assertBlocked(routes.blockedWestWall.to,routes.blockedWestWall.from,'west-retaining-wall-from-high')
assertBlocked(routes.blockedEastWall.from,routes.blockedEastWall.to,'east-retaining-wall-from-low')
assertBlocked(routes.blockedEastWall.to,routes.blockedEastWall.from,'east-retaining-wall-from-high')
assertBlocked(routes.blockedCheek.from,routes.blockedCheek.to,'west-stair-cheek-from-outside')
assertBlocked([37.25,37.4],[37.25,38.6],'east-apron-north-short-end')
assertBlocked([38.50,47.4],[38.50,48.6],'east-apron-south-short-end')

console.log('v3 Phase 1 Gate 5 (Walker bidirectional <=0.17m stairs, certified apron, skew road & solid barriers) passed')
