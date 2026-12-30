import assert from 'node:assert/strict'
import atlas from '../../assets/atlas.json' with {type:'json'}
import {begin,finish,lod,M,FX} from '../../src/world/geometry.js'
import {emitStoreLifeDetails} from '../../src/world/v3/programs/commerce.js'

function render(variant,seed=42,sign='supply'){
  const comp={kind:'commerce',w:19.8,d:16.4}
  const sh={width:8,levels:1,style:0,sign,variant,family:0,seed}
  begin({diagnostics:false})
  lod(1,()=>emitStoreLifeDetails(comp,{kind:'commerce',shops:[sh]}))
  return finish()
}
const [u,v,U,V]=atlas.shelf
function shelfVertices(result){
  let n=0
  for(const {data} of result.meshes)for(let i=0;i<data.length;i+=16){
    if(data[i+11]!==M.print)continue
    if(data[i+6]>=u-1e-6&&data[i+6]<=U+1e-6&&data[i+7]>=v-1e-6&&data[i+7]<=V+1e-6)n++
  }
  return n
}
function verticesAtZ(result,z,material,minY=-Infinity){
  let n=0
  for(const {data} of result.meshes)for(let i=0;i<data.length;i+=16)
    if(Math.abs(data[i+2]-z)<1e-4&&data[i+11]===material&&data[i+1]>minY)n++
  return n
}
function hasPlate(result,name){
  const uv=atlas[name]
  return result.meshes.some(({data})=>{
    for(let i=0;i<data.length;i+=16)if(data[i+11]===M.print&&
      Math.min(Math.abs(data[i+6]-uv[0]),Math.abs(data[i+6]-uv[2]))<1e-5&&
      Math.min(Math.abs(data[i+7]-uv[1]),Math.abs(data[i+7]-uv[3]))<1e-5)return true
    return false
  })
}
for(const variant of ['food','produce','books','tailor','hardware','repair','electronics','shutter']){
  const a=render(variant),b=render(variant)
  assert.deepEqual(a,b,`${variant} detail is not deterministic`)
  assert.equal(a.collision.length,0)
  assert.equal(a.levels.length,0)
  assert.equal(a.lights.length,0)
  assert.ok(a.meshes.every(m=>m.detail===1))
  const triangles=a.meshes.reduce((n,m)=>n+m.index.length/3,0)
  assert.ok(triangles<500,`${variant}: ${triangles} detail triangles`)
  if(variant==='food')assert.ok(shelfVertices(a)>0,`${variant} missing grocery stock`)
  else assert.equal(shelfVertices(a),0,`${variant} has grocery stock`)
  if(variant==='books')assert.ok(a.meshes.some(m=>{
    for(let i=12;i<m.data.length;i+=16)if(m.data[i]===FX.paper)return true
    return false
  }))
}
// Atlas source street-signs.mjs labels workshop 修鞋 配钥匙 and locks
// 自行车修配. Both are repair variants but only the former gets the
// key board in front of the inherited tyre display and rear workboard.
const cobbler=render('repair',42,'workshop'),bicycle=render('repair',42,'locks')
assert.ok(verticesAtZ(cobbler,2.2+4.29+.035,M.wood,1.01)>=2,'cobbler lacks counter key board')
assert.equal(verticesAtZ(bicycle,2.2+4.29+.035,M.wood,1.01),0,'bicycle repair got key board')
assert.equal(verticesAtZ(cobbler,2.2-3.105,M.wood),0,'cobbler should not duplicate the rear tool rack')
assert.equal(verticesAtZ(bicycle,2.2-3.105,M.wood),0,'bicycle repair got rear key board')
// Real sign aliases must choose a compatible trade display and not a
// convenience-store shelf on electronics or pharmacy glazing.
for(const [sign,variant,stock] of [
  ['food','food',true],['noodle','food',true],['electric','electronics',false],
  ['radio','electronics',false],['pharmacy','clinic',false],['civicGoods','hardware',false],
])assert.equal(shelfVertices(render(variant,42,sign))>0,stock,`${sign} has incorrect shelf stock`)
assert.equal(shelfVertices(render('produce',42,'shopProduce')),0,'produce must use crates, not packaged food shelves')
assert.ok(!hasPlate(render('produce',42,'shopProduce'),'offer0'),'produce must not display the food menu')
assert.ok(hasPlate(render('food',42,'noodle'),'offer0'),'eatery should retain its menu')
console.log('facade-stock passed')
