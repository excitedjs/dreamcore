import {addresses,blockSize,buildLandmarks,farRing,mapDescriptor,nearRing,townBlock} from './town.js'
import {makeWorld} from './create-world.js'
import {blockProxy} from './block-proxy.js'
import {prepareBlockMesh} from '../render/geometry-pages.js'
import {townFields} from '../resources/town-light.js'
import {rayPrimitives} from '../render/reflections/rayworld.js'
import {buildRayTree,MAX_PRIMITIVES} from '../render/reflections/raytree.js'

const side=blockSize*8,half=blockSize/2
// Replace generator closures with a 12.5 cm grid for footsteps. Keep heights
// in millimetres. Exact mesh contacts for props are solved before this step.
function terrain(surfaces){
  const heights=new Int16Array(side*side)
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=(i+.5)/8-half,z=(j+.5)/8-half
    for(const surface of surfaces){
      const h=surface(x,z)
      if(h!=null){heights[j*side+i]=Math.round(h*1000);break}
    }
  }
  return heights
}

function meshBlock(seed,{i,j,full}){
  const {plan,roads,lots,name}=townBlock(seed,i,j)
  if(!full)return {tile:{meshes:blockProxy(plan).meshes}}
  const world=makeWorld(plan,plan,{diagnostics:false})
  const {meshes,collision,levels,lights,contacts,clocks}=world
  const tile={meshes,heights:terrain(world.surfaces)}
  const {words,bounds,count}=rayPrimitives(world,16384)
  const rays={words:words.slice(0,count*16),bounds:bounds.slice(0,count*6),count}
  const mapItems=[],trees=[],canopies=[]
  for(const p of plan){
    const item=mapDescriptor(p)
    if(item)mapItems.push(item)
    if(p.type==='tree'){
      trees.push([p.x,p.z])
      canopies.push([p.x,(p.y??0)+(p.height??7),p.z,p.width??.7,p.y??0])
    }
  }
  return {tile,collision,levels,lights,contacts,clocks,canopies,rays,roads,lot:lots[0],name,mapItems,trees}
}

// BVH inputs stay in block space in the worker. Translate just the first
// corner and AABB. All other packed words are directions or material data.
function reflections(parts){
  let count=0
  for(const part of parts){
    if(count+part.rays.count>MAX_PRIMITIVES)break
    count+=part.rays.count
  }
  if(!count)return null
  const words=new Uint32Array(count*16),v=new Float32Array(words.buffer),bounds=new Float32Array(count*6)
  let offset=0
  for(const {rays,x,z} of parts){
    if(offset===count)break
    words.set(rays.words,offset*16);bounds.set(rays.bounds,offset*6)
    for(let i=offset;i<offset+rays.count;i++){
      v[16*i]+=x;v[16*i+2]+=z
      bounds[6*i]+=x;bounds[6*i+2]+=z;bounds[6*i+3]+=x;bounds[6*i+5]+=z
    }
    offset+=rays.count
  }
  return buildRayTree(words,bounds,count)
}

const MAX_CACHE=28

export class WindowBuilder{
  constructor(seed){
    this.seed=seed
    this.cache=new Map()
  }
  touch(key,data){
    this.cache.delete(key)
    this.cache.set(key,data)
    while(this.cache.size>MAX_CACHE)this.cache.delete(this.cache.keys().next().value)
  }
  build(a,b,resident,{needRays=true}={}){
    const blocks=[],parts=[],known=new Set(resident)
    const metadata={collision:[],levels:[],lights:[],clocks:[],contacts:[],canopies:[]}
    const roads=[],mapItems=[],trees=[],entries=[]
    const transfers=[]
    for(const address of addresses(a,b,farRing)){
      const {x,z,key,full}=address
      let data=this.cache.get(key),tile=null
      if(!known.has(key)||full&&!data){
        const generated=meshBlock(this.seed,address)
        tile=generated.tile
        delete generated.tile
        data=generated
        for(const mesh of tile.meshes){
          prepareBlockMesh(mesh,transfers)
          transfers.push(mesh.data.buffer,mesh.index.buffer)
        }
        if(full)transfers.push(tile.heights.buffer)
      }
      blocks.push({key,x,z,tile})
      if(!full)continue
      this.touch(key,data)
      for(const field in metadata)for(const [u,y,v,...tail] of data[field]){
        metadata[field].push([x+u,y,z+v,...tail])
      }
      for(const r of data.roads)roads.push({...r,x:x+r.x,z:z+r.z})
      for(const item of data.mapItems)mapItems.push({...item,x:x+item.x,z:z+item.z})
      for(const [tx,tz] of data.trees)trees.push([x+tx,z+tz])
      entries.push({lot:data.lot,name:data.name,x,z})
      parts.push({rays:data.rays,x,z})
    }
    const landmarks=buildLandmarks(entries,this.seed,a,b)
    // Build a fast 1 m terrain elevation lookup for accurate elevated-terrace contact AO.
    const ground=new Float32Array(164*164)
    for(const {lot,x,z} of entries){
      const elev=lot.elev??0
      if(!elev)continue
      const x0=Math.max(0,Math.floor(x-18+82)), x1=Math.min(164,Math.ceil(x+18+82))
      const z0=Math.max(0,Math.floor(z-18+82)), z1=Math.min(164,Math.ceil(z+18+82))
      for(let gz=z0;gz<z1;gz++)for(let gx=x0;gx<x1;gx++)ground[gx+gz*164]=elev
    }
    const fields=townFields({...metadata,ground})
    for(const values of Object.values(fields))transfers.push(values.buffer)
    const rays=needRays?reflections(parts.sort((p,q)=>p.x*p.x+p.z*p.z-q.x*q.x-q.z*q.z)):null
    if(rays)transfers.push(rays.data.buffer)
    const message={seed:this.seed,a,b,blocks,fields,rays,raysPending:!needRays,
      landmarks,roads,mapItems,trees,...metadata,travelLimit:nearRing*blockSize-2}
    return {message,transfers}
  }
  buildRays(a,b){
    const parts=[]
    for(const address of addresses(a,b,nearRing)){
      const {x,z,key}=address
      let data=this.cache.get(key)
      if(!data){
        const generated=meshBlock(this.seed,address)
        delete generated.tile
        data=generated
        this.touch(key,data)
      }
      parts.push({rays:data.rays,x,z})
    }
    const rays=reflections(parts.sort((p,q)=>p.x*p.x+p.z*p.z-q.x*q.x-q.z*q.z))
    const transfers=rays?[rays.data.buffer]:[]
    return {message:{kind:'rays',seed:this.seed,a,b,rays},transfers}
  }
}
