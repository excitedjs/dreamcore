import assert from 'node:assert/strict'
import {begin,finish,local,stride,FX,rand} from '../src/world/geometry.js'
import {riverBelt,riverProfile,lakeRow} from '../src/world/districts/river-belt.js'

for(const seed of [0,1,0xffffffff,123456]){
  for(let z=-1500;z<=1500;z+=.75){
    const [l,r]=riverProfile(seed,z)
    assert(l>-15.5&&r<15.5&&r-l>=7&&r-l<=28.7)
  }
  const centers=new Set()
  for(let row=-100;row<=100;row++){
    const near=lakeRow(seed,row),z=near*36+18
    assert(Number.isInteger(near))
    assert(riverProfile(seed,z)[1]-riverProfile(seed,z)[0]>24.6)
    assert(Math.abs(near-row)<=Math.abs(lakeRow(seed,row-30)-row))
    assert(Math.abs(near-row)<=Math.abs(lakeRow(seed,row+30)-row))
    centers.add(near)
  }
  const ordered=[...centers].sort((a,b)=>a-b)
  const gaps=ordered.slice(1).map((v,i)=>v-ordered[i])
  assert(new Set(gaps).size>1,'lake spacing varies')
}
function tile(row,north,proxy=false,generator=riverBelt,ambientDraws=0){
  begin()
  let height
  for(let i=0;i<ambientDraws;i++)rand()
  local(0,0,row*36+18,0,()=>{height=generator({seed:71,row,north},proxy)})
  return {height,...finish()}
}
for(const row of [-19,-1,0,4,18]){
  const a=tile(row,0),b=tile(row+1,0)
  for(let x=-18;x<=18;x+=.25)assert(Math.abs(a.height(x,18)-b.height(x,-18))<1e-10)
  assert.equal(a.height(19,0),null)
  for(const c of a.collision)assert(Math.abs(c[0])+c[3]+.26<16.75)
  assert(a.meshes.reduce((n,m)=>n+m.index.length/3,0)<18000)
  assert.equal(a.height(-16.75,0),.004)
  const p=tile(row,5.4,true)
  assert.equal(p.collision.length,0)
  assert(p.meshes.reduce((n,m)=>n+m.index.length/3,0)<2000)
  assert.equal(p.height(-18,-17),-.071)
  assert.equal(p.height(18,-17),-.071)
}
// Geometry must be repeatable and finite, including a boat on a lake reach.
const lake=lakeRow(71,4),first=tile(lake,5.4),second=tile(lake,5.4)
assert.deepEqual(first.meshes,second.meshes)
assert.deepEqual(first.meshes,tile(lake,5.4,false,riverBelt,37).meshes,'independent of ambient geometry random state')
for(const mesh of first.meshes)for(const value of mesh.data)assert(Number.isFinite(value))
assert(first.meshes.reduce((n,m)=>n+m.index.length/3,0)<30000)
// Every blade segment has its lower vertices at greater V, as required by the
// blade shader. In particular the ground roots are V=1 and the tips are V=0.
let bladeSegments=0,roots=0,tips=0
for(const mesh of first.meshes)for(let i=0;i<mesh.index.length;i+=6){
  const ids=Array.from(mesh.index.slice(i,i+6))
  if(ids[0]!==ids[5]||ids[2]!==ids[3])continue
  const v=ids.slice(0,4).map(id=>mesh.data.slice(id*stride,(id+1)*stride))
  if(v[0][12]!==FX.blade)continue
  assert(v[0][7]>v[2][7]&&v[0][1]<v[2][1],'blade UV follows height')
  if(v[0][7]===1)roots++
  if(v[2][7]===0)tips++
  bladeSegments++
}
assert(bladeSegments>100&&roots>0&&tips>0)
// The exposed road cut is capped at both ends, all the way to the tile edge.
for(const localZ of [-18,-18+5.4])for(const y of [0,-.071]){
  const found=first.meshes.some(m=>{
    for(let i=0;i<m.data.length;i+=stride)
      if(Math.abs(m.data[i]+18)<1e-5&&Math.abs(m.data[i+1]-y)<1e-5&&
        Math.abs(m.data[i+2]-(lake*36+18+localZ))<1e-5)return true
    return false
  })
  assert(found,'road edge joins the bank')
}

const bridge=tile(4,3.3)
for(const c of bridge.collision){
  const z=c[2]-(4*36+18),hz=c[5]
  if(Math.abs(c[0])<c[3])assert(!(z-hz<-16.35&&z+hz>-16.35),'road center must remain clear')
}
// Inject extra draws into one feature and compare the other features' actual
// triangles. This checks the isolation contract, rather than just seed math.
const {readFile}=await import('node:fs/promises')
let source=await readFile(new URL('../src/world/districts/river-belt.js',import.meta.url),'utf8')
for(const [relative,absolute] of [
  ['../geometry.js',new URL('../src/world/geometry.js',import.meta.url)],
  ['../vegetation/understory.js',new URL('../src/world/vegetation/understory.js',import.meta.url)],
  ['../world-seed.js',new URL('../src/world/world-seed.js',import.meta.url)]
])source=source.replace(`'${relative}'`,`'${absolute.href}'`)
async function modified(from,to){
  assert(source.includes(from))
  return (await import('data:text/javascript;base64,'+Buffer.from(source.replace(from,to)).toString('base64'))).riverBelt
}
function triangles(world,predicate){
  const result=[]
  for(const mesh of world.meshes)for(let i=0;i<mesh.index.length;i+=3){
    const vertices=Array.from(mesh.index.slice(i,i+3),id=>Array.from(mesh.data.slice(id*stride,(id+1)*stride)))
    if(predicate(vertices))result.push(JSON.stringify(vertices))
  }
  return result.sort()
}
const blades=w=>triangles(w,v=>v.every(p=>p[12]===FX.blade))
const lilies=w=>triangles(w,v=>v.every(p=>p[12]===0&&Math.abs(p[1]+.466)<1e-5))
const extraReed=await modified('const z=rand(Math.max(-16.7','rand();const z=rand(Math.max(-16.7')
const extraMud=await modified('function mudPatch(x,z,r,heightAt){','function mudPatch(x,z,r,heightAt){rand();')
assert.deepEqual(lilies(first),lilies(tile(lake,5.4,false,extraReed)),'reed draws do not move lilies')
const mudChanged=tile(lake,5.4,false,extraMud)
assert.deepEqual(blades(first),blades(mudChanged),'mud draws do not move reeds')
assert.deepEqual(lilies(first),lilies(mudChanged),'mud draws do not move lilies')
assert.notEqual(lakeRow(0,0),lakeRow(1,0),'lake position depends on seed')
console.log('river-belt lake placement, profile, seams, bridge, bank clearance and budgets passed')
