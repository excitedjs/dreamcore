// Independent of RAF and the desktop refresh rate: block the JS event loop
// while drawing a short camera path, then read a pixel to wait for the final
// GPU result. Used alongside travel.mjs, which measures actual frame pacing.
import {browserTest} from '../../tools/browser.mjs'
import assert from 'node:assert/strict'
const width=+(process.env.WIDTH||3840),height=+(process.env.HEIGHT||2160)
const n=+(process.env.FRAMES||96)
const args=['--enable-gpu','--enable-webgl','--use-angle=d3d11','--force_high_performance_gpu','--ignore-gpu-blocklist']
await browserTest(async p=>{
  const cases=[['street',0,17.17,0],['rain',0,13,2],['night',0,21.12,0],['shop',1,15.62,0],['pool',5,13.65,0],['trees',7,14.87,0],['indoors',4,15.23,0],['cloud',9,17.14,1]]
  await p.evaluate(()=>document.querySelector('[data-q="3"]').click())
  if(process.env.FOG)await p.evaluate(f=>{
    const v=window.__tour.view
    v.aerial.setSize(Math.floor(f*v.main.width),Math.floor(f*v.main.height))
  },+process.env.FOG)
  for(const [name,pos,hour,weather] of cases.slice(0,+(process.env.CASES||cases.length))){
    const stats=await p.evaluate(([pos,hour,weather,count])=>{
      const {view:v,renderer:r,state:s,walker:w}=window.__tour
      const gl=r.getContext()
      const buffer=new Uint8Array(4)
      const sync=()=>gl.readPixels(Math.floor(gl.drawingBufferWidth/2),Math.floor(gl.drawingBufferHeight/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,buffer)
      w.go(pos);w.update(0,v.camera)
      s.setHour(hour);s.changeWeather(weather,true);s.cycle=true;s.wet=.848
      v.dome.refresh(s,true)
      for(let i=0;i<6;i++)v.render(s)
      w.keys.add(pos===5||pos===1?'KeyD':'KeyW')
      const yaw=w.yaw, pitch=w.pitch
      const values=[]
      sync()
      const start=performance.now()
      for(let j=0;j<count;j++){
        const dt=1/30,t=Math.PI*j/count
        s.update(dt)
        w.yaw=yaw+Math.sin(2*t)*.465
        w.pitch=pitch+.145*Math.sin(4*t)
        w.update(dt,v.camera)
        v.render(s)
        values.push(r.info.render.triangles)
      }
      sync()
      const elapsed=performance.now()-start
      w.stop()
      return {ms:+(elapsed/count).toFixed(2),throughput:+(1000*count/elapsed).toFixed(1),dimensions:[gl.drawingBufferWidth,gl.drawingBufferHeight],color:buffer.slice(0,3).join('/'),hdr:v.main.texture.type===1016,batches:r.info.render.calls,triRange:[Math.min(...values),Math.max(...values)],err:gl.getError()}
    },[pos,hour,weather,n])
    console.log(name,n,JSON.stringify(stats))
    assert.equal(stats.err,0)
    assert(!stats.color.startsWith('0/0/0'))
    if(width===3840&&height===2160)assert.deepEqual(stats.dimensions,[width,height])
  }
},{width,height,args})
