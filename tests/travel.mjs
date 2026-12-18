// Drive the shipped input loop. The farther end of this route is outside
// even the starting proxy ring, so Home must recreate the original meshes.
import {browserTest} from '../tools/browser.mjs'
import {blockSize,nearRing,farRing} from '../src/world/town.js'
import {V3WindowBuilder} from '../src/world/v3/compile.js'
import assert from 'node:assert/strict'

const seed=731
await browserTest(async p=>{
  await p.goto(p.url().split('#')[0]+'#seed='+seed)
  await p.reload()
  await p.waitForFunction(()=>window.__tour?.ready()&&__tour.stream,null,{timeout:45000})
  const position=()=>p.evaluate(size=>{
    const {walker:w,stream:t,view:v}=__tour
    let near=0,bytes=0
    for(const tile of t.active.values()){
      if(tile.heights)near++
      for(const mesh of tile.meshes)bytes+=mesh.data.byteLength+mesh.index.byteLength
    }
    return {x:w.x+size*t.a,z:w.z+size*t.b,a:t.a,b:t.b,active:t.active.size,near,bytes,
      textures:v.r.info.memory.textures,gl:v.r.getContext().getError(),moves:t.moves}
  },blockSize)
  const signature=()=>p.evaluate(async()=>{
    const {stream:t,view:v}=__tour
    const tile=t.active.get('near/0/0')
    const arrays=[tile.heights,...tile.meshes.flatMap(m=>[m.data,m.index]),v.u.uIrr.value.image.data]
    return Promise.all(arrays.map(async buffer=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)))))
  })
  const start=await position(),hash=await signature()
  const check=data=>{
    assert.equal(data.active,4*farRing*farRing)
    assert.equal(data.near,4*nearRing*nearRing)
    assert.equal(data.gl,0)
    assert.equal(data.b,0)
    assert(Math.abs(start.z-data.z)<.05,'Jump sideways during travel')
    assert(data.textures<start.textures+12,'Textures not released')
  }
  check(start)
  const epoch=await p.evaluate(()=>{
    const {walker,state,view}=__tour
    state.cycle=false
    walker.yaw=-Math.PI/2
    walker.pitch=0
    const samples=window.intervals=[]
    let last=performance.now(),moves=0
    function observe(now){
      const n=__tour.stream.moves
      samples.push([now-last,moves!==n])
      last=now;moves=n
      if(n<12)requestAnimationFrame(observe)
    }
    requestAnimationFrame(observe)
    return performance.timeOrigin
  })
  await p.keyboard.down('Shift')
  await p.keyboard.down('KeyW')
  // First cross a junction on foot, then cover the long stretch at flight speed.
  await p.waitForFunction(()=>__tour.stream.a>=1,null,{timeout:30000})
  check(await position())
  await p.keyboard.up('KeyW')
  await p.keyboard.up('Shift')
  await p.keyboard.press('KeyF')
  // Changing movement modes calls Walker.stop(), clearing all inputs.
  assert(await p.evaluate(()=>__tour.walker.flying))
  await p.keyboard.down('Shift')
  await p.keyboard.down('KeyW')
  await p.waitForFunction(limit=>__tour.stream.a>=limit,farRing+1,{timeout:100000})
  await p.keyboard.up('KeyW')
  await p.keyboard.up('Shift')
  const end=await position()
  check(end)
  assert(end.x>blockSize*farRing)
  assert(!await p.evaluate(()=>__tour.stream.active.has('near/0/0')))
  const v3End=new V3WindowBuilder(seed).build(end.a,end.b,[],{needRays:false}).message
  await p.keyboard.press('KeyM')
  assert.deepEqual(await p.locator('.maplabel').allTextContents(),v3End.landmarks.map(([name],i)=>i<10?(i+1)%10+name:name))
  await p.keyboard.press('Escape')
  await p.keyboard.press('Home')
  await p.waitForFunction(()=>!__tour.stream.home&&__tour.stream.a===0,null,{timeout:30000})
  const back=await position()
  check(back)
  assert.equal(back.x,start.x)
  assert.equal(back.bytes,start.bytes)
  assert.equal(await p.evaluate(()=>performance.timeOrigin),epoch,'Travel reloaded the document')
  assert.deepEqual(await signature(),hash,'Home changed geometry, ground or lighting')
  const timing=await p.evaluate(()=>{
    const times=window.intervals.map(v=>v[0]).sort((a,b)=>a-b)
    return {frames:times.length,medianMs:Math.round(times[times.length>>1]),p95Ms:Math.round(times[Math.floor(.95*times.length)]),
      maxMs:Math.round(times.at(-1)),rebaseMs:intervals.filter(v=>v[1]).map(v=>Math.round(v[0]))}
  })
  console.log('Offline walk, flight and Home passed',start,end,back,timing)
},{width:960,height:540,args:['--enable-gpu','--enable-webgl','--ignore-gpu-blocklist']})
