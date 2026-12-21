// Survey-space alignment for an intercity road across one watershed gap.
import {unit} from './seed.js'
import {geologyAt} from './geology.js'
import {mountainRelief} from './mountains.js'
import {departureU,gapSaddleU,valleyAxisV} from './watershed.js'
import {siteU} from './sites.js'
import {BASIN_PITCH} from './limits.js'

export const PASS_REACH=105

const RIVER_CLEARANCE=90
const LOWER_WARD_CLEARANCE=360
const UPPER_WARD_CLEARANCE=245
const MIN_BEND_RADIUS=46
const alignments=new Map()

function ridgeExposure(root,u,v){
  return mountainRelief(root,u,v,geologyAt(root,u,v))
}

function alignment(root,k,j){
  const key=`${root.id}/${k}/${j}`
  const cached=alignments.get(key)
  if(cached)return cached

  const u=departureU(root,k,j), target=gapSaddleU(root,k,j)
  const lower=valleyAxisV(root,j,u), river=valleyAxisV(root,j+1,target)
  const startEast=lower+210+32*unit(root,'passStart',k,j), endEast=river-RIVER_CLEARANCE
  const westU=Math.min(u,target)
  const eastLimit=k*BASIN_PITCH+416
  const lowerEdge=Math.min(siteU(root,k,j)+208,eastLimit)
  const upperEdge=Math.min(siteU(root,k,j+1)+208,eastLimit)
  const delta=target-u
  let a=startEast,b=endEast
  // Delay a westward departure and finish an eastward arrival before the
  // alignment enters the corresponding town footprint.
  for(let x=westU;x<=Math.max(lowerEdge,upperEdge)+8;x+=8){
    if(x<=lowerEdge+8)a=Math.max(a,valleyAxisV(root,j,x)+LOWER_WARD_CLEARANCE)
    if(x<=upperEdge+8)b=Math.min(b,valleyAxisV(root,j+1,x)-UPPER_WARD_CLEARANCE)
  }
  let sweep={u,target,a,b,peak:(a+b)/2,shift:0}
  // Links with a meaningful displacement already cross the ridge diagonally.
  // Only near-axial links benefit from testing an alternate terrain corridor.
  if(Math.abs(delta)>55){
    const mid=(lower+river)/2
    return remember(key,{...sweep,crestOffset:crestOffset(root,sweep,mid)})
  }
  let startWest=a,endWest=b
  for(let d=8;d<=PASS_REACH+8;d+=8){
    startWest=Math.max(startWest,valleyAxisV(root,j,westU-d)+LOWER_WARD_CLEARANCE)
    endWest=Math.min(endWest,valleyAxisV(root,j+1,westU-d)-UPPER_WARD_CLEARANCE)
  }
  const turn=.40+.20*unit(root,'passTurn',k,j)
  const route=(a,b,side,depth,at)=>{
    const peak=a+(b-a)*at
    const run=Math.min(peak-a,b-peak)
    const shift=side*Math.min(depth,run*run/(6*MIN_BEND_RADIUS))
    return {u,target,a,peak,b,shift}
  }
  const samples=Array.from({length:11},(_,i)=>a+(b-a)*(i+1)/12)
  // Compare every option at the same cross-sections. Added travel and
  // steering cost more than a little difference in raw relief.
  const score=option=>{
    let raw=0, travel=0, turn=0, prev=0
    for(const v of samples){
      const p=stationOn(option,v)
      raw+=ridgeExposure(root,p.u,v)
      travel+=Math.hypot(1,p.du)-1
      turn+=Math.abs(Math.atan(p.du)-prev)
      prev=Math.atan(p.du)
    }
    return raw/samples.length+12*travel/samples.length+1.25*(turn+Math.abs(prev))
  }
  let best=score(sweep)
  for(const [start,end,side] of [[a,b,1],[startWest,endWest,-1]]){
    if(end-start<220)continue
    for(const depth of [38,72,PASS_REACH])for(const at of [turn,1-turn]){
      const option=route(start,end,side,depth,at)
      if(Math.abs(option.shift)<24)continue
      const value=score(option)
      if(value<best){sweep=option;best=value}
    }
  }
  return remember(key,{...sweep,crestOffset:crestOffset(root,sweep,(lower+river)/2)})
}

function remember(key,layout){
  if(alignments.size>=512)alignments.delete(alignments.keys().next().value)
  alignments.set(key,layout)
  return layout
}

function crestOffset(root,route,v){
  return .006*(ridgeExposure(root,stationOn(route,v).u,v)-95)
}

// Ease onto a long constant tangent and off again. Optional bypasses on
// near-axial links add one broad, zero-derivative sweep to that base route.
function stationOn({u,target,a,peak,b,shift},v){
  if(v<=a)return {u,du:0}
  if(v>=b)return {u:target,du:0}
  const ease=(b-a)*.34, rate=(target-u)/(b-a-ease)
  const from=v-a,to=b-v
  const ramp=x=>{
    const t=x/ease
    return {distance:rate*ease*t*t*t*(1-t/2),du:rate*t*t*(3-2*t)}
  }
  let center,du
  if(from<ease){
    const r=ramp(from)
    center=u+r.distance
    du=r.du
  }else if(to<ease){
    const r=ramp(to)
    center=target-r.distance
    du=r.du
  }else{
    center=u+rate*(from-ease/2)
    du=rate
  }
  if(shift===0)return {u:center,du}
  const ascending=v<peak, run=ascending?peak-a:b-peak
  const t=ascending?from/run:to/run, q=t*(1-t)
  const offset=shift*t*t*t*(10+t*(6*t-15))
  return {u:center+offset,du:du+(ascending?1:-1)*30*shift*q*q/run}
}

export function passStation(root,k,j,v){
  return stationOn(alignment(root,k,j),v)
}

export function passCrestOffset(root,k,j){
  return alignment(root,k,j).crestOffset
}
