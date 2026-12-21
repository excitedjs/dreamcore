// Street offsets name the corridors in a county plan. Their actual centre lines
// vary independently. Keep the river, dry shelf and road geometry distinct.
import {BASIN_PITCH as P} from './limits.js'
import {mix,smooth,geologyAt} from './geology.js'
import {settlementRank,passOpen} from './settlements.js'
import {siteU} from './sites.js'
import {valleyAxisV,departureU,basinProfileAt} from './watershed.js'

// Between the last mountain pass and the next high street take the chord
// across the floodplain, merging tangentially at the two ends. Limit the
// cut to keep the carriageway above the lake and below the foothills.
const alignments=new Map()
function corridor(root,k,j){
  const id=`${root.id}/${k}/${j}`
  if(alignments.has(id))return alignments.get(id)
  const pass=n=>passOpen(root,n,j)||passOpen(root,n,j-1)
  const developed=n=>settlementRank(root,n,j)!=='village'
  // A rural hamlet has no trunk junction of its own. Cross its whole
  // catchment without an artificial return to the town's 120 m offset.
  let left=k,right=k+1
  while(!pass(left)&&!developed(left))left--
  while(!pass(right)&&!developed(right))right++
  const lo=pass(left)?departureU(root,left,j)+16:siteU(root,left,j)+210
  const hi=developed(right)?siteU(root,right,j)-245:siteU(root,right,j)-16
  const a=valleyAxisV(root,j,lo), b=valleyAxisV(root,j,hi)
  const mid=(lo+hi)/2
  const geo=geologyAt(root,mid,(a+b)*.5)
  const lake=basinProfileAt(root,Math.floor(mid/P),j,mid)
  const width=basinProfileAt(root,Math.floor(mid/P),j,lake.lakeU).halfW
  // Cross the low bench on dry, rocky reaches; leave the marsh and
  // reservoir margins a wider setback on flood-prone alluvium.
  const low=38*(1-geo.moisture)+16*geo.hardness-width*.38
  const road={lo,hi,a,b,low}
  if(alignments.size>=512)alignments.delete(alignments.keys().next().value)
  alignments.set(id,road)
  return road
}

export function streetV(root,j,u,offsetV=120){
  const base=valleyAxisV(root,j,u)+offsetV
  let k=Math.round(u/P)
  if(offsetV===120){
    if(u<siteU(root,k,j))k--
    const {lo,hi,a,b,low}=corridor(root,k,j)
    if(u<=lo||u>=hi)return base
    const blend=smooth((u-lo)/225)*smooth((hi-u)/225)
    const cut=mix(a,b,(u-lo)/(hi-lo))+offsetV-low-base
    const limit=cut>0?10:37
    return base+blend*limit*Math.tanh(.65*cut/limit)
  }

  // Long sightlines across a district. Grade the back street to a chord
  // of the valley instead of adding oscillations to the river's meanders.
  const center=siteU(root,k,j)
  const u0=center-292,u1=center+188
  const a=valleyAxisV(root,j,u0), b=valleyAxisV(root,j,u1)
  const diff=mix(a,b,(u-u0)/(u1-u0))+offsetV-base
  if(Math.abs(offsetV)<65){
    const sign=Math.sign(offsetV)
    const floor=48-Math.abs(offsetV), x=3*Math.tanh(diff*sign/7)
    // Round off the clearance limit so a quay never has a tangent jump.
    const t=x-floor
    return base+sign*(t<=-1?floor:t>=1?x:floor+(t+1)**2/4)
  }
  const reach=offsetV>310||offsetV< -175?6:offsetV>175&&offsetV<212?5:13
  return base+reach*Math.tanh(.55*diff/reach)
}

// Chord through adjacent six-metre stations, also used for curb furniture.
export function streetFrame(root,j,u,offsetV=120){
  const v=streetV(root,j,u,offsetV)
  const slope=(streetV(root,j,u+6,offsetV)-streetV(root,j,u-6,offsetV))/12
  const inv=1/Math.hypot(1,slope)
  return {u,v,tx:inv,tz:slope*inv,nx:-slope*inv,nv:inv}
}

// A diagonal is one direct street, with a square cut at the two stop
// lines. Only the transverse section at each junction needs trimming.
export function crossStation({u,endU=u,vLo,vHi},v){
  if(endU===u||v<=vLo)return {u,du:0}
  if(v>=vHi)return {u:endU,du:0}
  const du=(endU-u)/(vHi-vLo)
  return {u:u+du*(v-vLo),du}
}
