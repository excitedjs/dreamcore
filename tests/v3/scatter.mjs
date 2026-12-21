import assert from 'node:assert/strict'
import {begin,finish,FX,M} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {roadRibbonsInBounds,roadAt} from '../../src/world/v3/roads.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {gutterPlacements,ribbonRoadSurface} from '../../src/world/v3/gutters.js'
import {emitStreetScatter,streetScatterPlacements} from '../../src/world/v3/scatter.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {streetSurface} from '../../src/world/v3/street-surface.js'

let butts=0,walks=0,triangles=0,tiles=0,visibleSamples=0,visibleButts=0,crossCount=0,stopChecked=false
const probes=[]
for(const seed of [731,42]){
  const root=world(seed),survey=createSurvey(seed,root),owners=new Set()
  for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const bounds=survey.frame.tileBoundsDisplay(i,j)
    const corners=[[bounds.x0,bounds.z0],[bounds.x0,bounds.z1],[bounds.x1,bounds.z0],[bounds.x1,bounds.z1]]
      .map(([x,z])=>survey.frame.pointToSurvey(x,z).map(fromQ))
    const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1])
    const u0=Math.min(...us)-8,u1=Math.max(...us)+8,v0=Math.min(...vs)-8,v1=Math.max(...vs)+8
    const ribbons=roadRibbonsInBounds(root,u0,u1,v0,v1).ribbons
    const comps=compoundsInBounds(root,u0-12,u1+12,v0-12,v1+12)
    const a=streetScatterPlacements(survey,bounds,ribbons,comps)
    const b=streetScatterPlacements(survey,bounds,[...ribbons].reverse(),comps)
    assert.deepEqual(a,b,'placement must not depend on ribbon enumeration order')
    if(!stopChecked&&a.length){
      const p=a[0],stop={u:p.u,v:p.v,tx:1,tz:0,along:3.36,across:1.04}
      const near=streetScatterPlacements(survey,bounds,ribbons,comps,null,[stop])
      assert(near.every(q=>Math.abs(q.u-stop.u)>=stop.along+q.radius+.1||
        Math.abs(q.v-stop.v)>=stop.across+q.radius+.1),'litter overlaps bus-stop footprint')
      stopChecked=true
    }
    begin();const emitted=emitStreetScatter(survey,bounds,ribbons,comps);const mesh=finish()
    assert.deepEqual(emitted,a)
    const n=mesh.meshes.reduce((s,m)=>s+m.index.length/3,0)
    assert(n<=1750,`tile ${seed}/${i}/${j} exceeded budget: ${n}`)
    assert(mesh.meshes.every(m=>m.detail===1),'scatter must be detail-only')
    assert.equal(mesh.collision.length,0);assert.equal(mesh.levels.length,0)
    triangles+=n;tiles++
    const expanded={...bounds,x0:bounds.x0-toQ(2),x1:bounds.x1+toQ(2),z0:bounds.z0-toQ(2),z1:bounds.z1+toQ(2)}
    const gutters=gutterPlacements(survey,expanded,ribbons)
    for(const p of a){
      if(p.isCross)crossCount++
      assert(!owners.has(p.id),`duplicate owner ${p.id}`);owners.add(p.id)
      assert(p.lx-p.radius>=-18&&p.lx+p.radius<18&&p.lz-p.radius>=-18&&p.lz+p.radius<18)
      const road=roadAt(root,p.u,p.v),r=ribbons.find(r=>p.id.startsWith(r.id+'/'))
      assert(r&&road.id===r.id&&road.kind!=='bridge')
      assert(Math.abs(p.y-ribbonRoadSurface(survey,r,p.u,p.v))<.004)
      assert(gutters.every(g=>Math.hypot(p.u-g.u,p.v-g.v)>=(g.kind==='cover'?.70:.65)+p.radius-1e-6))
      assert((r.juncs??[]).every(q=>Math.abs(p.u-q.u)>=(q.swHw??q.hw)+6))
      if(p.kind==='butt'){
        butts++
        if(seed===731&&probes.length<8)probes.push({tile:[i,j],survey:[p.u,p.v],local:[p.lx,p.lz]})
      }
    }
    const walk=streetScatterPlacements(survey,bounds,ribbons,comps,()=>10)
    for(const p of walk.filter(p=>p.surface==='walk')){walks++;assert(Math.abs(p.y-9.9976)<1e-9)}
    const none=streetScatterPlacements(survey,bounds,ribbons,comps,()=>null)
    assert(none.every(p=>p.surface!=='walk'),'missing sidewalk support must reject placements')
    const broken=streetScatterPlacements(survey,bounds,ribbons,comps,(x,z)=>x>0?10:NaN)
    assert(broken.every(p=>Number.isFinite(p.y)))
    const visible=streetScatterPlacements(survey,bounds,ribbons,comps,()=>10,[],()=>{visibleSamples++;return 10})
    for(const p of visible){assert(Math.abs(p.y-9.99992)<1e-9);if(p.kind==='butt')visibleButts++}
    const invisible=streetScatterPlacements(survey,bounds,ribbons,comps,()=>10,[],()=>null)
    assert.equal(invisible.length,0,'missing visible surface must reject every placement')
    const steep=streetScatterPlacements(survey,bounds,ribbons,comps,()=>10,[],(x,z)=>10+x*.2)
    assert(steep.every(p=>p.kind!=='butt'),'high-gradient visible surface must reject cigarettes')
    if(a.some(p=>p.kind==='butt'))assert(mesh.meshes.some(m=>m.data.some((x,i)=>i%16===12&&x===FX.stub)), 'must use authored cigarette mesh')
  }
}
assert(butts>10,`expected real cigarettes: ${butts}`)
assert(walks>0,'optional sidewalk sampler produced no placements')
assert(visibleButts>0&&visibleSamples>visibleButts*39,'must densely sample real cigarette footprints')
assert(crossCount>0,'urban cross streets must receive scatter')
assert(stopChecked,'bus-stop exclusion must be exercised')

// Audit actual compiled triangles, rather than just the support callback.
// Reconstruct visible asphalt and stone top surfaces, then inspect the real
// authored butt mesh against them at every generated vertex.
const survey=createSurvey(731,world(731))
let actualButtVertices=0,hasRequestedButt=false
for(const [i,j] of [[-3,-2],[-2,-2],[0,0]]){
  const tile=compileV3Tile(survey,i,j,true),surface=streetSurface(),vertices=[]
  for(const mesh of tile.tile.meshes){
    const d=mesh.data
    for(let q=0;q<mesh.index.length;q+=3){
      const ids=[mesh.index[q]*16,mesh.index[q+1]*16,mesh.index[q+2]*16]
      if((d[ids[0]+11]===M.asphalt||d[ids[0]+12]===FX.paver)&&ids.every(k=>d[k+4]>.5))
        surface.add(...ids.map(k=>[d[k],d[k+1],d[k+2]]))
    }
    for(let k=0;k<d.length;k+=16)if(d[k+12]===FX.stub)vertices.push([d[k],d[k+1],d[k+2]])
  }
  assert(vertices.length>0,`seed 731 tile ${i},${j} lost authored cigarette`)
  for(const [x,y,z] of vertices){
    const floor=surface.sample(x,z)
    assert(Number.isFinite(floor),'cigarette vertex lacks visible support')
    assert(y-floor>-.0027&&y-floor<.012,`cigarette detached or buried by ${(y-floor)*1000}mm`)
    if(Math.hypot(x+(i+.5)*36+68.809,z+(j+.5)*36+55.691)<.06)hasRequestedButt=true
    actualButtVertices++
  }
}
assert(hasRequestedButt,'seed 731 reference cigarette disappeared')
assert(actualButtVertices>1000)
console.log(JSON.stringify({result:'v3 scatter PASS',tiles,butts,walks,triangles,probes}))
