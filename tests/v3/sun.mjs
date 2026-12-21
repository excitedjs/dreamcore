import assert from 'node:assert/strict'
import {createLiveAtmosphere} from '../../src/app/live-atmosphere.js'
import {townFields} from '../../src/resources/town-light.js'
import {Atmosphere} from '../../src/simulation/atmosphere.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {world} from '../../src/world/v3/seed.js'

const EPS=1e-12
const close=(a,b,message)=>assert.ok(Math.abs(a-b)<EPS,message)
const turns=new Set()
const directions=['sun','moon','light']
for(const seed of [2,1,5,0]){
  const {frame}=createSurvey(seed,world(seed))
  turns.add(frame.turn)
  const authored=new Atmosphere(seed),live=createLiveAtmosphere(seed,'v3')
  const check=()=>{
    for(const key of directions){
      const reference=authored[key],actual=live[key]
      const [u,v]=frame.vecToSurvey(actual.x,actual.z)
      close(u,reference.x,'survey east preserves the inherited hour angle')
      close(v,-reference.z,'survey south preserves the inherited horizontal component')
      close(actual.y,reference.y,'the orientation preserves altitude')
      close(actual.length(),1,'celestial direction stays normalized')
    }
  }
  check()
  for(const hour of [0,5.98,6.02,9,12,15,17.99,18.01,21]){
    authored.setHour(hour);live.setHour(hour)
    check()
    const [u,v]=frame.vecToSurvey(live.sun.x,live.sun.z)
    if(hour===9)assert.ok(u>0&&v>0,'morning sun is southeast')
    if(hour===12){
      close(u,0,'noon has no east-west component')
      assert.ok(v>0,'noon sun is south')
      close(live.light.distanceTo(live.sun),0,'daylight follows the solar disc')
    }
    if(hour===15)assert.ok(u<0&&v>0,'afternoon sun is southwest')
    if(hour===0)close(live.light.distanceTo(live.moon),0,'moonlight stays aligned with the moon')
    authored.changeWeather(1,true);live.changeWeather(1,true)
    authored.update(.13);live.update(.13)
    check()
  }
}
assert.equal(turns.size,4,'cover every quarter turn with a real seeded county frame')

for(const [seed,gen] of [[null,null],[731,'legacy']]){
  const old=new Atmosphere(seed),live=createLiveAtmosphere(seed,gen)
  for(const hour of [0,12,18.08]){
    old.setHour(hour);live.setHour(hour)
    for(const name of directions)assert.deepEqual(live[name].toArray(),old[name].toArray())
  }
}

// A symmetric vertical wall separates identical receiver locations. The
// noon probe must brighten the survey-south side in v3, and the historic
// display -Z side when no survey frame is supplied by the window builder.
const wall={collision:[[0,5.5,0,22,5.5,.6,1,0]]}
const {frame}=createSurvey(2,world(2))
assert.equal(frame.turn,0)
const defaultFields=townFields(wall),v3Fields=townFields(wall,frame)
const noon=(bounce,z)=>bounce[4*(48+96*(1+24*(4+9*z)))]
assert.ok(noon(v3Fields.bounce,50)>noon(v3Fields.bounce,45)+20,'v3 diffuse bounce lights the south side')
assert.ok(noon(defaultFields.bounce,45)>noon(defaultFields.bounce,50)+20,'default runtime probes keep the old direction')
console.log('v3 live sun, moon, direct light, and diffuse probes follow the county compass')
