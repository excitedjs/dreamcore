import {stockShelves} from '../details/stock.js'
import {merchandise} from '../details/merchandise.js'
import {roofDetail} from './rooftops.js'
import {shopLettering} from '../details/lettering.js'
import {Q,PI,TAU,local,lod,rand,pick,vary,box,block,quad,flat,panel,rod,column,tube,solid,light,wire,loop,card,M,FX} from '../geometry.js'
import {tuft,verge,tree,bush,pot,bicycle,awning,bench,laundry,notice,lamp} from '../props.js'

const green=0x37625a, metal=0x646a60, dark=0x3b403c, wood=0x785036
function windowUnit(x,y,z,w,h,far=false,bars=false,lampChance=.36){
  const paint=pick([0x395953,0x4e6359,0xbbbbab,0x717775,0x45706f,0x52493a])
  const c=pick([0,0,1,2,3,4,5,5,6,7,8]),lit=rand()<lampChance
  const tint=lit?vary(0xbab3a4,rand(.72,1.06)):vary(0x85948f,rand(.52,1.07))
  const p=far?.052:.07
  panel(x,y,z+.028,w,h,'curtain'+c,tint,FX.glass,lit?rand(.48,1.47):0)
  if(far){
    box(x,y-h*.5,z+.09,w+.13,.087,.21,0xaba99d,3)
    panel(x,y,z+.054,.049,h,-1,paint)
    panel(x,y+h*.23,z+.055,w,.073,-1,paint)
    return
  }
  box(x,y-h*.5-.048,z+.04,w+.3,.137,.39,0xada994,7)
  box(x,y+h*.5+.05,z+.086,w+.23,.112,.259,0xa39c8c,7)
  for(const k of [-1,1]){
    box(x+k*(w/2+.056),y,z+.053,.129,h+.077,.158,0xb5b4a4,7)
    box(x+k*(w/2-.033),y,z+.057,p,h,.096,paint,10)
    box(x,y+k*(h/2-.029),z+.066,w,.072,.086,paint,10)
  }
  box(x,y+h*.244,z+.081,w,.054,.073,paint,10)
  for(let k of [-1,1])box(x+k*w*.161,y,z+.084,.058,h,.078,paint,10)
  if(bars){
    lod(1,()=>{
      for(let i=0;i<=9;i++)box(x-w*.523+i*w*1.046/9,y,z+.243,.019,h+.098,.025,metal,10)
      for(const k of [-1,1,0])box(x,y+k*h*.429,z+.25,w+.17,.026,.038,metal,10)
    })
  }else if(rand()<.18){
    // Outward opening steel window.
    local(x-w*.48,y-h*.12,z+.094,-.97,()=>{
      const W=w*.31,H=h*.676
      panel(W*.5,0,0,W,H,-1,0x879e98,1)
      for(let i of [0,1]){
        box(i*W,0,0,.051,H,.064,paint,10)
        box(W*.5,(i-.5)*H,0,W,.052,.064,paint,10)
      }
    })
  }
}
function aircon(x,y,z){
  const c=vary(0xcac9b9)
  // Folded, weathered enamel casing; the service cover is on the right.
  box(x,y,z,.87,.563,.41,c,M.paint,FX.metal)
  panel(x-.12,y,z+.206,.505,.497,M.iron,0x343c3a)
  panel(x+.29,y+.13,z+.207,.138,.062,-1,0x365965)
  for(let k of [-1,1]){
    box(x+.35*k,y-.321,z,.045,.061,.548,0x716b5d,M.iron,FX.metal)
    rod([x+k*.35,y-.316,z+.2],[x+k*.35,y-.56,z-.21],.02,0x716b5d,M.iron,4,.02,FX.metal)
  }
  tube([[x+.43,y-.075,z],[x+.605,y-.116,z],[x+.62,y-.54,z-.106],[x+.513,y-.627,z-.235]],.032,0xb5aa8e,M.paint,5)
  lod(1,()=>{
    // Dark condenser fins and a raised circular wire guard over the fan.
    for(let i=0;i<9;i++)panel(x-.12,y-.19+i*.047,z+.209,.46,.008,M.iron,0x56605a,FX.metal)
    loop(x-.12,y,z+.225,.205,.008,0x777e74,true,12)
    for(let i=-2;i<=2;i++){
      const dy=i*.068, half=Math.sqrt(.198*.198-dy*dy)
      rod([x-.12-half,y+dy,z+.226],[x-.12+half,y+dy,z+.226],.0045,0x8b8f80,M.iron,4,.0045,FX.metal,0,false)
    }
    // Narrow joints, fasteners and cable stay visible only at close range.
    panel(x+.202,y,z+.208,.008,.49,-1,0x86877a)
    panel(x+.31,y-.185,z+.208,.18,.006,-1,0x929286)
    for(const dx of [-.39,.39])for(const dy of [-.24,.24])
      panel(x+dx,y+dy,z+.208,.012,.012,-1,0x555b53,FX.metal)
    tube([[x+.435,y-.14,z-.025],[x+.565,y-.2,z-.035],[x+.57,y-.51,z-.13],[x+.5,y-.6,z-.22]],.009,0x383a34,-1,4)
  })
}
function balcony(x,y,z,w,level){
  const paint=pick([0x628274,0xafb39c,0xbfb097,0x87978d,0x586f67])
  const clad=rand()<.53, enclosure=rand()<.24
  box(x,y+.056,z+.59,w,.194,1.42,0xb4b09c,7)
  if(clad||enclosure){
    box(x,y+.606,z+1.219,w,.921,.164,paint,rand()<.4?14:3,10)
    for(let k of [-1,1])box(x+k*(w*.5-.079),y+.61,z+.57,.154,.91,1.18,paint,3)
  }else{
    const N=Math.floor(w/.146)
    for(let i=0;i<=N;i++)box(x-w*.5+w*i/N,y+.64,z+1.249,.024,1.003,.027,green,10)
    for(let k of [-1,1])for(let i=1;i<=7;i++)box(x+k*w*.5,y+.646,z+.16*i,.025,1,.029,green,10)
  }
  box(x,y+1.119,z+1.258,w+.09,.098,.195,metal,7)
  for(let k of [-1,1]){
    box(x+k*(w*.5-.025),y+1.117,z+.63,.08,.078,1.26,metal,10)
    box(x+k*(w*.5-.035),y+1.98,z+1.226,.069,1.89,.064,green,10)
  }
  if(enclosure)windowUnit(x,y+1.957,z+1.206,w-.17,1.636,true,false,.6)
  else {
    if(rand()<.51)laundry(x,y+2.562,z+1.37,w*.94)
    if(rand()<.4)pot(x-w*.33,y+1.166,z+1.239,.31)
  }
  if(rand()<.165)awning(x,y+2.88,z+1.24,w+.19,.63,level%2===0)
}
function lobby(w,d){
  // Open passage through a residential slab, with inset entry doors.
  flat(0,.049,0,w,d,0x918c79,2)
  box(0,3.021,0,w,.141,d,0xd8d2be,3)
  for(let k of [-1,1]){
    box(k*(w/2-.038),.692,0,.085,1.36,d+.11,0x587a69,12)
    box(k*(w/2-.04),1.427,0,.095,.089,d+.1,0x475046,10)
    local(-k*(w/2-.068),0,0,k*Q,()=>{
      for(let dz of [-2.61,2.61]){
        box(dz,1.1,0,1.28,2.23,.119,0x453e37,10)
        box(dz,1.098,.068,1.134,2.16,.069,green,12)
        for(let j=0;j<4;j++)box(dz,.35+j*.486,.113,.963,.396,.033,0x365a54,10)
        box(dz+.389,.993,.148,.166,.059,.129,0xc1995b)
        panel(dz,1.528,.142,.339,.339,'door')
        panel(dz,2.381,.105,.458,.166,'enter')
      }
      if(k===1)panel(0,1.572,.072,.832,.618,'notice')
      else for(let j=0;j<5;j++)for(let p=0;p<3;p++){
        box((j-2)*.294,1.36+p*.233,.114,.28,.212,.134,vary(0x345c55),10)
        panel((j-2)*.294,1.406+p*.233,.19,.205,.022,-1,0x222826)
      }
    })
  }
  for(let z of [-4,0,4]){
    box(0,2.908,z,w,.226,.253,0xb8b3a4,7)
    box(0,2.776,z,1.137,.077,.138,0xefffda,-1,FX.lamp,3)
    light(0,2.56,z,.92,1)
  }
}
export function house(x,z,yaw,num,levels=5,slots=9,far=false,depth=10.2){
  const pitch=3.6,w=slots*pitch,half=w/2,d=depth/2,gap=3.55,h=levels*3.05
  const brick=pick([0,1,2,3]),mat=[3,5,6,3][brick],col=[0xc1baa5,0xb2957c,0x995d47,0xccc4ae][brick]
  const sill=[0x68756a,0x82786a,0x958974,0x66817a][brick]
  local(x,0,z,yaw,()=>{
    const passage=!far
    if(passage){
      for(let k of [-1,1]){
        const a=k*(w+gap)*.25
        block(a,1.52,0,(w-gap)*.5,3.04,depth,col,mat,10)
        box(a,.645,0,(w-gap)*.5+.038,1.29,depth+.043,sill,4,10)
      }
      block(0,3.02+(h-3.02)*.5,0,w,h-3.02,depth,col,mat,10)
      lobby(gap,depth)
    }else block(0,h/2,0,w,h,depth,col,mat,10)
    box(0,h+.148,0,w+.57,.362,depth+.64,0x999587,7)
    box(0,h+.38,0,w+.34,.166,depth+.44,0x756f62,7)
    for(const side of [-1,1]){
      const pitchRoof=far?1.03:.81
      quad([-half-.29,h+.47,d*side],[half+.29,h+.47,d*side],[half+.29,h+.47+pitchRoof,0],[-half-.29,h+.47+pitchRoof,0],0x575956,11)
      box(0,h+.659,side*d,w+.012,.468,.191,0xb4ad99,7)
      box(0,h+.907,side*d,w+.23,.088,.326,0x938f85,7)
      if(!far)for(const g of [-1,1]){
        box(g*w*.281,h+1.04,side*2.745,.651,1.403,.636,0x9d8d74,5)
        box(g*w*.281,h+1.775,side*2.745,.8,.14,.785,0x635f58,7)
      }
    }
    for(const side of [1,-1])local(0,0,d*side,side>0?0:PI,()=>{
      const distant=far||side<0
      const bal=[]
      for(let j=0;j<slots;j++)bal[j]=!distant&&(j===1||j===slots-2||j===Math.floor(slots/2)-1||j===Math.floor(slots/2)+1)
      for(let l=0;l<levels;l++){
        const y=3.05*l
        if(!far){
          box(0,y+2.983,.014,w+.1,.123,.204,vary(0xb5aa94),7)
          if(l===0)box(0,3.023,.7,5.29,.188,1.68,0xbab6a8,7)
        }
        for(let j=0;j<slots;j++){
          const X=pitch*(j-(slots-1)*.5),mid=j===(slots-1)/2
          if(l===0&&mid&&passage)continue
          if(mid&&passage){
            windowUnit(X,y+1.39,0,1.375,2.03,distant,true,.46)
          }else if(l>0&&bal[j]){
            windowUnit(X,y+1.41,0,2.516,2.26,false,false,.48)
            balcony(X,y+.025,0,3.292,l)
          }else{
            windowUnit(X,y+1.611,.002,rand(1.76,2.08),1.648,distant,l===0||rand()<.14)
            if(!distant&&rand()<.56&&j<slots-1&&!mid)aircon(X+1.386,y+.861,.27)
            if(!distant&&rand()<.19)awning(X,y+2.554,.127,2.34,.875,rand()<.5)
            if(!distant&&l===0&&rand()<.39)pot(X+.37,y+.783,.27,.327)
          }
        }
      }
      if(!far){
        for(let i of [-1,1]){
          for(const xx of [i*(half-.171),i*1.91]){
            column(xx,.26,.143,.07,h-.11,0x989c8f,10,7)
            rod([xx,.26,.143],[xx,.11,.395],.075,0x727768,10)
            for(let j=0;j<=levels;j++)box(xx,j*3.05+.32,.14,.19,.061,.19,dark,10)
          }
          box(i*(gap*.5+.17),1.28,.091,.338,2.59,.324,0x8c8977,7)
        }
        panel(0,3.375,.216,1.048,.396,'enter')
        panel(2.657,2.126,.063,.68,.437,'no'+(num%9))
        panel(-2.417,1.647,.077,.674,.514,'notice',0xe4dac2)
        box(-1.051,2.834,1.012,.171,.158,.171,0xecd4a2,-1,3,4)
        light(-1,2.65,1.073,.77)
      }
    })
    for(let i of [-1,1])local(i*half,0,0,i*Q,()=>{
      for(let k=0;k<levels;k++){
        const y=3.05*k
        for(let side of [-1,1]){
          windowUnit(side*2.921,y+1.73,.025,1.57,1.467,far||k>2,k===0)
        }
        if(!far)box(0,y+2.975,.045,depth,.084,.121,0xc3bba5,7)
      }
      if(!far){
        panel(0,h-2,.072,1.572,.967,'no'+(num%9))
        column(-.92,.09,.104,.067,h+.1,0x695e47,10)
        column(1.023,.09,.104,.05,h+.1,0x817b6d,10)
      }
    })
    if(!far) for(let j=0;j<5;j++){
      const xx=rand(-w*.44,w*.44),hh=h+rand(2.64,4.07)
      column(xx,h,.3,.034,hh-h,0x584f42)
      rod([xx-1,hh,.3],[xx+1,hh,.3],.021,dark)
      for(let k=0;k<6;k++)rod([xx-.8+k*.323,hh,-.28],[xx-.8+k*.323,hh,.88],.013,dark,-1,4)
    }
  })
  if(far)roofDetail(x,z,yaw,levels,slots,depth)
}
function bottles(x,y,z,rows,num){
  for(let k=0;k<rows;k++)for(let j=0;j<num;j++){
    const X=x+j*.088,Z=z+k*.091
    const c=pick([0xca5810,0x29734c,0xb84515,0x4c351f])
    const label=pick([0xe6c05e,0xf0ddb3,0xb13825])
    column(X,y,Z,.038,.164,c,-1,8,.036,17)
    column(X,y+.164,Z,.036,.065,c,-1,8,.016,17)
    column(X,y+.229,Z,.016,.05,c,-1,8,.014,17)
    column(X,y+.279,Z,.018,.013,0xc0aa75,-1,8,.018,FX.metal)
    column(X,y+.074,Z,.039,.05,label,-1,8,.039,18)
    lod(2,()=>{
      column(X,y+.004,Z,.0385,.011,c,-1,8,.0385,17)
      column(X,y+.267,Z,.017,.009,c,-1,8,.017,17)
      column(X,y+.286,Z,.0185,.006,0xd2bf91,-1,12,.0185,FX.metal)
      for(let t=0;t<4;t++){
        const a=t*TAU/4
        column(X+Math.cos(a)*.018,y+.279,Z+Math.sin(a)*.018,.002,.01,0x887958,-1,4)
      }
      const accent=label===0xb13825?0xe7d6ac:0x9a3e2c
      panel(X,y+.111,Z+.0396,.043,.004,-1,accent,18)
      panel(X,y+.087,Z+.0397,.043,.003,-1,accent,18)
      panel(X,y+.1,Z+.0398,.023,.013,-1,accent,18)
      panel(X-.013,y+.08,Z+.0399,.008,.002,-1,0x8f8169,18)
    })
  }
}
function cooler(x,z){
  local(x,.09,z,0,()=>{
    block(0,.412,0,1.512,.821,.818,0xd3dad3,12)
    box(0,.721,0,1.56,.1,.846,0x307e86,10)
    for(let k of [-.373,.373]){
      box(k,.864,0,.714,.063,.739,0xa7b9b8,10)
      box(k,.92,.281,.21,.063,.04,0x445351,10)
    }
    panel(0,.433,.413,1.153,.293,'fridge')
  })
}
export function shop(){
  // The front looks west into the avenue. The south return wall is seen on approach.
  local(8.91,0,13.15,-Q,()=>{
    const w=9.6,d=6.36
    flat(0,.094,0,w,d,0xaba797,2)
    block(0,1.9,-3.141,w,3.8,.18,0xcabc98,3,10)
    for(let s of [-1,1])block(s*4.727,1.87,0,.19,3.74,d+.06,0xc9be99,3,10)
    for(let s of [-1,1]){
      block(s*3.774,1.6,3.063,2.046,3.2,.221,0xc8bb94,3,10)
      box(s*3.774,.609,3.176,2.04,1.21,.049,0x52736b,12)
      panel(s*3.788,1.705,3.211,1.031,1.542,s===1?'ad0':'ad1')
      box(s*2.734,1.47,3.204,.161,2.94,.164,green,10)
      for(let i=0;i<4;i++)pot(s*(3.3+i*.389),.077,3.542,rand(.273,.418))
    }
    box(0,3.389,3.056,5.72,.93,.228,0xc0b393,3)
    block(0,3.786,0,w+.62,.256,d+.81,0x898773,7)
    box(0,3.981,0,w+.33,.16,d+.666,green,10)
    box(0,3.563,3.467,7.236,1.372,.237,0x65251c,10)
    shopLettering(0,3.563,3.601,7.183,1.331)
    awning(0,3.001,3.265,9.523,1.751,true)
    for(let k of [-1,1]){
      box(k*2.362,3.109,3.585,.067,.21,1.051,metal,10)
      box(k*2.362,3.212,4.068,.533,.085,.113,0xffdfa9,-1,3,3)
      light(k*2.362,3.514,4.266,.71)
    }
    local(4.833,0,3.696,Q,()=>{
      box(0,2.784,0,.916,2.236,.168,red,10)
      panel(0,2.784,.093,.871,2.211,'cold',0xffedd3,12,.92)
      local(0,0,-.098,PI,()=>panel(0,2.784,0,.871,2.21,'cold',0xffedd3,12,.92))
      box(0,4.008,0,.989,.085,.23,green,10)
      light(0,2.691,.385,.74)
    })
    local(4.836,0,0,Q,()=>{
      box(0,.611,0,d,1.208,.035,green,12)
      windowUnit(.792,1.691,.035,2.911,1.484,false,true,.85)
      panel(-1.788,1.849,.062,1.077,1.627,'ad0')
      panel(2.703,2.008,.068,.574,1.802,'phone',0xffffff,12,.74)
      shopLettering(0,3.083,.063,3.694,.777)
      // Hand-painted beverage advertisement below the windows.
      panel(.733,.554,.039,2.63,.733,'box',0xcfcbb7)
      bench(.694,.836,0)
    })
    // Deep shelves, shelves on the returns, a counter, crates and an old freezer.
    for(let k of [-1,1]){
      block(k*2.144,1.528,-2.741,4.24,2.867,.564,green,10)
      stockShelves(k*2.144,1.551,-2.438,4.133,2.77,k<0?0:1,0xfdf1d6,.11)
      for(let i=0;i<=6;i++)box(k*2.144,.154+i*.464,-2.394,4.258,.041,.215,green,10)
      local(k*4.533,0,0,-k*Q,()=>{
        stockShelves(0,1.484,.099,4.885,2.658,k<0?2:3,0xe1d3b5,.07)
        block(0,.451,.389,4.9,.76,.658,green,12)
        for(let j=0;j<5;j++)box(0,.83+.495*j,.184,4.92,.065,.331,wood,M.wood)
        bottles(-1.7,.884,.573,1,8)
      })
      box(k*2.122,3.537,-.059,2.34,.091,.183,0xefeccf,-1,12,3)
      light(k*2.122,3.29,-.138,1.75,1)
    }
    block(.44,.583,.135,5.02,.968,.794,0x557675,12)
    box(.44,1.099,.135,5.17,.097,.845,0xb49b72,M.wood)
    for(let j=0;j<3;j++)stockShelves(-1.176+j*1.613,.644,.538,1.526,.737,4+j,0xa29f8e,.018)
    bottles(-1.889,1.148,-.059,3,8)
    for(let j=0;j<4;j++){
      column(1.256+j*.347,1.149,.152,.156,.302,pick([0xd5a74e,0xc2643b,0xe99c26]),7,15,.135)
      column(1.256+j*.347,1.456,.152,.135,.04,0x99301d,10,16)
    }
    for(let x of [-2.14,0,2.14])box(x,2.988,3.277,.109,.18,.201,metal)
    panel(-3.48,1.966,2.929,.84,1.243,'ad2')
    cooler(-1.547,3.951)
    for(let n=0;n<2;n++){
      const xx=1.742+n*.716
      block(xx,.246,4.033,.658,.373,.493,red,10)
      panel(xx,.258,4.289,.585,.186,'box')
      lod(1,()=>bottles(xx-.263,.306,3.884,4,7))
    }
    bicycle(3.621,4.43,.176,0x475958)
    merchandise()
  })
  bicycle(8.78,19.72,-.11,0x333937)
  pot(6.138,.055,18.387,.609)
  verge(11.544,18.367,1.372,.46,17)
}
const red=0xa52d1f
