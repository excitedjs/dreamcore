import {browserTest} from '../browser.mjs'
import fs from 'node:fs'
import {gpuArgs} from './gpu.mjs'
const series=process.argv[2]||'review'
// Landmark indices are defined by the neighborhood plan. Explicit camera
// positions are reserved for close inspection of surfaces, lighting and plants.
const cams={
  intro:[0,13.5,0,.6],store:[1,13.5,0,.6],cart:[2,13.5,0,.6],
  passage:[3,13.5,0,.6],bikes:[4,13.5,0,.6],laundry:[5,13.5,0,.6],
  north:[6,13.5,0,.6],stores:[7,13.5,0,.6],wash:[8,13.5,0,.6],east:[9,13.5,0,.6],
  gate:[10,13.5,0,.6],avenue:[11,13.15,0,.6],station:[12,14.59,0,.6],
  market:[13,13.32,0,.6],mill:[14,14.5,0,.6],bridge:[15,16.32,0,.6],
  frontage:[11,13.15,0,.6,[-11.1,1.58,50.2],[3.92,3.69,60.1]],
  cracks:[11,13.79,1,.31,[-13.1,1.81,53.77],[-8.77,.63,57.77]],
  roadRain:[11,13.79,2,1,[-13.1,1.81,53.77],[-8.77,.63,57.77]],
  gateSoil:[10,13.2,0,.6,[.46,1.58,37.54],[.22,-3.68,47.54]],
  gateDry:[10,13.2,0,0,[.46,1.58,37.54],[.22,-3.68,47.54]],
  gateWet:[10,13.2,2,1,[.46,1.58,37.54],[.22,-3.68,47.54]],
  gateClose:[10,12.9,0,.6,[.49,.67,39.54],[-.56,.05,41.32]],
  gateShops:[10,13.34,0,.6,[.95,1.1,40.69],[-.31,0,43.62]],
  gateHinge:[10,12.36,0,.6,[1.39,1.52,39.23],[3.02,1.15,39.38]],
  bookshop:[13,18.53,0,.57,[-51.09,1.85,-16.15],[-58.34,2.13,-9.1]],
  arch:[15,10.8,3,.56,[54.97,1.73,-28.67],[58.05,-.08,-27.64]],
  deck:[15,14.22,0,.6,[54.71,1.68,6.27],[58.48,.19,6.61]],
  bazaar:[13,13.32,0,.6,[-52.31,1.57,19.84],[-53.39,3.31,34.66]],
  kerb:[0,13.6,0,.019,[1.31,.53,27.4],[3.34,.112,24.65]],
  kerbRain:[0,13.6,2,1,[1.31,.53,27.4],[3.34,.112,24.65]],
  sidewalk:[0,13.8,0,.36,[.62,1.54,26.49],[3.04,.42,22.86]],
  puddles:[0,13.68,0,.60,[-.68,1.58,27.88],[.728,0,26.118]],
  plane:[0,13.5,0,.6,[-.8,1.58,26.3],[-3.39,5.3,22.72]],
  camphor:[0,13.5,0,.6,[-.7,1.58,12.8],[-3.44,4.7,10.16]],
  pagoda:[0,13.5,0,.6,[1.1,1.58,34.2],[3.84,4.8,31.6]],
  poplar:[0,13.5,0,.6,[.2,1.58,8],[3.35,5.1,4.02]],
  willow:[6,13.5,0,.6,[3,1.58,-19],[5.96,4.2,-22.6]],
  noon:[0,12,0,.35],late:[0,17.18,0,.6],night:[0,21.12,0,.6],
  cloud:[0,13.5,1,.6],rain:[0,13.5,2,1],fog:[0,7.4,3,.6],
  nightRain:[0,21.12,2,1],nightFog:[0,21.12,3,.6],
  overhead:[0,13.5,0,.6,[-16,46,27],[0,0,0]],
  sky:[0,13.5,0,.6,[0,20,0],[0,30,-25]],
  moon:[0,21.12,0,.6,[0,20,0],'moon']
}
const names=process.argv.length>3?process.argv.slice(3):Object.keys(cams)
const width=+process.env.WIDTH||1366,height=+process.env.HEIGHT||768
const args=process.env.IGPU?[]:gpuArgs()
await browserTest(async p=>{
 await p.evaluate(q=>document.querySelector('[data-q="'+q+'"]').click(),+(process.env.Q||1))
 if(process.env.BARE)await p.evaluate(()=>{
   const v=window.__tour.view
   for(const o of v.static){
     if(o.geometry.attributes.params.getX(0)===-3||o.layers.isEnabled(1))o.layers.set(7)
   }
 })
 for(const name of names){
   if(!cams[name])throw Error('Unknown view: '+name)
   const out=await p.evaluate(([[i,hour,weather,wet,eye,at],samples])=>{
     const {walker:w,state:s,view:v}=window.__tour
     w.go(i);w.update(0,v.camera)
     s.time=2.12;s.cycle=false;s.changeWeather(weather,true);s.setHour(hour)
     if(wet!=null)s.wet=wet
     if(eye){v.camera.position.set(...eye);if(at==='moon')v.camera.lookAt(v.camera.position.clone().add(s.moon));else v.camera.lookAt(...at)}
     v.settleGeometry()
     v.lastHour=-1;v.lastLight.set(0,0,0)
     if(v.dome?.refresh)v.dome.refresh(s,true)
     for(let i=0;i<samples;i++)v.render(s)
     return v.r.domElement.toDataURL('image/jpeg',.981).split(',')[1]
   },[cams[name],+(process.env.PASSES||10)])
   fs.writeFileSync('work/'+series+'-'+name+'.jpg',Buffer.from(out,'base64'))
 }
 console.log('Saved',names.join(','))
},{width,height,args})
