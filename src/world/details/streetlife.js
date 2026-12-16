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
// Sewn panels stretched over bowed spokes. Sample the seam itself for the
// ribs, so no daylight shows between the cloth and the umbrella skeleton.
function parasol(){
  const colours=[0xee5b38,0xffedbc,0x379f9a,0xffdc70,0xed503d,0xffedbc,0x438caf,0xffdc70]
  const canvas=0xffedc5, enamel=0xede3ca
  column(0,.48,0,.019,2.23,enamel,M.iron,10)
  for(const y of [.56,.94,1.35,2.06])column(0,y,0,.028,.074,iron,M.iron,10)
  column(0,2.682,0,.078,.082,red,M.paint,12,.047)
  column(0,2.76,0,.026,.065,cream,M.iron,8,.016)
  const n=colours.length, m=16, rings=[.035,.14,.24,.36,.47,.58,.69,.78,.86,.94,1]
  for(let i=0;i<n;i++){
    const point=(u,t,drop=0)=>{
      const a=TAU*(i+u)/n, mid=Math.sin(PI*u)
      const fold=.009*Math.sin(8*PI*u)*mid
      const radius=t*(1.28-.06*mid*t+fold*(t+5*drop))
      return [Math.cos(a)*radius,2.718-.16*t-.363*t*t-.055*t*mid-drop+fold*t*t,Math.sin(a)*radius]
    }
    const fabric=colours[i]
    for(let k=0;k<m;k++){
      const u=k/m,v=(k+1)/m
      for(let j=1;j<rings.length;j++){
        const t=rings[j-1],s=rings[j]
        quad(point(u,t),point(v,t),point(v,s),point(u,s),fabric,M.plain,FX.canvas)
      }
      const hem=(a)=>.104+.054*Math.sin(PI*a)
      quad(point(u,1),point(v,1),point(v,1,hem(v)),point(u,1,hem(u)),fabric,M.plain,FX.canvas)
      quad(point(u,1,hem(u)),point(v,1,hem(v)),point(v,1,hem(v)+.018),point(u,1,hem(u)+.018),canvas)
    }
    lod(1,()=>{
      tube(rings.map(t=>point(0,t)),.009,canvas,M.plain,5)
      tube(rings.map(t=>point(0,t,.014)),.008,iron,M.iron,5)
      rod([0,2.09,0],point(0,.69,.006),.008,iron,M.iron,5)
      const [x,y,z]=point(0,1)
      column(x,y-.04,z,.013,.055,enamel,M.iron,6)
    })
  }
}
export function iceCart(){
  // Long axis follows the pavement. An insulated wooden chest sits in a steel frame.
  // The wheel radius and tyre thickness reach .346 m below their axle.
  local(0,.006,0,0,()=>{
    solid(.19,.588,0,1.81,.946,.94)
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
      rod([.56,.31,z],[.69,.0115,z],.023,iron,M.iron,6)
      box(.69,.0115,z,.15,.035,.09,0x494b44,M.iron)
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
    local(-.48,0,-.388,.15,parasol)
  })
  solid(1.39,.39,.72,.37,.78,.31)
  stool(1.39,.72,-.22)
  thermos(1.39,.72)
  basin(1.84,.91)
}
function stool(x,z,yaw=0){
  local(x,0,z,yaw,()=>{
    const bamboo=0x8d7655
    for(const a of [-1,1])for(const b of [-1,1]){
      rod([a*.17,.003,b*.14],[a*.135,.39,b*.11],.023,bamboo,M.paint,6)
    }
    for(const b of [-1,1])rod([-.16,.15,b*.13],[.16,.15,b*.13],.014,bamboo,M.paint,5)
    for(const a of [-1,1])rod([a*.15,.18,-.13],[a*.15,.18,.13],.014,bamboo,M.paint,5)
    box(0,.405,0,.37,.045,.31,0xa48a64,M.wood)
    lod(1,()=>{for(let i=-3;i<=3;i++)box(i*.046,.429,0,.007,.003,.29,0x766348)})
  })
}
function basin(x,z){
  local(x,0,z,0,()=>{
    column(0,0,0,.18,.13,0xc7c8b8,M.paint,16,.26)
    column(0,.13,0,.265,.025,0xede4ca,M.paint,20,.265)
    column(0,.155,0,.225,.006,0x8d9c8c,M.paint,16)
    lod(1,()=>loop(0,.156,0,.259,.009,0x577d79,false,24))
  })
}
function thermos(x,z){
  // The stool seat ends at .4275 m, directly below the flask.
  local(x,.4275,z,0,()=>{
    column(0,0,0,.079,.29,0x833d30,M.paint,12,.083)
    column(0,.29,0,.071,.035,0xc4ad87,M.paint,12,.055)
    column(0,.325,0,.057,.03,0x47463e,M.paint,12)
    lod(1,()=>{
      tube([[.075,.25,0],[.13,.25,0],[.14,.08,0],[.08,.07,0]],.009,0xb2a387,M.iron,5)
      column(0,.05,0,.081,.012,0xbaaa8c,M.paint,12)
    })
  })
}
