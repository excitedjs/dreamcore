// Detect narrow, vertically coherent defects at the +Z longitude wrap.
// The optional archived baseline is a positive control, not a dependency.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

const args=process.argv.slice(2)
if(args.some(arg=>arg!=='--baseline'))throw Error('Usage: node tests/skycheck.mjs [--baseline]')
const baseline=args.includes('--baseline')
const source=baseline?'work/v2test.html':'work/test.html'
fs.mkdirSync('work/seamtest',{recursive:true})
const copy=`work/seamtest/page-${process.pid}.html`
fs.copyFileSync(source,copy)
let browser
try{
 browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage({viewport:{width:1000,height:600},deviceScaleFactor:1})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 page.on('request',r=>{if(!/^(file:|data:|blob:)/.test(r.url()))errors.push(`External request: ${r.url()}`)})
 await page.context().setOffline(true)
 await page.goto(pathToFileURL(path.resolve(copy)).href)
 await page.waitForFunction(()=>document.querySelector('#loading').matches('.ready,.error'),null,{timeout:45000})
 const result=await page.evaluate(()=>{
  if(!window.__tour?.ready())throw Error('Instrumented page did not load')
  const {view:v,state:s}=window.__tour
  v.temporal=false;v.sao=false;v.reflect=false;s.cycle=false;s.time=2.12
  const cases=[]
  // The half-pixel offsets put the wrap both inside and between derivative
  // quads. At exactly centred yaw the old shader can accidentally pass.
  for(const [hour,weather] of [[18.505,0],[12,1]])for(const pitch of [.2,.5,.85])for(const offset of [-.15,.15]){
   s.changeWeather(weather,true);s.setHour(hour)
   v.camera.position.set(0,55,0);v.camera.lookAt(offset,55+Math.tan(pitch)*100,100)
   v.lastHour=-1;v.lastLight.set(0,0,0)
   if(v.dome?.refresh)v.dome.refresh(s,true)
   for(let i=0;i<4;i++)v.render(s)
   const {width:w,height:h}=v.mix,data=new Uint8Array(w*h*4)
   v.r.readRenderTargetPixels(v.mix,0,0,w,h,data)
   // Compare a two-pixel strip with its neighbours, per row. A sustained
   // narrow stripe is different from a broad gradient or an isolated cloud.
   const scores=[]
   for(let x=(w>>1)-5;x<=(w>>1)+4;x++){
    let sum=0,rows=0,n=0
    for(let y=Math.floor(h*.25);y<Math.floor(h*.75);y++){
     let d=0
     for(let c=0;c<3;c++){
      const at=(y*w+x)*4+c
      d+=Math.abs((data[at]+data[at+4])/2-(data[at-8]+data[at+12])/2)/3
     }
     sum+=d;rows+=d>6;n++
    }
    scores.push({x,mean:sum/n,rows:rows/n})
   }
   const worst=scores.reduce((a,b)=>b.mean>a.mean?b:a)
   cases.push({hour,weather,pitch,offset,...worst})
  }
  return {cases,gl:v.r.getContext().getError(),size:[v.mix.width,v.mix.height]}
 })
 assert.deepEqual(result.size,[1000,600],'Unexpected render resolution')
 assert.equal(result.gl,0,'WebGL error')
 assert.deepEqual(errors,[],'Browser errors or external requests')
 const detected=result.cases.filter(c=>c.mean>4&&c.rows>.25)
 for(const c of result.cases)console.log(`hour=${c.hour} weather=${c.weather} pitch=${c.pitch} offset=${c.offset} x=${c.x} mean=${c.mean.toFixed(2)} rows>6=${(100*c.rows).toFixed(1)}%`)
 if(baseline){
  assert(detected.some(c=>c.hour===18.505),'Baseline did not reproduce the dusk seam')
  console.log(`Baseline: detected ${detected.length} of ${result.cases.length} views`)
 }else{
  assert.equal(detected.length,0,`Sky seam detected: ${JSON.stringify(detected)}`)
  console.log('Sky seam regression passed')
 }
}finally{
 if(browser)await browser.close()
 fs.rmSync(copy,{force:true})
}
