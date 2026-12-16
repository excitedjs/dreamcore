// Collect the source metadata and albedo normalisation before encoding all
// of the maps. Regeneration is optional. Normal builds only read local assets.
import {batch,get} from './choose.mjs'
import fs from 'node:fs'
import sharp from 'sharp'
fs.mkdirSync('work',{recursive:true})
fs.mkdirSync('assets',{recursive:true})
const names=['cracked_concrete_02','asphalt_01','concrete_pavement_02','grey_plaster','worn_mossy_plasterwall','brick_wall_11','red_brick_03','dirty_concrete','leafy_grass','bark_platanus','green_metal_rust','grey_roof_tiles_02','peeling_painted_wall','painted_metal_shutter','square_tiled_wall','damaged_concrete_floor_02','wood_table_worn','wood_table_001']
const textures=JSON.parse(await get('https://api.polyhaven.com/assets?t=textures','work/tex.json'))
const all=[],summaries=[]
await batch(names,async(k,i)=>{
  const data=JSON.parse(await get('https://api.polyhaven.com/files/'+k,'work/'+k+'.json'))
  const jpg=await get(data.Diffuse['1k'].jpg.url,'work/'+k+'.jpg')
  const stats=await sharp(jpg).resize(32,32).stats()
  const color=stats.channels.map(c=>Math.round(c.mean)).slice(0,3)
  all[i]=color.map(v=>+(255/v).toFixed(3))
  summaries[i]={name:k,author:Object.keys(textures[k].authors).join(', ')}
})
if(all.filter(Boolean).length!==names.length)throw Error('Incomplete texture set')
fs.writeFileSync('assets/materials.json',JSON.stringify(all))
fs.writeFileSync('assets/credits.json',JSON.stringify(summaries,null,1))
const moon=await get('https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_poles_2k.tif','work/luna.tif')
await sharp(moon).resize(1536,768,{fit:'fill'}).webp({quality:88}).toFile('assets/luna.webp')
await import('./surface-assets.mjs')
