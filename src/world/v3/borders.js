// Canonical shared border & interval solver (RFC §4.2).
// Canonicalizes rail direction (a <= b) before solving so reversing query order produces
// bit-identical crossing roots, closures, and barriers! Forbids uncertified open height jumps.
import {Q,WALKER_STEP_UP} from './limits.js'
import {roundDivBig} from './surface.js'

const STEP_UP_Q=Math.floor(WALKER_STEP_UP*Q)

// Evaluate one-sided profile height for an open interval (s0, s1):
// right-limit at s0 uses the LAST knot <= s0; left-limit at s1 uses the FIRST knot >= s1!
export function evalProfile(profile,sQ,side=0){
  if(sQ<profile[0].sQ)return profile[0].yQ
  const last=profile[profile.length-1]
  if(sQ>last.sQ)return last.yQ
  if(side>0){
    // Right-limit sQ+: find last knot with k.sQ <= sQ.
    let lo=0
    for(let i=0;i<profile.length;i++)if(profile[i].sQ<=sQ)lo=i
    if(profile[lo].sQ===sQ||lo===profile.length-1)return profile[lo].yQ
    const a=profile[lo], b=profile[lo+1]
    return a.yQ+roundDivBig(BigInt(b.yQ-a.yQ)*BigInt(sQ-a.sQ),BigInt(b.sQ-a.sQ))
  }
  for(let i=0;i<profile.length;i++){
    if(profile[i].sQ===sQ)return profile[i].yQ
    if(profile[i].sQ>sQ){
      const a=profile[i-1], b=profile[i]
      return a.yQ+roundDivBig(BigInt(b.yQ-a.yQ)*BigInt(sQ-a.sQ),BigInt(b.sQ-a.sQ))
    }
  }
  return last.yQ
}

// Solve a canonical shared border along straight rail [a, b] (in display ticks) with two profiles
// (profileA on left, profileB on right) and reserved crossing intervals openings=[{s0Q, s1Q, id, certified?}].
export function solveBorder({id,a,b,profileA,profileB,openings=[]}){
  const rawDx=b[0]-a[0], rawDz=b[1]-a[1]
  const lenQ=Math.round(Math.hypot(rawDx,rawDz))
  if(lenQ<=0)return {id,lenQ:0,walls:[],barriers:[],intervals:[]}

  // Canonicalize endpoint order so a <= b lexicographically (guarantees exact reversal symmetry!).
  const reversed=a[0]>b[0]||(a[0]===b[0]&&a[1]>b[1])
  const cA=reversed?b:a, cB=reversed?a:b
  const mirrorProf=p=>[...p].reverse().map(k=>({sQ:lenQ-k.sQ,yQ:k.yQ}))
  const pA=reversed?mirrorProf(profileB):profileA
  const pB=reversed?mirrorProf(profileA):profileB
  const ops=reversed
    ?openings.map(o=>({...o,s0Q:lenQ-o.s1Q,s1Q:lenQ-o.s0Q}))
    :openings

  const dx=cB[0]-cA[0], dz=cB[1]-cA[1]
  const invLen=1/lenQ
  const nx=-dz*invLen, nz=dx*invLen

  // 1. Collect all stations: rail ends, profile knots, opening bounds.
  const raw=[0,lenQ]
  for(const k of pA)if(k.sQ>0&&k.sQ<lenQ)raw.push(k.sQ)
  for(const k of pB)if(k.sQ>0&&k.sQ<lenQ)raw.push(k.sQ)
  for(const op of ops){
    if(op.s0Q>0&&op.s0Q<lenQ)raw.push(op.s0Q)
    if(op.s1Q>0&&op.s1Q<lenQ)raw.push(op.s1Q)
  }
  raw.sort((u,v)=>u-v)
  const base=raw.filter((v,i)=>i===0||v!==raw[i-1])

  // 2. Insert exact crossing roots where pA and pB exchange order (pure BigInt rounding!).
  const stations=[base[0]]
  for(let i=1;i<base.length;i++){
    const s0=base[i-1], s1=base[i]
    const d0=evalProfile(pA,s0,1)-evalProfile(pB,s0,1)
    const d1=evalProfile(pA,s1,-1)-evalProfile(pB,s1,-1)
    if((d0<0&&d1>0)||(d0>0&&d1<0)){
      const root=s0+roundDivBig(BigInt(s1-s0)*BigInt(Math.abs(d0)),BigInt(Math.abs(d0)+Math.abs(d1)))
      if(root>s0&&root<s1)stations.push(root)
    }
    stations.push(s1)
  }

  const findOpening=(s0,s1)=>{
    const sm=(s0+s1)*0.5
    return ops.find(op=>sm>op.s0Q&&sm<op.s1Q)??null
  }
  const ptAt=sQ=>[
    cA[0]+roundDivBig(BigInt(dx)*BigInt(sQ),BigInt(lenQ)),
    cA[1]+roundDivBig(BigInt(dz)*BigInt(sQ),BigInt(lenQ)),
  ]

  const walls=[], barriers=[], intervals=[]
  for(let i=1;i<stations.length;i++){
    const s0=stations[i-1], s1=stations[i]
    if(s1<=s0)continue
    const op=findOpening(s0,s1)
    const isOpen=!!op
    const yA0=evalProfile(pA,s0,1), yA1=evalProfile(pA,s1,-1)
    const yB0=evalProfile(pB,s0,1), yB1=evalProfile(pB,s1,-1)
    const maxDiff=Math.max(Math.abs(yA0-yB0),Math.abs(yA1-yB1))
    intervals.push({s0,s1,isOpen,yA0,yA1,yB0,yB1,maxDiff})
    if(isOpen){
      if(maxDiff>1&&!op.certified){
        throw new RangeError(`Uncertified open height jump (${maxDiff} ticks) on border ${id} opening ${op.id}`)
      }
      continue
    }
    if(maxDiff<=1)continue

    const p0=ptAt(s0), p1=ptAt(s1)
    const lo0=Math.min(yA0,yB0), hi0=Math.max(yA0,yB0)
    const lo1=Math.min(yA1,yB1), hi1=Math.max(yA1,yB1)
    const aHigher=(yA0+yA1)>=(yB0+yB1)
    walls.push({
      id:`${id}/wall/${i}`,
      role:'retaining',
      a:aHigher?p0:p1,
      b:aHigher?p1:p0,
      yLoA:aHigher?lo0:lo1,
      yHiA:aHigher?hi0:hi1,
      yLoB:aHigher?lo1:lo0,
      yHiB:aHigher?hi1:hi0,
      normal:aHigher?[nx,nz]:[-nx,-nz],
    })
    if(maxDiff>STEP_UP_Q){
      const yLoQ=Math.min(lo0,lo1)-Math.round(0.25*Q)
      const yHiQ=Math.max(hi0,hi1)+Math.round(1.10*Q)
      barriers.push({
        id:`${id}/barrier/${i}`,
        a:p0,b:p1,
        thickQ:Math.round(0.22*Q),
        yLoQ,yHiQ,
        visibleCapTopQ:Math.max(hi0,hi1)+(maxDiff>Math.round(0.70*Q)?Math.round(0.26*Q):0),
        visibleCapBotQ:Math.min(lo0,lo1)-Math.round(0.25*Q),
      })
    }
  }
  return {id,lenQ,walls,barriers,intervals}
}
