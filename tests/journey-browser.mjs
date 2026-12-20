import {browserTest} from '../tools/browser.mjs'
import {v3AtlasFrame,v3FacilityStops} from '../src/app/atlas.js'
import {journeys} from '../src/world/journeys.js'
import assert from 'node:assert/strict'

const seed=731
await browserTest(async p=>{
  // 1. Default Phase 4 v3 regional atlas travel (#seed=731): verify the six
  //    regional stops and actual home-county facility stops (including bridge & prev),
  //    dynamic atlas marker framing inside 1080x550, direct chart click, and Home return with 0 GL errors!
  await p.goto(p.url().split('#')[0]+'#seed='+seed)
  await p.reload()
  await p.waitForFunction(()=>window.__tour?.ready()&&__tour.stream,null,{timeout:45000})
  const epoch=await p.evaluate(()=>performance.timeOrigin)
  const position=()=>p.evaluate(()=>{
    const {walker:w,stream:t,view:v}=__tour
    const [x,,z]=w.resolve(w.x,w.z,w.floorY)
    return {a:t.a,b:t.b,x:w.x,z:w.z,gen:t.gen,level:w.floorY,delta:Math.hypot(x-w.x,z-w.z),
      gl:v.r.getContext().getError(),epoch:performance.timeOrigin}
  })
  const initial=v3AtlasFrame(seed,0,0,0,0,1080,550)
  const facilities=v3FacilityStops(initial)
  assert.deepEqual(facilities.map(s=>s.code),['school','estate','factory','market','hospital','cinema'])
  const v3Stops=[...initial.stops,...facilities]
  for(const dest of v3Stops){
    await p.keyboard.press('KeyM')
    await p.click('#journey')
    await p.waitForFunction(n=>document.querySelectorAll('#stops [data-stop]').length===n,v3Stops.length,{timeout:30000})
    assert.deepEqual(await p.locator('#stops [data-stop]').evaluateAll(nodes=>nodes.map(node=>node.dataset.stop)),v3Stops.map(stop=>stop.code))
    await p.click('[data-stop="'+dest.code+'"]')
    await p.waitForFunction(()=>!__tour.stream.destination,null,{timeout:30000})
    const pos=await position()
    assert.equal(pos.gen,'v3')
    assert.equal(pos.gl,0);assert.equal(epoch,pos.epoch)
    assert.deepEqual([pos.a+0,pos.b+0],[dest.a+0,dest.b+0])
    assert(Math.hypot(pos.x-dest.x,pos.z-dest.z)<.002&&pos.delta<.001,JSON.stringify([dest,pos]))
    // Verify current-position marker stays framed inside 1080x550 atlas after arrival (fixes bridge & prev!).
    const fr=v3AtlasFrame(seed,pos.a,pos.b,pos.x,pos.z,1080,550)
    const mx=fr.X(fr.curU), my=fr.Y(fr.curV)
    assert(mx>=20&&mx<=1060&&my>=20&&my<=530,`Atlas marker out of bounds after ${dest.code}: (${mx},${my})`)
    console.log('v3',dest.label,pos.a,pos.b)
  }
  await p.keyboard.press('KeyM')
  await p.click('#journey')
  const mapBox=await p.locator('#countyMap').boundingBox()
  await p.locator('#countyMap').click({position:{x:Math.round(mapBox.width*0.2),y:Math.round(mapBox.height*0.25)}})
  await p.waitForFunction(()=>!__tour.stream.destination,null,{timeout:30000})
  const pos=await position()
  assert(pos.delta<.001);assert.equal(pos.gl,0)
  await p.keyboard.press('Home')
  await p.waitForFunction(()=>!__tour.stream.home&&__tour.stream.a===0&&__tour.stream.b===0,null,{timeout:30000})
  assert.equal((await position()).epoch,epoch)

  // 2. Explicit legacy rollback route (#seed=731&gen=legacy): verify all 15 legacy stops remain intact!
  await p.goto(p.url().split('#')[0]+'#seed='+seed+'&gen=legacy')
  await p.reload()
  await p.waitForFunction(()=>window.__tour?.ready()&&__tour.stream,null,{timeout:45000})
  await p.keyboard.press('KeyM')
  await p.click('#journey')
  assert.equal(await p.locator('[data-stop]').count(),journeys(seed,0,0,{neighbours:true}).stops.length)
  console.log('Regional v3 map, dynamic framing, return, direct chart travel and legacy rollback passed')
},{width:1096,height:740,args:['--enable-gpu','--enable-webgl','--ignore-gpu-blocklist']})
