import {at,seeded,rand} from '../geometry.js'
import {treeSeed} from '../vegetation/stand.js'
import {shopLayout,thresholdDepth} from './highstreet.js'

// Called inside the walk's local frame. d runs from the curb into the lot,
// z along the row. Signs, steps and paving share the shop's actual door.
export function frontage(context,seed,width,side,walk,props){
  const [ox,,oz]=at(side*width/2,0,0),[u,,v]=at(side*width/2,0,1)
  const dx=u-ox,dz=v-oz
  const doors=[]
  for(const item of context){
    if(item.type!=='highStreet')continue
    const {x,z,yaw=0}=item,c=Math.cos(yaw),s=Math.sin(yaw)
    if(side*(s*dz-c*dx)<.94)continue
    const key=item.seed??treeSeed(x,z)
    const {centre,door}=seeded(key,()=>shopLayout(item))
    const a=x+c*centre+s*thresholdDepth-ox,b=z-s*centre+c*thresholdDepth-oz
    const depth=side*(b*dx-a*dz)
    if(depth<=0||depth>width+.45)continue
    const drift=seeded(key^0x17b6,()=>rand(-.68,.68))
    doors.push({along:a*dx+b*dz,depth,r:door/2,drift})
  }
  const phase=seeded(seed^0x48a59,()=>rand(0,6.28))
  // Positive distance is inside surviving paving. The shared undulation
  // follows several courses, with separate small bites taken from each one.
  function margin(x,z){
    const d=width/2-side*x
    const line=walk+.14+.42*Math.sin(z*1.58+phase)+.21*Math.cos(z*3.42-phase)
      +.09*Math.sin(z*7.28+phase+d*1.84)
    let inside=line-d
    for(const door of doors){
      const t=Math.max(0,Math.min(1,1-d/door.depth))
      const dz=z-door.along-door.drift*t
      const half=door.r+.19+.65*t+.14*Math.sin(d*2.96+phase+door.along)
      inside=Math.max(inside,Math.min(half-Math.abs(dz),door.depth+.38-d))
    }
    return inside
  }
  return {margin,props}
}
