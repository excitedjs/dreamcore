// Regression for terrain-first siting. Hiding the road layer must leave
// exactly the same watershed and mountain survey used for route selection.
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'
import {world} from '../../src/world/v3/seed.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {departureU,gapSaddleU,valleyAxisV} from '../../src/world/v3/watershed.js'
import {passStation} from '../../src/world/v3/pass.js'
import {passOpen} from '../../src/world/v3/settlements.js'
import {roadAt,finishedHeightAt} from '../../src/world/v3/roads.js'

// Build the survey in isolation, with no planner present. Check the full
// dependency graph, including transitive imports from watershed/erosion.
const survey=buildSync({
  absWorkingDir:fileURLToPath(new URL('../../',import.meta.url)),
  stdin:{contents:"export {heightAt} from './terrain.js'",resolveDir:fileURLToPath(new URL('../../src/world/v3/',import.meta.url))},
  bundle:true,write:false,metafile:true,format:'esm',
})
for(const file of Object.keys(survey.metafile.inputs))
  assert.doesNotMatch(file,/\/(roads|pass|settlement-rank|settlements|county|plan|zoning|alignment)\.js$/)
assert.doesNotMatch(survey.outputFiles[0].text,/\b(gapSaddleU|departureU|passStation|passOpen|settlementRank)\b/)

// Look across four adjacent divides. The old half-gap ramp put nearly
// nine in ten substantial crests in the middle fifth of the same valley.
// Count high profiles too, so flattening the hills cannot pass this test.
const region=world(5435)
let ridges=0, central=0
for(let u=-2880;u<=2880;u+=96)for(let j=-2;j<=1;j++){
  const a=valleyAxisV(region,j,u), b=valleyAxisV(region,j+1,u)
  let high=-Infinity, crest=0
  for(let i=1;i<40;i++){
    const h=heightAt(region,u,a+(b-a)*i/40)
    const rise=h.bedY-h.stageY
    if(rise>high){high=rise;crest=i}
  }
  if(high<=30)continue
  ridges++
  if(crest>=16&&crest<=24)central++
}
assert.ok(ridges>=150&&central<.75*ridges,`regular ridge bands: ${central} of ${ridges}`)

let links=0, obstacles=0, improved=0, checks=0, sides=0, nearSides=0, length=0, deviations=0
const peaks=[]
for(const seed of [0,1,2,42,731,1998,2025,5435,0xffffffff]){
  const root=world(seed)
  for(let k=-4;k<=4;k++)for(let j=-3;j<=3;j++){
    if(!passOpen(root,k,j))continue
    const from=departureU(root,k,j), to=gapSaddleU(root,k,j)
    const start=valleyAxisV(root,j,from)+154, end=valleyAxisV(root,j+1,to)-62
    const id='trunk/ns/'+k+'/'+j
    let peak=0, natural=-Infinity, direct=-Infinity
    for(let v=start+6;v<end;v+=12){
      const {u,du}=passStation(root,k,j,v)
      const rd=roadAt(root,u,v)
      assert.equal(rd.id,id,'disconnected '+id+' in seed '+seed)
      const speed=Math.hypot(1,du)
      const y=heightAt(root,u,v).bedY
      const t=(v-start)/(end-start)
      // Same endpoints and straight approaches on the ungraded land.
      const chord=from+(to-from)*t*t*(3-2*t)
      direct=Math.max(direct,heightAt(root,chord,v).bedY)
      natural=Math.max(natural,y)
      const delta=Math.abs(y-rd.roadY)
      peak=Math.max(peak,delta)
      deviations+=speed*delta
      length+=speed
      checks++
      // Require unchanged terrain outside the 42 m shoulder cap and at
      // nearer spots where the adaptive shoulder has already daylighted.
      if(checks%5===0)for(const offset of [-100,-50,-44,-30,-14,14,30,44,50,100]){
        const x=u+offset/speed, z=v-du*offset/speed
        const ground=heightAt(root,x,z)
        if(ground.wet||ground.ws.d<65)continue
        const other=roadAt(root,x,z)
        if(other.kind!=='none'&&other.id!==id)continue
        if(Math.abs(offset)<42&&other.blendT>0)continue
        assert.equal(finishedHeightAt(root,x,z),ground.bedY,'changed off-road ground '+id)
        if(Math.abs(offset)<42)nearSides++
        else sides++
      }
    }
    links++
    peaks.push(peak)
    if(direct>13){
      obstacles++
      if(natural<direct-.5)improved++
    }
  }
}
peaks.sort((a,b)=>a-b)
const p95=peaks[Math.floor(.95*links)]
assert.ok(links>80&&checks>5000&&sides>5000&&nearSides>1000)
assert.ok(obstacles>=4&&improved>=obstacles*.65,'routes should seek lower ground around obstacles')
assert.ok(deviations/length<.9&&p95<5&&peaks.at(-1)<10,'excessive grading against unmodified terrain')
console.log('v3 terrain-first PASS', {ridges,central,links,checks,sides,nearSides,obstacles,improved,mean:deviations/length,p95,max:peaks.at(-1)})
