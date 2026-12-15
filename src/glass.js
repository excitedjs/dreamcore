import * as T from 'three'
import {stride} from './geometry.js'

const v3=()=>new T.Vector3()
const V4=()=>new T.Vector4()
const rect=()=>[1,1,0,0]
const ramp=(x,a,b)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
// Batches share one plane if their glass lies in the same masonry reveal. The
// apparent size of visible panes determines which planes get a camera.
function survey(meshes){
  const groups=new Map()
  for(const {data:p} of meshes){
    for(let j=0;j<p.length;j+=stride){
      if(p[j+12]!==1||p[j+14]>=0||p[j+15]>=0)continue
      const n=new T.Vector3(p[j+3],p[j+4],p[j+5])
      if(Math.abs(n.y)>.001||Math.max(Math.abs(n.x),Math.abs(n.z))<.999)continue
      const a=new T.Vector3().fromArray(p,j)
      const b=new T.Vector3().fromArray(p,j+stride*2)
      const center=a.clone().lerp(b,.5)
      if(Math.abs(center.x)>80||Math.abs(center.z)>80)continue
      const d=-center.dot(n)
      const id=Math.round(n.x)+','+Math.round(n.z)+','+Math.round(d*4)
      let group=groups.get(id)
      if(!group){
        group={n,d,panes:[],plane:new T.Vector4(n.x,n.y,n.z,d)}
        groups.set(id,group)
      }
      group.panes.push({center,corners:[a,b,v3().set(a.x,b.y,a.z),v3().set(b.x,a.y,b.z)]})
    }
  }
  return [...groups.values()]
}

export class PaneCameras {
  constructor(view,meshes){
    this.view=view
    this.groups=survey(meshes)
    this.VP=new T.Matrix4()
    this.camera=view.camera.clone()
    this.forward=v3()
    this.atlas=new T.WebGLRenderTarget(4,8,{depthBuffer:true,stencilBuffer:false})
    this.slots=[0,1].map(i=>({
      target:this.atlas,
      plane:view.u[i===0?'uPaneA':'uPaneB'],
      index:i,tick:-1,old:null
    }))
  }
  size(w,h,q){
    const ratio=Math.min([.01,.393,.596,.78][q],this.view.r.capabilities.maxTextureSize/(2*h))
    this.atlas.setSize(Math.max(4,Math.round(w*ratio)),Math.max(4,Math.round(h*ratio))*2)
    for(const slot of this.slots){
      slot.tick=-1;slot.old=null
    }
  }
  candidates(){
    const cam=this.view.camera,eye=cam.position
    cam.updateMatrixWorld()
    const vp=this.VP.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    const clip=V4()
    const result=[]
    for(const group of this.groups){
      const {d,n,panes}=group
      const facing=eye.dot(n)+d
      if(facing<.065||facing>28)continue
      const bounds=rect()
      let area=0
      for(const pane of panes){
        const distance=pane.center.distanceToSquared(eye)
        if(distance>33*33)continue
        let x0=1,y0=1,x1=0,y1=0,visible=false
        for(const p of pane.corners){
          clip.set(p.x,p.y,p.z,1).applyMatrix4(vp)
          if(clip.w>.02)visible=true
          const x=.5+.5*clip.x/Math.max(.02,clip.w),y=.5+.5*clip.y/Math.max(.02,clip.w)
          x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
        }
        if(!visible||x1<=0||x0>=1||y1<=0||y0>=1)continue
        x0=Math.max(0,x0);x1=Math.min(1,x1);y0=Math.max(0,y0);y1=Math.min(1,y1)
        area+=(x1-x0)*(y1-y0)*(1-ramp(distance,19*19,33*33))
        bounds[0]=Math.min(x0,bounds[0]);bounds[1]=Math.min(y0,bounds[1])
        bounds[2]=Math.max(x1,bounds[2]);bounds[3]=Math.max(y1,bounds[3])
      }
      if(area<.004)continue
      group.area=area;group.bounds=bounds
      group.score=area*(this.slots.some(s=>s.old===group)?1.31:1)
      result.push(group)
    }
    return result.sort((a,b)=>b.score-a.score)
  }
  render(stationary){
    const view=this.view, cam=view.camera,u=view.u,quality=view.quality
    // Avoid a framebuffer feedback loop, even in shader branches not taken.
    u.uGlass.value=u.uContact.value
    for(const s of this.slots)s.plane.value.set(0,0,0,0)
    u.uPaneBlend.value.set(0,0)
    if(!quality||!view.reflect)return
    const groups=this.candidates()
    const count=Math.min(groups.length,quality,2)
    const m=this.camera
    for(let i=0;i<count;i++){
      const group=groups[i],slot=this.slots[i]
      const {n,d,bounds,plane}=group, {target}=slot
      slot.plane.value.copy(plane)
      u.uPaneBlend.value.setComponent(i,ramp(group.area,.004,.032))
      if(stationary&&slot.old===group&&slot.tick>=0&&view.tick-slot.tick<(quality===1?5:3))continue
      slot.old=group;slot.tick=view.tick
      m.copy(cam)
      m.position.addScaledVector(n,-2*(cam.position.dot(n)+d))
      cam.getWorldDirection(this.forward).reflect(n)
      m.lookAt(this.forward.add(m.position))
      // The reflected camera has opposite handedness, keep the original
      // horizontal coordinate for a one-to-one lookup through the pane.
      m.projectionMatrix.elements[0]*=-1
      m.projectionMatrixInverse.copy(m.projectionMatrix).invert()
      const x=Math.floor(Math.max(0,bounds[0]-.017)*target.width)
      const height=target.height/2
      const y=Math.floor(Math.max(0,bounds[1]-.017)*height)
      const w=Math.ceil(Math.min(1,bounds[2]+.017)*target.width)-x
      const h=Math.ceil(Math.min(1,bounds[3]+.017)*height)-y
      target.viewport.set(0,i*height,target.width,height)
      target.scissor.set(x,y+i*height,w,h);target.scissorTest=true
      u.uWindowClip.value.copy(plane)
      for(const obj of view.static){
        const sphere=obj.geometry.boundingSphere
        obj.visible=sphere.center.dot(n)+d+sphere.radius>0&&(!obj.range||
          (quality>1&&cam.position.distanceToSquared(sphere.center)<(15+sphere.radius)**2))
      }
      view.motion.rain.visible=false;view.motion.dust.visible=false
      view.cameraPass(m,target,2)
    }
    if(count)u.uGlass.value=this.atlas.texture
    for(const o of view.static)if(!o.range)o.visible=true
  }
}
