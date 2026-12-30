// Real WebGL context loss with a mock XR session. This does not emulate an
// opaque compositor framebuffer or substitute for a physical-headset test.
import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

const browser=await chromium.launch({
  channel:process.env.BROWSER||'chrome',headless:true,
  args:['--enable-gpu','--enable-webgl',...(process.platform==='darwin'?['--use-angle=metal']:[]),'--ignore-gpu-blocklist']
})
try{
  for(const seed of [null,731]){
    const page=await browser.newPage({viewport:{width:800,height:600}}),errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    try{
      await page.addInitScript({path:'tests/xr-teleport-mock.mjs'})
      const file=path.resolve(process.env.XR_TEST_FILE||'work/test.html')
      await page.goto(pathToFileURL(file).href+(seed===null?'':`#seed=${seed}`))
      await page.waitForFunction(()=>window.__tour?.xr&&window.__tour.ready(),null,{timeout:120000})
      await page.evaluate(async()=>{
        window.beforeEffects=[__tour.view.sao,__tour.view.reflect,__tour.view.indirect,__tour.view.quality]
        await __tour.xr.toggle()
        mockXR.step()
      })
      await page.waitForFunction(()=>__tour.xr.presenting&&__tour.xr.teleport)
      assert.equal(await page.evaluate(()=>mockXR.layerOptions.ignoreDepthValues),true)
      const supported=await page.evaluate(()=>{
        const gl=__tour.renderer.getContext(),ext=gl.getExtension('WEBGL_lose_context')
        if(!ext)return false
        window.lossExtension=ext
        return true
      })
      assert(supported,'WEBGL_lose_context is required for this regression')
      await page.evaluate(()=>new Promise(resolve=>{
        const canvas=__tour.renderer.domElement
        canvas.addEventListener('webglcontextlost',()=>{
          setTimeout(()=>{lossExtension.restoreContext();resolve()},150)
        },{once:true})
        mockXR.emit('selectstart')
        lossExtension.loseContext()
      }))
      await page.waitForFunction(()=>!__tour.xr.session,null,{timeout:10000})
      await page.waitForFunction(()=>__tour.ready(),null,{timeout:20000})
      const restored=await page.evaluate(()=>({
        presenting:__tour.xr.presenting,teleport:!!__tour.xr.teleport,
        stereo:__tour.view.u.uStereo.value,
        effects:[__tour.view.sao,__tour.view.reflect,__tour.view.indirect,__tour.view.quality],
        before:beforeEffects,tick:__tour.view.tick,
        loading:document.getElementById('loading').className,
        error:__tour.renderer.getContext().getError()
      }))
      assert(!restored.presenting&&!restored.teleport)
      assert.equal(restored.stereo,0)
      assert.deepEqual(restored.effects,restored.before)
      assert(!restored.loading.includes('error'))
      assert.equal(restored.error,0)
      await page.waitForFunction(tick=>__tour.view.tick>tick,restored.tick,{timeout:10000})
      await page.evaluate(async()=>{await __tour.xr.toggle();mockXR.step()})
      assert(await page.evaluate(()=>__tour.xr.presenting),'XR re-entry after context restoration')
      await page.evaluate(()=>mockXR.session.end())
      assert(await page.evaluate(()=>!__tour.xr.session),'XR exit after restored-context re-entry')
      assert.deepEqual(await page.evaluate(()=>mockXR.opaqueViolations),[])
      assert.deepEqual(errors,[])
      console.log(`XR context-loss recovery passed for ${seed===null?'Dongfeng':`seed ${seed}`}`)
    }finally{await page.close()}
  }
}finally{await browser.close()}
