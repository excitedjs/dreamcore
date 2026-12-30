// Candidate permanent regression: real mouse/key/touch with mock WebXR and a
// native GL framebuffer. It does not emulate an opaque compositor/headset.
import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
const file=path.resolve(process.env.XR_INPUT_FILE||'work/test.html')
const url=pathToFileURL(file).href+'#seed=731'
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,
  args:['--enable-gpu','--enable-webgl',...(process.platform==='darwin'?['--use-angle=metal']:[]),'--ignore-gpu-blocklist']})
async function open(options){
  const context=await browser.newContext(options),page=await context.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript({path:'tests/xr-teleport-mock.mjs'})
  await page.goto(url)
  await page.waitForFunction(()=>window.__tour?.ready()&&__tour.xr,null,{timeout:120000})
  await page.waitForSelector('#title .xr-button:not([hidden]):not([disabled])')
  return {context,page,errors}
}
async function enter(page){
  await page.click('#title .xr-button')
  await page.waitForFunction(()=>__tour.xr.presenting)
  await page.evaluate(()=>mockXR.step())
}
async function state(page){return page.evaluate(()=>{
  const {walker:w,view:v,stream:s,xr,renderer}=__tour
  return {presenting:xr.presenting,flying:w.flying,world:[w.x+(s?.a??0)*36,w.z+(s?.b??0)*36],
    yaw:w.yaw,pitch:w.pitch,quality:v.quality,size:[v.main.width,v.main.height],keys:[...w.keys],
    settings:!document.querySelector('#settings').hidden,
    touch:getComputedStyle(document.querySelector('#touch')).display,
    inert:['world','tools','touch','settings','mapPanel'].map(id=>document.getElementById(id).inert),
    pointer:!!document.pointerLockElement,gl:renderer.getContext().getError(),focus:document.activeElement?.id,
    mirror:['tools','lookHint','tips'].map(id=>getComputedStyle(document.getElementById(id)).display)}
})}
try{
  const d=await open({viewport:{width:800,height:600}}),p=d.page
  try{
    await enter(p)
    const initial=await state(p)
    assert(initial.inert.every(Boolean));assert.equal(initial.touch,'none');assert.equal(initial.gl,0)
    assert(initial.mirror.every(x=>x==='none'));assert(await p.locator('#xrExit').isVisible())
    await p.evaluate(()=>{mockXR.left[3]=-1;mockXR.step(performance.now()+30);mockXR.left[3]=0})
    const controlled=await state(p)
    assert.notDeepEqual(controlled.world,initial.world,'left controller keeps working')
    await p.mouse.move(420,300);await p.mouse.down();await p.mouse.move(470,320,{steps:3});await p.mouse.up()
    await p.keyboard.press('f');await p.keyboard.press('2');await p.keyboard.press('Home')
    await p.evaluate(()=>{window.escapePrevented=null;window.addEventListener('keydown',e=>{if(e.code==='Escape')window.escapePrevented=e.defaultPrevented})})
    await p.keyboard.press('Escape')
    assert.equal(await p.evaluate(()=>escapePrevented),false,'system Escape is not prevented')
    const afterKeys=await state(p)
    for(const k of ['world','yaw','pitch','flying','quality','size'])assert.deepEqual(afterKeys[k],controlled[k],k)
    assert.equal(afterKeys.settings,false);assert.equal(afterKeys.pointer,false)
    assert.equal(await p.locator('#options').isVisible(),false)
    assert.equal((await state(p)).settings,false,'screen settings cannot open during XR')
    await p.click('#xrExit')
    await p.waitForFunction(()=>!__tour.xr.presenting)
    const exited=await state(p)
    assert(exited.inert.every(x=>!x));assert.equal(exited.gl,0)
    assert.deepEqual(exited.keys,[]);assert.notEqual(exited.focus,'xrExit')
    assert.equal(await p.locator('#xrExit').isVisible(),false)
    await p.keyboard.press('f');assert.equal((await state(p)).flying,true,'desktop input restored')
    await p.keyboard.press('f')
    await p.keyboard.press('Escape');assert.equal((await state(p)).settings,true)
    await p.locator('[data-q="3"]').click();assert.equal((await state(p)).quality,3)
    // Denied entry leaves the settings and desktop controls usable.
    const beforeDenied=await state(p)
    await p.evaluate(()=>{mockXR.reject=true})
    await p.click('#settings .xr-button')
    await p.waitForFunction(()=>document.querySelector('.xr-status').textContent.startsWith('无法进入'))
    const denied=await state(p);assert.equal(denied.presenting,false);assert.deepEqual(denied.inert,beforeDenied.inert)
    await p.evaluate(()=>{mockXR.reject=false})
    await p.click('#settings .xr-button');await p.waitForFunction(()=>__tour.xr.presenting)
    await p.evaluate(()=>{mockXR.step();const original=__tour.xr.render;__tour.xr.render=()=>{throw Error('injected input regression')};mockXR.step();__tour.xr.render=original})
    await p.waitForFunction(()=>!__tour.xr.presenting)
    const failed=await state(p);assert(failed.inert.every(x=>!x));assert.equal(failed.gl,0)
    await p.keyboard.press('f');assert.equal((await state(p)).flying,true,'input restored after XR failure')
    await p.keyboard.press('f');await p.keyboard.press('Escape')
    await p.click('#settings .xr-button');await p.waitForFunction(()=>__tour.xr.presenting)
    await p.evaluate(()=>mockXR.step())
    await p.evaluate(()=>new Promise((resolve,reject)=>{
      const gl=__tour.renderer.getContext(),ext=gl.getExtension('WEBGL_lose_context')
      if(!ext){reject(Error('WEBGL_lose_context required'));return}
      __tour.renderer.domElement.addEventListener('webglcontextlost',()=>{
        setTimeout(()=>{ext.restoreContext();resolve()},150)
      },{once:true})
      ext.loseContext()
    }))
    await p.waitForFunction(()=>!__tour.xr.session&&__tour.ready(),null,{timeout:30000})
    const recovered=await state(p);assert(recovered.inert.every(x=>!x));assert.equal(recovered.gl,0)
    await p.keyboard.press('f');assert.equal((await state(p)).flying,true,'input restored after context loss')
    assert.deepEqual(d.errors,[])
    console.log('desktop XR input, exit, denial, frame failure and context loss PASS')
  }finally{await d.context.close()}
  const mobile=await open({viewport:{width:568,height:320},hasTouch:true,isMobile:true}),m=mobile.page
  try{
    await enter(m)
    const active=await state(m);assert.equal(active.touch,'none');assert(active.inert.every(Boolean))
    assert(active.mirror.every(x=>x==='none'));assert(await m.locator('#xrExit').isVisible())
    await m.touchscreen.tap(70,250)
    const after=await state(m);assert.deepEqual(after.world,active.world);assert.equal(after.yaw,active.yaw)
    await m.click('#xrExit');await m.waitForFunction(()=>!__tour.xr.presenting)
    const exited=await state(m);assert.equal(exited.touch,'block');assert(exited.inert.every(x=>!x))
    assert.deepEqual(exited.keys,[]);assert.notEqual(exited.focus,'xrExit')
    assert.equal(exited.gl,0);assert.deepEqual(mobile.errors,[])
    console.log('touch controls hidden during XR and restored on exit PASS')
  }finally{await mobile.context.close()}
}finally{await browser.close()}
