import {PI,Q,TAU,local,rand,pick,vary,box,block,panel,quad,triangle,rod,column,
  solid,ground,light,M,FX} from '../geometry.js'

const brick=0x9b684e,plaster=0xbdb59f,cement=0x9a9789,steel=0x4e564e
const green=0x416b5b,cream=0xd6c9a6,rust=0x85523a
const strut=(a,b,r=.028,color=steel)=>rod(a,b,r,color,M.iron,5,r,0,0,false)
const polar=(a,y,r)=>[Math.sin(a)*r,y,Math.cos(a)*r]

// Horizontal courses wrap the shaft continuously. Preserve the scale of the
// brick and concrete grain as the radius changes, including at the seam.
function course(y,r,Y,R,color,material,n=24){
  const repeat=Math.max(1,Math.round(PI*(r+R)/3.2))
  for(let i=0;i<n;i++){
    const a=TAU*i/n,b=TAU*(i+1)/n
    quad(polar(a,y,r),polar(b,y,r),polar(b,Y,R),polar(a,Y,R),
      color,material,0,0,[i*repeat/n,-(y+Math.hypot(Y-y,R-r))/3.2,(i+1)*repeat/n,-y/3.2])
  }
}
function gallery(y,r,n){
  column(0,y-.117,0,r+.11,.117,steel,M.iron,n)
  for(let i=0;i<n;i++){
    const a=TAU*i/n,b=TAU*(i+1)/n
    strut(polar(a,y,r),polar(a,y+.862,r),.023)
    for(const h of [.42,.858])strut(polar(a,y+h,r),polar(b,y+h,r),.025)
    if(i%2===0)strut(polar(a,y-.12,r),polar(a,y-.83,r-.76),.036)
  }
}
function smokestack(){
  column(0,0,0,2.061,.582,cement,M.stone,20,1.87)
  solid(0,1.22,0,3.603,2.44,3.603)
  const radius=y=>1.78-y*.038
  const bands=[[3.12,brick],[8.82,0x995e45],[14.4,brick],[18.94,0x935a44],
    [20.45,cream],[21.97,0xa3412a],[23.48,cream],[25.02,0xa3412a],[25.72,0x50463e]]
  let y=.582
  for(const [next,col] of bands){
    course(y,radius(y),next,radius(next),col,M.redbrick,32)
    y=next
  }
  // Fired lip, sooty inside and an open flue.
  course(25.72,.866,26,.891,0x4b433a,M.brick,32)
  course(25.72,radius(25.72),25.72,.866,0x54473e,M.iron,32)
  course(26,.891,26,.648,0x403a35,M.brick,32)
  course(26,.648,23.92,.641,0x282623,M.brick,32)
  column(0,23.87,0,.654,.055,0x201f1c,M.plain,32)
  for(let i=0;i<8;i++){
    const h=2.6+i*2.65
    course(h,radius(h)+.024,h+.082,radius(h)+.024,steel,M.iron)
  }
  gallery(17.61,1.75,16)
  // The ladder stops at a landing on the service gallery.
  const rail=y=>radius(y)+.184
  for(const s of [-1,1])strut([s*.215,1.21,rail(1.21)],[s*.215,17.59,rail(17.59)],.03)
  for(let i=0;i<49;i++){
    const h=1.33+i*.331
    strut([-.216,h,rail(h)],[.216,h,rail(h)],.017)
    if(i%6===0)for(const s of [-1,1])strut([s*.215,h,rail(h)],[s*.215,h,radius(h)-.03])
  }
}

function reservoir(){
  column(0,0,0,1.981,.455,cement,M.stone,20,1.773)
  solid(0,1.255,0,3.329,2.51,3.329)
  course(.455,1.74,10.48,1.299,0xaea893,M.plaster)
  for(const h of [2.21,5.27,8.33]){
    const r=1.74-(h-.455)*.044+.04
    course(h,r,h+.154,r,0x877e6f,M.stone)
    for(let i=0;i<4;i++)local(0,0,0,i*Q,()=>{
      const z=r-.033
      box(0,h+.792,z,.551,.879,.114,0x737367,M.stone)
      panel(0,h+.792,z+.063,.43,.756,M.iron,0x3b4845)
      for(let j=0;j<3;j++)panel(0,h+.552+j*.251,z+.07,.45,.045,M.iron,steel)
    })
  }
  course(10.48,1.299,12.193,2.85,cement,M.stone,28)
  course(12.193,2.85,12.536,2.85,0x436966,M.paint,28)
  course(12.536,2.85,15.271,2.85,0xc0b59b,M.plaster,28)
  course(15.271,2.85,15.682,2.85,0x4d726d,M.paint,28)
  gallery(15.789,2.966,20)
  course(15.789,2.83,16.736,.452,0x8b897d,M.stone,28)
  column(0,16.736,0,.452,.287,steel,M.iron,12)
  column(0,17.023,0,.647,.109,0x646b61,M.iron,12,.315)
  // Cast ribs follow the flared bell below the tank.
  for(let i=0;i<14;i++)strut(polar(i*TAU/14,10.34,1.285),polar(i*TAU/14,12.184,2.88),.067,0x858174)
  for(const s of [-1,1]){
    column(s*1.8,0,-.172,.092,11.16,0x767d72,M.iron,8)
    for(let i=0;i<4;i++)box(s*1.622,1.39+i*2.591,-.172,.602,.074,.244,steel,M.iron)
  }
  box(0,13.98,2.784,1.787,.647,.207,0xccc0a7,M.plaster)
  panel(0,13.98,2.892,1.608,.538,'years')
}

// The steep side of each tooth is a continuous band of north lights.
function roofBay(x){
  const a=x-3.8,b=x+3.8,ridge=x-2.921,back=-9.621,front=1.577
  const h=6.182,H=8.174
  quad([ridge,H,front],[b,h,front],[b,h,back],[ridge,H,back],0x656969,M.roof)
  quad([a,h,front],[ridge,H,front],[ridge,H,back],[a,h,back],0x7d908b,M.plain,FX.glass,.39)
  for(const z of [back,front]){
    triangle([a,h,z],[b,h,z],[ridge,H,z],vary(brick),M.redbrick,FX.wall)
    strut([ridge,H,z],[b,h,z],.084,0x777669)
    strut([a,h,z],[ridge,H,z],.073,cement)
    for(let j=0;j<4;j++)panel(ridge+.82,6.664+j*.14,z+(z>0?.013:-.013),.692,.084,M.iron,0x4a5350)
  }
  box(ridge,H+.039,(back+front)/2,.204,.14,front-back+.163,steel,M.iron)
  for(let j=1;j<=12;j++){
    const z=back+j*(front-back)/13
    strut([a,h,z],[ridge,H,z],.048)
    if(j%2===0)strut([ridge,H+.016,z],[b,h+.016,z],.029,0x78776e)
  }
  strut([(a+ridge)/2,(h+H)/2,back],[(a+ridge)/2,(h+H)/2,front],.048)
}

function factoryWindow(x,y,w,h,n,m){
  const sx=w/n,sy=h/m,lit=rand()<.29?rand(.42,.71):0
  const tone=pick([0x7c8781,0x738683,0x6b807b,0x949480])
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
    const col=rand()<.046?0x514e42:vary(tone,rand(.82,1.132))
    panel(x+(i+.5-n/2)*sx,y+(j+.5-m/2)*sy,.024,sx,sy,M.plain,col,FX.glass,lit)
  }
  for(let i=0;i<=n;i++){
    const X=x-w/2+i*sx
    if(i%2===0||i===n)box(X,y,.061,.062,h+.128,.103,steel,M.iron)
    else panel(X,y,.042,.036,h,M.iron,steel)
  }
  for(let j=0;j<=m;j++){
    const Y=y-h/2+j*sy
    if(j===0||j===m)box(x,Y,.106,w+.263,.13,.268,cement,M.stone)
    else panel(x,Y,.069,w,.047,M.iron,steel)
  }
}

function workshop(){
  block(0,3.005,-4.09,37.642,6.01,10.58,brick,M.redbrick,FX.wall)
  box(0,6.096,-4.012,38,.172,11.244,cement,M.stone)
  for(let j=-2;j<=2;j++)roofBay(j*7.6)
  for(const s of [-1,1]){
    local(0,0,s===1?1.2:-9.38,s===1?0:PI,()=>{
      for(const k of [-1,1]){
        block(k*10.971,.529,.097,15.75,1.058,.216,0x807c6b,M.moss,FX.wall)
        for(let i=0;i<4;i++){
          const x=k*(5.25+i*3.82)
          factoryWindow(x,3.277,3.036,3.45,6,5)
          block(x-k*1.893,2.97,.125,.33,5.94,.292,cement,M.stone,FX.wall)
        }
        column(k*18.522,0,.186,.094,5.994,0x898477,M.iron,8)
      }
    })
    local(s*18.821,0,-4.09,s*Q,()=>{
      for(const x of [-2.48,2.48])factoryWindow(x,3.42,3.79,2.845,6,4)
    })
  }
  // The old freight entrance has two fluted steel leaves under a rain hood.
  block(0,2.21,1.334,5.98,4.42,.316,0x343e39,M.iron)
  for(const s of [-1,1]){
    box(s*1.403,2.111,1.546,2.782,4.159,.111,green,M.shutter)
    for(let i=0;i<5;i++)box(s*(.145+i*.642),2.109,1.626,.068,4.13,.072,0x365548,M.paint)
    for(const y of [.21,2.147,3.998])box(s*1.403,y,1.671,2.78,.111,.078,0x3b594a,M.iron)
    box(s*.251,1.161,1.707,.054,.425,.175,0x675d48,M.iron)
    strut([s*2.628,5.721,1.231],[s*2.628,4.548,3.114],.039)
  }
  block(0,4.461,2.28,6.811,.169,2.187,cement,M.stone)
  panel(0,5.208,1.228,4.831,.672,'slogan',0xdbc8a1)
}

function utilities(){
  // Boiler house and masonry flue to the base of the chimney.
  block(-23.39,2.19,3.61,6.58,4.38,6.25,0x967057,M.brick,FX.wall)
  box(-23.39,4.52,3.61,7.064,.28,6.612,cement,M.stone)
  block(-23.4,.733,-1.628,2.065,1.466,4.586,brick,M.redbrick)
  local(-23.39,0,6.735,0,()=>{
    for(const x of [-1.926,1.926])factoryWindow(x,2.524,1.953,1.796,4,3)
    block(0,1.264,.056,1.392,2.528,.124,steel,M.shutter)
    for(let i=0;i<6;i++)panel(0,1.65+i*.109,.122,1.08,.07,M.iron,0x303b36)
  })
  // Two steam headers carried across the service passage on a steel frame.
  for(const z of [1.46,1.922]){
    rod([-21.51,4.636,z],[-21.51,5.582,z],.153,rust,M.iron,10)
    rod([-21.51,5.582,z],[-17.604,5.582,z],.151,rust,M.iron,10)
    rod([-17.604,5.582,z],[-17.604,5.582,1.182],.154,rust,M.iron,10)
    for(let i=0;i<3;i++){
      const x=-21.097+i*1.482
      rod([x,5.582,z],[x+.078,5.582,z],.209,steel,M.iron,10)
    }
  }
  box(-20.293,5.376,1.69,.117,.117,1.154,steel,M.iron)
  box(-20.293,5.014,1.69,.117,.717,.117,steel,M.iron)
  // Elevated water main runs beside the hall at lintel height.
  const line=[[21.89,3.18,-2],[21.89,3.18,2.25],[16.28,3.18,2.25],
    [16.28,1.126,2.25],[16.28,1.126,1.228]]
  for(let i=1;i<line.length;i++)rod(line[i-1],line[i],.117,0x6b776d,M.iron,8)
  for(const x of [17.21,18.95,20.69]){
    block(x,.242,2.25,.413,.484,.402,cement,M.stone)
    box(x,1.777,2.25,.115,2.613,.122,rust,M.iron)
    box(x,3.014,2.25,.165,.09,.492,steel,M.iron)
  }
  solid(16.28,1.628,2.25,.243,3.256,.252)
}
function guardroom(){
  block(7.486,1.578,7.512,4.922,3.156,3.94,plaster,M.plaster,FX.wall)
  box(7.486,.524,7.512,4.975,1.048,4.011,0x668177,M.paint,FX.wall)
  box(7.548,3.264,7.38,5.217,.216,4.664,cement,M.stone)
  box(7.548,3.447,7.38,5.074,.15,4.461,0x676559,M.roof)
  local(7.486,0,9.482,0,()=>{
    factoryWindow(-.764,1.994,2.81,1.439,5,2)
    block(1.616,1.206,.067,1.136,2.412,.136,green,M.wood)
    panel(1.616,1.665,.138,.829,1.03,'curtain1',0xa9ac96,FX.glass,1.05)
    panel(1.616,.749,.142,.844,.249,'room',0xfff0c5,FX.neon,.35)
    box(1.22,1.119,.164,.036,.224,.091,0x918575,M.iron)
  })
  local(5.025,0,7.185,-Q,()=>factoryWindow(0,1.996,2.231,1.448,4,2))
  box(7.486,3.088,9.586,1.416,.074,.106,0xffe5b6,M.plain,FX.lamp,2.77)
  light(7.486,2.917,9.653,.87,1)
}

function fence(a,b){
  const mid=(a+b)/2,w=b-a,count=Math.ceil(w/3.43),spacing=w/count
  block(mid,.436,9.171,w,.872,.395,0x96725d,M.redbrick,FX.wall)
  box(mid,.943,9.171,w,.142,.49,cement,M.stone)
  solid(mid,1.574,9.171,w,1.247,.146)
  for(let i=0;i<=count;i++){
    const x=a+i*spacing
    block(x,1.131,9.171,.411,2.262,.536,0xb4a48d,M.brick,FX.wall)
    box(x,2.336,9.171,.557,.148,.662,cement,M.stone)
    if(i===count)break
    for(const y of [1.12,1.982])box(x+spacing/2,y,9.166,spacing-.407,.052,.084,steel,M.iron)
    const bars=Math.floor(spacing/.226)
    for(let j=1;j<bars;j++)box(x+.164+j*(spacing-.328)/bars,1.58,9.207,.031,1.137,.041,steel,M.iron)
  }
}

function entrance(){
  fence(-27.502,-5.073)
  fence(10.189,27.502)
  for(const s of [-1,1]){
    const x=s*4.438
    block(x,2.813,9.225,.89,5.626,1.011,vary(plaster),M.tile,FX.wall)
    box(x,.344,9.225,1.04,.688,1.162,0x767668,M.stone)
    box(x,3.849,9.225,1.046,.239,1.142,cement,M.stone)
    box(x,5.706,9.225,1.072,.161,1.25,cement,M.stone)
    panel(x,2.229,9.734,.48,2.684,M.paint,0x466356)
    // The scissor gates are parked against the two piers.
    solid(s*3.821,1.029,9.104,.644,2.058,.629)
    for(let i=0;i<=4;i++){
      const u=s*(3.544+i*.111)
      box(u,1.047,9.104,.061,1.94,.347,0x646557,M.iron)
      if(i===4)break
      for(const h of [.669,1.506]){
        strut([u,h-.39,9.29],[u+s*.111,h+.39,9.29],.019)
        strut([u,h+.39,9.329],[u+s*.111,h-.39,9.329],.019)
      }
    }
    box(s*3.526,1.032,9.107,.079,2.064,.558,green,M.iron)
    box(s*3.526,1.106,9.394,.088,.367,.057,0x9c3a2d,M.paint)
    column(x,5.786,9.225,.286,.119,steel,M.iron,10,.198)
    column(x,5.905,9.225,.172,.33,0xffdfae,M.plain,12,.263,FX.lamp,2.7)
    column(x,6.235,9.225,.264,.105,0xffdfae,M.plain,12,.104,FX.lamp,2.7)
    light(s*3.581,3.562,9.137,.89)
  }
  block(0,4.808,9.207,9.842,1.62,.908,plaster,M.tile,FX.wall)
  box(0,4.806,9.706,9.744,1.527,.139,0x7a251d,M.paint)
  panel(0,4.806,9.781,9.672,1.422,'cotton',0xfff2ca,FX.neon,.63)
  box(0,5.683,9.208,10.083,.142,1.283,cement,M.stone)
  box(0,3.939,9.208,8.172,.118,1.209,0x68665c,M.stone)
  // Shift schedules pinned to the works bulletin board.
  box(-7.019,1.673,9.304,2.311,1.594,.174,green,M.paint)
  box(-7.019,2.486,9.36,2.419,.089,.411,steel,M.iron)
  panel(-7.019,2.246,9.396,2.162,.174,M.paint,0x8b3023)
  for(let j=0;j<4;j++){
    const x=-7.791+j*.516,h=rand(.62,.884),top=rand(1.948,2.097)
    panel(x,top-h/2,9.398,.425,h,M.plain,vary(0xe5d9af))
    panel(x,top-.06,9.4,.31,.031,M.plain,0x943a29)
    for(let i=0;i<6;i++)panel(x,top-.149-i*.06,9.4,rand(.216,.366),.012,M.plain,0x807761)
  }
  solid(-7.019,1.673,9.304,2.311,1.594,.174)
}

// Factory frontage faces +Z. All geometry and collisions stay in a 56 × 20 m
// plot with the doors and the open gate aligned to the yard centre line.
export function textileMill(){
  box(0,.02,0,55.988,.04,19.988,0x948d7e,M.crack,FX.wet)
  ground(0,.04,0,55.988,19.988)
  local(0,.04,0,0,()=>{
    workshop()
    local(-23.4,0,-5,0,smokestack)
    local(23,0,-2,0,reservoir)
    utilities()
    guardroom()
    entrance()
    block(0,1.181,-9.823,55.731,2.362,.283,brick,M.brick,FX.wall)
    for(const s of [-1,1]){
      block(s*27.778,1.181,-.238,.329,2.362,18.936,0x98745d,M.brick,FX.wall)
      box(s*27.778,2.43,-.238,.433,.136,18.982,cement,M.stone)
    }
  })
}
