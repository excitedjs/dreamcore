// Terrain-First Grade-Bounded Road, Bridge & Pass Network (RFC §3.2).
// Every road profile is derived strictly from L0 terrain & watershed without ever flattening cliffs!
// Guarantees:
//   - Connected valley trunk on the dry alluvial shelf, pinned at the urban centre and pass junctions.
//   - Connected saddle routes fitted to the ungraded terrain with grade-bounded profiles
//     and a certified level deck across d in [-36, +36].
//   - Planned local streets and cross streets meet at exact asphalt rails.
//   - Globally anchored road stations shared across tile seams, with junction-trimmed sidewalks.
import {floorDiv} from './frame.js'
import {BASIN_PITCH,TRUNK_MAX_GRADE,LANE_MAX_GRADE} from './limits.js'
import {smooth,mix} from './geology.js'
import {valleyAxisV,basinProfileAt,departureU,gapSaddleU,watershedAt} from './watershed.js'
import {baseAt,heightAt} from './terrain.js'
import {townPlan} from './plan.js'
import {streetFrame,streetV,crossStation} from './alignment.js'
import {MAX_PASS_DU,passStation,PASS_REACH} from './pass.js'
import {AXIS_REACH,siteU} from './sites.js'
import {passOpen} from './settlements.js'

const P=BASIN_PITCH // 1152 m
const SHELF_V=120   // Guaranteed dry alluvial shelf centerline offset
const BACK_V=168    // Compatibility export for existing callers
const STEP=6
const MIN_STATION_GAP=0.09 // Keep a one-tick elevation change below 2% between short stations
export const SIDEWALK_W=1.25
const TERMINAL_PAD=5.5 // Leave room for the terminal crossing, sidewalk and curved end rails
const JUNCTION_DEPTH=1.8
const MITRE_CLEARANCE=.25 // Minimum length of the back edge on each approach.
export const MITRE_DEPTH=JUNCTION_DEPTH-MITRE_CLEARANCE
const ROAD_QUERY_PAD=12
const MIN_URBAN_V=-208, MAX_URBAN_V=333, MIN_BANK_V=43
const VALLEY_PAD=AXIS_REACH+22 // River displacement plus local alignment and sidewalk envelope
const MAX_URBAN_BRIDGE_U_OFFSET=150
const BRIDGE_HALF=36 // Certified bridge deck half-length across main river channel (b <= 9 m)
const BRIDGE_APPROACH=2.5 // Sloped extent beyond the level deck (0.6% grade)
const BRIDGE_REACH=BRIDGE_HALF+BRIDGE_APPROACH
const BRIDGE_SHOULDER=8.5
const BRIDGE_CLEAR_PAD=3 // Includes the terrain lattice around the abutments
const BRIDGE_CLEAR_FADE=2
export const ROAD_LIFT=0.055
export const WALK_LIFT=ROAD_LIFT+0.06

export function blocksSidewalk(rib,pA,pB,side){
  if(pA.noSidewalk||pB.noSidewalk)return true
  if(!rib.juncs)return false
  const u0=Math.min(pA.u,pB.u),u1=Math.max(pA.u,pB.u)
  for(const jn of rib.juncs){
    const matchSide=rib.axis==='back'?(jn.backSide===0||jn.backSide===side):(jn.side===0||jn.side===side)
    if(!matchSide)continue
    const pad=jn.swHw??jn.hw
    if(jn.u+pad>u0&&jn.u-pad<u1)return true
  }
  return false
}

// Smooth control elevation along the E-W alluvial shelf trunk (v = +120, grade < 0.6%).
export function trunkShelfY(root,j,U){
  return streetYAt(root,j,U,SHELF_V)
}

// Deck and straight abutment controls, shared by both types of bridge.
export function saddlePassY(root,j,U,V){
  const axisV=valleyAxisV(root,j,U)
  const d=Math.abs(V-axisV)
  const k=floorDiv(Math.floor(U),P)
  const prof=basinProfileAt(root,k,j,U)
  const deckY=bridgeProfileY(prof.stageY,BRIDGE_HALF)
  return {y:bridgeProfileY(prof.stageY,d),deckY,isBridge:d<=BRIDGE_HALF,d,axisV}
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

const PASS_GRADE=.0145 // Headroom for curved rails and clipped, quantized asphalt
const PASS_FIT_STEP=8
const PASS_SMOOTH_RADIUS=12
const PASS_HALF_W=3.4
const PASS_SHOULDER=9.6
const PASS_CUT_REACH=42, PASS_FILL_REACH=30
const PASS_QUERY_FACTOR=Math.hypot(1,MAX_PASS_DU)
const PASS_DAYLIGHT_START=132, PASS_NORTH_DAYLIGHT_START=96, PASS_DAYLIGHT_FADE=24
// A 3 m terrain cell touching the rail can have a corner >4 m farther out.
const PASS_SUBGRADE=8
const passProfiles=new Map()

function passDaylightStart(ws){
  return ws.v<0?PASS_NORTH_DAYLIGHT_START:PASS_DAYLIGHT_START
}

function passDaylightArea(root,u,ws){
  const valley=smooth((ws.d-passDaylightStart(ws))/PASS_DAYLIGHT_FADE)*smooth((ws.channelD-64)/24)
  if(valley===0)return 0
  const plan=townPlan(root,Math.round(u/P),ws.j)
  if(plan.rank==='village')return valley
  let left=Infinity,right=-Infinity
  for(const street of plan.streets){
    left=Math.min(left,street.lo)
    right=Math.max(right,street.hi)
  }
  const outside=Math.max(left-u,u-right,plan.streets[0].v-ws.v,ws.v-plan.streets.at(-1).v)
  // Include terminal lots, curved street offsets and their grading aprons.
  return valley*smooth((outside-24)/18)
}

// Ease onto a near-constant taper to spread deep earthworks across the available slope.
function passDeepTaper(t){
  const ease=.075, edge=Math.min(t,1-t)
  const rise=(edge<ease?edge*edge/(2*ease):edge-ease/2)/(1-ease)
  return t<.5?1-rise:rise
}

function passDaylightBlend(root,u,v,station,s,dist,y,standard,area){
  if(area<=0||dist<=PASS_SUBGRADE)return standard
  const natural=heightAt(root,u,v)
  if(natural.wet)return standard
  const bed=y-.015, earth=natural.bedY-bed, depth=Math.abs(earth)
  if(depth<.1)return standard
  const isCut=earth>0, reach=isCut?PASS_CUT_REACH:PASS_FILL_REACH
  if(dist>=reach)return standard
  const nx=(u-station.u)/dist, nv=(v-s)/dist
  const inner=heightAt(root,station.u+nx*PASS_SUBGRADE,s+nv*PASS_SUBGRADE).bedY-bed
  const innerDepth=isCut?inner:-inner
  if(innerDepth<=.1)return standard
  const run=dist-PASS_SUBGRADE, slope=isCut?.78:.52
  const outer=heightAt(root,station.u+nx*(PASS_SUBGRADE+2),s+nv*(PASS_SUBGRADE+2)).bedY-bed
  const groundGrade=(outer-inner)*(isCut?.5:-.5)
  const width=Math.min(reach-PASS_SUBGRADE,4+4*innerDepth+12*Math.max(0,groundGrade-.25))
  const t=Math.min(1,run/width)
  // Tie the amount of earth moved to the inner shoulder. A distant crag
  // cannot produce a second cut or force a high new bank at the outer edge.
  // Carry less of the toe correction up a steep natural rock face.
  // Keep its tangent at the roadbed and ease the extra cut away.
  const rock=isCut?smooth((groundGrade-slope)/slope):0
  const toe=Math.max(0,Math.min(groundGrade,.5))*run*(1-rock*run*run/(run*run+9))
  const shallowCap=(1-t)**2*(innerDepth*(1+2*t)+toe)
  const deep=smooth((innerDepth-3.8)/2.2)
  const deepCap=innerDepth*passDeepTaper(t)+(1-t)**2*toe*2.25/(run*run+9)
  const cap=isCut?mix(shallowCap,deepCap,deep):shallowCap
  // Ease off the protected roadbed, then follow an earthwork grade until
  // it meets the existing ground. Round the intersection through 60 cm
  // of height, without changing ground beyond the bounded shoulder.
  const remaining=depth-slope*run*run/(run+2)
  const band=.30
  const earthwork=remaining>band?remaining:Math.max(0,remaining+band)**2/(4*band)
  const blend=Math.min(1,earthwork/depth,cap/depth)
  return mix(standard,blend,area*smooth((innerDepth-.1)/.7))
}

function buildPassProfile(root,k,j,fromU,us,vLo,vHi){
  const river=vHi-SHELF_V
  const {stageY}=basinProfileAt(root,Math.floor(us/P),j+1,us)
  const a=vLo+PASS_SMOOTH_RADIUS+8, b=river-BRIDGE_REACH-PASS_SMOOTH_RADIUS-2
  const yA=trunkShelfY(root,j,fromU), yB=bridgeProfileY(stageY,river-b)
  const n=Math.ceil((b-a)/PASS_FIT_STEP), step=(b-a)/n
  const lo=new Float64Array(n+1), hi=new Float64Array(n+1)
  const distance=new Float64Array(n+1), speed=new Float64Array(n+1)
  speed[0]=1
  lo[0]=hi[0]=yA
  lo[n]=hi[n]=yB
  for(let i=1;i<=n;i++){
    const v=a+i*step, {u,du}=passStation(root,k,j,v)
    speed[i]=Math.hypot(1,du)
    const mid=passStation(root,k,j,v-step/2)
    distance[i]=distance[i-1]+step*(speed[i-1]+4*Math.hypot(1,mid.du)+speed[i])/6
    if(i===n)break
    const inv=PASS_HALF_W/speed[i]
    const center=heightAt(root,u,v).bedY
    const left=heightAt(root,u-inv,v+du*inv).bedY
    const right=heightAt(root,u+inv,v-du*inv).bedY
    lo[i]=hi[i]=(2*center+left+right)/4-ROAD_LIFT
  }

  // The grade constrains metres travelled, including the diagonal climbs.
  // Two envelopes absorb short bumps and hollows while the cones preserve
  // exact, fixed elevations at both joins.
  for(let i=1;i<=n;i++){
    const rise=PASS_GRADE*(distance[i]-distance[i-1])
    lo[i]=Math.min(lo[i],lo[i-1]+rise)
    hi[i]=Math.max(hi[i],hi[i-1]-rise)
  }
  for(let i=n-1;i>=0;i--){
    const rise=PASS_GRADE*(distance[i+1]-distance[i])
    lo[i]=Math.min(lo[i],lo[i+1]+rise)
    hi[i]=Math.max(hi[i],hi[i+1]-rise)
  }
  const ys=new Float64Array(n+1), area=new Float64Array(n+1)
  ys[0]=yA
  ys[n]=yB
  for(let i=1;i<n;i++){
    const da=PASS_GRADE*distance[i], db=PASS_GRADE*(distance[n]-distance[i])
    ys[i]=Math.min(yA+da,yB+db,Math.max(yA-da,yB-db,mix(lo[i],hi[i],.42)))
  }
  for(let i=1;i<=n;i++)area[i]=area[i-1]+(distance[i]-distance[i-1])*(ys[i-1]+ys[i])/2
  return {a,b,yA,yB,n,step,distance,speed,ys,area}
}

function passProfile(root,k,j,fromU,us,vLo,vHi){
  const key=`${root.id}/${k}/${j}`
  let profile=passProfiles.get(key)
  if(!profile){
    profile=buildPassProfile(root,k,j,fromU,us,vLo,vHi)
    if(passProfiles.size>=128)passProfiles.delete(passProfiles.keys().next().value)
    passProfiles.set(key,profile)
  }
  return profile
}

function passDistanceAt({a,b,n,step,distance,speed},v){
  if(v<=a)return v-a
  if(v>=b)return distance[n]+(v-b)
  const i=Math.min(n-1,Math.floor((v-a)/step)), t=(v-a)/step-i
  const run=distance[i+1]-distance[i], entry=speed[i]*step, exit=speed[i+1]*step
  // Hermite interpolation matches the centerline speed on either side of
  // each station and keeps the smoothed longitudinal grade continuous.
  return distance[i]+t*(entry+t*(3*run-2*entry-exit+t*(entry+exit-2*run)))
}

function passIntegral({yA,yB,n,distance,ys,area},s){
  if(s<=0)return s*yA
  if(s>=distance[n]){
    const x=s-distance[n]
    return area[n]+x*(yB-.003*x)
  }
  let lo=0, hi=n
  while(lo+1<hi){
    const mid=(lo+hi)>>1
    if(distance[mid]<=s)lo=mid
    else hi=mid
  }
  const x=s-distance[lo], run=distance[hi]-distance[lo]
  return area[lo]+x*(ys[lo]+(ys[hi]-ys[lo])*x/(2*run))
}

function passYAt(root,k,j,fromU,us,vLo,vHi,v){
  const d=vHi-SHELF_V-v
  if(d<=BRIDGE_REACH+2){
    const valley=saddlePassY(root,j+1,us,v).y
    const endDist=Math.abs(v-vHi)
    return endDist<26?mix(trunkShelfY(root,j+1,us),valley,smooth((endDist-8)/18)):valley
  }
  if(v<=vLo+8)return trunkShelfY(root,j,fromU)
  const profile=passProfile(root,k,j,fromU,us,vLo,vHi)
  const s=passDistanceAt(profile,v), r=PASS_SMOOTH_RADIUS
  // An exact moving average gives a continuous grade without increasing
  // the grade bound. Straight portal and approach profiles are preserved.
  return (passIntegral(profile,s+r)-passIntegral(profile,s-r))/(2*r)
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
    if(riverRow*P-AXIS_REACH-BRIDGE_REACH>vMax||riverRow*P+AXIS_REACH+BRIDGE_REACH<vMin)continue
    for(let kk=k0;kk<=k1;kk++){
      if(passOpen(root,kk,gRow)){
        const us=gapSaddleU(root,kk,gRow)
        if(us+5.5>=uMin&&us-5.5<=uMax){
          const bridge=riverBridge(root,riverRow,us,3.4,`bridge/${kk}/${gRow}`)
          if(inBounds(bridge))out.push(bridge)
        }
      }
      const maxReach=MAX_URBAN_BRIDGE_U_OFFSET+5.5
      const origin=siteU(root,kk,riverRow)
      if(origin+maxReach<uMin||origin-maxReach>uMax)continue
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

function trunkStyle(root,j,u){
  // Urban intervals including both terminal tapers fit entirely in
  // their nearest county. No need to survey two neighbouring towns.
  const k=Math.round(u/P)
  const main=townPlan(root,k,j).streets.find(s=>s.v===SHELF_V)
  if(main.lo===main.hi)return {halfW:3.6,isUrban:false}
  const outside=Math.max(main.lo-u,u-main.hi)
  const urban=smooth(1-(outside-TERMINAL_PAD)/12)
  return {halfW:mix(3.6,4.2,urban),isUrban:urban>0.2}
}

function streetStation(root,j,u,street){
  const offsetV=street?.v??SHELF_V
  const style=street?{halfW:street.halfW,isUrban:true}:trunkStyle(root,j,u)
  return {
    ...streetFrame(root,j,u,offsetV),y:streetYAt(root,j,u,offsetV),...style,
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
    // On a bend the outside of the walk can lag its station by more
    // than the usual 90 cm. Trim to the actual back edge so the mitre
    // always precedes the first full course, even at an acute corner.
    // Use both offsets so opposite mouths share a station.
    if(jn.crossId)for(let i=0;i<3;i++){
      let width=jn.swHw
      for(const sign of [-1,1]){
        const p=rawStation(jn.u+sign*jn.swHw)
        const shift=Math.abs(p.nx)*(p.halfW+SIDEWALK_W)
        // At the acute end, leave space between the offset parent
        // line and the diagonal to the side street's last full course.
        // In local (u,v) the lines are nv*v - |nx|*u = sidewalk width
        // and v = u * MITRE_DEPTH / sidewalk width.
        const distance=p.nv*MITRE_DEPTH/SIDEWALK_W-Math.abs(p.nx)
        const run=SIDEWALK_W/Math.max(.5,Math.min(1,distance))
        width=Math.max(width,jn.hw+run+shift+MITRE_CLEARANCE)
      }
      if(width===jn.swHw)break
      jn.swHw=width
    }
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
  // Minimum allowance. streetLayout widens this on an oblique parent.
  return {u:side===1?cross.u:cross.endU,crossId:cross.id,hw:cross.halfW,
    swHw:cross.halfW+SIDEWALK_W+0.9,side,backSide:side}
}

export function urbanRoads(root,k,j,plan=townPlan(root,k,j)){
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
      start:Math.min(street.lo-TERMINAL_PAD,...layout.knots),end:Math.max(street.hi+TERMINAL_PAD,...layout.knots),
      id:main?`trunk/ew/${j}`:`urban/back/${k}/${j}/${street.v}`,
    })
  }

  const crossings=plan.crossings.map(cross=>{
    const {u,endU,halfW,from,to,id}=cross, uL=u-halfW, uR=u+halfW
    const lower=streets.get(from), upper=streets.get(to)
    const railLo=junctionRail(lower.station,lower.knots,crossMouth(cross,1))
    const railHi=junctionRail(upper.station,upper.knots,crossMouth(cross,-1))
    const vLo=Math.max(...railLo.map(p=>p.v))+JUNCTION_DEPTH
    const vHi=Math.min(...railHi.map(p=>p.v))-JUNCTION_DEPTH
    const yLo=streetYAt(root,j,u,from), yHi=streetYAt(root,j,endU,to)
    const span=cross.bridge?urbanBridge(root,k,j,cross):null
    const sections=span?[
      {id:`${id}/north`,a:vLo,b:span.v0,ya:yLo,yb:bridgeProfileY(span.stageY,Math.abs(span.v0-span.axisV))},
      {id:`${id}/south`,a:span.v1,b:vHi,ya:bridgeProfileY(span.stageY,Math.abs(span.v1-span.axisV)),yb:yHi},
    ]:[{id,a:vLo,b:vHi,ya:yLo,yb:yHi}]
    return {
      ...cross,vLo,vHi,yLo,yHi,railLo,railHi,span,sections,
      lowerMouth:{kind:'lane',rail:railLo,stopL:{u:uL,v:vLo,y:yLo},stopR:{u:uR,v:vLo,y:yLo}},
      upperMouth:{kind:'lane',rail:railHi,stopL:{u:endU-halfW,v:vHi,y:yHi},stopR:{u:endU+halfW,v:vHi,y:yHi}},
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
      if(passOpen(root,k,j))juncs.push({u:departureU(root,k,j),side:1,hw:3.4,swHw:4.65})
      if(passOpen(root,k,j-1))juncs.push({u:gapSaddleU(root,k,j-1),side:-1,hw:3.4,swHw:4.65})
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
    if(v+AXIS_REACH+54<vMin||v-AXIS_REACH-54>vMax)continue
    const {juncs,station,knots}=ewRow(j)
    const uA=Math.floor((uMin-24)/STEP)*STEP, uB=Math.ceil((uMax+24)/STEP)*STEP
    const pts=globalStations(uA,uB,STEP,uMin-14,uMax+14,knots).map(station)
    if(pts.every(p=>p.v<vMin-13)||pts.every(p=>p.v>vMax+13))continue
    ribbons.push({id:`trunk/ew/${j}`,kind:'trunk',axis:'ew',juncs,pts})
  }

  // N-S Saddle Pass Trunks and their shared E-W rail patches.
  for(let gRow=j0-1;gRow<=j1;gRow++){
    if(gRow*P+SHELF_V-AXIS_REACH-10>vMax||(gRow+1)*P+SHELF_V+AXIS_REACH+10<vMin)continue
    for(let kk=k0;kk<=k1;kk++){
      if(!passOpen(root,kk,gRow))continue
      const fromU=departureU(root,kk,gRow), us=gapSaddleU(root,kk,gRow)
      if(Math.max(fromU,us)+PASS_REACH+6<uMin||Math.min(fromU,us)-PASS_REACH-6>uMax)continue
      const riverV=valleyAxisV(root,gRow+1,us)
      const vLo=valleyAxisV(root,gRow,fromU)+SHELF_V, vHi=riverV+SHELF_V
      if(vLo-12>vMax||vHi+12<vMin)continue
      const atMouth=u=>u+6>=uMin&&u-6<=uMax
      const parentRail=(rowJ,u,side)=>{
        const row=ewRow(rowJ)
        // A tile on a bend may be far from the EW ribbon's streamed knots.
        const layout=atMouth(u)?row:streetLayout(s=>streetStation(root,rowJ,s),row.juncs.filter(jn=>Math.abs(jn.u-u)<12))
        return junctionRail(layout.station,layout.knots,{u,hw:PASS_HALF_W,side})
      }
      const railLo=parentRail(gRow,fromU,1), railHi=parentRail(gRow+1,us,-1)

      const vStopLo=Math.max(...railLo.map(p=>p.v))+1.8
      const vStopHi=Math.min(...railHi.map(p=>p.v))-1.8
      // End land segments at EXACT bridge approach endpoints br.v0 / br.v1 -> ZERO abutment overlap!
      const br0=riverV-BRIDGE_REACH
      const br1=riverV+BRIDGE_REACH

      const nsYAt=v=>passYAt(root,kk,gRow,fromU,us,vLo,vHi,v)

      // Emit exact shared-rail junction patches at BOTH ends!
      if(atMouth(fromU)&&vStopLo>=vMin-12&&Math.min(...railLo.map(p=>p.v))<=vMax+12){
        junctions.push({kind:'trunk',rail:railLo,stopL:{u:fromU-PASS_HALF_W,v:vStopLo,y:nsYAt(vStopLo)},stopR:{u:fromU+PASS_HALF_W,v:vStopLo,y:nsYAt(vStopLo)}})
      }
      if(atMouth(us)&&Math.max(...railHi.map(p=>p.v))>=vMin-12&&vStopHi<=vMax+12){
        junctions.push({kind:'trunk',rail:railHi,stopL:{u:us-PASS_HALF_W,v:vStopHi,y:nsYAt(vStopHi)},stopR:{u:us+PASS_HALF_W,v:vStopHi,y:nsYAt(vStopHi)}})
      }

      for(const [segId,segA,segB] of [['north',vStopLo,br0],['south',br1,vStopHi]]){
        const vs=globalStations(segA,segB,STEP,vMin-12,vMax+12)
        if(vs.length<2)continue
        const point=v=>{
          const {u,du}=passStation(root,kk,gRow,v)
          const inv=1/Math.hypot(1,du)
          return {u,v,nx:inv,nv:-du*inv,halfW:PASS_HALF_W,isUrban:false}
        }
        let a=point(vs[0])
        const pts=[a]
        for(let i=1;i<vs.length;i++){
          const b=point(vs[i]), m=point((a.v+b.v)/2)
          // Retain the 6 m lattice on broad chords. Bisect where it would
          // move a rail far enough from the query centerline to matter.
          const chordOffset=Math.abs(m.u-(a.u+b.u)/2)*m.nx
          if(chordOffset>.1)pts.push(m)
          pts.push(b)
          a=b
        }
        if(pts.every(p=>p.u+6<uMin)||pts.every(p=>p.u-6>uMax))continue
        for(const p of pts)p.y=nsYAt(p.v)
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
        if(v+VALLEY_PAD<vMin||v-VALLEY_PAD>vMax)continue
        const pts=globalStations(street.start,street.end,STEP,uMin-14,uMax+14,street.knots)
          .map(street.station)
        if(pts.length>=2)ribbons.push({
          id:street.id,kind:'lane',axis:'back',offsetV:street.v,juncs:street.juncs,pts,
        })
      }
      for(const cross of crossings){
        const {u,endU,halfW,vLo,vHi,railLo,railHi,sections}=cross
        if(Math.max(u,endU)+halfW+SIDEWALK_W<uMin||Math.min(u,endU)-halfW-SIDEWALK_W>uMax)continue
        if(crossesBounds(railLo,vLo,vMin,vMax))junctions.push(cross.lowerMouth)
        if(crossesBounds(railHi,vHi,vMin,vMax))junctions.push(cross.upperMouth)
        for(const section of sections){
          const step=endU===u?STEP:STEP/2
          const pts=globalStations(section.a,section.b,step,vMin-12,vMax+12).map(v=>{
            const {u,du}=crossStation(cross,v)
            // Square the cut, not the centreline. Prevent near-end lattice
            // stations from folding back across the junction stop rail.
            const skew=du*Math.min(1,(v-section.a)/4,(section.b-v)/4)
            const inv=1/Math.hypot(1,skew)
            return {u,v,y:sectionY(section,v),nx:inv,nv:-skew*inv,halfW,isUrban:true}
          })
          if(pts.length>=2)ribbons.push({id:section.id,kind:'lane',axis:'cross',pts,cross})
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

function crossSample(cross,U,V,best,streets){
  const {u,endU,halfW,vLo,vHi,yLo,yHi,span,sections}=cross
  if(V<vLo-ROAD_QUERY_PAD||V>vHi+ROAD_QUERY_PAD||
    U<Math.min(u,endU)-ROAD_QUERY_PAD||U>Math.max(u,endU)+ROAD_QUERY_PAD)return null
  const p=crossStation(cross,V)
  const lateral=Math.abs(U-p.u)
  if(span&&V>=span.v0&&V<=span.v1){
    if(lateral>=BRIDGE_SHOULDER)return null
    return {
      kind:'bridge',dist:lateral,halfW,shoulderW:BRIDGE_SHOULDER,
      roadY:bridgeProfileY(span.stageY,Math.abs(V-span.axisV)),blendT:lateral<=halfW?1:0,
      tangent:[0,1],isBridge:true,isUrban:true,id:span.id,
    }
  }
  if(lateral>=(halfW+6)*Math.hypot(1,p.du))return null
  const section=span&&V>span.v1?sections[1]:sections[0]
  if(V>=vLo&&V<=vHi){
    let v=V,q=p
    for(let i=0;i<3&&q.du!==0;i++){
      v+=(q.du*(U-q.u)+V-v)/(1+q.du*q.du)
      q=crossStation(cross,v)
    }
    const inv=1/Math.hypot(1,q.du)
    return laneSample(section.id,Math.hypot(U-q.u,V-v),halfW,sectionY(section,v),[q.du*inv,inv])
  }
  const atLower=V<vLo
  const rail=railAtU(atLower?cross.railLo:cross.railHi,U)
  const stopV=atLower?vLo:vHi, stopY=atLower?yLo:yHi
  const overshoot=atLower?rail.v-V:V-rail.v
  // At a mouth the actual edge is the chord between two rail stations.
  // When the curve lies inside that chord use the rendered edge, otherwise
  // an analytic projection can leave a thin gap just inside the parent.
  if(overshoot>0&&lateral<=halfW&&best.dist>best.halfW){
    const parent=streets.get(atLower?cross.from:cross.to)
    if(best.id===parent.id&&overshoot<parent.halfW)
      return {...best,dist:parent.halfW-overshoot*best.tangent[0],roadY:rail.y,blendT:1}
  }
  const dist=overshoot>0?Math.max(lateral,halfW+overshoot):lateral
  const y=mix(rail.y,stopY,Math.max(0,(V-rail.v)/(stopV-rail.v)))
  return laneSample(section.id,dist,halfW,y,[0,1])
}

// Query roadbed and carriageway from the same plan as the streamed ribbons.
export function roadAt(root,U,V){
  const ws=watershedAt(root,U,V)
  const j=ws.j

  let best={kind:'none',dist:Infinity,halfW:0,shoulderW:0,roadY:0,blendT:0,tangent:[1,0],isBridge:false,isUrban:false,id:null}
  const consider=cand=>{
    const onRoad=cand.dist<=cand.halfW, bestOnRoad=best.dist<=best.halfW
    if(!onRoad&&cand.blendT<=0&&!(cand.isBridge&&cand.dist<cand.shoulderW))return
    if(onRoad!==bestOnRoad?onRoad:cand.dist<best.dist)best=cand
  }

  if(Math.abs(ws.v-SHELF_V)<62&&Math.abs(V-streetV(root,j,U))<28){
    let u=U,frame=streetFrame(root,j,u)
    for(let i=0;i<3;i++){
      u+=((U-u)*frame.tx+(V-frame.v)*frame.tz)*frame.tx
      frame=streetFrame(root,j,u)
    }
    const {nx,nv}=frame
    const {halfW,isUrban}=trunkStyle(root,j,u)
    const dist=Math.hypot(U-u,V-frame.v)
    consider({
      kind:'trunk',dist,halfW,shoulderW:halfW+6.4,roadY:trunkShelfY(root,j,u),
      blendT:smooth(1-(dist-halfW-2.8)/3.6),
      tangent:[nv,-nx],isBridge:false,isUrban,id:`trunk/ew/${j}`,
    })
  }

  // A centerline stays within its rounded county, but its shoulder can
  // cross the address boundary. Project onto the same line as the rails.
  // Valley floors and bridge banks retain their local grading.
  const passReach=ws.d>passDaylightStart(ws)?PASS_CUT_REACH:PASS_SHOULDER
  const firstPass=Math.round((U-passReach)/P), lastPass=Math.round((U+passReach)/P)
  const firstGap=Math.ceil((V-SHELF_V-AXIS_REACH-8)/P)-1
  const lastGap=Math.floor((V-SHELF_V+AXIS_REACH+8)/P)
  for(let k=firstPass;k<=lastPass;k++)for(let gRow=firstGap;gRow<=lastGap;gRow++){
    const fromU=departureU(root,k,gRow), us=gapSaddleU(root,k,gRow)
    if(U<Math.min(fromU,us)-PASS_REACH-passReach||U>Math.max(fromU,us)+PASS_REACH+passReach)continue
    if(!passOpen(root,k,gRow))continue
    const vLo=valleyAxisV(root,gRow,fromU)+SHELF_V
    const vHi=valleyAxisV(root,gRow+1,us)+SHELF_V
    if(V<vLo-8||V>vHi+8)continue
    let v=V, station=passStation(root,k,gRow,v)
    if(Math.abs(U-station.u)>passReach*PASS_QUERY_FACTOR)continue
    for(let i=0;i<8;i++){
      const {u,du}=station
      const error=du*(U-u)-(v-V)
      if(Math.abs(error)<1e-5)break
      let rate=1+du*du
      if(passReach>PASS_SHOULDER&&Math.abs(U-u)>PASS_SHOULDER){
        const curvature=passStation(root,k,gRow,v+.5).du-passStation(root,k,gRow,v-.5).du
        rate=Math.max(.25*rate,rate-(U-u)*curvature)
      }
      const dv=error/rate
      if(Math.abs(dv)<1e-5)break
      v=Math.max(V-passReach,Math.min(v+dv,V+passReach))
      station=passStation(root,k,gRow,v)
    }
    const dNS=Math.hypot(U-station.u,V-v)
    if(dNS>=passReach)continue
    const isBridge=Math.abs(v-vHi+SHELF_V)<=BRIDGE_HALF
    const endFade=smooth((V-vLo+7.6)/3.6)*smooth((vHi-V+7.6)/3.6)
    const y=passYAt(root,k,gRow,fromU,us,vLo,vHi,v)
    const standard=smooth((PASS_SHOULDER-dNS)/(PASS_SHOULDER-PASS_SUBGRADE))
    const daylight=dNS>PASS_SUBGRADE&&passReach>PASS_SHOULDER&&best.kind==='none'?passDaylightArea(root,U,ws):0
    const latBlend=isBridge?(dNS<=PASS_HALF_W?1:0):passDaylightBlend(root,U,V,station,v,dNS,y,standard,daylight)
    const shoulder=isBridge?BRIDGE_SHOULDER:dNS<PASS_SHOULDER?PASS_SHOULDER:passReach
    const inv=1/Math.hypot(1,station.du)
    consider({
      kind:isBridge?'bridge':'trunk',
      dist:dNS,halfW:PASS_HALF_W,shoulderW:shoulder,
      roadY:y,blendT:latBlend*endFade,
      tangent:[station.du*inv,inv],isBridge,isUrban:false,
      id:`trunk/ns/${k}/${gRow}`,
    })
  }

  if(ws.v>=MIN_URBAN_V-ROAD_QUERY_PAD&&ws.v<=MAX_URBAN_V+ROAD_QUERY_PAD){
    const kk=Math.round(U/P)
    const plan=townPlan(root,kk,j)
    if(townIntersectsU(plan,U,U)){
      if(ws.d<MIN_BANK_V-ROAD_QUERY_PAD&&!plan.crossings.some(c=>c.bridge&&Math.abs(U-c.u)<BRIDGE_SHOULDER))return best
      const roads=urbanRoads(root,kk,j,plan)
      for(const street of roads.streets.values()){
        if(street.main||Math.abs(ws.v-street.v)>=ROAD_QUERY_PAD+16)continue
        const {nx,nv,v}=streetFrame(root,j,U,street.v)
        const dv=V-v
        const u=U-nx*dv*nv
        const outside=Math.max(street.start-u,u-street.end)*nv
        const lateral=Math.abs(dv)*nv
        const dist=outside>0?Math.max(lateral,street.halfW+outside):lateral
        const sampleU=Math.max(street.start,Math.min(u,street.end))
        consider(laneSample(street.id,dist,street.halfW,streetYAt(root,j,sampleU,street.v),[nv,-nx]))
      }
      for(const cross of roads.crossings){
        const sample=crossSample(cross,U,V,best,roads.streets)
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
      if(!passOpen(root,kk,gRow))continue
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
    Math.abs(U-siteU(root,k,ws.j))>MAX_URBAN_BRIDGE_U_OFFSET+BRIDGE_SHOULDER)return bedY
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
    // Off-road arrival also sees the graded slope. The streamed Walker
    // uses the actual terrain triangles and already rejects steep faces.
    let passable=true
    if(rd.dist>PASS_SUBGRADE&&rd.id.startsWith('trunk/ns/')){
      const du=finishedHeightAt(root,U+1.5,V)-finishedHeightAt(root,U-1.5,V)
      const dv=finishedHeightAt(root,U,V+1.5)-finishedHeightAt(root,U,V-1.5)
      passable=Math.hypot(du,dv)<=.35*3
    }
    return {y,role:'natural',passable,base,rd}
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
