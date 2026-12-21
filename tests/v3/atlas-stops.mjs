import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {drawAtlas,v3AtlasFrame,v3FacilityStops,v3MapFill} from '../../src/app/atlas.js'
import {compoundsInBounds,padContains,villagePlotsInBounds} from '../../src/world/v3/zoning.js'
import {roadAt,finishedGroundAt} from '../../src/world/v3/roads.js'
import {gapSaddleU,departureU,valleyAxisV,floodplainStream} from '../../src/world/v3/watershed.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {streetV,crossStation} from '../../src/world/v3/alignment.js'
import {passStation} from '../../src/world/v3/pass.js'
import {world as v3World} from '../../src/world/v3/seed.js'
import {AXIS_REACH,siteU} from '../../src/world/v3/sites.js'
import {settlementRank,nextCounty,passOpen} from '../../src/world/v3/settlements.js'
import {V3WindowBuilder} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {Walker} from '../../src/simulation/navigation.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'

// Regional and local maps share this palette, including all three infill uses.
const retail=[{kind:'commerce'},{kind:'market'},{kind:'civicShop'},{kind:'infill',use:'shop'}]
const residential=[{kind:'estate'},{kind:'infill',use:'home',type:'house'},{kind:'infill',use:'shed'}]
assert.ok(retail.every(item=>v3MapFill(item)))
assert.ok(retail.every(shop=>residential.every(home=>v3MapFill(shop)!==v3MapFill(home))))
assert.notEqual(v3MapFill(residential[1]),v3MapFill(residential[2]))

const kinds=['school','estate','factory','market','hospital','cinema']
for(let seed=0;seed<32;seed++){
  const frame=v3AtlasFrame(seed,0,0)
  assert.equal(settlementRank(frame.root,0,0),'county')
  for(const [city,dir] of [[frame.next,1],[frame.prev,-1]]){
    assert.equal(city.k,nextCounty(frame.root,0,0,dir))
    assert.equal(settlementRank(frame.root,city.k,0),'county')
    assert.ok(dir*city.k>0)
    for(let k=dir;k!==city.k;k+=dir)assert.notEqual(settlementRank(frame.root,k,0),'county','county shortcut skipped a closer county')
    const stop=frame.stops.find(s=>s.code===(dir>0?'next':'prev'))
    assert.ok(Math.abs(stop.u-city.seatU)<.001)
    const there=v3AtlasFrame(seed,stop.a,stop.b,stop.x,stop.z)
    assert.ok(there.X(there.curU)>20&&there.X(there.curU)<1060)
    assert.ok(there.Y(there.curV)>20&&there.Y(there.curV)<530)
  }
  assert.ok(passOpen(frame.root,0,0)&&passOpen(frame.root,0,-1))
  assert.ok(frame.X(frame.home.seatU)>0&&frame.X(frame.next.seatU)<1080)
  assert.ok(frame.Y(frame.home.seatV)>0&&frame.Y(frame.home.seatV)<550)
  assert.ok(frame.Y(frame.next.seatV)>0&&frame.Y(frame.next.seatV)<550)
  if(seed<8)for(let k=-3;k<=4;k++){
    const rank=settlementRank(frame.root,k,0),plan=townPlan(frame.root,k,0)
    if(rank==='village'){
      assert.ok(plan.crossings.length===0&&plan.streets.every(s=>s.lo===s.hi),'village must not have urban roads')
    }else assert.ok(plan.crossings.some(c=>c.bridge),`${rank} should have a town bridge`)
  }
}
for(const seed of [0,42,731]){
  const frame=v3AtlasFrame(seed,0,0)
  const homeU=siteU(frame.root,0,0)
  const compounds=compoundsInBounds(frame.root,homeU-350,homeU+210,-AXIS_REACH-214,AXIS_REACH+354)
  const stops=v3FacilityStops(frame,compounds)
  assert.equal(frame.stops.length,6)
  for(const cross of townPlan(frame.root,0,0).crossings){
    if(cross.bridge)continue
    const endU=cross.endU??cross.u
    const v0=streetV(frame.root,0,cross.u,cross.from),v1=streetV(frame.root,0,endU,cross.to)
    const alignment={u:cross.u,endU,vLo:v0+(cross.from===120?4.2:2.6)+1.8,vHi:v1-(cross.to===120?4.2:2.6)-1.8}
    for(let i=1;i<10;i++){
      const v=v0+(v1-v0)*i/10
      const u=v<=alignment.vLo?alignment.u:v>=alignment.vHi?endU:crossStation(alignment,v).u
      const rd=roadAt(frame.root,u,v)
      assert.ok(rd.kind!=='none'&&rd.dist<.4,`seed ${seed}: mapped crossing is off the actual road`)
    }
  }
  for(const stop of frame.stops){
    const rd=roadAt(frame.root,stop.u,stop.v)
    assert.ok(rd.kind!=='none'&&rd.dist<.4,`seed ${seed} ${stop.code}: off the road center`)
    const look=stop.code==='pass'||stop.code==='bridge'
      ?[passStation(frame.root,0,0,stop.v+24).u,stop.v+24]
      :[stop.u+(stop.code==='next'?-22:22),streetV(frame.root,0,stop.u+(stop.code==='next'?-22:22),120)]
    const [dx,dz]=frame.frame.vecToDisplay(look[0]-stop.u,look[1]-stop.v)
    assert.ok((-Math.sin(stop.yaw)*dx-Math.cos(stop.yaw)*dz)/Math.hypot(dx,dz)>.9999,`seed ${seed} ${stop.code}: incorrect road heading`)
  }
  assert.deepEqual(stops.map(s=>s.code),kinds,`seed ${seed}: missing home facilities`)
  assert.deepEqual(v3FacilityStops(frame,compounds),stops,'facility stops must be deterministic')
  const wb=new V3WindowBuilder(seed)
  for(const stop of stops){
    const site=compounds.find(c=>c.id===stop.compoundId)
    assert.equal(site?.kind,stop.code)
    const spec=buildCompoundSpec(site)
    assert.equal(stop.label,spec.displayName,`seed ${seed} ${stop.code}: incorrect facility name`)
    const expectedType={school:'小学',estate:'住宅区',factory:'纺织厂',market:'菜场',
      hospital:spec.large?'人民医院':'卫生院',cinema:spec.palace?'文化宫':'电影院'}
    assert.equal(stop.typeName,expectedType[stop.code])
    if(stop.code==='estate')assert.ok(site.court?.gate,'estate stop should face a shared court gate')
    if(['school','hospital','factory'].includes(stop.code))assert.ok(site.large,'facility stop should face the full campus')
    const [lookX,lookZ]=frame.frame.vecToDisplay(site.su-stop.u,site.sv-stop.v)
    const forward=-Math.sin(stop.yaw)*lookX-Math.cos(stop.yaw)*lookZ
    assert.ok(forward/Math.hypot(lookX,lookZ)>.9999,'stop must face its landmark')
    const fu=site.faceU??0,fv=site.faceV??1
    const gateU=site.su+fu*site.d/2,gateV=site.sv+fv*site.d/2
    assert.ok((stop.u-gateU)*fu+(stop.v-gateV)*fv>=0,'stop must face the entrance side')
    assert.ok(Math.abs((stop.u-gateU)*fv-(stop.v-gateV)*fu)<.001,'stop must lie on the gate facing ray')
    assert.ok(finishedGroundAt(frame.root,stop.u,stop.v).passable)
    const road=roadAt(frame.root,stop.u,stop.v)
    assert.ok(road.dist<.25&&road.kind!=='bridge','facility stop must be on a non-bridge road center')
    for(const c of compounds){
      const du=stop.u-c.su,dv=stop.v-c.sv,fu=c.faceU??0,fv=c.faceV??1
      const x=du*fv-dv*fu,z=du*fu+dv*fv
      assert.ok(Math.abs(x)>=c.w/2+1.2||Math.abs(z)>=c.d/2+1.2,'stop intersects oriented compound')
      assert.equal(padContains(c,stop.u,stop.v,1.2),false)
    }
    // Exercise the same streamed supports and collision boxes used on arrival.
    const msg=wb.build(stop.a,stop.b,[],{needRays:false}).message
    if(seed===0&&stop.code==='school'){
      const infill=msg.mapItems.filter(item=>item.kind==='infill')
      assert.ok(infill.length,'local map must include infill plots')
      assert.ok(infill.every(item=>['shop','home','shed'].includes(item.use)),'local map lost infill use')
    }
    const surfaces=msg.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
    const walker=new Walker({...msg,surfaces})
    const y=walker.floor(stop.x,stop.z,Infinity)
    assert.ok(Number.isFinite(y),`seed ${seed} ${stop.code}: no support`)
    const [x,fy,z]=walker.resolve(stop.x,stop.z,y)
    assert.ok(Number.isFinite(fy)&&Math.hypot(x-stop.x,z-stop.z)<.01,`seed ${seed} ${stop.code}: blocked`)
  }
}

// Synthetic compounds isolate arbitrary headings, including all quadrants.
// Their gates face one real generated road; each stop must land on that ray.
{
  const atlas=v3AtlasFrame(0,0,0),u=atlas.home.seatU+28,v=streetV(atlas.root,0,u,120)
  for(const angle of [.3,-.4,1.2,2.3,3.8,5.3]){
    const fu=Math.sin(angle),fv=Math.cos(angle)
    const c={id:`rotated-${angle}`,kind:'school',countyName:atlas.home.name,large:true,
      su:u-fu*14,sv:v-fv*14,w:8,d:10,faceU:fu,faceV:fv}
    const stops=v3FacilityStops(atlas,[c])
    assert.equal(stops.length,1,`no road approach for heading ${angle}`)
    const stop=stops[0],gu=c.su+fu*c.d/2,gv=c.sv+fv*c.d/2
    const du=stop.u-gu,dv=stop.v-gv
    assert.ok(Math.abs(du*fv-dv*fu)<.001,'rotated entrance approach is not collinear')
    assert.ok(du*fu+dv*fv>0,'rotated entrance approach is behind gate')
    assert.ok(roadAt(atlas.root,stop.u,stop.v).dist<.25)
    assert.equal(padContains(c,stop.u,stop.v,1.2),false)
  }
  const cross=townPlan(atlas.root,0,0).crossings.find(c=>!c.bridge&&c.from===120&&Math.abs(c.u)<100)
  assert.ok(cross)
  const endU=cross.endU??cross.u,v0=streetV(atlas.root,0,cross.u,cross.from)
  const v1=streetV(atlas.root,0,endU,cross.to),vMid=(v0+v1)/2
  const uMid=crossStation({u:cross.u,endU,vLo:v0+6,vHi:v1-4.4},vMid).u
  for(const angle of [1.1,2,4.4,5.1]){
    const fu=Math.sin(angle),fv=Math.cos(angle)
    const c={id:`cross-${angle}`,kind:'school',countyName:atlas.home.name,large:true,
      su:uMid-fu*14,sv:vMid-fv*14,w:8,d:10,faceU:fu,faceV:fv}
    const [stop]=v3FacilityStops(atlas,[c])
    assert.ok(stop,`no cross-street approach for heading ${angle}`)
    assert.ok(roadAt(atlas.root,stop.u,stop.v).id?.startsWith('urban/cross/'))
    const du=stop.u-(c.su+fu*c.d/2),dv=stop.v-(c.sv+fv*c.d/2)
    assert.ok(Math.abs(du*fv-dv*fu)<.001&&du*fu+dv*fv>0)
  }
}

// The optional buttons arrive asynchronously; the six original buttons work immediately.
const element=()=>({dataset:{},children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items}})
const oldDocument=globalThis.document
globalThis.document={createElement:element}
try{
  // With only the far bank in view, its outer street must still be drawn.
  const initial=v3AtlasFrame(0,0,0),riverV=valleyAxisV(initial.root,0,0)
  const farV=riverV-initial.spanV/2-120
  const far=initial.makeStop('test','test',0,farV,1,farV)
  const north=v3AtlasFrame(0,far.a,far.b,far.x,far.z,1080,550)
  assert.ok(north.topV+north.spanV<riverV-40)
  const street=townPlan(north.root,0,0).streets.find(s=>s.v< -150)
  assert.ok(street)
  const strokes=[],waterStrokes=[],rendered=new Set()
  const pointKey=(x,y)=>`${x.toFixed(5)},${y.toFixed(5)}`
  let path=[]
  const ctx={
    beginPath(){path=[]},moveTo(x,y){path.push([x,y])},lineTo(x,y){path.push([x,y])},
    stroke(){strokes.push(path.slice());if(this.strokeStyle==='#5c9393')waterStrokes.push(path.slice())},measureText(){return {width:80}},
    getImageData(){return {}},putImageData(){},fillRect(){},fill(){},arc(){},closePath(){},
    save(){},restore(){},translate(x,y){rendered.add(pointKey(x,y))},rotate(){},strokeText(){},fillText(){},
  }
  const map={width:1080,height:550,clientWidth:1080,clientHeight:550,getContext(){return ctx}}
  drawAtlas(map,element(),{gen:'v3',seed:0,a:far.a,b:far.b},{x:far.x,z:far.z},()=>{})
  const x=north.X(street.lo),y=north.Y(streetV(north.root,0,street.lo,street.v))
  assert.ok(strokes.some(p=>p.length>2&&Math.hypot(p[0][0]-x,p[0][1]-y)<.001),'opposite-bank street missing from viewport')
  map._atlasCleanup()

  // Drawn tributary segments must have wet endpoints; dry reaches disappear.
  let streamSeed,streamFrame
  for(let seed=0;seed<256;seed++){
    const root=v3World(seed),points=floodplainStream(root,0,0)
    if(!points)continue
    const frame=v3AtlasFrame(seed,0,0)
    if(points.filter(p=>heightAt(root,p.u,p.v).wet&&frame.X(p.u)>=0&&frame.X(p.u)<1080&&frame.Y(p.v)>=0&&frame.Y(p.v)<550).length>=2){
      streamSeed=seed;streamFrame=frame;break
    }
  }
  assert.ok(streamFrame,'expected a visible wet tributary among sampled seeds')
  waterStrokes.length=0
  drawAtlas(map,element(),{gen:'v3',seed:streamSeed,a:0,b:0},{x:0,z:0},()=>{})
  assert.ok(waterStrokes.length>0,'visible wet tributary was not drawn')
  for(const path of waterStrokes){
    const points=[...path,[(path[0][0]+path[1][0])/2,(path[0][1]+path[1][1])/2]]
    for(const [x,y] of points){
      const u=streamFrame.leftU+x/streamFrame.scale,v=streamFrame.topV+y/streamFrame.scale
      assert.ok(heightAt(streamFrame.root,u,v).wet,'tributary was drawn on dry ground')
    }
  }
  map._atlasCleanup()

  // A shifted county can remain visible after the nominal grid cell's old
  // bounds have left the viewport. Its streets must still be enumerated.
  let shifted
  for(let seed=0;seed<40&&!shifted;seed++){
    const frame=v3AtlasFrame(seed,0,0),k=2,site=siteU(frame.root,k,0)
    const street=townPlan(frame.root,k,0).streets.find(s=>s.v!==120&&s.hi>k*1152+220)
    if(site>k*1152+80&&street)shifted={seed,frame,k,site,street}
  }
  assert.ok(shifted,'expected an irregularly shifted visible county')
  const desiredLeft=shifted.k*1152+211
  const shiftedDestination=shifted.frame.makeStop('test','test',desiredLeft+shifted.frame.spanU/2,
    streetV(shifted.frame.root,0,shifted.site,120),shifted.site,0)
  const shiftedFrame=v3AtlasFrame(shifted.seed,shiftedDestination.a,shiftedDestination.b,shiftedDestination.x,shiftedDestination.z)
  assert.ok(shiftedFrame.leftU>shifted.k*1152+210&&shiftedFrame.leftU<shifted.site+210)
  strokes.length=0
  drawAtlas(map,element(),{gen:'v3',seed:shifted.seed,a:shiftedDestination.a,b:shiftedDestination.b},
    {x:shiftedDestination.x,z:shiftedDestination.z},()=>{})
  const sx=shiftedFrame.X(shifted.street.lo)
  const sy=shiftedFrame.Y(streetV(shiftedFrame.root,0,shifted.street.lo,shifted.street.v))
  assert.ok(strokes.some(p=>p.length>2&&Math.hypot(p[0][0]-sx,p[0][1]-sy)<.001),'shifted county street omitted')
  map._atlasCleanup()

  // Both the pass and an oblique town crossing must follow the generated
  // alignments, including the crossing's rounded portals.
  let angled
  for(let seed=0;seed<50&&!angled;seed++){
    const frame=v3AtlasFrame(seed,0,0)
    const cross=townPlan(frame.root,0,0).crossings.find(c=>!c.bridge&&c.endU!=null&&Math.abs(c.endU-c.u)>1)
    if(cross)angled={seed,frame,cross}
  }
  assert.ok(angled,'expected an oblique crossing among the sampled seeds')
  strokes.length=0
  drawAtlas(map,element(),{gen:'v3',seed:angled.seed,a:0,b:0},{x:0,z:0},()=>{})
  const {frame:af,cross}=angled, endU=cross.endU??cross.u
  const v0=streetV(af.root,0,cross.u,cross.from),v1=streetV(af.root,0,endU,cross.to)
  const align={u:cross.u,endU,vLo:v0+(cross.from===120?4.2:2.6)+1.8,vHi:v1-(cross.to===120?4.2:2.6)-1.8}
  const n=Math.max(1,Math.ceil((v1-v0)/Math.max(8,2/af.scale))), mid=Math.floor(n/2), v=v0+(v1-v0)*mid/n
  const u=v<=align.vLo?align.u:v>=align.vHi?align.endU:crossStation(align,v).u
  assert.ok(strokes.some(p=>p.length===n+1&&Math.hypot(p[0][0]-af.X(cross.u),p[0][1]-af.Y(v0))<.001&&
    Math.hypot(p[mid][0]-af.X(u),p[mid][1]-af.Y(v))<.001&&Math.hypot(p[n][0]-af.X(endU),p[n][1]-af.Y(v1))<.001),
  'oblique crossing does not follow its aligned portals')
  const us=gapSaddleU(af.root,0,0),depart=departureU(af.root,0,0)
  const end=row=>streetV(af.root,row,row===0?depart:us,120)
  const lo=end(0),hi=end(1),count=Math.ceil((hi-lo)/Math.max(24,4/af.scale)),ix=Math.floor(count/2),pv=lo+(hi-lo)*ix/count
  assert.ok(strokes.some(p=>p.length===count+1&&
    Math.hypot(p[0][0]-af.X(depart),p[0][1]-af.Y(lo))<.001&&
    Math.hypot(p[ix][0]-af.X(passStation(af.root,0,0,pv).u),p[ix][1]-af.Y(pv))<.001&&
    Math.hypot(p[count][0]-af.X(us),p[count][1]-af.Y(hi))<.001),
    'pass road does not follow its curved alignment and both junctions')
  let closed
  for(let k=-5;k<=8&&!closed;k++){
    const u0=departureU(af.root,k,0),u1=gapSaddleU(af.root,k,0)
    const a=streetV(af.root,0,u0,120),b=streetV(af.root,1,u1,120)
    if(!passOpen(af.root,k,0)&&af.X(u0)>0&&af.X(u0)<1080&&b>af.topV&&a<af.topV+af.spanV)
      closed={k,u0,u1,a,b}
  }
  assert.ok(closed,'expected a closed pass in the sampled viewport')
  const cn=Math.ceil((closed.b-closed.a)/Math.max(24,4/af.scale))
  assert.ok(!strokes.some(p=>p.length===cn+1&&
    Math.hypot(p[0][0]-af.X(closed.u0),p[0][1]-af.Y(closed.a))<.001&&
    Math.hypot(p[cn][0]-af.X(closed.u1),p[cn][1]-af.Y(closed.b))<.001),
  'closed pass must not be drawn')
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
  const expectedStops=v3FacilityStops(v3AtlasFrame(42,0,0))
  for(const button of container.children.slice(6)){
    button.onclick()
    assert.equal(destination.code,button.dataset.stop)
    const stop=expectedStops.find(s=>s.code===button.dataset.stop)
    assert.equal(button.children[0].textContent,stop.label)
    assert.ok(button.children[1].textContent.startsWith(stop.typeName+' · '))
  }
  canvas._atlasCleanup()
  assert.equal(container.children.length,0)

  // All in-view rural plots are painted even outside the county footprint.
  // Buttons remain usable while the incremental tasks are still pending.
  for(const seed of [731,42,1998,2025]){
    const frame=v3AtlasFrame(seed,0,0)
    const villages=villagePlotsInBounds(frame.root,frame.leftU,frame.leftU+frame.spanU,frame.topV,frame.topV+frame.spanV)
    const expected=new Set(villages.map(c=>pointKey(frame.X(c.su),frame.Y(c.sv))))
    rendered.clear();strokes.length=0
    const buttons=element()
    let clicked=null
    drawAtlas(map,buttons,{gen:'v3',seed,a:0,b:0},{x:0,z:0},stop=>{clicked=stop})
    assert.equal(buttons.children.length,6)
    buttons.children[0].onclick()
    assert.equal(clicked?.code,'center')
    const deadline=performance.now()+30000
    while([...expected].some(key=>!rendered.has(key))&&performance.now()<deadline)
      await new Promise(resolve=>setTimeout(resolve,10))
    const missing=[...expected].filter(key=>!rendered.has(key))
    assert.equal(missing.length,0,`seed ${seed}: ${missing.length}/${expected.size} in-view rural plots missing`)
    console.log(`seed ${seed}: ${expected.size} rural plots painted`)
    map._atlasCleanup()
  }
  rendered.clear()
  const cancelledButtons=element()
  drawAtlas(map,cancelledButtons,{gen:'v3',seed:1998,a:0,b:0},{x:0,z:0},()=>{})
  map._atlasCleanup()
  await new Promise(resolve=>setTimeout(resolve,30))
  assert.equal(cancelledButtons.children.length,0,'closed map kept its buttons')
  assert.equal(rendered.size,0,'closed map continued drawing rural or county plots')
}finally{globalThis.document=oldDocument}
console.log('v3 atlas facility stops: deterministic road-center landings, Walker clearance and buttons PASS')
