import assert from 'node:assert/strict'
import {local} from '../../src/world/geometry.js'
import {begin,finish} from '../../src/world/v3/canopy.js'
import {townFields} from '../../src/resources/town-light.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {emitOrganicTree} from '../../src/world/v3/streetlife.js'

// A tree rooted in a raised courtyard planter must follow the compound frame.
function planter(full,urban){
  begin({diagnostics:false})
  local(4,3,-2,Math.PI/2,()=>{
    emitOrganicTree(2,.25,-4,731,full,{urban,height:7.5,spread:.51,species:'poplar'})
  })
  return finish()
}
const tree=planter(true,true), woodland=planter(true,false)
assert.deepEqual(tree.urbanCanopies,[[0,10.75,-4,.51,3.25]])
assert.deepEqual(woodland.urbanCanopies,[])
assert.deepEqual(planter(false,true).urbanCanopies,[])
assert.deepEqual(tree.meshes,woodland.meshes,'recording shade must not consume tree randomness')
assert.deepEqual(tree.collision,woodland.collision)

// Exercise the real contact and sky maps with identical trunk occlusion.
const withCrown=townFields({...tree,canopies:tree.urbanCanopies})
const trunkOnly=townFields(tree)
assert.ok(withCrown.contact.some((v,i)=>v<trunkOnly.contact[i]),'missing canopy contact shadow')
assert.ok(withCrown.irr.some((v,i)=>i%4===0&&v<trunkOnly.irr[i]),'missing filtered skylight')

// Main street and hamlet with both forest and yard trees. Ecology owns its
// canopy even when it uses the same lightweight tree geometry as the street.
const survey=createSurvey(42,world(42))
for(const [i,j] of [[-1,-1],[-3,3]]){
  const {collision,trees,canopies}=compileV3Tile(survey,i,j,true)
  const trunks=collision.filter(b=>b[3]===.21&&b[4]===1.2&&b[5]===.21)
  assert.ok(trunks.length>0,'fixture requires urban trees')
  if(i===-3)assert.ok(trees.length>1,'fixture requires woodland trees')
  for(const [x,y,z] of trunks){
    const matches=canopies.filter(c=>c[0]===x&&c[2]===z)
    assert.equal(matches.length,1,`exactly one canopy per trunk at ${x},${z}`)
    const [,top,,width,base]=matches[0]
    assert.ok(Math.abs(base+1.2-y)<1e-8&&top>base&&width>0)
  }
  for(const [x,z] of trees){
    assert.equal(canopies.filter(c=>c[0]===x&&c[2]===z).length,1,'duplicate or missing ecology canopy')
  }
  assert.deepEqual(compileV3Tile(survey,i,j,false).canopies,[])
}
console.log('Urban canopy transforms, contact shade, skylight and woodland ownership passed')
