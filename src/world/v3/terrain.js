// L0 Continuous Base Terrain & Ecology Field (pure O(1) query, strictly upstream of towns & roads).
import {smooth,mix,geologyAt,smoothNoise2D} from './geology.js'
import {watershedAt} from './watershed.js'
import {BASIN_PITCH,REGION_PITCH} from './limits.js'

const clamp=(x,a,b)=>x<a?a:x>b?b:x

function softenedRidge(n){
  return 1-Math.sqrt(n*n+0.0016)/Math.sqrt(1.0016)
}

function knotRidgeF(root,U,V,knot){
  // Fixed knot-local oriented frame (zero spatially-varying rotation, zero atan2 branch cut!).
  const du=U-knot.kx*REGION_PITCH, dv=V-knot.kz*REGION_PITCH
  const rU=du*knot.ca+dv*knot.sa, rV=-du*knot.sa+dv*knot.ca
  const wU=rU+32*smoothNoise2D(root,'warpU',rU,rV,190)
  const wV=rV+32*smoothNoise2D(root,'warpV',rU,rV,190)
  const f1=softenedRidge(smoothNoise2D(root,'ridge1',wU,wV*1.35,360))
  const f2=softenedRidge(smoothNoise2D(root,'ridge2',wU*1.15,wV,150))
  const f3=softenedRidge(smoothNoise2D(root,'ridge3',wU,wV,60))
  return clamp(0.65*f1+0.25*f2+0.10*f3,0,1)
}

// Broad south-facing alluvial fans around divides narrow towards the lake.
// The north bank, shoreline and watershed stay untouched. Blend to a common
// mountain field well before the midpoint between successive valleys.
export function shelfStart(U,ws){
  if(ws.v<=0)return 208
  const du=U-Math.round(U/BASIN_PITCH)*BASIN_PITCH
  return 208+137*smooth((du+535)/175)*smooth((410-du)/192)
}

function evalScalarHeight(root,U,V,geo,ws){
  // Smooth soil undulation strictly bounded: |eta| <= 0.21 m, |grad eta| < 0.008 everywhere!
  const eta=0.14*smoothNoise2D(root,'eta1',U,V,120)+0.07*smoothNoise2D(root,'eta2',U,V,72)
  // Valley floor & bank cross section.
  const B=ws.stageY+1.8+0.006*ws.d+eta
  let valleyY
  if(ws.d<=ws.halfW){
    valleyY=ws.stageY-ws.depth*(1-smooth(ws.d/ws.halfW))
  }else if(ws.d<=ws.halfW+24){
    valleyY=mix(ws.stageY,B,smooth((ws.d-ws.halfW)/24))
  }else{
    valleyY=B
  }

  // Seamless blend across gap (at equidistant boundary d >= 536, S((d-208)/222) === 1 exactly).
  const start=shelfStart(U,ws)
  const tRange=smooth((ws.d-start)/(430+(start-208)*0.62-start))
  const p=tRange>0?smooth((ws.minSaddleDist-30)/180):0
  let ridgeH=0
  if(tRange>0&&p>0){
    for(const knot of geo.knots){
      if(knot.w>0)ridgeH+=knot.w*knot.rangeAmp*knotRidgeF(root,U,V,knot)
    }
  }
  const R=7.5+eta+p*ridgeH
  const bedY=tRange===0?valleyY:tRange===1?R:mix(valleyY,R,tRange)
  return {bedY,valleyY,rangeY:R,tRange}
}

// Fast single-point L0 scalar height & wetness query (bit-identical to baseAt().bedY, 9x fewer evaluations!).
export function heightAt(root,U,V){
  const geo=geologyAt(root,U,V)
  const ws=watershedAt(root,U,V)
  const {bedY,tRange}=evalScalarHeight(root,U,V,geo,ws)
  const wet=bedY<=ws.stageY+1e-4&&ws.d<=ws.halfW+0.5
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
  const wet=bedY<=ws.stageY+1e-4&&ws.d<=ws.halfW+0.5
  const floodY=ws.stageY+0.65
  const exposure=clamp(smooth((grad12-0.25)/0.35)*0.65+smooth(curvature*35)*0.35+tRange*0.2*geo.hardness,0,1)
  const soilDepth=clamp((1.15-0.85*exposure)*(1-0.4*geo.hardness)+(wet?0.3:0),0.05,1.8)
  const moisture=clamp(0.35+0.4*geo.rainfall+0.35*smooth(1-ws.d/90)-0.3*exposure-0.25*smooth(grad12/0.5),0,1)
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

  const wet=bedY<=ws.stageY+1e-4&&ws.d<=ws.halfW+0.5
  const floodY=ws.stageY+0.65
  const exposure=clamp(smooth((grad12-0.25)/0.35)*0.65+smooth(curvature*35)*0.35+tRange*0.2*geo.hardness,0,1)
  const soilDepth=clamp((1.15-0.85*exposure)*(1-0.4*geo.hardness)+(wet?0.3:0),0.05,1.8)
  const moisture=clamp(0.35+0.4*geo.rainfall+0.35*smooth(1-ws.d/90)-0.3*exposure-0.25*smooth(grad12/0.5),0,1)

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
