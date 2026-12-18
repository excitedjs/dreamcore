import assert from 'node:assert/strict'
import {countryPlan,countryGround} from '../src/world/districts/countryside.js'
import {begin,finish,seeded,stride,M,FX} from '../src/world/geometry.js'

let maxFull=0,maxProxy=0
for(const village of [false,true])for(const north of [0,3.1,5.5])for(const west of [0,3.1,5.5])for(const seed of [0,1,91,0xffffffff]){
  const args={seed,family:42,north,west,village,i:-2,j:3}
  const plan=countryPlan(args)
  assert.deepEqual(plan,countryPlan(args))
  const otherFamily=countryPlan({...args,family:314159})
  assert.deepEqual(plan.slice(1),otherFamily.slice(1),'crop family must not move houses, trees or props')
  assert.equal(plan[0].type,'countryGround')
  assert.equal(plan[0].seed,seed)
  assert.deepEqual([plan[0].x,plan[0].z,plan[0].yaw],[0,0,0])
  for(const item of plan.slice(1)){
    assert(Math.abs(item.x)<15.5 && Math.abs(item.z)<15.5)
    assert(item.x>-18+(west||1.6)+2 && item.z>-18+(north||1.6)+2)
  }
  const trees=plan.filter(p=>p.type==='tree')
  if(village)assert.equal(plan[1].type,'oldLaneHouse'),assert.equal(plan[2].type,'oldLaneHouse')
  for(const tree of trees)for(const house of plan.filter(p=>p.type==='oldLaneHouse'))
    assert(Math.abs(tree.x-house.x)>house.width/2+2 || Math.abs(tree.z-house.z)>6.5)
  for(const proxy of [false,true]){
    begin()
    const h=countryGround(plan[0],proxy)
    const {meshes}=finish()
    const tris=meshes.reduce((n,m)=>n+m.index.length/3,0)
    if(proxy)maxProxy=Math.max(maxProxy,tris); else maxFull=Math.max(maxFull,tris)
    assert(tris<=(proxy?1600:50000),`triangle budget: ${tris}`)
    assert.equal(h(18.001,0),null)
    begin()
    const alternateHeight=countryGround(otherFamily[0],true)
    finish()
    for(let x=-17;x<=17;x+=2)for(let z=-17;z<=17;z+=2)
      assert.equal(h(x,z),alternateHeight(x,z),'crop family must not change banks or roads')
    for(let t=-18;t<=18;t+=.25){
      const x=-18+(west||1.6)/2,z=-18+(north||1.6)/2
      assert.equal(h(x,t),west||north&&t<=-18+north?-.071:0)
      assert.equal(h(t,z),north||west&&t<=-18+west?-.071:0)
      if(!west)assert.equal(h(-17.29,t),north&&t<=-18+north?-.071:0)
      if(village&&t>-18+Math.max(west,1.6))assert.equal(h(t,-2.2),.003)
    }
    for(const mesh of meshes)for(let k=0;k<mesh.data.length;k+=stride){
      assert(Number.isFinite(mesh.data[k])&&Number.isFinite(mesh.data[k+1])&&Number.isFinite(mesh.data[k+2]))
      assert(Math.abs(mesh.data[k])<=18.00001&&Math.abs(mesh.data[k+2])<=18.00001)
    }
    if(!proxy){
      const effects=new Set(meshes.flatMap(({data})=>Array.from({length:data.length/stride},(_,i)=>data[i*stride+12])))
      assert(effects.has(FX.blade),'rice is modeled as tapered blades')
      assert(!effects.has(FX.weed),'no flat weed sprites')
    }
    // Both exposed road edges have a real face from asphalt to ground.
    const hasStep=(axis,value)=>meshes.some(({data,index})=>{
      for(let k=0;k<index.length;k+=3){
        const v=[0,1,2].map(n=>index[k+n]*stride)
        if(v.every(a=>Math.abs(data[a+axis]-value)<1e-5)&&
          v.some(a=>Math.abs(data[a+1]+.071)<1e-5)&&v.some(a=>Math.abs(data[a+1])<1e-5))return true
      }
      return false
    })
    if(north)assert(hasStep(2,-18+north),'north road step must be closed')
    if(west)assert(hasStep(0,-18+west),'west road step must be closed')
    // Every asphalt triangle is at the stipulated elevation.
    for(const {data,index} of meshes)for(let k=0;k<index.length;k++){
      const a=index[k]*stride
      if(data[a+11]===M.asphalt)assert(Math.abs(data[a+1]+.071)<1e-6)
    }
  }
}
console.log(`countryside: 72 layouts; max ${maxFull} full and ${maxProxy} proxy triangles`)

// The geometry is deterministic and restores the caller's ambient random state.
const sample=countryPlan({seed:72,family:17,village:true,north:3.1,west:0})[0]
function render(outerSeed){
  begin()
  seeded(outerSeed,()=>countryGround(sample))
  return finish().meshes.map(({data,index})=>[Buffer.from(data.buffer,data.byteOffset,data.byteLength).toString('base64'),Buffer.from(index.buffer,index.byteOffset,index.byteLength).toString('base64')])
}
assert.deepEqual(render(1),render(900),'geometry must not depend on the caller random stream')

// Adjacent open field tiles share continuous heights and dikes seamlessly across 36 m borders.
const seamA=countryPlan({seed:101,family:7,worldSeed:731,i:4,j:2,openE:true})[0]
const seamB=countryPlan({seed:202,family:7,worldSeed:731,i:5,j:2,openW:true})[0]
begin(); const hA=countryGround(seamA,false); finish()
begin(); const hB=countryGround(seamB,false); finish()
for(let z=-17;z<=17;z+=.5){
  assert(Math.abs(hA(18,z)-hB(-18,z))<1e-6,`seam height mismatch at z=${z}: ${hA(18,z)} vs ${hB(-18,z)}`)
}
