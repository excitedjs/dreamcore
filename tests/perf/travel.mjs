// Real-time pacing with the same camera, weather and WASD path on both GPUs.
import {browserTest} from '../../tools/browser.mjs'
import assert from 'node:assert/strict'
import {gpuArgs} from '../../tools/preview/gpu.mjs'
const gpu=process.env.GPU==='1'
const args=gpu?gpuArgs():[]
const uncapped=process.env.UNCAPPED==='1'
if(uncapped)args.push('--disable-frame-rate-limit','--disable-gpu-vsync')
const width=+(process.env.WIDTH||1920),height=+(process.env.HEIGHT||1080)
await browserTest(async p=>{
  await p.click('#enter')
  for(const [q,scale,rain,hour=13.5] of (process.env.FILM?[[3,1,0],[3,1,2],[3,1,0,21.12]]:gpu?[[2,1,0],[2,1,2],[1,1,0]]:[[0,1,0],[0,.86,0],[1,1,0],[0,1,2],[-1,1,0]])){
    await p.evaluate(([q,scale,rain,hour])=>{
      const {view:v,state:s,go}=window.__tour
      go(0)
      document.querySelector('[data-q="'+q+'"]').click()
      v.scale=scale;v.size(innerWidth,innerHeight)
      s.setHour(hour);s.changeWeather(rain,true);s.wet=rain===2?1:.6
    },[q,scale,rain,hour])
    await p.waitForTimeout(280)
    await p.keyboard.down('w')
    const info=await p.evaluate(async q=>{
      const {view:v,walker:w,renderer:r}=window.__tour
      const samples=[],tri=[],start=performance.now(),z=w.z
      let prev=start
      const duration=q===-1?8050:3260
      while(performance.now()-start<duration){
        await new Promise(ok=>requestAnimationFrame(ok))
        const now=performance.now()
        if(now-start>duration-2260){
          samples.push(now-prev);tri.push(r.info.render.triangles)
        }
        prev=now
      }
      samples.sort((a,b)=>a-b)
      return {q:v.quality,scale:v.scale,dim:[v.main.width,v.main.height],frames:samples.length,fps:Math.round(1000*samples.length/samples.reduce((a,b)=>a+b,0)),p50:samples[samples.length>>1].toFixed(1),p90:samples[Math.floor(samples.length*.9)].toFixed(1),tri:[Math.min(...tri),Math.max(...tri)],distance:+(z-w.z).toFixed(2),gl:r.getContext().getError()}
    },q)
    await p.keyboard.up('w')
    console.log(uncapped?'uncapped headless throughput':'travel',q,rain,hour,JSON.stringify(info))
    assert.equal(info.gl,0)
    assert(info.distance>4.5)
  }
},{width,height,args})
