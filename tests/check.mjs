import {browserTest} from '../tools/browser.mjs'
import {spawnSync} from 'node:child_process'
import {Atmosphere} from '../src/simulation/atmosphere.js'
import {landmarks} from '../src/world/neighborhood.js'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import sharp from 'sharp'

const checks=[
  ['tests/footpath.mjs'],['tests/shoulder.mjs'],['tests/yard.mjs'],['tests/gate.mjs'],
  ['tests/fascia.mjs'],['tests/bridge.mjs'],['tests/litter.mjs'],['tests/walk.mjs'],
  ['tests/intersections.mjs'],['tests/pages.mjs'],['tests/treecheck.mjs'],
  ['tests/commerce.mjs'],['tests/estate-life.mjs'],['tests/estate-plan.mjs'],['tests/sound.mjs'],['tests/world-seed.mjs'],['tests/families.mjs'],['tests/tower.mjs'],['tests/countryside.mjs'],['tests/river-belt.mjs'],
  ['tests/lakeshore.mjs'],['tests/regions.mjs'],['tests/intercity.mjs'],
  ['tests/density.mjs'],['tests/block-ground.mjs'],['tests/block-proxy.mjs'],['tests/town.mjs'],
  ['tools/build.mjs','--test'],['tools/build.mjs']
]
for(const args of checks){
  const res=spawnSync(process.execPath,args,{stdio:'inherit'})
  if(res.status!==0)throw Error(args.join(' ')+' failed')
}
const state=new Atmosphere()
let old=state.hour,days=0,weather=new Set()
for(let i=0;i<4000;i++){
  state.update(.2)
  assert(state.hour>=0&&state.hour<24)
  if(state.hour<old)days++
  old=state.hour;weather.add(state.weather)
}
assert.equal(days,1)
assert.equal(weather.size,4)
console.log('Automatic weather sequence and full solar cycle passed.')
const file=fs.readFileSync('dist/夏日回声.html','utf8')
assert(!file.includes('__tour'))
assert(!file.match(/<(?:script|link|img)[^>]+(?:src|href)\s*=\s*["'](?:https?:|[./])/i))
assert(!file.includes('D:\\Development'))
const gpu=['--enable-gpu','--enable-webgl',process.platform==='darwin'?'--use-angle=metal':'--use-angle=d3d11','--force_high_performance_gpu','--ignore-gpu-blocklist']
const pause=(p,ms=240)=>p.waitForTimeout(ms)
const capture=async(p,name)=>{
  const png=await p.screenshot({path:'work/test-'+name+'.jpg',quality:94})
  const {channels}=await sharp(png).stats()
  assert(channels[0].stdev>8,'flat frame '+name)
}
await browserTest(async p=>{
  const pose=()=>p.evaluate(()=>{const {walker:w,state:s,view:v,sound}=window.__tour;return {x:w.x,y:w.y,z:w.z,yaw:w.yaw,pitch:w.pitch,flying:w.flying,hour:s.hour,rain:s.rain,wet:s.wet,mist:s.mist,night:s.lamps,day:s.day,cycle:s.cycle,weather:s.weather,quality:v.quality,auto:s.autoWeather,frame:v.tick,locked:!!document.pointerLockElement,sound:sound.enabled,gl:v.r.getContext().getError()}})
  const snap=await pose()
  await capture(p,'start')
  assert(snap.cycle&&snap.auto)
  // Late adaptive changes must not clear a rendered frame before presentation.
  assert(await p.evaluate(()=>{
    const {view:v,state}=window.__tour, canvas=v.r.domElement
    const previous=v.scale,width=canvas.width
    v.scale=previous*.8;v.size(innerWidth,innerHeight)
    const held=canvas.width===width&&v.main.width!==width
    v.render(state)
    const applied=canvas.width===v.main.width
    v.scale=previous;v.size(innerWidth,innerHeight)
    return held&&applied
  }),'Canvas must resize on the next render')
  await p.click('#enter')
  await pause(p)
  const lock=(await pose()).locked
  await p.keyboard.down('w');await pause(p,510);await p.keyboard.up('w')
  assert((await pose()).z<snap.z-.7)
  if(lock){
    await p.mouse.move(420,361);await p.mouse.move(460,384)
    await pause(p)
    await p.keyboard.press('Escape')
    await pause(p)
    if((await pose()).locked)await p.evaluate(()=>document.exitPointerLock())
    await pause(p)
  }else await p.keyboard.press('Escape')
  assert(await p.locator('#settings').isVisible(),'settings not shown after Esc')
  console.log('entered and moved, lock on entry',lock)
  await p.click('[data-hour="21.12"]')
  const night=await pose()
  assert(night.day<.04&&!night.cycle&&night.night>.94)
  await p.click('[data-weather="2"]')
  await pause(p,1950)
  const rainy=await pose()
  assert(rainy.rain>.862&&!rainy.auto)
  await p.click('#settings .close')
  await capture(p,'wetNight')
  await p.keyboard.press('KeyM')
  await pause(p)
  assert(await p.locator('#mapPanel').isVisible())
  await capture(p,'map')
  await p.locator('.maplabel').nth(8).click()
  await pause(p)
  const atWash=await pose()
  assert(Math.abs(atWash.x-landmarks[8][1][0])<.05&&Math.abs(atWash.z-landmarks[8][1][2])<.05)
  console.log('jump to wash stand, lock after jump',atWash.locked)
  if(lock)assert(atWash.locked,'Mouse look was not restored on map arrival')
  if(atWash.locked){await p.mouse.move(560,441);await p.mouse.move(593,439);await pause(p);assert.notEqual((await pose()).yaw,atWash.yaw)}
  await p.keyboard.press('KeyF')
  await p.keyboard.down('KeyE');await pause(p,610);await p.keyboard.up('KeyE')
  assert((await pose()).y>atWash.y+1.12)
  await p.keyboard.press('KeyF');await pause(p)
  assert(!(await pose()).flying&&(await pose()).y<2.01)
  await p.keyboard.press('KeyB')
  await pause(p,550)
  assert((await pose()).sound)
  await p.keyboard.press('KeyB')
  await p.keyboard.press('KeyC')
  await pause(p,1640)
  const foggy=await pose()
  const fogTarget=new Atmosphere()
  fogTarget.changeWeather(3,true)
  assert.equal(foggy.weather,3)
  assert(foggy.mist>.58&&Math.abs(foggy.mist-fogTarget.mist)<.12&&foggy.rain<.2&&!foggy.sound)
  await p.keyboard.press('KeyP')
  await pause(p)
  assert((await pose()).cycle)
  const [photo]=await Promise.all([p.waitForEvent('download',{timeout:11000}),p.keyboard.press('KeyK')])
  assert(photo.suggestedFilename().endsWith('.png'))
  await photo.saveAs('work/photo-test.png')
  const meta=await sharp('work/photo-test.png').metadata()
  assert(meta.width>=900&&meta.height>=510)
  console.log('flight, weather, sound, time and photograph passed',meta.width,meta.height)
  await p.keyboard.press('KeyM')
  await p.keyboard.press('KeyM')
  await p.click('#options')
  await p.click('[data-hour="12"]')
  await p.click('[data-weather="0"]')
  await p.click('[data-q="2"]')
  await p.click('#ao')
  await p.click('#reflect')
  await pause(p)
  assert(await p.evaluate(()=>!window.__tour.view.sao&&!window.__tour.view.reflect))
  await p.click('#ao');await p.click('#reflect')
  await p.click('#settings .close')
  await pause(p,1200)
  await p.keyboard.press('KeyH')
  for(let i=0;i<10;i++){
    await p.keyboard.press('Digit'+((i+1)%10))
    await pause(p,174)
    const v=await pose()
    assert.equal(v.gl,0)
    assert.equal(v.quality,2)
    await capture(p,'map-'+i)
  }
  for(let i=10;i<landmarks.length;i++){
    await p.keyboard.press('KeyM')
    await p.locator('.maplabel').nth(i).click()
    await pause(p,210)
    const v=await pose(),[,point]=landmarks[i]
    assert.equal(v.gl,0)
    assert(Math.hypot(v.x-point[0],v.z-point[2])<.1,landmarks[i][0]+' map jump')
    await capture(p,'map-'+i)
  }
  console.log('rendered',landmarks.length,'map locations, precise mode')
  await p.keyboard.press('Digit1')
  await p.keyboard.down('ArrowRight');await pause(p,352);await p.keyboard.up('ArrowRight')
  await p.keyboard.press('KeyH')
  const before=await pose()
  const canLose=await p.evaluate(()=>{
    const gl=window.__tour.renderer.getContext()
    const ext=gl.getExtension('WEBGL_lose_context')
    if(!ext)return false
    ext.loseContext();setTimeout(()=>ext.restoreContext(),540)
    return true
  })
  if(canLose){
    await p.waitForFunction(()=>!window.__tour.ready())
    await p.waitForFunction(()=>window.__tour.ready(),null,{timeout:10000})
    await pause(p,850)
    const restored=await pose()
    assert(restored.frame>0&&restored.gl===0&&Math.abs(restored.yaw-before.yaw)<.01)
    await capture(p,'restored')
    console.log('restored GPU context without changing position')
  }
},{args:gpu})
await browserTest(async(p,{net})=>{
  await capture(p,'release')
  const center=await p.locator('#world').boundingBox()
  await p.mouse.move(center.width*.5,center.height*.5)
  await p.mouse.down();await p.mouse.move(center.width*.5+114,center.height*.5-37,{steps:5});await p.mouse.up()
  await pause(p)
  assert(await p.evaluate(()=>document.body.classList.contains('playing')))
  await p.click('#clock')
  await p.click('[data-hour="17.42"]')
  await p.click('[data-weather="1"]')
  await p.click('[data-q="0"]')
  await pause(p)
  assert(await p.locator('#readout').textContent()==='17:25')
  await p.click('#settings .close')
  await capture(p,'drag')
  console.log('shipped HTML, default graphics settings, network requests',net.length)
},{channel:'chrome',width:1366,height:768,prod:true})
await browserTest(async p=>{
  await capture(p,'edge')
  await p.click('#clock')
  await p.click('[data-weather="2"]')
  await p.click('[data-hour="6.3"]')
  await p.click('#settings .close')
  await pause(p,2350)
  await capture(p,'edge-shower')
},{channel:'msedge',width:1440,height:810,prod:true})
await browserTest(async p=>{
  await capture(p,'phone')
  await p.tap('#enter')
  await pause(p)
  assert(await p.locator('#stick').isVisible())
  const cdp=await p.context().newCDPSession(p)
  const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const start=await p.evaluate(()=>window.__tour.walker.z)
  const box=await p.locator('#stick').boundingBox()
  await touch('touchStart',[{x:box.x+55,y:box.y+15,id:1}])
  await pause(p,580)
  await touch('touchEnd',[])
  const end=await p.evaluate(()=>window.__tour.walker.z)
  assert(end<start-.61,'joystick did not move')
  await p.tap('#options');await p.tap('[data-fly="1"]');await p.tap('#settings .resume')
  await pause(p)
  assert(await p.locator('#flyKeys').isVisible())
  await p.tap('#mapBtn');await capture(p,'phone-map')
  console.log('phone touch emulation passed')
},{touch:true,width:390,height:844,args:gpu})
console.log('All integration checks passed.')
