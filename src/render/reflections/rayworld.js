import * as T from 'three'
import {stride,FX,M} from '../../world/geometry.js'
import {buildRayTree} from './raytree.js'

// Each four-texel record holds the actual metre-space triangle/parallelogram
// or a tapered branch. Float bits are never passed through a colour conversion.
//   A.xyz, tint8 | shape << 24
//   AB.xyz, (material+3) | effect << 8 | parameterHalf << 16
//   AC.xyz (or radii), UVa
//   UVb, UVc, smooth normal (foliage), UV density in cycles per metre
const half=T.DataUtils.toHalfFloat
const pack=(x,y)=>half(x)|(half(y)<<16)
const atlasUV=(x,y)=>Math.round(x*65535)|(Math.round(y*65535)<<16)
const byte=x=>Math.max(0,Math.min(255,Math.round(x*255)))
const rgb=(x,y,z)=>byte(x)|(byte(y)<<8)|(byte(z)<<16)
const flags=(mat,fx,k)=>(mat+3)|(fx<<8)|(half(k)<<16)
const LIMIT=540000

function collect(world){
  let room=196608,count=0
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
    if(p[12]===FX.bark||detail&&p[11]===M.leaves)continue
    for(let j=0;j<ix.length;j+=3){
      const a=ix[j]*stride,b=ix[j+1]*stride
      let c=ix[j+2]*stride
      const fx=p[a+12],mat=p[a+11]
      if(fx===FX.pool||fx===FX.bark||fx===FX.blade||fx===FX.weed)continue
      let shape=0
      if(j+5<ix.length&&ix[j+3]===ix[j+2]&&ix[j+5]===ix[j]){
        const d=ix[j+4]*stride
        if(affine(p,a,b,c,d,0)&&affine(p,a,b,c,d,1)&&affine(p,a,b,c,d,2)&&
            affine(p,a,b,c,d,6)&&affine(p,a,b,c,d,7)){
          c=d;shape=1;j+=3
        }
      }
      const x=p[a],y=p[a+1],z=p[a+2]
      const i=p[b]-x,k=p[b+1]-y,l=p[b+2]-z
      const m=p[c]-x,n=p[c+1]-y,o=p[c+2]-z
      const cx=k*o-l*n,cy=l*m-i*o,cz=i*n-k*m
      const area2=cx*cx+cy*cy+cz*cz
      const important=fx===FX.glass||fx===FX.lamp||fx===FX.neon||mat===M.print
      const minimum=important?.00025:detail===2?.013:detail?.016:mat===M.leaves?.002:.0032
      if(area2<minimum*minimum)continue
      const endX=shape?p[b]+m:x,endY=shape?p[b+1]+n:y,endZ=shape?p[b+2]+o:z
      const x0=Math.min(x,p[b],p[c],endX),x1=Math.max(x,p[b],p[c],endX)
      const z0=Math.min(z,p[b+2],p[c+2],endZ),z1=Math.max(z,p[b+2],p[c+2],endZ)
      if(x0>155||x1< -155||z0>155||z1< -155)continue
      reserve()
      const s=count*16
      v[s]=x;v[s+1]=y;v[s+2]=z
      words[s+3]=rgb(p[a+8],p[a+9],p[a+10])|(shape<<24)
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
      const swing=mat===M.leaves?(p[a+13]>3.5?.12:.052)*(1+.382+.63)*1.57:0
      const dx=.72*swing,dz=.52*swing
      commit(x0-dx,Math.min(y,p[b+1],p[c+1],endY),z0-dz,x1+dx,Math.max(y,p[b+1],p[c+1],endY),z1+dz)
    }
  }
  const p=world.rayWood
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
  return buildRayTree(words,bounds,count)
}

export class RayWorld{
  constructor(world){
    this.source={meshes:world.meshes,rayWood:world.rayWood}
    this.texture=null
  }
  // Build just once, never on a camera move, and never on the low setting.
  prepare(maxSize){
    if(!this.source||maxSize<2048)return this.texture
    try{
      const {data,width,height}=collect(this.source)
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
