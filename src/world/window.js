import {addresses,blockSize,farRing,nearRing,townBlock} from './town.js'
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
  const {plan}=townBlock(seed,i,j)
  if(!full)return {tile:{meshes:blockProxy(plan).meshes}}
  const world=makeWorld(plan)
  const {meshes,collision,levels,lights,contacts,clocks}=world
  const tile={meshes,heights:terrain(world.surfaces)}
  const {words,bounds,count}=rayPrimitives(world,16384)
  const rays={words:words.slice(0,count*16),bounds:bounds.slice(0,count*6),count}
  return {tile,collision,levels,lights,contacts,clocks,rays}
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

export class WindowBuilder{
  constructor(seed){
    this.seed=seed
    this.cache=new Map()
  }
  build(a,b,resident){
    const blocks=[],parts=[],keep=new Map(),known=new Set(resident)
    const metadata={collision:[],levels:[],lights:[],clocks:[],contacts:[]}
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
      keep.set(key,data)
      for(const field in metadata)for(const [u,y,v,...tail] of data[field]){
        metadata[field].push([x+u,y,z+v,...tail])
      }
      parts.push({rays:data.rays,x,z})
    }
    this.cache=keep
    const fields=townFields(metadata)
    for(const values of Object.values(fields))transfers.push(values.buffer)
    const rays=reflections(parts.sort((a,b)=>a.x*a.x+a.z*a.z-b.x*b.x-b.z*b.z))
    if(rays)transfers.push(rays.data.buffer)
    const message={seed:this.seed,a,b,blocks,fields,rays,...metadata,travelLimit:nearRing*blockSize-2}
    return {message,transfers}
  }
}
