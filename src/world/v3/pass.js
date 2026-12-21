// Route a link between two surveyed river crossings. The survey itself has
// no knowledge of this module or which links will eventually be built.
import {heightAt} from './terrain.js'
import {departureU,gapSaddleU,valleyAxisV} from './watershed.js'
import {settlementRank} from './settlement-rank.js'
import {siteU} from './sites.js'
import {BASIN_PITCH as P} from './limits.js'

export const PASS_REACH=390
export const MAX_PASS_DU=2.45
const alignments=new Map()
// Straight approaches keep cottages and bridge tie-ins clear.
const LOWER_APPROACH=154, UPPER_APPROACH=62

// Uniform cubic B-spline in absolute survey metres. Three repeated control
// points at each end give a straight tie-in with zero curvature. The convex
// hull bounds the entire road, not just its sampled stations.
function stationOn({a,b,step,x},v){
  if(v<=a)return {u:x[0],du:0}
  if(v>=b)return {u:x[x.length-1],du:0}
  const t=(v-a)/step, i=Math.min(Math.floor(t),x.length-4), p=t-i,q=1-p
  const d0=x[i+1]-x[i], d1=x[i+2]-x[i+1], d2=x[i+3]-x[i+2]
  return {
    u:x[i+1]+(d1*(1+3*p+3*p*p-2*p*p*p)-d0*q*q*q+d2*p*p*p)/6,
    du:(d0*q*q+d1*(1+2*p*q)+d2*p*p)/(2*step),
  }
}

// Conservative earthworks estimate shared by alignment and link selection.
// Allow 1.4% rise from either approach, leaving room to round the joins.
function gradeCeiling(a,b,v){
  return Math.min(4.7+.014*(v-a),4.1+.014*(b-v))
}

function survey(root,k,j){
  const from=departureU(root,k,j), to=gapSaddleU(root,k,j)
  const low=valleyAxisV(root,j,from), river=valleyAxisV(root,j+1,to)
  const a=low+LOWER_APPROACH, b=river-UPPER_APPROACH
  const n=Math.max(5,Math.round((b-a)/145)), step=(b-a)/n
  const edge=row=>settlementRank(root,k,row)==='village'?-Infinity:Math.min(siteU(root,k,row)+209,k*P+419)
  const lowerEdge=edge(j), upperEdge=edge(j+1)
  const left=Math.max(Math.min(from,to)-PASS_REACH,k*P-570)
  const right=Math.min(Math.max(from,to)+PASS_REACH,k*P+570)
  const route={a,b,step,x:new Float64Array(n+3)}
  // Survey a cross section every ~24 m. Adjacent trials share samples
  // across the hillside. Interpolate the 12 m grid to avoid stair-stepping.
  const sections=Array.from({length:n*6-1},(_,i)=>{
    const v=a+step*(i+1)/6
    const cells=new Map()
    const height=id=>{
      if(!cells.has(id))cells.set(id,heightAt(root,id*12,v).bedY)
      return cells.get(id)
    }
    // A grade-bounded road cannot reach terrain above this envelope
    // without cutting. Reserve headroom for the approach transitions.
    const ceiling=gradeCeiling(a,b,v)
    return {v,ceiling,height}
  })

  let best=Infinity, bestPeak=Infinity, choice
  function consider(x){
    route.x=x
    let cost=0, peak=0, angle=0
    for(const s of sections){
      const {v,height,ceiling}=s
      const {u,du}=stationOn(route,v)
      if(u<lowerEdge&&v<valleyAxisV(root,j,u)+364||
         u<upperEdge&&v>valleyAxisV(root,j+1,u)-242)return
      const next=Math.atan(du)
      const change=Math.abs(next-angle)
      const ds=Math.hypot(1,du)
      const ix=Math.floor(u/12), t=u/12-ix
      const y=height(ix)*(1-t)+height(ix+1)*t
      const cut=Math.max(0,y-ceiling)
      peak=Math.max(peak,cut)
      // Pay for excavation, hauling over a high col, extra distance and
      // steering. A clear direct line wins over a gratuitous detour.
      cost+=ds*(cut*cut+Math.max(0,y-6)*.035)+3*(ds-1)+13*change*change
      if(cost>=best)return
      angle=next
    }
    cost+=peak*peak*4
    if(cost>=best)return
    // Certify the narrowest turn and ward setbacks at a finer spacing.
    let prev=0, distance=0
    const headings=[], positions=[]
    for(let i=1;i<=n*24;i++){
      const v=a+i*step/24, {u,du}=stationOn(route,v)
      const mid=(du+prev)*.5
      if(Math.abs(du)>MAX_PASS_DU-.02||Math.abs(du-prev)*24/step>.018*(1+mid*mid)**1.5)return
      if(u<lowerEdge&&v<valleyAxisV(root,j,u)+355||
         u<upperEdge&&v>valleyAxisV(root,j+1,u)-230)return
      // Reject a rapid steering reversal even if its radius is legal.
      distance+=step/24*Math.hypot(1,mid)
      const end=Math.atan(du)
      let min=end,max=end
      for(let h=headings.length-1;h>=0&&distance-positions[h]<=106;h--){
        const d=headings[h]
        if(max-Math.max(end,d)>.123||Math.min(end,d)-min>.123)return
        min=Math.min(min,d)
        max=Math.max(max,d)
      }
      headings.push(end)
      positions.push(distance)
      prev=du
    }
    bestPeak=peak
    choice=x
    best=cost
  }

  // Compare direct, delayed and early traverses with transverse searches
  // for a col. Refine the individual bends on both sides of that col.
  function trial(leave,arrive,at,span){
    const x=new Float64Array(n+3)
    for(let i=0;i<x.length;i++){
      const v=a+(i-1)*step
      const t=(i-leave)/(arrive-leave)
      x[i]=i<=leave?from:i>=arrive?to:at===undefined?from+(to-from)*t:at
      if(i>leave&&i<arrive){
        if(v<low+370)x[i]=Math.max(x[i],Math.min(from,lowerEdge+12))
        if(v>river-260)x[i]=Math.max(x[i],Math.min(to,upperEdge+12))
        if(span)x[i]+=(1-span)*(from+(to-from)*t-x[i])
      }
    }
    consider(x)
  }
  trial(2,n)
  for(let u=right;u>=left;u-=48){trial(2,n,u,1);trial(2,n,u,.55)}
  // A straight traverse can clip a ward close to a portal even when
  // the divide itself is low. Before accepting a deep cut, try keeping
  // either approach straight for one more knot, then both together.
  if(bestPeak>5){
    trial(3,n)
    trial(2,n-1)
    trial(3,n-1)
  }
  if(!choice){
    // Compressed valleys can leave too few free knots. Use a single
    // monotone traverse between the limiting ward and the opposite bank.
    // Its three-span cubic basis has no internal steering reversal.
    let begin=a, end=b
    for(let i=0;i<=48;i++){
      const u=from+(to-from)*i/48
      if(u<lowerEdge)begin=Math.max(begin,valleyAxisV(root,j,u)+360)
      if(u<upperEdge)end=Math.min(end,valleyAxisV(root,j+1,u)-238)
    }
    return {a:begin,b:end,step:(end-begin)/3,x:[from,from,from,to,to,to]}
  }
  for(const stride of [64,32,16,8]){
    for(let i=3;i<n;i++)for(const dir of [-1,1]){
      const x=choice.slice()
      x[i]+=dir*stride
      if(x[i]>=left&&x[i]<=right)consider(x)
    }
  }
  return {a,b,step,x:choice}
}

function alignment(root,k,j){
  const key=`${root.id}/${k}/${j}`
  let route=alignments.get(key)
  if(!route){
    route=survey(root,k,j)
    if(alignments.size>=512)alignments.delete(alignments.keys().next().value)
    alignments.set(key,route)
  }
  return route
}

export function passStation(root,k,j,v){
  return stationOn(alignment(root,k,j),v)
}

export function estimatedPassCut(root,k,j){
  const route=alignment(root,k,j)
  const a=valleyAxisV(root,j,departureU(root,k,j))+LOWER_APPROACH
  const b=valleyAxisV(root,j+1,gapSaddleU(root,k,j))-UPPER_APPROACH
  let peak=0
  for(let v=a+18;v<b;v+=36){
    const {u}=stationOn(route,v)
    peak=Math.max(peak,heightAt(root,u,v).bedY-gradeCeiling(a,b,v))
  }
  return peak
}
