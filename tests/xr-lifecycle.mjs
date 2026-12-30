import assert from 'node:assert/strict'
import {ImmersiveVR} from '../src/app/xr.js'
import * as T from 'three'

Object.defineProperty(globalThis,'navigator',{value:{},configurable:true})
globalThis.isSecureContext=true
globalThis.innerWidth=800
globalThis.innerHeight=600
const events=[]
const space=new EventTarget()
const session=new EventTarget()
Object.assign(session,{
  inputSources:[],
  updateRenderState(state){this.renderState=state},
  async requestReferenceSpace(){return space},
  requestAnimationFrame(){events.push('xr-frame');return 1},
  async end(){this.dispatchEvent(new Event('end'))}
})
globalThis.XRWebGLLayer=class{
  constructor(session,gl,options){
    events.push(['layerOptions',options])
    this.framebuffer={id:'xr'};this.framebufferWidth=200;this.framebufferHeight=100
  }
  getViewport(view){return view.viewport}
}
let lost=false
const renderer={
  getContext:()=>({makeXRCompatible:async()=>{},isContextLost:()=>lost}),
  setRenderTargetFramebuffer:(target,framebuffer)=>events.push(['framebuffer',framebuffer]),
  setRenderTarget:target=>events.push(['target',target])
}
const view={
  sao:true,reflect:true,indirect:true,quality:3,
  camera:{near:.1,far:500,position:new T.Vector3(7,8,9)},
  u:{uStereo:{value:1},uMotionEye:{value:new T.Vector3()}},main:{},
  size:(width,height,xr)=>events.push(['size',width,height,xr]),
  resetHistory:()=>events.push('history'),
  render:(state,xr)=>events.push(['draw',xr.camera.position.clone(),xr.camera.projectionMatrix.clone(),xr.target.viewport.clone(),xr.target,xr.otherCameras])
}
const walker={
  x:10,z:20,floorY:2,yaw:0,stick:[0,0],
  stop(){this.stick=[0,0]},
  resolve(x,z){return [x,this.floorY,z]}
}
const xr=new ImmersiveVR({
  renderer,view,walker,
  onStart:()=>events.push('start'),onEnd:()=>events.push('end'),
  onFrame:()=>{},onStatus:message=>events.push(message)
})
assert.match(await xr.support(),/不支持/)
assert.equal(xr.clarity,'balanced')
assert.equal(xr.setClarity('invalid'),false)
assert.equal(xr.setClarity('clear'),true)
assert.equal(xr.setClarity('balanced'),true)
assert.equal(view.quality,3,'VR clarity does not change desktop quality')
navigator.xr={isSessionSupported:async()=>true,requestSession:async()=>session}
assert.equal(await xr.support(),'')
await xr.toggle()
assert.equal(xr.presenting,true)
assert.deepEqual(events.find(e=>e[0]==='layerOptions')[1],{ignoreDepthValues:true})
assert.equal(xr.setClarity('clear'),false,'clarity cannot change during a session')
assert.equal(xr.clarity,'balanced')
assert.equal(view.reflect,false)
assert.equal(events.filter(e=>e==='start').length,1)

const matrix=x=>new T.Matrix4().makeTranslation(x,1.6,0).toArray()
const proj=x=>{const m=new T.Matrix4();m.elements[8]=x;return m.toArray()}
const pose={
  transform:{position:{x:0,y:1.6,z:0}},
  views:[
    {transform:{matrix:matrix(-.03)},projectionMatrix:proj(.1),viewport:{x:0,y:0,width:100,height:100}},
    {transform:{matrix:matrix(.03)},projectionMatrix:proj(-.1),viewport:{x:100,y:0,width:101,height:99}}
  ]
}
xr.render({getViewerPose:()=>pose},{})
const draws=events.filter(e=>e[0]==='draw')
assert.equal(draws.length,2)
assert.notEqual(draws[0][1].x,draws[1][1].x)
assert.equal(draws[0][2].elements[8],.1)
assert.equal(draws[1][2].elements[8],-.1)
assert.deepEqual(draws.map(draw=>draw[3].x),[0,100])
assert.deepEqual(events.find(e=>e[0]==='size'),['size',70,70,true])
assert.equal(draws[1][3].z,101)
assert.equal(draws[1][3].w,99)
assert.equal(draws[0][4],draws[1][4])
assert.equal(draws[0][5][0].projectionMatrix.elements[8],-.1)
xr.render({getViewerPose:()=>pose},{})
assert.equal(events.filter(e=>e[0]==='size').length,1,'stable buffers do not reallocate')

// Neutral input arms locomotion. A continuously tracked room-scale step and
// a snap turn then follow the normal collision solver.
xr.input(pose)
session.inputSources=[
  {handedness:'left',gamepad:{axes:[0,0,.1,.1]}},
  {handedness:'right',gamepad:{axes:[0,0,.9,0]}}
]
pose.transform.position.x=.4
const before=walker.yaw
xr.input(pose)
assert.deepEqual(walker.stick,[0,0])
assert.notEqual(walker.yaw,before)
assert.ok(Math.abs(walker.x-10.4)<1e-8&&Math.abs(walker.z-20)<1e-8)
const after=walker.yaw
xr.input(pose)
assert.equal(walker.yaw,after,'held snap does not repeat')

// Blurred or missing tracking must not replay a held stick/snap, even if the
// tracking origin moves far away during the interruption.
session.inputSources[0].gamepad.axes[2]=.9
session.visibilityState='visible-blurred'
session.dispatchEvent(new Event('visibilitychange'))
const heldPosition=[walker.x,walker.z],heldYaw=walker.yaw
pose.transform.position.x=100
xr.input(pose)
assert.deepEqual([walker.x,walker.z],heldPosition)
assert.equal(walker.yaw,heldYaw)
assert.deepEqual(walker.stick,[0,0])
session.visibilityState='visible'
xr.input(pose)
xr.input(pose)
assert.deepEqual([walker.x,walker.z],heldPosition)
assert.equal(walker.yaw,heldYaw)
assert.deepEqual(walker.stick,[0,0])
assert.equal(walker.floorY,2)

// Both sticks must return to neutral once before normal input resumes.
session.inputSources[0].gamepad.axes[2]=0
session.inputSources[1].gamepad.axes[2]=0
xr.input(pose)
session.inputSources[0].gamepad.axes[3]=-.8
session.inputSources[1].gamepad.axes[2]=-.9
xr.input(pose)
assert.notEqual(walker.yaw,heldYaw)
assert.ok(walker.stick[1]<0)

// Missing pose, reference reset and an unexpected continuous-tracking jump
// each re-anchor without moving the player or turning from a held stick.
for(const interrupt of [()=>xr.interruptTracking(),()=>space.dispatchEvent(new Event('reset'))]){
  const position=[walker.x,walker.z],yaw=walker.yaw
  interrupt()
  pose.transform.position.x+=10
  xr.input(pose)
  assert.deepEqual([walker.x,walker.z],position)
  assert.equal(walker.yaw,yaw)
  assert.deepEqual(walker.stick,[0,0])
  assert.equal(walker.floorY,2)
}
session.inputSources[0].gamepad.axes[3]=0
session.inputSources[1].gamepad.axes[2]=0
xr.input(pose)
const positionBeforeJump=[walker.x,walker.z]
pose.transform.position.x+=4
xr.input(pose)
assert.deepEqual([walker.x,walker.z],positionBeforeJump,'unexpected position jump is re-anchored')
assert.equal(xr.inputArmed,false)

// Return to neutral and verify ordinary tracked movement is collision-limited.
xr.input(pose)
const priorX=walker.x
walker.yaw=0
walker.resolve=(x,z)=>[Math.min(priorX+.1,x),walker.floorY,z]
pose.transform.position.x+=.4
xr.input(pose)
assert.ok(walker.x<=priorX+.100001,'room-scale motion obeys collisions')
walker.resolve=(x,z)=>[x,walker.floorY,z]

await xr.toggle()
assert.equal(xr.presenting,false)
assert.equal(view.u.uStereo.value,0)
assert.deepEqual(view.u.uMotionEye.value.toArray(),[7,8,9])
assert.equal(view.reflect,true)
assert.equal(view.sao,true)
assert.equal(view.indirect,true)
assert.ok(events.includes('history'))
assert.ok(events.some(e=>e[0]==='size'&&e[1]===800))
assert.equal(events.filter(e=>e==='end').length,1)

session.requestReferenceSpace=async kind=>{
  if(kind==='local-floor')throw new Error('no floor')
  return space
}
assert.equal(xr.setClarity('clear'),true)
await xr.toggle()
assert.equal(xr.presenting,true)
assert.equal(xr.floor,false)
xr.render({getViewerPose:()=>pose},{})
assert.deepEqual(events.filter(e=>e[0]==='size').at(-1),['size',100,100,true])
const largePose={...pose,views:[
  {...pose.views[0],viewport:{x:0,y:0,width:2001,height:1801}},
  {...pose.views[1],viewport:{x:2001,y:0,width:1999,height:1799}}
]}
xr.render({getViewerPose:()=>largePose},{})
const [,clearWidth,clearHeight]=events.filter(e=>e[0]==='size').at(-1)
assert.equal(clearWidth%2,0)
assert.equal(clearHeight%2,0)
assert.ok(clearWidth*clearHeight<=2073600,'clear mode respects its per-eye budget')
assert.equal(view.quality,3,'desktop quality remains unchanged')
xr.input(pose)
assert.equal(xr.origin.y,pose.transform.position.y-1.58)
space.dispatchEvent(new Event('reset'))
assert.equal(xr.origin,null)
view.u.uStereo.value=1
xr.abort()
assert.equal(xr.presenting,false)
assert.equal(view.u.uStereo.value,0)
assert.equal(events.filter(e=>e==='end').length,2)
assert.ok(events.some(e=>typeof e==='string'&&e.includes('画面中断')))

await xr.toggle()
view.u.uStereo.value=1
const sizeCount=events.filter(e=>e[0]==='size').length
lost=true
xr.cancel()
assert.equal(xr.presenting,false)
assert.equal(view.u.uStereo.value,0)
assert.equal(events.filter(e=>e[0]==='size').length,sizeCount,'lost context defers target resize')
lost=false
navigator.xr.requestSession=async()=>{throw Object.assign(new Error(),{name:'NotAllowedError'})}
await xr.toggle()
assert.equal(xr.presenting,false)
assert.ok(events.some(e=>typeof e==='string'&&e.includes('权限被拒绝')))
navigator.xr.requestSession=async()=>session
const oldMake=renderer.getContext
renderer.getContext=()=>({makeXRCompatible:async()=>{throw new Error('unavailable')}})
await xr.toggle()
assert.equal(xr.presenting,false)
assert.equal(xr.session,null)
renderer.getContext=oldMake
// makeXRCompatible may migrate adapters and lose the context while startup is
// still pending. A late success must not revive the cancelled session.
let finishCompatibility
renderer.getContext=()=>({
  makeXRCompatible:()=>new Promise(resolve=>{finishCompatibility=resolve}),
  isContextLost:()=>true
})
const migrating=xr.toggle()
await Promise.resolve()
assert.equal(xr.session,session)
xr.cancel()
finishCompatibility()
await migrating
assert.equal(xr.session,null)
assert.equal(xr.presenting,false)
renderer.getContext=oldMake

// A rejected end() during cancellation still clears the session locally.
const oldEnd=session.end
session.end=()=>Promise.reject(new Error('end failed'))
await xr.toggle()
xr.cancel()
await Promise.resolve()
await Promise.resolve()
assert.equal(xr.session,null)
assert.equal(xr.presenting,false)
session.end=oldEnd
let resolveRequest
navigator.xr.requestSession=()=>new Promise(resolve=>{resolveRequest=resolve})
const pending=xr.toggle()
assert.equal(xr.setClarity('balanced'),false,'clarity cannot change during session setup')
xr.cancel()
resolveRequest(session)
await pending
assert.equal(xr.session,null)
assert.equal(xr.presenting,false)
assert.equal(xr.setClarity('balanced'),true)
globalThis.isSecureContext=false
assert.match(await xr.support(),/HTTPS/)
console.log('XR lifecycle, tracking interruptions, input, stereo and restore passed')
