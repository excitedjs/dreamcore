import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {streetV} from '../../src/world/v3/alignment.js'
import {homeView,selectHomeView} from '../../src/world/v3/home-view.js'
import {countyCompounds,padContains} from '../../src/world/v3/zoning.js'
import {V3WindowBuilder} from '../../src/world/v3/compile.js'
import {TILE_TICKS} from '../../src/world/v3/limits.js'

const directions=new Set()
const fallback={view:{lookU:1,lookV:2},originalScore:1,landmarks:new Set(),retail:0,score:0}
assert.deepEqual(selectHomeView([fallback],fallback),fallback.view,'missing original safe fallback')
assert.equal(selectHomeView([],null),null,'missing empty-candidate fallback')
let chosen=0
for(const seed of [...Array.from({length:16},(_,i)=>i),42,731,1998,4294967295]){
  const root=world(seed),survey=createSurvey(seed,root),{home}=survey
  const seatV=streetV(root,home.j,home.seatU,120)
  const args={survey,seatV,collision:[],originXQ:0,originZQ:0}
  const view=homeView(args)
  assert.deepEqual(view,homeView(args),'view must be deterministic')
  if(!view)continue
  chosen++
  const dx=(view.lookU-home.seatU)/48,dz=(view.lookV-seatV)/48
  assert.ok(Math.abs(Math.hypot(dx,dz)-1)<1e-9)
  directions.add(Math.round(Math.atan2(dz,dx)*4/Math.PI))
  const pads=countyCompounds(root,home.k,home.j)
  for(const t of [4,8])
    assert.ok(!pads.some(p=>padContains(p,home.seatU+dx*t,seatV+dz*t,.3)),`seed ${seed}: blocked near view`)
  const ax=(view.approachU-home.seatU)/24,az=(view.approachV-seatV)/24
  for(const t of [4,8,12,18,24])
    assert.ok(!pads.some(p=>padContains(p,home.seatU+ax*t,seatV+az*t,.3)),`seed ${seed}: blocked street approach`)
  // One large eye-height solid covers every candidate in display space.
  assert.equal(homeView({...args,collision:[[0,home.seatY+1.5,0,100,1,100,1,0]]}),null)
}
assert.ok(chosen>=12,`only ${chosen} seeds found a usable view`)
assert.ok(directions.size>=3,'directions lack seed diversity')
for(const seed of [42,731,1998]){
  const wb=new V3WindowBuilder(seed),survey=wb.survey
  const seatV=streetV(survey.root,survey.home.j,survey.home.seatU,120)
  const targets=[],stops=[]
  for(const [a,b] of [[0,0],[1,0],[0,1]]){
    const {message}=wb.build(a,b,[],{needRays:false})
    targets.push(homeView({survey,seatV,collision:message.collision,originXQ:a*TILE_TICKS,originZQ:b*TILE_TICKS}))
    const home=message.landmarks.find(x=>x[0]===`${survey.home.name}十字街`)
    assert.ok(home,`seed ${seed}: missing Home after rebase`)
    stops.push({eye:[home[1][0]+a*36,home[1][1],home[1][2]+b*36],
      target:[home[2][0]+a*36,home[2][1],home[2][2]+b*36]})
  }
  assert.ok(targets[0],`seed ${seed}: real collision rejected all views`)
  assert.deepEqual(targets[1],targets[0],`seed ${seed}: x rebase changed view`)
  assert.deepEqual(targets[2],targets[0],`seed ${seed}: z rebase changed view`)
  assert.deepEqual(stops[1],stops[0],`seed ${seed}: x rebase changed Home`)
  assert.deepEqual(stops[2],stops[0],`seed ${seed}: z rebase changed Home`)
}
console.log(`home view PASS — ${chosen} clear surveyed views across 20 seeds`)
