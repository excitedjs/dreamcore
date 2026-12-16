import {cartLettering} from './lettering.js'
import {PI,Q,TAU,local,lod,seeded,rand,box,quad,flat,panel,rod,column,tube,wire,loop,solid,M,FX} from '../geometry.js'

// Leave an open route between the cart and the shop.
const iron=0x555750, dark=0x343632, cream=0xc9bda2, red=0x9b4336

function wheel(x,z){
  const y=.34
  // The two rings are independent, with the spokes in the plane of the wheel.
  loop(x,y,z,.324,.022,0x292b29,true,28)
  loop(x,y,z,.298,.009,0xa4a196,true,28)
  rod([x,y,z-.045],[x,y,z+.045],.035,0x77796e,M.iron,8)
  lod(1,()=>{
    for(let i=0;i<16;i++){
      const a=TAU*i/16
      rod([x,y,z],[x+.294*Math.cos(a),y+.294*Math.sin(a),z],.0028,0xa5a499,-1,3,.0028,FX.metal,0,false)
    }
    loop(x,y,z,.275,.0035,0x676960,true,28)
  })
}
function iceCart(){
  // Long axis follows the pavement. An insulated wooden chest sits in a steel frame.
  local(5.02,.055,21.75,Q+.08,()=>{
    solid(.048,.588,0,1.47,.946,.854)
    for(const z of [-.43,.43])wheel(-.08,z)
    rod([-.08,.34,-.48],[-.08,.34,.48],.027,iron,M.iron,8)
    for(const z of [-.34,.34]){
      tube([[-.72,.31,z],[.70,.31,z],[.70,.56,z]],.026,iron,M.iron,6)
      rod([-.57,.31,z],[-.57,.61,z],.022,iron,M.iron,6)
    }
    box(0,.69,0,1.26,.61,.70,cream,M.paint)
    box(0,.64,.354,1.22,.34,.012,red,M.paint)
    box(0,.64,-.354,1.22,.34,.012,red,M.paint)
    cartLettering()
    box(-.635,.64,0,.012,.34,.68,red,M.paint)
    box(.635,.64,0,.012,.34,.68,red,M.paint)
    box(0,1.013,0,1.32,.065,.75,0xd5c9ae,M.paint)
    box(0,1.053,0,1.24,.028,.67,0xb4ad99,M.paint)
    box(0,1.075,0,.025,.018,.64,0x75766d,M.iron)
    for(const x of [-.30,.30]){
      tube([[x-.10,1.075,.08],[x-.10,1.105,.08],[x+.10,1.105,.08],[x+.10,1.075,.08]],.009,iron,M.iron,5)
    }
    // Push handle and rear parking legs.
    for(const z of [-.29,.29]){
      tube([[.59,.45,z],[.94,.61,z],[1.08,.91,z]],.023,iron,M.iron,6)
      rod([.56,.31,z],[.69,.04,z],.023,iron,M.iron,6)
      box(.69,.035,z,.15,.035,.09,0x494b44,M.iron)
    }
    rod([1.08,.91,-.29],[1.08,.91,.29],.024,0x5c4c3b,M.paint,8)
    lod(1,()=>{
      // Fine frame corners, fasteners, worn paint nicks and lid hinges.
      for(const x of [-.61,.61])for(const z of [-.357,.357]){
        box(x,.69,z,.026,.58,.015,0x8d8270,M.iron)
        for(const y of [.45,.91])column(x,y,z,.012,.009,0xc1b8a3,M.iron,6)
      }
      for(const x of [-.38,.38])box(x,1.05,-.36,.11,.035,.035,0x77796c,M.iron)
      for(let i=0;i<20;i++){
        const x=rand(-.55,.55),y=rand(.50,.79),z=(i%2?1:-1)*.361
        box(x,y,z,rand(.018,.07),rand(.006,.016),.003,i%3?0xbda88d:0x6e4d3d)
      }
    })
    // Folded, tied parasol: a modest vertical accent, no large canopy.
    rod([-.54,.48,-.37],[-.54,1.91,-.37],.018,0x7c7159,M.iron,7)
    lod(1,()=>{
      for(let i=0;i<8;i++){
        const a=TAU*i/8,b=TAU*(i+1)/8, r=.082
        quad([-.54+Math.cos(a)*r,1.37,-.37+Math.sin(a)*r],[-.54+Math.cos(b)*r,1.37,-.37+Math.sin(b)*r],[-.54+Math.cos(b)*.018,1.88,-.37+Math.sin(b)*.018],[-.54+Math.cos(a)*.018,1.88,-.37+Math.sin(a)*.018],i%2?0xc6b99d:0xa86c5a,M.paint,FX.fabric)
      }
      loop(-.54,1.47,-.37,.083,.008,0x716954,false,12)
    })
  })
}
function stool(x,z,yaw=0){
  local(x,.055,z,yaw,()=>{
    const bamboo=0x8d7655
    for(const a of [-1,1])for(const b of [-1,1]){
      rod([a*.17,0,b*.14],[a*.135,.39,b*.11],.023,bamboo,M.paint,6)
    }
    for(const b of [-1,1])rod([-.16,.15,b*.13],[.16,.15,b*.13],.014,bamboo,M.paint,5)
    for(const a of [-1,1])rod([a*.15,.18,-.13],[a*.15,.18,.13],.014,bamboo,M.paint,5)
    box(0,.405,0,.37,.045,.31,0xa48a64,M.wood)
    lod(1,()=>{for(let i=-3;i<=3;i++)box(i*.046,.429,0,.007,.003,.29,0x766348)})
  })
}
function basin(x,z){
  local(x,.055,z,0,()=>{
    column(0,.01,0,.18,.12,0xc7c8b8,M.paint,16,.26)
    column(0,.13,0,.265,.025,0xede4ca,M.paint,20,.265)
    column(0,.155,0,.225,.006,0x8d9c8c,M.paint,16)
    lod(1,()=>loop(0,.156,0,.259,.009,0x577d79,false,24))
  })
}
function thermos(x,z){
  local(x,.49,z,0,()=>{
    column(0,0,0,.079,.29,0x833d30,M.paint,12,.083)
    column(0,.29,0,.071,.035,0xc4ad87,M.paint,12,.055)
    column(0,.325,0,.057,.03,0x47463e,M.paint,12)
    lod(1,()=>{
      tube([[.075,.25,0],[.13,.25,0],[.14,.08,0],[.08,.07,0]],.009,0xb2a387,M.iron,5)
      column(0,.05,0,.081,.012,0xbaaa8c,M.paint,12)
    })
  })
}
function facadeDetails(){
  // West-facing shop return, above the street furniture and away from doors.
  lod(1,()=>{
    wire([5.69,2.75,9.0],[5.69,2.63,11.3],.12,.009,0x45443e,10)
    tube([[5.68,2.64,11.3],[5.68,2.35,11.3],[5.68,2.25,11.22]],.015,0x69685d,M.iron,5)
    box(5.67,2.30,11.12,.09,.30,.25,0x8a8879,M.iron)
    // A service pipe and small electrical box on the end of the western block.
    tube([[-10.57,.10,34.8],[-10.57,2.64,34.8],[-10.57,2.78,34.66],[-10.57,2.78,34.25]],.035,0x77766a,M.iron,7)
    for(const y of [.5,1.5,2.5])box(-10.57,y,34.8,.09,.045,.12,0x605f55,M.iron)
    box(-10.54,1.64,33.9,.10,.38,.29,0x8b897b,M.iron)
    wire([-10.52,1.85,33.9],[-10.52,2.73,34.24],.06,.009,0x3e403b,6)
  })
}
export function streetlife(){
  seeded(19980719,()=>{
    iceCart()
    stool(5.75,20.45,-.22)
    thermos(5.75,20.45)
    basin(5.91,19.97)
    stool(-10.35,34.0,.23)
    facadeDetails()
  })
}
