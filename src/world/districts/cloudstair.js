import {PI,TAU,Q,local,box,block,flat,panel,quad,solid,rod,tube,ground,light,clock,column,rand,wire,loop,M,FX} from '../geometry.js'
import {lamp,bench,tree,verge,bush,grove,pot} from '../props.js'

// One impossible exterior stair beyond the terminus. It climbs through an
// ordinary apartment door to a lookout facing back over the neighborhood.
export function cloudStair(){
  const wall=0xc2c3ae,green=0x36685f,paint=0x59897a,cement=0x979488
  const start=75.234,run=.311,rise=.17,steps=16,land=1.32,x=51.39
  local(x,0,start,0,()=>{
    let z=0,y=0
    function rails(a,b,low,high,thickness=1.331){
      const n=Math.round((a-b)/.139)
      for(const s of [-1,1]){
        const X=s*thickness
        for(let j=0;j<=n;j++){
          const zz=a+(b-a)*j/n,h=low+(high-low)*j/n
          const w=j%7?.023:.041
          box(X,h+.513,zz,w,1.034,w,green,10)
          if(j<n)solid(X,h+.493,zz+(b-a)/n/2,.073,1.01,(a-b)/n+.001)
        }
        for(const h of [.123,1.029]){
          const r=h<.5?.024:.045
          rod([X,low+h,a],[X,high+h,b],r,green,10,7)
        }
      }
    }
    for(let j=0;j<5;j++){
      const low=y,a=z
      for(let i=0;i<steps;i++){
        const h=y+rise,zz=z-run*.5
        box(0,h-.181,zz,2.823,.362,run,wall,7)
        box(0,h-.021,zz+.021,2.854,.057,run+.046,0xb9b7a5,3)
        ground(0,h,zz,2.855,run+.0007)
        flat(0,h+.009,zz+.146,2.622,.023,0x76684f,10)
        z-=run;y+=rise
      }
      rails(a,z,low+.082,y+.082)
      const d=j===4?6.32:land
      box(0,y-.18,z-d*.5,2.835,.36,d,wall,7)
      ground(0,y,z-d*.5,2.832,d+.002)
      flat(0,y+.006,z-d*.5,2.79,d-.036,0xb2af97,2)
      rails(z,z-d,y+.082,y+.082)
      if(j<4) {
        for(const s of [-1,1]){
          box(s*1.33,y+1.214,z-.64,.12,.44,.12,green,10)
          column(s*1.33,y+1.404,z-.64,.103,.192,0xffefca,-1,10,.103,FX.lamp,2.7)
          column(s*1.33,y+1.596,z-.64,.143,.041,green,10)
        }
        light(0,y+1.442,z-.646,.493)
      }
      z-=d
    }
    box(0,y+.483,z,2.75,.062,.059,green,10)
    box(0,y+1.082,z,2.79,.082,.087,green,10)
    for(let i=-8;i<=8;i++)box(i*.15,y+.579,z,.03,1.142,.03,green,10)
    solid(0,y+.51,z,2.813,1.096,.092)
    local(0,y,z+4.32,0,()=>{
      for(let s of [-1,1]){
        block(s*1.008,1.532,0,.81,3.065,.282,wall,3,10)
        box(s*1.008,.518,0,.821,1.036,.306,paint,12)
        box(s*1.008,1.044,0,.831,.069,.322,green,10)
        box(s*.571,1.256,0,.08,2.536,.338,green,10)
        box(s*1.31,1.545,0,.14,3.103,.361,cement,7)
      }
      box(0,2.78,0,1.274,.573,.279,wall,3)
      box(0,2.473,0,1.245,.104,.331,green,10)
      box(0,3.101,0,2.958,.157,.559,cement,7)
      panel(0,2.783,.16,.334,.334,'clock')
      clock(0,2.783,.175,.155)
      panel(.899,1.666,.149,.453,.174,'enter')
      box(.831,1.268,.178,.089,.096,.041,0xc6b67c,10)
      local(-.543,0,-.154,1.816,()=>{
        block(.524,1.217,0,1.067,2.434,.082,green,10)
        for(let s of [-1,1]){
          for(let k=0;k<3;k++)box(.524,.443+.771*k,s*.042,.899,.666,.031,paint,12)
          box(.935,1.044,s*.081,.103,.184,.044,0xb78850,10)
          rod([.935,1.097,s*.067],[.935,1.097,s*.133],.041,0xb7985b)
        }
        panel(.524,1.647,.063,.462,.462,'door')
        local(.524,1.647,-.063,PI,()=>panel(0,0,0,.462,.462,'door'))
      })
      box(0,2.285,0,.991,.041,.081,green)
      box(.0,2.32,-.141,.818,.041,.121,0xf4dfad,-1,3,2.24)
      light(0,2.134,.434,.981)
      pot(.949,.016,-.569,.543)
    })
  })
  bench(56.23,73.32,PI)
  lamp(48.282,73.52,PI)
  for(let a of [-1,1]){
    grove(a*26.75,52.19,15.4,3.299,3,7.344)
    lamp(a*30.48,64.855,-Q*a)
    lamp(a*20.25,54.218,-Q*a)
    lamp(a*42.622,57.821,-Q*a)
  }
  grove(-56.14,61.257,17.699,22.734,13,9.5)
  grove(65.379,59.275,15.366,19.25,8,8.872)
  verge(53.64,67.78,1.313,12.918,39)
  for(let j=0;j<7;j++)bush(45.739,.011,51.55+2.849*j,1.313)
  for(let i=0;i<3;i++){
    tree(-48.13-i*6.189,48.512,9.83,.883)
    bench(-45.372,51.48+i*6.268,Q)
  }
  for(let i=0;i<12;i++)bush(36.988+.69*i,.017,73.214,1.252)
}

export function ball(){
  // A leather basketball with continuous dark seams.
  local(-36.908,.152,-28.943,1.17,()=>{
    const r=.122,point=(a,b)=>[Math.sin(a)*Math.cos(b)*r,Math.cos(a)*r,Math.sin(a)*Math.sin(b)*r]
    for(let j=0;j<12;j++)for(let k=0;k<24;k++){
      const a=.004+j*(PI-.008)/12,b=k*TAU/24,step=(PI-.008)/12
      quad(point(a,b),point(a+step,b),point(a+step,b+TAU/24),point(a,b+TAU/24),0xb24e25,7)
    }
    for(const angle of [0,Q])local(0,0,0,angle,()=>loop(0,0,0,.123,.0025,0x2b241a,true,22))
    loop(0,0,0,.123,.0026,0x332619)
  })
}
