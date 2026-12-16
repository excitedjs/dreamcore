// Bake high-frequency normals and geometric relief from the original CC0 maps.
// No texture uploads, files or fetches are needed in the browser.
import fs from 'node:fs'
import sharp from 'sharp'
import {get} from './choose.mjs'
const names=JSON.parse(fs.readFileSync('assets/credits.json')).map(m=>m.name)
fs.mkdirSync('work',{recursive:true})
const faces=[0,2,3,6,7]
const list=names.map((name,i)=>({name,i})).filter(({i})=>!process.env.RESURFACE||faces.includes(i))
async function worker(){
  while(list.length){
    const {name,i}=list.shift()
    const info=JSON.parse(await get('https://api.polyhaven.com/files/'+name,'work/'+name+'.json'))
    const rich=[0,1,2,3,5,6,7,9,12].includes(i)
    const res=rich?'2k':'1k'
    async function source(map,suffix,high=false){
      const k=high?res:'1k'
      return await get(info[map][k].jpg.url,'work/'+name+suffix+(k==='2k'?'2k':'')+'.jpg')
    }
    const nor=await source('nor_gl','n',true)
    const disp=await source('Displacement','disp')
    const rough=await source('Rough','r')
    const ao=await source('AO','ao')
    const col=await source('Diffuse','',true)
    const featured=faces.includes(i)
    const size=featured?1344:rich?1024:768,bs=featured?1792:rich?1280:1024
    const rgb=(data,dim)=>sharp(data).resize(dim,dim,{fit:'fill'}).removeAlpha().raw().toBuffer()
    const grey=(data,dim)=>sharp(data).resize(dim,dim,{fit:'fill'}).greyscale().raw().toBuffer()
    const N=await rgb(nor,size),R=await grey(rough,size)
    const relief=featured?768:512
    const H=await grey(disp,relief),A=await grey(ao,relief)
    const C=await rgb(col,bs),B=await grey(ao,bs)
    for(let j=0;j<R.length;j++)N[3*j+2]=R[j]
    for(let j=0;j<B.length;j++){
      const k=.63+.37*B[j]/255
      for(let c=0;c<3;c++)C[3*j+c]=Math.round(C[3*j+c]*k)
    }
    const sorted=new Uint8Array(H).sort(),lo=sorted[Math.floor(.006*H.length)],hi=sorted[Math.floor(.994*H.length)]
    for(let j=0;j<H.length;j++)H[j]=Math.max(0,Math.min(255,Math.round(16+218*(H[j]-lo)/Math.max(hi-lo,12)+24*(A[j]/255-1))))
    function bake(data,dim,channels,dest,quality){
      return sharp(data,{raw:{width:dim,height:dim,channels}}).webp({quality,effort:5,smartSubsample:true}).toFile('assets/'+dest+i+'.webp')
    }
    const sizes=await Promise.all([bake(C,bs,3,'m',featured?([3,7].includes(i)?80:85):rich?88:83),bake(N,size,3,'n',featured?84:rich?89:84),bake(H,relief,1,'h',featured?82:88)])
    console.log(i,name,lo,hi,sizes.map(x=>x.size>>10).join('/'))
  }
}
await Promise.all(Array.from({length:4},worker))
