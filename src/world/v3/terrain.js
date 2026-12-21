// L0 Continuous Base Terrain & Ecology Field (pure O(1) query, strictly upstream of towns & roads).
import {smooth,mix,geologyAt,smoothNoise2D} from './geology.js'
import {alluvialShelf,departureU,gapSaddleU,valleyAxisV,watershedAt} from './watershed.js'
import {BASIN_PITCH} from './limits.js'
import {passStation,passCrestOffset,PASS_REACH} from './pass.js'
import {siteU} from './sites.js'
import {mountainCragDetail,mountainRelief} from './mountains.js'
import {passOpen,settlementRank} from './settlements.js'

const clamp=(x,a,b)=>x<a?a:x>b?b:x
const SADDLE_FLOOR=30, SADDLE_SHOULDER=235
const MIN_SHELF_START=132
const SADDLE_MASK_REACH=PASS_REACH+SADDLE_FLOOR+SADDLE_SHOULDER
const PASS_PORTAL_CENTER=247, PASS_PORTAL_RADIUS=183 // Portal interval [64, 430] within a county address

// Protect the actual developed terraces and let foothills advance or recede
// across the gaps between towns. Each bank has its own continuous edge.
export function shelfStart(root,U,ws){
  const south=ws.v>0, edgeV=ws.j*BASIN_PITCH+(south?230:-230)
  const wilderness=183+34*smoothNoise2D(root,'shelfWidth',U,edgeV,510)+
    17*smoothNoise2D(root,'shelfSpurs',U,edgeV,195)
  const k=Math.floor(U/BASIN_PITCH)
  const fan=kk=>{
    const d=U-siteU(root,kk,ws.j)
    if(d<=-535||d>=410)return 0
    const rank=settlementRank(root,kk,ws.j)
    if(rank==='village')return 0
    const compact=rank==='market'
    const width=compact?smooth((d+418)/134)*smooth((284-d)/150):
      smooth((d+535)/175)*smooth((410-d)/192)
    const protectedDepth=south?(compact?270:345):208
    return width*Math.max(0,protectedDepth-wilderness)
  }
  const floodplain=alluvialShelf(root,U,ws.j)*Math.max(0,(south?255:178)-wilderness)
  return wilderness+Math.max(floodplain,fan(k),fan(k+1))
}

export function saddleCrestY(halfGap){
  return 7.5-.65*(1-smooth((halfGap-390)/130))
}

function evalScalarHeight(root,U,V,geo,ws){
  // Smooth soil undulation strictly bounded: |eta| <= 0.21 m, |grad eta| < 0.008 everywhere!
  const eta=0.14*smoothNoise2D(root,'eta1',U,V,120)+0.07*smoothNoise2D(root,'eta2',U,V,72)
  // Valley floor & bank cross section.
  const B=ws.stageY+1.8+0.006*ws.d+eta
  let valleyY
  if(ws.channelD<=ws.halfW){
    valleyY=ws.stageY-ws.depth*(1-smooth(ws.channelD/ws.halfW))
  }else if(ws.channelD<=ws.halfW+24){
    valleyY=mix(ws.stageY,B,smooth((ws.channelD-ws.halfW)/24))
  }else{
    valleyY=B
  }

  // Complete the blend on both sides before the local watershed midpoint.
  if(ws.d<=MIN_SHELF_START)return {bedY:valleyY,tRange:0}
  const start=shelfStart(root,U,ws)
  if(ws.d<=start)return {bedY:valleyY,tRange:0}
  const peer=valleyAxisV(root,ws.j+(ws.v>0?1:-1),U)
  const halfGap=Math.abs(peer-ws.axisV)/2
  const end=Math.min(430+(start-208)*.62,halfGap-8)
  const tRange=smooth((ws.d-start)/(end-start))
  // Use the same relief budget on both banks. Tall ridges have room to
  // rise in wide gaps, while compressed gaps retain lower foothills.
  const lowerRow=ws.v>0?ws.j:ws.j-1
  const opposite=ws.v>0?shelfStart(root,U,{j:lowerRow+1,v:-1}):shelfStart(root,U,{j:lowerRow,v:1})
  const reliefScale=smooth((halfGap-8-Math.max(start,opposite))/255)
  const foothillT=smooth((ws.d-start)/(halfGap-8-start))
  const county=Math.round((U-PASS_PORTAL_CENTER)/BASIN_PITCH)
  let shoulder=1, crest=saddleCrestY(halfGap)
  // This address follows the portal band rather than the site or the
  // nearest watershed saddle. Its 553 m mask reach stops before the seam.
  if(Math.abs(U-county*BASIN_PITCH-PASS_PORTAL_CENTER)<PASS_PORTAL_RADIUS+SADDLE_MASK_REACH&&
    passOpen(root,county,ws.gapRow)){
    const from=departureU(root,county,ws.gapRow), to=gapSaddleU(root,county,ws.gapRow)
    if(U>=Math.min(from,to)-SADDLE_MASK_REACH&&U<=Math.max(from,to)+SADDLE_MASK_REACH){
      const saddle=passStation(root,county,ws.gapRow,V)
      shoulder=smooth((Math.abs(U-saddle.u)-SADDLE_FLOOR)/SADDLE_SHOULDER)
      if(shoulder<1)crest+=(1-shoulder)*passCrestOffset(root,county,ws.gapRow)
    }
  }
  const relief=shoulder>0?reliefScale*mountainRelief(root,U,V,geo):0
  // Add crag detail on substantial upper slopes, using the same continuous
  // ridge-width and pass shoulder masks as the underlying terrain.
  const cragMask=smooth((foothillT-.45)/.45)*smooth((relief-30)/55)
  const crags=cragMask>0?reliefScale*cragMask*mountainCragDetail(root,U,V):0
  const bedY=mix(valleyY,crest+eta,tRange)+foothillT*shoulder*(relief+crags)
  return {bedY,tRange}
}

// Fast single-point L0 scalar height & wetness query (bit-identical to baseAt().bedY, 9x fewer evaluations!).
export function heightAt(root,U,V){
  const geo=geologyAt(root,U,V)
  const ws=watershedAt(root,U,V)
  const {bedY,tRange}=evalScalarHeight(root,U,V,geo,ws)
  const wet=bedY<=ws.stageY+1e-4&&ws.channelD<=ws.halfW+0.5
  return {bedY,stageY:ws.stageY,wet,floodY:ws.stageY+0.65,tRange,geo,ws}
}

// Fast 5-tap L0 terrain & ecology query (skips grad2 when callers only need grad12/exposure/soilDepth).
export function slopeAt(root,U,V){
  const geo=geologyAt(root,U,V)
  const ws=watershedAt(root,U,V)
  const {bedY,tRange}=evalScalarHeight(root,U,V,geo,ws)
  const hAt=(u,v)=>{
    const g=geologyAt(root,u,v), w=watershedAt(root,u,v)
    return evalScalarHeight(root,u,v,g,w).bedY
  }
  const hxP12=hAt(U+12,V), hxM12=hAt(U-12,V), hzP12=hAt(U,V+12), hzM12=hAt(U,V-12)
  const gx12=(hxP12-hxM12)/24, gz12=(hzP12-hzM12)/24
  const grad12=Math.hypot(gx12,gz12)
  const curvature=(hxP12+hxM12+hzP12+hzM12-4*bedY)/144
  const wet=bedY<=ws.stageY+1e-4&&ws.channelD<=ws.halfW+0.5
  const floodY=ws.stageY+0.65
  const exposure=clamp(smooth((grad12-0.25)/0.35)*0.65+smooth(curvature*35)*0.35+tRange*0.2*geo.hardness,0,1)
  const soilDepth=clamp((1.15-0.85*exposure)*(1-0.4*geo.hardness)+(wet?0.3:0),0.05,1.8)
  const moisture=clamp(0.35+0.4*geo.rainfall+0.35*smooth(1-ws.channelD/90)-0.3*exposure-0.25*smooth(grad12/0.5),0,1)
  return {bedY,stageY:ws.stageY,wet,reachId:ws.reachId,floodY,grad12,curvature,hardness:geo.hardness,soilDepth,moisture,exposure,rock:geo.rock,tRange}
}

export function baseAt(root,U,V){
  const geo=geologyAt(root,U,V)
  const ws=watershedAt(root,U,V)
  const {bedY,tRange}=evalScalarHeight(root,U,V,geo,ws)

  // Central-difference gradients at 2 m and 12 m + curvature at 12 m.
  const hAt=(u,v)=>{
    const g=geologyAt(root,u,v), w=watershedAt(root,u,v)
    return evalScalarHeight(root,u,v,g,w).bedY
  }
  const hxP2=hAt(U+2,V), hxM2=hAt(U-2,V), hzP2=hAt(U,V+2), hzM2=hAt(U,V-2)
  const gx2=(hxP2-hxM2)/4, gz2=(hzP2-hzM2)/4
  const grad2=Math.hypot(gx2,gz2)

  const hxP12=hAt(U+12,V), hxM12=hAt(U-12,V), hzP12=hAt(U,V+12), hzM12=hAt(U,V-12)
  const gx12=(hxP12-hxM12)/24, gz12=(hzP12-hzM12)/24
  const grad12=Math.hypot(gx12,gz12)
  const curvature=(hxP12+hxM12+hzP12+hzM12-4*bedY)/144

  const wet=bedY<=ws.stageY+1e-4&&ws.channelD<=ws.halfW+0.5
  const floodY=ws.stageY+0.65
  const exposure=clamp(smooth((grad12-0.25)/0.35)*0.65+smooth(curvature*35)*0.35+tRange*0.2*geo.hardness,0,1)
  const soilDepth=clamp((1.15-0.85*exposure)*(1-0.4*geo.hardness)+(wet?0.3:0),0.05,1.8)
  const moisture=clamp(0.35+0.4*geo.rainfall+0.35*smooth(1-ws.channelD/90)-0.3*exposure-0.25*smooth(grad12/0.5),0,1)

  return {
    bedY,
    stageY:ws.stageY,
    wet,
    reachId:ws.reachId,
    floodY,
    grad2,
    grad12,
    gradVec2:[gx2,gz2],
    gradVec12:[gx12,gz12],
    curvature,
    hardness:geo.hardness,
    soilDepth,
    moisture,
    exposure,
    rock:geo.rock,
  }
}
