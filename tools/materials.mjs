import {batch,get} from './choose.mjs'
import fs from 'node:fs'
import sharp from 'sharp'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {FloatType} from 'three'

fs.mkdirSync('work',{recursive:true})
const names=['cracked_concrete_02','asphalt_01','concrete_pavement_02','grey_plaster','worn_mossy_plasterwall','brick_wall_11','red_brick_03','dirty_concrete','leafy_grass','bark_platanus','green_metal_rust','grey_roof_tiles_02','peeling_painted_wall','painted_metal_shutter','square_tiled_wall','damaged_concrete_floor_02']
const sizes=[1024,1024,768,768,1024,1024,1024,1024,1024,768,768,512,768,512,512,1024]
const textures=JSON.parse(await get('https://api.polyhaven.com/assets?t=textures','work/tex.json'))
const all=[]
const summaries=[]
await batch(names,async(k,i)=>{
  const data=JSON.parse(await get('https://api.polyhaven.com/files/'+k,'work/'+k+'.json'))
  const jpg=await get(data.Diffuse['1k'].jpg.url,'work/'+k+'.jpg')
  const size=sizes[i]
  const stats=await sharp(jpg).resize(32,32).stats()
  const color=stats.channels.map(c=>Math.round(c.mean)).slice(0,3)
  await sharp(jpg).resize(size,size,{fit:'fill'}).webp({quality:i===0?90:81,effort:5}).toFile('assets/m'+i+'.webp')
  const nor=await get(data.nor_gl['1k'].jpg.url,'work/'+k+'n.jpg')
  // Pack two normal components plus surface roughness.
  const r=await get(data.Rough['1k'].jpg.url,'work/'+k+'r.jpg')
  const buf=await sharp(nor).resize(512,512,{fit:'fill'}).removeAlpha().raw().toBuffer()
  const rough=await sharp(r).resize(512,512,{fit:'fill'}).greyscale().raw().toBuffer()
  for(let j=0;j<rough.length;++j)buf[3*j+2]=rough[j]
  await sharp(buf,{raw:{width:512,height:512,channels:3}}).webp({quality:84,effort:5}).toFile('assets/n'+i+'.webp')
  all[i]=color.map(v=>+(255/v).toFixed(3))
  summaries[i]={name:k,author:Object.keys(textures[k].authors).join(', ')}
  console.log(i,k,color)
})
if(all.filter(v=>v).length===names.length) {
  fs.writeFileSync('assets/materials.json',JSON.stringify(all))
  fs.writeFileSync('assets/credits.json',JSON.stringify(summaries,null,1))
}
const sk='evening_road_01_puresky'
const src=await get('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/'+sk+'_4k.hdr','work/'+sk+'.hdr')
const {data,width,height}=new HDRLoader().setDataType(FloatType).parse(src.buffer.slice(src.byteOffset,src.byteOffset+src.byteLength))
const dst=Buffer.alloc(width*height/2*3)
let max=0, xy
const hist=[]
for(let i=0;i<dst.length/3;i++){
  if(data[i*4]>max){max=data[i*4];xy=[i%width/width,Math.floor(i/width)/height]}
  if(i%100===0)hist.push(data[i*4+1])
}
hist.sort((a,b)=>a-b)
console.log('radiance',max,xy,[.1,.25,.5,.75,.95,.99].map(v=>hist[Math.floor(hist.length*v)]))
const ref=hist[Math.floor(hist.length*.5)]
for(let i=0;i<dst.length/3;i++)for(let j=0;j<3;j++){
  let v=data[i*4+j]/ref*.74
  dst[3*i+j]=Math.round(255*Math.pow(v/(1.22+v),.52))
}
await sharp(dst,{raw:{width,height:height/2,channels:3}}).webp({quality:94}).toFile('assets/clouds.webp')
await sharp('assets/clouds.webp').resize(1500).jpeg().toFile('work/cloud-test.jpg')
const moon=await get('https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_poles_2k.tif','work/luna.tif')
await sharp(moon).resize(1536,768,{fit:'fill'}).webp({quality:88}).toFile('assets/luna.webp')
await sharp('assets/luna.webp').resize(600).jpeg().toFile('work/luna-test.jpg')
