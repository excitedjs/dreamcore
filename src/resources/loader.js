import {paintPlates} from '../world/plates.js'
import * as T from 'three'
import assets from 'virtual:assets'
import {transformVolume,volumeLayout} from './volume-codec.js'
import scales from '../../assets/materials.json' with {type:'json'}
import {proxyFoliageRect,proxyFoliageSprite} from '../world/v3/proxy-foliage-sprite.js'
function image(key){
  const name=key+'.webp'
  const data=assets[name]
  delete assets[name]
  const img=new Image()
  img.src=__WEB__?data:'data:image/webp;base64,'+data
  return img.decode().then(()=>img)
}
async function texture(key,tile=false,ani=2,town=false,compact=false,v3Foliage=false){
  const sprite=v3Foliage?new Image():null
  if(sprite)sprite.src=proxyFoliageSprite
  const [img]=await Promise.all([image(key),sprite?.decode()])
  const map=new T.Texture(town?paintPlates(img,compact,sprite?{image:sprite,rect:proxyFoliageRect}:null):img)
  map.flipY=false;map.anisotropy=ani
  if(tile)map.wrapS=T.RepeatWrapping
  map.needsUpdate=true
  return map
}
async function arrayTexture(name,size,count=scales.length){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const data=new Uint8Array(size*size*4*count)
  ctx.imageSmoothingQuality='high'
  // Decode only a few layers at once, packing height after colour-space
  // conversion to avoid premultiplying the tangent-space normal components.
  for(let first=0;first<count;first+=4){
    const layers=Array.from({length:Math.min(4,count-first)},(_,k)=>first+k)
    const colour=await Promise.all(layers.map(i=>image(name+i)))
    const heights=name==='n'?await Promise.all(layers.map(i=>image('h'+i))):null
    for(const [k,i] of layers.entries()){
      ctx.drawImage(colour[k],0,0,size,size)
      const pixels=ctx.getImageData(0,0,size,size).data
      if(heights){
        ctx.drawImage(heights[k],0,0,size,size)
        const height=ctx.getImageData(0,0,size,size).data
        for(let j=0;j<pixels.length;j+=4)pixels[j+3]=height[j]
      }
      data.set(pixels,i*size*size*4)
    }
  }
  const atlas=new T.DataArrayTexture(data,size,size,count)
  atlas.minFilter=T.LinearMipmapLinearFilter
  atlas.magFilter=T.LinearFilter
  atlas.wrapS=atlas.wrapT=T.RepeatWrapping
  atlas.generateMipmaps=true;atlas.anisotropy=size>1024?8:4;atlas.needsUpdate=true
  return atlas
}
async function inflate(name){
  const file=name+'.gz'
  const entry=assets[file]
  delete assets[file]
  let raw
  if(__WEB__){
    const res=await fetch(entry)
    if(!res.ok)throw Error('资源载入失败：'+file+' ('+res.status+')')
    const buf=new Uint8Array(await res.arrayBuffer())
    if(buf.length>=2&&buf[0]===0x1f&&buf[1]===0x8b){
      const buffer=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      raw=new Uint8Array(buffer)
    }else{
      raw=buf
    }
  }else{
    const v=atob(entry)
    const payload=new Uint8Array(v.length)
    for(let i=0;i<v.length;i++)payload[i]=v.charCodeAt(i)
    const compressed=new Blob([payload]).stream()
    const buffer=await new Response(compressed.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    raw=new Uint8Array(buffer)
  }
  return volumeLayout(name)?transformVolume(name,raw):raw
}
// A small high-pass rank texture. Neighbours preferentially receive
// complementary sample offsets without a regular checkerboard or stripe.
function dither(){
  const w=128,n=w*w,values=new Float32Array(n)
  let state=27877
  const keys=Uint16Array.from({length:n},(_,i)=>i)
  for(let i=0;i<n;i++)values[i]=(state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296
  const scratch=new Float32Array(n)
  for(let pass=0;pass<6;pass++){
    for(let i=0;i<n;i++){
      const l=(i+1)&127|(i&~127),r=(i-1)&127|(i&~127),mask=n-1
      const orthogonal=values[l]+values[r]+values[(i+w)&mask]+values[(i-w)&mask]
      const diagonal=values[(l+w)&mask]+values[(l-w)&mask]+values[(r+w)&mask]+values[(r-w)&mask]
      scratch[i]=values[i]-.127*orthogonal-.079*diagonal
    }
    keys.sort((a,b)=>scratch[a]-scratch[b])
    for(let i=0;i<n;i++)values[keys[i]]=i/n
  }
  const tex=new T.DataTexture(Uint8Array.from(values,x=>Math.floor(x*256)),w,w,T.RedFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=tex.minFilter=T.NearestFilter;tex.needsUpdate=true
  return tex
}
async function cloudVolume(){
  const data=await inflate('cloudvolume')
  if(data.length!==96**3*2)throw Error('云层数据不完整')
  const volume=new T.Data3DTexture(data,96,96,96)
  volume.format=T.RGFormat
  volume.minFilter=volume.magFilter=T.LinearFilter
  volume.wrapS=volume.wrapT=volume.wrapR=T.RepeatWrapping
  volume.needsUpdate=true
  return volume
}
async function irradiance(){
  const buffer=await inflate('irradiance')
  if(buffer.byteLength!==164*34*164*4)throw Error('光照数据不完整')
  const volume=new T.Data3DTexture(buffer,164,34,164)
  volume.format=T.RGBAFormat
  volume.minFilter=volume.magFilter=T.LinearFilter;volume.needsUpdate=true
  return volume
}
// The on-disk representation is RGB565. Unpack once so ANGLE can use a
// filterable 3D RGBA8 texture even on drivers without a 565 volume format.
async function sunBounce(){
  const raw=await inflate('sunbounce')
  if(raw.length!==96*216*96*2)throw Error('日照数据不完整')
  const data=new Uint8Array(raw.length*2)
  for(let i=0,j=0;i<raw.length;i+=2,j+=4){
    const c=raw[i]|raw[i+1]<<8
    const r=c>>11,g=c>>5&63,b=c&31
    data[j]=(r<<3)|(r>>2)
    data[j+1]=(g<<2)|(g>>4)
    data[j+2]=(b<<3)|(b>>2)
    data[j+3]=255
  }
  const volume=new T.Data3DTexture(data,96,216,96)
  volume.format=T.RGBAFormat
  volume.minFilter=volume.magFilter=T.LinearFilter
  volume.needsUpdate=true
  return volume
}
function noise(){
  // Periodic, five-octave value noise. All water and weather use the same field.
  const size=512,n=new Uint8Array(size*size)
  let seed=1719
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const data=new Float32Array(n.length)
  const smooth=a=>a*a*(3-2*a)
  for(const [freq,amp] of [[8,.47],[16,.242],[32,.16],[64,.073],[128,.037],[256,.018]]){
    const grid=Float32Array.from({length:freq*freq},random)
    const at=(x,y)=>grid[(x%freq)+(y%freq)*freq]
    for(let i=0;i<n.length;i++){
      const u=i%size*freq/size,v=Math.floor(i/size)*freq/size
      const x=Math.floor(u),y=Math.floor(v),a=smooth(u-x),b=smooth(v-y)
      data[i]+=amp*((at(x,y)*(1-a)+at(x+1,y)*a)*(1-b)+(at(x,y+1)*(1-a)+at(x+1,y+1)*a)*b)
    }
  }
  for(let i=0;i<n.length;i++)n[i]=Math.max(0,Math.min(255,(data[i]-.5)*377+128))
  const tex=new T.DataTexture(n,size,size,T.RedFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true
  return tex
}
// Runtime towns supply their own probe and ground fields. Leave the static
// maps compressed in that case, including on a context restore.
export async function resources(compact=false,useBake=true,v3Foliage=false){
  if(!useBake){
    for(const unused of ['contact.webp','corners.gz','irradiance.gz','sunbounce.gz'])delete assets[unused]
  }
  const [uMaps,uNorm,uIrr,uAtlas,uCloudVolume,uMoonTex,uContact,visibility,uSunBounce]=await Promise.all([
    arrayTexture('m',compact?640:1792),arrayTexture('n',compact?512:1344),useBake?irradiance():null,
    texture('atlas',false,4,!useBake,compact,!useBake&&v3Foliage),cloudVolume(),texture('luna',true),
    useBake?texture('contact'):null,useBake?inflate('corners'):null,useBake?sunBounce():null
  ])
  return {visibility,uScale:scales.map(x=>new T.Vector3(...x)),uMaps,uNorm,uIrr,uSunBounce,uAtlas,uCloudVolume,uMoonTex,uContact,uDither:dither(),uNoise:noise()}
}
