import fs from 'node:fs'
import sharp from 'sharp'
import {createCanvas,loadImage} from '@napi-rs/canvas'
export async function get(url,dest) {
  if(fs.existsSync(dest))return fs.readFileSync(dest)
  for(let i=0;i<3;i++)try{
    const r=await fetch(url,{headers:{'User-Agent':'SummerCourtyard/1.0'}, signal:AbortSignal.timeout(45000)})
    if(!r.ok)throw Error(r.status)
    const buf=Buffer.from(await r.arrayBuffer())
    fs.writeFileSync(dest,buf); return buf
  }catch(e){if(i===2)throw Error(url+' '+e.message)}
}
export async function batch(names, fn, count=5) {
  const queue=[...names]
  await Promise.all(Array.from({length:count},async()=>{while(queue.length) {const k=queue.shift();try{await fn(k,names.indexOf(k))}catch(e){console.log(e.message)}}}))
}
if(process.argv[2]==='sheet'){
const tex=JSON.parse(fs.readFileSync('work/tex.json')), sky=JSON.parse(fs.readFileSync('work/sky.json'))
const texList='road_damaged road_damaged_clean road_damaged_2 worn_asphalt asphalt_01 asphalt_03 asphalt_05 asphalt_06 asphalt_07 concrete_floor_02 concrete_floor_worn_001 cracked_concrete cracked_concrete_02 damaged_concrete_floor_02 concrete_pavement concrete_pavement_02 concrete_pavement_03 brick_pavement_04 plastered_wall plastered_wall_02 plastered_wall_05 concrete_wall_001 concrete_wall_004 concrete_wall_007 concrete_wall_008 concrete_wall_009 worn_mossy_plasterwall worn_plaster_wall dirty_concrete chipped_concrete painted_concrete_02 plaster_brick_01 brick_wall_005 brick_wall_11 red_brick_03 red_bricks_02 red_bricks_04 factory_brick yellow_brick worn_brick_wall brick_wall_003 bark_platanus japanese_camphor_bark grass_ground leafy_grass sparse_grass forest_floor_01 grey_roof_tiles grey_roof_tiles_02 square_tiled_wall rectangular_facade_tiles rectangular_facade_tiles_02 peeling_painted_wall green_metal_rust painted_metal_shutter rusted_shutter grey_plaster rusty_metal_03'.split(' ')
const skies=Object.keys(sky).filter(k=>k.endsWith('puresky')&&['sunset','afternoon','dusk','sunrise','morning'].includes(sky[k].attributes?.time_of_day)||/qwantani_|summer_|sunset_|kloppenheim_0|cloud_layers|furry_clouds|the_sky_is_on_fire|wasteland_clouds/.test(k))
for(const [names,db,label,n,w,h] of [[texList,tex,'textures',6,190,141],[skies,sky,'clouds',4,300,140]]){
const c=createCanvas(n*w,Math.ceil(names.length/n)*h),g=c.getContext('2d')
g.fillStyle='#1a2328';g.fillRect(0,0,c.width,c.height)
g.font='13px Arial';g.fillStyle='white'
await batch(names,async(k,i)=>{
 const url=label==='textures'?'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+k+'/'+k+'_diff_1k.jpg':'https://cdn.polyhaven.com/asset_img/primary/'+k+'.png?width=420&height=210&format=webp'
 const data=await get(url,'work/'+k+'.'+(label==='textures'?'jpg':'webp'))
 const img=await loadImage(await sharp(data).resize(w-4,h-23).png().toBuffer())
 const x=i%n*w,y=Math.floor(i/n)*h
 g.drawImage(img,x,y); g.fillText(k,x+1,y+h-7,w-3)
})
fs.writeFileSync('work/'+label+'.jpg',c.toBuffer('image/jpeg',89))
}
}
