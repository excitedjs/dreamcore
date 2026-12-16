import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import {landmarks} from '../../src/world/neighborhood.js'
import {gpuArgs} from './gpu.mjs'
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:[...gpuArgs(),'--disable-background-timer-throttling']})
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
const view=(i,hour=13.5,weather=0)=>[landmarks[i][1],landmarks[i][2],hour,weather]
const views={
  start:view(0),store:view(1),cart:view(2),passage:view(3),bikes:view(4),
  laundry:view(5),north:view(6),stores:view(7),wash:view(8),east:view(9),
  plane:[[-.8,1.58,26.3],[-3.39,5.3,22.72],13.5,0],
  camphor:[[-.7,1.58,12.8],[-3.44,4.7,10.16],13.5,0],
  willow:[[3,1.58,-19],[5.96,4.2,-22.6],13.5,0],
  noon:view(0,12),late:view(0,17.18),night:view(0,21.12),
  rain:view(0,13.5,2),fog:view(0,7.4,3)
}
if(fs.existsSync('work/extra.json'))Object.assign(views,JSON.parse(fs.readFileSync('work/extra.json')))
const labels=process.argv.length>2?process.argv.slice(2):Object.keys(views)
for(const name of labels){
  if(!views[name])throw Error('Unknown view: '+name)
  let calls=await page.evaluate(args=>window.paint(...args),views[name])
  console.log(name,calls)
  await page.screenshot({path:'work/'+name+'.jpg',quality:95})
}
}finally{await browser.close()}
