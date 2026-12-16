import {PI,TAU,Q,begin,finish,local,lod,rand,pick,vary,box,block,rod,column,flat,quad,panel,wire,tube,solid,light,card,loop,M,FX} from './geometry.js'
import {tree,bush,verge,tuft,grove,lamp,bench,bicycle,laundry,powerLines,notice,pot,awning} from './props.js'
import {house,shop} from './districts/houses.js'
import {school} from './districts/school.js'
import {cloudStair,ball} from './districts/cloudstair.js'
import {poolMemory} from './details/poolmemory.js'
import {pool} from './districts/pool.js'
import {station} from './districts/station.js'
import {meadow} from './districts/meadow.js'
import {groundlife} from './details/groundlife.js'
import {streetlife} from './details/streetlife.js'
import {skyline} from './districts/skyline.js'

function tower(x,z){
  const concrete=0xbab8a4, rail=0x765c4b
  local(x,0,z,0,()=>{
    column(0,0,0,2.631,.58,0x8b8275,7,32)
    column(0,.55,0,2.138,13.105,concrete,3,36,1.555,FX.wall)
    solid(0,6,0,3.72,14,3.72)
    for(let j=0;j<8;j++){
      const h=.61+j*1.562,r=2.175-j*.07
      column(0,h,0,r,.082,0xa39e89,7,36)
    }
    for(let s=0;s<4;s++)local(0,0,0,s*Q,()=>{
      for(let j=0;j<3;j++){
        const y=3.33+3.44*j,z=2.16-j*.154
        box(0,y,z-.165,.671,1.13,.121,0x293e3d,10)
        for(let i=-1;i<=1;i++)box(i*.234,y,z-.077,.056,1.13,.072,rail,10)
        box(0,y-.577,z-.09,.863,.102,.291,0x989383,7)
      }
      local(0,0,0,.57,()=>{
        rod([0,.26,2.212],[0,13.688,1.692],.081,0x926046,10,10)
      })
    })
    column(0,13.5,0,1.739,2.84,concrete,7,48,4.376)
    column(0,16.243,0,4.54,.266,0x917b65,7,48)
    column(0,16.419,0,4.258,4.874,0xd3c9b3,3,48,4.31,FX.wall)
    for(let h of [16.643,20.816])column(0,h,0,4.334,.247,0xaf4d37,12,48)
    column(0,21.243,0,4.593,.386,0xa89c89,7,48)
    column(0,21.631,0,4.366,.917,0x75766d,7,48,.722)
    column(0,22.475,0,.745,.447,0x8d8a80,7,16)
    for(let j=0;j<3;j++)local(0,0,0,j*TAU/3-.19,()=>{
      panel(0,19.39,4.337,1.583,1.526,'star')
      panel(0,17.996,4.334,2.665,1.263,'tower')
      panel(0,17.165,4.328,1.629,.45,'years')
    })
    loop(0,22.52,0,4.379,.031,rail,false,48)
    loop(0,22.056,0,4.379,.024,rail,false,48)
    for(let i=0;i<36;i++)column(4.379*Math.cos(TAU*i/36),21.392,4.379*Math.sin(TAU*i/36),.025,1.136,rail,10,5)
    local(0,0,0,1.361,()=>{
      for(let i of [-.283,.283])column(i,.51,2.42,.03,13.6,rail,10,6)
      for(let y=.7;y<14.1;y+=.31)box(0,y,2.436,.604,.04,.056,rail,10)
      tube([[0,13.94,2.42],[0,16.41,4.693],[0,22.704,4.693],[0,22.704,4.13]],.053,rail,10)
      for(let y=16.48;y<22.5;y+=.33)box(0,y,4.688,.615,.034,.04,rail)
    })
    column(0,22.82,0,.033,4.337,0x726853)
    column(0,27.12,0,.088,.169,0xff4020,-1,8,.087,12,3)
    box(0,1.522,2.191,1.441,2.179,.204,0x47534f,10)
    panel(0,1.663,2.307,.476,.318,'notice')
    box(0,2.712,2.227,1.831,.169,.814,0x8d8e7d,7)
    light(0,2.478,2.668,.745)
  })
}
function street(){
  // The central lane, broken sidewalks, kerbs, drains and repairs.
  flat(0,0,0,810,810,0x706d66,0,FX.wet,5.64)
  for(let side of [-1,1]){
    for(const [from,to] of [[-73,-6.38],[6.27,45.567]]){
      const len=to-from,mid=(from+to)/2
      flat(6.094*side,.052,mid,4.103,len,0x988d79,2,FX.wet,3.2)
      for(let i=0;i<Math.floor(len/1.15);i++){
        const z=from+.569+i*1.15
        box(4.051*side,.041,z,.208,.142,1.124,vary(0xa79e8e),7)
        if(i%9===3)flat(3.713*side,.012,z,.487,.767,0x908f83,'drain')
      }
      for(let i=0;i<85;i++){
        const z=rand(from,to)
        local(side*rand(3.56,4.15),.012,z,rand(0,TAU),()=>{
          const size=rand(.056,.157)
          flat(0,0,0,size,size*.67,vary(0xcea765),'leaf')
        })
      }
      for(let j=0;j<len*.26;j++)tuft(4.233*side,.047,rand(from,to),rand(.131,.556))
    }
  }
  // The former floating pavement repairs now share the road material and depth.
  // Keep later seeded arrangements stable.
  for(let i=0;i<17*5;i++)rand()
  for(let z of [34,9,-19,-52]){
    column(-2.7,.002,z,.389,.021,0x3f433e,10,28)
    loop(-2.7,.022,z,.304,.011,0x606158)
    for(let i=-3;i<=3;i++)box(-2.7,.023,z+i*.063,.434-Math.abs(i)*.051,.008,.016,0x777361)
  }
  for(let i=-4;i<=4;i++)flat(i*.835,.009,5.934,.382,2.158,0xb7ae94,7,FX.wet)
  powerLines(-4.535,[42,16.64,-10.68,-37.15,-63.46])
  for(const z of [-54.71,-25.553,-6.642,7.091,26.844,43.979])lamp(5.157,z,-Q)
  for(const z of [16.66,41.997]){
    wire([-4.54,7.387,z],[12.45,9.536,z-5.563],1.258,.017)
    wire([-4.54,7.217,z],[12.45,9.441,z-5.433],1.334,.014)
    wire([-4.54,5.38,z],[-10.674,6.266,z<20?19.58:z-3.454],.874,.023)
  }
  wire([-4.536,8.54,-10.675],[12.453,9.594,9.186],1.62,.017)
  local(-4.81,0,6.41,Q*.28,()=>{
    column(0,0,0,.053,3.016,0x6a6859,10,8)
    box(0,2.695,0,1.688,.471,.071,0x65665b,7)
    panel(0,2.694,.041,1.619,.438,'alley')
    solid(0,1,0,.12,2,.12)
  })
}
function garden(){
  // Behind the flats, a small exercise yard with swings, ping-pong and a slide.
  const red=0xad4232,blue=0x336379,yellow=0xd1a849
  local(43,0,23.5,0,()=>{
    flat(0,.051,0,26,25,0x998568,7,2)
    for(let k of [-1,1]){
      local(7.613,.04,k*5.283,0,()=>{
        const green=0x235752
        block(0,.722,0,2.74,.086,1.52,green,10)
        for(let a of [-1,1]){
          box(a*.93,.368,0,.21,.719,1.184,0x80847a,7)
          box(a*1.353,.77,0,.034,.012,1.518,0xe0dcca)
          box(0,.77,a*.744,2.739,.012,.031,0xe5e3d3)
        }
        box(0,.769,0,2.709,.01,.015,0xebe4cb)
        box(0,.854,0,.021,.169,1.701,0x8c9390,7)
      })
    }
    local(-2.933,.044,-5.822,PI*.13,()=>{
      for(let k of [-1,1]){
        tube([[k*3.008,.01,-1.309],[k*2.703,3.33,0],[k*3.008,.01,1.309]],.074,red,12,10)
        rod([k*2.779,2.171,-.464],[k*2.779,2.171,.464],.042,yellow)
        solid(k*2.898,1.22,0,.36,2.46,2.54)
      }
      rod([-2.976,3.335,0],[2.976,3.335,0],.097,blue,12,12)
      for(let j of [-1,0,1]){
        const a=j*1.662,s=rand(-.36,.34)
        for(let i of [-.357,.357])rod([a+i,3.313,0],[a+i,.57,s],.016,0x4c4b42)
        block(a,.561,s,.857,.079,.415,yellow,12)
      }
    })
    for(let j of [-1,1]){
      bench(-10.3,8.6*j,Q)
      lamp(-10.661,5.89*j,Q,4.69)
    }
    local(-2,.05,4.5,.12,()=>{
      for(let a of [-1,1]){
        for(let b of [-1,1])column(a*.63,0,b*.517,.059,3.134,red,12)
        tube([[a*.637,.08,-2.333],[a*.637,3.092,-.511],[a*.637,3.094,.552],[a*.637,2.384,.92],[a*.637,.435,4.874],[a*.637,.418,5.367]],.104,yellow,12,10)
        rod([a*.579,.022,-1.672],[a*.579,2.248,-.556],.058,blue,12)
      }
      box(0,2.165,0,1.392,.13,1.267,red,12)
      for(let j=0;j<8;j++)box(0,.277*j+.224,-1.627+j*.145,1.153,.072,.206,blue,12)
      quad([-.632,.285,4.902],[.632,.285,4.902],[.632,2.222,.583],[-.632,2.222,.583],0x8eaeac,10,6)
      box(0,.271,5.17,1.304,.046,.619,0x8eaeac,10)
      solid(0,1.11,1.573,1.48,2.51,6.46)
      column(0,3.141,0,1.21,.761,red,12,8,.097)
    })
  })
  grove(42,7.687,25,4.178,4,8)
  grove(45,39.076,29,4.707,4,7.87)
  notice(30.88,13.767,-Q)
  for(let i=0;i<9;i++)bush(57.1,.01,9.178+i*3.334,1.42)
}
function estate(){
  house(-15.721,23,Q,2,5)
  house(17.6,23,-Q,3,6)
  house(-64.1,23,Q,0,5)
  house(66.4,23,-Q,5,5)
  shop()
  grove(-8.531,12.452,3.329,11.414,2,8.55)
  grove(-8.522,32.832,3.418,12.962,2,10.289)
  grove(9.279,33.272,5.448,12.62,3,8.719)
  for(let i=0;i<7;i++){
    bush(-6.766,.051,8.1+i*1.534,1.11)
    bush(6.744,.052,28.64+i*1.807,1.28)
  }
  bench(-6.245,14.04,Q)
  bicycle(-5.833,19.692,1.102,0x214545)
  bicycle(-6.098,20.828,1.513,0x413b3a)
  bicycle(6.921,26.039,-1.34,0x7b3725)
  notice(-6.932,27.348,Q)
  for(let k of [-1,1]){
    const a=k<0?-20.87:22.79
    for(let j of [-1,1]){
      const zz=23+j*8.76
      flat(a+k*1.886,.042,zz,3.822,13.863,0x918b80,2,2)
      pot(a+k*1.777,.057,zz-j*6.313,.468)
      lamp(a+k*3.314,zz,k*Q)
      bicycle(a+k*2.862,zz-j*4.277,1.122)
    }
  }
  // Service garden, a bicycle shelter and drying yard in the western court.
  grove(-39.7,13.85,20.23,12.214,6,8.83)
  grove(-50.72,36.5,4.618,11.31,3,7.995)
  bench(-34.233,20.578,0); bench(-44.983,20.577,0)
  local(-37.44,0,37.82,PI,()=>{
    flat(0,.028,0,14.33,4.612,0x726d65,7,2)
    for(let i=-2;i<=2;i++)for(let j of [-1,1]){
      column(i*3.464,0,j*1.805,.063,2.626,0x517463,10)
      solid(i*3.464,1,j*1.805,.19,2,.19)
    }
    quad([-7.372,2.313,2.192],[7.372,2.313,2.192],[7.372,2.877,-2.192],[-7.372,2.877,-2.192],0x497170,13)
    panel(0,2.373,2.213,1.621,.394,'bikes')
    for(let i=-3;i<=3;i++)bicycle(i*1.7,-.189,rand(1.109,1.548),vary(0x394643))
    light(0,2.232,0,.993,1)
  })
  for(let i of [-1,1]){
    for(let j of [-1,1])column(-39.813+i*6.69,.01,28.259+j*1.257,.038,2.42,0x8c8575,10)
    laundry(-39.813,2.318,28.259+i*1.257,13.36)
  }
  garden()
}
function north(){
  tower(10.762,-44.56)
  grove(13.39,-18.685,9.45,16,4,8.2)
  grove(12.172,-60.912,8.559,11.351,3,9.33)
  tree(16.912,-39.345,8.864,1.12)
  verge(11.152,-44.597,8.289,6.47,93)
  bush(8.684,.072,-42.352,1.413)
  bush(12.427,.072,-42.271,1.861)
  lamp(14.678,-40.943,-Q)
  notice(13.336,-9.28,0)
  for(let i of [-1,1]){
    block(i*6.028,2.794,-71.377,1.165,5.592,1.179,0xa59075,5)
    box(i*6.028,5.686,-71.377,1.461,.206,1.448,0x8b8a78,7)
    column(i*6.028,5.79,-71.377,.253,.572,0xf0dbbd,-1,10,.245,3,3)
    light(i*6.028,6.062,-70.913,1.529)
    block(i*7.78,1.206,-71.377,2.54,2.433,.434,0x8a7165,5)
  }
  box(0,5.097,-71.367,11.369,.255,.278,0x556058,10)
  box(0,6.008,-71.367,11.369,.188,.29,0x556058,10)
  panel(0,5.831,-71.091,10.028,2.104,'factory',0xffeedb,12,.243)
}
function planting(){
  for(const [x,z,h,w] of [[25.46,-54.553,8.43,.85],[25.51,-29.851,7.91,.91],[-14.75,-29.66,9.274,1.07],[-17.9,-37.18,8.11,.85],[-16.24,-15.65,6.8,1.08],[-13.7,-54.37,8.61,.965],[-68.33,-35.91,9.7,.94],[-66.28,-27.57,8.81,1.233],[-67.56,-17.63,9.214,.816],[-54.24,-13.58,8.76,1.208],[-43.881,-11.665,8.74,.937],[-31.714,-12.353,6.547,.897]]){
    tree(x,z,h,w)
    verge(x,z,3,2.45,28)
  }
  for(let j=-3;j<=3;j++)bush(61.6+1.31*j,.052,-61.19,1.35)
  for(let j=0;j<8;j++){
    bush(-12.37,.01,-18-j*2.9,1.51)
    bush(-40-j*3.16,.01,-10.55,1.67)
  }
}
function background(){
  // Peripheral blocks, stacks and layered hills close the horizon from the roof.
  for(let i of [-1,1]){
    for(let j=-2;j<=2;j++){
      house(92*i,j*42,-i*Q,6,Math.floor(rand(4,8)),11,true,11)
      if(i<0&&Math.abs(j)<=1)continue
      house(j*43,94*i,i<0?0:PI,7,Math.floor(rand(4,7)),11,true)
    }
  }
  for(let i=0;i<3;i++){
    const x=-36+i*28
    box(x,5.286,-91,26.992,10.575,14.634,0x958677,5)
    for(let j=0;j<3;j++)for(let k=0;k<7;k++){
      panel(x+(k-3)*3.661,1.944+j*3.133,-83.663,2.438,1.949,'curtain6',0x829698,1,rand()<.35?.933:0)
    }
  }
  for(let i=0;i<3;i++){
    const x=-9.6+i*9.66,z=-106-i*3,h=29+rand(0,12)
    column(x,0,z,2.617,h,0xaf8267,5,16,1.31)
    for(let j=0;j<3;j++)column(x,h-1.51-3.11*j,z,1.436+j*.106,1.526,j%2?0xc8bda9:0xa64d38,3,16)
    column(x,h,z,1.506,.247,0x665245,7,16)
    column(x,h+.296,z,.125,.237,0xff5931,-1,6,.136,3,4)
  }
  for(let side of [-1,1]){
    for(let j=-4;j<=4;j++)for(let k=0;k<2;k++){
      const a=rand(76.887,81.532)*side,t=j*17+rand(-6,6)
      tree(a,t,rand(8.19,13.34),rand(.8,1.51),true)
      if(Math.abs(t)>9)tree(t,a,rand(7.7,13.25),rand(.9,1.41),true)
    }
    block(0,1.116,78.9*side,159.882,2.232,.559,0x917d68,5)
    block(78.9*side,1.116,0,.558,2.232,157.524,0x837567,5)
    box(0,2.27,78.9*side,159,.163,.668,0x736f61,7)
    box(78.9*side,2.27,0,.668,.163,158,0x736f61,7)
  }
  skyline()
}
export function makeWorld(){
  begin()
  street();estate();north();school();pool();station();planting();background();cloudStair();ball();streetlife();groundlife();meadow();poolMemory()
  return finish()
}
