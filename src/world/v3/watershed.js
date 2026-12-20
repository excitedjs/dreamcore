// L0 Bounded Watershed & Drainage Graph (1152 m nominal valley rows, analytic sinks, shared divides).
// Guarantees continuous water stage that strictly descends to named endorheic lakes,
// and dry alluvial shelves + saddles for connected intercity routes on every seed.
import {child,unit} from './seed.js'
import {floorDiv} from './frame.js'
import {BASIN_PITCH} from './limits.js'
import {smooth,mix,geoClimateNode} from './geology.js'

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

export function basinNode(root,k,j){
  return child(geoClimateNode(root,k,j),'basin',k,j)
}

function rowKnot(root,j,idx){
  return memo(kRow,`${root.id}/${j}/${idx}`,()=>(unit(root,'rowAxis',j,idx)*2-1)*40) // [-40, +40] m every 576 m
}

// Smooth meandering valley centerline C_j(U) = j*P + f_j(U), |f'| < 0.209, rows >= 1072 m apart.
export function valleyAxisV(root,j,U){
  const g=U/HALF_SPAN
  const idx=Math.floor(g)
  const t=smooth(g-idx)
  return j*P+mix(rowKnot(root,j,idx),rowKnot(root,j,idx+1),t)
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
    return {
      lakeU:k*P+HALF_SPAN+(unit(bn,'lakeOffset',0)*2-1)*48,
      lakeStage:0.8+0.5*unit(bn,'lakeStage',0),
      wLeft:divideStage(root,j,k),
      wRight:divideStage(root,j,k+1),
    }
  })
}

// Evaluate one basin (k, j) at longitudinal coordinate U in [k*P, (k+1)*P].
export function basinProfileAt(root,k,j,U){
  const {lakeU,lakeStage,wLeft,wRight}=basinMeta(root,k,j)
  const onLeft=U<=lakeU
  const r=Math.abs(U-lakeU)
  const D=onLeft?(lakeU-k*P):((k+1)*P-lakeU)
  const wD=onLeft?wLeft:wRight
  const stageY=r<=90?lakeStage:lakeStage+(wD-lakeStage)*smooth((r-90)/(D-90))
  const g=U/HALF_SPAN, idx=Math.floor(g), t=smooth(g-idx)
  const baseHalfW=mix(channelHalfWidthAtKnot(root,j,idx),channelHalfWidthAtKnot(root,j,idx+1),t)
  const lakeBump=r<90?35*smooth(1-r/90):0 // up to ~44 m total half-width inside lake sink
  const halfW=mix(baseHalfW,localWidth(root,j,U),.74)+lakeBump
  const depth=mix(channelDepthAtKnot(root,j,idx),channelDepthAtKnot(root,j,idx+1),t)+(r<90?0.45*smooth(1-r/90):0)
  return {
    k,j,lakeU,lakeStage,stageY,halfW,depth,
    isLake:r<90,
    reachId:`basin/${k}/${j}/${r<90?'lake':onLeft?'west':'east'}`,
  }
}

// Saddle longitudinal station U_s in gap between valley row j and row j+1, span k.
export function gapSaddleU(root,k,j){
  return memo(kSaddle,`${root.id}/${k}/${j}`,()=>k*P+220+100*unit(root,'gapSaddle',k,j)) // k*P + [220, 320]
}

// Inspect bounded nearby valley rows (at most 3 rows) to find nearest drainage axis and gap.
export function watershedAt(root,U,V){
  const k=floorDiv(Math.floor(U),P)
  const jApprox=Math.round(V/P)
  let bestRow=jApprox, bestV=0, bestD=Infinity, bestAxis=0
  for(let j=jApprox-1;j<=jApprox+1;j++){
    const ax=valleyAxisV(root,j,U)
    const v=V-ax, d=Math.abs(v)
    if(d<bestD){bestD=d;bestV=v;bestRow=j;bestAxis=ax}
  }
  const prof=basinProfileAt(root,k,bestRow,U)
  // Gap index: row between bestRow and neighbor on the side of bestV.
  const gapRow=bestV>=0?bestRow:bestRow-1
  // Nearest saddle among spans k-1, k, k+1 in this gap.
  let minSaddleDist=Infinity, nearSaddleU=0
  for(let kk=k-1;kk<=k+1;kk++){
    const us=gapSaddleU(root,kk,gapRow)
    const sd=Math.abs(U-us)
    if(sd<minSaddleDist){minSaddleDist=sd;nearSaddleU=us}
  }
  return {
    k,j:bestRow,gapRow,v:bestV,d:bestD,axisV:bestAxis,
    stageY:prof.stageY,halfW:prof.halfW,depth:prof.depth,
    isLake:prof.isLake,reachId:prof.reachId,
    minSaddleDist,nearSaddleU,
  }
}
