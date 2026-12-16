import sharp from 'sharp'
import assert from 'node:assert/strict'

// Centre each actual stem on its growing point before building mipmaps. Keep
// the leaf silhouettes separate, with no sampling across species boundaries.
const source='tools/art/species.png'
const {width,height,hasAlpha}=await sharp(source).metadata()
assert(hasAlpha&&width===height&&width%2===0)
const half=width/2
for(let i=0;i<4;i++){
  const data=await sharp(source).extract({left:(i%2)*half,top:(i>>1)*half,width:half,height:half}).raw().toBuffer()
  let y=half-1
  const stem=[]
  for(;y>0;y--){
    for(let x=0;x<half;x++)if(data[4*(x+y*half)+3]>105)stem.push(x)
    if(stem.length)break
  }
  assert(stem.length&&y>half*.9&&stem.length<half*.06)
  const mid=Math.round(stem.reduce((a,b)=>a+b)/stem.length)
  const w=Math.min(mid,half-mid)*2
  const cut={left:mid-w/2,top:0,width:w,height:y+1}
  const out=await sharp(data,{raw:{width:half,height:half,channels:4}}).extract(cut)
    .resize(512,512,{fit:'fill'}).webp({quality:82,alphaQuality:83,effort:6}).toFile('assets/crown'+(i+1)+'.webp')
  console.log('crown',i+1,cut,out.size)
}
