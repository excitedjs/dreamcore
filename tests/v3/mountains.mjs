import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {geologyAt} from '../../src/world/v3/geology.js'
import {mountainRelief,mountainCragDetail} from '../../src/world/v3/mountains.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {siteU} from '../../src/world/v3/sites.js'
import {valleyAxisV} from '../../src/world/v3/watershed.js'
import {passStation} from '../../src/world/v3/pass.js'

const relief=(root,u,v)=>mountainRelief(root,u,v,geologyAt(root,u,v))
const signatures=[]
const scoreSnapshots=new Map([[0,96.31079469182444],[42,114.58634789028477],
  [731,56.662756271633086],[2025,148.00013425113946]])
for(const seed of [0,42,731,2025,4294967295]){
  const root=world(seed), samples=[]
  if(scoreSnapshots.has(seed))assert.equal(relief(root,1234,-567),scoreSnapshots.get(seed),
    `planning relief changed for seed ${seed}`)
  const crags=[]
  for(let u=-2400;u<=2400;u+=120)for(let v=-2400;v<=2400;v+=120){
    const h=relief(root,u,v)
    // This bound includes rare overlapping spurs and crests before the
    // terrain caller applies its local relief budget.
    assert(Number.isFinite(h)&&h>=0&&h<255,`invalid relief ${h} at ${seed}:${u},${v}`)
    samples.push(h)
    const d=mountainCragDetail(root,u,v)
    assert(Number.isFinite(d)&&d>-100&&d<100,`invalid crag detail at ${seed}:${u},${v}`)
    crags.push(d)
    // Height changes continuously even at lattice/geology boundaries.
    if(u%480===0&&v%480===0){
      assert(Math.abs(h-relief(root,u+1/1024,v))<.01)
      assert(Math.abs(h-relief(root,u,v+1/1024))<.01)
      assert(Math.abs(d-mountainCragDetail(root,u+1/1024,v))<.01)
      assert(Math.abs(d-mountainCragDetail(root,u,v+1/1024))<.01)
    }
  }
  samples.sort((a,b)=>a-b)
  crags.sort((a,b)=>a-b)
  assert(crags[0]<-30&&crags.at(-1)>30,`seed ${seed} lacks crag and erosion variation`)
  assert(samples.at(-1)>140&&samples[0]<65,`seed ${seed} lacks range and foothill variation`)
  // Across-strike profiles must vary substantially more than along-strike
  // profiles; nonzero small-scale variation provides subordinate detail.
  const angle=root.a/4294967296*Math.PI, c=Math.cos(angle), s=Math.sin(angle)
  let along=0, across=0, detail=0
  for(let u=-1800;u<=1800;u+=180)for(let v=-1800;v<=1800;v+=180){
    const h=mountainRelief(root,u,v)
    along+=Math.abs(h-mountainRelief(root,u+150*c,v+150*s))
    across+=Math.abs(h-mountainRelief(root,u-150*s,v+150*c))
    detail+=Math.abs(h-mountainRelief(root,u+10*c,v+10*s))
  }
  assert(across>along*1.5&&detail>10,`seed ${seed} lacks elongated, detailed profiles`)
  signatures.push(relief(root,1234,-567).toFixed(3))
  // Settled valley shelves remain low and dry; actual terrain is tested here,
  // not just the unmasked mountain field.
  for(const [k,j] of [[0,0],[-1,1],[1,-1]]){
    const u=siteU(root,k,j), axis=valleyAxisV(root,j,u)
    for(const offset of [-120,120]){
      const h=heightAt(root,u,axis+offset)
      assert(Number.isFinite(h.bedY)&&!h.wet&&h.bedY<12,`settled shelf ${seed}:${k},${j} is ${h.bedY}`)
    }
  }
  for(const u of [-1000,-200,300,1100]){
    const mid=(valleyAxisV(root,0,u)+valleyAxisV(root,1,u))/2
    const a=heightAt(root,u,mid-.001).bedY, b=heightAt(root,u,mid+.001).bedY
    assert(Math.abs(a-b)<.02,`watershed seam ${seed}:${u} jumps ${Math.abs(a-b)} m`)
  }
  // Check that the selected pass crosses a low point on the natural divide.
  const v=(valleyAxisV(root,0,300)+valleyAxisV(root,1,300))/2
  const pass=passStation(root,0,0,v)
  assert(heightAt(root,pass.u,v).bedY<12,`seed ${seed} pass is blocked by relief`)
  let peak=-Infinity, curvature=0, mountainSamples=0, fine=0, coarse=0, detailSamples=0
  for(let u=-900;u<=1500;u+=60)for(let v=-900;v<=1500;v+=60){
    const h=heightAt(root,u,v)
    peak=Math.max(peak,h.bedY)
    if(h.bedY>40){
      const d=24
      const lap=heightAt(root,u+d,v).bedY+heightAt(root,u-d,v).bedY+
        heightAt(root,u,v+d).bedY+heightAt(root,u,v-d).bedY-4*h.bedY
      curvature+=Math.abs(lap)
      mountainSamples++
      if((u+900)%120===0&&(v+900)%120===0){
        for(const d of [12,48]){
          const k=Math.abs(heightAt(root,u+d,v).bedY+heightAt(root,u-d,v).bedY+
            heightAt(root,u,v+d).bedY+heightAt(root,u,v-d).bedY-4*h.bedY)
          if(d===12)fine+=k
          else coarse+=k
        }
        detailSamples++
      }
    }
  }
  assert(peak>55,`seed ${seed} lacks visible mountains in actual terrain (peak ${peak})`)
  assert(mountainSamples>20&&curvature/mountainSamples>1.2,
    `seed ${seed} mountains lost 24 m scale terrain variation`)
  assert(detailSamples>10&&fine/detailSamples>.25&&coarse/detailSamples>4,
    `seed ${seed} mountains lost 12–48 m scale terrain variation`)
}
assert(new Set(signatures).size===signatures.length,'distinct seeds must vary mountain shape')
console.log('v3 mountains PASS: raw relief, continuity, seeded variation, settled shelves and final terrain')
