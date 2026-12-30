import workerCode from 'virtual:town-worker'
import {townMaps} from '../resources/town-light.js'
import {blockSize as size} from '../world/town.js'
import {createSupportSampler} from '../world/v3/support.js'
import {installLazySupport} from '../world/v3/support-lazy.js'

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
  constructor(seed,needRays=true,gen='v3'){
    this.seed=seed
    this.gen=gen==='legacy'?null:'v3'
    this.a=this.b=this.moves=0
    this.needRays=needRays
    this.requestId=0
    this.active=new Map()
    this.landmarks=[]
    this.roads=[]
    this.mapItems=[]
    this.trees=[]
    this.raysPending=false
    if(__WEB__){
      this.worker=new Worker(workerCode)
    }else{
      const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}))
      try{this.worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
    }
  }
  dispose(){
    if(!this.worker)return
    this.worker.onmessage=this.worker.onerror=this.worker.onmessageerror=null
    this.worker.terminate()
    this.worker=null
    this.busy=false
  }
  post(payload){
    if(!this.worker)return Promise.reject(Error('街区生成器已关闭'))
    const requestId=++this.requestId
    this.busy=true
    return new Promise((resolve,reject)=>{
      const cleanup=()=>{
        this.busy=false
        if(this.worker)this.worker.onmessage=this.worker.onerror=this.worker.onmessageerror=null
      }
      this.worker.onerror=e=>{cleanup();reject(Error(e?.message||'街区生成失败'))}
      this.worker.onmessageerror=()=>{cleanup();reject(Error('街区数据传输失败'))}
      this.worker.onmessage=({data})=>{
        cleanup()
        if(!data||data.error)reject(Error(data?.error||'街区生成失败'))
        else if(data.requestId!==requestId||data.seed!==this.seed||(data.gen??null)!==this.gen||
          (payload.a!==undefined&&data.a!==payload.a)||(payload.b!==undefined&&data.b!==payload.b)){
          reject(Error(`Mismatched town worker response (req ${data.requestId}/${requestId})`))
        }else resolve(data)
      }
      this.worker.postMessage({...payload,requestId})
    })
  }
  request(a,b){
    return this.post({kind:'build',seed:this.seed,gen:this.gen,a,b,resident:[...this.active.keys()],horizon:this.horizon,needRays:this.needRays,exactSupportOnly:this.gen==='v3'})
  }
  requestRays(view){
    if(!this.raysPending||this.busy||!this.worker)return
    const a=this.a,b=this.b
    this.post({kind:'rays',seed:this.seed,gen:this.gen,a,b}).then(result=>{
      if(result.seed===this.seed&&(result.gen??null)===this.gen&&result.a===this.a&&result.b===this.b){
        this.raysPending=false
        view.setRays(result.rays)
      }
    },error=>{this.error=error})
  }
  accept(data){
    if(data.seed!==this.seed||(data.gen??null)!==this.gen){
      throw Error(`Stale or mismatched town stream response (${data.seed}/${data.gen})`)
    }
    const next=new Map()
    data.surfaces=[]
    data.meshes=[]
    for(const block of data.blocks){
      const {key,x,z}=block
      const tile=block.tile??this.active.get(key)
      if(!tile)throw Error('Missing town block '+key)
      if(block.tile)installLazySupport(tile)
      block.tile=tile
      next.set(key,tile)
      if(tile.support)data.surfaces.push(createSupportSampler(tile.support,x,z))
      else if(tile.heights)data.surfaces.push(footing(x,z,tile.heights))
    }
    this.active=next
    this.a=data.a;this.b=data.b
    if(data.horizon)this.horizon={x:data.horizon.x,z:data.horizon.z}
    this.landmarks=data.landmarks??[]
    this.roads=data.roads??[]
    this.mapItems=data.mapItems??[]
    this.trees=data.trees??[]
    this.raysPending=!!data.raysPending
    return data
  }
  async start(){
    return this.accept(await this.request(0,0))
  }
  depart(stop){
    this.home=false
    this.destination=stop
    this.ready=null
  }
  arrive(walker,view){
    const stop=this.destination
    this.destination=null
    this.home=false
    if(stop?.yaw!=null){
      const fy=walker.floor(stop.x,stop.z,Infinity)
      if(Number.isFinite(fy)){
        const [rx,ry,rz]=walker.resolve(stop.x,stop.z,fy)
        if(Number.isFinite(ry)){
          walker.stop();walker.flying=false
          walker.x=rx;walker.z=rz
          walker.yaw=stop.yaw;walker.pitch=stop.pitch
          walker.floorY=ry
          walker.y=walker.floorY+1.58
        }else if(this.landmarks.length){
          walker.go(0)
        }else{
          walker.stop();walker.flying=false
        }
      }else if(this.landmarks.length){
        walker.go(0)
      }else{
        walker.stop();walker.flying=false
      }
    }else if(this.landmarks.length){
      walker.go(0)
    }else{
      walker.stop();walker.flying=false
    }
    view?.resetHistory()
  }
  update(walker,view){
    if(this.error)throw this.error
    this.needRays=view.reflect&&view.quality>0
    if(this.busy)return false
    // Hysteresis prevents a rebase loop while standing near a seam.
    // Leave 50 m of walkable space in reserve even at the switch point.
    const crossing=Math.max(Math.abs(walker.x),Math.abs(walker.z))>=21
    const delta=(t,v)=>Math.abs(t)>(crossing?16:t*v>0?10:20)?Math.sign(t):0
    const target=this.home?{a:0,b:0}:this.destination
    const a=target?.a??this.a+delta(walker.x,walker.vx)
    const b=target?.b??this.b+delta(walker.z,walker.vz)
    if(this.a===a&&this.b===b){
      if(target){this.arrive(walker,view);walker.update(0,view.camera)}
      else if(this.needRays&&this.raysPending)this.requestRays(view)
      return false
    }
    if(!target&&!crossing&&this.needRays&&this.raysPending){
      this.requestRays(view)
      return false
    }
    const ready=this.ready
    if(!ready||ready.a!==a||ready.b!==b||(this.needRays&&ready.raysPending)){
      this.ready=null
      this.request(a,b).then(result=>{
        if(result.requestId===this.requestId)this.ready=result
      },error=>{this.error=error})
      return false
    }
    if(!target&&!crossing)return false
    const dx=(a-this.a)*size,dz=(b-this.b)*size
    this.ready=null
    const data=this.accept(ready)
    walker.setWorld(data)
    view.replaceTown(data,townMaps(data.fields),target?null:[dx,dz])
    if(target){
      this.arrive(walker,view)
      walker.update(0,view.camera)
    }else{
      walker.rebase(dx,dz,view.camera)
    }
    this.moves++
    return true
  }
}
