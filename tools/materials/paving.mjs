// A nonrepeating road survey covering the entrance lane from the north wall
// to the gate. R is the tar fill, G is fracture depth and B is tyre wear.
// These masks drive material mixing rather than supplying surface color.
import {createCanvas} from '@napi-rs/canvas'
import sharp from 'sharp'
const width=416,height=4096,scale=height/124
let seed=826063
function rnd(lo=0,hi=1){return lo+(hi-lo)*(seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32}
const channels=Array.from({length:3},()=>{
  const ctx=createCanvas(width,height).getContext('2d')
  ctx.fillStyle='black'
  ctx.fillRect(0,0,width,height)
  ctx.translate(width/2,scale*75)
  ctx.scale(scale,scale)
  ctx.lineJoin='round'
  ctx.lineCap='round'
  ctx.strokeStyle=ctx.fillStyle='white'
  return ctx
})
const [tar,crack,wear]=channels
function subdivide(x0,y0,x1,y1,k,dist,size,bend=0){
  const l=Math.hypot(x0-x1,y0-y1)
  if(l<size){k.lineTo(x1,y1);return}
  const x=(x1+x0)*.5+rnd(-1,1)*dist, y=(y1+y0)*.5+rnd(-1,1)*dist
  subdivide(x0,y0,x,y,k,dist*.56,size,bend)
  subdivide(x,y,x1,y1,k,dist*.56,size,bend)
}
function cut(x,z,a,length,depth=0){
  const n=Math.ceil(length/.195)
  for(let i=0;i<n;i++){
    a+=rnd(-.54,.54)
    const X=x+length/n*Math.cos(a),Z=z+length/n*Math.sin(a)
    crack.beginPath()
    crack.moveTo(x,z)
    subdivide(x,z,X,Z,crack,.042,.027)
    crack.lineWidth=.112/(1+depth)
    crack.globalAlpha=.132*(1-i/n)
    crack.stroke()
    crack.lineWidth=rnd(.017,.034)/(1+depth)
    crack.globalAlpha=rnd(.54,1)*(1-.69*i/n)
    crack.stroke()
    if(rnd()<.143&&depth<2)cut(x,z,a+(rnd()<.5?-1:1)*rnd(.83,1.27),rnd(.3,1.06),depth+1)
    x=X;z=Z
  }
}
function repair(x,z,w,d){
  const a=rnd(-.21,.21)
  // Fractured edges alternate between trowel strokes and broken corners.
  const points=[[-.93,-1],[.75,-.94],[.99,-.61],[.92,.86],[.62,.94],[-.59,1],[-.92,.6]]
  const path=points.map(([i,j])=>[x+i*w*Math.cos(a)-d*j*Math.sin(a)+rnd(-.088,.088),z+d*j*Math.cos(a)+w*i*Math.sin(a)+rnd(-.073,.073)])
  const strength=rnd(.51,.88)
  for(const ctx of [tar,crack]){
    ctx.beginPath();ctx.moveTo(...path[0])
    for(let i=0;i<path.length;i++)subdivide(...path[i],...path[(i+1)%path.length],ctx,.061,.034)
    ctx.closePath()
    if(ctx===tar){
      ctx.globalAlpha=strength;ctx.fill()
      for(const [r,a] of [[.213,.12],[.139,.19],[.089,.285]]){
        ctx.globalAlpha=a;ctx.lineWidth=r;ctx.stroke()
      }
    }else{
      ctx.lineWidth=.05;ctx.globalAlpha=rnd(.17,.33);ctx.stroke()
    }
  }
  if(rnd()>.25)cut(x+w,z,rnd(-.87,.84),rnd(.32,1.87))
}
for(let z=-72;z<45;z+=rnd(3.96,6.54)){
  const end=z+rnd(-.197,.197)
  if(rnd()<.81){
    crack.beginPath();crack.moveTo(-4,z)
    subdivide(-4,z,4,end,crack,.014,.076)
    crack.globalAlpha=rnd(.25,.49)
    crack.lineWidth=rnd(.019,.042);crack.stroke()
    crack.globalAlpha=.069;crack.lineWidth=.113;crack.stroke()
    const x=rnd(-3.71,3.71)
    cut(x,z+(end-z)*(4+x)/8,rnd(-2,2),rnd(.72,3.17))
  }
}
for(let i=0;i<59;i++)cut((rnd()<.5?-1:1)*rnd(.7,3.95),rnd(-73,45),rnd(-3.14,3.14),rnd(.6,2.52))
for(let i=0;i<20;i++){
  const z=rnd(-72,44)
  if(z>14&&z<30)continue
  repair(rnd(-3.1,3.1),z,rnd(.16,.62),rnd(.29,1.37))
}
repair(-2.61,18.1,.54,.91);repair(2.32,21.75,.34,.51)
cut(-1.58,23.54,-.67,2.8);cut(1.54,26.2,1.02,1.7)
for(let side of [-1,1]){
  for(let i=0;i<130;i++){
    let x=side*rnd(.94,1.56),z=rnd(-81,42)
    wear.beginPath();wear.moveTo(x,z)
    const end=z+rnd(5,47)
    wear.bezierCurveTo(x+rnd(-.62,.46),z+3,x+rnd(-.4,.28),end-2,x+rnd(-1.12,1.08),end)
    wear.globalAlpha=.074;wear.lineWidth=rnd(.055,.324);wear.stroke()
  }
}
const raw=Buffer.alloc(width*height*3)
for(const [c,ctx] of channels.entries()){
  const pixels=ctx.getImageData(0,0,width,height).data
  for(let i=0;i<pixels.length/4;i++)raw[i*3+c]=pixels[4*i]
}
const out=await sharp(raw,{raw:{width,height,channels:3}}).webp({lossless:true,effort:5}).toFile('assets/paving.webp')
console.log('Street mask',out.size)
