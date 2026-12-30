// Browser regression for build:test, with existing native-GL XR mock.
// SCENE_ENTRY_FILE selects a different TEST build; the mock is not a headset.
import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

const file=path.resolve(process.env.SCENE_ENTRY_FILE||'work/test.html')
const root=pathToFileURL(file).href
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,
  args:['--enable-gpu','--enable-webgl',...(process.platform==='darwin'?['--use-angle=metal']:[]),'--ignore-gpu-blocklist']})
const cases=[
  ['seed=731','东关修理铺街',[17.51171875,-.849609375]],
  ['seed=42','长川工人文化宫',[3.6044921875,-36.5234375]],
  ['dongfeng','冰棍车',[.71,23.69]]
]
async function open(hash,mock=false){
  const page=await browser.newPage({viewport:{width:800,height:600}}),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  if(mock)await page.addInitScript({path:'tests/xr-teleport-mock.mjs'})
  await page.goto(root+hash)
  await page.waitForFunction(()=>window.__tour?.ready()&&window.__tour.xr,null,{timeout:120000})
  await page.waitForTimeout(3000)
  return {page,errors}
}
async function state(page){return page.evaluate(()=>{
  const {walker:w,stream:s,state,renderer,xr}=window.__tour
  return {world:[w.x+(s?.a??0)*36,w.z+(s?.b??0)*36],eye:w.y,yaw:w.yaw,pitch:w.pitch,
    anchor:s?[s.a,s.b]:null,hour:state.hour,cycle:state.cycle,weather:state.weather,auto:state.autoWeather,
    playing:document.body.classList.contains('playing'),pointer:!!document.pointerLockElement,
    presenting:xr.presenting,gl:renderer.getContext().getError(),hash:location.hash}
})}
const near=(a,b)=>Math.abs(a-b)<.002
try{
  for(const [world,name,position] of cases){
    const hash=`#${world}&stop=${encodeURIComponent(name)}&time=18%3A28`
    const {page,errors}=await open(hash,true)
    try{
      const initial=await state(page)
      assert(initial.world.every((v,i)=>near(v,position[i])),JSON.stringify(initial))
      assert(near(initial.hour,18+28/60));assert.equal(initial.cycle,false)
      assert.equal(initial.weather,0);assert.equal(initial.auto,false)
      assert.equal(initial.playing,false);assert.equal(initial.pointer,false);assert.equal(initial.presenting,false)
      assert.equal(initial.gl,0)
      await page.reload();await page.waitForFunction(()=>window.__tour?.ready(),null,{timeout:120000})
      await page.waitForTimeout(3000)
      assert.deepEqual((await state(page)).world,initial.world,'reload/share should restore the station')
      if(world==='seed=42'){
        await page.keyboard.press('Home')
        await page.waitForFunction(()=>{const s=__tour.stream;return !s.home&&!s.busy&&s.a===0&&s.b===0},null,{timeout:120000})
        assert.notDeepEqual((await state(page)).world,initial.world,'Home returns the normal origin')
      }
      if(world==='dongfeng'){
        await page.click('#enter')
        assert.equal((await state(page)).playing,true,'a real welcome click starts ordinary roaming')
      }
      if(world==='seed=731'){
        await page.waitForSelector('#title .xr-button:not([hidden]):not([disabled])')
        await page.click('#title .xr-button')
        await page.waitForFunction(()=>__tour.xr.presenting)
        await page.evaluate(()=>mockXR.step())
        assert.equal((await state(page)).presenting,true)
        await page.evaluate(()=>mockXR.session.end())
        await page.waitForFunction(()=>!__tour.xr.presenting)
        assert.equal((await state(page)).gl,0)
      }
      assert.deepEqual(errors,[])
      console.log('scene entry passed:',world,name)
    }finally{await page.close()}
  }
  for(const hash of ['#seed=42','#seed=42&stop=%E4%B8%8D%E5%AD%98%E5%9C%A8&time=18%3A28',
    '#seed=42&gen=legacy&stop=x&time=18%3A28','#dongfeng']){
    const {page,errors}=await open(hash)
    try{
      const s=await state(page)
      assert.equal(s.auto,true,hash);assert.equal(s.cycle,true,hash)
      assert.equal(s.playing,false);assert.equal(s.pointer,false);assert.equal(s.gl,0)
      assert.deepEqual(errors,[])
    }finally{await page.close()}
  }
  const {page,errors}=await open('#seed=731&stop='+encodeURIComponent('东关修理铺街')+'&time=18%3A28')
  try{
    await page.keyboard.press('Escape')
    await page.fill('#seedInput','42')
    await page.click('#seedApply')
    await page.waitForFunction(()=>location.hash==='#seed=42'&&window.__tour?.ready(),null,{timeout:120000})
    const changed=await state(page)
    assert.equal(changed.hash,'#seed=42');assert.equal(changed.auto,true);assert.equal(changed.cycle,true)
    assert.deepEqual(errors,[])
  }finally{await page.close()}
  console.log('scene entry browser regression PASS')
}finally{await browser.close()}
