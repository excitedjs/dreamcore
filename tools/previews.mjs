import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--enable-gpu','--enable-webgl','--use-angle=d3d11','--force_high_performance_gpu','--ignore-gpu-blocklist','--disable-background-timer-throttling']})
try{
const page=await browser.newPage({viewport:{width:+process.env.WIDTH||1440,height:+process.env.HEIGHT||810}})
page.on('console',m=>console.log(m.type(),m.text().slice(0,1900)))
page.on('pageerror',e=>console.log('ERROR',e.message))
page.on('request',r=>{if(r.url().startsWith('http'))console.log('NETWORK REQUEST',r.url())})
await page.context().setOffline(true)
console.time('load')
await page.goto(pathToFileURL(path.resolve('work/preview.html')).href)
await page.waitForFunction(()=>window.ready||window.problem)
console.timeEnd('load')
if(await page.evaluate(()=>window.problem))throw Error(await page.evaluate(()=>window.problem))
const views={
  start:[[-.24,1.58,28.1],[.6,4.02,-22.5]],
  second:[[1.57,1.6,22.3],[-.4,4.95,-23]],
  lane:[[-1.8,1.63,24.2],[3.31,4.39,-14]],
  home:[[-2.5,1.58,20.9],[-11.15,3.5,24.6]],
  noon:[[-.24,1.58,28.1],[.6,4.02,-22.5],12.7],
  store:[[1.94,1.56,17.51],[6,1.98,13.1]],
  shop:[[6.6,1.58,12.6],[11.1,1.63,13.7]],
  passage:[[-11.19,1.6,23.32],[-22,1.65,22.877]],
  tower:[[.81,1.58,-12.4],[7.3,8.63,-46.73]],
  court:[[-34.3,1.58,-25.6],[-46.7,2.35,-50.2]],
  class:[[-41.68,2.1,-63.48],[-50.57,2.36,-67]],
  pool:[[43,1.70,-24.6],[45.8,1.95,-50]],
  gate:[[.35,1.58,33.26],[0,3.12,54.69]],
  bus:[[-4.02,1.68,63],[-13.26,1.88,58.32]],
  garden:[[33.674,1.65,34.367],[42.24,1.71,23.23]],
  sky:[[1,14.25,9.66],[5,2.61,-29]],
  night:[[-.24,1.58,28.1],[.6,4.02,-22.5],21],
  rain:[[-.24,1.58,28.1],[.6,4.02,-22.5],14.13,2],
  wetNight:[[1.67,1.63,20.25],[3.21,2.57,-22],21,2],
  fog:[[-.24,1.58,28.1],[.6,4.02,-22.5],6.41,3]
}
if(fs.existsSync('work/extra.json'))Object.assign(views,JSON.parse(fs.readFileSync('work/extra.json')))
const labels=process.argv.length>2?process.argv.slice(2):Object.keys(views)
for(const name of labels){
  let calls=await page.evaluate(args=>window.paint(...args),views[name])
  console.log(name,calls)
  await page.screenshot({path:'work/'+name+'.jpg',quality:95})
}
}finally{await browser.close()}
