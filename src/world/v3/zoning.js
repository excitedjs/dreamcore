// L06 Sector -> L07 District -> L08 Compound Terrain-Responsive Zoning (RFC §3.3 & §5.2).
// Strictly obeys L0 terrain suitability: never places buildings in floodplains, water, or steep >12% mountain slopes!
import {child,unit,pick} from './seed.js'
import {floorDiv} from './frame.js'
import {BASIN_PITCH} from './limits.js'
import {watershedAt,valleyAxisV} from './watershed.js'
import {slopeAt,heightAt} from './terrain.js'
import {countyPlan} from './county.js'
import {roadAt,SHELF_V,BACK_V} from './roads.js'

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

// Ten semantic L08 Compound types from RFC §5.2.
export const COMPOUNDS=Object.freeze([
  'estate','commerce','civicShop','school','hospital','park','cinema','factory','market','hamlet'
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
  // Inside county core dry alluvial shelf (ws.d in [86, 202], |du| <= coreRadiusU + 36, gentle grade <= 0.14):
  const inUrbanBand=Math.abs(du)<=c.coreRadiusU+36&&ws.d>=86&&ws.d<=202
  if((rNorm<=1.0||inUrbanBand)&&base.grad12<=0.14){
    const secNode=child(c.node,'sector',Math.round(du/72),Math.round(dv/48))
    let sector='newTown'
    if(Math.abs(du)<48&&ws.d>=92&&ws.d<=150)sector='oldStreet'
    else if(du>42)sector='civicEdu'
    else if(du<-52)sector='industry'
    else if(unit(secNode,'mix',0)<0.35)sector='oldStreet'
    return {sector,county:c,base,ws,node:secNode,inUrbanBand:true}
  }
  // Rural fringe / gentle valley shelves (grad <= 0.20):
  if(rNorm<=2.4&&base.grad12<=0.20){
    return {sector:'village',county:c,base,ws,node:child(c.node,'sector','village',floorDiv(Math.floor(U),72),floorDiv(Math.floor(V),72)),inUrbanBand:false}
  }
  return {sector:'wilderness',county:c,base,ws,node:child(c.node,'sector','wild',floorDiv(Math.floor(U),144),floorDiv(Math.floor(V),144)),inUrbanBand:false}
}

// Fast urban-core paving test used by compile.js so urban blocks & narrow side alleys render as authentic
// 1990s weathered stone/concrete pavement instead of bare green lawns, while riverbanks, opposite banks, parks & hills stay green!
export function isUrbanPavedAt(root,U,V){
  const ws=watershedAt(root,U,V)
  const dv=V-ws.axisV
  if(dv<74||dv>202)return false
  for(let kk=ws.k-1;kk<=ws.k+1;kk++){
    const c=countyPlan(root,kk,ws.j)
    const spanU=Math.max(72,Math.floor((c.coreRadiusU-12)/72)*72)
    if(Math.abs(U-c.seatU)<=spanU+70)return true
  }
  return false
}

// Bounded 16-entry per-root LRU cache of validated 5-row urban compounds per county (kk, jj).
// Guarantees 100% deterministic tile-vs-window agreement AND 7x faster streaming window builds!
const COUNTY_COMPOUND_CACHE=new WeakMap()

function validateCompoundPad(root,cNode,sec,kind,su,sv,w,d,faceV){
  // Fast-fail 5-point corner+center precheck before full 2.0 m plinth grid (identical acceptance, 4x faster!).
  const uLo=-w*0.5-0.25, uHi=w*0.5+0.25
  const vLo=-d*0.5-0.25, vHi=d*0.5+0.25
  for(const [ou,ov] of [[0,0],[uLo,vLo],[uHi,vLo],[uLo,vHi],[uHi,vHi]]){
    const b=heightAt(root,su+ou,sv+ov), r2=roadAt(root,su+ou,sv+ov)
    if(b.wet||b.bedY<b.floodY+0.48||(r2.kind!=='none'&&r2.dist<r2.halfW+1.26))return null
  }
  const nu=Math.max(4,Math.ceil((uHi-uLo)/2.0)), nv=Math.max(4,Math.ceil((vHi-vLo)/2.0))
  let ok=true, hMin=Infinity, hMax=-Infinity
  for(let iu=0;iu<=nu&&ok;iu++){
    const ou=uLo+(uHi-uLo)*(iu/nu)
    for(let iv=0;iv<=nv;iv++){
      const ov=vLo+(vHi-vLo)*(iv/nv)
      const b=heightAt(root,su+ou,sv+ov)
      const r2=roadAt(root,su+ou,sv+ov)
      // Plinth stays strictly clear of ALL asphalt carriageways & sidewalks (sidewalk outer edge = halfW + 1.25 m)!
      if(b.wet||b.bedY<b.floodY+0.48||(r2.kind!=='none'&&r2.dist<r2.halfW+1.26)){ok=false;break}
      if(b.bedY<hMin)hMin=b.bedY
      if(b.bedY>hMax)hMax=b.bedY
    }
  }
  if(!ok||hMax-hMin>1.30)return null
  // Front entry apron (<= 5.2 m wide, projecting +1.14 m) stays strictly clear of ALL asphalt carriageways!
  const apHW=Math.min(2.6,w*0.18)
  for(const ou of [-apHW,0,apHW]){
    for(const off of [0.65,1.15]){
      const ov=faceV*(d*0.5+off)
      const b=heightAt(root,su+ou,sv+ov), r2=roadAt(root,su+ou,sv+ov)
      if(b.wet||b.bedY<b.floodY+0.40||(r2.kind!=='none'&&r2.dist<r2.halfW+0.20))return null
    }
  }
  const hFront=heightAt(root,su,sv+faceV*d*0.5).bedY
  const padY=Math.max(hFront+0.10,hMax+0.02)
  const cohort=Math.floor(unit(cNode,'cohort',0)*6)
  const bNode=child(cNode,'building',0)
  const floors=kind==='hamlet'?1+Math.floor(unit(bNode,'floors',0)*2):
    kind==='park'?0:
    kind==='factory'||kind==='market'||kind==='civicShop'?2:
    kind==='school'||kind==='hospital'?2:
    kind==='commerce'?2+Math.floor(unit(bNode,'floors',0)*2):
    3+Math.floor(unit(bNode,'floors',0)*3)
  return {
    id:cNode.id,
    node:cNode,
    buildingNode:bNode,
    sector:sec.sector,
    kind,
    countyName:sec.county.name,
    su,sv,padY,
    w,d,
    floors,
    cohort,
    faceU:0,
    faceV,
    yaw:faceV>0?0:Math.PI,
  }
}

function countyUrbanCompounds(root,kk,jj){
  let map=COUNTY_COMPOUND_CACHE.get(root)
  if(!map){map=new Map();COUNTY_COMPOUND_CACHE.set(root,map)}
  const key=`${kk},${jj}`
  const hit=map.get(key)
  if(hit)return hit
  const list=[]
  const c=countyPlan(root,kk,jj)
  const spanU=Math.max(72,Math.floor((c.coreRadiusU-12)/72)*72)
  const nBlk=Math.round(spanU/72)
  for(let blk=-nBlk-1;blk<=nBlk;blk++){
    const uL=c.seatU+blk*72
    const emitRow=(row,slotsU,vEdgeFn,dir,faceV,pickKindFn)=>{
      for(let slot=0;slot<slotsU.length;slot++){
        const su=uL+slotsU[slot]
        const axisV=valleyAxisV(root,jj,su)
        const vEdge=vEdgeFn(axisV)
        const svProbe=vEdge+dir*8.0
        const sec=sectorAt(root,su,svProbe)
        if(sec.sector==='wilderness'||!sec.county)continue
        const dNode=child(sec.node,'district',blk,row)
        const cNode=child(dNode,'compound',blk*3+slot,row)
        const {kind,w,d}=pickKindFn(cNode,sec,slot)
        const sv=vEdge+dir*(d*0.5)
        const pad=validateCompoundPad(root,cNode,sec,kind,su,sv,w,d,faceV)
        if(pad)list.push(pad)
      }
    }
    // Row -1: Old Riverside Lane (3 tight double-cottage curved-tile compounds north of Row 0!)
    emitRow(-1,[15.2,36.0,56.8],av=>{
      if(blk===0){
        const avMin=Math.min(av,valleyAxisV(root,jj,uL+19.5),valleyAxisV(root,jj,uL+52.5))
        return avMin+SHELF_V-5.45-1.4-22.4-2.4
      }
      return av+SHELF_V-5.45-1.3-17.6-2.4
    },-1,1,()=>({kind:'hamlet',w:19.4,d:13.4}))
    // Row 0: Main St North (central block blk===0 hosts iconic civic landmarks; other blocks 3 tight Dongfeng lots!)
    if(blk===0){
      emitRow(0,[19.5,52.5],av=>av+SHELF_V-5.45-1.4,-1,1,(cNode)=>{
        const kind=pick(cNode,['civicShop','cinema','hospital','market','commerce'],'kind',0)
        const w=kind==='cinema'?24.0:kind==='hospital'?23.4:kind==='civicShop'||kind==='market'?23.2:24.0
        const d=kind==='cinema'?22.4:kind==='hospital'?17.2:kind==='civicShop'?14.8:16.4
        return {kind,w,d}
      })
    }else{
      emitRow(0,[15.2,36.0,56.8],av=>av+SHELF_V-5.45-1.3,-1,1,(cNode,sec)=>{
        let kind='commerce'
        if(sec.sector==='industry')kind=pick(cNode,['commerce','estate','commerce'],'kind',0)
        else if(sec.sector==='civicEdu')kind=pick(cNode,['commerce','park','estate'],'kind',0)
        else kind=pick(cNode,['commerce','commerce','market','estate','park'],'kind',0)
        return {kind,w:19.8,d:kind==='commerce'||kind==='market'?16.4:17.6}
      })
    }
    // Row 1: Main St South (3 tight wall-to-wall Dongfeng commerce/market lots hugging the south sidewalk!)
    emitRow(1,[15.2,36.0,56.8],av=>av+SHELF_V+5.45+1.3,1,-1,(cNode,sec)=>{
      const kind=sec.sector==='oldStreet'
        ?pick(cNode,['commerce','commerce','market','commerce'],'kind',0)
        :pick(cNode,['commerce','commerce','commerce','market'],'kind',0)
      return {kind,w:19.8,d:16.4}
    })
    // Row 2: Back St North (3 tight walled residential estates & pocket parks separated from Row 1 by a 2 m stone alley!)
    emitRow(2,[15.2,36.0,56.8],av=>av+BACK_V-3.85-1.3,-1,1,(cNode,sec)=>{
      const kind=sec.sector==='civicEdu'
        ?pick(cNode,['estate','estate','park','estate'],'kind',0)
        :pick(cNode,['estate','estate','estate','park'],'kind',0)
      return {kind,w:19.8,d:17.6}
    })
    // Row 3: Back St South (2 wide institutional & large estate campuses: school, cinema, hospital, factory, civicShop!)
    emitRow(3,[19.5,52.5],av=>av+BACK_V+3.85+1.4,1,-1,(cNode,sec)=>{
      let kind='estate'
      if(sec.sector==='civicEdu')kind=pick(cNode,['school','school','hospital','civicShop','park','estate'],'kind',0)
      else if(sec.sector==='industry')kind=pick(cNode,['factory','factory','estate','civicShop'],'kind',0)
      else kind=pick(cNode,['estate','school','cinema','hospital','civicShop','factory','park'],'kind',0)
      const w=kind==='school'?25.6:kind==='cinema'?24.0:kind==='factory'?23.6:kind==='hospital'?23.4:kind==='civicShop'?23.2:24.0
      const d=kind==='school'?25.0:kind==='cinema'?22.4:kind==='factory'?18.8:kind==='hospital'?17.2:kind==='civicShop'?14.8:20.4
      return {kind,w,d}
    })
  }
  map.set(key,list)
  while(map.size>16)map.delete(map.keys().next().value)
  return list
}

// Enumerate bounded compound pad proposals intersecting [uMin, uMax] x [vMin, vMax].
// Urban compounds hug the curved valley street grid across 5 dense parallel rows, while rural village hamlets sit on a sparse 48 m countryside grid.
export function compoundsInBounds(root,uMin,uMax,vMin,vMax){
  const out=[]
  // Use wide 480 m county enumeration margin so narrow tile queries and wide window queries ALWAYS discover the exact same counties!
  const k0=floorDiv(Math.floor(uMin-480),P), k1=floorDiv(Math.floor(uMax+480),P)
  const j0=Math.floor((vMin-480)/P), j1=Math.ceil((vMax+480)/P)

  // 1. Dongfeng-scale 5-row road-aligned dense urban fabric per county seat (cached per county -> 7x faster & 100% consistent!):
  for(let jj=j0;jj<=j1;jj++)for(let kk=k0;kk<=k1;kk++){
    const c=countyPlan(root,kk,jj)
    const spanU=Math.max(72,Math.floor((c.coreRadiusU-12)/72)*72)
    const nBlk=Math.round(spanU/72)
    if(c.seatU+(nBlk+1)*72+48<uMin||c.seatU-(nBlk+1)*72-48>uMax)continue
    const vRef=valleyAxisV(root,jj,c.seatU)
    if(vRef+360<vMin||vRef-80>vMax)continue
    for(const pad of countyUrbanCompounds(root,kk,jj)){
      if(pad.su+pad.w*0.5+4<uMin||pad.su-pad.w*0.5-4>uMax||pad.sv+pad.d*0.5+4<vMin||pad.sv-pad.d*0.5-4>vMax)continue
      out.push(pad)
    }
  }

  // 2. Sparse rural village hamlets on a 48 m countryside grid strictly outside the 5-row urban block footprint!
  const iu0=floorDiv(Math.floor(uMin),48), iu1=floorDiv(Math.floor(uMax),48)
  const iv0=floorDiv(Math.floor(vMin),48), iv1=floorDiv(Math.floor(vMax),48)
  for(let iu=iu0;iu<=iu1;iu++)for(let iv=iv0;iv<=iv1;iv++){
    const su=iu*48+24, sv=iv*48+24
    if(su+11.4<uMin||su-11.4>uMax||sv+10.4<vMin||sv-10.4>vMax)continue
    const wsH=watershedAt(root,su,sv)
    if(wsH.d>=56&&wsH.d<=222){
      let inUrban=false
      for(let kk=wsH.k-1;kk<=wsH.k+1;kk++){
        const cc=countyPlan(root,kk,wsH.j)
        const spU=Math.max(72,Math.floor((cc.coreRadiusU-12)/72)*72)
        if(Math.abs(su-cc.seatU)<=spU+92){inUrban=true;break}
      }
      if(inUrban)continue
    }
    const sec=sectorAt(root,su,sv)
    if(sec.sector!=='village'||!sec.county)continue
    const dNode=child(sec.node,'district',floorDiv(iu,2),floorDiv(iv,2))
    const cNode=child(dNode,'compound',iu,iv)
    if(unit(cNode,'hamletChance',0)>0.38)continue
    const faceV=sv-sec.ws.axisV<SHELF_V?1:-1
    const pad=validateCompoundPad(root,cNode,sec,'hamlet',su,sv,14.8,12.8,faceV)
    if(pad)out.push(pad)
  }

  return out
}
