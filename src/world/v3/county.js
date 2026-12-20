// L05 County & Town Seat Planner (purely downstream of L0 geology & watershed).
// Selects county archetype, name, dry-shelf town seat, portals, and world survey frame.
import {child,unit,pick,bits} from './seed.js'
import {toQ,createFrame} from './frame.js'
import {BASIN_PITCH} from './limits.js'
import {basinNode,valleyAxisV,basinProfileAt,gapSaddleU} from './watershed.js'
import {slopeAt} from './terrain.js'

const P=BASIN_PITCH // 1152 m

const ARCHETYPES=Object.freeze([
  'riverTrade',   // 河埠商贸
  'factoryTown',  // 厂矿生活
  'civicCulture', // 县府文教
  'marketAgri',   // 集市农业
  'passTransit',  // 山口交通
])

const NAME_A=['松','青','云','平','南','东','高','临','新','清','安','柳','宁','双','永','长']
const NAME_B=['浦','津','桥','溪','城','阳','湖','川','岭','镇','关','水','原','坪','口','湾']

const countyCache=new Map()

export function countyNode(root,k,j){
  return child(basinNode(root,k,j),'county',k,j)
}

// Evaluate and select the dry-shelf county seat for basin (k, j) in bounded O(1) work (8 candidates).
export function countyPlan(root,k,j){
  const ck=`${root.id}/${k}/${j}`
  const hit=countyCache.get(ck)
  if(hit){countyCache.delete(ck);countyCache.set(ck,hit);return hit}

  const cn=countyNode(root,k,j)
  const archetype=pick(cn,ARCHETYPES,'archetype',0)
  const name=pick(cn,NAME_A,'nameA',0)+pick(cn,NAME_B,'nameB',0)
  const quarterTurn=bits(cn,'turn',0)&3
  const eraYear=1982+Math.floor(unit(cn,'era',0)*16) // 1982..1997 primary build cohort

  // Guaranteed dry-shelf anchor at U = k*P, V = C_j(k*P) + 120 (RFC §3.2).
  // Bank blend ends <= 68 m, range begins >= 208 m -> v in [76, 196] is guaranteed dry low-gradient alluvium!
  const fallbackU=k*P
  const fallbackV=valleyAxisV(root,j,fallbackU)+120

  // Sites lie on the trunk, leaving space east of town for both pass roads.
  let best={u:fallbackU,v:fallbackV,score:Infinity,sample:slopeAt(root,fallbackU,fallbackV),isFallback:true}
  const surveyed=new Set()
  for(let idx=0;idx<8;idx++){
    const du=idx===0?0:Math.round(unit(cn,'seatU',idx)*7)*12-72
    // Repeated candidates cannot beat the earlier index. Stop surveying
    // as soon as the distance penalty or a sampled slope exceeds the best.
    const penalty=Math.abs(du)*0.002+idx*0.0001
    if(surveyed.has(du)||penalty>=best.score)continue
    surveyed.add(du)
    const u=k*P+du
    const v=valleyAxisV(root,j,u)+120
    const s=idx===0?best.sample:slopeAt(root,u,v)
    if(s.wet||s.bedY<s.floodY+0.65||s.grad12>0.09||s.grad12*100+penalty>=best.score)continue
    // Verify 4 surrounding 36 m corners are dry and gentle.
    let ok=true, maxG=s.grad12
    for(const [ou,ov] of [[-36,-36],[36,-36],[-36,36],[36,36]]){
      const c=slopeAt(root,u+ou,v+ov)
      if(c.wet||c.bedY<c.floodY+0.4||c.grad12>0.12||c.grad12*100+penalty>=best.score){ok=false;break}
      if(c.grad12>maxG)maxG=c.grad12
    }
    if(!ok)continue
    const score=maxG*100+penalty
    if(score<best.score)best={u,v,score,sample:s,isFallback:idx===0}
  }

  const prof=basinProfileAt(root,k,j,best.u)
  const saddleNorthU=gapSaddleU(root,k,j-1)
  const saddleSouthU=gapSaddleU(root,k,j)
  const seatUQ=toQ(best.u), seatVQ=toQ(best.v)

  const plan=Object.freeze({
    id:cn.id,
    node:cn,
    k,j,
    name,
    archetype,
    eraYear,
    quarterTurn,
    seatU:best.u,
    seatV:best.v,
    seatUQ,
    seatVQ,
    seatY:best.sample.bedY,
    isFallback:best.isFallback,
    lakeU:prof.lakeU,
    saddleNorthU,
    saddleSouthU,
  })

  if(countyCache.size>=256)countyCache.delete(countyCache.keys().next().value)
  countyCache.set(ck,plan)
  return plan
}

// Create the root v3 world survey descriptor anchored cleanly to home county (0, 0).
export function createSurvey(seed,worldNode){
  const home=countyPlan(worldNode,0,0)
  const frame=createFrame(home.seatUQ,home.seatVQ,home.quarterTurn)
  return Object.freeze({
    seed:seed>>>0,
    root:worldNode,
    home,
    frame,
  })
}
