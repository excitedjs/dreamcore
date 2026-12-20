import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {drawAtlas,v3AtlasFrame,v3FacilityStops} from '../../src/app/atlas.js'
import {compoundsInBounds,padExtents} from '../../src/world/v3/zoning.js'
import {roadAt,finishedGroundAt} from '../../src/world/v3/roads.js'
import {valleyAxisV} from '../../src/world/v3/watershed.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {V3WindowBuilder} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {Walker} from '../../src/simulation/navigation.js'

const kinds=['school','estate','factory','market','hospital','cinema']
for(const seed of [0,42,731]){
  const frame=v3AtlasFrame(seed,0,0)
  const compounds=compoundsInBounds(frame.root,-350,210,-245,400)
  const stops=v3FacilityStops(frame,compounds)
  assert.equal(frame.stops.length,6)
  assert.deepEqual(stops.map(s=>s.code),kinds,`seed ${seed}: missing home facilities`)
  assert.deepEqual(v3FacilityStops(frame,compounds),stops,'facility stops must be deterministic')
  const wb=new V3WindowBuilder(seed)
  for(const stop of stops){
    const site=compounds.find(c=>c.id===stop.compoundId)
    assert.equal(site?.kind,stop.code)
    if(stop.code==='estate')assert.ok(site.court?.gate,'estate stop should face a shared court gate')
    if(['school','hospital','factory'].includes(stop.code))assert.ok(site.large,'facility stop should face the full campus')
    const [lookX,lookZ]=frame.frame.vecToDisplay(site.su-stop.u,site.sv-stop.v)
    const forward=-Math.sin(stop.yaw)*lookX-Math.cos(stop.yaw)*lookZ
    assert.ok(forward/Math.hypot(lookX,lookZ)>.9999,'stop must face its landmark')
    const fu=site.faceU??0,fv=site.faceV??1
    const gateU=site.su+fu*site.d/2,gateV=site.sv+fv*site.d/2
    assert.ok((stop.u-gateU)*fu+(stop.v-gateV)*fv>=0,'stop must face the entrance side')
    assert.ok(finishedGroundAt(frame.root,stop.u,stop.v).passable)
    assert.ok(roadAt(frame.root,stop.u,stop.v).dist<.25,'stop must be on road center')
    for(const c of compounds){
      const [hu,hv]=padExtents(c)
      assert.ok(Math.abs(stop.u-c.su)>=hu+1.2||Math.abs(stop.v-c.sv)>=hv+1.2,'stop intersects compound')
    }
    // Exercise the same streamed supports and collision boxes used on arrival.
    const msg=wb.build(stop.a,stop.b,[],{needRays:false}).message
    const surfaces=msg.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
    const walker=new Walker({...msg,surfaces})
    const y=walker.floor(stop.x,stop.z,Infinity)
    assert.ok(Number.isFinite(y),`seed ${seed} ${stop.code}: no support`)
    const [x,fy,z]=walker.resolve(stop.x,stop.z,y)
    assert.ok(Number.isFinite(fy)&&Math.hypot(x-stop.x,z-stop.z)<.01,`seed ${seed} ${stop.code}: blocked`)
  }
}

// The optional buttons arrive asynchronously; the six original buttons work immediately.
const element=()=>({dataset:{},children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items}})
const oldDocument=globalThis.document
globalThis.document={createElement:element}
try{
  // With only the far bank in view, its outer street must still be drawn.
  const initial=v3AtlasFrame(0,0,0), far=initial.makeStop('test','test',0,-550,1,-550)
  const north=v3AtlasFrame(0,far.a,far.b,far.x,far.z,1080,550)
  assert.ok(north.topV+north.spanV< -40)
  const street=townPlan(north.root,0,0).streets.find(s=>s.v< -150)
  assert.ok(street)
  const strokes=[]
  let path=[]
  const ctx={
    beginPath(){path=[]},moveTo(x,y){path.push([x,y])},lineTo(x,y){path.push([x,y])},
    stroke(){strokes.push(path.slice())},measureText(){return {width:80}},
    getImageData(){return {}},putImageData(){},fillRect(){},fill(){},arc(){},closePath(){},
    save(){},restore(){},translate(){},rotate(){},strokeText(){},fillText(){},
  }
  const map={width:1080,height:550,clientWidth:1080,clientHeight:550,getContext(){return ctx}}
  drawAtlas(map,element(),{gen:'v3',seed:0,a:far.a,b:far.b},{x:far.x,z:far.z},()=>{})
  const x=north.X(street.lo),y=north.Y(valleyAxisV(north.root,0,street.lo)+street.v)
  assert.ok(strokes.some(p=>p.length>2&&Math.hypot(p[0][0]-x,p[0][1]-y)<.001),'opposite-bank street missing from viewport')
  map._atlasCleanup()

  const canvas=createCanvas(1080,550), container=element()
  canvas.clientWidth=1080;canvas.clientHeight=550
  let destination=null
  drawAtlas(canvas,container,{gen:'v3',seed:42,a:0,b:0},{x:0,z:0},stop=>{destination=stop})
  assert.equal(container.children.length,6)
  container.children[0].onclick()
  assert.equal(destination.code,'center')
  await new Promise(resolve=>setTimeout(resolve,100))
  assert.deepEqual(container.children.slice(6).map(b=>b.dataset.stop),kinds)
  for(const button of container.children.slice(6)){
    button.onclick()
    assert.equal(destination.code,button.dataset.stop)
  }
  canvas._atlasCleanup()
  assert.equal(container.children.length,0)
}finally{globalThis.document=oldDocument}
console.log('v3 atlas facility stops: deterministic road-center landings, Walker clearance and buttons PASS')
