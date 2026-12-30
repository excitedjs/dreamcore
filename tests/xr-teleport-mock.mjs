// Real WebGL framebuffer used as a mock. It cannot reproduce the browser's
// opaque compositor framebuffer or a physical headset.
(() => {
  const proto=WebGL2RenderingContext.prototype
  proto.makeXRCompatible=async function(){}
  const cfg=window.mockXR={
    eyeSize:window.__mockEyeSize||512,head:[0,1.58,0],yaw:0,
    left:[0,0,0,0],right:[0,0,0,0],pose:true,frames:0,
    pending:null,session:null,reject:false,opaqueViolations:[]
  }
  const opaque=new WeakSet()
  const originalDelete=proto.deleteFramebuffer
  proto.deleteFramebuffer=function(framebuffer){
    if(framebuffer&&opaque.has(framebuffer))cfg.opaqueViolations.push('deleteFramebuffer')
    return originalDelete.call(this,framebuffer)
  }
  for(const name of ['framebufferTexture2D','framebufferRenderbuffer','getFramebufferAttachmentParameter']){
    const original=proto[name]
    proto[name]=function(...args){
      const bound=this.getParameter(this.FRAMEBUFFER_BINDING)
      if(bound&&opaque.has(bound))cfg.opaqueViolations.push(name)
      return original.apply(this,args)
    }
  }
  const matrix=(x,y,z,yaw=0)=>{
    const c=Math.cos(yaw),s=Math.sin(yaw)
    return [c,0,-s,0,0,1,0,0,s,0,c,0,x,y,z,1]
  }
  const projection=offset=>[1.3,0,0,0,0,1.5,0,0,offset,0,-1.002,-1,0,0,-.2002,0]
  function rayPose(){
    const pitch=cfg.pitch??-.35,c=Math.cos(pitch),s=Math.sin(pitch)
    return {
      transform:{
        position:{x:0,y:1.3,z:0},
        orientation:{x:Math.sin(pitch/2),y:0,z:0,w:Math.cos(pitch/2)},
        matrix:[1,0,0,0,0,c,s,0,0,-s,c,0,0,1.3,0,1]
      },
      emulatedPosition:false
    }
  }
  class Session extends EventTarget{
    constructor(){
      super()
      this.source={handedness:'left',targetRayMode:'tracked-pointer',targetRaySpace:{kind:'ray'},gamepad:{axes:cfg.left}}
      this.inputSources=[this.source]
      this.visibilityState='visible'
      this.ended=false
    }
    updateRenderState(state){this.layer=state.baseLayer}
    async requestReferenceSpace(kind){const space=new EventTarget();space.kind=kind;return space}
    requestAnimationFrame(callback){cfg.pending=callback;return ++cfg.frames}
    async end(){if(!this.ended){this.ended=true;this.dispatchEvent(new Event('end'))}}
  }
  class Layer{
    constructor(session,gl,options){
      cfg.layerOptions=options
      this.gl=gl
      this.framebufferWidth=cfg.eyeSize*2
      this.framebufferHeight=cfg.eyeSize
      this.framebuffer=gl.createFramebuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.framebuffer)
      const texture=gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D,texture)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,cfg.eyeSize*2,cfg.eyeSize,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
      const depth=gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,cfg.eyeSize*2,cfg.eyeSize)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('mock FBO incomplete')
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
      opaque.add(this.framebuffer)
    }
    getViewport(view){
      return {x:view.eye==='left'?0:cfg.eyeSize,y:0,width:cfg.eyeSize,height:cfg.eyeSize}
    }
  }
  window.XRWebGLLayer=Layer
  Object.defineProperty(navigator,'xr',{configurable:true,value:{
    isSessionSupported:async()=>true,
    requestSession:async()=>{
      if(cfg.reject)throw new DOMException('denied','NotAllowedError')
      return cfg.session=new Session()
    }
  }})
  cfg.step=(time=performance.now())=>{
    const callback=cfg.pending
    cfg.pending=null
    if(!callback)throw Error('no XR frame pending')
    const [x,y,z]=cfg.head,yaw=cfg.yaw,c=Math.cos(yaw),s=Math.sin(yaw)
    const eye=(name,offset)=>({
      eye:name,transform:{matrix:matrix(x+offset*c,y,z-offset*s,yaw)},
      projectionMatrix:projection(name==='left'?.08:-.08)
    })
    const orientation={x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}
    const viewer={transform:{position:{x,y,z},orientation,matrix:matrix(x,y,z,yaw)}}
    const frame={
      getViewerPose:()=>cfg.pose?{...viewer,views:[eye('left',-.032),eye('right',.032)]}:null,
      getPose:space=>!cfg.pose?null:space.kind==='viewer'?viewer:rayPose()
    }
    cfg.lastFrame=frame
    callback(time,frame)
  }
  cfg.emit=(type,source=cfg.session.source)=>{
    const event=new Event(type),last=cfg.lastFrame
    // An input-event frame intentionally exposes getPose only.
    const frame={getPose:space=>space.kind==='ray'?rayPose():last.getPose(space)}
    Object.defineProperties(event,{inputSource:{value:source},frame:{value:frame}})
    cfg.session.dispatchEvent(event)
  }
})()
