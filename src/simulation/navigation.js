import {clamp} from './atmosphere.js'

import {landmarks,edge} from '../world/neighborhood.js'
export {landmarks}

export const WALKER_EYE=1.58,WALKER_RADIUS=.26
export const collisionGridKey=(x,z)=>Math.floor(x/6)*4096+Math.floor(z/6)
const EYE=WALKER_EYE,RADIUS=WALKER_RADIUS,grid=collisionGridKey
function spatialIndex(list,level){
  const index=new Map()
  for(const item of list){
    const [x,,z,w]=item
    const radius=Math.hypot(w,item[level?4:5])+.54
    for(let a=Math.floor((x-radius)/6);a<=Math.floor((x+radius)/6);a++)for(let b=Math.floor((z-radius)/6);b<=Math.floor((z+radius)/6);b++){
      const key=a*4096+b
      if(!index.has(key))index.set(key,[])
      index.get(key).push(item)
    }
  }
  return index
}
export class Walker{
  constructor(world){
    this.speed=0;this.phase=0;this.keys=new Set();this.stick=[0,0]
    this.landmarks=landmarks
    this.setWorld(world)
    this.go(0)
  }
  setWorld({collision,levels,surfaces=[],travelLimit=edge,landmarks:stops}){
    this.limit=travelLimit
    this.surfaces=surfaces
    if(stops)this.landmarks=stops
    // A platform above stepping height also has an underside. Without this,
    // it would be possible to enter the concrete slab from the side.
    const slabs=levels.filter(p=>p[1]>.345&&!p[7]).map(([x,y,z,w,d,c,s])=>[x,y-.251,z,w,.091,d,c,s])
    this.walls=spatialIndex([...collision,...slabs],false);this.floors=spatialIndex(levels,true)
  }
  floor(x,z,cap){
    let floor=-Infinity,covered=false
    for(const sample of this.surfaces){
      const y=sample(x,z)
      if(y!=null){
        covered=true
        if(y<=cap)floor=Math.max(floor,y)
      }
    }
    if(!covered&&floor===-Infinity)floor=0
    for(const [a,y,b,w,d,c,s,rise] of this.floors.get(grid(x,z))||[]){
      const xx=c*(x-a)-s*(z-b),zz=s*(x-a)+c*(z-b)
      if(Math.abs(xx)>w+.001||Math.abs(zz)>d+.001)continue
      const h=y+zz*rise/(2*d)
      if(h>floor&&h<=cap)floor=h
    }
    return floor
  }
  resolve(x,z,feet){
    let y=this.floor(x,z,feet+.345)
    const refY=y===-Infinity?feet:y
    for(let k=0;k<4;k++){
      let moved=false
      for(const [a,h,b,w,half,d,c,s] of this.walls.get(grid(x,z))||[]){
        if(h-half>refY+1.723||h+half<refY+.186)continue
        const xx=c*(x-a)-s*(z-b),zz=s*(x-a)+c*(z-b)
        if(Math.abs(xx)>=w+RADIUS||Math.abs(zz)>=d+RADIUS)continue
        let dx=xx-clamp(xx,-w,w),dz=zz-clamp(zz,-d,d)
        const len=Math.sqrt(dx*dx+dz*dz)
        if(len>=RADIUS)continue
        if(len<.000001){
          if(w-Math.abs(xx)<d-Math.abs(zz))dx=(xx>=0?1:-1)*(w+RADIUS)-xx
          else dz=(zz>=0?1:-1)*(d+RADIUS)-zz
        }else{
          dx*=RADIUS/len-1;dz*=RADIUS/len-1
        }
        x+=dx*c+dz*s;z+=dz*c-dx*s
        moved=true
      }
      if(!moved)break
      y=this.floor(x,z,feet+.345)
    }
    return [clamp(x,-this.limit,this.limit),y,clamp(z,-this.limit,this.limit)]
  }
  stop(){
    this.keys.clear();this.stick=[0,0]
    this.vx=0;this.vz=0;this.vy=0;this.speed=0
  }
  rebase(dx,dz,camera){
    this.x-=dx;this.z-=dz
    const bob=this.flying?0:.018*Math.min(1,this.speed/2.75)*Math.sin(2*this.phase)
    camera.position.set(this.x,this.y+bob,this.z)
    camera.rotation.set(this.pitch,this.yaw,0,'YXZ')
  }
  go(i){
    const stop=this.landmarks[i]
    this.stop();this.flying=false
    if(!stop){this.x=0;this.z=0;this.floorY=0;this.y=EYE;this.yaw=0;this.pitch=0;return}
    const [,p,t]=stop
    this.x=p[0];this.z=p[2]
    let y=this.floor(this.x,this.z,p[1]-EYE+.24)
    if(y===-Infinity)y=this.floor(this.x,this.z,Infinity)
    this.floorY=y===-Infinity?0:y
    this.y=this.floorY+EYE
    const dx=t[0]-p[0],dz=t[2]-p[2]
    this.yaw=Math.atan2(-dx,-dz)
    this.pitch=Math.atan2(t[1]-p[1],Math.hypot(dx,dz))
  }
  turn(dx,dy){
    this.yaw-=dx
    this.pitch=clamp(this.pitch-dy,-1.514,1.514)
  }
  fly(){
    this.stop()
    if(this.flying){
      // Keep the nearest free spot when coming down from above a railing or a building.
      const cap=Math.max(this.y-EYE+.5,.5)
      for(let j=0;j<48;j++){
        const r=j*.32,steps=Math.max(1,Math.ceil(2*Math.PI*j))
        for(let i=0;i<steps;i++){
          const theta=2*Math.PI*i/steps
          const x=this.x+r*Math.cos(theta),z=this.z+r*Math.sin(theta)
          const y=this.floor(x,z,cap)
          if(y===-Infinity)continue
          const [a,b,c]=this.resolve(x,z,y)
          if(b===-Infinity||Math.hypot(a-x,c-z)>.065)continue
          this.x=a;this.z=c;this.floorY=b;this.y=b+EYE
          this.flying=false
          return
        }
      }
      this.go(0)
    }else this.flying=true
  }
  get indoor(){
    // A broad collision volume directly overhead is a roof or passage slab.
    // The test follows the actual rotated geometry and also works while flying.
    const {x,y,z}=this, feet=y-EYE
    for(const [a,h,b,w,half,d,c,s] of this.walls.get(grid(x,z))||[]){
      const underside=h-half
      if(underside<feet+1.8||underside>feet+5.2||w<.7||d<.7)continue
      const xx=c*(x-a)-s*(z-b),zz=s*(x-a)+c*(z-b)
      if(Math.abs(xx)<=w&&Math.abs(zz)<=d)return .95
    }
    return 0
  }
  update(dt,camera){
    const key=(...codes)=>codes.some(code=>this.keys.has(code))?1:0
    const fly=this.flying,boost=key('ShiftLeft','ShiftRight')
    const speed=fly?(boost?15:6.8):(boost?6.1:2.91)
    let fwd=key('KeyW','ArrowUp')-key('KeyS','ArrowDown')-this.stick[1]
    let side=key('KeyD')-key('KeyA')+this.stick[0]
    const ascend=key('KeyE','Space')-key('KeyQ','ControlLeft')
    const scale=speed/Math.max(1,Math.hypot(fwd,side))
    const s=Math.sin(this.yaw),c=Math.cos(this.yaw)
    const ease=1-Math.exp(-dt*15)
    this.turn((key('ArrowRight')-key('ArrowLeft'))*dt*1.676,(key('PageDown')-key('PageUp'))*dt*1.29)
    this.vx+=((c*side-s*fwd)*scale-this.vx)*ease
    this.vz+=((-s*side-c*fwd)*scale-this.vz)*ease
    const startX=this.x,startZ=this.z
    if(fly){
      this.vy+=(ascend*speed*.712-this.vy)*ease
      this.x=clamp(this.x+this.vx*dt,-this.limit,this.limit)
      this.z=clamp(this.z+this.vz*dt,-this.limit,this.limit)
      this.y=clamp(this.y+this.vy*dt,.44,57)
    }else{
      const n=Math.max(1,Math.ceil(Math.hypot(this.vx,this.vz)*dt/.092))
      for(let i=0;i<n;i++){
        const [x,y,z]=this.resolve(this.x+this.vx*dt/n,this.z+this.vz*dt/n,this.floorY)
        if(y>=this.floorY-.44){
          this.x=x;this.z=z;this.floorY=y
        }
      }
      this.y+=(this.floorY+EYE-this.y)*(1-Math.exp(-dt*16.2))
    }
    const travel=Math.hypot(this.x-startX,this.z-startZ)
    this.speed=Math.min(speed,travel/Math.max(.0001,dt))
    this.phase+=Math.min(travel,.37)*3.676
    const bob=fly?0:.018*Math.min(1,this.speed/2.75)*Math.sin(2*this.phase)
    camera.position.set(this.x,this.y+bob,this.z)
    camera.rotation.set(this.pitch,this.yaw,0,'YXZ')
  }
}
