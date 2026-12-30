// L0 Bounded Watershed & Drainage Graph (1152 m nominal valley rows, analytic sinks, shared divides).
// Guarantees continuous water stage that strictly descends to named endorheic lakes,
// and dry alluvial shelves + saddles for connected intercity routes on every seed.
import {basinNode,lakeWidth as poolWidth} from './drainage.js'
export {basinNode} from './drainage.js'
import {unit} from './seed.js'
import {floorDiv} from './frame.js'
import {BASIN_PITCH} from './limits.js'
import {smooth,mix} from './geology.js'
import {siteU,valleyAxisV,valleyRow} from './sites.js'
import {uplift} from './mountains.js'

const P=BASIN_PITCH // 1152 m
const HALF_SPAN=P/2 // 576 m

// Bounded caches for channel, valley and basin knots.
const kDiv=new Map(), kHalfW=new Map(), kBank=new Map(), kDepth=new Map(), kBasin=new Map(), kSaddle=new Map(), kBranch=new Map()
const STREAM_BANK_FAR=1e6
// Exact branch distance is only inspected near the branch; beyond this bbox
// margin streamBank is far enough that bank grading has fully saturated.
const STREAM_BBOX=130
// channelD blends back to the main channel over [BANK_BLEND, BRANCH_FADE_END]
// metres beyond the branch bank so distant land keeps its real hydrology.
const BANK_BLEND=24, BRANCH_FADE_END=32
const clamp=(x,a,b)=>x<a?a:x>b?b:x
function memo(map,ck,fn){
  const hit=map.get(ck)
  // These pure values are revisited heavily while sampling adjacent terrain.
  // FIFO bounds memory without rewriting the Map on every cache hit.
  if(hit!==undefined)return hit
  const v=fn()
  if(map.size>=512)map.delete(map.keys().next().value)
  map.set(ck,v)
  return v
}

export {valleyAxisV}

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
    const ford=rockyFord(root,k,j)
    const lo=Math.max(siteU(root,k,j)+216,ford+36)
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
    const freedom=unit(bn,'floodplain',0)
    const bend=-Math.min(207-lakeWidth,reach*.36)*(.26+.74*freedom)
    const skew=(unit(bn,'skew',0)-.5)*.53
    const cutoff=Math.min(40,reach*.10)*unit(bn,'cutoff',0)
    return {
      lo,hi,bend,cutoff,skew,lakeU,lakeWidth,ford,
      drift:Array.from({length:8},(_,i)=>unit(root,'oldChannel',7*k+i,j)*14-7),
      west:k*P,
      lakeRadius:46+unit(bn,'length',0)*44,
      lakeStage:0.8+0.5*unit(bn,'lakeStage',0),
      wLeft:divideStage(root,j,k),
      wRight:divideStage(root,j,k+1),
    }
  })
}

function channelShift(root,j,meta,u){
  const {lo,hi,bend,cutoff}=meta
  // Even on confined gravel beds the low-flow channel wanders within
  // its banks. Keep a stable shallow on the exposed rock of the ford.
  const t0=(u-meta.west)*(7/P),i=Math.min(6,Math.max(0,Math.floor(t0)))
  const drift=mix(meta.drift[i],meta.drift[i+1],smooth(t0-i))*smooth((Math.abs(u-meta.ford)-10)/52)
  if(u<=lo||u>=hi)return drift
  const x=(u-lo)/(hi-lo)
  const t=x+meta.skew*4*x*(1-x)*.72, arc=Math.sin(t*Math.PI)
  const shift=drift+arc*arc*(bend+cutoff*Math.sin(2*Math.PI*t))
  if(shift>=-96)return shift
  // In a confined valley the channel meets a rocky spur sooner. Leave
  // room for the foothills and the upper bank even on the narrowest fan.
  const gap=valleyAxisV(root,j,u)-valleyAxisV(root,j-1,u)
  const room=.5*gap-260-96
  return -96+room*Math.tanh((shift+96)/room)
}

export function channelAxisV(root,j,u){
  return valleyAxisV(root,j,u)+channelShift(root,j,basinMeta(root,Math.floor(u/P),j),u)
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
  return rockyFord(root,k,j+1)
}

// Low bedrock between two divides confines the river naturally. Its
// location can be surveyed before any transport links are selected.
function rockyFord(root,k,row){
  const j=row-1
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

// Small seasonal floodplain branches / drowned inlets. They leave the north
// bank of a wide lake and stay well inside the basin's lower floodplain so
// they never cross the town bench, trunk road or mountain-pass corridor.
function buildStreamBranch(root,k,j){
  const meta=basinMeta(root,k,j), lakeW=meta.lakeWidth
  if(lakeW<18)return null // only wide alluvial pools host an inlet
  const bn=basinNode(root,k,j)
  const chance=0.24+0.56*smooth((lakeW-18)/16)
  if(unit(bn,'streamBranch',0)>=chance)return null
  const baseW=1.5+2.3*unit(bn,'streamBranch',1)
  const mouthHalfW=baseW*1.25
  // Inset by the half-width and the whole channelD blend radius so the
  // branch and its bank influence stay inside the lower-floodplain window.
  const margin=mouthHalfW+BRANCH_FADE_END+2
  const kP=k*P, lakeU=meta.lakeU
  const uMin=Math.max(kP+585,lakeU-90)
  const uMax=Math.min(kP+808,siteU(root,k+1,j)-370,lakeU+90)
  const uA=uMin+margin,uB=uMax-margin
  if(uB-uA<6)return null
  const r=n=>unit(bn,'streamBranch',n)
  const u0=mix(uA,uB,r(2)), u3=mix(uA,uB,r(3)), span=uB-uA
  const u1=clamp(u0+(r(4)*2-1)*span*.45,uA,uB)
  const u2=clamp(u3+(r(5)*2-1)*span*.45,uA,uB)
  const N=9, us=[]
  for(let i=0;i<N;i++){
    const t=i/(N-1), it=1-t
    us.push(it*it*it*u0+3*it*it*t*u1+3*it*t*t*u2+t*t*t*u3)
  }
  // Stay far enough from the northern divide that neither the bank blend
  // nor the streamBank grading footprint reaches the adjacent valley row.
  let maxNorth=340
  for(const u of us){
    const gap=valleyAxisV(root,j,u)-valleyAxisV(root,j-1,u)
    const limit=gap/2-STREAM_BBOX-4
    if(limit<maxNorth)maxNorth=limit
  }
  if(maxNorth<120)return null
  const shift0=channelShift(root,j,meta,u0)
  let mouthS=clamp(shift0,-280,-3)
  mouthS=Math.min(mouthS,-mouthHalfW-1)
  // The mouth must open into water at the shared lake stage.
  const mouthProf=basinProfileAt(root,k,j,u0)
  if(Math.abs(mouthS-shift0)>mouthProf.halfW-0.5)return null
  // Seasonal inlets vary in length but always run north from the mouth.
  const wanted=160+140*r(6)
  const mag=Math.max(-mouthS+45,wanted)
  if(mag>maxNorth)return null
  const headS=-mag
  const points=[]
  for(let i=0;i<N;i++){
    const t=i/(N-1)
    const s=mix(mouthS,headS,t)
    const taper=smooth((1-t)/.35)
    points.push({u:us[i],v:valleyAxisV(root,j,us[i])+s,halfW:mouthHalfW*(1-.2*t)*taper})
  }
  return points
}
function branchData(root,k,j){
  return memo(kBranch,`${root.id}/${k}/${j}`,()=>{
    const points=buildStreamBranch(root,k,j)
    if(!points)return null
    let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity
    for(const p of points){
      if(p.u<minU)minU=p.u
      if(p.u>maxU)maxU=p.u
      if(p.v<minV)minV=p.v
      if(p.v>maxV)maxV=p.v
    }
    return {points,minU,maxU,minV,maxV}
  })
}
export function floodplainStream(root,k,j){
  return branchData(root,k,j)?.points??null
}

// Inspect bounded nearby valley rows (at most 3 rows) to find nearest drainage axis and gap.
export function watershedAt(root,U,V){
  const k=floorDiv(Math.floor(U),P)
  const bestRow=valleyRow(root,U,V)
  const bestAxis=valleyAxisV(root,bestRow,U),bestV=V-bestAxis,bestD=Math.abs(bestV)
  const prof=basinProfileAt(root,k,bestRow,U)
  const channelV=bestV-channelShift(root,bestRow,basinMeta(root,k,bestRow),U)
  const mainD=Math.abs(channelV)
  let channelD=mainD, streamBank=STREAM_BANK_FAR
  const branch=branchData(root,k,bestRow)
  if(branch&&
    U>=branch.minU-STREAM_BBOX&&U<=branch.maxU+STREAM_BBOX&&
    V>=branch.minV-STREAM_BBOX&&V<=branch.maxV+STREAM_BBOX){
    let d2=Infinity,hb=0
    const {points}=branch
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1],du=b.u-a.u,dv=b.v-a.v,len2=du*du+dv*dv
      let t=len2>0?((U-a.u)*du+(V-a.v)*dv)/len2:0
      t=t<0?0:t>1?1:t
      const pu=a.u+du*t,pv=a.v+dv*t,dd=(U-pu)*(U-pu)+(V-pv)*(V-pv)
      if(dd<d2){d2=dd;hb=a.halfW+(b.halfW-a.halfW)*t}
    }
    const dB=Math.sqrt(d2)
    streamBank=dB-hb
    if(hb>0){
      const fadeHead=smooth(hb/1.4)
      if(fadeHead>0){
        const H=prof.halfW
        // Inside the narrow branch map its width onto the main valley width;
        // outside, the branch bank rises linearly, then blends back to the
        // real main-channel distance before the bbox cutoff.
        const c=dB<=hb?H*(dB/hb):H+(dB-hb)
        const w=fadeHead*(1-smooth((streamBank-BANK_BLEND)/(BRANCH_FADE_END-BANK_BLEND)))
        if(w>0){
          const target=c<mainD?c:mainD
          channelD=mainD+(target-mainD)*w
        }
      }
    }
  }
  // Gap index: row between bestRow and neighbor on the side of bestV.
  const gapRow=bestV>=0?bestRow:bestRow-1
  return {
    k,j:bestRow,gapRow,v:bestV,d:bestD,axisV:bestAxis,channelV,channelD,streamBank,
    stageY:prof.stageY,halfW:prof.halfW,depth:prof.depth,
    isLake:prof.isLake,reachId:prof.reachId,
  }
}
