// Reuse the authored Dongfeng tree's eccentric tapered, transported-ring wood
// scaffold without its very dense foliage. Coordinates are local to the tree.
import {at,seeded,rand,TAU} from '../geometry.js'
import {growWood} from '../vegetation/arbor.js'

const KINDS={plane:0,poplar:1,pagoda:2,camphor:3,willow:4}
export function emitArbor(seed,{height,width,bark,whitewash=false,species='plane'}){
  if(!(height>0&&width>0))throw new RangeError('Tree height and width must be positive')
  return seeded((seed^0x771a9d)>>>0,()=>{
    const kind=KINDS[species]??0,phase=rand(0,TAU),h=height
    const first=rand(.30,.36),last=rand(.43,.48)
    const leanAngle=phase+rand(-1,1),leanSize=rand(.006,.017)
    const lean=[Math.cos(leanAngle)*leanSize,Math.sin(leanAngle)*leanSize]
    const curve=rand(.72,1.18),r=Math.max(.14,h*.023)
    const split=[rand(-.007,.007)*h,h*first,rand(-.007,.007)*h]
    const breadth=width*(2+h*.18),turn=rand(2.05,2.52)
    const branches=[]
    for(let i=0;i<3;i++){
      const az=phase+i*turn+rand(-.20,.20),tall=i===0
      const reach=breadth*(tall?rand(.10,.19):rand(.42,.67))*(kind===1?.6:1)
      const end=[Math.cos(az)*reach+lean[0]*h, h*(tall?rand(.86,.94):rand(.68,.83)),
        Math.sin(az)*reach+lean[1]*h]
      branches.push({end,sides:[],sprays:[]})
    }
    // Authored bark shader compares the lime line to world-space Y. Trees in
    // v3 sit at varying elevations, so add the actual local-frame origin.
    const form={phase,first,last,kind,lean,curve,sweepOut:rand(.6,1.2),paint:whitewash?at(0,0,0)[1]+rand(.88,1.16):0}
    growWood({x:0,z:0,h,r,bark,split,branches,coarse:true,form,guide:p=>p})
    return {tips:branches.map(b=>b.end.slice()),trunkTop:branches[0].joint.slice(0,3)}
  })
}
