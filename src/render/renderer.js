import * as T from 'three'
import {blockSize,farRing} from '../world/town.js'
import {stride} from '../world/geometry.js'
import {GeometryPages} from './geometry-pages.js'
import {Motion} from './motion.js'
import common from './common.glsl'
import vertexSource from './materials/scene.vert'
import wind from './materials/wind.glsl'
import material from './materials/scene.glsl'
import surfaceLib from './materials/surface.glsl'
import paving from './materials/paving.glsl'
import depth from './lighting/depth.glsl'
import sky from './atmosphere/sky.glsl'
import volume from './atmosphere/volume.glsl'
import skyline from './materials/skyline.glsl'
import {RayWorld} from './reflections/rayworld.js'
import receiver from './reflections/receiver.glsl'
import radiance from './lighting/radiance.glsl'
import indirect from './lighting/indirect.glsl'
import intersect from './reflections/intersect.glsl'
import secondary from './reflections/secondary.glsl'
import rays from './reflections/rays.glsl'
import {Practicals} from './lighting/practicals.js'
import lampLibrary from './lighting/practicals.glsl'
import airShader from './atmosphere/fog.glsl'
import medium from './atmosphere/medium.glsl'
import {Dome} from './atmosphere/dome.js'
import sao from './post/sao.glsl'
import blur from './post/blur.glsl'
import halation from './post/halation.glsl'
import light from './post/light.glsl'
import combine from './post/combine.glsl'
import waves from './materials/water.glsl'
import basin from './materials/refraction.glsl'
import finish from './post/finish.glsl'
import temporal from './post/temporal.glsl'
import horizonVertex from './materials/horizon.vert'
import horizonFragment from './materials/horizon.glsl'
import regionalTerrain from './materials/regional-terrain.glsl'

const sceneVertex=wind+'\n'+vertexSource
const VS='precision highp float; in vec3 position; out vec2 vUV; void main(){vUV=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
const V3=()=>new T.Vector3(),V2=()=>new T.Vector2(),M4=()=>new T.Matrix4()
const ortho=(width,height,near=.1,far=420)=>new T.OrthographicCamera(-width*.5,width*.5,height*.5,-height*.5,near,far)
function target(depth=false,shadow=false,size=8,count=1){
  const rt=new T.WebGLRenderTarget(size,size,{count,depthBuffer:depth,stencilBuffer:false})
  if(depth){
    const tex=new T.DepthTexture(size,size,T.UnsignedIntType)
    tex.format=T.DepthFormat
    if(shadow){
      rt.texture.format=T.RedFormat
      // Raw 24-bit depths are needed for blocker searches and explicit PCF.
      tex.minFilter=tex.magFilter=T.NearestFilter
    }
    rt.depthTexture=tex
  }
  return rt
}
// A skipped pass (such as near shadows at quality 0) may
// still have its depth sampler bound. Give the new framebuffer its own
// storage even if the old depth texture was uploaded without its colour target.
function resizeWithDepth(rt,w,h,uniform,force=false){
  if(!force&&rt.width===w&&rt.height===h)return
  const old=rt.depthTexture
  rt.setSize(w,h)
  old.dispose()
  const depth=new T.DepthTexture(w,h,old.type)
  depth.format=old.format
  depth.minFilter=old.minFilter;depth.magFilter=old.magFilter
  rt.depthTexture=depth
  uniform.value=depth
}
const multiplyVP=(mat,cam)=>mat.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
// Bounds include the vertex shader's largest displacement for rain in [0,1].
// These bounds are used independently for every camera, including XR eyes and
// orthographic shadow cameras; the ray-world acceleration structure is separate.
export function baseMotionBounds(vertices){
  const box=new T.Box3().makeEmpty(),lo=box.min,hi=box.max
  for(let i=0;i<vertices.length;i+=stride){
    const x=vertices[i],y=vertices[i+1],z=vertices[i+2],fx=vertices[i+12]
    if(!Number.isFinite(x+y+z+fx))return null
    let dx=0,dy=0,dz=0,power=0
    if(fx===4||fx===5||fx===8||fx===15){
      power=fx===8?.088:fx===4?.046:fx===15?.027*(1-vertices[i+7]):.023
      if(fx===4&&vertices[i+11]===-1)power*=vertices[i+13]
    }else if(fx===21)power=.034*vertices[i+13]*(1-vertices[i+7])
    if(power){
      const gust=Math.abs(power)*(1+.382+.63)*(1+.57)
      dx=.72*gust;dz=.52*gust
    }
    if(fx===16){
      const t=vertices[i+15],sail=Math.abs(t*(.48+.52*t))
      dx=sail*(.048*(1+.312+.719)+Math.abs(vertices[i+3])*.029)
      dz=sail*(.097*(1+.312+.719)+Math.abs(vertices[i+5])*.029)
      dy=sail*(.012*(1+.312)**2+.009)
    }
    if(!Number.isFinite(dx+dy+dz))return null
    lo.x=Math.min(lo.x,x-dx);lo.y=Math.min(lo.y,y-dy);lo.z=Math.min(lo.z,z-dz)
    hi.x=Math.max(hi.x,x+dx);hi.y=Math.max(hi.y,y+dy);hi.z=Math.max(hi.z,z+dz)
  }
  return box.isEmpty()?null:box.expandByScalar(.005)
}
// Subpixel sequence shared by static accumulation and motion reprojection.
const pattern=[[-3,1],[1,-3],[3,5],[-5,-5],[-1,7],[7,-1],[-7,3],[5,-7]]
// Paired Halton samples keep the centroid at the centre of a pixel, even
// with a short history right after a camera cut.
function halton(i,base){
  let x=0,k=1
  for(;i;i=Math.floor(i/base))x+=(i%base)*(k/=base)
  return x
}
const cinePattern=Array.from({length:12},(_,i)=>{
  const x=16*(halton(i+1,2)-.5),y=16*(halton(i+1,3)-.5)
  return [[x,y],[-x,-y]]
}).flat()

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
    const v3=data.gen==='v3'
    this.camera=new T.PerspectiveCamera(65,16/9,.092,v3?3300:495)
    this.camera.rotation.order='YXZ'
    this.mapCamera=ortho(207,181,.15,350)
    this.nearCamera=ortho(38,38,.1,285)
    this.nearCenter=V3()
    this.roofCamera=ortho(170,170,.1,80)
    this.scene=new T.Scene()
    this.quadScene=new T.Scene()
    this.screenQuad=new T.Mesh(new T.PlaneGeometry(2,2),null)
    this.screenQuad.frustumCulled=false
    this.quadScene.add(this.screenQuad)
    this.quadCam=ortho(2,2)
    this.lastLight=V3();this.lastShadow=-1;this.lastNear=-1;this.tick=0
    this.practicalEye=V3()
    this.static=[];this.sao=true;this.indirect=true;this.reflect=true
    this.baseFrustum=new T.Frustum();this.baseVP=M4();this.baseOffset=V3()
    this.main=target(true,false,8,2)
    // Only colour needs half floats. The second attachment encodes material,
    // roughness and a local normal on a fixed, byte-exact grid.
    const surfaceInfo=this.main.textures[1]
    surfaceInfo.magFilter=surfaceInfo.minFilter=T.NearestFilter
    this.localGI=target()
    this.rayField=target()
    this.rayField.texture.magFilter=this.rayField.texture.minFilter=T.NearestFilter
    this.rayWorld=new RayWorld(data)
    this.aerial=target();this.ambient=target();this.bloom=target();this.small=target();this.mix=target()
    this.ambient.texture.minFilter=this.ambient.texture.magFilter=T.NearestFilter
    this.wideBloom=Array.from({length:4},()=>target())
    this.softBloom=Array.from({length:3},()=>target())
    this.history=target();this.film=target();this.stableVP=M4();this.previousEye=V3();this.previousRot=new T.Quaternion()
    this.temporal=true;this.samples=0;this.lastHour=-1
    this.roof=target(true,false,1024)
    const maxTex=r.capabilities.maxTextureSize
    this.shadow=target(true,true,Math.min(maxTex,[2048,3072,4096,6144][quality]))
    this.detailShadow=target(true,true,Math.min(maxTex,[8,1536,2048,3072][quality]))
    this.quality=quality;this.scale=1
    this.floatTargets=r.extensions.has('EXT_color_buffer_float')||r.extensions.has('EXT_color_buffer_half_float')
    const {visibility,dongfengDetails=[],...maps}=tex
    this.contacts=(data.contacts??[]).map(row=>({row,distance:0}))
    this.closeContacts=[]
    const values={...maps,uContactGround:v3?maps.uContactGround:null,uDistrict:V3(),uRange:V3(),uHorizonNoiseOffset:V2(),uSeededV3:+v3,uTerrainHorizon:0,uHistoryDepth:v3?.085:.111,
      uContactCount:0,uContactBase:new Float32Array(12*4),uContactAxis:new Float32Array(12*4),
      uFrame:0,uSunPhase:0,uBounceGain:1,uHazeGain:1,uShaftGain:1,uFog:this.aerial.texture,uLightView:V3(),
      uLocalGI:this.localGI.texture,uIndirectGain:0,
      uSurface:surfaceInfo,uRays:this.rayField.texture,uRayTree:null,uRaySize:V2(),uNodeLimit:0,
      uNearVP:M4(),uNearShadow:this.detailShadow.depthTexture,uNearRes:this.detailShadow.width,uNearCenter:this.nearCenter,uCloudPrevious:null,uCloudNext:null,uCloudBlend:1,uWindDelta:V2(),uCloudSun:V3(),uCloudTime:0,uCoverage:0,uCloudSteps:24,uDay:0,uDusk:0,uLamps:0,uWet:0,uRain:0,uCloud:0,uMist:0,uTime:0,uQuality:quality,uNightGain:1,
      uReproject:M4(),uHistory:0,uShadowRes:this.shadow.width,uSun:V3(),uMoon:V3(),uLight:V3(),uKey:V3(),uFill:V3(),uHaze:V3(),uEye:V3(),uMotionEye:V3(),uStereo:0,
      uSize:V2(),uInvVP:M4(),uVP:M4(),uLightVP:M4(),uRoofVP:M4(),uAxis:V2(),uClip:new T.Vector2(this.camera.near,this.camera.far),
      uShowAO:1,uReflect:1,uAOsize:V2(),uProj:1,uImage:this.mix.texture,uPrevious:this.history.texture,uWeight:0,
      uRoof:this.roof.depthTexture,uShadow:this.shadow.depthTexture,uMain:this.main.texture,uDepth:this.main.depthTexture,
      uAO:this.ambient.texture,uBloom:this.bloom.texture,uSpread:0,uFine:this.bloom.texture}
    const u=this.u=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{value:v}]))
    const shader=(frag,name,vertex=VS,depthTest=false)=>new T.RawShaderMaterial({
      uniforms:u,glslVersion:T.GLSL3,name,
      vertexShader:vertex===VS?VS:'precision highp float;\n'+vertex,fragmentShader:common+'\n'+frag,side:T.DoubleSide,
      depthTest,depthWrite:depthTest
    })
    this.dome=new Dome(this,shader(volume,'Cumulus transport'),shader)
    const airLibrary=lampLibrary+'\n'+medium+'\n'
    this.atmosphere=shader('#define CAMERA_SCATTERING\n'+airLibrary+airShader,'Scattering')
    const contactMode=v3?'#define V3_GROUND_CONTACT':''
    this.surface=shader([contactMode,lampLibrary,waves,skyline,receiver,indirect,surfaceLib,paving,basin,regionalTerrain,material].join('\n'),'Patina',sceneVertex,true)
    const rayPrefix=['#define SECONDARY',sky,receiver].join('\n')
    this.screenShader=shader([rayPrefix,rays].join('\n'),'Screen rays')
    this.worldShader=shader(['#define WORLD_RAYS',rayPrefix,airLibrary,indirect,skyline,wind,intersect,secondary,rays].join('\n'),'World rays')
    this.preDepth=shader('#define RECEIVER_TARGET\n'+depth,'Camera depth',sceneVertex,true)
    this.preDepth.colorWrite=false
    this.occluder=shader(depth,'Shadow',sceneVertex,true)
    this.occluder.colorWrite=false
    this.sky=shader(sky,'Clouds',VS.replace('position.xy,0.,1.','position.xy,1.,1.'))
    this.sky.depthTest=true
    if(v3){
      this.horizonMaterial=shader(['#define SECONDARY',sky,waves,regionalTerrain,horizonFragment].join('\n'),'Regional terrain',horizonVertex,true)
      this.horizonMaterial.side=T.FrontSide
    }
    this.ao=shader(sao,'SAO')
    this.diffusePass=shader(radiance,'Local indirect light')
    this.drawSky=new T.Mesh(this.screenQuad.geometry,this.sky)
    this.drawSky.renderOrder=3
    this.drawSky.frustumCulled=false
    this.scene.add(this.drawSky)
    this.zPass=true
    this.motionResolve=shader(temporal,'Reprojection')
    this.halo=shader(light,'Glow');this.gauss=shader(blur,'Blur')
    this.filter=shader(halation,'Lens diffusion')
    this.grade=shader(receiver+'\n'+combine,'Reflectance and air')
    this.fastGrade=shader('#define FAST\n'+receiver+'\n'+combine,'Fast composite')
    this.finish=shader(finish,'AA')
    this.pages=new GeometryPages(this.scene,this.surface)
    let offset=0
    const matching=visibility?.length===data.meshes.reduce((n,m)=>n+m.data.length/stride,0)
    for(const mesh of data.meshes){
      const {data:vertices,index,detail}=mesh
      const count=vertices.length/stride
      const corners=matching?visibility.subarray(offset,offset+count):new Uint8Array(count).fill(255)
      offset+=count
      if(detail){this.pages.add(mesh,corners);continue}
      this.addBase(mesh,corners)
    }
    for(const mesh of dongfengDetails)this.pages.add(mesh,new Uint8Array(mesh.data.length/stride).fill(255))
    this.pages.build()
    if(data.blocks)this.placeBlocks(data)
    // Dispose while the lost context still owns its VAOs. Running dispose
    // after restoration would try to delete stale handles in the new context.
    this._onContextLost=()=>{
      this.pages.reset()
      // Three keeps render-target dispose listeners from the old context.
      // Detach them while that context is still lost, before restore() can
      // resize targets and otherwise attempt to delete stale GPU handles.
      const targets=[this.main,this.localGI,this.rayField,this.aerial,this.ambient,this.bloom,this.small,this.mix,
        this.history,this.film,this.roof,this.shadow,this.detailShadow,...this.wideBloom,...this.softBloom,
        this.dome.small,this.dome.work,...this.dome.tiles,this.lamps?.atlas]
      for(const rt of targets)rt?.dispose()
    }
    r.domElement.addEventListener('webglcontextlost',this._onContextLost)
    this.lamps=new Practicals(this,data)
    this.motion=new Motion(this.scene,data.clocks,u)
    this.pass=(target,mat)=>{
      this.screenQuad.material=mat;r.setRenderTarget(target)
      r.render(this.quadScene,this.quadCam)
    }
    this.size(innerWidth,innerHeight)
  }
  addBase({data:vertices,index,sphere},corners){
    const g=new T.BufferGeometry(),buffer=new T.InterleavedBuffer(vertices,stride)
    for(const [name,size,offset] of [['position',3,0],['normal',3,3],['uv',2,6],['tint',3,8],['params',3,11],['corner',2,14]]){
      g.setAttribute(name,new T.InterleavedBufferAttribute(buffer,size,offset))
    }
    g.setAttribute('aVisibility',new T.BufferAttribute(corners,1,true))
    g.setIndex(new T.BufferAttribute(index,1))
    g.boundingBox=baseMotionBounds(vertices)
    if(g.boundingBox){g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere());g.boundingSphere.radius+=.005}
    else if(sphere)g.boundingSphere=new T.Sphere(new T.Vector3().fromArray(sphere),sphere[3])
    else g.computeBoundingSphere()
    const obj=new T.Mesh(g,this.surface)
    obj.matrixAutoUpdate=false
    if(g.boundingBox)obj.userData.baseBounds=g.boundingBox.clone()
    this.scene.add(obj)
    this.static.push(obj)
    return obj
  }
  placeBlocks({a,b,blocks,seed,horizon}){
    // Wrap noise coordinates only. Geometry keeps its integer block address.
    this.u.uDistrict.value.set(a%32*blockSize,b%32*blockSize,farRing*blockSize)
    this.u.uRange.value.set(a%512*blockSize,b%512*blockSize,((seed^seed>>>16)&65535)/65536)
    if(this.horizonMaterial){
      this.horizonOriginX=a*blockSize
      this.horizonOriginZ=b*blockSize
      if(horizon)this.setHorizon(horizon)
      else this.positionHorizon()
    }
    const offsets=new Map(),previous=this.baseBlocks??new Map(),next=new Map()
    this.static=[]
    for(const {x,z,tile} of blocks){
      const offset=[x,0,z]
      for(const mesh of tile.meshes){
        if(mesh.detail){offsets.set(mesh,offset);continue}
        let obj=previous.get(mesh)
        if(obj)this.static.push(obj)
        else obj=this.addBase(mesh,new Uint8Array(mesh.data.length/stride).fill(255))
        obj.matrix.makeTranslation(...offset)
        obj.userData.baseBounds?.copy(obj.geometry.boundingBox).translate(this.baseOffset.set(x,0,z))
        obj.matrixWorldNeedsUpdate=true
        next.set(mesh,obj)
      }
    }
    for(const [mesh,obj] of previous)if(!next.has(mesh)){
      this.scene.remove(obj)
      obj.geometry.dispose()
    }
    this.baseBlocks=next
    this.pages.moveBlocks(offsets)
  }
  setHorizon(packet){
    if(!this.horizonMaterial)return
    if(this.horizonMesh){
      if(this.horizonX===packet.x&&this.horizonZ===packet.z){
        this.positionHorizon()
        return
      }
      this.scene.remove(this.horizonMesh)
      this.horizonMesh.geometry.dispose()
    }
    this.horizonX=packet.x
    this.horizonZ=packet.z
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(packet.positions,3))
    g.setAttribute('normal',new T.BufferAttribute(packet.normals,3,true))
    g.setAttribute('morphHeight',new T.BufferAttribute(packet.morph,1))
    g.setAttribute('morphNormal',new T.BufferAttribute(packet.morphNormals,3,true))
    g.setAttribute('morphRange',new T.BufferAttribute(packet.morphRange,1))
    g.setAttribute('channel',new T.BufferAttribute(packet.channel,3))
    g.setIndex(new T.BufferAttribute(packet.indices,1))
    const mesh=this.horizonMesh=new T.Mesh(g,this.horizonMaterial)
    mesh.renderOrder=2
    // The geometry's bounds describe its sampled surface. The camera is
    // generally inside those bounds and vertex morphing adjusts the Y range.
    mesh.frustumCulled=false
    this.positionHorizon()
    this.scene.add(mesh)
    this.u.uTerrainHorizon.value=1
  }
  positionHorizon(){
    if(!this.horizonMesh)return
    this.horizonMesh.position.set(this.horizonX-this.horizonOriginX,0,this.horizonZ-this.horizonOriginZ)
    this.u.uHorizonNoiseOffset.value.set(this.horizonOriginX,this.horizonOriginZ)
  }
  replaceTown(data,maps,shift=null){
    this.placeBlocks(data)
    for(const key of ['uIrr','uSunBounce','uContact','uContactGround']){
      this.u[key].value?.dispose()
      this.u[key].value=maps[key]
    }
    this.contacts=data.contacts.map(row=>({row,distance:0}))
    this.closeContacts.length=0
    this.lamps.replaceLights(data,shift)
    this.motion.setClocks(data.clocks??[])
    this.rayWorld.dispose()
    this.rayWorld=new RayWorld(data)
    this.rayAttempted=false
    this.u.uRayTree.value=null
    this.lastLight.set(0,0,0)
    if(shift){
      const [dx,dz]=shift
      this.previousEye.x-=dx;this.previousEye.z-=dz
      this.nearCenter.x-=dx;this.nearCenter.z-=dz
      this.stableVP.multiply(M4().makeTranslation(dx,0,dz))
    }else{
      this.resetHistory()
    }
    this.roofDirty=true
  }
  setRays(rays){
    this.rayWorld.dispose()
    this.rayWorld=new RayWorld({rays})
    this.rayAttempted=false
    this.u.uRayTree.value=null
    this.prepareRays()
  }
  resetHistory(){
    this.lastHour=-1
    this.samples=0
  }
  dispose(){
    this.r.domElement.removeEventListener('webglcontextlost',this._onContextLost)
    this.pages.dispose()
    this.lamps.dispose()
    this.motion.dispose()
    this.dome.dispose()
    this.rayWorld.dispose()
    if(this.horizonMesh){
      this.scene.remove(this.horizonMesh)
      this.horizonMesh.geometry.dispose()
    }
    this.horizonMaterial?.dispose()
    this.u.uContactGround.value?.dispose()
    for(const obj of this.static){this.scene.remove(obj);obj.geometry.dispose()}
    this.static=[]
    for(const rt of [this.main,this.localGI,this.rayField,this.aerial,this.ambient,this.bloom,this.small,this.mix,
      this.history,this.film,this.roof,this.shadow,this.detailShadow,...this.wideBloom,...this.softBloom]){
      rt.depthTexture?.dispose()
      rt.dispose()
    }
    for(const mat of [this.atmosphere,this.surface,this.screenShader,this.worldShader,this.preDepth,this.occluder,
      this.sky,this.ao,this.diffusePass,this.motionResolve,this.halo,this.gauss,this.filter,this.grade,this.fastGrade,this.finish]){
      mat.dispose()
    }
    this.screenQuad.geometry.dispose()
  }
  // Keep the few centimetre-scale contacts near the eye. The broader
  // occlusion field still serves all surfaces beyond the first six metres.
  updateContacts(camera=this.camera){
    const {x,y,z}=camera.position,{u,closeContacts:near}=this
    near.length=0
    for(const contact of this.contacts){
      const [a,b,c]=contact.row
      contact.distance=(a-x)**2+(b-y)**2+(c-z)**2
      if(contact.distance<42.25)near.push(contact)
    }
    near.sort((a,b)=>a.distance-b.distance)
    const count=u.uContactCount.value=Math.min(12,near.length)
    for(let i=0;i<count;i++){
      const [a,b,c,r,dx,dz]=near[i].row
      const base=u.uContactBase.value,axis=u.uContactAxis.value,k=i*4
      base[k]=a;base[k+1]=b;base[k+2]=c;base[k+3]=1/(r*r)
      axis[k]=dx;axis[k+1]=dz;axis[k+2]=1/(dx*dx+dz*dz)
      axis[k+3]=Math.min(1,(42.25-near[i].distance)/16)
    }
  }
  prepareRays(){
    if(!this.reflect||this.quality===0||this.rayAttempted)return
    this.rayAttempted=true
    const r=this.r
    if(r.capabilities.maxTextures<16||r.capabilities.maxTextureSize<2048)return
    const previousTarget=r.getRenderTarget(),previousMaterial=this.screenQuad.material
    try{
      // Link the optional shader outside render(), before allocating a BVH.
      // Three r180 links lazily on first uniform access. At this point its
      // render stack is clear, so a driver rejection cannot abort the frame.
      this.screenQuad.material=this.worldShader
      r.setRenderTarget(this.rayField)
      r.compile(this.quadScene,this.quadCam)
      r.properties.get(this.worldShader).currentProgram.getUniforms()
      const texture=this.rayWorld.prepare(r.capabilities.maxTextureSize)
      if(!texture)return
      r.initTexture(texture)
      this.u.uRayTree.value=texture
    }catch(error){
      this.u.uRayTree.value=null
      console.warn('场景反射初始化失败，改用屏幕空间光追。',error)
    }finally{
      this.screenQuad.material=previousMaterial
      r.setRenderTarget(previousTarget)
    }
  }
  restore(){
    this.tick=0;this.lastLight.set(0,0,0)
    this.u.uStereo.value=0;this.u.uMotionEye.value.copy(this.camera.position)
    this.rayAttempted=false
    this.u.uRayTree.value=null
    this.size(innerWidth,innerHeight)
  }
  get worldRays(){
    return this.reflect&&this.quality>0&&!!this.u.uRayTree.value
  }
  get rayMode(){
    return !this.reflect?'反射关闭':this.worldRays?'场景光追':'屏幕空间光追'
  }
  setQuality(q){
    this.quality=q;this.scale=1
    this.u.uQuality.value=q
    const maxTex=this.r.capabilities.maxTextureSize
    const size=Math.min(maxTex,[2048,3072,4096,6144][q])
    const near=Math.min(maxTex,[8,1536,2048,3072][q])
    if(near!==this.detailShadow.width){
      resizeWithDepth(this.detailShadow,near,near,this.u.uNearShadow)
      this.u.uNearRes.value=near
      this.lastLight.set(0,0,0)
    }
    if(size!==this.shadow.width){
      const aliased=this.u.uPracticalAtlas?.value===this.u.uShadow.value
      resizeWithDepth(this.shadow,size,size,this.u.uShadow)
      if(aliased)this.u.uPracticalAtlas.value=this.u.uShadow.value
      this.lastLight.set(0,0,0)
      this.u.uShadowRes.value=size
    }
    this.size(innerWidth,innerHeight)
  }
  size(width,height,xrPixels=false){
    width=Math.max(16,width);height=Math.max(16,height)
    if(!xrPixels){
      this.camera.aspect=width/height
      this.camera.fov=65+Math.max(0,1-this.camera.aspect)*27
      this.camera.updateProjectionMatrix()
    }
    const quality=this.quality
    const hdr=quality===3&&this.floatTargets
    const type=hdr?T.HalfFloatType:T.UnsignedByteType
    let mainReset=false
    for(const rt of [this.main,this.mix,this.history,this.film,this.bloom,this.small,this.aerial,...this.softBloom,...this.wideBloom]){
      if(rt.texture.type!==type){
        rt.dispose()
        rt.texture.type=type
        if(rt===this.main)mainReset=true
      }
    }
    const pixelCap=[1080000,2350000,4200000,8294400][quality]
    const requested=Math.max(quality===3?2:0,devicePixelRatio||1)
    const limit=Math.min(this.r.capabilities.maxTextureSize,this.r.getContext().getParameter(this.r.getContext().MAX_RENDERBUFFER_SIZE))
    const pr=xrPixels?Math.min(1,limit/Math.max(width,height)):Math.min(requested,Math.sqrt(pixelCap/(width*height)),[.84,1.34,1.85,2.75][quality],limit/Math.max(width,height))*this.scale
    const w=Math.max(2,Math.round(width*pr/2)*2),h=Math.max(2,Math.round(height*pr/2)*2)
    resizeWithDepth(this.main,w,h,this.u.uDepth,mainReset);this.mix.setSize(w,h)
    this.history.setSize(w,h);this.film.setSize(w,h);this.samples=0;this.lastHour=-1
    const aoRatio=[.42,.57,.7375,.65][quality]
    // Bound both the number of outgoing rays and worst-case traversal work.
    // The camera can still render at native UHD when ray density is lower.
    const rayRatio=Math.min([.397,.416,.495,.58][quality],Math.sqrt([156000,245000,550000,1180000][quality]/(w*h)))
    this.rayField.setSize(Math.max(1,Math.round(w*rayRatio)),Math.max(1,Math.round(h*rayRatio)))
    this.u.uRaySize.value.set(this.rayField.width,this.rayField.height)
    this.u.uNodeLimit.value=[0,78,116,168][quality]
    this.prepareRays()
    // Limit the secondary gather independently of the output resolution.
    const giRatio=Math.min([0,.25,.333,.425][quality],Math.sqrt(470000/(w*h)))
    this.localGI.setSize(Math.max(1,Math.round(w*giRatio)),Math.max(1,Math.round(h*giRatio)))
    const fogRatio=[0,.269,.421,1][quality]
    this.aerial.setSize(Math.max(2,Math.round(w*fogRatio)),Math.max(2,Math.round(h*fogRatio)))
    this.ambient.setSize(Math.floor(w*aoRatio),Math.floor(h*aoRatio))
    this.bloom.setSize(Math.floor(w/4),Math.floor(h/4))
    this.small.setSize(this.bloom.width,this.bloom.height)
    for(let j=0;j<4;j++){
      const sz=8<<j
      const sw=Math.max(2,Math.floor(w/sz)),sh=Math.max(2,Math.floor(h/sz))
      this.wideBloom[j].setSize(sw,sh)
      this.softBloom[j]?.setSize(sw,sh)
    }
    this.u.uSize.value.set(w,h);this.u.uAOsize.value.set(this.ambient.width,this.ambient.height)
  }
  bloomPass(){
    const u=this.u
    this.pass(this.bloom,this.halo)
    if(!this.quality){
      u.uImage.value=this.bloom.texture;u.uAxis.value.set(1.276/this.bloom.width,0)
      this.pass(this.small,this.gauss)
      u.uImage.value=this.small.texture;u.uAxis.value.set(0,1.276/this.bloom.height)
      this.pass(this.bloom,this.gauss)
      u.uBloom.value=this.bloom.texture
      return
    }
    const levels=this.quality===1?3:4
    u.uImage.value=u.uFine.value=this.bloom.texture
    u.uSpread.value=0
    for(let i=0;i<levels;i++){
      this.pass(this.wideBloom[i],this.filter)
      u.uImage.value=this.wideBloom[i].texture
    }
    for(let i=levels-1;i>=0;i--){
      u.uFine.value=(i?this.wideBloom[i-1]:this.bloom).texture
      u.uSpread.value=i===0?.715:.678
      const target=i?this.softBloom[i-1]:this.small
      this.pass(target,this.filter)
      u.uImage.value=target.texture
    }
    u.uBloom.value=this.small.texture
  }
  cullBases(camera){
    this.baseFrustum.setFromProjectionMatrix(this.baseVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const obj of this.static){
      if(obj.userData.baseBounds)obj.visible=this.baseFrustum.intersectsBox(obj.userData.baseBounds)
    }
  }
  shadowPass(target,camera,mat){
    camera.updateMatrixWorld()
    this.cullBases(camera)
    multiplyVP(mat,camera)
    this.r.setRenderTarget(target)
    this.r.clear(true,true,true)
    const hidden=[]
    for(const obj of this.scene.children)if(obj.material!==this.surface){
      hidden.push([obj,obj.visible])
      obj.visible=false
    }
    this.scene.overrideMaterial=this.occluder
    this.r.render(this.scene,camera)
    this.scene.overrideMaterial=null
    for(const [obj,visible] of hidden)obj.visible=visible
  }
  cameraPass(cam,target){
    const r=this.r,u=this.u
    cam.updateMatrixWorld()
    this.cullBases(cam)
    multiplyVP(u.uVP.value,cam)
    u.uInvVP.value.copy(u.uVP.value).invert()
    u.uEye.value.copy(cam.position)
    r.setRenderTarget(target)
    r.clear(true,true,false)
    // A depth-only pass pays for itself in areas with many layers of geometry.
    const prepass=this.zPass&&this.quality>0
    this.surface.depthWrite=!prepass
    if(prepass){
      const motion=[this.motion.rain,this.motion.dust,this.motion.birds,this.drawSky,...this.motion.hands.map(t=>t[0])]
      if(this.horizonMesh)motion.push(this.horizonMesh)
      if(this.teleportRing)motion.push(this.teleportRing)
      const states=motion.map(obj=>obj.visible)
      for(const obj of motion)obj.visible=false
      this.scene.overrideMaterial=this.preDepth
      r.render(this.scene,cam)
      this.scene.overrideMaterial=null
      motion.forEach((obj,i)=>obj.visible=states[i])
    }
    r.render(this.scene,cam)
  }
  // Offline stills and exact pixel comparisons can wait for a settled LOD.
  settleGeometry(){
    this.camera.updateMatrixWorld()
    this.pages.settle(this.camera,this.main.height,this.quality)
  }
  render(s,xr=null){
    const r=this.r,u=this.u,cam=xr?.camera??this.camera
    u.uStereo.value=xr?1:0
    if(!xr?.second){
      u.uMotionEye.value.copy(cam.position)
      for(const other of xr?.otherCameras??[])u.uMotionEye.value.add(other.position)
      u.uMotionEye.value.multiplyScalar(1/(1+(xr?.otherCameras?.length??0)))
    }
    // A canvas resize clears the frame before the browser presents it.
    // Quality changes and photo capture can resize targets after render().
    // Resize the visible canvas only when its replacement frame is ready to draw.
    const {width,height}=this.main
    if(!xr&&(r.domElement.width!==width||r.domElement.height!==height))r.setSize(width,height,false)
    r.info.reset()
    const distance=this.previousEye.distanceToSquared(cam.position)
    const turn=this.previousRot.angleTo(cam.quaternion)
    const continuous=!xr&&this.temporal&&this.tick>0&&Math.abs(this.lastHour-s.hour)<.035&&u.uNightGain.value===s.nightGain&&
      this.lastAO===this.sao&&this.lastRef===this.reflect&&this.lastIndirect===this.indirect&&Math.abs(this.lastCloud-s.cloud)<.104&&Math.abs(this.lastWet-s.wet)<.13
    const still=continuous&&s.rain<.035&&distance<1e-9&&turn<.000001
    const tracking=continuous&&this.quality>0&&!still&&distance<1.72&&turn<.19
    this.lastCloud=s.cloud;this.lastWet=s.wet
    this.lastAO=this.sao;this.lastRef=this.reflect;this.lastIndirect=this.indirect
    this.previousEye.copy(cam.position);this.previousRot.copy(cam.quaternion);this.lastHour=s.hour
    const cinema=this.quality===3
    const sequence=cinema?cinePattern:pattern
    this.samples=still?Math.min(sequence.length-1,this.samples+1):0
    const jitter=sequence[this.tick%sequence.length]
    u.uFrame.value=cinema&&(still||tracking)?(this.tick%24)+1:0
    u.uSunPhase.value=Math.max(0,Math.min(8,(s.hour-6)/1.5))
    if(!xr){
      cam.projectionMatrix.elements[8]=still||tracking?jitter[0]/(8*this.main.width):0
      cam.projectionMatrix.elements[9]=still||tracking?jitter[1]/(8*this.main.height):0
    }
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    for(const key of ['time','day','dusk','lamps','wet','rain','cloud','mist','sun','moon','light','key','fill','haze','nightGain']){
      u['u'+key[0].toUpperCase()+key.slice(1)].value=s[key]
    }
    this.updateContacts(cam)
    if(!xr?.second)this.dome.update(s,!this.tick)
    if(!xr?.second)this.pages.hide()
    if(!this.tick||this.roofDirty){
      this.roofDirty=false
      const c=this.roofCamera
      c.position.set(0,60,0);c.up.set(0,0,-1);c.lookAt(0,0,0)
      this.shadowPass(this.roof,c,u.uRoofVP.value)
    }
    // At sunset a tiny angular step can move a shadow several decimetres.
    // Bound the projected motion of the far cascade and always follow the
    // animated canopy in the near cascade on the cinema setting.
    const elevation=Math.max(.1,s.light.y)
    const threshold=cinema?Math.max(.000035,.00134*elevation*elevation):.00239
    const newDirection=this.lastLight.distanceToSquared(s.light)>threshold*threshold||
      cinema&&Math.abs(s.time-this.lastShadow)>.123
    if(newDirection){
      const c=this.mapCamera
      const target=V3().set(0,7,0)
      c.position.copy(s.light).multiplyScalar(165).add(target)
      c.lookAt(target)
      this.shadowPass(this.shadow,c,u.uLightVP.value)
      this.lastLight.copy(s.light);this.lastShadow=s.time
    }
    if(this.quality>0&&(newDirection||cam.position.distanceToSquared(this.nearCenter)>3.24||cinema&&s.time!==this.lastNear)){
      this.lastNear=s.time
      // Snap in light space so walking cannot make stationary shadows crawl.
      const c=this.nearCamera, center=this.nearCenter.copy(cam.position)
      const units=38/this.detailShadow.width
      const x=V3().set(s.light.z,0,-s.light.x).normalize()
      const y=V3().crossVectors(s.light,x)
      for(const axis of [x,y]){
        const d=center.dot(axis)
        center.addScaledVector(axis,Math.round(d/units)*units-d)
      }
      c.position.copy(center).addScaledVector(s.light,144)
      c.lookAt(center)
      this.shadowPass(this.detailShadow,c,u.uNearVP.value)
    }
    if(!xr?.second){
      if(xr){
        this.practicalEye.copy(u.uMotionEye.value)
        this.lamps.update(s,this.practicalEye)
      }else this.lamps.update(s)
      this.motion.update(s)
    }
    this.prepareRays()
    u.uReflect.value=this.reflect?1:0
    // Keep the roof and solar cascades stable across streaming and camera
    // cuts. The base pass carries structural casters and leafy silhouettes.
    cam.updateMatrixWorld()
    if(!xr?.second){
      const shadowCameras=this.pages.shadowCameras
      if(xr?.otherCameras?.length)this.pages.setShadowCameras([...shadowCameras,...xr.otherCameras])
      try{this.pages.update(cam,this.main.height,this.quality)}
      finally{if(xr?.otherCameras?.length)this.pages.setShadowCameras(shadowCameras)}
    }
    this.cameraPass(cam,this.main)
    if(this.reflect)this.pass(this.rayField,this.worldRays?this.worldShader:this.screenShader)
    u.uLightView.value.copy(s.light).transformDirection(cam.matrixWorldInverse)
    u.uShowAO.value=this.sao?1:0
    u.uProj.value=cam.projectionMatrix.elements[5]
    u.uIndirectGain.value=this.indirect&&this.quality>0?1:0
    if(u.uIndirectGain.value)this.pass(this.localGI,this.diffusePass)
    if(this.sao)this.pass(this.ambient,this.ao)
    if(this.quality>0)this.pass(this.aerial,this.atmosphere)
    this.bloomPass()
    const old=this.history;this.history=this.mix;this.mix=old
    u.uPrevious.value=this.history.texture
    u.uWeight.value=Math.min(this.samples/(1+this.samples),cinema?.932:.804)
    // Reconstruct unjittered camera transforms so a static wall retains
    // subpixel detail even while the foreground passes across the screen.
    const stable=u.uReproject.value.copy(cam.projectionMatrix)
    stable.elements[8]=stable.elements[9]=0
    stable.multiply(cam.matrixWorldInverse)
    if(tracking){
      this.pass(this.film,this.grade)
      u.uImage.value=this.film.texture
      u.uHistory.value=.815-.096*s.rain
      const current=stable.clone()
      stable.invert().premultiply(this.stableVP)
      this.stableVP.copy(current)
      this.pass(this.mix,this.motionResolve)
    }else{
      this.stableVP.copy(stable)
      this.pass(this.mix,this.quality>0?this.grade:this.fastGrade)
    }
    u.uImage.value=this.mix.texture
    this.pass(xr?.target??null,this.finish)
    this.tick++
  }
}
