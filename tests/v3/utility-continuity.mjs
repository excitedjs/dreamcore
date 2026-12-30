import assert from 'node:assert/strict'
import {begin,finish} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {roadRibbonsInBounds,finishedHeightAt,roadAt} from '../../src/world/v3/roads.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {emitUrbanStreetlife} from '../../src/world/v3/streetlife.js'
import {streetV} from '../../src/world/v3/alignment.js'
let compared=0, shifted=0
for(const seed of [42,731,1998,11,13,17,100,101,102,103]){
  const root=world(seed),survey=createSurvey(seed,root),{frame}=survey
  const u=survey.home.seatU,v=streetV(root,0,u,120), ribbons=roadRibbonsInBounds(root,u-220,u+220,v-100,v+100).ribbons
    .filter(r=>r.id==='trunk/ew/0')
  assert.equal(ribbons.length,1)
  const compounds=compoundsInBounds(root,u-300,u+300,v-150,v+150)
  const [x,z]=frame.pointToDisplay(toQ(u),toQ(v))
  const [ti,tj]=frame.tileOfDisplay(x,z), boxes=[]
  const ix=frame.turn%2?1:4, iz=frame.turn%2?4:1
  for(let i=ti-ix;i<=ti+ix;i++)for(let j=tj-iz;j<=tj+iz;j++)boxes.push(frame.tileBoundsDisplay(i,j))
  const all={x0:boxes[0].x0,x1:boxes.at(-1).x1,z0:boxes[0].z0,z1:boxes.at(-1).z1,cx:0,cz:0}
  function spans(box,roads=ribbons){
    const found=[], poles=[]
    begin({diagnostics:false})
    emitUrbanStreetlife(survey,box,roads,true,compounds,{curbLife:false,onUtilitySpan:s=>found.push(s),onUtilityPole:p=>poles.push(p)})
    finish()
    for(const span of found)for(let i=0;i<2;i++){
      const [u,v]=i?span.to:span.from
      assert.ok(poles.some(p=>p.station===span.stations[i]&&Math.hypot(p.u-u,p.v-v)<1e-8),`seed ${seed}: wire endpoint has no support`)
    }
    const proxyPoles=[]
    begin({diagnostics:false})
    emitUrbanStreetlife(survey,box,roads,false,compounds,{curbLife:false,onUtilityPole:p=>proxyPoles.push(p)})
    finish()
    const owned=p=>p.filter(p=>p.owned).map(p=>[p.station,p.u,finishedHeightAt(root,p.u,p.v),p.v]).sort((a,b)=>a[0]-b[0])
    assert.deepEqual(owned(proxyPoles),owned(poles),`seed ${seed}: full/proxy owned pole positions differ`)
    return found
  }
  const tileRibbons=box=>{
    const corners=[[box.x0,box.z0],[box.x0,box.z1],[box.x1,box.z0],[box.x1,box.z1]]
      .map(([x,z])=>frame.pointToSurvey(x,z).map(fromQ))
    const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1])
    return roadRibbonsInBounds(root,Math.min(...us)-8,Math.max(...us)+8,Math.min(...vs)-8,Math.max(...vs)+8)
      .ribbons.filter(r=>r.id==='trunk/ew/0')
  }
  const whole=spans(all), tiles=boxes.flatMap(box=>spans(box,tileRibbons(box)))
  const key=s=>s.stations.join('/')
  assert.deepEqual(tiles.map(key).sort(),whole.map(key).sort(),`seed ${seed}: utility spans differ at tile seams`)
  const geometry=s=>JSON.stringify([s.stations,s.from,s.to])
  assert.deepEqual(tiles.map(geometry).sort(),whole.map(geometry).sort(),`seed ${seed}: utility endpoint XYZ differs at tile seams`)
  assert.equal(new Set(tiles.map(key)).size,tiles.length,`seed ${seed}: duplicated span`)
  compared+=tiles.length
  for(const s of tiles){
    const [a,b]=s.stations
    assert.equal(b-a,1,'wires must join consecutive support stations')
    const [pu,pv]=s.from,rd=roadAt(root,pu,pv)
    assert.ok(rd.kind==='none'||rd.dist>=rd.halfW+.75,'pole must stay clear of every carriageway')
    if(Math.abs(pu-a*30)>4)shifted++
  }
}
assert.ok(compared>0,'no spans tested')
assert.ok(shifted>0,'no relocated supports tested')
console.log(`Utility continuity: ${compared} spans, ${shifted} relocated, seam ownership and clearance passed`)
