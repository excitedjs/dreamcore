import {browserTest} from '../../tools/browser.mjs'
const gpu=process.env.GPU==='1'
await browserTest(async p=>{
  const cases=process.env.PREPASS?[[1,1,true,true,0,0,true],[1,1,true,true,0,0,false],[0,.75,true,true,0,0,true],[0,.75,true,true,0,0,false],[1,1,true,true,0,4,true],[1,1,true,true,0,4,false]]:[[1,1,true,true,0,0],[0,1,true,true,0,0],[0,.75,true,true,0,0],[0,.75,false,false,0,0],[1,1,true,true,2,5],[1,1,true,true,0,4],[2,1,true,true,0,0]]
  for(const [q,scale,sao,reflect,weather,pos,pre] of cases){
    const r=await p.evaluate(async ({q,scale,sao,reflect,weather,pos,pre})=>{
      const {view:v,state:s,go,renderer:r}=window.__tour
      go(pos)
      if(pre!==undefined)v.zPass=pre
      document.querySelector('[data-q="'+q+'"]').click()
      v.scale=scale;v.size(innerWidth,innerHeight);v.sao=sao;v.reflect=reflect
      s.changeWeather(weather,true);s.wet=.887;s.cycle=true
      const sample=[],frames=[]
      let prev=performance.now()
      const stop=prev+3100
      while(performance.now()<stop){
        await new Promise(ok=>requestAnimationFrame(ok))
        let now=performance.now()
        if(now>stop-2250){sample.push(now-prev);frames.push(r.info.render.triangles)}
        prev=now
      }
      sample.sort((a,b)=>a-b)
      return {w:v.main.width,h:v.main.height,q,scale,sao,reflect,weather,pos,pre,fps:Math.round(1000*sample.length/sample.reduce((x,y)=>x+y,0)),p50:sample[sample.length>>1].toFixed(1),p90:sample[Math.floor(.9*sample.length)].toFixed(1),tri:Math.min(...frames),max:Math.max(...frames),mem:performance.memory?.usedJSHeapSize}
    },{q,scale,sao,reflect,weather,pos,pre})
    console.log(JSON.stringify(r))
  }
},{width:1920,height:1080,args:gpu?['--enable-gpu','--enable-webgl','--use-angle=d3d11','--force_high_performance_gpu','--ignore-gpu-blocklist']:[]})
