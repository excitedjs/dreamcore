// L0 Bounded Watershed & Drainage Graph (1152 m nominal valley rows, analytic sinks, shared divides).
// Guarantees continuous water stage that strictly descends to named endorheic lakes,
// and dry alluvial shelves + saddles for connected intercity routes on every seed.
import {basinNode,lakeWidth as poolWidth} from './drainage.js'
export {basinNode} from './drainage.js'
import {unit} from './seed.js'
import {floorDiv} from './frame.js'
import {BASIN_PITCH} from './limits.js'
import {smooth,mix} from './geology.js'
import {siteU,valleyShift,regionalDrift,valleyRow} from './sites.js'
import {uplift} from './mountains.js'

const P=BASIN_PITCH // 1152 m
const HALF_SPAN=P/2 // 576 m

// Bounded caches for channel, valley and basin knots.
const kRow=new Map(), kDiv=new Map(), kHalfW=new Map(), kBank=new Map(), kDepth=new Map(), kBasin=new Map(), kSaddle=new Map()
function memo(map,ck,fn){
  const hit=map.get(ck)
  if(hit!==undefined){map.delete(ck);map.set(ck,hit);return hit}
  const v=fn()
  if(map.size>=512)map.delete(map.keys().next().value)
  map.set(ck,v)
  return v
}

function rowKnot(root,j,idx){
  return memo(kRow,`${root.id}/${j}/${idx}`,()=>(unit(root,'rowAxis',j,idx)*2-1)*40) // [-40, +40] m every 576 m
}

// The regional valley placement carries the shorter 576 m channel meanders.
export function valleyAxisV(root,j,U){
  const g=U/HALF_SPAN
  const idx=Math.floor(g)
  const t=smooth(g-idx)
  return j*P+regionalDrift(root,U)+valleyShift(root,j,U)+mix(rowKnot(root,j,idx),rowKnot(root,j,idx+1),t)
}

function divideStage(root,j,k){
  return memo(kDiv,`${root.id}/${j}/${k}`,()=>2.1+0.4*unit(root,'divideStage',j,k)) // [2.1, 2.5] m
}

function channelHalfWidthAtKnot(root,j,idx){
  return memo(kHalfW,`${root.id}/${j}/${idx}`,()=>5.0+4.0*unit(root,'chanHalfW',j,idx)) // [5, 9] m
}

// Short eroded reaches and wider pools remain within the original 5–9 m
// half-width. Absolute stations keep the bank continuous at basin divides.
function localWidth(root,j,u){
  const g=u/28, i=Math.floor(g)
  const width=n=>memo(kBank,`${root.id}/${j}/${n}`,()=>5+4*unit(root,'pool',j,n))
  return mix(width(i),width(i+1),smooth(g-i))
}

function channelDepthAtKnot(root,j,idx){
  return memo(kDepth,`${root.id}/${j}/${idx}`,()=>0.7+1.2*unit(root,'chanDepth',j,idx)) // [0.7, 1.9] m
}

function basinMeta(root,k,j){
  return memo(kBasin,`${root.id}/${k}/${j}`,()=>{
    const bn=basinNode(root,k,j)
    const home=k===0&&j===0
    // The rocky reach of the fan precedes the first mobile alluvium.
    // Crossings are restricted to this reach, independently of which
    // links (if any) the route planner later chooses to build.
    const {hi:fanEnd}=rockyReach(root,k,j)
    const lo=Math.max(siteU(root,k,j)+216,fanEnd+26)
    const hi=Math.min((k+1)*P-40,Math.max((k+1)*P-520,siteU(root,k+1,j)-366))
    const roll=unit(bn,'lakeOffset',0)
    // The receiving pool can be a narrow backwater in a confined reach.
    // Keep its widest cross-section clear of all bridge approaches.
    const a=Math.max(lo+45,fanEnd+98,k*P+392)
    const b=Math.min((k+1)*P-290,Math.max(a+20,hi-40))
    const lakeU=home?k*P+HALF_SPAN+(roll*2-1)*48:mix(a,b,roll)
    const lakeWidth=poolWidth(root,k,j)
    const reach=Math.max(0,hi-lo)
    // The channel can leave the road bench where the floodplain opens,
    // returning to the surveyed channel at quays and mountain crossings.
    const bend=-Math.min(107-lakeWidth,reach*.18)*(.44+.56*unit(bn,'floodplain',0))
    const cutoff=Math.min(22,reach*.055)*unit(bn,'cutoff',0)
    return {
      lo,hi,bend,cutoff,lakeU,lakeWidth,
      lakeRadius:46+unit(bn,'length',0)*44,
      lakeStage:0.8+0.5*unit(bn,'lakeStage',0),
      wLeft:divideStage(root,j,k),
      wRight:divideStage(root,j,k+1),
    }
  })
}

function channelShift(meta,u){
  const {lo,hi,bend,cutoff}=meta
  if(u<=lo||u>=hi)return 0
  const t=(u-lo)/(hi-lo), arc=Math.sin(t*Math.PI)
  return arc*arc*(bend+cutoff*Math.sin(2*Math.PI*t))
}

export function channelAxisV(root,j,u){
  return valleyAxisV(root,j,u)+channelShift(basinMeta(root,Math.floor(u/P),j),u)
}

// Alluvial ground spreads out on the approach to a lake. The sediment
// deposit tapers off before the next basin divide.
export function alluvialShelf(root,u,j){
  const {lakeU,lakeWidth}=basinMeta(root,Math.floor(u/P),j)
  return smooth(lakeWidth/24)*smooth((290-Math.abs(u-lakeU))/140)
}

// Evaluate one basin (k, j) at longitudinal coordinate U in [k*P, (k+1)*P].
export function basinProfileAt(root,k,j,U){
  const {lakeU,lakeStage,wLeft,wRight,lakeWidth,lakeRadius}=basinMeta(root,k,j)
  const onLeft=U<=lakeU
  const r=Math.abs(U-lakeU)
  const D=onLeft?(lakeU-k*P):((k+1)*P-lakeU)
  const wD=onLeft?wLeft:wRight
  const stageY=r<=90?lakeStage:lakeStage+(wD-lakeStage)*smooth((r-90)/(D-90))
  const g=U/HALF_SPAN, idx=Math.floor(g), t=smooth(g-idx)
  const baseHalfW=mix(channelHalfWidthAtKnot(root,j,idx),channelHalfWidthAtKnot(root,j,idx+1),t)
  const lakeBump=r<lakeRadius?lakeWidth*smooth(1-r/lakeRadius):0 // up to ~44 m total half-width inside lake sink
  const halfW=mix(baseHalfW,localWidth(root,j,U),.74)+lakeBump
  const depth=mix(channelDepthAtKnot(root,j,idx),channelDepthAtKnot(root,j,idx+1),t)+(r<90?0.45*smooth(1-r/90):0)
  return {
    k,j,lakeU,lakeStage,stageY,halfW,depth,
    isLake:r<90,
    reachId:`basin/${k}/${j}/${r<90?'lake':onLeft?'west':'east'}`,
  }
}

function rockyReach(root,k,j){
  const lo=Math.max(k*P+64,Math.min(k*P+430,siteU(root,k,j)+220))
  return {lo,hi:k*P+430}
}

// Bridge on the far side of the divide. When both links are open the
// arriving and departing roads share one through junction on the trunk.
export function gapSaddleU(root,k,j){
  return memo(kSaddle,`${root.id}/${k}/${j}`,()=>{
    // Survey the ungraded divide, before pass construction can lower it.
    // Leave room between the far town and its downstream lake.
    const {lo,hi}=rockyReach(root,k,j+1)
    let best=Infinity,station=lo
    for(let n=0;n<10;n++){
      const u=mix(lo,hi,(n+unit(root,'gapSaddle',k,j,n))/10)
      const mid=valleyAxisV(root,j+1,u)
      const lower=valleyAxisV(root,j,u), upper=valleyAxisV(root,j+2,u)
      // Prefer a ford with low approaches on BOTH sides of the stream.
      const before=uplift(root,u,mid-300,undefined,j,lower,mid)
      const after=uplift(root,u,mid+355,undefined,j+1,mid,upper)
      const cost=before.height+after.height+.025*(u-lo)
      if(cost<best){best=cost;station=u}
    }
    return station
  })
}

export function departureU(root,k,j){
  return gapSaddleU(root,k,j-1)
}

// Inspect bounded nearby valley rows (at most 3 rows) to find nearest drainage axis and gap.
export function watershedAt(root,U,V){
  const k=floorDiv(Math.floor(U),P)
  const jApprox=valleyRow(root,U,V)
  let bestRow=jApprox, bestV=0, bestD=Infinity, bestAxis=0
  for(let j=jApprox-1;j<=jApprox+1;j++){
    const ax=valleyAxisV(root,j,U)
    const v=V-ax, d=Math.abs(v)
    if(d<bestD){bestD=d;bestV=v;bestRow=j;bestAxis=ax}
  }
  const prof=basinProfileAt(root,k,bestRow,U)
  const channelV=bestV-channelShift(basinMeta(root,k,bestRow),U)
  // Gap index: row between bestRow and neighbor on the side of bestV.
  const gapRow=bestV>=0?bestRow:bestRow-1
  return {
    k,j:bestRow,gapRow,v:bestV,d:bestD,axisV:bestAxis,channelV,channelD:Math.abs(channelV),
    stageY:prof.stageY,halfW:prof.halfW,depth:prof.depth,
    isLake:prof.isLake,reachId:prof.reachId,
  }
}
