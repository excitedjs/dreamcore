// A county's commercial centre is an actual four-way junction on its main
// street. Cross-street ends share one surveyed U even when their bearings vary.
import {streetV} from './alignment.js'

export function commercialCenter(root,county,plan){
  const lower=plan.crossings.filter(c=>!c.bridge&&c.to===120)
  const upper=plan.crossings.filter(c=>!c.bridge&&c.from===120)
  let best=null
  for(const south of lower)for(const north of upper){
    const u=south.endU??south.u
    if(Math.abs(u-north.u)>1e-7)continue
    const score=Math.abs(u-county.seatU)
    if(!best||score<best.score||(score===best.score&&u<best.u))
      best={u,v:streetV(root,county.j,u,120),lower:south,upper:north,score}
  }
  return best
}

// Manhattan distance in the surveyed town, following the curved high street.
export function commercialDistance(root,county,center,u,v){
  if(!center)return Infinity
  return Math.abs(u-center.u)+Math.abs(v-streetV(root,county.j,u,120))
}

// Transition from the core to a mixed district and finally ordinary housing.
export function commercialProbability(distance){
  if(distance<115)return .94
  if(distance<195)return .72
  if(distance<250)return .22
  return 0
}

// Within a mixed block the last shop needn't coincide with the last
// parcel. Let homes take over the frontage gradually on the way out.
export function shopShare(distance){
  const t=Math.min(1,Math.max(0,(distance-95)/135))
  return 1-t*t*(3-2*t)
}
