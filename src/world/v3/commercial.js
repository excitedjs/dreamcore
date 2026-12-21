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

// One return layout for the street plan, building and public footway.
// The wing looks down the primary plot's local X axis at the main road.
export function cornerReturn(comp){
  const {side}=comp.corner
  return {sx:side*((comp.w??19.8)/2-5.9),sz:-4.35,syaw:side*Math.PI/2,
    w:6,cornerWing:true,frontage:120}
}

// The aligned shops on a return have a clear strip in front of the
// counters. Grade that public space from the walk to the shop landing.
// Keep the flat under the deepest display (4.59 m beyond the shop axis).
// Other rows may carry a cart, a market arch or stalls right at the rim.
export const shopAxisZ=2.2
export function forecourtRun(c){
  return c.kind==='commerce'&&c.corner?Math.max(0,(c.d??16.4)/2-shopAxisZ-4.7):0
}

// Public shop entrances are finished with the street. Closed back-lane
// structures and private housing keep their own yards and plinths.
export function publicFrontage(c){
  return c.kind==='commerce'||c.kind==='market'||c.kind==='civicShop'||
    c.kind==='infill'&&c.use==='shop'&&c.frontage!=null
}

// Keep the same strips clear for construction and natural scatter.
// The return faces the main street along the plot's local X axis.
export function shopApproaches(c){
  const {su,sv,faceU:a,faceV:b,w,d}=c
  const depth=12
  const run=(d+depth)/2
  const out=[{su:su+a*run,sv:sv+b*run,faceU:a,faceV:b,w,d:depth}]
  if(c.corner){
    const wing=cornerReturn(c),side=c.corner.side
    const x=side*(w+depth)/2,z=wing.sz
    out.push({su:su+b*x+a*z,sv:sv-a*x+b*z,faceU:side*b,faceV:-side*a,w:wing.w,d:depth})
  }
  return out
}

export const infillSetback=.5
export const civicShopZ=-1.2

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
