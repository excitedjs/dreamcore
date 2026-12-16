import sharp from 'sharp'
import {get,batch} from './choose.mjs'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {FloatType} from 'three'
const list=['kloppenheim_06_puresky','table_mountain_2_puresky','wasteland_clouds_puresky','industrial_sunset_02_puresky','evening_road_01_puresky','scythian_tombs_puresky']
await batch(list,async(key,i)=>{
  const fname=key==='kloppenheim_06_puresky'?'work/sky.hdr':'work/'+key+'.hdr'
  const src=await get('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/'+key+'_4k.hdr',fname)
  const {data,width,height}=new HDRLoader().setDataType(FloatType).parse(src.buffer.slice(src.byteOffset,src.byteOffset+src.byteLength))
  const dst=Buffer.alloc(width*height/2*3)
  const hist=[]
  for(let i=0;i<dst.length/3;i+=100)hist.push(data[i*4+1])
  hist.sort((a,b)=>a-b)
  const ref=hist[Math.floor(hist.length*.5)]
  for(let i=0;i<dst.length/3;i++)for(let j=0;j<3;j++){
    let v=data[i*4+j]/ref*.74
    dst[3*i+j]=Math.round(255*Math.pow(v/(1.22+v),.52))
  }
  await sharp(dst,{raw:{width,height:height/2,channels:3}}).webp({quality:94}).toFile('work/sky-'+i+'.webp')
  await sharp('work/sky-'+i+'.webp').resize(1072).jpeg({quality:94}).toFile('work/test-'+i+'.jpg')
})
await sharp({create:{width:1072,height:268*list.length,channels:3,background:'#1d2b34'}}).composite(list.map((k,i)=>({input:'work/test-'+i+'.jpg',left:0,top:i*268}))).jpeg({quality:95}).toFile('work/skies.jpg')
