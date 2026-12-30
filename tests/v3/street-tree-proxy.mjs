import assert from 'node:assert/strict'
import {begin,finish,stride} from '../../src/world/geometry.js'
import {emitOrganicTree} from '../../src/world/v3/streetlife.js'

for(const species of ['plane','camphor','pagoda','willow','poplar']){
  begin({diagnostics:false})
  emitOrganicTree(0,0,0,731,false,{species,height:8,spread:1})
  const built=finish(), points=[], edges=[]
  let triangles=0
  for(const mesh of built.meshes)for(let i=0;i<mesh.index.length;i+=3){
    const ids=Array.from(mesh.index.slice(i,i+3)),d=mesh.data
    if(ids.some(id=>d[id*stride+12]!==26))continue
    const p=ids.map(id=>[d[id*stride],d[id*stride+1],d[id*stride+2]])
    points.push(...p);triangles++
    for(let j=0;j<3;j++)edges.push(Math.hypot(...p[j].map((v,k)=>v-p[(j+1)%3][k])))
  }
  assert.equal(triangles,18,`${species}: unexpected proxy foliage budget`)
  // The widest diagonal remains inside the full tree's 6.88 m crown
  // diameter for the fixed 8 m / width-1 test specimen.
  assert.ok(Math.max(...edges)<6.2,`${species}: oversized foliage card`)
  assert.ok(Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0]))>2,`${species}: crown lost its spread`)
  assert.ok(Math.min(...points.map(p=>p[1]))>=2.7,`${species}: foliage below headroom`)
  assert.equal(built.collision.length,0,'proxy tree must not add collision')
}
begin({diagnostics:false})
emitOrganicTree(0,0,0,731,true,{species:'plane',height:8,spread:1})
const full=finish()
for(const mesh of full.meshes)for(let i=0;i<mesh.data.length;i+=stride)
  assert.notEqual(mesh.data[i+12],26,'proxy cutouts must never enter full-detail tree or world-ray geometry')
console.log('Proxy trees: bounded foliage facets, crown spread, clearance and geometry passed')
