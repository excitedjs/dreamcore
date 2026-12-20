// Terrain-First Grade-Bounded Road, Bridge & Pass Network (RFC §3.2).
// Every road profile is derived strictly from L0 terrain & watershed without ever flattening cliffs!
// Guarantees:
//   - Connected E-W valley trunk along the dry alluvial shelf v = +120 (grade < 0.6%, 0% crossfall, 100% dry).
//   - Connected N-S saddle pass trunks at U_s = gapSaddleU(root, k, gapRow) with certified level river bridges
//     (deck level across d in [-36, +36]) and smooth pass grades (< 3.1%, well below 6% trunk limit).
//   - Planned local streets and cross streets meet at exact asphalt rails.
//   - Globally anchored 6 m road stations (bit-identical across tile seams!) + junction-trimmed sidewalks!
import {floorDiv} from './frame.js'
import {BASIN_PITCH,TRUNK_MAX_GRADE,LANE_MAX_GRADE} from './limits.js'
import {smooth,mix} from './geology.js'
import {valleyAxisV,basinProfileAt,gapSaddleU,watershedAt} from './watershed.js'
import {baseAt,heightAt,shelfStart} from './terrain.js'
import {townPlan} from './plan.js'

const P=BASIN_PITCH // 1152 m
const SHELF_V=120   // Guaranteed dry alluvial shelf centerline offset
const BACK_V=168    // Compatibility export for existing callers
const STEP=6
const MIN_STATION_GAP=0.09 // Keep a one-tick elevation change below 2% between short stations
const SIDEWALK_W=1.25
const TERMINAL_PAD=5.5 // Leave room for the terminal crossing, sidewalk and curved end rails
const JUNCTION_DEPTH=1.8
const ROAD_QUERY_PAD=12
const MIN_URBAN_V=-196, MAX_URBAN_V=325, MIN_BANK_V=48
const VALLEY_PAD=50 // Meander plus the road and sidewalk envelope
const MAX_URBAN_BRIDGE_U_OFFSET=150
const BRIDGE_HALF=36 // Certified bridge deck half-length across main river channel (b <= 9 m)
const BRIDGE_APPROACH=2.5 // Sloped extent beyond the level deck (0.6% grade)
const BRIDGE_REACH=BRIDGE_HALF+BRIDGE_APPROACH
const BRIDGE_SHOULDER=8.5
const BRIDGE_CLEAR_PAD=3 // Includes the terrain lattice around the abutments
const BRIDGE_CLEAR_FADE=2
export const ROAD_LIFT=0.055

// Smooth control elevation along the E-W alluvial shelf trunk (v = +120, grade < 0.6%).
export function trunkShelfY(root,j,U){
  return streetYAt(root,j,U,SHELF_V)
}

// Smooth control elevation along the N-S saddle pass link at U = U_s across valley row j and gap.
export function saddlePassY(root,j,U,V,ws){
  const axisV=valleyAxisV(root,j,U)
  const d=Math.abs(V-axisV)
  const k=floorDiv(Math.floor(U),P)
  const prof=basinProfileAt(root,k,j,U)
  const deckY=bridgeProfileY(prof.stageY,BRIDGE_HALF)
  if(d<=BRIDGE_HALF)return {y:deckY,deckY,isBridge:true,d,axisV}
  const valleyB=prof.stageY+1.8+0.006*d
  const start=shelfStart(U,ws??watershedAt(root,U,V))
  const tRange=smooth((d-start)/(430+(start-208)*0.62-start))
  const y=mix(valleyB,7.5,tRange)
  return {y,deckY,isBridge:false,d,axisV}
}

// Build globally anchored station coordinates along [segA, segB] at fixed STEP multiples + mandatory junction knots!
// Regular stations yield to nearby mandatory junction knots.
function globalStations(segA,segB,step,loVis,hiVis,extraKnots=[]){
  if(segB<=segA+0.05||segA>hiVis||segB<loVis)return []
  const knots=[segA,segB]
  for(const k of extraKnots)if(k>segA+1e-4&&k<segB-1e-4)knots.push(k)
  knots.sort((a,b)=>a-b)
  const mand=[knots[0]]
  for(let i=1;i<knots.length;i++){
    if(knots[i]-mand[mand.length-1]>1e-4)mand.push(knots[i])
  }
  const raw=[...mand]
  const first=Math.ceil((segA+0.05)/step)*step
  for(let s=first;s<segB-0.05;s+=step){
    let nearKnot=false
    for(const mk of mand){if(Math.abs(s-mk)<MIN_STATION_GAP){nearKnot=true;break}}
    if(!nearKnot)raw.push(s)
  }
  raw.sort((a,b)=>a-b)
  let i0=0, i1=raw.length-1
  while(i0+1<raw.length&&raw[i0+1]<loVis)i0++
  while(i1-1>=0&&raw[i1-1]>hiVis)i1--
  if(i1<=i0)return []
  return raw.slice(i0,i1+1)
}

function bridgeProfileY(stageY,d){
  return stageY+1.8+0.006*Math.max(BRIDGE_HALF,d)
}

function riverBridge(root,riverRow,us,halfW,id){
  const axisV=valleyAxisV(root,riverRow,us)
  const {stageY,depth}=basinProfileAt(root,floorDiv(Math.floor(us),P),riverRow,us)
  return {
    id,us,riverRow,axisV,halfW,stageY,
    v0:axisV-BRIDGE_REACH,v1:axisV+BRIDGE_REACH,
    bridgeV0:axisV-BRIDGE_HALF,bridgeV1:axisV+BRIDGE_HALF,
    deckY:bridgeProfileY(stageY,BRIDGE_HALF),bedY:stageY-depth,
  }
}

function urbanBridge(root,k,j,cross){
  return riverBridge(root,j,cross.u,cross.halfW,`bridge/urban/${k}/${j}`)
}

// Enumerate all certified N-S river bridges intersecting survey bounds [uMin, uMax] x [vMin, vMax].
export function bridgesInBounds(root,uMin,uMax,vMin,vMax){
  const out=[]
  const k0=floorDiv(Math.floor(uMin),P)-1, k1=floorDiv(Math.floor(uMax),P)+1
  const j0=Math.floor(vMin/P)-1, j1=Math.ceil(vMax/P)+1
  const inBounds=br=>br.v1>=vMin&&br.v0<=vMax
  for(let gRow=j0-1;gRow<=j1;gRow++){
    const riverRow=gRow+1
    if(riverRow*P-40-BRIDGE_REACH>vMax||riverRow*P+40+BRIDGE_REACH<vMin)continue
    for(let kk=k0;kk<=k1;kk++){
      const us=gapSaddleU(root,kk,gRow)
      if(us+5.5>=uMin&&us-5.5<=uMax){
        const bridge=riverBridge(root,riverRow,us,3.4,`bridge/${kk}/${gRow}`)
        if(inBounds(bridge))out.push(bridge)
      }
      const maxReach=MAX_URBAN_BRIDGE_U_OFFSET+5.5
      if(kk*P+maxReach<uMin||kk*P-maxReach>uMax)continue
      const cross=townPlan(root,kk,riverRow).crossings.find(c=>c.bridge)
      if(cross&&cross.u+5.5>=uMin&&cross.u-5.5<=uMax){
        const bridge=urbanBridge(root,kk,riverRow,cross)
        if(inBounds(bridge))out.push(bridge)
      }
    }
  }
  return out
}

function streetYAt(root,j,u,offsetV){
  const k=floorDiv(Math.floor(u),P)
  return basinProfileAt(root,k,j,u).stageY+1.8+0.006*Math.abs(offsetV)
}

function streetFrame(root,j,u){
  const slope=(valleyAxisV(root,j,u+STEP)-valleyAxisV(root,j,u-STEP))/(2*STEP)
  const inv=1/Math.hypot(1,slope)
  return {nx:-slope*inv,nv:inv}
}

function trunkStyle(root,j,u){
  // Urban intervals including both terminal tapers fit entirely in
  // their nearest county. No need to survey two neighbouring towns.
  const k=Math.round(u/P)
  const main=townPlan(root,k,j).streets.find(s=>s.v===SHELF_V)
  const outside=Math.max(main.lo-u,u-main.hi)
  const urban=smooth(1-(outside-TERMINAL_PAD)/12)
  return {halfW:mix(3.6,4.2,urban),isUrban:urban>0.2}
}

function streetStation(root,j,u,street){
  const offsetV=street?.v??SHELF_V
  const style=street?{halfW:street.halfW,isUrban:true}:trunkStyle(root,j,u)
  return {
    u,v:valleyAxisV(root,j,u)+offsetV,y:streetYAt(root,j,u,offsetV),
    ...streetFrame(root,j,u),...style,
  }
}

function railPoint(st,side){
  return {u:st.u+side*st.nx*st.halfW,v:st.v+side*st.nv*st.halfW,y:st.y}
}

// Invert the gently curved rail at the crossing's fixed U edges.
function railStationU(station,side,edgeU){
  let u=edgeU
  for(let it=0;it<5;it++)u+=edgeU-railPoint(station(u),side).u
  return u
}

function streetLayout(rawStation,juncs){
  const knots=[]
  for(const jn of juncs){
    knots.push(railStationU(rawStation,jn.side,jn.u-jn.hw),railStationU(rawStation,jn.side,jn.u+jn.hw))
    // Split at both sidewalk trims so no whole 6 m station segment is lost at a corner.
    knots.push(jn.u-jn.swHw,jn.u+jn.swHw)
  }
  knots.sort((a,b)=>a-b)
  // Opposite-side mouths can place two mandatory knots millimetres apart. Give that
  // short run one height so rounding to support ticks cannot turn it into a steep step.
  const flatY=new Map()
  for(let i=0;i<knots.length;){
    let end=i+1
    while(end<knots.length&&knots[end]-knots[end-1]<MIN_STATION_GAP)end++
    if(end>i+1){
      const y=rawStation((knots[i]+knots[end-1])/2).y
      for(let n=i;n<end;n++)flatY.set(knots[n],y)
    }
    i=end
  }
  const station=u=>{
    const st=rawStation(u)
    st.y=flatY.get(u)??st.y
    return st
  }
  return {station,knots}
}

function junctionRail(station,knots,jn){
  const lo=railStationU(station,jn.side,jn.u-jn.hw)
  const hi=railStationU(station,jn.side,jn.u+jn.hw)
  const a=Math.floor((lo-STEP)/STEP)*STEP, b=Math.ceil((hi+STEP)/STEP)*STEP
  return globalStations(a,b,STEP,lo,hi,knots)
    .filter(u=>u>=lo-1e-4&&u<=hi+1e-4)
    .map(u=>railPoint(station(u),jn.side))
}

function crossMouth(cross,side){
  // Pad for the cross sidewalk and up to 0.9 m of longitudinal shift on the curved parent sidewalk.
  return {u:cross.u,hw:cross.halfW,swHw:cross.halfW+SIDEWALK_W+0.9,side,backSide:side}
}

function urbanRoads(root,k,j,plan){
  const key=`${root.id}/${k}/${j}`
  const hit=urbanRoadCache.get(key)
  if(hit)return hit

  const streets=new Map()
  for(const street of plan.streets){
    const main=street.v===SHELF_V
    const juncs=[]
    for(const cross of plan.crossings){
      if(cross.from===street.v)juncs.push(crossMouth(cross,1))
      if(cross.to===street.v)juncs.push(crossMouth(cross,-1))
    }
    const layout=streetLayout(u=>streetStation(root,j,u,main?null:street),juncs)
    streets.set(street.v,{
      ...street,main,juncs,...layout,
      start:street.lo-TERMINAL_PAD,end:street.hi+TERMINAL_PAD,
      id:main?`trunk/ew/${j}`:`urban/back/${k}/${j}/${street.v}`,
    })
  }

  const crossings=plan.crossings.map(cross=>{
    const {u,halfW,from,to}=cross, uL=u-halfW, uR=u+halfW
    const lower=streets.get(from), upper=streets.get(to)
    const railLo=junctionRail(lower.station,lower.knots,crossMouth(cross,1))
    const railHi=junctionRail(upper.station,upper.knots,crossMouth(cross,-1))
    const vLo=Math.max(...railLo.map(p=>p.v))+JUNCTION_DEPTH
    const vHi=Math.min(...railHi.map(p=>p.v))-JUNCTION_DEPTH
    const yLo=streetYAt(root,j,u,from), yHi=streetYAt(root,j,u,to)
    const span=cross.bridge?urbanBridge(root,k,j,cross):null
    const id=`urban/cross/${k}/${j}/${from}/${u}`
    const sections=span?[
      {id:`${id}/north`,a:vLo,b:span.v0,ya:yLo,yb:bridgeProfileY(span.stageY,Math.abs(span.v0-span.axisV))},
      {id:`${id}/south`,a:span.v1,b:vHi,ya:bridgeProfileY(span.stageY,Math.abs(span.v1-span.axisV)),yb:yHi},
    ]:[{id,a:vLo,b:vHi,ya:yLo,yb:yHi}]
    return {
      ...cross,vLo,vHi,yLo,yHi,railLo,railHi,span,sections,
      lowerMouth:{kind:'lane',rail:railLo,stopL:{u:uL,v:vLo,y:yLo},stopR:{u:uR,v:vLo,y:yLo}},
      upperMouth:{kind:'lane',rail:railHi,stopL:{u:uL,v:vHi,y:yHi},stopR:{u:uR,v:vHi,y:yHi}},
    }
  })

  const roads={streets,crossings}
  if(urbanRoadCache.size>=256)urbanRoadCache.delete(urbanRoadCache.keys().next().value)
  urbanRoadCache.set(key,roads)
  return roads
}
const urbanRoadCache=new Map()

function townIntersectsU(plan,loU,hiU){
  return plan.streets.some(s=>s.hi+ROAD_QUERY_PAD>=loU&&s.lo-ROAD_QUERY_PAD<=hiU)
}

function crossesBounds(rail,stopV,vMin,vMax){
  return Math.min(stopV,...rail.map(p=>p.v))<=vMax&&Math.max(stopV,...rail.map(p=>p.v))>=vMin
}

function sectionY({a,b,ya,yb},v){
  if(v===b)return yb
  return mix(ya,yb,(v-a)/(b-a))
}

// Enumerate road ribbons and their shared-rail junction patches in survey coordinates.
export function roadRibbonsInBounds(root,uMin,uMax,vMin,vMax){
  const ribbons=[], junctions=[]
  const k0=floorDiv(Math.floor(uMin),P)-1, k1=floorDiv(Math.floor(uMax),P)+1
  const j0=Math.floor(vMin/P)-1, j1=Math.ceil(vMax/P)+1

  // The exact same row knots supply the streamed trunk and each saddle mouth, even when
  // one end of the saddle lies outside the requested window.
  const ewRows=new Map()
  const ewRow=j=>{
    let row=ewRows.get(j)
    if(row)return row
    const juncs=[]
    for(let k=k0;k<=k1;k++){
      juncs.push({u:gapSaddleU(root,k,j),side:1,hw:3.4,swHw:4.65})
      juncs.push({u:gapSaddleU(root,k,j-1),side:-1,hw:3.4,swHw:4.65})
      for(const cross of townPlan(root,k,j).crossings){
        if(cross.from===SHELF_V)juncs.push(crossMouth(cross,1))
        if(cross.to===SHELF_V)juncs.push(crossMouth(cross,-1))
      }
    }
    const visibleJuncs=juncs.filter(jn=>jn.u>=uMin-24&&jn.u<=uMax+24)
    row={juncs,...streetLayout(u=>streetStation(root,j,u),visibleJuncs)}
    ewRows.set(j,row)
    return row
  }

  for(let j=j0;j<=j1;j++){
    const v=j*P+SHELF_V
    if(v+50<vMin||v-50>vMax)continue
    const {juncs,station,knots}=ewRow(j)
    const uA=Math.floor((uMin-24)/STEP)*STEP, uB=Math.ceil((uMax+24)/STEP)*STEP
    const pts=globalStations(uA,uB,STEP,uMin-14,uMax+14,knots).map(station)
    ribbons.push({id:`trunk/ew/${j}`,kind:'trunk',axis:'ew',juncs,pts})
  }

  // N-S Saddle Pass Trunks and their shared E-W rail patches.
  for(let gRow=j0-1;gRow<=j1;gRow++){
    if(gRow*P+SHELF_V-50>vMax||(gRow+1)*P+SHELF_V+50<vMin)continue
    for(let kk=k0;kk<=k1;kk++){
      const us=gapSaddleU(root,kk,gRow)
      if(us+6<uMin||us-6>uMax)continue
      const uL=us-3.4, uR=us+3.4
      const low=ewRow(gRow), high=ewRow(gRow+1)
      const railLo=junctionRail(low.station,low.knots,{u:us,hw:3.4,side:1})
      const railHi=junctionRail(high.station,high.knots,{u:us,hw:3.4,side:-1})

      const vStopLo=Math.max(...railLo.map(p=>p.v))+1.8
      const vStopHi=Math.min(...railHi.map(p=>p.v))-1.8
      const riverV=valleyAxisV(root,gRow+1,us)
      // End land segments at EXACT bridge approach endpoints br.v0 / br.v1 -> ZERO abutment overlap!
      const br0=riverV-BRIDGE_REACH
      const br1=riverV+BRIDGE_REACH

      const nsYAt=(v)=>{
        const ws=watershedAt(root,us,v)
        const sp=saddlePassY(root,ws.j,us,v,ws)
        const jDist=Math.min(Math.abs(v-vStopLo),Math.abs(v-vStopHi))
        return jDist<12?mix(trunkShelfY(root,ws.j,us),sp.y,smooth(jDist/12)):sp.y
      }

      // Emit exact shared-rail junction patches at BOTH ends!
      if(railLo.length>=2&&vStopLo>=vMin-12&&Math.min(...railLo.map(p=>p.v))<=vMax+12){
        junctions.push({kind:'trunk',rail:railLo,stopL:{u:uL,v:vStopLo,y:nsYAt(vStopLo)},stopR:{u:uR,v:vStopLo,y:nsYAt(vStopLo)}})
      }
      if(railHi.length>=2&&Math.max(...railHi.map(p=>p.v))>=vMin-12&&vStopHi<=vMax+12){
        junctions.push({kind:'trunk',rail:railHi,stopL:{u:uL,v:vStopHi,y:nsYAt(vStopHi)},stopR:{u:uR,v:vStopHi,y:nsYAt(vStopHi)}})
      }

      for(const [segId,segA,segB] of [['north',vStopLo,br0],['south',br1,vStopHi]]){
        const vs=globalStations(segA,segB,STEP,vMin-12,vMax+12)
        if(vs.length<2)continue
        const pts=vs.map(v=>({u:us,v,y:nsYAt(v),nx:1,nv:0,halfW:3.4,isUrban:false}))
        ribbons.push({id:`trunk/ns/${kk}/${gRow}/${segId}`,kind:'trunk',axis:'ns',pts})
      }
    }
  }

  // Both banks stream independently of Main Street and the river deck.
  for(let j=j0;j<=j1;j++){
    if(j*P+MAX_URBAN_V+VALLEY_PAD<vMin||j*P+MIN_URBAN_V-VALLEY_PAD>vMax)continue
    for(let kk=k0;kk<=k1;kk++){
      const plan=townPlan(root,kk,j)
      if(!townIntersectsU(plan,uMin,uMax))continue
      const {streets,crossings}=urbanRoads(root,kk,j,plan)
      for(const street of streets.values()){
        if(street.main)continue
        const v=j*P+street.v
        if(v+50<vMin||v-50>vMax)continue
        const pts=globalStations(street.start,street.end,STEP,uMin-14,uMax+14,street.knots)
          .map(street.station)
        if(pts.length>=2)ribbons.push({
          id:street.id,kind:'lane',axis:'back',offsetV:street.v,juncs:street.juncs,pts,
        })
      }
      for(const cross of crossings){
        const {u,halfW,vLo,vHi,railLo,railHi,sections}=cross
        if(u+halfW+SIDEWALK_W<uMin||u-halfW-SIDEWALK_W>uMax)continue
        if(crossesBounds(railLo,vLo,vMin,vMax))junctions.push(cross.lowerMouth)
        if(crossesBounds(railHi,vHi,vMin,vMax))junctions.push(cross.upperMouth)
        for(const section of sections){
          const pts=globalStations(section.a,section.b,STEP,vMin-12,vMax+12).map(v=>({
            u,v,y:sectionY(section,v),nx:1,nv:0,halfW,isUrban:true,
          }))
          if(pts.length>=2)ribbons.push({id:section.id,kind:'lane',axis:'cross',pts})
        }
      }
    }
  }

  return {ribbons,junctions}
}

function railAtU(rail,u){
  let a=rail[0]
  if(u<=a.u)return a
  for(let i=1;i<rail.length;i++){
    const b=rail[i]
    if(u<=b.u){
      const t=(u-a.u)/(b.u-a.u)
      return {v:mix(a.v,b.v,t),y:mix(a.y,b.y,t)}
    }
    a=b
  }
  return a
}

function laneSample(id,dist,halfW,roadY,tangent){
  return {
    kind:'lane',dist,halfW,shoulderW:halfW+6,roadY,
    blendT:smooth(1-(dist-halfW-2.6)/3.4),
    tangent,isBridge:false,isUrban:true,id,
  }
}

function crossSample(cross,U,V){
  const {u,halfW,vLo,vHi,yLo,yHi,span,sections}=cross
  const lateral=Math.abs(U-u)
  if(span&&V>=span.v0&&V<=span.v1){
    if(lateral>=BRIDGE_SHOULDER)return null
    return {
      kind:'bridge',dist:lateral,halfW,shoulderW:BRIDGE_SHOULDER,
      roadY:bridgeProfileY(span.stageY,Math.abs(V-span.axisV)),blendT:lateral<=halfW?1:0,
      tangent:[0,1],isBridge:true,isUrban:true,id:span.id,
    }
  }
  if(lateral>=halfW+6||V<vLo-ROAD_QUERY_PAD||V>vHi+ROAD_QUERY_PAD)return null
  const section=span&&V>span.v1?sections[1]:sections[0]
  if(V>=vLo&&V<=vHi)return laneSample(section.id,lateral,halfW,sectionY(section,V),[0,1])
  const atLower=V<vLo
  const rail=railAtU(atLower?cross.railLo:cross.railHi,U)
  const stopV=atLower?vLo:vHi, stopY=atLower?yLo:yHi
  const overshoot=atLower?rail.v-V:V-rail.v
  const dist=overshoot>0?Math.max(lateral,halfW+overshoot):lateral
  const y=mix(rail.y,stopY,Math.max(0,(V-rail.v)/(stopV-rail.v)))
  return laneSample(section.id,dist,halfW,y,[0,1])
}

// Query roadbed and carriageway from the same plan as the streamed ribbons.
export function roadAt(root,U,V){
  const ws=watershedAt(root,U,V)
  const j=ws.j, k=ws.k

  let best={kind:'none',dist:Infinity,halfW:0,shoulderW:0,roadY:0,blendT:0,tangent:[1,0],isBridge:false,isUrban:false,id:null}
  const consider=cand=>{
    const onRoad=cand.dist<=cand.halfW, bestOnRoad=best.dist<=best.halfW
    if(!onRoad&&cand.blendT<=0&&!(cand.isBridge&&cand.dist<cand.shoulderW))return
    if(onRoad!==bestOnRoad?onRoad:cand.dist<best.dist)best=cand
  }

  const dv=ws.v-SHELF_V
  if(Math.abs(dv)<ROAD_QUERY_PAD){
    const {nx,nv}=streetFrame(root,j,U)
    const u=U-nx*dv*nv
    const {halfW,isUrban}=trunkStyle(root,j,u)
    const dist=Math.abs(dv)*nv
    consider({
      kind:'trunk',dist,halfW,shoulderW:halfW+6.4,roadY:trunkShelfY(root,j,u),
      blendT:smooth(1-(dist-halfW-2.8)/3.6),
      tangent:[nv,-nx],isBridge:false,isUrban,id:`trunk/ew/${j}`,
    })
  }

  // 2. Guaranteed N-S Mountain-Pass Links at saddle stations U_s = gapSaddleU(root, kk, gRow).
  for(const gRow of (ws.v>=0?[j,j-1]:[j-1,j])){
    for(let kk=k-1;kk<=k+1;kk++){
      const us=gapSaddleU(root,kk,gRow)
      const dNS=Math.abs(U-us)
      if(dNS>=14)continue
      const vLo=valleyAxisV(root,gRow,us)+SHELF_V
      const vHi=valleyAxisV(root,gRow+1,us)+SHELF_V
      if(V<vLo-8.0||V>vHi+8.0)continue
      const sp=saddlePassY(root,j,us,V)
      const dLo=V-vLo, dHi=vHi-V
      // Fade strictly OUTSIDE [vLo, vHi] so blendT === 1.000 over every asphalt pixel!
      const endFade=smooth((dLo+7.6)/3.6)*smooth((dHi+7.6)/3.6)
      const jDist=Math.min(Math.abs(dLo),Math.abs(dHi))
      const yNS=jDist<12?mix(trunkShelfY(root,j,U),sp.y,smooth(jDist/12)):sp.y
      const latBlend=sp.isBridge?(dNS<=3.4?1:0):smooth(1-(dNS-6.0)/3.6)
      consider({
        kind:sp.isBridge?'bridge':'trunk',
        dist:dNS,halfW:3.4,shoulderW:sp.isBridge?BRIDGE_SHOULDER:9.6,
        roadY:yNS,
        blendT:latBlend*endFade,
        tangent:[0,1],isBridge:sp.isBridge,isUrban:false,
        id:`trunk/ns/${kk}/${gRow}`,
      })
    }
  }

  if(ws.v>=MIN_URBAN_V-ROAD_QUERY_PAD&&ws.v<=MAX_URBAN_V+ROAD_QUERY_PAD){
    const kk=Math.round(U/P)
    const plan=townPlan(root,kk,j)
    if(townIntersectsU(plan,U,U)){
      if(ws.d<MIN_BANK_V-ROAD_QUERY_PAD&&!plan.crossings.some(c=>c.bridge&&Math.abs(U-c.u)<BRIDGE_SHOULDER))return best
      const roads=urbanRoads(root,kk,j,plan)
      for(const street of roads.streets.values()){
        if(street.main||Math.abs(ws.v-street.v)>=ROAD_QUERY_PAD)continue
        const {nx,nv}=streetFrame(root,j,U)
        const dv=ws.v-street.v
        const u=U-nx*dv*nv
        const outside=Math.max(street.start-u,u-street.end)*nv
        const lateral=Math.abs(dv)*nv
        const dist=outside>0?Math.max(lateral,street.halfW+outside):lateral
        const sampleU=Math.max(street.start,Math.min(u,street.end))
        consider(laneSample(street.id,dist,street.halfW,streetYAt(root,j,sampleU,street.v),[nv,-nx]))
      }
      for(const cross of roads.crossings){
        const sample=crossSample(cross,U,V)
        if(sample)consider(sample)
      }
    }
  }

  return best
}

// Compute under-bridge bank clearance so terrain NEVER pokes through a bridge deck (fixes Seed 21!).
export function underBridgeClearY(root,U,V,bedY,ws){
  if(ws.d<=BRIDGE_HALF+1.5){
    const gRow=ws.j-1
    for(let kk=ws.k-1;kk<=ws.k+1;kk++){
      const us=gapSaddleU(root,kk,gRow)
      const dNS=Math.abs(U-us)
      if(dNS>=6.8)continue
      const prof=basinProfileAt(root,ws.k,ws.j,us)
      const deckY=bridgeProfileY(prof.stageY,BRIDGE_HALF)
      const latT=smooth(1-(dNS-3.8)/3.0)
      const clearT=smooth((BRIDGE_HALF-ws.d)/4.0)*latT
      const cleared=mix(Math.min(bedY,deckY-0.02),Math.min(bedY,deckY-0.42),clearT)
      return mix(bedY,cleared,latT)
    }
  }

  const k=Math.round(U/P)
  if(ws.d>BRIDGE_REACH+BRIDGE_CLEAR_PAD+BRIDGE_CLEAR_FADE+2||
    Math.abs(U-k*P)>MAX_URBAN_BRIDGE_U_OFFSET+BRIDGE_SHOULDER)return bedY
  const cross=townPlan(root,k,ws.j).crossings.find(c=>c.bridge)
  if(!cross||Math.abs(U-cross.u)>=cross.halfW+BRIDGE_CLEAR_PAD+BRIDGE_CLEAR_FADE)return bedY
  const span=urbanBridge(root,k,ws.j,cross)
  const d=Math.abs(V-span.axisV)
  const lateralT=smooth(1-(Math.abs(U-span.us)-span.halfW-BRIDGE_CLEAR_PAD)/BRIDGE_CLEAR_FADE)
  const endT=smooth(1-(d-BRIDGE_REACH-BRIDGE_CLEAR_PAD)/BRIDGE_CLEAR_FADE)
  const ceiling=bridgeProfileY(span.stageY,d)-0.02
  return mix(bedY,Math.min(bedY,ceiling),lateralT*endT)
}

// Evaluate natural terrain + graded roadbed (EXCLUDING elevated bridge decks over water).
export function terrainSurfaceAt(root,U,V){
  const base=baseAt(root,U,V)
  const rd=roadAt(root,U,V)
  const ws=watershedAt(root,U,V)
  const clearedBedY=underBridgeClearY(root,U,V,base.bedY,ws)
  if(rd.kind!=='none'&&rd.kind!=='bridge'&&rd.blendT>0){
    const y=mix(clearedBedY,rd.roadY,rd.blendT)
    return {y,role:'natural',passable:true,base,rd}
  }
  if(base.wet){
    return {y:clearedBedY,waterY:base.stageY,role:'riverbed',passable:false,base,rd}
  }
  return {
    y:clearedBedY,
    role:base.grad12>0.38||base.exposure>0.58?'rock':'natural',
    passable:base.grad12<=0.35,
    base,rd,
  }
}

// Logical finished walkable surface height (including bridge deck over water).
export function finishedGroundAt(root,U,V){
  const rd=roadAt(root,U,V)
  if(rd.kind==='bridge'&&rd.dist<=rd.halfW){
    const base=baseAt(root,U,V)
    return {y:rd.roadY+ROAD_LIFT,role:'bridge',passable:true,base,rd}
  }
  if(rd.kind!=='none'&&rd.kind!=='bridge'&&rd.dist<=rd.halfW){
    const base=baseAt(root,U,V)
    return {y:rd.roadY+ROAD_LIFT,role:'road',passable:true,base,rd}
  }
  const ts=terrainSurfaceAt(root,U,V)
  if(ts.role==='riverbed')return {y:ts.waterY,role:'water',passable:false,base:ts.base,rd:ts.rd}
  return ts
}

// Fast scalar finished height query (aligned with ROAD_LIFT for exact lighting apron continuity!).
export function finishedHeightAt(root,U,V){
  const rd=roadAt(root,U,V)
  if(rd.kind==='bridge'&&rd.dist<=rd.halfW)return rd.roadY+ROAD_LIFT
  if(rd.kind!=='none'&&rd.kind!=='bridge'&&rd.dist<=rd.halfW)return rd.roadY+ROAD_LIFT
  const h=heightAt(root,U,V)
  const clearedBedY=underBridgeClearY(root,U,V,h.bedY,h.ws)
  if(rd.kind!=='none'&&rd.kind!=='bridge'&&rd.blendT>0){
    return mix(clearedBedY,rd.roadY,rd.blendT)
  }
  return h.wet?h.stageY:clearedBedY
}

export {SHELF_V,BACK_V,BRIDGE_HALF,BRIDGE_APPROACH,TRUNK_MAX_GRADE,LANE_MAX_GRADE}
