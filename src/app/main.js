import {shoreDistance} from '../world/districts/lakeshore.js'
import {drawAtlas,v3MapFill} from './atlas.js'
import {riverProfile} from '../world/districts/river-belt.js'
import {graphics,View} from '../render/renderer.js'
import {TownStream} from './town-stream.js'
import {blockSize} from '../world/town.js'
import {townMaps} from '../resources/town-light.js'
import {resources} from '../resources/loader.js'
import {makeWorld} from '../world/create-world.js'
import {Walker,landmarks as authoredLandmarks} from '../simulation/navigation.js'
import {neighborhood,edge,townSeed,townGen} from '../world/neighborhood.js'
import {mapFootprint} from '../world/footprints.js'
import {weatherNames,clockText,clamp} from '../simulation/atmosphere.js'
import {createLiveAtmosphere} from './live-atmosphere.js'
import {Soundscape} from '../simulation/sound.js'
import {ImmersiveVR} from './xr.js'
import {applySceneEntry} from './scene-entry.js'
import {makeDongfengDetails} from '../world/details/dongfeng-models.js'

const $=id=>document.getElementById(id), body=document.body
const canvas=$('world'),loading=$('loading'),lookHint=$('lookHint')
const status=loading.querySelector('p')
const retry=loading.querySelector('button')
retry.onclick=()=>location.reload()
const touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0&&innerWidth<820
body.classList.toggle('touch',touch)
const state=createLiveAtmosphere(townSeed,townGen),sound=new Soundscape(townSeed)
const mapExtent=edge+2
const mapPercent=value=>clamp((value+mapExtent)/(2*mapExtent)*100,0,100)
let stream,view,walker,renderer,playing=false,opened='',drag=null,locked=false
let unlocking=false,lockAfterUnlock=false,panelOpener=null
let autoQuality=true,active=false,pendingPhoto=false,sounding=false,audioSeq=0,mapDirty=true
let fps=0,count=0,slowFrames=0,fastFrames=0,attemptedHigh=0,lastMeasure=0,lastTime=0
let contextPending=false,lostTimer=0,readyOnce=false
let xr,frameId=0,resetScreenControls=()=>{}
const activeLandmarks=()=>stream?stream.landmarks:authoredLandmarks
const activeRoads=()=>stream?stream.roads:null
const activeMapItems=()=>stream?stream.mapItems:neighborhood
const startQ=touch?0:1
const by=(key,fn)=>document.querySelectorAll('[data-'+key+']').forEach(el=>fn(el,+el.dataset[key]))
const toggle=(key,n)=>by(key,(el,v)=>{
  el.classList.toggle('selected',n===v);el.setAttribute('aria-pressed',String(n===v))
})
const timers={}
function notify(text,id='toast',duration=2180){
  const el=$(id)
  if(id==='toast')$('tips').classList.remove('show')
  el.textContent=text;el.classList.add('show')
  clearTimeout(timers[id])
  timers[id]=setTimeout(()=>el.classList.remove('show'),duration)
}
function updateClock(){
  const time=clockText(state.hour)
  if($('readout').textContent!==time){
    $('readout').textContent=time;$('timeLabel').textContent=time
    $('hours').value=String(Math.floor(state.hour*60))
  }
  const label=weatherNames[state.weather]
  if($('weatherLabel').textContent!==label)$('weatherLabel').textContent=label
}
function updateReflectionMode(){
  const el=$('reflectionMode')
  if(el.textContent!==view.rayMode)el.textContent=view.rayMode
}
function updatePanel(){
  updateReflectionMode()
  updateClock()
  toggle('period',state.period);toggle('weather',state.autoWeather?-1:state.weather)
  toggle('night',state.nightGain)
  toggle('fly',+walker.flying)
  toggle('q',autoQuality?-1:view.quality)
  $('cycle').textContent=state.cycle?'暂停时间':'播放时间'
  $('ao').checked=view.sao;$('reflect').checked=view.reflect;$('ambient').checked=sounding
  $('flyKeys').hidden=!walker.flying
}
function updateLookHint(){
  lookHint.hidden=!playing||touch||!!opened||locked||!!drag||contextPending||body.classList.contains('clean')
}
function updateFocusTargets(){
  const modal=!!opened,clean=body.classList.contains('clean')
  const immersive=!!xr?.presenting
  canvas.inert=modal||immersive
  $('title').inert=modal||playing||clean||immersive
  $('tools').inert=modal||locked||clean||immersive
  $('touch').inert=modal||clean||immersive
  $('settings').inert=immersive
  $('mapPanel').inert=immersive
  $('curtain').inert=immersive
}
function setLocked(value){
  locked=value;body.classList.toggle('locked',locked)
  updateLookHint();updateFocusTargets()
}
function setPlaying(){
  if(!playing){
    playing=true;body.classList.add('playing')
    updateLookHint();updateFocusTargets()
    notify(touch?'左手移动，右手环顾。点右上角可换天气。':'Shift 加速　 F 飞行　 M 地图　 Esc 设置','tips',4450)
  }
}
function requestMouse(){
  if(xr?.presenting||touch||!playing||opened||drag||contextPending||!canvas.requestPointerLock)return
  if(document.pointerLockElement){
    if(unlocking)lockAfterUnlock=true
    return
  }
  if(unlocking){
    // The browser has released the pointer, but its change event may still be queued.
    lockAfterUnlock=unlocking=false
    setLocked(false)
  }
  try{
    canvas.requestPointerLock()?.catch(updateLookHint)
  }catch{updateLookHint()}
}
function release(){
  lockAfterUnlock=false
  if(!unlocking&&document.pointerLockElement===canvas){
    unlocking=true;document.exitPointerLock()
  }
}
function panel(name='',trigger=document.activeElement){
  walker.stop();drag=null
  $('stick').firstElementChild.style.transform=''
  if(name&&!opened)panelOpener=trigger===body?null:trigger
  opened=name
  $('settings').hidden=name!=='settings'
  $('mapPanel').hidden=name!=='mapPanel'
  $('curtain').hidden=!name
  body.classList.toggle('opened',!!name)
  if(name){
    release();updatePanel()
    body.classList.remove('clean')
    $('tips').classList.remove('show')
  }
  updateLookHint();updateFocusTargets()
  if(name){
    $(name).scrollTop=0
    $(name).querySelector('.close').focus({preventScroll:true})
    if(name==='mapPanel'){
      if(mapDirty)mapLabels()
      if(stream)mapMode(false)
      requestAnimationFrame(placeMapLabels)
    }
  }else{
    $('countyMap')._atlasCleanup?.()
    if(xr?.presenting){panelOpener=null;return}
    const target=panelOpener?.isConnected&&!panelOpener.closest('[hidden],[inert]')?panelOpener:canvas
    panelOpener=null
    target.focus({preventScroll:true})
    if(document.activeElement!==target)canvas.focus({preventScroll:true})
  }
}
function enter(){
  setPlaying();panel();requestMouse()
}
function dismissPanel(){
  panel()
}
function go(i){
  const stops=activeLandmarks()
  if(!stops[i])return
  const fromMap=opened==='mapPanel'
  setPlaying()
  if(opened)panel()
  if(stream){stream.home=false;stream.destination=null}
  walker.go(i);view.resetHistory();updatePanel()
  $('tips').classList.remove('show')
  notify(stops[i][0],'place')
  if(fromMap)requestMouse()
}
function fly(){
  const landing=walker.flying
  walker.fly()
  if(landing)view.resetHistory()
  updatePanel()
  notify(walker.flying?(touch?'飞行中，点右下角升降':'飞行中　 E 上升　 Q 下降　 F 落地'):'已切换为步行')
}
function syncSoundUI(){
  $('sound').querySelector('use').setAttribute('href',sounding?'#i-sound':'#i-muted')
  $('sound').classList.toggle('on',sounding);$('sound').setAttribute('aria-pressed',String(sounding))
  $('sound').title=(sounding?'关闭':'开启')+'环境声 (B)'
  $('ambient').checked=sounding
}
async function audio(on){
  const seq=++audioSeq
  let ok=false
  try{
    ok=!!(await sound.setEnabled(on))
  }catch{ok=false}
  if(seq!==audioSeq)return
  sounding=ok
  syncSoundUI()
  if(on&&!sounding)notify('未能开启声音，请在浏览器里允许播放音频。')
  else notify(sounding?'已开启环境声':'已静音')
}
function hour(h){
  state.cycle=false
  state.setHour(h+.0000001)
  updatePanel()
}
function pause(){
  state.cycle=!state.cycle;updatePanel()
  notify((state.cycle?'时间继续流动　':'时间暂停在　')+clockText(state.hour))
}
function weather(n){
  state.changeWeather(n);updatePanel()
  notify(n<0?'天气将自动变化':weatherNames[n])
}
function photograph(){
  pendingPhoto=true
}
function capture(){
  pendingPhoto=false
  canvas.toBlob(blob=>{
    if(!blob){notify('未能保存，请重试');return}
    const url=URL.createObjectURL(blob),a=document.createElement('a')
    const place=activeLandmarks()[closest()]?.[0]??'街景'
    a.href=url;a.download='夏日回声-'+place+'-'+clockText(state.hour).replace(':','')+'.png'
    a.click();setTimeout(()=>URL.revokeObjectURL(url),8000)
    $('flash').animate([{opacity:.53},{opacity:0}],{duration:360})
    notify('已生成无界面照片')
  },'image/png')
}
function closest(){
  let best=0,min=1e6
  activeLandmarks().forEach(([,p],i)=>{
    const d=(p[0]-walker.x)**2+(p[2]-walker.z)**2
    if(d<min){min=d;best=i}
  })
  return best
}
function seedControls(){
  const input=$('seedInput'),reset=$('seedReset')
  if(townSeed!==null){
    const name='世界种子 '+townSeed+(townGen==='legacy'?' · legacy':'')
    input.value=String(townSeed)
    reset.hidden=false
    body.classList.add('seeded')
    $('districtName').textContent=$('mapTitle').textContent=name
    document.title='夏日回声 · '+name
    canvas.setAttribute('aria-label',name+' 3D 场景，点击进入。按 M 打开地图，按 Esc 打开设置。')
  }
  function visit(seed){
    // Replace the fragment so Back cannot silently change the seed of a running scene.
    const url=new URL(location.href)
    url.hash=seed===null?(__WORLD__?'dongfeng':''):'seed='+seed+(townGen==='legacy'?'&gen=legacy':'')
    try{history.replaceState(history.state,'',url)}catch{location.hash=url.hash}
    location.reload()
  }
  input.oninput=()=>{
    input.removeAttribute('aria-invalid')
    $('seedError').hidden=true
  }
  $('seedForm').onsubmit=e=>{
    e.preventDefault()
    if(!/^[0-9]+$/.test(input.value)||!input.validity.valid){
      input.setAttribute('aria-invalid','true')
      $('seedError').hidden=false
      input.focus()
      return
    }
    visit(input.valueAsNumber)
  }
  $('seedRandom').onclick=()=>{
    const seed=crypto.getRandomValues(new Uint32Array(1))[0]
    visit(seed===townSeed?(seed+1)>>>0:seed)
  }
  reset.onclick=()=>visit(null)
}
// The map uses the same x/z coordinates and yaw as the world. SVG y is z.
function drawMap(){
  const svg=$('mapDrawing'), ns='http://www.w3.org/2000/svg'
  svg.setAttribute('viewBox',`${-mapExtent} ${-mapExtent} ${2*mapExtent} ${2*mapExtent}`)
  const add=(tag,attrs)=>{
    const node=document.createElementNS(ns,tag)
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value)
    svg.append(node)
    return node
  }
  const road=(d,width,stroke='#fff5dc')=>add('path',{d,fill:'none',stroke,'stroke-width':width,'stroke-linecap':'butt'})
  add('rect',{x:-mapExtent,y:-mapExtent,width:2*mapExtent,height:2*mapExtent,fill:'#d8cead'})
  const roads=activeRoads(),items=activeMapItems(),stops=activeLandmarks()
  if(roads){
    for(const p of items){
      if(p.type==='countryGround'||p.type==='riverBelt'){
        const transform='translate('+p.x+' '+p.z+') rotate('+(-(p.yaw??0)*180/Math.PI)+')'
        add('rect',{x:-18,y:-18,width:36,height:36,fill:p.village?'#c2be91':'#b4bd8c',transform})
        if(p.type==='riverBelt'){
          const points=[]
          for(const side of [0,1])for(let n=0;n<=24;n++){
            const z=(side?24-n:n)*1.5
            points.push([riverProfile(p.seed,p.row*36+z)[side],z-18])
          }
          add('polygon',{points:points.join(' '),fill:'#6f9e9c',transform})
        }
      }
      if(p.type==='lakeshore'){
        const transform='translate('+p.x+' '+p.z+') rotate('+(-(p.yaw??0)*180/Math.PI)+')'
        add('rect',{x:-18,y:-18,width:36,height:36,fill:'#b4bd8c',transform})
        let water=''
        for(let n=0;n<36;n++){
          let start
          for(let k=0;k<=36;k++){
            const wet=k<36&&shoreDistance(p.seed,p.col*36+k+.5,p.row*36+n+.5)<0
            if(wet&&start==null)start=k
            if(!wet&&start!=null){water+='M'+(start-18)+' '+(n-18)+'h'+(k-start)+'v1.1H'+(start-18)+'Z';start=null}
          }
        }
        if(water)add('path',{d:water,fill:'#6f9e9c',transform})
      }
      if(p.type==='waterTower')add('circle',{cx:p.x,cy:p.z,r:3.8,fill:'#906654'})
    }
    // Draw all kerbs first to keep intersecting roads continuous.
    for(const pad of [.56,0])for(const {x,z,width,length,yaw} of roads){
      if(yaw){
        add('rect',{x:-width/2-pad,y:-length/2-pad,width:width+pad*2,height:length+pad*2,
          fill:pad?'#ac956f':'#fff5dc',transform:`translate(${x} ${z}) rotate(${-yaw*180/Math.PI})`})
      }else{
        add('rect',{x:x-width/2-pad,y:z-length/2-pad,width:width+pad*2,height:length+pad*2,fill:pad?'#ac956f':'#fff5dc'})
      }
    }
  }else{
    add('rect',{x:-38,y:-38,width:76,height:76,fill:'#b6c19c'})
    road('M-76 51.6H76',12,'#bba880')
    road('M-76 51.6H76',9.6)
    road('M-76 -47H76M-52 -47V51.6',6)
    road('M49 -47V51.6M65 -47V51.6',4.5)
    road('M0 -25V51.6',6)
    road('M-52 0H0M0 7H49M-19 -47V51.6M19 -47V51.6',3.5)
    for(let i=0;i<10;i++)road(`M-2 ${47.28+.96*i}H2`,.42,'#d4bb91')
    add('rect',{x:53,y:-46,width:10,height:92,fill:'#76acb2',stroke:'#467f84','stroke-width':.5})
    for(const [z,width] of [[-28,3],[6.4,4]]){
      road(`M52 ${z}H64`,width+1.2,'#8c7359')
      road(`M49 ${z}H65`,width)
    }
  }
  for(const item of items){
    const {type,x,z,yaw=0}=item
    if(type==='tree'){
      add('circle',{cx:x,cy:z,r:1.18,fill:'#85996e'})
      continue
    }
    if(type==='estateGate'){
      for(const offset of [-4.65,4.65])add('rect',{x:offset-2.79,y:-.61,width:5.58,height:1.22,fill:'#94432b',
        transform:`translate(${x} ${z}) rotate(${-yaw*180/Math.PI})`})
      continue
    }
    const size=stream?.gen==='v3'&&Number.isFinite(item.width)&&Number.isFinite(item.depth)
      ?[item.width,item.depth]:mapFootprint(item)
    if(!size)continue
    const [width,height]=size
    const fill=(stream?.gen==='v3'?v3MapFill(item):null)??(type==='house'?'#bd9576':type==='marketStall'||type==='marketTent'?'#b9603c':
      type==='textileMill'?'#9e7e71':type==='parkPavilion'?'#9f4b3c':
      type==='flowerBed'?'#7d9b5e':type==='pingPongTable'?'#8a9690':
      type==='hospital'?'#d8d8cc':type==='cinema'?'#a84b3e':
      type==='school'?'#c7b88d':type==='civicShop'?'#5c7c66':type==='pointTower'?'#c8b9a6':'#ac7957')
    const style={fill,stroke:'#92775d','stroke-width':.35,transform:`translate(${x} ${z}) rotate(${-yaw*180/Math.PI})`}
    if(type==='arcadeCorner'){
      const hw=width/2,hh=height/2
      add('path',{d:`M${-hw} ${-hh}H${hw}V${hh-4}A4 4 0 0 1 ${hw-4} ${hh}H${-hw}Z`,...style})
    }else add('rect',{x:-width/2,y:-height/2,width,height,...style})
  }
  const leaders=stops.map(([,p])=>add('line',{x1:p[0],y1:p[2],x2:p[0],y2:p[2],
    stroke:'#3d4c43','stroke-width':1,'vector-effect':'non-scaling-stroke'}))
  for(const [,point] of stops)add('circle',{cx:point[0],cy:point[2],r:.95,fill:'#264b47',stroke:'#fff5dc','stroke-width':.4})
  return leaders
}
function placeMapLabels(){
  const map=$('map'), size=map.clientWidth
  if(!size)return
  const px=value=>mapPercent(value)*size/100
  const pinX=clamp(px(walker.x),15,size-15),pinY=clamp(px(walker.z),15,size-15)
  $('pin').style.cssText=`left:${pinX}px;top:${pinY}px;transform:translate(-50%,-50%) rotate(${-walker.yaw}rad)`
  const occupied=[[pinX-12,pinY-12,pinX+12,pinY+12]]
  const dots=activeLandmarks().map(([,p])=>[px(p[0]),px(p[2])])
  for(const button of map.querySelectorAll('.maplabel')){
    const [x,z]=button.mapPoint, width=button.offsetWidth, height=button.offsetHeight
    const anchorX=px(x),anchorY=px(z)
    let best,score=Infinity
    // Search the map in screen pixels, so narrow screens use the actual label sizes.
    for(let cy=height/2+2;cy<=size-height/2-2;cy+=4)for(let cx=width/2+2;cx<=size-width/2-2;cx+=4){
      const distance=(cx-anchorX)**2+(cy-anchorY)**2
      if(distance>=score)continue
      const rect=[cx-width/2,cy-height/2,cx+width/2,cy+height/2]
      let overlap=0
      for(const other of occupied)overlap+=Math.max(0,Math.min(rect[2]+3,other[2])-Math.max(rect[0]-3,other[0]))*
        Math.max(0,Math.min(rect[3]+3,other[3])-Math.max(rect[1]-3,other[1]))
      let cost=distance+overlap*1000
      if(cost>=score)continue
      for(const [dx,dy] of dots)if(dx>rect[0]-5&&dx<rect[2]+5&&dy>rect[1]-5&&dy<rect[3]+5)cost+=3600
      if(cost<score){score=cost;best={cx,cy,rect}}
    }
    if(best){
      button.style.left=best.cx/size*100+'%';button.style.top=best.cy/size*100+'%'
      button.leader.setAttribute('x2',(best.cx/size*2-1)*mapExtent)
      button.leader.setAttribute('y2',(best.cy/size*2-1)*mapExtent)
      occupied.push(best.rect)
    }
  }
}
function mapMode(far){
  $('map').hidden=far
  $('atlas').hidden=!far
  $('nearby').classList.toggle('selected',!far)
  $('journey').classList.toggle('selected',far)
  if(far){
    $('mapNote').textContent='红点是你的位置。点图上任意地方或选一站前往。'
    drawAtlas($('countyMap'),$('stops'),stream,walker,stop=>{
      panel()
      setPlaying()
      stream.depart(stop)
      notify('去往'+stop.label+'…','place',5000)
    })
  }else{
    $('countyMap')._atlasCleanup?.()
    mapCoordinates()
    requestAnimationFrame(placeMapLabels)
  }
}
function mapCoordinates(){
  const x=Math.round(stream.a*blockSize+walker.x),z=Math.round(stream.b*blockSize+walker.z)
  $('mapNote').textContent='当前位置 ('+x+', '+z+') 米　·　地图随你移动　·　Home 回到起点'
}
function mapLabels(){
  mapDirty=false
  const stops=activeLandmarks()
  $('mapDrawing').replaceChildren()
  for(const label of $('map').querySelectorAll('.maplabel'))label.remove()
  if(stops.length<10)$('mapKeys').textContent=stops.length?'1 – '+stops.length:'—'
  const leaders=drawMap()
  for(const [i,[name,point]] of stops.entries()){
    const button=document.createElement('button')
    button.className='maplabel';button.mapPoint=[point[0],point[2]];button.leader=leaders[i]
    if(i<10){
      const number=document.createElement('b')
      number.textContent=String((i+1)%10)
      button.append(number)
      button.setAttribute('aria-keyshortcuts',number.textContent)
    }else button.classList.add('outer')
    button.append(document.createTextNode(name))
    button.style.left=mapPercent(point[0])+'%';button.style.top=mapPercent(point[2])+'%'
    button.onclick=()=>go(i)
    $('map').append(button)
  }
  if(stream)mapCoordinates()
}
function controls(){
  seedControls()
  if(stream){
    $('mapMode').hidden=false
    $('nearby').onclick=()=>mapMode(false)
    $('journey').onclick=()=>mapMode(true)
  }
  mapLabels()
  addEventListener('resize',()=>{if(opened==='mapPanel')placeMapLabels()})
  $('enter').onclick=()=>enter()
  $('curtain').onclick=dismissPanel
  $('clock').onclick=$('options').onclick=e=>panel('settings',e.currentTarget)
  $('mapLink').onclick=$('mapBtn').onclick=e=>panel('mapPanel',e.currentTarget)
  $('sound').onclick=()=>audio(!sounding)
  $('ambient').onchange=e=>audio(e.target.checked)
  $('photo').onclick=photograph
  for(const el of document.querySelectorAll('.close'))el.onclick=dismissPanel
  for(const el of document.querySelectorAll('.resume'))el.onclick=()=>enter()
  $('hours').oninput=e=>hour(Number(e.target.value)/60)
  $('cycle').onclick=pause
  by('hour',(el,h)=>el.onclick=()=>hour(h))
  by('period',(el,n)=>el.onclick=()=>{state.period=n;state.cycle=true;updatePanel()})
  by('night',(el,n)=>el.onclick=()=>{state.nightGain=n;updatePanel()})
  by('weather',(el,n)=>el.onclick=()=>weather(n))
  by('q',(el,n)=>el.onclick=()=>{
    autoQuality=n===-1;slowFrames=fastFrames=0;attemptedHigh=0;lastMeasure=0
    view.setQuality(autoQuality?startQ:n)
    updatePanel()
  })
  by('fly',(el,n)=>el.onclick=()=>{if(walker.flying!==!!n)fly()})
  $('ao').onchange=e=>view.sao=e.target.checked
  $('reflect').onchange=e=>{
    view.reflect=e.target.checked
    view.prepareRays()
    updateReflectionMode()
  }
  $('screen').hidden=!document.fullscreenEnabled
  $('screen').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{notify('浏览器未允许切换全屏')}
  }
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('pointerdown',e=>{
    if(xr?.presenting||e.button!==0||opened||locked||drag)return
    setPlaying()
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,len:0}
    updateLookHint()
  })
  canvas.addEventListener('pointermove',e=>{
    if(xr?.presenting||opened||locked||drag?.id!==e.pointerId)return
    const x=e.clientX-drag.x,y=e.clientY-drag.y,k=e.pointerType==='touch'?.0051:.0032
    walker.turn(x*k,y*k)
    drag.len+=Math.abs(x)+Math.abs(y);drag.x=e.clientX;drag.y=e.clientY
  })
  canvas.addEventListener('pointerup',e=>{
    if(drag?.id!==e.pointerId)return
    const click=drag.len<5&&e.pointerType==='mouse'
    drag=null
    updateLookHint()
    if(click)requestMouse()
  })
  const cancelDrag=e=>{
    if(drag?.id!==e.pointerId)return
    drag=null;updateLookHint()
  }
  canvas.addEventListener('pointercancel',cancelDrag)
  canvas.addEventListener('lostpointercapture',cancelDrag)
  document.addEventListener('pointerlockchange',()=>{
    const wasLocked=locked,nowLocked=document.pointerLockElement===canvas
    if(xr?.presenting){
      lockAfterUnlock=false
      if(nowLocked)release()
      setLocked(false)
      return
    }
    if(nowLocked)drag=null
    walker.stop()
    setLocked(nowLocked)
    if(locked){
      if(opened||contextPending)release()
      else canvas.focus({preventScroll:true})
      return
    }
    const resume=lockAfterUnlock,wasUnlocking=unlocking
    lockAfterUnlock=unlocking=false
    if(resume)requestMouse()
    else if(wasLocked&&!wasUnlocking&&document.hasFocus()&&!opened&&playing)panel('settings')
  })
  document.addEventListener('pointerlockerror',updateLookHint)
  document.addEventListener('mousemove',e=>{
    if(!xr?.presenting&&locked&&!opened)walker.turn(e.movementX*.00232,e.movementY*.00232)
  })
  const stick=$('stick')
  let stickId=null
  const joystick=e=>{
    const rect=stick.getBoundingClientRect()
    let a=e.clientX-rect.x-rect.width/2,b=e.clientY-rect.y-rect.height/2
    const len=Math.max(37,Math.hypot(a,b))
    walker.stick=[a/len,b/len]
    stick.firstElementChild.style.transform='translate('+a/len*37+'px,'+b/len*37+'px)'
  }
  stick.onpointerdown=e=>{if(stickId!==null)return;stickId=e.pointerId;stick.setPointerCapture(e.pointerId);joystick(e)}
  stick.onpointermove=e=>{if(e.pointerId===stickId)joystick(e)}
  stick.onlostpointercapture=e=>{if(e.pointerId!==stickId)return;stickId=null;walker.stick=[0,0];stick.firstElementChild.style.transform=''}
  const resetFlyKeys=[]
  for(const button of $('flyKeys').children){
    let activeId=null
    resetFlyKeys.push(()=>{
      if(activeId!==null){try{button.releasePointerCapture(activeId)}catch{};activeId=null}
    })
    button.onpointerdown=e=>{if(activeId!==null)return;activeId=e.pointerId;button.setPointerCapture(e.pointerId);walker.keys.add(button.dataset.key)}
    button.onlostpointercapture=e=>{if(e.pointerId!==activeId)return;activeId=null;walker.keys.delete(button.dataset.key)}
  }
  resetScreenControls=()=>{
    if(drag){try{canvas.releasePointerCapture(drag.id)}catch{};drag=null}
    if(stickId!==null){try{stick.releasePointerCapture(stickId)}catch{};stickId=null}
    for(const reset of resetFlyKeys)reset()
    stick.firstElementChild.style.transform=''
    walker.stop()
  }
  const travel=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space','ControlLeft','PageUp','PageDown']
  window.addEventListener('keydown',e=>{
    if(xr?.presenting)return
    const c=e.code
    const flyDescend=walker.flying&&walker.keys.has('ControlLeft')&&travel.includes(c)
    if(e.metaKey||e.altKey||e.ctrlKey&&c!=='ControlLeft'&&!flyDescend)return
    if(opened&&c==='Tab'){
      e.preventDefault()
      const items=Array.from($(opened).querySelectorAll('button,input,summary')).filter(el=>!el.disabled&&el.getClientRects().length)
      const current=items.indexOf(document.activeElement),step=e.shiftKey?-1:1
      const next=current<0?(e.shiftKey?items[items.length-1]:items[0]):items[(current+step+items.length)%items.length]
      next?.focus()
      return
    }
    if(e.target===$('seedInput')&&(c!=='Escape'||e.isComposing))return
    if(c==='F3'){e.preventDefault();if(!e.repeat)$('stats').hidden=!$('stats').hidden;return}
    if(e.repeat&&!travel.includes(c))return
    if(c==='Escape'){
      e.preventDefault();if(opened)dismissPanel();else panel('settings');return
    }
    if(c==='KeyM'){if(opened==='mapPanel')dismissPanel();else panel('mapPanel');return}
    if(/^Digit[0-9]$/.test(c)&&opened!=='settings'){go((+c.slice(-1)+9)%10);return}
    if(c==='KeyK'){photograph();return}
    if(c==='KeyB'){audio(!sounding);return}
    if(opened)return
    if(e.target.closest?.('button')&&['Space','Enter'].includes(c))return
    if(travel.includes(c)){
      e.preventDefault();setPlaying();walker.keys.add(c)
      return
    }
    if(c==='KeyF'){setPlaying();fly()}
    if(c==='KeyH'){
      body.classList.toggle('clean');updateLookHint();updateFocusTargets()
    }
    if(c==='Home'||c==='KeyR'){
      if(stream&&(stream.a||stream.b||stream.destination)){
        walker.stop();stream.destination=null;stream.home=true;notify('正在回到起点…')
      }else go(0)
    }
    if(c==='Enter')enter()
    if(c==='KeyP')pause()
    if(c==='KeyC')weather(state.autoWeather?(state.weather===1?2:1):state.weather===0?-1:(state.weather+1)%4)
    if(c==='KeyT'){
      const next=[5.91,9.5,13.3,17.1,18.47,21.67].find(h=>h>state.hour+.025)??5.91
      hour(next);notify('已停在 '+clockText(state.hour)+'　按 P 继续')
    }
  })
  window.addEventListener('keyup',e=>walker.keys.delete(e.code))
  window.addEventListener('blur',()=>{if(xr?.presenting)xr.interruptTracking();else walker.stop();drag=null;lockAfterUnlock=false;updateLookHint()})
  window.addEventListener('resize',()=>{if(!contextPending&&!xr?.session)view.size(innerWidth,innerHeight)})
  document.addEventListener('visibilitychange',()=>{
    lastTime=lastMeasure=0;count=0
    if(document.hidden){walker.stop();if(sounding)sound.setEnabled(false)}
    else if(sounding){
      const seq=++audioSeq
      sound.setEnabled(true).then(ok=>{
        if(seq!==audioSeq)return
        sounding=!!ok
        syncSoundUI()
      }).catch(()=>{if(seq===audioSeq){sounding=false;syncSoundUI()}})
    }
  })
}
function fail(e,recoverable=false){
  active=false
  xr?.cancel()
  if(!recoverable)stream?.dispose()
  console.error(e)
  loading.classList.remove('ready');loading.classList.add('error')
  status.textContent=e?.message?.includes('WebGL 2')?e.message:'画面未能载入。请下载完整的 HTML，用已开启硬件加速的新版 Chrome 或 Edge 打开。'
  retry.hidden=false
}
function adaptive(now){
  if(!lastMeasure){lastMeasure=now;count=0;return}
  count++
  const span=now-lastMeasure
  if(span<1450)return
  fps=Math.round(count*1000/span)
  count=0;lastMeasure=now
  if(autoQuality){
    slowFrames=fps<(view.quality===3?27:31)?slowFrames+1:0
    fastFrames=fps>=54?fastFrames+1:0
    if(!touch&&view.quality>0&&view.quality<3&&attemptedHigh<=view.quality&&view.scale===1&&fastFrames>=2){
      attemptedHigh=view.quality+1
      fastFrames=0
      view.setQuality(attemptedHigh)
    }else if(slowFrames>=2){
      if(view.quality>0&&view.scale===1&&fps>20){
        view.scale=.853;view.size(innerWidth,innerHeight)
      }else if(view.quality>0)view.setQuality(view.quality-1)
      else if(view.scale>.58){view.scale=Math.max(.58,view.scale*.813);view.size(innerWidth,innerHeight)}
      slowFrames=0
    }
  }
  const stats=['流畅','均衡','精细','电影'][view.quality]+' · '+view.main.width+'×'+view.main.height+' · '+fps+' FPS'
  $('perf').textContent=stats
  const {visible,pages,bytes}=view.pages.stats
  $('stats').textContent=stats+' · '+view.rayMode+' · 几何细节 '+visible+'/'+pages+' 页 '+(bytes/1048576).toFixed(1)+' MiB'
  updateReflectionMode()
}
function loop(now,frame){
  if(!active)return
  if(xr?.presenting&&!frame)return
  if(!xr?.presenting&&frame)return
  if((frame||!document.hidden)&&!contextPending)try{
    const dt=lastTime?clamp((now-lastTime)*.001,0,.125):0
    let xrPose
    let listenerYaw=walker.yaw
    lastTime=now
    state.update(dt)
    if(frame){
      const pose=frame.getViewerPose(xr.space)
      const p=pose?.transform.position,q=pose?.transform.orientation
      const valid=p&&q&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)&&
        Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.z)&&Number.isFinite(q.w)
      if(valid){
        xrPose=pose
        xr.input(pose)
        const rigYaw=walker.yaw
        const headYaw=Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.y*q.y+q.x*q.x))
        walker.yaw+=headYaw
        listenerYaw=walker.yaw
        walker.update(dt,view.camera)
        walker.yaw=rigYaw
      }else{
        xrPose=null
        xr.interruptTracking()
      }
    }else walker.update(dt,view.camera)
    const destination=stream?.destination,goingHome=stream?.home
    if(stream&&stream.update(walker,view)){
      mapDirty=true
      if(opened==='mapPanel'){
        mapLabels()
        mapMode(false)
      }
    }
    if(destination&&!stream.destination){
      updatePanel()
      notify(destination.label,'place')
    }else if(goingHome&&!stream.home){
      updatePanel()
      notify('已回到起点','place')
    }
    // A saved photograph gets the full resolution of the chosen preset,
    // even when adaptive scaling has reduced the interactive framebuffer.
    const scale=view.scale
    if(pendingPhoto&&!frame){
      if(scale<1){view.scale=1;view.size(innerWidth,innerHeight)}
      view.settleGeometry()
    }
    if(frame)xr.render(frame,state,xrPose)
    else view.render(state)
    if(sounding){
      const groves=stream?.trees?.length?nearestGroves(stream.trees,walker.x,walker.z):null
      sound.update({time:state.time,hour:state.hour,rain:state.rain,cloud:state.cloud,mist:state.mist,
        speed:walker.speed,flying:walker.flying,indoor:walker.indoor,x:walker.x,z:walker.z,yaw:frame?listenerYaw:walker.yaw,groves,seeded:!!stream})
    }
    if(pendingPhoto&&!frame){
      capture()
      if(scale<1){view.scale=scale;view.size(innerWidth,innerHeight)}
    }
    if(!readyOnce){
      readyOnce=true;loading.classList.remove('error');retry.hidden=true;loading.classList.add('ready')
    }
    if(!locked||opened)updateClock()
    if(!frame)adaptive(now)
  }catch(e){
    if(frame&&!contextPending){console.error('VR frame failed',e);xr.abort();return}
    if(!contextPending){fail(e);return}
  }
  frameId=frame?xr.session?.requestAnimationFrame(loop):requestAnimationFrame(loop)
}
function nearestGroves(trees,x,z){
  const out=[]
  for(const t of trees){
    const d=(t[0]-x)**2+(t[1]-z)**2
    if(out.length<3){out.push([d,t]);out.sort((a,b)=>a[0]-b[0])}
    else if(d<out[2][0]){out[2]=[d,t];out.sort((a,b)=>a[0]-b[0])}
  }
  return out.map(p=>p[1])
}
async function start(){
  status.textContent='正在载入街景和光照…'
  const maps=resources(touch||navigator.deviceMemory<=4,townSeed===null,townSeed!==null&&townGen==='v3')
  if(townSeed!==null){
    status.textContent='正在生成附近的街巷…'
    stream=new TownStream(townSeed,startQ>0,townGen)
  }
  const [data,tex]=await Promise.all([stream?stream.start():makeWorld(),maps])
  if(townSeed===null)tex.dongfengDetails=makeDongfengDetails()
  walker=new Walker(data)
  if(stream)Object.assign(tex,townMaps(data.fields))
  renderer=graphics(canvas)
  const gl=renderer.getContext()
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    contextPending=true;readyOnce=false
    xr?.cancel();walker.stop();drag=null;release();updateLookHint()
    status.textContent='正在恢复画面…'
    loading.classList.remove('ready')
    lostTimer=setTimeout(()=>{if(contextPending)fail(Error('Context unavailable'),true)},12500)
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    clearTimeout(lostTimer);contextPending=false
    loading.classList.remove('error');retry.hidden=true
    updateLookHint()
    if(view){view.restore();updateReflectionMode()}
    lastTime=0
    if(view&&!active){active=true;requestAnimationFrame(loop)}
  })
  status.textContent='正在准备夏日的光影…'
  await new Promise(ok=>requestAnimationFrame(ok))
  if(gl.isContextLost())await new Promise(ok=>canvas.addEventListener('webglcontextrestored',ok,{once:true}))
  view=new View(renderer,data,tex,startQ)
  applySceneEntry(location.hash,{seed:townSeed,gen:townGen,landmarks:activeLandmarks(),walker,view,state})
  controls();updatePanel()
  const syncXRQuality=()=>{
    for(const button of document.querySelectorAll('[data-xr-quality]')){
      const selected=button.dataset.xrQuality===xr.clarity
      button.classList.toggle('selected',selected)
      button.setAttribute('aria-pressed',String(selected))
      button.disabled=xr.starting||!!xr.session
    }
  }
  xr=new ImmersiveVR({renderer,view,walker,stream,onFrame:loop,
    onStart:()=>{
      cancelAnimationFrame(frameId);lastTime=0;resetScreenControls();release()
      body.classList.add('immersive');$('xrExit').hidden=false
      panel();setPlaying();updateFocusTargets()
      for(const button of document.querySelectorAll('.xr-button'))button.textContent='退出 VR'
      syncXRQuality();$('xrExit').focus({preventScroll:true})
    },
    onEnd:()=>{
      body.classList.remove('immersive');$('xrExit').hidden=true;updateFocusTargets()
      for(const button of document.querySelectorAll('.xr-button'))button.textContent='进入 VR'
      if(!contextPending)canvas.focus({preventScroll:true})
      syncXRQuality();checkXR();lastTime=lastMeasure=0;if(active)frameId=requestAnimationFrame(loop)
    },
    onStatus:message=>{$('settings').querySelector('.xr-status').textContent=message;if(message.startsWith('无法进入'))notify(message)}})
  for(const button of document.querySelectorAll('.xr-button'))button.onclick=async()=>{
    const pending=xr.toggle()
    syncXRQuality()
    try{await pending}finally{syncXRQuality()}
  }
  for(const button of document.querySelectorAll('[data-xr-quality]'))button.onclick=()=>{
    xr.setClarity(button.dataset.xrQuality)
    syncXRQuality()
  }
  const checkXR=async()=>{
    if(xr.presenting||xr.starting)return
    const label=$('settings').querySelector('.xr-status')
    label.textContent='正在检查 VR 支持情况…'
    const message=await xr.support()
    if(xr.presenting||xr.starting)return
    label.textContent=message||'设备支持 VR，可以进入。'
    for(const button of document.querySelectorAll('.xr-button'))button.disabled=!!message
    document.querySelector('#title .xr-button').hidden=!!message
    $('xrQuality').hidden=!!message
    $('xrHints').hidden=!!message
    syncXRQuality()
  }
  $('xrRetry').onclick=checkXR
  navigator.xr?.addEventListener?.('devicechange',checkXR)
  checkXR()
  if(__TEST__)window.__tour={view,walker,stream,state,sound,renderer,xr,go,weather,hour,ready:()=>readyOnce,quality:()=>autoQuality}
  active=true;frameId=requestAnimationFrame(loop)
}
start().catch(fail)
