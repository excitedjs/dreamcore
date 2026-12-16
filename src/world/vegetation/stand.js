// The trees are generated in the same coordinate system as the bake.
// A centimetre position selects a persistent individual. Independent streams
// let us add small sprays without moving a scaffold, a lamp or the next tree.
import {TAU,rand,pick,vary,lod,seeded,skipRandom,cluster,solid,recordTree,unit,vadd,vsub,vmul,cross} from '../geometry.js'
import {growWood} from './arbor.js'

const PLANE=0,POPLAR=1,PAGODA=2,CAMPHOR=3,WILLOW=4
// Height, lateral spread, first and last lateral, number of scaffold branches,
// lower and upper crown, bend, shoot length, wood and foliage pigmentation.
const forms=[
  {scale:[.95,1.102],reach:[.197,.316],base:[.23,.319],apex:[.438,.567],count:[5,8],crown:[.564,.875],
    curve:1,spray:.174,bark:0x756753,leaves:[0xacbf84,0xbcbc92,0xb3c883,0xb6b496,0x98b286]},
  {scale:[1.246,1.513],reach:[.076,.14],base:[.175,.260],apex:[.621,.726],count:[8,11],crown:[.416,.864],
    curve:.485,spray:.111,bark:0x918872,leaves:[0x99ba91,0xb0c594,0xb7cb93,0xbebb87]},
  {scale:[.837,1.078],reach:[.264,.397],base:[.204,.283],apex:[.367,.478],count:[4,7],crown:[.67,.833],
    curve:1.423,spray:.216,bark:0x695844,leaves:[0xadb37e,0xd1cb8d,0xbbb880,0xb8bc85]},
  {scale:[.807,1.124],reach:[.235,.341],base:[.181,.273],apex:[.43,.54],count:[6,9],crown:[.485,.867],
    curve:.865,spray:.18,bark:0x675347,leaves:[0x9eae77,0xadbe81,0x8aaf79,0xb8b888]},
  {scale:[.942,1.18],reach:[.255,.368],base:[.197,.261],apex:[.415,.517],count:[6,9],crown:[.636,.892],
    curve:1.244,spray:.206,bark:0x605443,leaves:[0xbfc285,0xc4cb74,0xb2c576,0xaabe7d]}
]

function hash(n){
  n=Math.imul(n^(n>>>16),0x7feb352d)
  n=Math.imul(n^(n>>>15),0x846ca68b)
  return (n^(n>>>16))>>>0
}
export const treeSeed=(x,z)=>hash(19980717^Math.imul(Math.round(x*100),73856093)^Math.imul(Math.round(z*100),19349663))
const range=([a,b])=>rand(a,b)
const integer=([a,b])=>Math.floor(rand(a,b+1))
const horiz=(a,r)=>[Math.cos(a)*r,Math.sin(a)*r]

function species(x,z,coarse){
  if(coarse)return pick([POPLAR,PLANE,POPLAR,PAGODA,CAMPHOR])
  if(x>25&&x<26&&z<0)return WILLOW
  if(x< -7&&x> -10&&z>6&&z<40)return z<12?POPLAR:z<22?PLANE:z<34?PAGODA:CAMPHOR
  if(x>7.8&&x<11&&z>26&&z<40)return z<31?POPLAR:z<35?CAMPHOR:PAGODA
  if(Math.abs(x)<7.2&&z<0)return z> -12?PLANE:z< -56?POPLAR:z> -33?(x<0?POPLAR:PAGODA):pick([PLANE,CAMPHOR])
  if(x< -30&&z>10&&z<25)return pick([WILLOW,PAGODA,CAMPHOR,PLANE,WILLOW])
  if(z< -42||x< -60)return pick([PLANE,POPLAR,POPLAR,CAMPHOR,PAGODA])
  return pick([PAGODA,CAMPHOR,POPLAR,PLANE,PLANE,CAMPHOR,PAGODA])
}

// The outer twigs turn towards light. The lower sprays of a willow bend
// downwards under their own weight and use extra rows to retain the arc.
function leafSprays(root,base,axis,kind,coarse,tint,size){
  const radial=unit(vsub(root,base))
  const outward=unit([radial[0]+.63*axis[0],.23+.64*radial[1]+.41*axis[1],radial[2]+.63*axis[2]])
  const normal=unit([radial[0],.246+.78*radial[1],radial[2]])
  const level=rand(.79,1.174)*(.969+.117*normal[1])
  const azimuth=Math.atan2(outward[2],outward[0])+rand(-.64,.64)
  const droop=kind===WILLOW&&rand()<.763
  function fan(i){
    const angle=azimuth+i*rand(.871,1.896)
    const h=droop?rand(-.979,-.777):Math.min(.962,Math.max(-.68,rand(-.447,.741)+outward[1]*.411+(kind===POPLAR?.281:0)))
    const ground=Math.sqrt(1-h*h)
    const up=[Math.cos(angle)*ground,h,Math.sin(angle)*ground]
    const right=unit(cross(up,[0,1,0])),outside=unit(cross(right,up))
    const roll=rand(-1.35,1.35)
    const tilt=vadd(vmul(right,Math.cos(roll)),vmul(outside,Math.sin(roll)))
    const span=size*rand(.8,1.226)*(i?rand(.485,.866):1)
    const length=droop?Math.min(Math.max(.62,root[1]-2.19),span*rand(1.09,1.966)):span
    const width=span*(droop?rand(.362,.577):rand(.816,1.212))
    const bend=droop?[Math.cos(angle)*length*.151,.062,Math.sin(angle)*length*.151]:
      vadd(vmul(cross(tilt,up),span*rand(-.168,.196)),[0,span*.157,0])
    cluster(root,vmul(tilt,width),vmul(up,length),bend,normal,vary(tint,level*rand(.915,1.079)),kind,
      droop?4:coarse?1:2,coarse?1:2)
  }
  fan(0)
  if(coarse)fan(1)
  else lod(1,()=>{fan(-1);fan(1)})
}

function individual(x,z,originalHeight,width,r,coarse,seed){
  const kind=species(x,z,coarse),spec=forms[kind]
  const age=rand(.859,1.165),h=originalHeight*range(spec.scale)
  const phase=rand(0,TAU),first=range(spec.base),last=range(spec.apex)
  const bark=vary(spec.bark,rand(.863,1.169)),tint=pick(spec.leaves),maturity=rand(.899,1.114)
  const count=coarse?integer([4,6]):integer(spec.count)
  const western=x< -7&&x> -9.8&&z>6&&z<40
  const eastern=x>7.8&&x<11&&z>26&&z<40
  const lean=horiz(phase+rand(-1,1),rand(.019,.092)*spec.curve)
  if(western)lean[0]=.057+Math.abs(lean[0])*.42
  if(eastern)lean[0]=-.042-Math.abs(lean[0])*.57
  const curve=rand(.758,1.277)*spec.curve
  const paint=coarse||kind===WILLOW||Math.abs(x)>27&&rand()<.36?.035:rand(.883,1.176)
  const form={phase,first,last,kind,lean,curve,sweepOut:rand(.587,1.279)*spec.curve,paint}
  const split=[x+rand(-.169,.169)*curve,h*first,z+rand(-.192,.192)*curve]
  const base=[x+h*lean[0]*.6,h*(kind===POPLAR?.64:kind===PAGODA?.734:.667),z+h*lean[1]*.6]
  // Trim the building side of the two narrow beds, redirecting growth along
  // the facade and away from bedroom windows rather than squashing the tree.
  function prune(p){
    if(western&&p[0]<x||eastern&&p[0]>x){
      const margin=western?Math.max(.18,8.78+x):Math.max(.18,10.789-x)
      const depth=Math.abs(x-p[0])
      p[0]=x+(western?-1:1)*margin*Math.tanh(depth/margin)
      p[2]+=Math.sign(p[2]-z)*depth*.403
    }
    return p
  }
  const branches=[]
  const turn=(rand()<.5?-1:1)*rand(2.247,2.558)
  const gap=rand(0,TAU),gapSize=rand(.188,.744)
  for(let i=0;i<count;i++){
    const rank=Math.max(0,i-1)/(count-2)
    const az=phase+i*turn+rand(-.314,.314)
    const a=az+Math.sin(az-gap)*gapSize
    const tall=i===0,high=tall?rand(.886,.974):
       spec.crown[0]+(spec.crown[1]-spec.crown[0])*rank+rand(-.049,.047)
    const breadth=kind===POPLAR?1-rank*.475:kind===CAMPHOR?.862+.204*Math.sin(rank*Math.PI):1
    const reach=range(spec.reach)*breadth*age*(tall?rand(.083,.342):1)
    const [dx,dz]=horiz(a,h*width*reach)
    const end=prune([x+dx+lean[0]*h*high,high*h,z+dz+lean[1]*h*high])
    const sides=[],sprays=[]
    const lateral=kind===POPLAR?.066:kind===PAGODA?.142:.111
    const splits=coarse?0:integer(kind===POPLAR?[2,3]:[2,5])
    for(let j=0;j<splits;j++){
      const az=a+(j%2?-1:1)*rand(.523,2.674)
      const [sx,sz]=horiz(az,h*width*lateral*rand(.518,1.149))
      const height=rand(-.093,.101)*h*(kind===PAGODA?.596:1)
      sides.push(prune(vadd(end,[sx,height,sz])))
    }
    const tips=[end,...sides]
    const density=kind===POPLAR?.867:kind===PAGODA?1.239:kind===CAMPHOR?1.121:1
    const n=coarse?6:Math.round(rand(11,17)*maturity*density)
    for(let j=0;j<n;j++){
      const tip=tips[j%tips.length]
      const extent=(coarse?.109:rand(.032,.077))*h*(kind===POPLAR?.633:1)
      const v=prune(vadd(tip,[rand(-extent,extent)*width,rand(-extent,extent),rand(-extent,extent)*width]))
      sprays.push(v)
    }
    branches.push({end,sides,sprays})
  }
  const spread=h*spec.spray*Math.min(1.1,width+.18)*(coarse?1.793:1)*maturity
  for(const [i,{end,sides,sprays}] of branches.entries()){
    const tips=[end,...sides]
    seeded(hash(seed+i+371),()=>{
      for(const [j,q] of sprays.entries()){
        const tip=tips[j%tips.length]
        leafSprays(q,base,unit(vsub(q,tip)),kind,coarse,tint,spread)
      }
    })
  }
  growWood({x,z,h,r,bark,split,branches,coarse,form})
  recordTree({x,z,seed,kind,coarse,height:h,width:width*age,limbs:branches.length,first,last,lean,curve,
    shoots:branches.reduce((n,b)=>n+b.sprays.length,0)})
}

export function plant(x,z,h,width,coarse,tuft){
  const r=h*.021*rand(.76,1.32)
  // Preserve the legacy layout sequence before entering the independent
  // per-tree streams. The radius also defines the existing walk collision.
  skipRandom(coarse?239:1102)
  const seed=treeSeed(x,z)
  if(!coarse){
    solid(x,1.2,z,r*1.67,2.6,r*1.67)
    seeded(hash(seed+11),()=>lod(1,()=>{
      for(let j=0;j<6;j++)tuft(x+rand(-.45,.45),.06,z+rand(-.45,.45),rand(.2,.61))
    }))
  }
  seeded(seed,()=>individual(x,z,h,width,r,coarse,seed))
}
