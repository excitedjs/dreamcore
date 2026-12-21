// L0 Continuous Base Terrain & Ecology Field (pure O(1) query, strictly upstream of towns & roads).
import {smooth,mix,geologyAt,smoothNoise2D} from './geology.js'
import {alluvialShelf,channelAxisV,valleyAxisV,watershedAt} from './watershed.js'
import {BASIN_PITCH} from './limits.js'
import {siteU} from './sites.js'
import {uplift} from './mountains.js'

const clamp=(x,a,b)=>x<a?a:x>b?b:x
const MIN_SHELF_START=56

// A fan is a landform. A village and a county on the same fan see exactly
// the same topography. Alluvial deposits extend farther on the inside bank.
export function shelfStart(root,U,ws){
  const south=ws.v>0, edgeV=ws.j*BASIN_PITCH+(south?230:-230)
  const wilderness=(south?202:140)+49*smoothNoise2D(root,'shelfWidth',U,edgeV,510)+
    33*smoothNoise2D(root,'shelfSpurs',U,edgeV,195)
  const k=Math.floor(U/BASIN_PITCH)
  const fan=kk=>{
    const d=U-siteU(root,kk,ws.j)
    if(d<=-555||d>=410)return 0
    const width=smooth((d+555)/209)*smooth((410-d)/207)
    return width*Math.max(0,(south?343:200)-wilderness)
  }
  const floodplain=alluvialShelf(root,U,ws.j)*Math.max(0,(south?255:178)-wilderness)
  const bench=wilderness+Math.max(floodplain,fan(k),fan(k+1))
  if(south)return bench
  // A channel can migrate beyond a narrow bank in a meander.
  const shift=valleyAxisV(root,ws.j,U)-channelAxisV(root,ws.j,U)
  return Math.max(bench,shift+70)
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

  if(ws.d<=MIN_SHELF_START)return {bedY:valleyY,tRange:0}
  const start=shelfStart(root,U,ws)
  if(ws.d<=start)return {bedY:valleyY,tRange:0}
  const lower=ws.v>0?ws.axisV:valleyAxisV(root,ws.j-1,U)
  const upper=ws.v<0?ws.axisV:valleyAxisV(root,ws.j+1,U)
  const lowBank=ws.v>0?start:shelfStart(root,U,{j:ws.gapRow,v:1})
  const highBank=ws.v<0?start:shelfStart(root,U,{j:ws.gapRow+1,v:-1})
  const low=lower+lowBank, high=upper-highBank
  const distance=ws.d-start
  // Shed the individual rivers' stage before switching watersheds. Both
  // banks sample the same continuous uplift, including on the divide.
  // Side inlets cut into the floodplain. Fade their dry slopes back to
  // bedrock on the same side of the drainage divide, even on narrow fans.
  const divide=(upper-lower)*.5-ws.d
  const shoulder=1-(1-smooth((ws.streamBank-24)/96))*smooth((divide-8)/36)
  const tRange=shoulder*smooth(distance/Math.min(175,(upper-lower)/2-8-start))
  const rock=uplift(root,U,V,geo,ws.gapRow,lower,upper)
  const soil=mix(valleyY,rock.floor+eta,tRange)
  // Erosion reaches inland from each stream separately. A narrow gap
  // leaves less room for a bluff. No special plane at the midpoint.
  const width=109+.59*rock.height
  const apron=smooth((V-low)/width)*smooth((high-V)/width)
  return {bedY:soil+rock.height*apron*shoulder,tRange}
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
