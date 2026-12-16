// Regressions for moving viewpoint, reflected glass and progressive cloud updates.
import {browserTest} from '../tools/browser.mjs'
import assert from 'node:assert/strict'
await browserTest(async p=>{
  const metrics=await p.evaluate(()=>{
    const {view:v,state:s,walker:w}=window.__tour
    const read=(target,attachment=0)=>{
      const d=new Uint8Array(4*target.width*target.height)
      v.r.readRenderTargetPixels(target,0,0,target.width,target.height,d,0,attachment)
      return d
    }
    const diff=(a,b,epsilon=0)=>{
      let n=0
      for(let i=0;i<a.length;i+=4){
        if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>epsilon)n++
      }
      return n
    }
    s.time=2.12;s.cycle=false;s.changeWeather(0,true);s.setHour(15.7)
    v.setQuality(1);v.temporal=false
    v.dome.refresh(s,true)
    const glass=[]
    for(const z of [13.9,14.2,14.6,14.9]){
      const cam=v.camera
      cam.position.set(-2.1,1.6,z);cam.lookAt(-4.65,1.61,14.4)
      v.settleGeometry()
      v.reflect=true;v.render(s)
      // Reflected light reaches the final composite. Inspect only pixels
      // identified as glazing by the camera's second colour attachment.
      if(!v.worldRays)throw Error('Expected scene ray tracing at balanced quality')
      const enabled=read(v.mix),surface=read(v.main,1)
      v.reflect=false;v.render(s)
      const disabled=read(v.mix)
      let changed=0,panes=0
      for(let i=0;i<surface.length;i+=4){
        if((surface[i+3]&7)!==3)continue
        panes++
        if(Math.max(Math.abs(enabled[i]-disabled[i]),Math.abs(enabled[i+1]-disabled[i+1]),
          Math.abs(enabled[i+2]-disabled[i+2]))>2)changed++
      }
      glass.push({z,panes,changed})
    }
    v.reflect=true;v.temporal=true
    const pass=v.pass
    let reprojected=0
    v.pass=(target,m)=>{if(m===v.motionResolve)reprojected++;pass(target,m)}
    w.go(0);w.update(0,v.camera)
    v.settleGeometry()
    v.render(s)
    for(let i=0;i<9;i++){
      v.camera.position.z-=.065
      v.camera.rotation.y+=.008
      v.settleGeometry()
      v.render(s)
    }
    const movingCount=reprojected
    // Settle the destination before rendering the first camera-cut frame.
    w.go(8);w.update(0,v.camera);v.settleGeometry();v.render(s)
    const first=read(v.mix)
    v.temporal=false;v.render(s)
    const cut=diff(first,read(v.mix),1)
    v.pass=pass
    // Compare a full dispatch and identically lit strips. Neither the
    // meridian nor a tile boundary may introduce an extra line.
    const sky=[]
    for(const q of [0,1,2,3]){
      v.setQuality(q)
      v.settleGeometry()
      s.time=5
      v.dome.refresh(s,false)
      const frozen=v.dome.front
      for(let j=0;j<v.dome.rows;j++){
        s.time=7+j*.015
        if(v.dome.front!==frozen)throw Error('A partial cloud field became visible')
        v.dome.update(s,false)
      }
      const atlas=read(v.dome.front)
      s.time=7
      v.dome.refresh(s,true)
      const reference=read(v.dome.front)
      const changed=diff(atlas,reference,1)
      let opacity=0
      for(let i=0;i<atlas.length;i+=4)opacity+=atlas[i]
      sky.push({q,changed,cloud:Math.round(4*opacity/atlas.length)})
    }
    return {glass,movingCount,reprojected,cut,sky,gl:v.r.getContext().getError()}
  })
  console.log('Optical tests',JSON.stringify(metrics))
  assert.equal(metrics.gl,0)
  assert(metrics.glass.some(x=>x.panes>500&&x.changed>500),'Missing visible ray-traced residential window reflections')
  assert.equal(metrics.movingCount,9)
  assert.equal(metrics.reprojected,9)
  assert(metrics.cut<=10,'History leaked across a map jump')
  assert(metrics.sky.every(x=>x.changed===0&&x.cloud>16&&x.cloud<195),'Progressive cloud atlas mismatch')
},{width:992,height:558,args:['--enable-gpu','--enable-webgl',process.platform==='darwin'?'--use-angle=metal':'--use-angle=d3d11','--force_high_performance_gpu','--ignore-gpu-blocklist']})
