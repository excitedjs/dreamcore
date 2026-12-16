// The trees are generated in the same coordinate system as the bake.
// A centimetre position selects a persistent individual. Independent streams
// let us add small sprays without moving a scaffold, a lamp or the next tree.
import {TAU,rand,vary,seeded,solid,recordTree,unit,vadd,vsub} from '../geometry.js'
import {leafSprays} from './leafdetail.js'
import {growthSpace} from './clearance.js'
import {growWood} from './arbor.js'

const PLANE=0,POPLAR=1,PAGODA=2,CAMPHOR=3,WILLOW=4
// Height, lateral spread, first and last lateral, number of scaffold branches,
// lower and upper crown, bend, shoot length, wood and foliage pigmentation.
const forms=[
  {scale:[.95,1.102],reach:[.197,.316],base:[.23,.319],apex:[.438,.567],count:[5,8],crown:[.564,.875],
    curve:1,spray:.174,bark:0x756753},
  {scale:[1.246,1.513],reach:[.076,.14],base:[.175,.260],apex:[.621,.726],count:[8,11],crown:[.416,.864],
    curve:.485,spray:.111,bark:0x918872},
  {scale:[.837,1.078],reach:[.264,.397],base:[.204,.283],apex:[.367,.478],count:[4,7],crown:[.67,.833],
    curve:1.423,spray:.216,bark:0x695844},
  {scale:[.807,1.124],reach:[.235,.341],base:[.181,.273],apex:[.43,.54],count:[6,9],crown:[.485,.867],
    curve:.865,spray:.18,bark:0x675347},
  {scale:[.942,1.18],reach:[.255,.368],base:[.197,.261],apex:[.415,.517],count:[6,9],crown:[.636,.892],
    curve:1.244,spray:.206,bark:0x605443}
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

export const speciesNames=['plane','poplar','pagoda','camphor','willow']

function individual(x,z,originalHeight,width,r,seed,kind,guide){
  const spec=forms[kind]
  const age=rand(.859,1.165),h=originalHeight*range(spec.scale)
  const phase=rand(0,TAU),first=range(spec.base),last=range(spec.apex)
  const bark=vary(spec.bark,rand(.863,1.169)),maturity=rand(.899,1.114)
  const count=integer(spec.count)
  const lean=horiz(phase+rand(-1,1),rand(.009,.053)*spec.curve)
  const curve=rand(.758,1.277)*spec.curve
  const paint=kind===WILLOW||rand()<.14?.035:rand(.883,1.176)
  const form={phase,first,last,kind,lean,curve,sweepOut:rand(.587,1.279)*spec.curve,paint}
  const split=[x+rand(-.031,.031)*h*first*curve,h*first,z+rand(-.031,.031)*h*first*curve]
  const base=[x+h*lean[0]*.6,h*(kind===POPLAR?.64:kind===PAGODA?.734:.667),z+h*lean[1]*.6]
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
    const end=[x+dx+lean[0]*h*high,high*h,z+dz+lean[1]*h*high]
    const sides=[],sprays=[]
    const lateral=kind===POPLAR?.066:kind===PAGODA?.142:.111
    const splits=integer(kind===POPLAR?[2,3]:[2,5])
    for(let j=0;j<splits;j++){
      const az=a+(j%2?-1:1)*rand(.523,2.674)
      const [sx,sz]=horiz(az,h*width*lateral*rand(.518,1.149))
      const height=rand(-.093,.101)*h*(kind===PAGODA?.596:1)
      sides.push(vadd(end,[sx,height,sz]))
    }
    const tips=[end,...sides]
    const density=kind===POPLAR?.867:kind===PAGODA?1.239:kind===CAMPHOR?1.121:1
    const n=Math.round(rand(11,17)*maturity*density)
    for(let j=0;j<n;j++){
      const tip=tips[j%tips.length]
      const extent=(rand(.032,.077))*h*(kind===POPLAR?.633:1)
      const v=vadd(tip,[rand(-extent,extent)*width,rand(-extent,extent),rand(-extent,extent)*width])
      sprays.push(v)
    }
    branches.push({end,sides,sprays})
  }
  const spread=h*spec.spray*Math.min(1.1,width+.18)*maturity
  for(const [i,{end,sides,sprays}] of branches.entries()){
    const tips=[end,...sides]
    seeded(hash(seed+i+371),()=>{
      for(const [j,q] of sprays.entries()){
        const tip=tips[j%tips.length]
        leafSprays(q,base,unit(vsub(q,tip)),kind,spread,guide)
      }
    })
  }
  growWood({x,z,h,r,bark,split,branches,coarse:false,form,guide})
  recordTree({x,z,seed,kind,coarse:false,height:h,width:width*age,limbs:branches.length,first,last,lean,curve,
    shoots:branches.reduce((n,b)=>n+b.sprays.length,0)})
}

export function plant(x,z,h,width,seed=treeSeed(x,z),species,plan=[]){
  const kind=species==null?hash(seed)%forms.length:speciesNames.indexOf(species)
  if(kind<0)throw Error('Unknown species: '+species)
  if(!(h>0&&width>0))throw Error('Tree height and spread must be positive')
  const r=seeded(hash(seed+17),()=>h*.021*rand(.76,1.32))
  solid(x,1.2,z,r*1.67,2.6,r*1.67)
  seeded(seed,()=>individual(x,z,h,width,r,seed,kind,growthSpace(x,z,plan)))
}
