import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import path from 'node:path'

const args=process.argv.slice(2),both=args.includes('--both')
const input=process.env.XR_TEST_FILE||args.find(arg=>arg!=='--both')||'work/test.html'
const file=path.resolve(input),seeds=both?[null,'731']:[process.env.SEED||null]
const browser=await chromium.launch({
  channel:process.env.BROWSER||'chrome',headless:true,
  args:['--enable-gpu','--enable-webgl',...(process.platform==='darwin'?['--use-angle=metal']:[]),'--ignore-gpu-blocklist']
})
async function run(seed){
  const page=await browser.newPage({viewport:{width:800,height:600}}),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  try{
  await page.addInitScript({path:'tests/xr-teleport-mock.mjs'})
  await page.goto(pathToFileURL(file).href+(seed?`#seed=${seed}`:''))
  await page.waitForFunction(()=>window.__tour?.xr&&window.__tour.ready(),null,{timeout:120000})
  await page.evaluate(async()=>{window.clockTime=0;Object.defineProperty(performance,'now',{configurable:true,value:()=>clockTime});await __tour.xr.toggle();mockXR.step(100)})
  await page.waitForFunction(()=>!!__tour.xr.teleport)
  await page.evaluate(()=>{window.demo=__tour.xr.teleport})
  assert.equal(await page.evaluate(()=>mockXR.layerOptions.ignoreDepthValues),true)
  // Search a few actual facing directions; the route and floor stay unchanged.
  const chosen=await page.evaluate(()=>{
    for(let i=0;i<8;i++){
      __tour.walker.yaw=i*Math.PI/4;clockTime=0;mockXR.emit('selectstart');clockTime=200;mockXR.step(100)
      if(demo.preview&&demo.ring?.visible)return {yaw:__tour.walker.yaw,preview:demo.preview.preview,position:[__tour.walker.x,__tour.walker.floorY,__tour.walker.z]}
      mockXR.emit('selectend')
    }
    return null
  })
  console.log('candidate',JSON.stringify(chosen));assert(chosen,'at least one actual 2–4m route must be available')
  await page.evaluate(()=>{
    window.firstRing=demo.ring;window.ringDisposals=[0,0]
    firstRing.geometry.addEventListener('dispose',()=>ringDisposals[0]++)
    firstRing.material.addEventListener('dispose',()=>ringDisposals[1]++)
  })
  const reads=await page.evaluate(()=>{
    const gl=mockXR.session.layer.gl,w=mockXR.eyeSize*2,h=mockXR.eyeSize
    const pixels=()=>{const a=new Uint8Array(w*h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,mockXR.session.layer.framebuffer);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a);gl.bindFramebuffer(gl.FRAMEBUFFER,null);return a}
    const withRing=pixels();demo.ring.material.visible=false;mockXR.step(100);const withoutRing=pixels();demo.ring.material.visible=true;const counts=[0,0]
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const j=(y*w+x)*4;if(Math.abs(withRing[j]-withoutRing[j])+Math.abs(withRing[j+1]-withoutRing[j+1])+Math.abs(withRing[j+2]-withoutRing[j+2])>18)counts[x<w/2?0:1]++}
    return {counts,error:gl.getError()}
  })
  console.log('stereo pixel differences',JSON.stringify(reads));assert(reads.counts.every(n=>n>3),'ring must draw in both eyes');assert.equal(reads.error,0)
  // An actual Walker collider across the approved segment blocks the target.
  await page.evaluate(()=>{
    const w=__tour.walker,p=demo.preview.preview,mx=(w.x+p.x)/2,mz=(w.z+p.z)/2
    const wall=[mx,w.floorY+1,mz,.5,1,.5,1,0],grid=(x,z)=>Math.floor(x/6)*4096+Math.floor(z/6)
    window.savedWalls=new Map()
    for(const x of [mx-2,mx,mx+2])for(const z of [mz-2,mz,mz+2]){const key=grid(x,z);if(!savedWalls.has(key))savedWalls.set(key,w.walls.get(key));w.walls.set(key,[...(savedWalls.get(key)||[]),wall])}
    clockTime=205;mockXR.step(100)
  })
  const blocked=await page.evaluate(()=>({preview:demo.preview,visible:demo.ring?.visible,x:__tour.walker.x,z:__tour.walker.z}))
  assert(!blocked.preview&&!blocked.visible,'wall rejects target and hides ring')
  await page.evaluate(()=>{mockXR.emit('select');mockXR.emit('selectend');for(const [key,value] of savedWalls)value?__tour.walker.walls.set(key,value):__tour.walker.walls.delete(key)})
  assert.equal(await page.evaluate(()=>__tour.walker.x),chosen.position[0]);assert.equal(await page.evaluate(()=>__tour.walker.z),chosen.position[2])
  // Reset cancels the hold even if a late select arrives.
  await page.evaluate(()=>{clockTime=210;mockXR.emit('selectstart');clockTime=410;mockXR.step(100);__tour.xr.space.dispatchEvent(new Event('reset'));mockXR.emit('select');mockXR.emit('selectend')})
  const reset=await page.evaluate(()=>({x:__tour.walker.x,z:__tour.walker.z,ring:!!demo.ring,held:demo.held}))
  assert.equal(reset.x,chosen.position[0]);assert.equal(reset.z,chosen.position[2]);assert(!reset.ring&&!reset.held)
  await page.evaluate(()=>{clockTime=420;mockXR.step(100);mockXR.emit('selectstart');clockTime=620;mockXR.step(100)})
  assert(await page.evaluate(()=>!!demo.preview&&demo.ring.visible))
  assert(await page.evaluate(()=>demo.ring===firstRing),'ring resources are reused across holds')
  // A controller flick at release must not substitute a different valid
  // landing point for the last visible marker while the head stays still.
  await page.evaluate(()=>{mockXR.pitch=-.38;clockTime=625;mockXR.emit('select');mockXR.emit('selectend');mockXR.pitch=-.35})
  const flick=await page.evaluate(()=>({x:__tour.walker.x,z:__tour.walker.z,ring:!!demo.ring}))
  assert.equal(flick.x,chosen.position[0]);assert.equal(flick.z,chosen.position[2]);assert(!flick.ring)
  await page.evaluate(()=>{clockTime=630;mockXR.emit('selectstart');clockTime=830;mockXR.step(100)})
  assert(await page.evaluate(()=>!!demo.preview&&demo.ring.visible))
  await page.evaluate(()=>{clockTime=840;mockXR.emit('selectend')})
  const cancelled=await page.evaluate(()=>({x:__tour.walker.x,z:__tour.walker.z,ring:!!demo.ring}))
  assert.equal(cancelled.x,chosen.position[0]);assert.equal(cancelled.z,chosen.position[2]);assert.equal(cancelled.ring,false)
  await page.evaluate(()=>{clockTime=300;mockXR.emit('selectstart');clockTime=500;mockXR.step(100)})
  const valid=await page.evaluate(()=>({preview:demo.preview?.preview,ring:demo.ring?.visible}))
  assert(valid.preview&&valid.ring)
  await page.evaluate(()=>{clockTime=510;mockXR.emit('select');mockXR.emit('selectend')})
  const moved=await page.evaluate(()=>({x:__tour.walker.x,z:__tour.walker.z,yaw:__tour.walker.yaw,ring:!!demo.ring}))
  assert(Math.hypot(moved.x-valid.preview.x,moved.z-valid.preview.z)<.001);assert.equal(moved.yaw,chosen.yaw);assert.equal(moved.ring,false)
  // Tracking loss/blur after holding must cancel and cannot move on select.
  await page.evaluate(()=>{clockTime=600;mockXR.emit('selectstart');clockTime=800;mockXR.step(100);window.beforeLoss=[__tour.walker.x,__tour.walker.z];mockXR.pose=false;clockTime=810;mockXR.step(100);mockXR.emit('select');mockXR.emit('selectend')})
  const lost=await page.evaluate(()=>({position:[__tour.walker.x,__tour.walker.z],before:beforeLoss,ring:!!demo.ring,held:demo.held}));assert.deepEqual(lost.position,lost.before);assert(!lost.ring&&!lost.held)
  await page.evaluate(()=>{mockXR.pose=true;mockXR.step(100);clockTime=1000;mockXR.emit('selectstart');mockXR.session.visibilityState='visible-blurred';mockXR.session.dispatchEvent(new Event('visibilitychange'));mockXR.emit('select');mockXR.emit('selectend')})
  const blurred=await page.evaluate(()=>({position:[__tour.walker.x,__tour.walker.z],ring:!!demo.ring,held:demo.held}));assert.deepEqual(blurred.position,lost.position);assert(!blurred.ring&&!blurred.held)
  // Normal stick locomotion continues while the trigger is held.
  const stick=await page.evaluate(()=>{
    mockXR.session.visibilityState='visible';clockTime=1100;mockXR.emit('selectstart');mockXR.step(120)
    const before=[__tour.walker.x,__tour.walker.z];mockXR.left[3]=-1;clockTime=1120;mockXR.step(140);mockXR.left[3]=0
    const after=[__tour.walker.x,__tour.walker.z];mockXR.emit('selectend');return {before,after}
  })
  assert(Math.hypot(stick.after[0]-stick.before[0],stick.after[1]-stick.before[1])>0,'stick moves while aiming')
  // Input disconnect cancels without committing a late select.
  await page.evaluate(()=>{clockTime=1200;mockXR.emit('selectstart');clockTime=1400;mockXR.step(140);window.beforeDisconnect=[__tour.walker.x,__tour.walker.z];const event=new Event('inputsourceschange');Object.defineProperty(event,'removed',{value:[mockXR.session.source]});mockXR.session.dispatchEvent(event);mockXR.emit('select');mockXR.emit('selectend')})
  const disconnected=await page.evaluate(()=>({position:[__tour.walker.x,__tour.walker.z],before:beforeDisconnect,held:demo.held,ring:!!demo.ring}));assert.deepEqual(disconnected.position,disconnected.before);assert(!disconnected.held&&!disconnected.ring)
  await page.evaluate(async()=>{await mockXR.session.end()})
  await page.waitForTimeout(500)
  const restored=await page.evaluate(()=>({presenting:__tour.xr.presenting,ring:!!demo.ring,gl:__tour.renderer.getContext().getError()}));assert(!restored.presenting&&!restored.ring);assert.equal(restored.gl,0)
  assert.deepEqual(await page.evaluate(()=>ringDisposals),[1,1],'ring resources disposed exactly once on exit')
  await page.evaluate(async()=>{await __tour.xr.toggle();mockXR.step(2000)})
  await page.waitForFunction(()=>!!__tour.xr.teleport)
  await page.evaluate(async()=>{window.demo=__tour.xr.teleport;clockTime=2100;mockXR.emit('selectstart');await mockXR.session.end()})
  const reentry=await page.evaluate(()=>({presenting:__tour.xr.presenting,ring:!!demo.ring,held:demo.held,gl:__tour.renderer.getContext().getError()}));assert(!reentry.presenting&&!reentry.ring&&!reentry.held);assert.equal(reentry.gl,0)
  assert.deepEqual(await page.evaluate(()=>mockXR.opaqueViolations),[],'runtime framebuffer attachments must not be inspected, modified or deleted')
  assert.deepEqual(errors,[])
  console.log(`XR teleport browser passed: ${seed===null?'Dongfeng':`seed ${seed}`}`)
  }finally{await page.close()}
}
try{
  for(const seed of seeds)await run(seed)
}finally{await browser.close()}
