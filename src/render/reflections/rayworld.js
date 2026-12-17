import * as T from 'three'
import {stride,FX,M} from '../../world/geometry.js'
import {buildRayTree,MAX_PRIMITIVES as LIMIT} from './raytree.js'

// Each four-texel record holds the actual metre-space triangle/parallelogram
// or a tapered branch. Float bits are never passed through a colour conversion.
//   A.xyz, tint8 | shape << 24
//   AB.xyz, (material+3) | effect << 8 | parameterHalf << 16
//   AC.xyz (or radii), UVa
//   UVb, UVc, smooth normal (foliage), UV density in cycles per metre
const half=T.DataUtils.toHalfFloat
const pack=(x,y)=>half(x)|(half(y)<<16)
const clamp01=x=>Math.max(0,Math.min(1,x))
const atlasUV=(x,y)=>Math.round(clamp01(x)*65535)|(Math.round(clamp01(y)*65535)<<16)
const byte=x=>Math.max(0,Math.min(255,Math.round(x*255)))
const rgb=(x,y,z)=>byte(x)|(byte(y)<<8)|(byte(z)<<16)
const flags=(mat,fx,k)=>(mat+3)|(fx<<8)|(half(k)<<16)


export function rayPrimitives(world,room=196608){
  let count=0
  let words=new Uint32Array(room*16),v=new Float32Array(words.buffer)
  let bounds=new Float32Array(room*6)
  function reserve(){
    if(count<room)return
    if(room===LIMIT)throw RangeError('Reflection geometry exceeds texture budget')
    room=Math.min(LIMIT,room*2)
    const next=new Uint32Array(room*16),boxes=new Float32Array(room*6)
    next.set(words);boxes.set(bounds)
    words=next;v=new Float32Array(words.buffer);bounds=boxes
  }
  function commit(x,y,z,u,w,h,r=.0008){
    const s=count++*6
    bounds[s]=x-r;bounds[s+1]=y-r;bounds[s+2]=z-r
    bounds[s+3]=u+r;bounds[s+4]=w+r;bounds[s+5]=h+r
  }
  // Geometry emitted by pushQuad uses ABC, CDA. Merge only planar
  // parallelograms with affine UVs; everything else stays triangular.
  const affine=(p,a,b,c,d,i)=>Math.abs(p[a+i]+p[c+i]-p[b+i]-p[d+i])<.00008
  for(const {data:p,index:ix,detail} of world.meshes){
    if(p[12]===FX.bark||detail&&p[12]===FX.foliage)continue
    // Project each resident base leaf to a two-triangle hull. This keeps
    // individual silhouettes in reflections without duplicating every fold.
    const leaf=p[12]===FX.foliage
    for(let j=0;j<ix.length;j+=3){
      let a=ix[j]*stride,b=ix[j+1]*stride,c=ix[j+2]*stride
      if(leaf){
        const wide=p[a+14]===0
        const first=ix[j]
        let end=j+3,max=Math.max(ix[j],ix[j+1],ix[j+2])
        while(end<ix.length&&ix[end]<=max){
          max=Math.max(max,ix[end],ix[end+1],ix[end+2]);end+=3
        }
        const vCount=max-first+1
        const right=ix[j+2]-first===(wide?6:vCount===5?4:5)
        b=a+2*stride
        c=a+(right?(vCount-1):(wide?5:vCount===5?3:3))*stride
        j=end-3
      }
      // One proxy per section for secondary rays. Exclude the narrow brick
      // joints and the water itself so a reflected ray cannot hit its origin.
      const path=p[a+12]===FX.rainwater
      if(p[a+12]===FX.earth||p[a+12]===FX.paver)continue
      const fx=path?FX.wet:p[a+12],mat=path?M.stone:p[a+11]
      if(fx===FX.pool||fx===FX.bark||fx===FX.blade||fx===FX.weed)continue
      let shape=0
      if(!leaf&&j+5<ix.length&&ix[j+3]===ix[j+2]&&ix[j+5]===ix[j]){
        const d=ix[j+4]*stride
        if(affine(p,a,b,c,d,0)&&affine(p,a,b,c,d,1)&&affine(p,a,b,c,d,2)&&
            affine(p,a,b,c,d,6)&&affine(p,a,b,c,d,7)){
          c=d;shape=1;j+=3
        }
      }
      const x=p[a],y=p[a+1]-(path?.085:0),z=p[a+2]
      const i=p[b]-x,k=p[b+1]-p[a+1],l=p[b+2]-z
      const m=p[c]-x,n=p[c+1]-p[a+1],o=p[c+2]-z
      const cx=k*o-l*n,cy=l*m-i*o,cz=i*n-k*m
      const area2=cx*cx+cy*cy+cz*cz
      const important=fx===FX.glass||fx===FX.lamp||fx===FX.neon||mat===M.print
      // Omit fittings smaller than a few centimetres on secondary rays.
      // Retain printed labels, glazing and the individual leaf silhouettes.
      const minimum=important?.00025:detail===2?.016:detail?.019:leaf?.001:.0056
      if(area2<minimum*minimum)continue
      const endX=shape?p[b]+m:x,endY=shape?y+k+n:y,endZ=shape?p[b+2]+o:z
      const x0=Math.min(x,p[b],p[c],endX),x1=Math.max(x,p[b],p[c],endX)
      const z0=Math.min(z,p[b+2],p[c+2],endZ),z1=Math.max(z,p[b+2],p[c+2],endZ)
      if(x0>155||x1< -155||z0>155||z1< -155)continue
      reserve()
      const s=count*16
      v[s]=x;v[s+1]=y;v[s+2]=z
      words[s+3]=(path?rgb(.48,.48,.46):rgb(p[a+8],p[a+9],p[a+10]))|(shape<<24)
      v[s+4]=i;v[s+5]=k;v[s+6]=l
      words[s+7]=flags(mat,fx,p[a+13])
      v[s+8]=m;v[s+9]=n;v[s+10]=o
      const uv=mat===M.print?atlasUV:pack
      words[s+11]=uv(p[a+6],p[a+7])
      words[s+12]=uv(p[b+6],p[b+7])
      words[s+13]=uv(p[c+6],p[c+7])
      words[s+14]=rgb(.5+.5*p[a+3],.5+.5*p[a+4],.5+.5*p[a+5])
      const det=(p[b+6]-p[a+6])*(p[c+7]-p[a+7])-(p[b+7]-p[a+7])*(p[c+6]-p[a+6])
      v[s+15]=Math.sqrt(Math.abs(det)/Math.sqrt(area2))
      // Conservative horizontal swept bounds for the bend in wind.glsl.
      // Only leaves move here. Their stem is fixed even in driving rain.
      const swing=leaf?.034*p[a+13]*(1+.382+.63)*1.57:0
      const dx=.72*swing,dz=.52*swing
      commit(x0-dx,Math.min(y,y+k,y+n,endY),z0-dz,x1+dx,Math.max(y,y+k,y+n,endY),z1+dz)
    }
  }
  const p=world.rayWood??[]
  for(let a=0;a<p.length;a+=10){
    const x=p[a],y=p[a+1],z=p[a+2],X=p[a+3],Y=p[a+4],Z=p[a+5]
    const r=p[a+6],R=p[a+7],col=p[a+8]
    if((X-x)**2+(Y-y)**2+(Z-z)**2<1e-10)continue
    reserve()
    const s=count*16
    v[s]=x;v[s+1]=y;v[s+2]=z
    words[s+3]=(col>>>16)|((col>>8&255)<<8)|((col&255)<<16)|(2<<24)
    v[s+4]=X-x;v[s+5]=Y-y;v[s+6]=Z-z
    words[s+7]=flags(M.bark,FX.bark,p[a+9])
    v[s+8]=r;v[s+9]=R;v[s+15]=.74
    commit(Math.min(x,X),Math.min(y,Y),Math.min(z,Z),Math.max(x,X),Math.max(y,Y),Math.max(z,Z),Math.max(r,R)+.001)
  }
  return {words,bounds,count}
}

function rayTree(world){
  const {words,bounds,count}=rayPrimitives(world)
  return count?buildRayTree(words,bounds,count):null
}

export class RayWorld{
  constructor(world){
    this.source=world.rays!==undefined?world.rays:{meshes:world.meshes,rayWood:world.rayWood??[]}
    this.texture=null
  }
  dispose(){
    this.texture?.dispose()
    this.texture=null
    this.source=null
  }
  // Build just once, never on a camera move, and never on the low setting.
  prepare(maxSize){
    if(!this.source||maxSize<2048)return this.texture
    try{
      const built=this.source.data?this.source:rayTree(this.source)
      if(!built){this.source=null;return null}
      const {data,width,height}=built
      const texture=new T.DataTexture(data,width,height,T.RGBAIntegerFormat,T.UnsignedIntType)
      texture.internalFormat='RGBA32UI'
      texture.magFilter=texture.minFilter=T.NearestFilter
      texture.generateMipmaps=false;texture.flipY=false;texture.needsUpdate=true
      this.texture=texture
    }catch(error){
      // Memory-constrained devices can continue with screen-space ray tracing.
      console.warn('场景光追数据不可用，改用屏幕空间射线。',error)
    }
    this.source=null
    return this.texture
  }
}
