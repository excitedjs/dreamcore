// Use actual scene pixels at a fixed time and pose to check night lighting.
// Compare the same sky twice, with the moon in frame and behind the camera.
import {browserTest} from '../tools/browser.mjs'
import assert from 'node:assert/strict'
await browserTest(async p=>{
  await p.click('#options')
  await p.click('[data-hour="21.12"]')
  await p.click('[data-q="1"]')
  const lights=await p.locator('#night button').allTextContents()
  assert.deepEqual(lights,['更暗','默认','更亮'])
  for(let i of [0,2,1]){
    const b=p.locator('#night button').nth(i)
    await b.click()
    assert.equal(await b.getAttribute('aria-pressed'),'true')
    assert.equal(await p.evaluate(()=>window.__tour.state.nightGain),+(await b.getAttribute('data-night')))
  }
  await p.waitForTimeout(220)
  await p.screenshot({path:'work/night-settings.jpg',quality:93})
  const info=await p.evaluate(()=>{
    const {view:v,state:s,walker:w}=window.__tour
    const {width,height}=v.mix
    s.cycle=false;s.time=3.51;v.temporal=false
    function frame(){
      v.render(s)
      const data=new Uint8Array(width*height*4)
      v.r.readRenderTargetPixels(v.mix,0,0,width,height,data)
      let avg=0
      const y=new Uint8Array(data.length/4)
      for(let i=0,j=0;i<data.length;i+=4,j++){
        avg+=y[j]=Math.round(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)
      }
      return {y,avg:avg/y.length}
    }
    function street(hour,weather=0,gain=1){
      w.go(0);w.update(0,v.camera);v.settleGeometry()
      s.changeWeather(weather,true);s.setHour(hour);s.nightGain=gain
      if(!weather)s.wet=.841
      return frame()
    }
    const preset=Array.from(document.querySelectorAll('#night button'),b=>+b.dataset.night)
    const night=preset.map(n=>street(21.12,0,n).avg)
    const day=preset.map(n=>street(12,0,n).avg)
    const weather=[0,1,2,3].map(n=>street(0,n).avg)
    const twilight=[6,18].map(h=>{
      const a=street(h-.0001).y,b=street(h+.0001).y
      return a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length
    })
    function lunarSize(hr,weather=0){
      s.changeWeather(weather,true);s.setHour(hr)
      v.camera.position.set(1,34,1)
      v.camera.lookAt(v.camera.position.clone().add(s.moon))
      v.settleGeometry()
      const a=frame().y
      s.moon.negate()
      const b=frame().y
      s.moon.negate()
      let diameter=0
      for(let x=0;x<width;x++){
        const i=x+width*(height>>1)
        if(a[i]-b[i]>55)diameter++
      }
      return diameter
    }
    const moon=[lunarSize(21.12),lunarSize(12),lunarSize(21.12,2)]
    return {width,height,night,day,weather,twilight,moon,gl:v.r.getContext().getError()}
  })
  console.log('Lighting checks',JSON.stringify(info,(k,v)=>typeof v==='number'?+v.toFixed(3):v))
  assert.equal(info.gl,0)
  assert(info.night[0]+2<info.night[1]&&info.night[1]+3<info.night[2])
  assert(info.day.every(x=>Math.abs(x-info.day[1])<.02),'Day brightness changed with night preset')
  assert(info.weather.every(x=>x<info.day[1]*.48&&x>18),'Street should remain dark and legible')
  assert(info.twilight.every(d=>d<1),'Unstable shadow hand-off at the horizon')
  const [clear,day,rain]=info.moon
  assert(clear/info.height>.009&&clear/info.height<.026,'Unexpected night disc size')
  assert.equal(day,0)
  assert.equal(rain,0)
},{width:1280,height:720})

