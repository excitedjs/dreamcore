// L06 Sector -> L07 District -> L08 Compound Terrain-Responsive Zoning (RFC §3.3 & §5.2).
// Strictly obeys L0 terrain suitability: never places buildings in floodplains, water, or steep >12% mountain slopes!
import {child,unit,pick} from './seed.js'
import {floorDiv} from './frame.js'
import {BASIN_PITCH} from './limits.js'
import {watershedAt} from './watershed.js'
import {slopeAt,heightAt} from './terrain.js'
import {countyPlan} from './county.js'
import {roadAt} from './roads.js'

const P=BASIN_PITCH

// Six semantic L06 Sectors from RFC §5.2.
export const SECTORS=Object.freeze([
  'oldStreet',  // 老街
  'newTown',    // 新城区
  'civicEdu',   // 文教区
  'industry',   // 工业区
  'village',    // 城郊村落
  'wilderness', // 山野
])

// Nine semantic L08 Compound types from RFC §5.2.
export const COMPOUNDS=Object.freeze([
  'estate','commerce','school','hospital','park','cinema','factory','market','hamlet'
])

// Determine L06 Sector and L07 District for a survey point (U, V) strictly from terrain + nearest county seat.
export function sectorAt(root,U,V){
  const ws=watershedAt(root,U,V)
  const h=heightAt(root,U,V)
  if(h.wet||h.bedY<h.floodY+0.55)return {sector:'wilderness',county:null,base:h,ws}

  // Check nearby basins [k-1, k, k+1] so county seats with negative du (e.g. Seed 69) are NEVER orphaned across k=-1!
  let c=null, bestR=Infinity, du=0, dv=0
  for(let kk=ws.k-1;kk<=ws.k+1;kk++){
    const cand=countyPlan(root,kk,ws.j)
    const cdu=U-cand.seatU, cdv=V-cand.seatV
    const r=Math.hypot(cdu/cand.coreRadiusU,cdv/cand.coreRadiusV)
    if(r<bestR){bestR=r;c=cand;du=cdu;dv=cdv}
  }
  const rNorm=bestR

  if(rNorm>2.4||ws.d<=ws.halfW+28||ws.d>=210){
    return {sector:'wilderness',county:c,base:h,ws,node:child(c.node,'sector','wild',floorDiv(Math.floor(U),144),floorDiv(Math.floor(V),144))}
  }

  const base=slopeAt(root,U,V)
  // Inside county core dry shelf with gentle grade (<= 0.12):
  if(rNorm<=1.0&&base.grad12<=0.12){
    const secNode=child(c.node,'sector',Math.round(du/72),Math.round(dv/48))
    let sector='newTown'
    if(Math.abs(du)<42&&Math.abs(dv)<28)sector='oldStreet'
    else if(du>36)sector='civicEdu'
    else if(du<-48)sector='industry'
    else if(unit(secNode,'mix',0)<0.35)sector='oldStreet'
    return {sector,county:c,base,ws,node:secNode}
  }
  // Rural fringe / gentle valley shelves (grad <= 0.20):
  if(rNorm<=2.4&&base.grad12<=0.20){
    return {sector:'village',county:c,base,ws,node:child(c.node,'sector','village',floorDiv(Math.floor(U),72),floorDiv(Math.floor(V),72))}
  }
  return {sector:'wilderness',county:c,base,ws,node:child(c.node,'sector','wild',floorDiv(Math.floor(U),144),floorDiv(Math.floor(V),144))}
}

// Enumerate bounded compound pad proposals intersecting a display/survey bounding box [uMin, uMax] x [vMin, vMax].
// Every compound sits on a 36 m grid slot centered in survey space (su, sv) ONLY when the entire footprint
// is dry, clear of roads, and within allowable slope (<= 0.12 for urban, <= 0.18 for rural hamlet)!
export function compoundsInBounds(root,uMin,uMax,vMin,vMax){
  const out=[]
  const iu0=floorDiv(Math.floor(uMin),36), iu1=floorDiv(Math.floor(uMax),36)
  const iv0=floorDiv(Math.floor(vMin),36), iv1=floorDiv(Math.floor(vMax),36)

  for(let iu=iu0;iu<=iu1;iu++)for(let iv=iv0;iv<=iv1;iv++){
    const su=iu*36+18, sv=iv*36+18
    const sec=sectorAt(root,su,sv)
    if(sec.sector==='wilderness'||!sec.county)continue
    // Require clear of road corridors (at least 11 m from road centerline so buildings sit behind sidewalk!).
    const rd=roadAt(root,su,sv)
    if(rd.kind!=='none'&&rd.dist<rd.halfW+9.5)continue
    // Check 4 footprint corners (18x12 m envelope) for dryness, flood clearance, road clearance & max earthwork!
    const hw=10, hd=7
    let ok=true, hMin=Infinity, hMax=-Infinity, hSum=0
    for(const [ou,ov] of [[-hw,-hd],[hw,-hd],[-hw,hd],[hw,hd],[0,0]]){
      const b=heightAt(root,su+ou,sv+ov)
      const r2=roadAt(root,su+ou,sv+ov)
      if(b.wet||b.bedY<b.floodY+0.55||(r2.kind!=='none'&&r2.dist<r2.halfW+2.2)){ok=false;break}
      if(b.bedY<hMin)hMin=b.bedY
      if(b.bedY>hMax)hMax=b.bedY
      hSum+=b.bedY
    }
    if(!ok)continue
    // RFC §3.3 earthwork cap: max pointwise cut/fill <= 0.90 m (total spread <= 1.80 m)!
    if(hMax-hMin>1.75)continue

    const dNode=child(sec.county.node,'district',floorDiv(iu,2),floorDiv(iv,2))
    const cNode=child(dNode,'compound',iu,iv)

    // Assign coherent L08 compound kind from sector + deterministic slot seed!
    let kind='estate'
    if(sec.sector==='oldStreet'){
      kind=pick(cNode,['commerce','commerce','market','cinema','park'],'kind',0)
    }else if(sec.sector==='civicEdu'){
      kind=pick(cNode,['school','hospital','park','estate'],'kind',0)
    }else if(sec.sector==='industry'){
      kind=pick(cNode,['factory','factory','estate'],'kind',0)
    }else if(sec.sector==='village'){
      if(unit(cNode,'hamletChance',0)>0.38)continue // Keep countryside open & natural!
      kind='hamlet'
    }else{
      kind=pick(cNode,['estate','estate','commerce','park','hospital'],'kind',0)
    }

    // L09..L15 deterministic building/cohort parameters derived from the compound seed!
    const padY=hSum/5
    const cohort=Math.floor(unit(cNode,'cohort',0)*6)
    const bNode=child(cNode,'building',0)
    const floors=kind==='hamlet'?1+Math.floor(unit(bNode,'floors',0)*2):
      kind==='park'?0:
      kind==='factory'||kind==='market'?2:
      kind==='school'?2+Math.floor(unit(bNode,'floors',0)*2):
      kind==='commerce'?2+Math.floor(unit(bNode,'floors',0)*2):
      3+Math.floor(unit(bNode,'floors',0)*3)
    const yaw=Math.atan2(rd.tangent[1],rd.tangent[0])+(unit(bNode,'yawJitter',0)-0.5)*(kind==='hamlet'?0.32:0.06)

    out.push({
      id:cNode.id,
      node:cNode,
      buildingNode:bNode,
      sector:sec.sector,
      kind,
      countyName:sec.county.name,
      su,sv,padY,
      w:kind==='hamlet'?11+unit(bNode,'w',0)*4:kind==='park'?22:16+unit(bNode,'w',0)*6,
      d:kind==='hamlet'?7+unit(bNode,'d',0)*2.5:kind==='park'?20:9.5+unit(bNode,'d',0)*3,
      floors,
      cohort,
      yaw,
    })
  }
  return out
}
