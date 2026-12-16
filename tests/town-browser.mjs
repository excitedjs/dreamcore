// Run against the offline work/test.html produced by npm run build:test.
import assert from 'node:assert/strict'
import {browserTest} from '../tools/browser.mjs'
import {landmarks} from '../src/world/neighborhood.js'
import {generateTown} from '../src/world/town.js'

await browserTest(async p=>{
  const input=p.locator('#seedInput'),reset=p.locator('#seedReset')
  const originalURL=p.url()
  assert.equal(new URL(originalURL).protocol,'file:')
  const origin=()=>p.evaluate(()=>performance.timeOrigin)
  const reload=async action=>{
    // A hash change alone cannot satisfy this check. Wait for the next
    // document, then for its WebGL renderer to present the first frame.
    const previous=await origin()
    await Promise.all([p.waitForEvent('load',{timeout:45000}),action()])
    assert.notEqual(await origin(),previous,'Expected a new document')
    await p.waitForFunction(()=>document.querySelector('#loading').matches('.ready,.error'),null,{timeout:45000})
    assert(await p.locator('#loading.ready').count(),await p.locator('#loading p').textContent())
  }
  async function checkScene(seed){
    const town=seed===null?null:generateTown(seed)
    const points=town?.landmarks??landmarks
    const title=town?'世界种子 '+seed:'东风街区'
    assert.equal(p.url(),originalURL+(town?'#seed='+seed:''))
    assert.equal(await p.locator('#districtName').textContent(),title)
    assert.equal(await input.inputValue(),town?String(seed):'')
    const scene=await p.evaluate(()=>{
      const {view,walker,ready}=window.__tour
      const indices=view.static.reduce((sum,m)=>sum+m.geometry.index.count,0)
      // Catch a generated map paired with the original district's lighting.
      const field=view.u.uIrr.value.image.data
      let light=0
      for(let i=0;i<field.length;i+=251)light=Math.imul(light^field[i],16777619)
      return {x:walker.x,z:walker.z,rendered:ready()&&view.tick>0,gl:view.r.getContext().getError(),indices,light}
    })
    assert(scene.rendered&&scene.indices>0,'Expected rendered district geometry')
    assert.equal(scene.gl,0)
    const [x,,z]=points[0][1]
    assert(Math.hypot(scene.x-x,scene.z-z)<.05,'Wrong starting location for '+title)
    await p.keyboard.press('KeyM')
    await p.locator('#mapPanel').waitFor({state:'visible'})
    assert.equal(await p.locator('#mapTitle').textContent(),title)
    const labels=await p.locator('#map .maplabel').allTextContents()
    assert.deepEqual(labels,points.map(([name],i)=>i<10?(i+1)%10+name:name))
    if(town){
      const rectangles=await p.locator('#mapDrawing rect').evaluateAll(nodes=>
        nodes.map(r=>['x','y','width','height'].map(k=>+r.getAttribute(k))))
      for(const {x,z,width,length} of town.roads){
        const expected=[x-width/2,z-length/2,width,length]
        assert(rectangles.some(r=>r.every((v,i)=>Math.abs(v-expected[i])<.001)),'Missing map road for '+title)
      }
    }
    await p.keyboard.press('Escape')
    console.log(title,'labels',labels.length,'static triangles',scene.indices/3)
    return {indices:scene.indices,light:scene.light}
  }

  const original=await checkScene(null)
  await p.click('#options')
  assert(await reset.isHidden())
  const before=await origin()
  for(const value of ['','-1','1.5','1e3','4294967296']){
    await input.fill(value)
    await p.click('#seedApply')
    assert(await p.isVisible('#seedError'),'Accepted invalid seed '+JSON.stringify(value))
    assert(await input.evaluate(el=>document.activeElement===el))
  }
  await input.press('KeyM')
  await input.press('KeyB')
  assert(await p.isVisible('#settings'))
  assert(!await p.evaluate(()=>window.__tour.sound.enabled))
  await input.fill('4294967295')
  assert(await input.evaluate(el=>el.validity.valid))
  assert(await p.isHidden('#seedError'))
  await p.click('[data-weather="1"]')
  assert.equal(await origin(),before)
  assert.equal(p.url(),originalURL)

  await input.fill('731')
  await reload(()=>p.click('#seedApply'))
  const first=await checkScene(731)
  assert.notEqual(first.indices,original.indices)
  assert.notEqual(first.light,original.light)

  await p.keyboard.press('Escape')
  assert(await reset.isVisible())
  await input.fill('0')
  await reload(()=>input.press('Enter'))
  const zero=await checkScene(0)
  assert.notEqual(zero.light,first.light)

  await p.click('#options')
  await reload(()=>p.click('#seedRandom'))
  const hash=new URL(p.url()).hash
  assert.match(hash,/^#seed=\d+$/)
  const seed=Number(hash.slice(6))
  assert(seed>0&&seed<=0xffffffff,'Random seed must differ from 0')
  await checkScene(seed)

  await p.click('#options')
  await reload(()=>reset.click())
  assert.deepEqual(await checkScene(null),original)
  console.log('Offline town seed validation, reload, maps, lighting, randomisation and reset passed')
},{channel:process.env.BROWSER||'chrome',width:960,height:620,
  args:['--enable-gpu','--enable-webgl','--ignore-gpu-blocklist']})
