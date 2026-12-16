import workerCode from 'virtual:town-worker'
import {townMaps} from '../resources/town-light.js'
import {blockSize as size} from '../world/town.js'
import {refreshTown} from '../world/neighborhood.js'

function footing(x,z,heights){
  const step=Math.round(Math.sqrt(heights.length)),scale=step/size
  const left=x-size/2,back=z-size/2
  return (u,v)=>{
    const i=Math.floor((u-left)*scale),j=Math.floor((v-back)*scale)
    return i>=0&&j>=0&&i<step&&j<step?heights[j*step+i]*.001:null
  }
}

// One active window and at most one speculative request. A late result can
// never replace a newer position or send a walker into proxy geometry.
export class TownStream{
  constructor(seed){
    this.seed=seed
    this.a=this.b=this.moves=0
    this.active=new Map()
    const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}))
    try{this.worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
  }
  request(a,b){
    this.busy=true
    return new Promise((resolve,reject)=>{
      this.worker.onerror=e=>reject(Error(e.message||'街区生成失败'))
      this.worker.onmessage=({data})=>{
        this.busy=false
        this.worker.onmessage=this.worker.onerror=null
        if(data.error)reject(Error(data.error))
        else resolve(data)
      }
      this.worker.postMessage({seed:this.seed,a,b,resident:[...this.active.keys()]})
    })
  }
  accept(data){
    const next=new Map()
    data.surfaces=[]
    data.meshes=[]
    for(const block of data.blocks){
      const {key,x,z}=block
      const tile=block.tile??this.active.get(key)
      if(!tile)throw Error('Missing town block '+key)
      block.tile=tile
      next.set(key,tile)
      if(tile.heights)data.surfaces.push(footing(x,z,tile.heights))
    }
    this.active=next
    this.a=data.a;this.b=data.b
    return data
  }
  async start(){
    return this.accept(await this.request(0,0))
  }
  depart(stop){
    this.home=false
    this.destination=stop
  }
  arrive(walker){
    const stop=this.destination
    this.destination=null
    this.home=false
    walker.go(0)
    if(stop?.yaw!=null){
      walker.x=stop.x;walker.z=stop.z
      walker.yaw=stop.yaw;walker.pitch=stop.pitch
      walker.floorY=walker.floor(stop.x,stop.z,.35)
      walker.y=walker.floorY+1.58
    }
  }
  update(walker,view){
    if(this.error)throw this.error
    if(this.busy)return false
    // Hysteresis prevents a rebase loop while standing near a seam.
    // Leave 50 m of walkable space in reserve even at the switch point.
    const crossing=Math.max(Math.abs(walker.x),Math.abs(walker.z))>=21
    const delta=(t,v)=>Math.abs(t)>(crossing?16:t*v>0?10:20)?Math.sign(t):0
    const target=this.home?{a:0,b:0}:this.destination
    const a=target?.a??this.a+delta(walker.x,walker.vx)
    const b=target?.b??this.b+delta(walker.z,walker.vz)
    if(this.a===a&&this.b===b){
      if(target){this.arrive(walker);walker.update(0,view.camera)}
      return false
    }
    const ready=this.ready
    if(!ready||ready.a!==a||ready.b!==b){
      this.ready=null
      this.request(a,b).then(result=>{this.ready=result},error=>{this.error=error})
      return false
    }
    if(!target&&!crossing)return false
    const dx=(a-this.a)*size,dz=(b-this.b)*size
    this.ready=null
    const data=this.accept(ready)
    refreshTown(a,b)
    walker.setWorld(data)
    view.replaceTown(data,townMaps(data.fields))
    if(target)this.arrive(walker)
    else{walker.x-=dx;walker.z-=dz}
    walker.update(0,view.camera)
    this.moves++
    return true
  }
}
