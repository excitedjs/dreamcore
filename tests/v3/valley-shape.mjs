// Regional geographic regression: compare actual 1 km channel and trunk
// chords, not settlement labels. Overlapping chords describe the sampled map;
// they are not independent observations or requirements on every single row.
import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {BASIN_PITCH as P} from '../../src/world/v3/limits.js'
import {valleyRow} from '../../src/world/v3/sites.js'
import {valleyAxisV,channelAxisV} from '../../src/world/v3/watershed.js'
import {roadRibbonsInBounds} from '../../src/world/v3/roads.js'

const seeds=[42,731,1998,5435],lo=-2400,hi=2400,chord=1000,step=500
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
const cv=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)))/m}
function roadAt(points,u){
  if(!points||u<points[0].u||u>points.at(-1).u)return null
  let l=0,r=points.length-1
  while(r-l>1){const m=(l+r)>>1;if(points[m].u<u)l=m;else r=m}
  const a=points[l],b=points[r],t=(u-a.u)/(b.u-a.u)
  return a.v+t*(b.v-a.v)
}
function measure(fn){
  const differences=[],gaps=[]
  for(let u=lo;u+chord<=hi;u+=step){
    const rows=[]
    for(let j=-5;j<=5;j++){
      const a=fn(j,u),b=fn(j,u+chord)
      if(a===null||b===null||!Number.isFinite(a)||!Number.isFinite(b)||Math.min(a,b)<lo||Math.max(a,b)>hi)continue
      rows.push({j,v:a,angle:Math.atan2(b-a,chord)*180/Math.PI})
    }
    for(let i=1;i<rows.length;i++)if(rows[i].j===rows[i-1].j+1){
      const a=rows[i-1],b=rows[i]
      gaps.push(b.v-a.v)
      differences.push(Math.abs(b.angle-a.angle))
    }
  }
  assert.ok(gaps.length>=12,`too few adjacent rows/chords: ${gaps.length}`)
  assert.ok(gaps.every(g=>g>0),'neighboring rows must remain ordered')
  return {pairs:gaps.length,meanDifferenceDeg:mean(differences),gapCV:cv(gaps)}
}
// Test interpolation itself using nonuniform stations.
assert.equal(roadAt([{u:0,v:10},{u:100,v:30},{u:400,v:60}],50),20)
assert.equal(roadAt([{u:0,v:10},{u:100,v:30}],-1),null)
const rivers=[],roads=[]
let minAxisGap=Infinity,minChannelGap=Infinity,rowChecks=0
for(const seed of seeds){
  const root=world(seed),sample=roadRibbonsInBounds(root,lo,hi,lo,hi)
  const ribbons=sample.ribbons??sample
  const eastWest=new Map(ribbons.filter(r=>r.kind==='trunk'&&r.axis==='ew').map(r=>[Number(r.id.split('/').at(-1)),r.pts]))
  assert.ok(eastWest.size>=4,`seed ${seed}: missing regional road ribbons`)
  rivers.push(measure((j,u)=>channelAxisV(root,j,u)))
  roads.push(measure((j,u)=>roadAt(eastWest.get(j),u)))

  // Independent nearest-axis oracle and minimum gap across signed locations.
  // Include either side of watershed boundaries where a row lookup can fail.
  for(let u=-6000;u<=6000;u+=240)for(let j=-6;j<=6;j++){
    const a=valleyAxisV(root,j,u),b=valleyAxisV(root,j+1,u)
    minAxisGap=Math.min(minAxisGap,b-a)
    minChannelGap=Math.min(minChannelGap,channelAxisV(root,j+1,u)-channelAxisV(root,j,u))
    for(const v of [(a+b)/2-.01,(a+b)/2+.01,j*P+137]){
      let best=null,dist=Infinity
      for(let q=j-3;q<=j+4;q++){
        const d=Math.abs(v-valleyAxisV(root,q,u))
        if(d<dist){dist=d;best=q}
      }
      assert.ok(valleyRow(root,u,v)===best,`seed ${seed} U=${u} V=${v}: wrong nearest valley`)
      rowChecks++
    }
  }
}
// The corridor allocation requires substantial separation, not merely that
// centerlines happen not to cross on this sampling grid.
assert.ok(minAxisGap>=800,`valley axis gap ${minAxisGap.toFixed(2)}m`)
assert.ok(minChannelGap>=650,`channel gap ${minChannelGap.toFixed(2)}m`)
// Corpus means preserve broad variation while allowing individual seeds and
// valleys to be straight, clustered or nearly parallel. On 233ab45 these
// sampled means are ~5.5°/~5.4° and .088/.089; current is ~9.6°/~9.0° and
// .205/.207. The margins avoid encoding one seed's exact layout.
const riverDifference=mean(rivers.map(x=>x.meanDifferenceDeg)),roadDifference=mean(roads.map(x=>x.meanDifferenceDeg))
const riverGapCV=mean(rivers.map(x=>x.gapCV)),roadGapCV=mean(roads.map(x=>x.gapCV))
assert.ok(riverDifference>=7,`river adjacent 1km bearing difference ${riverDifference.toFixed(2)}°`)
assert.ok(roadDifference>=6.5,`road adjacent 1km bearing difference ${roadDifference.toFixed(2)}°`)
assert.ok(riverGapCV>=.13,`river spacing CV ${riverGapCV.toFixed(3)}`)
assert.ok(roadGapCV>=.13,`road spacing CV ${roadGapCV.toFixed(3)}`)
console.log(`v3 valley shape PASS — ${seeds.length} seeds, adjacent 1km bearings river ${riverDifference.toFixed(2)}° / road ${roadDifference.toFixed(2)}°, gap CV ${riverGapCV.toFixed(3)} / ${roadGapCV.toFixed(3)}, minimum axis/channel ${minAxisGap.toFixed(1)} / ${minChannelGap.toFixed(1)}m, ${rowChecks} nearest-row checks`)
