import * as T from 'three'
import assets from 'virtual:assets'
import scales from '../assets/materials.json' with {type:'json'}
function image(key){
  const img=new Image()
  img.src='data:image/webp;base64,'+assets[key+'.webp']
  return img.decode().then(()=>img)
}
async function texture(key,tile=false,ani=2){
  const img=await image(key)
  const map=new T.Texture(img)
  map.flipY=false;map.anisotropy=ani
  if(tile)map.wrapS=T.RepeatWrapping
  map.needsUpdate=true
  return map
}
async function arrayTexture(name,size,count=16){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const data=new Uint8Array(size*size*4*count)
  ctx.imageSmoothingQuality='high'
  const maps=await Promise.all(Array.from({length:count},(_,i)=>image(name+i)))
  for(let i=0;i<count;i++){
    ctx.drawImage(maps[i],0,0,size,size)
    data.set(ctx.getImageData(0,0,size,size).data,i*size*size*4)
  }
  const atlas=new T.DataArrayTexture(data,size,size,count)
  atlas.minFilter=T.LinearMipmapLinearFilter
  atlas.magFilter=T.LinearFilter
  atlas.wrapS=atlas.wrapT=T.RepeatWrapping
  atlas.generateMipmaps=true;atlas.anisotropy=4;atlas.needsUpdate=true
  return atlas
}
async function irradiance(){
  const v=atob(assets['irradiance.gz'])
  const payload=new Uint8Array(v.length)
  for(let i=0;i<v.length;i++)payload[i]=v.charCodeAt(i)
  const compressed=new Blob([payload]).stream()
  const buffer=await new Response(compressed.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  if(buffer.byteLength!==164*34*164*4)throw Error('光照数据不完整')
  const volume=new T.Data3DTexture(new Uint8Array(buffer),164,34,164)
  volume.format=T.RGBAFormat
  volume.minFilter=volume.magFilter=T.LinearFilter;volume.needsUpdate=true
  return volume
}
function noise(){
  // Periodic, five-octave value noise. All water and weather use the same field.
  const size=512,n=new Uint8Array(size*size)
  let seed=1719
  const random=()=> (seed=(Math.imul(seed,48271)>>>0))/4294967296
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
export async function resources(compact=false){
  const [uMaps,uNorm,uIrr,uAtlas,uLeaf,uCloudTex,uMoonTex,uGreyTex,uContact]=await Promise.all([
    arrayTexture('m',compact?512:1024),arrayTexture('n',compact?256:512),irradiance(),
    texture('atlas',false,4),texture('canopy'),texture('clouds',true),texture('luna',true),texture('overcast',true),texture('contact')
  ])
  return {uScale:scales.map(x=>new T.Vector3(...x)),uMaps,uNorm,uIrr,uAtlas,uLeaf,uCloudTex,uMoonTex,uGreyTex,uContact,uNoise:noise()}
}
