import assert from 'node:assert/strict'
import {begin,finish,FX} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ} from '../../src/world/v3/frame.js'
import {roadRibbonsInBounds} from '../../src/world/v3/roads.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {streetSurface} from '../../src/world/v3/street-surface.js'
import {emitUrbanStreetlife} from '../../src/world/v3/streetlife.js'

// Reconstruct visible paver tops from the actual compiled spawn-neighbour tile.
const root=world(731),survey=createSurvey(731,root),i=-1,j=-1,bounds=survey.frame.tileBoundsDisplay(i,j)
const tile=compileV3Tile(survey,i,j,true),surface=streetSurface()
for(const mesh of tile.tile.meshes)for(let k=0;k<mesh.index.length;k+=3){
  const ids=[mesh.index[k],mesh.index[k+1],mesh.index[k+2]],d=mesh.data
  if(ids.some(id=>d[id*16+12]!==FX.paver))continue
  surface.add(...ids.map(id=>[d[id*16],d[id*16+1],d[id*16+2]]))
}
const corners=[[bounds.x0,bounds.z0],[bounds.x0,bounds.z1],[bounds.x1,bounds.z0],[bounds.x1,bounds.z1]]
  .map(p=>survey.frame.pointToSurvey(...p).map(fromQ))
const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1]),u0=Math.min(...us),u1=Math.max(...us),v0=Math.min(...vs),v1=Math.max(...vs)
const ribbons=roadRibbonsInBounds(root,u0-8,u1+8,v0-8,v1+8).ribbons
const compounds=compoundsInBounds(root,u0-22,u1+22,v0-22,v1+22)
function emit(sampleSurface){
  const scenes=[]
  begin();emitUrbanStreetlife(survey,bounds,ribbons,true,compounds,{sampleSurface,onCurbLife:x=>scenes.push(x)})
  return {scenes,built:finish()}
}
const original=emit(),grounded=emit(surface.sample),old=original.scenes.find(s=>s.type==='bikes'),scene=grounded.scenes.find(s=>s.type==='bikes')
assert.ok(old&&scene,'missing two-bike spawn fixture')
assert.deepEqual(scene.positions.map(p=>[p.u,p.v]),old.positions.map(p=>[p.u,p.v]),'paver fitting moved the bike pair')
for(const p of scene.positions){
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  for(const [index,offset] of [-.55,.55].entries()){
    const x=p.lx+c*offset,z=p.lz-s*offset,actual=surface.sample(x,z)
    assert.ok(Number.isFinite(actual),'wheel does not sit over a paver')
    let low=Infinity
    for(const m of grounded.built.meshes)for(let q=0;q<m.data.length;q+=16){
      const d=m.data
      if(Math.abs(d[q+8]-41/255)<1e-5&&Math.abs(d[q+9]-44/255)<1e-5&&Math.abs(d[q+10]-41/255)<1e-5&&Math.hypot(d[q]-x,d[q+2]-z)<.08)low=Math.min(low,d[q+1])
    }
    assert.ok(low>=actual-.002&&low-actual<.02,`wheel contact differs from actual paver by ${low-actual} m`)
    assert.ok(Math.abs(low-p.feet[index])<.012,'wheel and fitted frame disagree')
    const hubY=(p.feet[0]+p.feet[1])/2+.359+(p.feet[1]-p.feet[0])/1.1*offset,spokes=new Set()
    for(const m of grounded.built.meshes)for(let q=0;q<m.data.length;q+=16){
      const d=m.data
      if(Math.abs(d[q+8]-169/255)>1e-5||Math.abs(d[q+9]-177/255)>1e-5||Math.abs(d[q+10]-168/255)>1e-5)continue
      const dx=d[q]-x,dz=d[q+2]-z,along=dx*c-dz*s,lateral=dx*s+dz*c,dy=d[q+1]-hubY
      if(Math.abs(lateral)>.012||Math.abs(Math.hypot(along,dy)-.303)>.012)continue
      spokes.add((Math.round(Math.atan2(dy,along)/(Math.PI/6))+12)%12)
    }
    assert.equal(spokes.size,12,'wheel spokes do not reach the rim around the hub')
  }
  const [sx,sz]=p.stand,x=p.lx+c*sx+s*sz,z=p.lz-s*sx+c*sz,ground=surface.sample(x,z)
  assert.ok(Number.isFinite(ground),'kickstand has no rendered paving')
  let stand=Infinity
  for(const m of grounded.built.meshes)for(let q=0;q<m.data.length;q+=16){
    const d=m.data
    if(Math.abs(d[q+8]-142/255)<1e-5&&Math.abs(d[q+9]-147/255)<1e-5&&Math.abs(d[q+10]-136/255)<1e-5&&Math.hypot(d[q]-x,d[q+2]-z)<.025)stand=Math.min(stand,d[q+1])
  }
  assert.ok(stand>=ground-.015&&stand-ground<.02,`kickstand misses the paver by ${stand-ground} m`)
}
console.log('v3 seed 731 bike paver contacts PASS')
