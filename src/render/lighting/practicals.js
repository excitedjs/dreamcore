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
    this.size=Math.min(896,Math.floor(view.r.capabilities.maxTextureSize/columns))
    this.inner=this.size-2*padding
    this.width=this.size*columns;this.height=this.size*rows
    this.atlas=null
    this.slots=Array.from({length:capacity},(_,i)=>{
      const x=this.size*(i%columns),y=this.size*Math.floor(i/columns)
      return {light:null,cached:null,fade:0,
        rect:new T.Vector4(x,y,this.size,this.size),viewport:new T.Vector4(x+padding,y+padding,this.inner,this.inner)}
    })
    this.camera=new T.PerspectiveCamera(139,1,near,16)
    this.camera.up.set(0,0,-1)
    this.camera.lookAt(0,-1,0)
    this.camera.layers.enable(1)
    this.visibility=[]
    this.candidates=[]
    this.lastTime=null
    this.lastTick=-1
    this.lights=[]
    const u=view.u
    const setUniform=(name,val)=>{if(u[name])u[name].value=val;else u[name]={value:val}}
    setUniform('uPracticalAtlas',null)
    setUniform('uPracticalCount',0)
    setUniform('uPracticalSources',new Float32Array(capacity*4))
    setUniform('uPracticalOptics',new Float32Array(capacity*4))
    setUniform('uPracticalTiles',new Float32Array(capacity*4))
    setUniform('uPracticalAtlasSize',new T.Vector4(1/this.width,1/this.height,this.inner/this.width,this.inner/this.height))
    this.replaceLights(data,null)
  }

  ensureAtlas(){
    if(this.atlas)return this.atlas
    const depth=new T.DepthTexture(this.width,this.height,T.UnsignedIntType)
    depth.format=T.DepthFormat
    depth.minFilter=depth.magFilter=T.NearestFilter
    this.atlas=new T.WebGLRenderTarget(this.width,this.height,{
      format:T.RedFormat,depthBuffer:true,stencilBuffer:false,depthTexture:depth
    })
    this.atlas.scissorTest=true
    return this.atlas
  }

  replaceLights(data,shift=null){
    this.staticObjects=new Set(this.view.static)
    const previous=shift?this.slots.map(slot=>({slot,light:slot.light,cached:slot.cached,fade:slot.fade})):null
    for(const slot of this.slots){
      if(slot.light)slot.light.slot=null
      slot.light=slot.cached=null
      slot.fade=0
    }
    this.lights=[]
    for(const [x,y,z,power,kind] of data.lights){
      if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||!Number.isFinite(power)||power<=0)continue
      const fluorescent=kind===1
      // Street and utility poles have the two strongest sodium settings in the scene.
      const pole=!fluorescent&&power>=2.15&&y>=4.3
      const fov=fluorescent?149:139
      const range=pole?16:fluorescent?9.5:Math.min(13,8+power*2)
      const index=this.lights.length
      this.lights.push({index,x,y,z,power,kind:kind??0,pole,fluorescent,fov,range,
        intensity:power*(pole?3.2:fluorescent?2.4:2.25),
        viewRange:pole?31:fluorescent?20:19,
        invRangeSq:1/(range*range),projection:.5/Math.tan(fov*Math.PI/360),
        depthScale:range*near/(range-near),slot:null,distance:Infinity,score:Infinity,wanted:false})
    }
    if(previous&&this.atlas){
      const [dx,dz]=shift
      const match=old=>old?this.lights.find(l=>
        l.kind===old.kind&&Math.abs(l.power-old.power)<1e-3&&
        Math.abs(l.x-(old.x-dx))<.02&&Math.abs(l.y-old.y)<.02&&Math.abs(l.z-(old.z-dz))<.02):null
      for(const {slot,light,cached,fade} of previous){
        const kept=match(light),keptCached=cached===light?kept:match(cached)
        if(kept&&!kept.slot){slot.light=kept;kept.slot=slot;slot.fade=fade}
        if(keptCached)slot.cached=keptCached
      }
    }
  }

  update(s,eye=this.view.camera.position){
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
    const atlas=this.ensureAtlas()
    const now=performance.now()
    const step=this.lastTime===null?1/60:Math.min(.05,Math.max(.008,(now-this.lastTime)*.001))
    this.lastTime=now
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
    u.uPracticalAtlas.value=active?atlas.depthTexture:u.uShadow.value
    u.uPracticalCount.value=active
  }

  draw(slot,light){
    const {view,camera,visibility,staticObjects}=this
    const atlas=this.ensureAtlas()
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
      // Base visibility was last selected for a different camera. Select it
      // again for this light, then restore every object's prior state below.
      camera.updateMatrixWorld()
      if(view.cullBases){
        view.cullBases(camera)
        for(const obj of children)if(!staticObjects.has(obj))obj.visible=false
      }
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
    if(this.atlas){
      this.atlas.depthTexture?.dispose()
      this.atlas.dispose()
      this.atlas=null
    }
  }
}
