// The authored municipal tower stands on an independently reserved industrial
// service lot. Site selection is world-addressed, never tile-addressed.
import {waterTower} from '../districts/water-tower.js'
import {column,local,M,pick,seeded} from '../geometry.js'
import {child} from './seed.js'
import {countyPlan} from './county.js'
import {settlementRank} from './settlements.js'
import {siteU,SITE_U_REACH,AXIS_REACH} from './sites.js'
import {BASIN_PITCH} from './limits.js'
import {countyCompounds,compoundsInBounds,isUrbanPavedAt,padContains} from './zoning.js'
import {roadAt} from './roads.js'
import {heightAt} from './terrain.js'

// A square mask covers the <4 m authored footprint and a 2 m service buffer.
export const WATER_TOWER_CLEARANCE=6
const SEARCH=180, STEP=10
const cache=new Map(), factories=new Map()

function clearOfPads(pads,u,v){
  for(const p of pads){
    if(padContains(p,u,v,Math.SQRT2*WATER_TOWER_CLEARANCE))return false
    if(p.court&&!p.court.gate)continue
    const fu=p.faceU??0,fv=p.faceV??1,du=u-p.su,dv=v-p.sv
    const across=du*fv-dv*fu, forward=du*fu+dv*fv
    if(Math.abs(across)<5.2+Math.SQRT2*WATER_TOWER_CLEARANCE&&
       forward>p.d*.5-Math.SQRT2*WATER_TOWER_CLEARANCE&&forward<p.d*.5+11+Math.SQRT2*WATER_TOWER_CLEARANCE)return false
  }
  return true
}

function factoryFor(root,k,j){
  const key=`${root.id}/${k}/${j}`
  if(factories.has(key)){
    const value=factories.get(key);factories.delete(key);factories.set(key,value);return value
  }
  const value=settlementRank(root,k,j)==='county'
    ? countyCompounds(root,k,j).find(p=>p.kind==='factory'&&p.large)??null : null
  if(factories.size>=128)factories.delete(factories.keys().next().value)
  factories.set(key,value)
  return value
}

function siteFor(root,k,j,factory){
  const key=`${root.id}/${k}/${j}`
  if(cache.has(key)){
    const value=cache.get(key);cache.delete(key);cache.set(key,value);return value
  }
  let result=null
  // Only neighbouring lots can affect the proposed service site. The
  // entrance apron extends 11 m beyond a pad, plus our square buffer.
  const reach=SEARCH+24
  const pads=compoundsInBounds(root,factory.su-reach,factory.su+reach,
    factory.sv-reach,factory.sv+reach)
  // Closest paved service lots first; a rural-edge site remains a fallback.
  // The caller reserves this exact square from crops and scattered detail.
  const candidates=[]
  for(let du=-SEARCH;du<=SEARCH;du+=STEP)for(let dv=-SEARCH;dv<=SEARCH;dv+=STEP){
    const dist=Math.hypot(du,dv)
    if(dist<38||dist>SEARCH)continue
    const u=Math.round(factory.su+du),v=Math.round(factory.sv+dv)
    if(!clearOfPads(pads,u,v))continue
    candidates.push({u,v,dist})
  }
  candidates.sort((a,b)=>a.dist-b.dist||a.u-b.u||a.v-b.v)
  // Avoid querying pavement for every distant candidate when a nearby
  // suitable site already exists. Preserve the paved-first preference.
  search:for(const paved of [true,false])for(const p of candidates){
    p.paved??=isUrbanPavedAt(root,p.u,p.v)
    if(p.paved!==paved)continue
    const rd=roadAt(root,p.u,p.v)
    // The diagonal of the 12 m mask plus 2 m protects sidewalks too.
    if(rd.kind!=='none'&&rd.dist<rd.halfW+Math.SQRT2*WATER_TOWER_CLEARANCE+2)continue
    let lo=Infinity,hi=-Infinity,valid=true
    // roadAt can return none outside its blending envelope, even when a
    // road crosses the edge of the lot. Check the entire reserved square.
    for(const du of [-6,-3,0,3,6])for(const dv of [-6,-3,0,3,6]){
      const r=roadAt(root,p.u+du,p.v+dv)
      if(r.kind!=='none'&&r.dist<r.halfW+4){valid=false;break}
      const h=heightAt(root,p.u+du,p.v+dv)
      if(h.wet||h.bedY<h.floodY+.65){valid=false;break}
      if(Math.abs(du)<=3&&Math.abs(dv)<=3){
        lo=Math.min(lo,h.bedY);hi=Math.max(hi,h.bedY)
      }
    }
    if(!valid||hi-lo>.28)continue
    const node=child(countyPlan(root,k,j).node,'waterTower',0)
    result=Object.freeze({id:node.id,seed:node.a,u:p.u,v:p.v,y:lo-.1,
      yaw:Math.atan2(factory.su-p.u,factory.sv-p.v),radius:WATER_TOWER_CLEARANCE,k,j})
    break search
  }
  if(cache.size>=128)cache.delete(cache.keys().next().value)
  cache.set(key,result)
  return result
}

// Inclusive survey-space center bounds; tile ownership is determined by the
// caller in display space. Generous reach includes the industrial fallback.
export function waterTowersInBounds(root,uMin,uMax,vMin,vMax){
  const out=[],reach=580
  for(let k=Math.ceil((uMin-reach-SITE_U_REACH)/BASIN_PITCH);k<=Math.floor((uMax+reach+SITE_U_REACH)/BASIN_PITCH);k++){
    for(let j=Math.ceil((vMin-AXIS_REACH-reach)/BASIN_PITCH);j<=Math.floor((vMax+AXIS_REACH+reach)/BASIN_PITCH);j++){
      const center=siteU(root,k,j)
      if(uMax<center-reach||uMin>center+reach)continue
      // Do not survey a factory's neighbours until the requested bounds can
      // actually contain one of its possible sites. This keeps routine tile
      // and halo queries cheap after county layout allocation.
      const factory=factoryFor(root,k,j)
      if(!factory||uMax<factory.su-SEARCH-1||uMin>factory.su+SEARCH+1||
         vMax<factory.sv-SEARCH-1||vMin>factory.sv+SEARCH+1)continue
      const t=siteFor(root,k,j,factory)
      if(t&&t.u>=uMin&&t.u<=uMax&&t.v>=vMin&&t.v<=vMax)out.push(t)
    }
  }
  return out
}

// Caller must have an active geometry begin()/finish() collection. The full
// version is the actual authored asset and emits its four separate pier solids.
// Proxy emits its own recognizable silhouette, but never collision geometry.
export function emitWaterTower(tower,lx,lz,yawDisplay,proxy=false){
  seeded(tower.seed,()=>local(lx,tower.y,lz,yawDisplay,()=>{
    if(!proxy){waterTower({seed:tower.seed},false);return}
    const concrete=pick([0xaaa99b,0xb1ad9e,0xa49f90,0xb5b0a2])
    const band=pick([0x9e5044,0xa95849,0x9d584c])
    for(const x of [-1.72,1.72])for(const z of [-1.72,1.72])column(x,0,z,.52,14.4,concrete,M.plaster,4,.43)
    column(0,14.1,0,1.38,2.55,concrete,M.plaster,6,3.23)
    column(0,16.65,0,3.23,2.15,concrete,M.plaster,6,3.23)
    column(0,18.8,0,3.23,.8,band,M.paint,6,3.23)
    column(0,19.6,0,3.23,1.48,concrete,M.plaster,6,3.23)
    // Combined cap and finial keep the silhouette legible in the far ring.
    column(0,21.08,0,3.32,1.13,concrete,M.stone,6,.48)
    column(0,22.21,0,.035,1.49,0x66685f,M.iron,3,.035)
  }))
}
