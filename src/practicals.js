import * as T from 'three'

const columns=3,rows=2,capacity=columns*rows
const near=.125,padding=12
const ramp=(a,b,x)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

export class Practicals{
  constructor(view,data){
    this.view=view
    const size=Math.min(896,Math.floor(view.r.capabilities.maxTextureSize/columns))
    const inner=size-2*padding,width=size*columns,height=size*rows
    const depth=new T.DepthTexture(width,height,T.UnsignedIntType)
    depth.format=T.DepthFormat
    depth.minFilter=depth.magFilter=T.NearestFilter
    this.atlas=new T.WebGLRenderTarget(width,height,{
      format:T.RedFormat,depthBuffer:true,stencilBuffer:false,depthTexture:depth
    })
    this.atlas.scissorTest=true
    this.slots=Array.from({length:capacity},(_,i)=>{
      const x=size*(i%columns),y=size*Math.floor(i/columns)
      return {light:null,cached:null,fade:0,
        rect:new T.Vector4(x,y,size,size),viewport:new T.Vector4(x+padding,y+padding,inner,inner)}
    })
    this.camera=new T.PerspectiveCamera(139,1,near,16)
    this.camera.up.set(0,0,-1)
    this.camera.lookAt(0,-1,0)
    this.camera.layers.enable(1)
    this.staticObjects=new Set(view.static)
    this.visibility=[]
    this.lights=[]
    for(const [x,y,z,power,kind] of data.lights){
      if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||!Number.isFinite(power)||power<=0)continue
      const fluorescent=kind===1
      // Street and utility poles have the two strongest sodium settings in the scene.
      const pole=!fluorescent&&power>=2.15&&y>=4.3
      const fov=fluorescent?149:139
      const range=pole?16:fluorescent?9.5:Math.min(13,8+power*2)
      const index=this.lights.length
      this.lights.push({index,x,y,z,pole,fluorescent,fov,range,
        intensity:power*(pole?3.2:fluorescent?2.4:2.25),
        viewRange:pole?31:fluorescent?20:19,
        invRangeSq:1/(range*range),projection:.5/Math.tan(fov*Math.PI/360),
        depthScale:range*near/(range-near),slot:null,distance:Infinity,score:Infinity,wanted:false})
    }
    this.candidates=[]
    this.lastTime=null
    this.lastTick=-1
    const sources=new Float32Array(capacity*4),optics=new Float32Array(capacity*4),tiles=new Float32Array(capacity*4)
    const u=view.u
    u.uPracticalAtlas={value:null}
    u.uPracticalCount={value:0}
    u.uPracticalSources={value:sources}
    u.uPracticalOptics={value:optics}
    u.uPracticalTiles={value:tiles}
    u.uPracticalAtlasSize={value:new T.Vector4(1/width,1/height,inner/width,inner/height)}
  }

  update(s){
    const {view,slots,lights,candidates}=this
    const u=view.u
    // View resets tick on context restoration. The old depth contents are lost.
    if(view.tick===0&&this.lastTick!==0){
      for(const slot of slots){
        if(slot.light)slot.light.slot=null
        slot.light=slot.cached=null
        slot.fade=0
      }
    }
    this.lastTick=view.tick
    const duskWeight=ramp(.012,.06,s.lamps)
    if(view.quality!==3||duskWeight<=0){
      u.uPracticalCount.value=0
      u.uPracticalAtlas.value=u.uShadow.value
      this.lastTime=null
      return
    }
    const now=performance.now()
    const step=this.lastTime===null?1/60:Math.min(.05,Math.max(.008,(now-this.lastTime)*.001))
    this.lastTime=now
    const eye=view.camera.position
    candidates.length=0
    for(const light of lights){
      const receiverHeight=light.y-(light.pole?2.65:1.45)
      light.distance=Math.hypot(light.x-eye.x,(receiverHeight-eye.y)*1.65,light.z-eye.z)
      light.wanted=false
      if(light.distance>=light.viewRange)continue
      // Keep nearby poles competitive against banks of small indoor fixtures.
      // The resident bonus creates hysteresis at the selection boundary.
      light.score=light.distance-(light.pole?5:light.fluorescent?2:0)-(light.slot?3:0)
      candidates.push(light)
    }
    candidates.sort((a,b)=>a.score-b.score||a.index-b.index)
    const count=Math.min(candidates.length,capacity)
    for(let i=0;i<count;i++)candidates[i].wanted=true

    for(const slot of slots){
      const light=slot.light
      if(!light)continue
      if(light.wanted){
        slot.fade=Math.min(1,slot.fade+step*3.5)
      }else{
        slot.fade=light.distance>=light.viewRange?0:Math.max(0,slot.fade-step*4.5)
        if(slot.fade===0){
          light.slot=null
          slot.light=null
        }
      }
    }
    // Reuse dormant tiles first. Limit uncached admissions to one depth pass per frame.
    for(const slot of slots){
      if(!slot.light&&slot.cached?.wanted&&!slot.cached.slot){
        slot.cached.slot=slot
        slot.light=slot.cached
      }
    }
    const vacant=slots.find(slot=>!slot.light)
    const next=candidates.find(light=>light.wanted&&!light.slot)
    if(vacant&&next){
      vacant.cached=null
      this.draw(vacant,next)
      vacant.light=vacant.cached=next
      next.slot=vacant
    }

    const sources=u.uPracticalSources.value,optics=u.uPracticalOptics.value,tiles=u.uPracticalTiles.value
    const size=u.uPracticalAtlasSize.value
    let active=0
    for(const slot of slots){
      const light=slot.light
      if(!light)continue
      const edge=1-ramp(light.viewRange-(light.pole?10:7),light.viewRange,light.distance)
      const weight=duskWeight*edge*ramp(0,1,slot.fade)
      if(weight<=0)continue
      const i=4*active++
      sources[i]=light.x;sources[i+1]=light.y;sources[i+2]=light.z;sources[i+3]=light.intensity
      optics[i]=light.invRangeSq;optics[i+1]=Number(light.fluorescent);optics[i+2]=weight;optics[i+3]=light.fluorescent?.215:.138
      tiles[i]=slot.viewport.x*size.x;tiles[i+1]=slot.viewport.y*size.y
      tiles[i+2]=light.projection;tiles[i+3]=light.depthScale
    }
    u.uPracticalAtlas.value=active?this.atlas.depthTexture:u.uShadow.value
    u.uPracticalCount.value=active
  }

  draw(slot,light){
    const {view,atlas,camera,visibility,staticObjects}=this
    const {r,scene}=view
    const previous=r.getRenderTarget(),face=r.getActiveCubeFace(),mip=r.getActiveMipmapLevel()
    const override=scene.overrideMaterial,autoClear=r.autoClear,background=scene.background
    camera.position.set(light.x,light.y,light.z)
    camera.fov=light.fov;camera.far=light.range
    camera.updateProjectionMatrix()
    atlas.viewport.copy(slot.viewport)
    atlas.scissor.copy(slot.rect)
    const children=scene.children
    for(let i=0;i<children.length;i++){
      const obj=children[i]
      visibility[i]=obj.visible
      obj.visible=staticObjects.has(obj)
    }
    try{
      r.autoClear=false
      scene.background=null
      scene.overrideMaterial=view.occluder
      r.setRenderTarget(atlas)
      // The override only samples the scene's cutout textures, so this FBO's
      // attached depth texture is never read while its tile is being written.
      r.clear(false,true,false)
      r.render(scene,camera)
    }finally{
      scene.overrideMaterial=override
      scene.background=background
      r.autoClear=autoClear
      for(let i=0;i<children.length;i++)children[i].visible=visibility[i]
      r.setRenderTarget(previous,face,mip)
    }
  }

  dispose(){
    this.view.u.uPracticalCount.value=0
    this.view.u.uPracticalAtlas.value=null
    this.atlas.dispose()
  }
}
