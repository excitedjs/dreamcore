import assert from 'node:assert/strict'
import {begin,finish,stride} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {streetFrame,streetV} from '../../src/world/v3/alignment.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {roadAt,roadRibbonsInBounds,finishedHeightAt} from '../../src/world/v3/roads.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {emitUrbanStreetlife} from '../../src/world/v3/streetlife.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {STREET_NAMES,streetName,streetNameForJunction,emitStreetNamePlate} from '../../src/world/v3/street-names.js'

const render=(name,full)=>{begin();emitStreetNamePlate(name,full);return finish()}
assert.equal(new Set(STREET_NAMES).size,STREET_NAMES.length)
for(const name of STREET_NAMES){
  assert.match(name,/^[\u4e00-\u9fff]{2}路$/u)
  const built=render(name,true)
  assert.equal(built.collision.length,0)
  assert.equal(built.levels.length,0)
  assert.ok(built.meshes.length>0&&built.meshes.every(m=>m.detail===1))
  const tris=built.meshes.reduce((n,m)=>n+m.index.length/3,0)
  assert.ok(tris>100&&tris<600,`${name}: detail triangles ${tris}`)
  let minZ=Infinity,maxZ=-Infinity
  for(const m of built.meshes)for(let n=0;n<m.data.length;n+=stride){
    const x=m.data[n],y=m.data[n+1],z=m.data[n+2]
    assert.ok(x>.67&&x<1.69&&y>4.70&&y<4.94,`${name}: crosses decorative blade`)
    minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z)
  }
  assert.ok(minZ<-.034&&maxZ>.034,`${name}: needs two readable faces`)
  assert.equal(render(name,false).meshes.length,0,'proxy must add zero triangles')
  assert.deepEqual(built.meshes,render(name,true).meshes,'deterministic lettering')
}
assert.equal(render('不存在路',true).meshes.length,0)

let selected=0,skipped=0,villages=0
for(const seed of [0,42,731,1998,2025]){
  const root=world(seed)
  for(const [k,j] of [[0,0],[1,0],[-1,0],[0,1]]){
    const plan=townPlan(root,k,j)
    if(plan.rank==='village'){
      villages++
      assert.equal(streetName(root,k,j),null)
      continue
    }
    const names=plan.streets.map(s=>streetName(root,k,j,s.v)).filter(Boolean)
    assert.equal(new Set(names).size,names.length,'different streets must have different names')
    for(const c of plan.crossings){
      if(c.bridge)continue
      const u=c.from===120?c.u:c.to===120?(c.endU??c.u):null
      if(u===null)continue
      const name=streetNameForJunction(root,j,u)
      assert.equal(name,streetNameForJunction(world(seed),j,u))
      if(name){assert.equal(name,streetName(root,k,j));selected++}else skipped++
    }
  }
}
assert.ok(selected>15&&skipped>0&&villages>0)

// Exercise real junction selection and existing, grounded signal ownership.
// This invokes the full emitter and its proxy with the same tile/ribbons.
let mounted=0
for(const seed of [42,731]){
  const root=world(seed), survey=createSurvey(seed,root),frame=survey.frame,plan=townPlan(root,0,0)
  const us=[...new Set(plan.crossings.filter(c=>!c.bridge&&(c.from===120||c.to===120))
    .map(c=>c.from===120?c.u:(c.endU??c.u)).filter(u=>streetNameForJunction(root,0,u)!==null))]
  const checked=new Set()
  outer:for(const u of us){
    const v=streetV(root,0,u,120),[x,z]=frame.pointToDisplay(toQ(u),toQ(v)),[i,j]=frame.tileOfDisplay(x,z)
    for(const [di,dj] of [[0,0],[-1,0],[1,0],[0,-1],[0,1]]){
      const ti=i+di,tj=j+dj,key=`${ti}/${tj}`
      if(checked.has(key))continue
      checked.add(key)
      const bounds=frame.tileBoundsDisplay(ti,tj)
      const corners=[[bounds.x0,bounds.z0],[bounds.x1,bounds.z0],[bounds.x0,bounds.z1],[bounds.x1,bounds.z1]]
        .map(([x,z])=>frame.pointToSurvey(x,z).map(fromQ))
      const u0=Math.min(...corners.map(p=>p[0])),u1=Math.max(...corners.map(p=>p[0]))
      const v0=Math.min(...corners.map(p=>p[1])),v1=Math.max(...corners.map(p=>p[1]))
      const {ribbons}=roadRibbonsInBounds(root,u0-8,u1+8,v0-8,v1+8)
      const pads=compoundsInBounds(root,u0-22,u1+22,v0-22,v1+22),found=[]
      begin();emitUrbanStreetlife(survey,bounds,ribbons,true,pads,{onStreetName:s=>found.push(s)});const full=finish()
      if(!found.length)continue
      begin();emitUrbanStreetlife(survey,bounds,ribbons,true,pads,{streetNames:false});const baseline=finish()
      assert.deepEqual(full.collision,baseline.collision,'name plates must not change collision')
      assert.deepEqual(full.levels,baseline.levels,'name plates must not change walkable levels')
      assert.deepEqual(full.lights,baseline.lights,'traffic-control lenses and lights must be unchanged')
      const far=[]
      begin();emitUrbanStreetlife(survey,bounds,ribbons,false,pads,{onStreetName:s=>far.push(s)});finish()
      assert.equal(far.length,0,'name plates must not occur in the proxy')
      for(const sign of found){
        assert.equal(sign.name,streetNameForJunction(root,sign.j,sign.junctionU))
        assert.ok(Math.abs(sign.y-finishedHeightAt(root,sign.u,sign.v))<1e-8)
        const rd=roadAt(root,sign.u,sign.v)
        assert.ok(rd.kind==='none'||rd.dist>=rd.halfW+.75,'sign post is on carriageway')
        const [dx,dz]=frame.pointToDisplay(toQ(sign.u),toQ(sign.v))
        assert.ok(dx>=bounds.x0&&dx<bounds.x1&&dz>=bounds.z0&&dz<bounds.z1)
      }
      assert.ok(full.lights.length>0,'plate is mounted on an actual traffic signal')
      const compiled=compileV3Tile(survey,ti,tj,true)
      assert.ok(compiled.tile.meshes.reduce((n,m)=>n+m.index.length/3,0)<=250000,'sign owner exceeds full tile budget')
      mounted+=found.length
      break outer
    }
  }
}
assert.ok(mounted>=2,`expected real selected junction signs, got ${mounted}`)
console.log(`street names: ${STREET_NAMES.length} legible names, ${selected} selected junctions, ${mounted} mounted grounded signals; deterministic full-only detail passed`)
