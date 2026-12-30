import * as T from 'three'
import {installTeleport} from './xr-teleport.js'
import {WALKER_EYE} from '../simulation/navigation.js'

// WebXR owns its animation clock while presenting; desktop resumes on end.
export class ImmersiveVR{
  constructor({renderer,view,walker,stream,onStart,onEnd,onFrame,onStatus}){
    Object.assign(this,{renderer,view,walker,stream,onStart,onEnd,onFrame,onStatus})
    this.session=null;this.starting=false;this.presenting=false;this.snapReady=true;this.origin=null;this.generation=0
    this.trackingInterrupted=true;this.inputArmed=false
    this.clarity='balanced'
    this.camera=new T.PerspectiveCamera()
    this.eyeCameras=[this.camera]
    this.rotation=new T.Quaternion();this.offset=new T.Vector3();this.up=new T.Vector3(0,1,0);this.eye=new T.Matrix4();this.rig=new T.Matrix4()
  }
  async support(){
    if(!globalThis.isSecureContext)return 'VR 需要 HTTPS 或 localhost 安全连接。'
    if(!navigator.xr)return '此浏览器或设备不支持沉浸式 VR。'
    try{return await navigator.xr.isSessionSupported('immersive-vr')?'':'此设备不支持沉浸式 VR。'}catch{return '无法检查 VR 支持情况。'}
  }
  setClarity(value){
    if(this.session||this.starting||!['balanced','clear'].includes(value))return false
    this.clarity=value
    return true
  }
  async toggle(){
    if(this.session){await this.session.end();return}
    if(this.starting)return
    this.starting=true
    const generation=++this.generation
    this.onStatus('正在连接 VR…')
    let session
    try{
      // requestSession must run directly in the user activation handler.
      session=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']})
      if(generation!==this.generation){await session.end();return}
      this.session=session
      session.addEventListener('end',this.ended=()=>this.finish(session),{once:true})
      this.onVisibility=()=>{
        if(session.visibilityState&&session.visibilityState!=='visible')this.interruptTracking()
      }
      session.addEventListener('visibilitychange',this.onVisibility)
      await this.renderer.getContext().makeXRCompatible()
      if(this.session!==session||generation!==this.generation)return
      // Scene depth lives in an intermediate target; the fullscreen composite
      // does not populate compositor depth. Do not expose invalid depth values.
      const layer=new XRWebGLLayer(session,this.renderer.getContext(),{ignoreDepthValues:true})
      session.updateRenderState({baseLayer:layer,depthNear:this.view.camera.near,depthFar:this.view.camera.far})
      try{this.space=await session.requestReferenceSpace('local-floor');this.floor=true}
      catch{this.space=await session.requestReferenceSpace('local');this.floor=false}
      if(this.session!==session||generation!==this.generation)return
      this.space.addEventListener('reset',this.reset=()=>{
        this.origin=null
        this.interruptTracking()
      })
      this.layer=layer
      this.target=new T.WebGLRenderTarget(layer.framebufferWidth,layer.framebufferHeight)
      this.renderer.setRenderTargetFramebuffer(this.target,layer.framebuffer)
      this.origin=null;this.eyeWidth=this.eyeHeight=0
      this.interruptTracking()
      if(this.walker.flying)this.walker.fly()
      this.savedEffects={sao:this.view.sao,reflect:this.view.reflect,indirect:this.view.indirect}
      this.view.sao=this.view.reflect=this.view.indirect=false
      this.presenting=true;this.onStart()
      if(this.view.scene)installTeleport({xr:this,view:this.view,walker:this.walker,stream:this.stream}).then(teleport=>{
        if(this.session===session&&this.presenting)this.teleport=teleport
        else teleport?.dispose()
      }).catch(()=>{})
      this.frameId=session.requestAnimationFrame(this.onFrame)
      const hint=this.stream&&!this.stream.gen
        ?'VR 已连接。左摇杆移动，右摇杆转向。'
        :'VR 已连接。左摇杆移动，右摇杆转向；按住主操作键瞄准地面。'
      this.onStatus(hint)
    }catch(error){
      if(session){try{await session.end()}catch{};this.finish(session)}
      this.onStatus('无法进入 VR：'+(error?.name==='NotAllowedError'?'权限被拒绝或设备未授权。':'请检查设备连接后重试。'))
    }finally{this.starting=false}
  }
  cancel(){
    this.generation++
    const session=this.session
    if(session){
      try{session.end().catch(()=>this.finish(session))}
      catch{this.finish(session)}
    }
  }
  abort(){
    const session=this.session
    this.generation++
    if(session){try{session.end().catch(()=>this.finish(session))}catch{this.finish(session)}}
    this.onStatus('无法进入 VR：画面中断，请检查设备后重试。')
  }
  finish(session){
    if(this.session!==session)return
    this.session=null
    this.teleport?.dispose();this.teleport=null
    const presenting=this.presenting;this.presenting=false
    if(this.onVisibility)session.removeEventListener('visibilitychange',this.onVisibility)
    if(this.space&&this.reset)this.space.removeEventListener('reset',this.reset)
    this.renderer.setRenderTarget(null)
    if(this.target){
      // Do not let Three delete the runtime-owned framebuffer.
      this.renderer.setRenderTargetFramebuffer(this.target,undefined)
      this.target.dispose();this.target=null
    }
    this.space=null;this.layer=null;this.origin=null
    this.walker.stop()
    if(presenting){
      Object.assign(this.view,this.savedEffects);this.savedEffects=null
      this.view.u.uStereo.value=0
      this.view.u.uMotionEye.value.copy(this.view.camera.position)
      if(!this.renderer.getContext().isContextLost?.())this.view.size(innerWidth,innerHeight)
      this.view.resetHistory();this.onEnd()
    }
  }
  interruptTracking(){
    this.trackingInterrupted=true
    this.inputArmed=false
    this.snapReady=false
    this.walker.stop()
    this.teleport?.cancel()
  }
  input(pose){
    const visible=!this.session.visibilityState||this.session.visibilityState==='visible'
    if(!visible||!pose||pose.emulatedPosition){
      this.interruptTracking()
      // Keep rendered poses anchored while blurred without moving the player.
      if(pose){
        const p=pose.transform.position
        this.origin={x:p.x,z:p.z,y:this.floor?0:p.y-WALKER_EYE}
      }
      return
    }
    // Track the viewer's room-scale displacement through the same collision
    // and floor solver used by stick movement, so streaming follows the head.
    const p=pose.transform.position
    if(!this.origin||this.trackingInterrupted){
      this.origin={x:p.x,z:p.z,y:this.floor?0:p.y-WALKER_EYE}
      this.trackingInterrupted=false
    }else{
        const dx=p.x-this.origin.x,dz=p.z-this.origin.z,yaw=this.walker.yaw
        if(Math.hypot(dx,dz)>.75){
          this.interruptTracking()
          this.origin={x:p.x,z:p.z,y:this.floor?0:p.y-WALKER_EYE}
          return
        }
        const vx=Math.cos(yaw)*dx+Math.sin(yaw)*dz,vz=-Math.sin(yaw)*dx+Math.cos(yaw)*dz
        const steps=Math.max(1,Math.ceil(Math.hypot(vx,vz)/.092))
        for(let i=0;i<steps;i++){
          const [a,h,b]=this.walker.resolve(this.walker.x+vx/steps,this.walker.z+vz/steps,this.walker.floorY)
          if(h>=this.walker.floorY-.44){this.walker.x=a;this.walker.z=b;this.walker.floorY=h}
        }
        this.origin.x=p.x;this.origin.z=p.z
    }
    let x=0,y=0,turn=0
    for(const source of this.session.inputSources){
      const axes=source.gamepad?.axes
      if(!axes)continue
      const a=axes.length>=4?2:0,b=a+1
      if(source.handedness==='left'){x=axes[a]||0;y=axes[b]||0}
      if(source.handedness==='right')turn=axes[a]||0
    }
    if(!this.inputArmed){
      this.walker.stop()
      if(Math.hypot(x,y)<.2&&Math.abs(turn)<.25){
        this.inputArmed=true
        this.snapReady=true
      }
      return
    }
    const length=Math.hypot(x,y),dead=.2
    const factor=length>dead?Math.min(1,(length-dead)/(1-dead))/length:0
    this.walker.stick=[x*factor,y*factor]
    if(Math.abs(turn)<.25)this.snapReady=true
    if(this.snapReady&&Math.abs(turn)>.7){
      this.walker.yaw-=Math.sign(turn)*Math.PI/6;this.snapReady=false
    }
  }
  render(frame,state,pose=frame.getViewerPose(this.space)){
    this.teleport?.update(frame,pose)
    if(!pose)return
    const p=pose.transform.position
    if(!this.origin)this.origin={x:p.x,z:p.z,y:this.floor?0:p.y-WALKER_EYE}
    const yaw=this.walker.yaw
    this.rotation.setFromAxisAngle(this.up,yaw)
    const rig=this.rig.makeRotationFromQuaternion(this.rotation)
    const origin=this.offset.set(this.origin.x,this.origin.y,this.origin.z).applyQuaternion(this.rotation)
    rig.setPosition(this.walker.x-origin.x,this.walker.floorY-origin.y,this.walker.z-origin.z)
    const views=pose.views.map(view=>({view,vp:this.layer.getViewport(view)})).filter(({vp})=>vp&&vp.width&&vp.height)
    if(!views.length)return
    // Intermediate buffers are shared sequentially; output remains at the
    // exact runtime viewport, including odd and differently sized eyes.
    const width=Math.max(...views.map(({vp})=>vp.width)),height=Math.max(...views.map(({vp})=>vp.height))
    const clear=this.clarity==='clear'
    const scale=Math.min(clear?1:.7,Math.sqrt((clear?2073600:700000)/(width*height)))
    const w=Math.max(2,Math.floor(width*scale/2)*2),h=Math.max(2,Math.floor(height*scale/2)*2)
    if(this.eyeWidth!==w||this.eyeHeight!==h){this.eyeWidth=w;this.eyeHeight=h;this.view.size(w,h,true)}
    for(let i=0;i<views.length;i++){
      const {view}=views[i]
      const camera=this.eyeCameras[i]??(this.eyeCameras[i]=new T.PerspectiveCamera())
      this.eye.fromArray(view.transform.matrix).premultiply(rig)
      this.eye.decompose(camera.position,camera.quaternion,camera.scale)
      camera.projectionMatrix.fromArray(view.projectionMatrix)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      camera.updateMatrixWorld()
      views[i].camera=camera
    }
    const otherCameras=views.slice(1).map(eye=>eye.camera)
    let rendered=0
    for(const {camera,vp} of views){
      this.target.viewport.set(vp.x,vp.y,vp.width,vp.height)
      this.target.scissor.copy(this.target.viewport);this.target.scissorTest=true
      this.view.render(state,{camera,target:this.target,otherCameras,second:rendered++>0})
    }
  }
}
