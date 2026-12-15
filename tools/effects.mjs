// At identical camera poses and times, isolate each effect by reading back its render target.
import assert from 'node:assert/strict'
import {browserTest} from './browser.mjs'

await browserTest(async p=>{
  const result=await p.evaluate(()=>{
    const {view:v,walker:w,state:s}=window.__tour
    const pixels=rt=>{
      const data=new Uint8Array(rt.width*rt.height*4)
      v.r.readRenderTargetPixels(rt,0,0,rt.width,rt.height,data)
      return data
    }
    const difference=(a,b)=>{
      let hits=0
      for(let i=0;i<a.length;i+=4){
        const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))
        if(d>2)hits++
      }
      return hits
    }
    function pose(id,pitch){
      w.go(id)
      if(pitch!=null)w.pitch=pitch
      w.update(0,v.camera)
      v.render(s)
    }
    function compare(feature){
      const a=pixels(v.mix)
      v[feature]=false
      v.render(s)
      const b=pixels(v.mix)
      v[feature]=true
      v.render(s)
      return difference(a,b)
    }
    s.cycle=false;s.time=56.31;v.temporal=false
    s.changeWeather(2,true);s.setHour(15.25)
    v.setQuality(1)
    pose(0,-.16)
    const streetAO=compare('sao')
    const streetReflection=compare('reflect')
    function rain(){
      const a=pixels(v.main)
      v.motion.rain.visible=false
      v.cameraPass(v.camera,v.main,false)
      const b=pixels(v.main)
      v.motion.rain.visible=true
      return difference(a,b)
    }
    const streetDrops=rain()
    // Only the floor and desks should be visible beneath the roof, away from the windows.
    pose(4,-.92)
    const classroomDrops=rain()
    pose(4)
    const classroomAO=compare('sao')
    s.changeWeather(0,true);s.setHour(13.15)
    pose(5,-.26)
    const poolReflection=compare('reflect')
    pose(0,-.07)
    const a=pixels(v.main)
    // Offset all shadow lookups outside the light frustum for one frame.
    const vp=v.u.uLightVP.value
    vp.elements[12]+=20
    v.u.uNearVP.value.elements[12]+=20
    v.cameraPass(v.camera,v.main,false)
    const streetShadow=difference(a,pixels(v.main))
    vp.elements[12]-=20
    v.u.uNearVP.value.elements[12]-=20
    v.render(s)
    const control=difference(a,pixels(v.main))
    const low=[]
    v.setQuality(0)
    pose(5,-.26)
    low.push(compare('sao'),compare('reflect'))
    v.temporal=true
    for(let n=0;n<9;n++)v.render(s)
    const still=v.samples
    w.turn(.15,.05);w.update(0,v.camera);v.render(s)
    const moving=v.samples
    return {control,streetAO,streetReflection,streetDrops,classroomDrops,classroomAO,poolReflection,streetShadow,low,still,moving,gl:v.r.getContext().getError()}
  })
  console.log('Pixels with a difference above 2/255',result)
  assert.equal(result.gl,0)
  assert.equal(result.still,7)
  assert.equal(result.moving,0)
  assert(result.control<10)
  for(const n of ['streetAO','streetReflection','streetDrops','classroomAO','poolReflection','streetShadow'])
    assert(result[n]>150,n)
  assert(result.low.every(n=>n>150))
  assert(result.classroomDrops<5,'Rain below classroom roof')
},{width:960,height:540})
