import * as T from 'three'

// Weather changes slowly relative to the camera. March a whole hemisphere in
// strips. Only finished radiance fields become visible, to reflections as well
// as the viewer. No screen-facing cloud billboards or longitude cuts.
const makeTarget=n=>new T.WebGLRenderTarget(n,n,{depthBuffer:false,stencilBuffer:false})
const resolve=`
  in vec2 vUV;
  uniform sampler2D uImage;
  out vec4 frag;
  void main(){
    vec2 px=1./vec2(textureSize(uImage,0));
    vec2 a=vec2(.827,.364)*px,b=vec2(-.364,.827)*px;
    vec4 center=textureLod(uImage,vUV,0.);
    vec4 near=(textureLod(uImage,vUV+a,0.)+textureLod(uImage,vUV-a,0.)+
               textureLod(uImage,vUV+b,0.)+textureLod(uImage,vUV-b,0.))*.25;
    vec4 wide=(textureLod(uImage,vUV+a*3.,0.)+textureLod(uImage,vUV-a*3.,0.)+
               textureLod(uImage,vUV+b*3.,0.)+textureLod(uImage,vUV-b*3.,0.))*.25;
    vec4 field=mix(center,near,.78);
    // Remove stochastic high frequencies, restore the larger density gradient.
    field+=clamp((field-wide)*.162,vec4(-.036),vec4(.036));
    frag=clamp(field,0.,1.);
  }
`
export class Dome {
  constructor(view,shader,makeShader){
    this.view=view
    this.shader=shader
    this.resolve=makeShader(resolve,'Cloud reconstruction')
    this.small=makeTarget(8);this.work=makeTarget(8)
    this.tiles=Array.from({length:3},()=>makeTarget(8))
    this.quality=-1
    this.lastTime=-1
    this.light=new T.Vector3()
  }
  configure(){
    const q=this.quality=this.view.quality
    const maxSize=this.view.r.capabilities.maxTextureSize
    this.size=Math.min(maxSize,[912,1536,2304,3072][q])
    this.count=[32,56,76,94][q]
    this.rows=[38,48,63,84][q]
    const initial=Math.min(maxSize,[512,737,964,1296][q])
    this.small.setSize(initial,initial)
    for(const t of [this.work,...this.tiles])t.setSize(this.size,this.size)
  }
  setConditions(s,steps){
    const u=this.view.u
    this.light.copy(s.sun)
    this.cover=s.cloud
    this.start=s.time
    u.uCloudTime.value=s.time
    u.uCoverage.value=s.cloud
    u.uCloudSun.value.set(s.sun.x,Math.max(.068,s.sun.y),s.sun.z).normalize()
    u.uCloudSteps.value=steps
  }
  publish(fraction){
    const u=this.view.u
    u.uCloudPrevious.value=this.last.texture
    u.uCloudNext.value=this.front.texture
    u.uWindDelta.value.set(this.lastTime-this.last.time,this.lastTime-this.front.time)
    u.uCloudBlend.value=this.last===this.small?Math.min(1,3*fraction):fraction
  }
  finish(target){
    this.view.u.uImage.value=this.work.texture
    this.view.pass(target,this.resolve)
    target.time=this.start
  }
  refresh(s,full=false){
    if(this.quality!==this.view.quality)this.configure()
    else if(!full&&this.small.width<=8){
      const initial=Math.min(this.view.r.capabilities.maxTextureSize,[512,737,964,1296][this.quality])
      this.small.setSize(initial,initial)
    }
    this.setConditions(s,full?this.count:[21,31,37,51][this.quality])
    const target=full?this.tiles[0]:this.small
    if(full){
      this.work.scissorTest=false
      this.view.pass(this.work,this.shader)
      this.finish(target)
    }else{
      this.view.pass(target,this.shader)
      target.time=this.start
    }
    this.last=this.front=target
    this.next=target===this.small?this.tiles[0]:this.tiles[1]
    this.part=0;this.lastTime=s.time
    this.publish(1)
  }
  update(s,init){
    if(init||this.quality!==this.view.quality||Math.abs(this.cover-s.cloud)>.56||this.light.dot(s.sun)<.82||s.time<this.lastTime){
      this.refresh(s)
      return
    }
    if(this.lastTime===s.time)return
    this.lastTime=s.time
    if(this.part===0)this.setConditions(s,this.count)
    const row=j=>Math.floor(this.size*j/this.rows)
    const y=row(this.part)
    this.work.scissor.set(0,y,this.size,row(this.part+1)-y)
    this.work.scissorTest=true
    this.view.pass(this.work,this.shader)
    this.part++
    if(this.part===this.rows){
      this.finish(this.next)
      this.last=this.front
      this.front=this.next
      this.next=this.tiles.find(t=>t!==this.front&&t!==this.last)
      if(this.last!==this.small&&this.front!==this.small&&this.small.width>8)this.small.setSize(8,8)
      this.part=0
    }
    this.publish(this.part/this.rows)
  }
  dispose(){
    this.small.dispose();this.work.dispose()
    for(const t of this.tiles)t.dispose()
    this.shader.dispose();this.resolve.dispose()
  }
}
