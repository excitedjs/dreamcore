import {graphics,View} from '../render/renderer.js'
import {resources} from '../resources/loader.js'
import {makeWorld} from '../world/create-world.js'
import {Walker,landmarks} from '../simulation/navigation.js'
import {Atmosphere,weatherNames,clockText,clamp} from '../simulation/atmosphere.js'
import {Soundscape} from '../simulation/sound.js'

const $=id=>document.getElementById(id), body=document.body
const canvas=$('world'),loading=$('loading'),lookHint=$('lookHint')
const status=loading.querySelector('p')
const retry=loading.querySelector('button')
retry.onclick=()=>location.reload()
const touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0&&innerWidth<820
body.classList.toggle('touch',touch)
const state=new Atmosphere(),sound=new Soundscape()
let view,walker,renderer,playing=false,opened='',drag=null,locked=false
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
  $('pin').style.cssText='left:'+((walker.x+80)/1.6)+'%;top:'+((walker.z+80)/1.6)+'%;transform:translate(-50%,-50%) rotate('+(-walker.yaw)+'rad)'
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
function controls(){
  const mapPositions=[[0,34],[13,12],[9,-39],[-44,-30],[-44,-65],[46,-40],[44,25],[-41,24],[12,61],[57,59]]
  for(const [i,[name]] of landmarks.entries()){
    const button=document.createElement('button')
    button.innerHTML='<b>'+((i+1)%10)+'</b>'+name
    button.className='maplabel'
    button.style.left=(mapPositions[i][0]+80)/1.6+'%'
    button.style.top=(mapPositions[i][1]+80)/1.6+'%'
    button.onclick=()=>go(i)
    $('map').append(button)
  }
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
    if(c==='Home'||c==='KeyR')go(0)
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
  $('stats').textContent=stats+' · '+view.rayMode
  updateReflectionMode()
}
function loop(now){
  if(!active)return
  if(!document.hidden&&!contextPending)try{
    const dt=lastTime?clamp((now-lastTime)*.001,0,.125):0
    lastTime=now
    state.update(dt)
    walker.update(dt,view.camera)
    view.render(state)
    if(sounding)sound.update({time:state.time,hour:state.hour,rain:state.rain,cloud:state.cloud,mist:state.mist,
      speed:walker.speed,flying:walker.flying,indoor:walker.indoor,x:walker.x,z:walker.z})
    if(pendingPhoto)capture()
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
  const maps=resources(touch||navigator.deviceMemory<=4)
  const data=makeWorld()
  walker=new Walker(data)
  const tex=await maps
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
  if(__TEST__)window.__tour={view,walker,state,sound,renderer,go,weather,hour,ready:()=>readyOnce,quality:()=>autoQuality}
  active=true;requestAnimationFrame(loop)
}
start().catch(fail)
