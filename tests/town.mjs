import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {generateTown,parseTownSeed,townBlock,addresses,blockSize} from '../src/world/town.js'
import {makeWorld} from '../src/world/create-world.js'
import {FX,stride} from '../src/world/geometry.js'
import {Walker} from '../src/simulation/navigation.js'
import {WindowBuilder} from '../src/world/window.js'
import {townMaps} from '../src/resources/town-light.js'

for(const seed of [0,199807,0xffffffff])assert.equal(parseTownSeed('#view=1&seed='+seed),seed)
for(const hash of ['','#seed=','#seed=-1','#seed=3.5','#seed=1e3','#seed=4294967296'])
  assert.equal(parseTownSeed(hash),null)
for(const n of [-1,.5,NaN,2**32,'7'])assert.throws(()=>generateTown(n),RangeError)

// Compare the map to each block's own rotated geometry, including blocks
// translated when the streaming window is recentered.
function network({plan,roads,seed},a=0,b=0){
  const grounds=plan.filter(p=>p.type==='townGround')
  assert.equal(grounds.length,16)
  assert.equal(new Set(grounds.map(p=>p.cell)).size,16)
  const expected=grounds.flatMap(g=>g.roads.map(r=>{
    const c=Math.cos(g.yaw),s=Math.sin(g.yaw),swapped=Math.abs(s)>.5
    return {x:g.x+c*r.x+s*r.z,z:g.z+c*r.z-s*r.x,
      width:swapped?r.length:r.width,length:swapped?r.width:r.length}
  }))
  assert.equal(roads.length,expected.length)
  const lines=roads.map(({x,z,width,length},i)=>{
    const r=expected[i]
    assert(Math.hypot(x-r.x,z-r.z)<1e-6)
    assert.equal(width,r.width)
    assert.equal(length,r.length)
    const horizontal=width>length,mid=horizontal?x:z,radius=Math.max(width,length)/2
    assert(Math.min(width,length)>=3.13-1e-6&&Math.min(width,length)<=7.3+1e-6,'Road width')
    return {horizontal,axis:horizontal?z:x,lo:mid-radius,hi:mid+radius,
      point:t=>horizontal?[t,z]:[x,t]}
  })
  // Both principal axes must remain continuous across the entire window.
  // An axis may lie on either edge of a road, depending on rotation.
  for(const horizontal of [true,false]){
    const intervals=roads.filter(r=>horizontal?Math.abs(r.z+b*blockSize)<=r.length/2+1e-6:
      Math.abs(r.x+a*blockSize)<=r.width/2+1e-6)
      .map(r=>horizontal?[r.x-r.width/2,r.x+r.width/2]:[r.z-r.length/2,r.z+r.length/2])
      .sort((a,b)=>a[0]-b[0])
    let end=-72
    for(const [lo,hi] of intervals)if(lo<=end+1e-6)end=Math.max(end,hi)
    assert(end>=72-1e-6,'Gap in principal road axis for seed '+seed)
  }
  return {lines}

}

function traverse(town,world,{lines}){
  const walker=new Walker(world)
  function walk([x,z],[u,v],label){
    const count=Math.ceil(Math.hypot(u-x,v-z)/.09)
    let feet=walker.floor(x,z,Infinity)
    for(let i=0;i<=count;i++){
      const t=i/(count||1),a=x+(u-x)*t,b=z+(v-z)*t
      const [px,y,pz]=walker.resolve(a,b,feet)
      if(!(Math.hypot(px-a,pz-b)<1e-5&&Number.isFinite(y)&&y>=feet-.44&&y<=feet+.345&&Math.abs(y-feet)<=.12))
        assert.fail(`seed ${town.seed} blocked on ${label} near ${a},${b} at ${y}`)
      feet=y
    }
  }
  // Exercise each actual road in both directions, including all its seams.
  for(const [i,{point,lo,hi}] of lines.entries()){
    if(Math.abs(lines[i].axis)>world.travelLimit)continue
    const a=point(Math.max(lo,-world.travelLimit)),b=point(Math.min(hi,world.travelLimit))
    walk(a,b,'road '+i)
    walk(b,a,'road '+i+' return')
  }
  assert(town.landmarks.length)
  const [,origin]=town.landmarks[0]
  assert(Math.max(Math.abs(origin[0]),Math.abs(origin[2]))<=5.4,'Central landmark must be at the main crossing')
  assert(town.roads.filter(r=>Math.abs(origin[0]-r.x)<=r.width/2+1e-6&&Math.abs(origin[2]-r.z)<=r.length/2+1e-6).length>=1,'Central landmark must be on a road')
  // Flood the walkable surface from the crossing, respecting the same step
  // and collision limits as the player. Yard-path landmarks need not be on
  // asphalt; each must connect to the crossing through walkable space.
  const step=.6,limit=Math.floor((world.travelLimit-5.4)/step),side=2*limit+1,ox=origin[0],oz=origin[2]
  const seen=new Uint8Array(side*side),queue=[[0,0]],key=(i,j)=>(j+limit)*side+i+limit
  seen[key(0,0)]=1
  for(let head=0;head<queue.length;head++){
    const [i,j]=queue[head],x=ox+i*step,z=oz+j*step,feet=walker.floor(x,z,Infinity)
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const u=i+di,v=j+dj
      if(Math.abs(u)>limit||Math.abs(v)>limit||seen[key(u,v)])continue
      const X=ox+u*step,Z=oz+v*step,mx=(x+X)/2,mz=(z+Z)/2
      const [ax,mid,az]=walker.resolve(mx,mz,feet)
      if(Math.hypot(ax-mx,az-mz)>.001||mid<feet-.44||mid>feet+.345)continue
      const [px,y,pz]=walker.resolve(X,Z,mid)
      if(Math.hypot(px-X,pz-Z)>.001||y<mid-.44||y>mid+.345)continue
      seen[key(u,v)]=1;queue.push([u,v])
    }
  }
  for(const [name,[x,y,z],target] of town.landmarks){
    assert([x,y,z,...target].every(Number.isFinite)&&Math.max(Math.abs(x),Math.abs(z))<=world.travelLimit)
    const feet=walker.floor(x,z,Infinity),[px,,pz]=walker.resolve(x,z,feet)
    assert(Math.hypot(px-x,pz-z)<.001,name+' is obstructed')
    let connected=false
    for(let i=Math.floor((x-ox)/step)-1;i<=Math.ceil((x-ox)/step)+1;i++)for(let j=Math.floor((z-oz)/step)-1;j<=Math.ceil((z-oz)/step)+1;j++){
      if(Math.abs(i)>limit||Math.abs(j)>limit||!seen[key(i,j)]||Math.hypot(ox+i*step-x,oz+j*step-z)>1)continue
      const n=Math.ceil(Math.hypot(ox+i*step-x,oz+j*step-z)/.09)
      let h=feet,clear=true
      for(let k=1;k<=n;k++){
        const X=x+(ox+i*step-x)*k/n,Z=z+(oz+j*step-z)*k/n,[a,b,c]=walker.resolve(X,Z,h)
        if(Math.hypot(a-X,c-Z)>.001||b<h-.44||b>h+.345){clear=false;break}
        h=b
      }
      if(clear)connected=true
    }
    assert(connected,name+' is disconnected from the main crossing')
  }
}

// Measure the walking strip immediately in front of each actual door.
// Its light sits 66 cm inside the lip of the step, in the shop's own frame.
function approaches(plan,meshes,seed,ci,cj){
  const shops=plan.filter(p=>p.type==='highStreet').map(item=>{
    const [x,,z]=makeWorld([item]).lights.find(l=>l[4]===1)
    return {x,z,c:Math.cos(item.yaw),s:Math.sin(item.yaw),faces:[]}
  })
  const surfaces=[...meshes],queried=new Set(['0,0'])
  for(const {x,z,c,s} of shops)for(const u of [-.55,.55])for(const v of [.61,1.55]){
    const i=Math.floor((18+x+c*u+s*v)/36),j=Math.floor((18+z-s*u+c*v)/36)
    const tag=i+','+j
    if(queried.has(tag))continue
    queried.add(tag)
    const next=townBlock(seed,ci+i,cj+j).plan.map(p=>({...p,x:p.x+36*i,z:p.z+36*j}))
    surfaces.push(...makeWorld([next[0]],next).meshes)
  }
  for(const {data:d,index} of surfaces)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride
    if(d[a+12]!==FX.paver)continue
    const b=index[i+1]*stride,c=index[i+2]*stride
    if((d[b+2]-d[a+2])*(d[c]-d[a])<=(d[b]-d[a])*(d[c+2]-d[a+2]))continue
    for(const shop of shops)if(Math.abs(shop.x-d[a])<2.5&&Math.abs(shop.z-d[a+2])<2.5)
      shop.faces.push([a,b,c].map(k=>[d[k],d[k+2]]))
  }
  for(const {x,z,c,s,faces} of shops){
    let hits=0,n=0
    for(let u=-.5;u<=.5;u+=.11)for(let v=.68;v<=1.51;v+=.083){
      const X=x+u*c+v*s,Z=z-u*s+v*c
      n++
      if(faces.some(t=>t.every(([a,b],j)=>{
        const [p,q]=t[(j+1)%3]
        return (q-b)*(X-a)-(p-a)*(Z-b)>=0
      })))hits++
    }
    assert(hits>.7*n,'Misaligned paving at shop near '+x+','+z)
  }
  return shops.length
}

function snapshot(seed,recenter=false){
  const town=generateTown(seed),lines=network(town)
  assert.deepEqual(town,generateTown(seed))
  const cellGround=new Map(town.plan.filter(p=>p.type==='townGround').map(p=>[p.cell,p]))
  for(const p of town.plan){
    assert(p.type&&[p.x,p.z,p.yaw].every(Number.isFinite))
    assert.equal(p.seed>>>0,p.seed,p.type+' needs its own seed')
    if(p.type==='streetLine'||p.verge){
      const g=cellGround.get(p.cell), cs=g?.lots?.[0]?.corners??[g?.y??0]
      assert(p.y>=Math.min(...cs)-.05&&p.y<=Math.max(...cs)+.05,p.type+' elevation')
    }
  }
  // Exercise the same per-block height raster and translated metadata as the
  // worker. Node cannot import the browser's virtual worker module.
  const builder=new WindowBuilder(seed),previous=new Map()
  if(recenter){
    // Arrive from a diagonally adjacent window. Nine full blocks survive
    // and seven previously distant blocks must acquire new detail.
    network(generateTown(seed,-1,1),-1,1)
    const {message}=builder.build(-1,1,[])
    for(const block of message.blocks)previous.set(block.key,block.tile)
  }
  const {message:world}=builder.build(0,0,[...previous.keys()])
  const geometry=createHash('sha256')
  const blocks=new Map(world.blocks.map(block=>[block.key,block]))
  world.surfaces=[]
  let stores=0,reused=0
  for(const {i,j,x,z,key} of addresses(0,0)){
    const block=blocks.get(key),{plan}=townBlock(seed,i,j)
    assert(block&&block.x===x&&block.z===z)
    assert.deepEqual(town.plan.filter(p=>p.cell===key),plan.map(p=>({...p,x:p.x+x,z:p.z+z,cell:key})))
    if(!block.tile)reused++
    const {meshes,heights}=block.tile??previous.get(key)
    assert(meshes.length)
    stores+=approaches(plan,meshes,seed,i,j)
    const side=blockSize*8
    assert.equal(heights.length,side*side)
    world.surfaces.push((X,Z)=>{
      const u=Math.floor((X-x+blockSize/2)*8),v=Math.floor((Z-z+blockSize/2)*8)
      return u>=0&&u<side&&v>=0&&v<side?heights[v*side+u]*.001:null
    })
    geometry.update(heights)
    for(const {data,index,detail} of meshes){
      assert.equal(data.length%stride,0)
      assert.equal(index.length%3,0)
      for(let i=0;i<data.length;i++)if(!Number.isFinite(data[i]))assert.fail('nonfinite town vertex')
      for(let i=0;i<index.length;i++)if(index[i]*stride>=data.length)assert.fail('invalid town index')
      geometry.update(JSON.stringify([detail,data.length,index.length])).update(data).update(index)
    }
  }
  assert.equal(reused,recenter?9:0,'Unexpected reuse of nearby blocks')
  assert.equal(stores,town.plan.filter(p=>p.type==='highStreet').length)
  assert(stores>0)
  traverse(town,world,lines)
  for(const group of [world.collision,world.levels,world.lights,world.contacts,world.clocks])
    assert(group.every(record=>record.every(Number.isFinite)),'nonfinite block metadata')
  geometry.update(JSON.stringify([world.collision,world.levels,world.lights]))
  const {uIrr,uSunBounce,uContact,visibility}=townMaps(world.fields)
  assert.equal(visibility,null)
  assert.equal(uIrr.image.data.length,164*34*164*4)
  assert.equal(uSunBounce.image.data.length,96*24*9*96*4)
  assert(world.lights.length)
  for(const [x,y,z,power,kind] of world.lights){
    assert([x,y,z,power].every(Number.isFinite)&&power>0&&(kind===0||kind===1))
    // Check warm and cool channels around each fixture, including lamps
    // near a wall with their nearest probe inside a collision box.
    let peak=0
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      const cell=Math.floor(x+82)+i+164*(Math.floor((y+.085)/.75)+j+34*(Math.floor(z+82)+k))
      peak=Math.max(peak,uIrr.image.data[cell*4+2+kind])
    }
    assert(peak>0,`seed ${seed} missing lamp field at ${x},${y},${z}`)
  }
  const hash=map=>createHash('sha256').update(map.image.data).digest('hex')
  return {geometry:geometry.digest('hex'),skyAndLights:hash(uIrr),bounce:hash(uSunBounce),contact:hash(uContact)}
}

// Exercise all quarter turns without tying any particular seed to a heading.
const turns=new Map()
for(let seed=0;seed<64&&turns.size<4;seed++){
  const town=generateTown(seed)
  const turn=Math.round(town.plan.find(p=>p.type==='townGround').yaw*2/Math.PI)
  if(!turns.has(turn))turns.set(turn,seed)
}
assert.equal(turns.size,4,'missing street orientations')
const first=snapshot(0)
for(const seed of turns.values())if(seed){
  const other=snapshot(seed)
  for(const key in first)assert.notEqual(first[key],other[key],key+' ignored the seed')
}
assert.deepEqual(snapshot(0,true),first,'Returning to the same streets changed the scene')
console.log('Four town rotations, connected streets, paved entrances, lighting and window reuse passed')
