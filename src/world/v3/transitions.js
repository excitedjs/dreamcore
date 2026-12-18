// Canonical fixed-point transition solver: stairs, ramps, aprons, cheek walls, and retaining closures.
// Every transition is solved once in exact ticks (Q = 1024/m) and consumed identically by full, proxy, and Walker.
import {Q,STAIR_MAX_RISE,STAIR_MIN_TREAD,STAIR_MAX_RISES_PER_FLIGHT,LANDING_MIN_LEN,WALKER_STEP_UP,RAMP_MAX_GRADE} from './limits.js'
import {triangulateConvex3D} from './surface.js'

const MAX_RISE_Q=Math.floor(STAIR_MAX_RISE*Q) // 174 ticks (~0.1699 m)
// Add +2 ticks margin over 0.30 m so worst-case +/-0.5 tick rounding at arbitrary rotations stays >= 0.300 m!
const MIN_TREAD_Q=Math.ceil(STAIR_MIN_TREAD*Q)+2 // 310 ticks (~0.3027 m)
const MIN_LANDING_Q=Math.ceil(LANDING_MIN_LEN*Q) // 1229 ticks (~1.2002 m)
const STEP_UP_Q=Math.floor(WALKER_STEP_UP*Q) // 353 ticks (~0.3447 m)
const ORDINARY_STEP_Q=Math.floor(0.12*Q) // 122 ticks (~0.119 m)

// Compute canonical stair step stations from loQ -> hiQ along a 1D run starting at s0Q.
// Strictly rejects negative rise or non-positive run; handles zero rise cleanly within availRunQ.
export function solveStairProfile(loQ,hiQ,availRunQ){
  const D=hiQ-loQ
  if(D<0)return {ok:false,reason:'negative_rise',rises:0}
  if(availRunQ<=0)return {ok:false,reason:'insufficient_run',minRequiredQ:1,rises:0}
  if(D===0)return {ok:true,kind:'flush',rises:0,heights:[loQ],totalRunQ:availRunQ,segments:[{s0:0,s1:availRunQ,yQ:loQ,kind:'landing',index:0}]}
  const N=Math.ceil(D/MAX_RISE_Q)
  const heights=[]
  for(let k=0;k<=N;k++)heights.push(loQ+Math.round(k*D/N))
  // Count intermediate landings (one after every 10 rises, replacing that tread).
  const midLandings=Math.floor((N-1)/STAIR_MAX_RISES_PER_FLIGHT)
  const normalTreads=(N-1)-midLandings
  const minRequiredQ=2*MIN_LANDING_Q+normalTreads*MIN_TREAD_Q+midLandings*MIN_LANDING_Q
  if(availRunQ<minRequiredQ)return {ok:false,reason:'insufficient_run',minRequiredQ,rises:N}
  const extra=availRunQ-minRequiredQ
  const treadQ=normalTreads>0?MIN_TREAD_Q+Math.floor(extra/(normalTreads+2)):MIN_TREAD_Q
  const usedTreads=normalTreads*treadQ+midLandings*MIN_LANDING_Q
  const landLoQ=MIN_LANDING_Q+Math.floor((availRunQ-usedTreads-2*MIN_LANDING_Q)/2)
  const landHiQ=availRunQ-usedTreads-landLoQ

  const segments=[]
  let s=0
  segments.push({s0:s,s1:s+landLoQ,yQ:heights[0],kind:'landing',index:0})
  s+=landLoQ
  for(let k=1;k<N;k++){
    const isMid=(k%STAIR_MAX_RISES_PER_FLIGHT===0)
    const run=isMid?MIN_LANDING_Q:treadQ
    segments.push({s0:s,s1:s+run,yQ:heights[k],kind:isMid?'midLanding':'tread',index:k})
    s+=run
  }
  segments.push({s0:s,s1:s+landHiQ,yQ:heights[N],kind:'landing',index:N})
  return {ok:true,kind:'stairs',rises:N,heights,totalRunQ:availRunQ,segments}
}

// Build exact 3D structural faces (walkable treads/landings), riser faces, stepped cheek walls,
// and safety barriers for an axis-aligned or oriented rectangular staircase strip in display ticks.
// Returns `cutHoles` = exact list of quantized tread/landing 2D convex quads so subtracting `cutHoles`
// from any host polygon preserves EXACT 0n BigInt projected area even for arbitrary rotated stairs!
export function buildStairGeometry({id,oxQ,ozQ,fx,fz,halfWidthQ,loQ,hiQ,runQ,adjLeftYQ,adjRightYQ,material=0}){
  const prof=solveStairProfile(loQ,hiQ,runQ)
  if(!prof.ok)return prof
  const rx=-fz, rz=fx
  const pt=(sQ,uQ)=>[
    Math.round(oxQ+fx*sQ+rx*uQ),
    Math.round(ozQ+fz*sQ+rz*uQ),
  ]
  const faces=[]
  const cutHoles=[]
  const walls=[]
  const barriers=[]
  const loAll=Math.min(loQ,hiQ,adjLeftYQ??loQ,adjRightYQ??loQ)-Math.round(0.35*Q)
  const hiAll=Math.max(loQ,hiQ,adjLeftYQ??hiQ,adjRightYQ??hiQ)

  // Quantize each station's left & right vertex ONCE so consecutive treads share bit-identical edges
  // and subtracting `cutHoles` from the host terrain yields 0n exact area difference at ANY rotation!
  const leftV=[], rightV=[]
  for(let i=0;i<=prof.segments.length;i++){
    const sQ=i<prof.segments.length?prof.segments[i].s0:prof.segments[prof.segments.length-1].s1
    leftV.push(pt(sQ,-halfWidthQ))
    rightV.push(pt(sQ,halfWidthQ))
  }

  for(let i=0;i<prof.segments.length;i++){
    const seg=prof.segments[i]
    const p00=leftV[i], p10=rightV[i], p11=rightV[i+1], p01=leftV[i+1]
    cutHoles.push([p00,p10,p11,p01])
    faces.push({
      id:`${id}/${seg.kind}/${seg.index}`,
      role:seg.kind==='tread'?'stairTread':'stairLanding',
      material,
      passable:true,
      quad:[
        [p00[0],seg.yQ,p00[1]],
        [p10[0],seg.yQ,p10[1]],
        [p11[0],seg.yQ,p11[1]],
        [p01[0],seg.yQ,p01[1]],
      ],
    })
    // Vertical riser face from previous segment top to current segment top.
    if(i>0){
      const prev=prof.segments[i-1]
      if(seg.yQ!==prev.yQ){
        walls.push({
          id:`${id}/riser/${i}`,
          role:'riser',
          a:p00,b:p10,
          yLoA:prev.yQ,yHiA:seg.yQ,
          yLoB:prev.yQ,yHiB:seg.yQ,
          normal:[-fx,-fz],
        })
      }
    }
    // Left & right stepped cheek closure faces sealing each tread/landing against adjacent yard height!
    const yAdjL=adjLeftYQ??hiQ, yAdjR=adjRightYQ??hiQ
    const topL=Math.max(seg.yQ,yAdjL)+Math.round(0.20*Q)
    const topR=Math.max(seg.yQ,yAdjR)+Math.round(0.20*Q)
    walls.push({
      id:`${id}/cheekL/${i}`,role:'cheek',
      a:p00,b:p01,
      yLoA:loAll,yHiA:topL,yLoB:loAll,yHiB:topL,
      normal:[rx,rz],
    })
    walls.push({
      id:`${id}/cheekR/${i}`,role:'cheek',
      a:p11,b:p10,
      yLoA:loAll,yHiA:topR,yLoB:loAll,yHiB:topR,
      normal:[-rx,-rz],
    })
  }
  // Continuous solid cheek barriers along BOTH sides of the full staircase run.
  const cheekThickQ=Math.round(0.18*Q)
  const bLo=loAll, bHi=hiAll+Math.round(1.15*Q)
  for(const [tag,side] of [['L',-1],['R',1]]){
    const offU=side*(halfWidthQ+cheekThickQ*0.5)
    const a=pt(0,offU), b=pt(runQ,offU)
    barriers.push({
      id:`${id}/cheekBarrier/${tag}`,
      a,b,thickQ:cheekThickQ,yLoQ:bLo,yHiQ:bHi,
      visibleCapTopQ:hiAll+Math.round(0.24*Q),
      visibleCapBotQ:loAll,
    })
  }
  const footprint=[leftV[0],rightV[0],rightV[rightV.length-1],leftV[leftV.length-1]]
  // Exact closed simple boundary polygon formed by the quantized tread/landing station chains (0n area loss at ANY rotation!).
  const boundaryPoly=[...leftV,...rightV.slice().reverse()]
  return {ok:true,kind:prof.kind,profile:prof,footprint,boundaryPoly,cutHoles,faces,walls,barriers}
}

// Certified sloped transition apron bridging an unequal rail segment [a0, a1] (with heights yA0, yA1)
// smoothly onto an interior target line [b0, b1] (heights yB0, yB1).
// Validates TRUE 2D gradient |grad Y| <= maxGrade on EVERY emitted triangle AND emits return-curb
// barriers on any short end whose height jump exceeds the 0.12 m ordinary-route step limit!
export function buildApronGeometry({id,a0,a1,b0,b1,yA0,yA1,yB0,yB1,maxGrade=RAMP_MAX_GRADE,role='sidewalk'}){
  const run0=Math.hypot(b0[0]-a0[0],b0[1]-a0[1]), run1=Math.hypot(b1[0]-a1[0],b1[1]-a1[1])
  if(run0<=0||run1<=0)return {ok:false,reason:'degenerate_apron'}
  const quad3=[
    [a0[0],yA0,a0[1]],
    [b0[0],yB0,b0[1]],
    [b1[0],yB1,b1[1]],
    [a1[0],yA1,a1[1]],
  ]
  const tris=triangulateConvex3D(quad3)
  if(tris.length<2)return {ok:false,reason:'degenerate_apron'}
  for(const [p,q,r] of tris){
    // Exact 2D plane gradient: ny*y + nx*x + nz*z = const -> |grad Y| = hypot(nx, nz) / |ny|
    const ux=q[0]-p[0], uy=q[1]-p[1], uz=q[2]-p[2]
    const vx=r[0]-p[0], vy=r[1]-p[1], vz=r[2]-p[2]
    const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx
    if(Math.abs(ny)<1e-6)return {ok:false,reason:'vertical_apron'}
    const grad=Math.hypot(nx,nz)/Math.abs(ny)
    if(grad>maxGrade+1e-6)return {ok:false,reason:'apron_too_steep',grad,maxGrade}
  }
  const cutHole=[a0,b0,b1,a1]
  const walls=[], barriers=[]
  const addEnd=(tag,p0,p1,y0,y1,nrm)=>{
    const diff=Math.abs(y0-y1)
    if(diff<=1)return
    walls.push({
      id:`${id}/end/${tag}`,role:'retaining',a:p0,b:p1,
      yLoA:Math.min(y0,y1),yHiA:Math.max(y0,y1),
      yLoB:y1,yHiB:y1,normal:nrm,
    })
    if(diff>ORDINARY_STEP_Q){
      barriers.push({
        id:`${id}/endBarrier/${tag}`,
        a:p0,b:p1,
        thickQ:Math.round(0.18*Q),
        yLoQ:Math.min(y0,y1)-Math.round(0.25*Q),
        yHiQ:Math.max(y0,y1)+Math.round(1.10*Q),
        visibleCapTopQ:Math.max(y0,y1)+Math.round(0.18*Q),
        visibleCapBotQ:Math.min(y0,y1)-Math.round(0.20*Q),
      })
    }
  }
  addEnd('0',a0,b0,yA0,yB0,[0,-1])
  addEnd('1',a1,b1,yA1,yB1,[0,1])
  return {ok:true,kind:'apron',faces:[{id:`${id}/apron`,role,passable:true,quad:quad3}],cutHoles:[cutHole],walls,barriers}
}

export {MAX_RISE_Q,MIN_TREAD_Q,MIN_LANDING_Q,STEP_UP_Q}
