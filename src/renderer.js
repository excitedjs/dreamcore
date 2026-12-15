import * as T from 'three'
import {stride} from './geometry.js'
import {Motion} from './motion.js'
import common from './common.glsl'
import sceneVertex from './scene.vert'
import material from './scene.glsl'
import depth from './depth.glsl'
import sky from './sky.glsl'
import sao from './sao.glsl'
import blur from './blur.glsl'
import light from './light.glsl'
import combine from './combine.glsl'
import finish from './finish.glsl'

const VS='precision highp float; in vec3 position; out vec2 vUV; void main(){vUV=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
const V3=()=>new T.Vector3(),V2=()=>new T.Vector2(),M4=()=>new T.Matrix4()
const ortho=(width,height,near=.1,far=420)=>new T.OrthographicCamera(-width*.5,width*.5,height*.5,-height*.5,near,far)
function target(depth=false,shadow=false,size=8){
  const rt=new T.WebGLRenderTarget(size,size,{depthBuffer:depth,stencilBuffer:false})
  if(depth){
    const tex=new T.DepthTexture(size,size,T.UnsignedIntType)
    tex.format=T.DepthFormat
    if(shadow){
      tex.compareFunction=T.LessEqualCompare
      tex.minFilter=tex.magFilter=T.LinearFilter
    }
    rt.depthTexture=tex
  }
  return rt
}
const multiplyVP=(mat,cam)=>mat.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
// Eight subpixel sample positions. Only accumulate while the camera is at rest.
const pattern=[[-3,1],[1,-3],[3,5],[-5,-5],[-1,7],[7,-1],[-7,3],[5,-7]]

export function graphics(canvas){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:true,powerPreference:'high-performance',preserveDrawingBuffer:false})
  if(!gl)throw Error('浏览器没有启用 WebGL 2，请开启硬件加速后，用新版 Chrome 或 Edge 打开。')
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:false,antialias:false})
  renderer.autoClear=false
  renderer.info.autoReset=false
  renderer.debug.onShaderError=(gl,p,vs,fs)=>{
    let log=gl.getProgramInfoLog(p)+'\n'+gl.getShaderInfoLog(vs)+'\n'+gl.getShaderInfoLog(fs)
    console.error('GPU shader error',log)
    throw Error(log)
  }
  return renderer
}
export class View{
  constructor(r,data,tex,quality=1){
    this.r=r
    this.camera=new T.PerspectiveCamera(65,16/9,.085,385)
    this.camera.rotation.order='YXZ'
    this.mirror=this.camera.clone()
    this.mapCamera=ortho(207,181,.15,350)
    this.roofCamera=ortho(170,170,.1,80)
    this.scene=new T.Scene()
    this.quadScene=new T.Scene()
    this.screenQuad=new T.Mesh(new T.PlaneGeometry(2,2),null)
    this.screenQuad.frustumCulled=false
    this.quadScene.add(this.screenQuad)
    this.quadCam=ortho(2,2)
    this.lastLight=V3();this.tick=0
    this.near=[];this.static=[];this.sao=true;this.reflect=true
    this.main=target(true);this.reflectTex=target(false);this.reflectTex.depthBuffer=true
    this.ambient=target();this.bloom=target();this.small=target();this.mix=target()
    this.history=target();this.previousEye=V3();this.previousRot=new T.Quaternion()
    this.temporal=true;this.samples=0;this.lastHour=-1
    this.roof=target(true,false,1024)
    this.shadow=target(true,true,quality===0?2048:3072)
    this.quality=quality;this.scale=1
    const values={...tex,uDay:0,uDusk:0,uLamps:0,uWet:0,uRain:0,uCloud:0,uMist:0,uTime:0,uQuality:quality,uNightGain:1,
      uShadowRes:this.shadow.width,uSun:V3(),uMoon:V3(),uLight:V3(),uKey:V3(),uFill:V3(),uHaze:V3(),uEye:V3(),
      uSize:V2(),uInvVP:M4(),uVP:M4(),uLightVP:M4(),uRoofVP:M4(),uMirror:0,uAxis:V2(),uSunScreen:V3(),uClip:new T.Vector2(this.camera.near,this.camera.far),
      uShowAO:1,uReflect:1,uAOsize:V2(),uProj:1,uImage:this.mix.texture,uPrevious:this.history.texture,uWeight:0,
      uRoof:this.roof.depthTexture,uShadow:this.shadow.depthTexture,uMain:this.main.texture,uDepth:this.main.depthTexture,
      uReflection:this.reflectTex.texture,uAO:this.ambient.texture,uBloom:this.bloom.texture}
    const u=this.u=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{value:v}]))
    const shader=(frag,name,vertex=VS,depthTest=false)=>new T.RawShaderMaterial({
      uniforms:u,glslVersion:T.GLSL3,name,
      vertexShader:vertex===VS?VS:'precision highp float;\n'+vertex,fragmentShader:common+'\n'+frag,side:T.DoubleSide,
      depthTest,depthWrite:depthTest
    })
    this.surface=shader(material,'Patina',sceneVertex,true)
    this.occluder=shader(depth,'Shadow',sceneVertex,true)
    this.occluder.colorWrite=false
    this.sky=shader(sky,'Clouds',VS.replace('position.xy,0.,1.','position.xy,1.,1.'))
    this.sky.depthTest=true
    this.ao=shader(sao,'SAO')
    this.drawSky=new T.Mesh(this.screenQuad.geometry,this.sky)
    this.drawSky.renderOrder=3
    this.drawSky.frustumCulled=false
    this.scene.add(this.drawSky)
    this.zPass=true
    this.halo=shader(light,'Glow');this.gauss=shader(blur,'Blur')
    this.grade=shader(combine,'Reflection rays');this.fastGrade=shader('#define FAST\n'+combine,'Reflections');this.finish=shader(finish,'AA')
    for(const {data:vertices,index,detail} of data.meshes){
      const g=new T.BufferGeometry()
      const buffer=new T.InterleavedBuffer(vertices,stride)
      for(const [name,size,offset] of [['position',3,0],['normal',3,3],['uv',2,6],['tint',3,8],['params',3,11]]){
        g.setAttribute(name,new T.InterleavedBufferAttribute(buffer,size,offset))
      }
      g.setIndex(new T.BufferAttribute(index,1));g.computeBoundingSphere()
      const obj=new T.Mesh(g,this.surface)
      obj.matrixAutoUpdate=false
      if(vertices[11]===-3)obj.renderOrder=2
      this.scene.add(obj)
      this.static.push(obj)
      if(detail)this.near.push(obj)
    }
    this.motion=new Motion(this.scene,data.clocks,u)
    this.pass=(target,mat)=>{
      this.screenQuad.material=mat;r.setRenderTarget(target)
      r.render(this.quadScene,this.quadCam)
    }
    this.size(innerWidth,innerHeight)
  }
  setQuality(q){
    this.quality=q;this.scale=1
    this.u.uQuality.value=q
    const size=Math.min(this.r.capabilities.maxTextureSize,[2048,3072,4096][q])
    if(size!==this.shadow.width){
      this.shadow.setSize(size,size)
      this.lastLight.set(0,0,0)
      this.u.uShadowRes.value=size
    }
    this.size(innerWidth,innerHeight)
  }
  size(width,height){
    width=Math.max(16,width);height=Math.max(16,height)
    this.camera.aspect=width/height
    this.camera.fov=65+Math.max(0,1-this.camera.aspect)*27
    this.camera.updateProjectionMatrix()
    const quality=this.quality
    const pixelCap=[1080000,2350000,4200000][quality]
    const pr=Math.min(devicePixelRatio||1,Math.sqrt(pixelCap/(width*height)),quality===0?.84:quality===1?1.34:1.85)*this.scale
    const w=Math.max(2,Math.round(width*pr/2)*2),h=Math.max(2,Math.round(height*pr/2)*2)
    this.r.setSize(w,h,false)
    this.main.setSize(w,h);this.mix.setSize(w,h)
    this.history.setSize(w,h);this.samples=0;this.lastHour=-1
    const aoRatio=[.42,.57,.7375][quality],mirrorRatio=[.282,.477,.636][quality]
    this.ambient.setSize(Math.floor(w*aoRatio),Math.floor(h*aoRatio))
    this.reflectTex.setSize(Math.floor(w*mirrorRatio),Math.floor(h*mirrorRatio))
    this.bloom.setSize(Math.floor(w/4),Math.floor(h/4))
    this.small.setSize(this.bloom.width,this.bloom.height)
    this.u.uSize.value.set(w,h);this.u.uAOsize.value.set(this.ambient.width,this.ambient.height)
  }
  shadowPass(target,camera,mat){
    camera.updateMatrixWorld()
    multiplyVP(mat,camera)
    this.r.setRenderTarget(target)
    this.r.clear(true,true,true)
    for(const o of this.static)o.visible=true
    for(const obj of this.scene.children)if(obj.material!==this.surface)obj.visible=false
    this.scene.overrideMaterial=this.occluder
    this.r.render(this.scene,camera)
    this.scene.overrideMaterial=null
    for(const obj of this.scene.children)if(obj.material!==this.surface)obj.visible=true
  }
  cameraPass(cam,target,mirror){
    const r=this.r,u=this.u
    u.uMirror.value=mirror?1:0
    cam.updateMatrixWorld()
    multiplyVP(u.uVP.value,cam)
    u.uInvVP.value.copy(u.uVP.value).invert()
    u.uEye.value.copy(cam.position)
    r.setRenderTarget(target)
    r.clear(true,true,false)
    // A depth-only pass pays for itself in areas with many layers of geometry.
    if(this.zPass&&!mirror&&this.quality>0){
      const motion=[this.motion.rain,this.motion.dust,this.motion.birds,this.drawSky,...this.motion.hands.map(t=>t[0])]
      const states=motion.map(obj=>obj.visible)
      for(const obj of motion)obj.visible=false
      this.scene.overrideMaterial=this.occluder
      r.render(this.scene,cam)
      this.scene.overrideMaterial=null
      motion.forEach((obj,i)=>obj.visible=states[i])
    }
    r.render(this.scene,cam)
  }
  render(s){
    const r=this.r,u=this.u,cam=this.camera
    r.info.reset()
    const still=this.temporal&&this.tick>0&&Math.abs(this.lastHour-s.hour)<.035&&u.uNightGain.value===s.nightGain&&
      s.rain<.035&&this.previousEye.distanceToSquared(cam.position)<1e-9&&
      this.previousRot.angleTo(cam.quaternion)<.000001&&this.lastAO===this.sao&&this.lastRef===this.reflect
    this.lastAO=this.sao;this.lastRef=this.reflect
    this.previousEye.copy(cam.position);this.previousRot.copy(cam.quaternion);this.lastHour=s.hour
    this.samples=still?Math.min(7,this.samples+1):0
    const jitter=pattern[this.tick%8]
    cam.projectionMatrix.elements[8]=still?jitter[0]/(8*this.main.width):0
    cam.projectionMatrix.elements[9]=still?jitter[1]/(8*this.main.height):0
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    for(const key of ['time','day','dusk','lamps','wet','rain','cloud','mist','sun','moon','light','key','fill','haze','nightGain']){
      u['u'+key[0].toUpperCase()+key.slice(1)].value=s[key]
    }
    if(!this.tick){
      const c=this.roofCamera
      c.position.set(0,60,0);c.up.set(0,0,-1);c.lookAt(0,0,0)
      this.shadowPass(this.roof,c,u.uRoofVP.value)
    }
    if(this.lastLight.distanceToSquared(s.light)>.000007){
      const c=this.mapCamera
      const target=V3().set(0,7,0)
      c.position.copy(s.light).multiplyScalar(165).add(target)
      c.lookAt(target)
      this.shadowPass(this.shadow,c,u.uLightVP.value)
      this.lastLight.copy(s.light)
    }
    this.motion.update(s)
    for(const obj of this.near){
      const sphere=obj.geometry.boundingSphere
      obj.visible=cam.position.distanceTo(sphere.center)<52+sphere.radius
    }
    const useMirror=this.reflect&&(s.wet>.074||(cam.position.x-45)**2+(cam.position.z+40)**2<64*64)
    if(useMirror){
      const m=this.mirror
      m.copy(cam)
      m.projectionMatrix.elements[9]*=-1
      m.projectionMatrixInverse.copy(m.projectionMatrix).invert()
      m.position.y=.084-cam.position.y
      m.rotation.x=-cam.rotation.x
      m.rotation.z=-cam.rotation.z
      this.motion.rain.visible=false;this.motion.dust.visible=false
      this.cameraPass(m,this.reflectTex,true)
      this.motion.update(s)
    }
    this.cameraPass(cam,this.main,false)
    u.uShowAO.value=this.sao?1:0;u.uReflect.value=useMirror?1:0
    u.uProj.value=cam.projectionMatrix.elements[5]
    if(this.sao)this.pass(this.ambient,this.ao)
    let sun=u.uSunScreen.value
    sun.copy(s.sun).transformDirection(cam.matrixWorldInverse)
    const z=-sun.z
    sun.set(.5+.5*sun.x*cam.projectionMatrix.elements[0]/Math.max(.1,z),.5+.5*sun.y*cam.projectionMatrix.elements[5]/Math.max(.1,z),z)
    this.pass(this.bloom,this.halo)
    u.uImage.value=this.bloom.texture;u.uAxis.value.set(1.276/this.bloom.width,0)
    this.pass(this.small,this.gauss)
    u.uImage.value=this.small.texture;u.uAxis.value.set(0,1.276/this.bloom.height)
    this.pass(this.bloom,this.gauss)
    const old=this.history;this.history=this.mix;this.mix=old
    u.uPrevious.value=this.history.texture
    u.uWeight.value=Math.min(this.samples/(1+this.samples),.804)
    this.pass(this.mix,this.quality>0?this.grade:this.fastGrade)
    u.uImage.value=this.mix.texture
    this.pass(null,this.finish)
    this.tick++
  }
}
