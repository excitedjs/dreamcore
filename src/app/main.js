import {shoreDistance} from '../world/districts/lakeshore.js'
import {drawAtlas} from './atlas.js'
import {riverProfile} from '../world/districts/river-belt.js'
import {graphics,View} from '../render/renderer.js'
import {TownStream} from './town-stream.js'
import {blockSize} from '../world/town.js'
import {townMaps} from '../resources/town-light.js'
import {resources} from '../resources/loader.js'
import {makeWorld} from '../world/create-world.js'
import {Walker,landmarks} from '../simulation/navigation.js'
import {neighborhood,edge,townSeed,townRoads} from '../world/neighborhood.js'
import {Atmosphere,weatherNames,clockText,clamp} from '../simulation/atmosphere.js'
import {Soundscape} from '../simulation/sound.js'

const $=id=>document.getElementById(id), body=document.body
const canvas=$('world'),loading=$('loading'),lookHint=$('lookHint')
const status=loading.querySelector('p')
const retry=loading.querySelector('button')
retry.onclick=()=>location.reload()
const touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0&&innerWidth<820
body.classList.toggle('touch',touch)
const state=new Atmosphere(townSeed),sound=new Soundscape(townSeed)
const mapExtent=edge+2
const mapPercent=value=>clamp((value+mapExtent)/(2*mapExtent)*100,0,100)
let stream,view,walker,renderer,playing=false,opened='',drag=null,locked=false
let unlocking=false,lockAfterUnlock=false,panelOpener=null
let autoQuality=true,active=false,pendingPhoto=false,sounding=false
let fps=0,count=0,slowFrames=0,fastFrames=0,attemptedHigh=0,lastMeasure=0,lastTime=0
let contextPending=false,lostTimer=0,readyOnce=false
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
  canvas.inert=modal
  $('title').inert=modal||playing||clean
  $('tools').inert=modal||locked||clean
  $('touch').inert=modal||clean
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
  if(touch||!playing||opened||drag||contextPending||!canvas.requestPointerLock)return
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
      if(stream)mapMode(false)
      requestAnimationFrame(placeMapLabels)
    }
  }else{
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
  if(!landmarks[i])return
  const fromMap=opened==='mapPanel'
  setPlaying()
  if(opened)panel()
  if(stream){stream.home=false;stream.destination=null}
  walker.go(i);updatePanel()
  $('tips').classList.remove('show')
  notify(landmarks[i][0],'place')
  if(fromMap)requestMouse()
}
function fly(){
  walker.fly();updatePanel()
  notify(walker.flying?(touch?'飞行中，点右下角升降':'飞行中　 E 上升　 Q 下降　 F 落地'):'已切换为步行')
}
async function audio(on){
  try{
    sounding=!!(await sound.setEnabled(on))
  }catch{sounding=false}
  $('sound').querySelector('use').setAttribute('href',sounding?'#i-sound':'#i-muted')
  $('sound').classList.toggle('on',sounding);$('sound').setAttribute('aria-pressed',String(sounding))
  $('sound').title=(sounding?'关闭':'开启')+'环境声 (B)'
  $('ambient').checked=sounding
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
    a.href=url;a.download='夏日回声-'+landmarks[closest()][0]+'-'+clockText(state.hour).replace(':','')+'.png'
    a.click();setTimeout(()=>URL.revokeObjectURL(url),8000)
    $('flash').animate([{opacity:.53},{opacity:0}],{duration:360})
    notify('已生成无界面照片')
  },'image/png')
}
function closest(){
  let best=0,min=1e6
  landmarks.forEach(([,p],i)=>{
    const d=(p[0]-walker.x)**2+(p[2]-walker.z)**2
    if(d<min){min=d;best=i}
  })
  return best
}
function seedControls(){
  const input=$('seedInput'),reset=$('seedReset')
  if(townSeed!==null){
    const name='世界种子 '+townSeed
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
    url.hash=seed===null?(__WORLD__?'dongfeng':''):'seed='+seed
    history.replaceState(history.state,'',url)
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
  if(townRoads){
    for(const p of neighborhood){
      if(p.type==='countryGround'||p.type==='riverBelt'){
        const transform='translate('+p.x+' '+p.z+') rotate('+(-p.yaw*180/Math.PI)+')'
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
        const transform='translate('+p.x+' '+p.z+') rotate('+(-p.yaw*180/Math.PI)+')'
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
    for(const pad of [.56,0])for(const {x,z,width,length} of townRoads){
      add('rect',{x:x-width/2-pad,y:z-length/2-pad,width:width+pad*2,height:length+pad*2,fill:pad?'#ac956f':'#fff5dc'})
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
  const footprints={estateGate:[14.8,1.12],marketArch:[6,.6],yardScene:[3.6,1.8],shop:[9.6,6.36],bikeShed:[7.6,2.74],brickStores:[8.76,4.24],
    marketStall:[3.8,2.6],marketTent:[4.1,3.36],busStop:[6.8,2.2],textileMill:[56,20],arcadeCorner:[17,14]}
  for(const {type,x,z,yaw=0,slots,depth,width:w} of neighborhood){
    if(type==='tree'){
      add('circle',{cx:x,cy:z,r:1.18,fill:'#85996e'})
      continue
    }
    if(type==='estateGate'){
      for(const offset of [-4.65,4.65])add('rect',{x:offset-2.79,y:-.61,width:5.58,height:1.22,fill:'#94432b',
        transform:`translate(${x} ${z}) rotate(${-yaw*180/Math.PI})`})
      continue
    }
    const size=type==='house'?[slots*3.6,depth]:type==='highStreet'?[w??10,7]:
      type==='oldLaneHouse'?[w??8,5.5]:type==='patchedWall'?[w??6,.48]:footprints[type]
    if(!size)continue
    const [width,height]=size
    const fill=type==='house'?'#bd9576':type==='marketStall'||type==='marketTent'?'#b9603c':type==='textileMill'?'#9e7e71':'#ac7957'
    const style={fill,stroke:'#92775d','stroke-width':.35,transform:`translate(${x} ${z}) rotate(${-yaw*180/Math.PI})`}
    if(type==='arcadeCorner')add('path',{d:'M-8.5 -7H8.5V3A4 4 0 0 1 4.5 7H-8.5Z',...style})
    else add('rect',{x:-width/2,y:-height/2,width,height,...style})
  }
  const leaders=landmarks.map(([,p])=>add('line',{x1:p[0],y1:p[2],x2:p[0],y2:p[2],
    stroke:'#3d4c43','stroke-width':1,'vector-effect':'non-scaling-stroke'}))
  for(const [,point] of landmarks)add('circle',{cx:point[0],cy:point[2],r:.95,fill:'#264b47',stroke:'#fff5dc','stroke-width':.4})
  return leaders
}
function placeMapLabels(){
  const map=$('map'), size=map.clientWidth
  if(!size)return
  const px=value=>mapPercent(value)*size/100
  const pinX=clamp(px(walker.x),15,size-15),pinY=clamp(px(walker.z),15,size-15)
  $('pin').style.cssText=`left:${pinX}px;top:${pinY}px;transform:translate(-50%,-50%) rotate(${-walker.yaw}rad)`
  const occupied=[[pinX-12,pinY-12,pinX+12,pinY+12]]
  const dots=landmarks.map(([,p])=>[px(p[0]),px(p[2])])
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
    mapCoordinates()
    requestAnimationFrame(placeMapLabels)
  }
}
function mapCoordinates(){
  const x=Math.round(stream.a*blockSize+walker.x),z=Math.round(stream.b*blockSize+walker.z)
  $('mapNote').textContent='当前位置 ('+x+', '+z+') 米　·　地图随你移动　·　Home 回到起点'
}
function mapLabels(){
  $('mapDrawing').replaceChildren()
  for(const label of $('map').querySelectorAll('.maplabel'))label.remove()
  if(landmarks.length<10)$('mapKeys').textContent='1 – '+landmarks.length
  const leaders=drawMap()
  for(const [i,[name,point]] of landmarks.entries()){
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
    if(e.button!==0||opened||locked||drag)return
    setPlaying()
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,len:0}
    updateLookHint()
  })
  canvas.addEventListener('pointermove',e=>{
    if(opened||locked||drag?.id!==e.pointerId)return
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
    if(locked&&!opened)walker.turn(e.movementX*.00232,e.movementY*.00232)
  })
  const stick=$('stick')
  const joystick=e=>{
    const rect=stick.getBoundingClientRect()
    let a=e.clientX-rect.x-rect.width/2,b=e.clientY-rect.y-rect.height/2
    const len=Math.max(37,Math.hypot(a,b))
    walker.stick=[a/len,b/len]
    stick.firstElementChild.style.transform='translate('+a/len*37+'px,'+b/len*37+'px)'
  }
  stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);joystick(e)}
  stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))joystick(e)}
  stick.onlostpointercapture=()=>{walker.stick=[0,0];stick.firstElementChild.style.transform=''}
  for(const button of $('flyKeys').children){
    button.onpointerdown=e=>{button.setPointerCapture(e.pointerId);walker.keys.add(button.dataset.key)}
    button.onlostpointercapture=()=>walker.keys.delete(button.dataset.key)
  }
  const travel=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space','ControlLeft','PageUp','PageDown']
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.altKey||e.ctrlKey&&e.code!=='ControlLeft')return
    const c=e.code
    if(opened&&c==='Tab'){
      e.preventDefault()
      const items=Array.from($(opened).querySelectorAll('button,input,summary')).filter(el=>!el.disabled&&el.getClientRects().length)
      const current=items.indexOf(document.activeElement),step=e.shiftKey?-1:1
      const next=current<0?(e.shiftKey?items.at(-1):items[0]):items[(current+step+items.length)%items.length]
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
  window.addEventListener('blur',()=>{walker.stop();drag=null;lockAfterUnlock=false;updateLookHint()})
  window.addEventListener('resize',()=>{if(!contextPending)view.size(innerWidth,innerHeight)})
  document.addEventListener('visibilitychange',()=>{
    lastTime=lastMeasure=0;count=0
    if(document.hidden){walker.stop();if(sounding)sound.setEnabled(false)}
    else if(sounding)sound.setEnabled(true)
  })
}
function fail(e){
  active=false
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
function loop(now){
  if(!active)return
  if(!document.hidden&&!contextPending)try{
    const dt=lastTime?clamp((now-lastTime)*.001,0,.125):0
    lastTime=now
    state.update(dt)
    walker.update(dt,view.camera)
    const destination=stream?.destination
    if(stream&&stream.update(walker,view)){
      mapLabels()
      if(opened==='mapPanel')mapMode(false)
    }
    if(destination&&!stream.destination){
      updatePanel()
      notify(destination.label,'place')
    }
    // A saved photograph gets the full resolution of the chosen preset,
    // even when adaptive scaling has reduced the interactive framebuffer.
    const scale=view.scale
    if(pendingPhoto){
      if(scale<1){view.scale=1;view.size(innerWidth,innerHeight)}
      view.settleGeometry()
    }
    view.render(state)
    if(sounding)sound.update({time:state.time,hour:state.hour,rain:state.rain,cloud:state.cloud,mist:state.mist,
      speed:walker.speed,flying:walker.flying,indoor:walker.indoor,x:walker.x,z:walker.z})
    if(pendingPhoto){
      capture()
      if(scale<1){view.scale=scale;view.size(innerWidth,innerHeight)}
    }
    if(!readyOnce){
      readyOnce=true;loading.classList.add('ready')
    }
    if(!locked||opened)updateClock()
    adaptive(now)
  }catch(e){if(!contextPending){fail(e);return}}
  requestAnimationFrame(loop)
}
async function start(){
  status.textContent='正在载入街景和光照…'
  const maps=resources(touch||navigator.deviceMemory<=4,townSeed===null)
  if(townSeed!==null){
    status.textContent='正在生成附近的街巷…'
    stream=new TownStream(townSeed)
  }
  const [data,tex]=await Promise.all([stream?stream.start():makeWorld(),maps])
  walker=new Walker(data)
  if(stream)Object.assign(tex,townMaps(data.fields))
  renderer=graphics(canvas)
  const gl=renderer.getContext()
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    contextPending=true;readyOnce=false
    walker.stop();drag=null;release();updateLookHint()
    status.textContent='正在恢复画面…'
    loading.classList.remove('ready')
    lostTimer=setTimeout(()=>{if(contextPending)fail(Error('Context unavailable'))},12500)
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    clearTimeout(lostTimer);contextPending=false;updateLookHint()
    if(view){view.restore();updateReflectionMode()}
    lastTime=0
  })
  status.textContent='正在准备夏日的光影…'
  await new Promise(ok=>requestAnimationFrame(ok))
  if(gl.isContextLost())await new Promise(ok=>canvas.addEventListener('webglcontextrestored',ok,{once:true}))
  view=new View(renderer,data,tex,startQ)
  controls();updatePanel()
  if(__TEST__)window.__tour={view,walker,stream,state,sound,renderer,go,weather,hour,ready:()=>readyOnce,quality:()=>autoQuality}
  active=true;requestAnimationFrame(loop)
}
start().catch(fail)
