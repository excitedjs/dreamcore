import assert from 'node:assert/strict'
import {begin,finish,local,seeded,rand,FX,M} from '../../src/world/geometry.js'
import {emitArbor} from '../../src/world/v3/arbor.js'

function tree(seed,whitewash,y=0){
  begin();let tree
  local(0,y,0,0,()=>{tree=emitArbor(seed,{height:8,width:1.16,bark:0x756753,whitewash,species:'plane'})})
  return {tree,...finish()}
}
const a=tree(731,true,6),b=tree(731,true,6),c=tree(732,true,6),bare=tree(731,false,6)
assert.deepEqual(a.tree,b.tree,'seeded trees must reproduce their scaffold')
assert.notDeepEqual(a.tree,c.tree,'different seeds must vary the scaffold')
assert.equal(a.tree.tips.length,3)
assert(a.tree.trunkTop[1]>2.5&&a.tree.trunkTop[1]<4.5)
assert(a.tree.tips.every(p=>p[1]>a.tree.trunkTop[1]),'crown tips must rise from the forks')
const wood=[]
for(let i=0;i<a.rayWood.length;i+=10)wood.push(a.rayWood.slice(i,i+10))
assert(wood.length>20,'expected authored tapered scaffold segments')
for(const tip of a.tree.tips)assert(wood.some(q=>Math.hypot(q[3]-tip[0],q[4]-tip[1]-6,q[5]-tip[2])<1e-7),
  `crown tip is not connected to authored wood: ${tip}`)
assert(wood.some(q=>Math.hypot(q[3]-a.tree.trunkTop[0],q[4]-a.tree.trunkTop[1]-6,q[5]-a.tree.trunkTop[2])<1e-7))
assert(wood.some(q=>q[6]>q[7]*1.1),'wood must taper')
assert(wood.every(q=>q[9]>6.85&&q[9]<7.2),'lime line must follow actual ground elevation')
assert(bare.rayWood.every((v,i)=>i%10!==9||v===0),'unpainted tree must not inherit lime')
assert.equal(a.collision.length,0);assert.equal(a.levels.length,0)
assert(a.meshes.every(m=>m.detail===0),'wood must not consume detail geometry')
const tris=a.meshes.reduce((n,m)=>n+m.index.length/3,0)
assert(tris<=500,`wood budget ${tris}`)
assert(a.meshes.some(m=>m.data.some((x,i)=>i%16===12&&x===FX.bark)))
assert(a.meshes.some(m=>m.data.some((x,i)=>i%16===11&&x===M.bark)))
// The helper's seeded stream must not perturb neighbouring geometry decisions.
let control,actual
seeded(123,()=>{control=[rand(),rand()]})
begin();seeded(123,()=>{actual=[rand()];emitArbor(7,{height:8,width:1,bark:0x756753});actual.push(rand())});finish()
assert.deepEqual(actual,control)
console.log(`v3 arbor PASS: ${tris} authored wood triangles, connected tips, paint, seeded variation`)
