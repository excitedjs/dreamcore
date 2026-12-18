import assert from 'node:assert/strict'
import {blockProxy} from '../src/world/block-proxy.js'
import {townBlock} from '../src/world/town.js'
import {M,rand,seeded,stride} from '../src/world/geometry.js'

const example=townBlock(1998,0,0).plan,first=blockProxy(example)
assert.equal(seeded(307,()=>{blockProxy(example);return rand()}),seeded(307,rand))
assert.deepEqual(first,blockProxy(example),'Proxy depends on generation order')
const turned=example.map(p=>({...p,x:p.z,z:-p.x,yaw:p.yaw+Math.PI/2}))
const projection=({meshes},rotate)=>{
  const vertices=[]
  for(const {data:d} of meshes)for(let i=0;i<d.length;i+=stride){
    if(d[i+11]===M.iron||d[i+11]===M.bark)continue
    const x=d[i],y=d[i+1],z=d[i+2]
    vertices.push((rotate?-z:x)+.153*y+.376*(rotate?x:z))
  }
  return vertices.sort((a,b)=>a-b)
}
const a=projection(first,false),b=projection(blockProxy(turned),true)
assert.equal(a.length,b.length)
assert(a.every((x,i)=>Math.abs(x-b[i])<.00001),'Inconsistent rotation')

function groundItem({north=0,west=0,east=0,south=0,estate=false,lane,turn=0}={}){
  return {type:'townGround',x:0,z:0,yaw:0,seed:71,chunk:true,lots:[{
    a:-18+west,b:18,back:-18+north,front:18,north,west,east,south,
    i:0,row:0,estate,lane,kind:'flats',turn,j:2}]}
}
function checkGround(item){
  const [{data:d,index}]=blockProxy([item]).meshes
  let total=0,asphalt=0
  for(let i=0;i<index.length;i+=3){
    const A=index[i]*stride,B=index[i+1]*stride,C=index[i+2]*stride
    const area=((d[B+2]-d[A+2])*(d[C]-d[A])-(d[B]-d[A])*(d[C+2]-d[A+2]))*.5
    assert(area>=-1e-6,'ground triangles face upward')
    total+=area
    if(d[A+11]===M.asphalt){
      asphalt+=area
      const lot0=item.lots[0], base=item.y??0
      const loY=Math.min(base,lot0.eastElev??base,lot0.southElev??base)-.071-1e-4
      const hiY=Math.max(base,lot0.eastElev??base,lot0.southElev??base)-.071+1e-4
      for(const p of [A,B,C])assert(d[p+1]>=loY&&d[p+1]<=hiY,'road elevation')
    }
  }
  assert(Math.abs(total-36**2)<.01,'ground must cover the tile exactly once: '+total)
  const lot=item.lots[0]
  if(!lot.north&&!lot.west)assert.equal(asphalt,0,'no asphalt gutters on roadless tile')
  return {data:d,index,asphalt}
}
function surface(item,x,z){
  const {data:d,index}=checkGround(item),result=[]
  for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride,b=index[i+1]*stride,c=index[i+2]*stride
    const cross=(u,v)=> (d[v]-d[u])*(z-d[u+2])-(d[v+2]-d[u+2])*(x-d[u])
    const s=[cross(a,b),cross(b,c),cross(c,a)]
    if(s.every(v=>v>=-1e-7)||s.every(v=>v<=1e-7)){
      const area=(d[b]-d[a])*(d[c+2]-d[a+2])-(d[b+2]-d[a+2])*(d[c]-d[a])
      if(Math.abs(area)>1e-8)result.push([d[a+1],d[a+11],d[a+8]])
    }
  }
  return result
}
for(const turn of [0,1,2,3])for(const estate of [false,true]){
  const g=groundItem({turn:estate?0:turn,estate})
  const data=checkGround(g).data
  for(let i=0;i<data.length;i+=stride)assert.notEqual(data[i+11],M.asphalt,'no false border')
  for(const [x,z] of [[-17.94,0],[17.94,0],[0,-17.94],[0,17.94]])
    assert(surface(g,x,z).some(p=>Math.abs(p[0])<1e-6),'flush paving at open seam')
}
for(const axis of ['x','z']){
  const lane=groundItem({estate:true,lane:{axis,center:0,width:4.2}})
  const within=surface(lane,0,0),outside=surface(lane,axis==='z'?6:0,axis==='x'?6:0)
  assert(within.some(p=>Math.abs(p[2]-0xa8/255)<1e-5),'estate lane uses brick tint')
  assert(outside.some(p=>Math.abs(p[2]-0x83/255)<1e-5),'estate court remains visible')
  checkGround(groundItem({estate:true,lane:{axis,center:19.95,width:4.2}}))
}
for(const config of [
  {north:5},{west:5},{north:5,west:4},{north:5,east:4},{west:5,south:4},
  {north:5,west:4,east:4,south:4}, {north:3.3,west:3.3}
]){
  const item=groundItem(config);checkGround(item)
  if(config.north){
    assert(surface(item,0,-16).some(p=>p[1]===M.asphalt),'north road')
    if(config.north>=3.9&&!config.west)
      assert(surface(item,-17.8,-13.5).some(p=>p[1]===M.stone&&Math.abs(p[0])<1e-5),'sidewalk reaches seam')
    if(config.north>=3.9&&config.east)
      assert(surface(item,17.8,-13.2).some(p=>p[1]===M.asphalt),'sidewalk tapers at junction')
  }
  if(config.west)assert(surface(item,-16,0).some(p=>p[1]===M.asphalt),'west road')
}

// A model belongs to the cell containing its pivot; its actual dimensions can
// extend beyond that cell. Check each such model in its own local coordinates.
const extents={
  house:p=>[1.8*(p.slots??7)+.7,(p.depth??9.4)/2+1.5],
  highStreet:p=>[(p.width??10)/2+.6,5.1],
  oldLaneHouse:p=>[(p.width??10)/2+.4,3.2],
  estateGate:()=>[7.5,1.7],gate:()=>[7.5,1.7],marketArch:()=>[3.1,.25],yardScene:()=>[2.3,1.2]
}
function checkAsset(item){
  const size=extents[item.type]?.(item)
  if(!size)return
  const world=blockProxy([item]),c=Math.cos(item.yaw??0),s=Math.sin(item.yaw??0)
  for(const {data:d} of world.meshes)for(let i=0;i<d.length;i+=stride){
    const x=d[i]-item.x,z=d[i+2]-item.z,u=c*x-s*z,v=s*x+c*z
    assert(Math.abs(u)<=size[0]+.01&&Math.abs(v)<=size[1]+.01,
      `${item.type} exceeds its own bounds: ${u},${v}`)
  }
}
for(const type of ['estateGate','gate','marketArch','yardScene']){
  const item={type,x:17.5,z:0,yaw:.5,seed:13,variant:0}
  assert(blockProxy([item]).meshes.length,'missing '+type)
  checkAsset(item)
}
let peak=0,total=0,count=0,elapsed=0,straddles=0,estateCount=0
for(const seed of [0,1,1998,0xffffffff])for(let j=-4;j<4;j++)for(let i=-4;i<4;i++){
  const {plan,lots}=townBlock(seed,i,j)
  const start=performance.now(),world=blockProxy(plan)
  elapsed+=performance.now()-start
  if(plan[0].type==='townGround')checkGround(plan[0])
  if(lots[0].estate)estateCount++
  assert.equal(world.meshes.length,1)
  assert.equal(world.collision.length+world.lights.length+world.levels.length,0)
  const {data:d,index,detail}=world.meshes[0]
  assert.equal(detail,0)
  assert(d.every(Number.isFinite)&&index.every(v=>v<d.length/stride))
  if(Array.from({length:d.length/stride},(_,i)=>Math.max(Math.abs(d[i*stride]),Math.abs(d[i*stride+2]))).some(x=>x>18.001))straddles++
  for(const p of plan.slice(1)){
    assert(Math.abs(p.x)<=18.001&&Math.abs(p.z)<=18.001,'asset pivot must be owned by tile')
    checkAsset(p)
  }
  for(const line of plan.filter(p=>p.type==='streetLine'))for(const t of [-5,13]){
    const X=line.x+Math.sin(line.yaw)*t,Z=line.z+Math.cos(line.yaw)*t
    let pole=false
    for(let k=0;k<d.length;k+=stride)if(d[k+1]>12.3&&Math.hypot(X-d[k],Z-d[k+2])<.16)pole=true
    assert(pole,'Missing utility pole')
  }
  const tris=index.length/3
  assert(tris<=3500,'Distant block exceeds peak triangle budget: '+tris)
  total+=tris;peak=Math.max(peak,tris);count++
}
assert(estateCount>0&&straddles>0,'exercise multi-tile estates and straddling assets')
assert(total/count<=2000,'average triangle budget')
console.log({count,estateCount,straddles,peak,average:Math.round(total/count),msPerBlock:elapsed/count})
