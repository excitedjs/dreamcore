import {browserTest} from '../tools/browser.mjs'
import {journeys} from '../src/world/journeys.js'
import assert from 'node:assert/strict'

const seed=731
await browserTest(async p=>{
  await p.goto(p.url().split('#')[0]+'#seed='+seed)
  await p.reload()
  await p.waitForFunction(()=>window.__tour?.ready()&&__tour.stream,null,{timeout:45000})
  const epoch=await p.evaluate(()=>performance.timeOrigin)
  const position=()=>p.evaluate(()=>{
    const {walker:w,stream:t,view:v}=__tour
    const [x,,z]=w.resolve(w.x,w.z,w.floorY)
    return {a:t.a,b:t.b,x:w.x,z:w.z,level:w.floorY,delta:Math.hypot(x-w.x,z-w.z),
      gl:v.r.getContext().getError(),epoch:performance.timeOrigin}
  })
  for(const code of ['street','market','estate','lane','chess','neighbour1','neighbour2','neighbour3','bridge','village','lake','fields','next','prev']){
    const {a,b}=await position()
    const dest=journeys(seed,a,b,{neighbours:true}).stops.find(s=>s.code===code)
    await p.keyboard.press('KeyM')
    await p.click('#journey')
    assert.equal(await p.locator('[data-stop]').count(),journeys(seed,a,b,{neighbours:true}).stops.length)
    await p.click('[data-stop="'+code+'"]')
    await p.waitForFunction(()=>!__tour.stream.destination,null,{timeout:30000})
    const pos=await position()
    assert.equal(pos.gl,0);assert.equal(epoch,pos.epoch)
    assert.deepEqual([pos.a+0,pos.b+0],[dest.a+0,dest.b+0])
    assert(Math.hypot(pos.x-dest.x,pos.z-dest.z)<.002&&pos.delta<.001,JSON.stringify([dest,pos]))
    if(code==='lake')assert.equal(pos.level,.08)
    console.log(dest.label,pos.a,pos.b)
  }
  await p.keyboard.press('KeyM')
  await p.click('#journey')
  await p.locator('#countyMap').click({position:{x:52,y:55}})
  await p.waitForFunction(()=>!__tour.stream.destination,null,{timeout:30000})
  const pos=await position()
  assert(pos.a||pos.b);assert(pos.delta<.001);assert.equal(pos.gl,0)
  await p.keyboard.press('Home')
  await p.waitForFunction(()=>!__tour.stream.home&&__tour.stream.a===0&&__tour.stream.b===0,null,{timeout:30000})
  assert.equal((await position()).epoch,epoch)
  console.log('Regional map, return and direct chart travel passed')
},{width:1096,height:740,args:['--enable-gpu','--enable-webgl','--ignore-gpu-blocklist']})
