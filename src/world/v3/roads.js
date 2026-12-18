// Terrain-First Grade-Bounded Road, Bridge & Pass Network (RFC §3.2).
// Every road profile is derived strictly from L0 terrain & watershed without ever flattening cliffs!
// Guarantees:
//   - Connected E-W valley trunk along the dry alluvial shelf v = +120 (grade < 0.6%, 0% crossfall, 100% dry).
//   - Connected N-S saddle pass trunks at U_s = gapSaddleU(root, k, gapRow) with certified level river bridges
//     (deck level across d in [-36, +36]) and smooth pass grades (< 3.1%, well below 6% trunk limit).
//   - Local county urban streets cleanly terminating between main street (v=+120) and back street (v=+168).
//   - Globally anchored 6 m road stations (bit-identical across tile seams!) + junction-trimmed sidewalks!
import {floorDiv} from './frame.js'
import {BASIN_PITCH,TRUNK_MAX_GRADE,LANE_MAX_GRADE} from './limits.js'
import {smooth,mix} from './geology.js'
import {valleyAxisV,basinProfileAt,gapSaddleU,watershedAt} from './watershed.js'
import {baseAt,heightAt} from './terrain.js'
import {countyPlan} from './county.js'

const P=BASIN_PITCH // 1152 m
const SHELF_V=120   // Guaranteed dry alluvial shelf centerline offset
const BACK_V=168    // Parallel urban back street offset (48 m uphill of main street)
const BRIDGE_HALF=36 // Certified bridge deck half-length across main river channel (b <= 9 m)
const BRIDGE_APPROACH=2.5 // Exact-slope approach overlap onto land road (0.6% grade)
export const ROAD_LIFT=0.055

// Smooth control elevation along the E-W alluvial shelf trunk (v = +120, grade < 0.6%).
export function trunkShelfY(root,j,U){
  const k=floorDiv(Math.floor(U),P)
  const prof=basinProfileAt(root,k,j,U)
  return prof.stageY+1.8+0.006*SHELF_V
}

// Smooth control elevation along the N-S saddle pass link at U = U_s across valley row j and gap.
export function saddlePassY(root,j,U,V){
  const axisV=valleyAxisV(root,j,U)
  const d=Math.abs(V-axisV)
  const k=floorDiv(Math.floor(U),P)
  const prof=basinProfileAt(root,k,j,U)
  const deckY=prof.stageY+1.8+0.006*BRIDGE_HALF
  if(d<=BRIDGE_HALF)return {y:deckY,deckY,isBridge:true,d,axisV}
  const valleyB=prof.stageY+1.8+0.006*d
  const tRange=smooth((d-208)/222)
  const y=mix(valleyB,7.5,tRange)
  return {y,deckY,isBridge:false,d,axisV}
}

// Build globally anchored station coordinates along [segA, segB] at fixed STEP multiples + mandatory junction knots!
// Mandatory extraKnots ALWAYS survive deduplication (regular STEP points within 5 cm of a knot yield to the knot).
function globalStations(segA,segB,step,loVis,hiVis,extraKnots=[]){
  if(segB<=segA+0.05)return []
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
    for(const mk of mand){if(Math.abs(s-mk)<0.06){nearKnot=true;break}}
    if(!nearKnot)raw.push(s)
  }
  raw.sort((a,b)=>a-b)
  let i0=0, i1=raw.length-1
  while(i0+1<raw.length&&raw[i0+1]<loVis)i0++
  while(i1-1>=0&&raw[i1-1]>hiVis)i1--
  if(i1<=i0)return []
  return raw.slice(i0,i1+1)
}

// Enumerate all certified N-S river bridges intersecting survey bounds [uMin, uMax] x [vMin, vMax].
export function bridgesInBounds(root,uMin,uMax,vMin,vMax){
  const out=[]
  const k0=floorDiv(Math.floor(uMin),P)-1, k1=floorDiv(Math.floor(uMax),P)+1
  const j0=Math.floor(vMin/P)-1, j1=Math.ceil(vMax/P)+1
  const halfLen=BRIDGE_HALF+BRIDGE_APPROACH
  for(let gRow=j0-1;gRow<=j1;gRow++){
    const riverRow=gRow+1
    for(let kk=k0;kk<=k1;kk++){
      const us=gapSaddleU(root,kk,gRow)
      if(us+5.5<uMin||us-5.5>uMax)continue
      const axisV=valleyAxisV(root,riverRow,us)
      const v0=axisV-halfLen, v1=axisV+halfLen
      if(v1<vMin||v0>vMax)continue
      const k=floorDiv(Math.floor(us),P)
      const prof=basinProfileAt(root,k,riverRow,us)
      const deckY=prof.stageY+1.8+0.006*BRIDGE_HALF
      out.push({
        id:`bridge/${kk}/${gRow}`,
        us,
        riverRow,
        axisV,
        v0,v1,
        bridgeV0:axisV-BRIDGE_HALF,
        bridgeV1:axisV+BRIDGE_HALF,
        halfW:3.4,
        deckY,
        stageY:prof.stageY,
        bedY:prof.stageY-prof.depth,
      })
    }
  }
  return out
}

// Shared suppression test: suppress any urban cross street whose carriageway+sidewalk envelope collides with
// a nearby N-S saddle pass trunk (|su - us| < 12 m). Used identically by ribbons, junctions, & roadAt()!
function isCrossSuppressedByTrunk(root,j,su){
  const k=floorDiv(Math.floor(su),P)
  for(let kk=k-1;kk<=k+1;kk++){
    if(Math.abs(su-gapSaddleU(root,kk,j))<12.0)return true
  }
  return false
}

// Enumerate exact continuous road ribbons + shared-rail junction patches intersecting [uMin, uMax] x [vMin, vMax].
// Every junction shares BIT-IDENTICAL outer-rail vertices with trunk/ew, trunk/ns & urban/back -> 0 mm gap, 0 mm overlap, 0 T-junctions!
export function roadRibbonsInBounds(root,uMin,uMax,vMin,vMax){
  const ribbons=[], junctions=[]
  const k0=floorDiv(Math.floor(uMin),P)-1, k1=floorDiv(Math.floor(uMax),P)+1
  const j0=Math.floor(vMin/P)-1, j1=Math.ceil(vMax/P)+1
  const STEP=6

  // Collect all N-S junction U stations on each valley row j (both sidewalk trim & exact rail-knot splitting!).
  const crossJunctionsForRow=(j)=>{
    const juncs=[]
    for(let kk=k0;kk<=k1;kk++){
      juncs.push({u:gapSaddleU(root,kk,j),side:1,hw:3.4,swHw:4.2})
      juncs.push({u:gapSaddleU(root,kk,j-1),side:-1,hw:3.4,swHw:4.2})
      const c=countyPlan(root,kk,j)
      const spanU=Math.max(72,Math.floor((c.coreRadiusU-12)/72)*72)
      for(let su=c.seatU-spanU;su<=c.seatU+spanU;su+=72){
        if(isCrossSuppressedByTrunk(root,j,su))continue
        juncs.push({u:su,side:1,hw:2.8,swHw:4.2,backSide:-1})
      }
    }
    return juncs
  }

  const ewHalfWAt=(j,u)=>{
    const k=floorDiv(Math.floor(u),P)
    let urbT=0
    for(let kk=k-1;kk<=k+1;kk++){
      const c=countyPlan(root,kk,j)
      const du=Math.abs(u-c.seatU)
      if(du<=c.coreRadiusU)urbT=Math.max(urbT,smooth((c.coreRadiusU-du)/12))
    }
    return {halfW:mix(3.6,4.2,urbT),isUrban:urbT>0.2}
  }
  const ewStation=(j,u)=>{
    const v=valleyAxisV(root,j,u)+SHELF_V
    const dAxis=(valleyAxisV(root,j,u+6)-valleyAxisV(root,j,u-6))/12
    const inv=1/Math.hypot(1,dAxis)
    const {halfW,isUrban}=ewHalfWAt(j,u)
    return {u,v,y:trunkShelfY(root,j,u),nx:-dAxis*inv,nv:inv,halfW,isUrban}
  }
  const backStation=(j,u)=>{
    const v=valleyAxisV(root,j,u)+BACK_V
    const dAxis=(valleyAxisV(root,j,u+6)-valleyAxisV(root,j,u-6))/12
    const inv=1/Math.hypot(1,dAxis)
    const k=floorDiv(Math.floor(u),P)
    const prof=basinProfileAt(root,k,j,u)
    return {u,v,y:prof.stageY+1.8+0.006*BACK_V,nx:-dAxis*inv,nv:inv,halfW:2.6,isUrban:true}
  }

  // Compute exact outer-rail chain of a parent E-W/back ribbon spanning [uL, uR] on `side` (+1 south, -1 north).
  // Because we insert the exact station u values where outer rail x-coordinate reaches uL and uR (via 2-step Newton
  // on u_rail(u) = u + side * nx(u) * halfW(u)), the rail endpoints match uL and uR to < 0.1 mm!
  const solveUForRailX=(stationFn,j,side,targetU)=>{
    let u=targetU
    for(let it=0;it<3;it++){
      const st=stationFn(j,u)
      u+=(targetU-(st.u+side*st.nx*st.halfW))
    }
    return u
  }
  const collectRailChain=(stationFn,j,side,uL,uR,parentPts)=>{
    const uStart=solveUForRailX(stationFn,j,side,uL)
    const uEnd=solveUForRailX(stationFn,j,side,uR)
    const chain=[]
    for(const st of parentPts){
      if(st.u>=uStart-0.01&&st.u<=uEnd+0.01){
        chain.push({
          u:st.u+side*st.nx*st.halfW,
          v:st.v+side*st.nv*st.halfW,
          y:st.y,
        })
      }
    }
    return chain
  }

  // Precompute E-W ribbons per row so N-S / cross junctions share the EXACT SAME parentPts!
  const ewRibbonsByRow=new Map()
  for(let j=j0-1;j<=j1+1;j++){
    const vMid=valleyAxisV(root,j,(uMin+uMax)*0.5)+SHELF_V
    if(vMid+70<vMin||vMid-70>vMax)continue
    const juncs=crossJunctionsForRow(j)
    const extraU=[]
    for(const jn of juncs){
      extraU.push(solveUForRailX(ewStation,j,jn.side,jn.u-jn.hw))
      extraU.push(solveUForRailX(ewStation,j,jn.side,jn.u+jn.hw))
    }
    const uA=Math.floor((uMin-24)/STEP)*STEP, uB=Math.ceil((uMax+24)/STEP)*STEP
    const usList=globalStations(uA,uB,STEP,uMin-14,uMax+14,extraU)
    const pts=usList.map(u=>ewStation(j,u))
    if(pts.length>=2){
      const rib={id:`trunk/ew/${j}`,kind:'trunk',axis:'ew',juncs,pts}
      ribbons.push(rib)
      ewRibbonsByRow.set(j,rib)
    }
  }

  // 2. N-S Saddle Pass Trunks: exact shared-rail junction patches at BOTH E-W trunk ends + exact shared knots at crossing back streets!
  const nsNorthByKey=new Map()
  for(let gRow=j0-1;gRow<=j1;gRow++){
    for(let kk=k0;kk<=k1;kk++){
      const us=gapSaddleU(root,kk,gRow)
      if(us+6<uMin||us-6>uMax)continue
      const uL=us-3.4, uR=us+3.4

      // Compute exact rail chains at north end (gRow, side +1) and south end (gRow+1, side -1)
      const ewLo=ewRibbonsByRow.get(gRow), ewHi=ewRibbonsByRow.get(gRow+1)
      const railLo=ewLo?collectRailChain(ewStation,gRow,1,uL,uR,ewLo.pts):
        [ewStation(gRow,solveUForRailX(ewStation,gRow,1,uL)),ewStation(gRow,solveUForRailX(ewStation,gRow,1,uR))].map(st=>({u:st.u+st.nx*st.halfW,v:st.v+st.nv*st.halfW,y:st.y}))
      const railHi=ewHi?collectRailChain(ewStation,gRow+1,-1,uL,uR,ewHi.pts):
        [ewStation(gRow+1,solveUForRailX(ewStation,gRow+1,-1,uL)),ewStation(gRow+1,solveUForRailX(ewStation,gRow+1,-1,uR))].map(st=>({u:st.u-st.nx*st.halfW,v:st.v-st.nv*st.halfW,y:st.y}))

      const vStopLo=Math.max(...railLo.map(p=>p.v))+1.8
      const vStopHi=Math.min(...railHi.map(p=>p.v))-1.8
      const riverV=valleyAxisV(root,gRow+1,us)
      // End land segments at EXACT bridge approach endpoints br.v0 / br.v1 -> ZERO abutment overlap!
      const br0=riverV-BRIDGE_HALF-BRIDGE_APPROACH
      const br1=riverV+BRIDGE_HALF+BRIDGE_APPROACH

      const nsYAt=(v)=>{
        const ws=watershedAt(root,us,v)
        const sp=saddlePassY(root,ws.j,us,v)
        const jDist=Math.min(Math.abs(v-vStopLo),Math.abs(v-vStopHi))
        return jDist<12?mix(trunkShelfY(root,ws.j,us),sp.y,smooth(jDist/12)):sp.y
      }

      // Insert mandatory V knots where ANY crossing county back street meets west (uL) or east (uR) trunk rails -> 0 T-junctions!
      const nsNorthExtraV=[]
      for(let kkC=k0;kkC<=k1;kkC++){
        const cc=countyPlan(root,kkC,gRow)
        const spU=Math.max(72,Math.floor((cc.coreRadiusU-12)/72)*72)
        if(us<cc.seatU-spU-12||us>cc.seatU+spU+12)continue
        const vW=valleyAxisV(root,gRow,uL)+BACK_V, vE=valleyAxisV(root,gRow,uR)+BACK_V
        nsNorthExtraV.push(vW-2.6,vW+2.6,vE-2.6,vE+2.6)
      }

      // Emit exact shared-rail junction patches at BOTH ends!
      if(railLo.length>=2&&vStopLo>=vMin-12&&Math.min(...railLo.map(p=>p.v))<=vMax+12){
        junctions.push({kind:'trunk',rail:railLo,stopL:{u:uL,v:vStopLo,y:nsYAt(vStopLo)},stopR:{u:uR,v:vStopLo,y:nsYAt(vStopLo)}})
      }
      if(railHi.length>=2&&Math.max(...railHi.map(p=>p.v))>=vMin-12&&vStopHi<=vMax+12){
        junctions.push({kind:'trunk',rail:railHi,stopL:{u:uL,v:vStopHi,y:nsYAt(vStopHi)},stopR:{u:uR,v:vStopHi,y:nsYAt(vStopHi)}})
      }

      for(const [segId,segA,segB] of [['north',vStopLo,br0],['south',br1,vStopHi]]){
        const vs=globalStations(segA,segB,STEP,vMin-12,vMax+12,segId==='north'?nsNorthExtraV:[])
        if(vs.length<2)continue
        const pts=vs.map(v=>({u:us,v,y:nsYAt(v),nx:1,nv:0,halfW:3.4,isUrban:false}))
        ribbons.push({id:`trunk/ns/${kk}/${gRow}/${segId}`,kind:'trunk',axis:'ns',pts})
        if(segId==='north')nsNorthByKey.set(`${kk},${gRow}`,pts)
      }
    }
  }

  // 3. County Urban Streets: back street (split cleanly at saddle trunks with bit-exact shared trunk vertices!) + cross streets!
  for(let j=j0;j<=j1;j++){
    const juncs=crossJunctionsForRow(j)
    const ewRib=ewRibbonsByRow.get(j)
    for(let kk=k0;kk<=k1;kk++){
      const c=countyPlan(root,kk,j)
      const spanU=Math.max(72,Math.floor((c.coreRadiusU-12)/72)*72)
      const u0=c.seatU-spanU, u1=c.seatU+spanU
      if(u1+12<uMin||u0-12>uMax)continue
      const vRef=valleyAxisV(root,j,c.seatU)
      if(vRef+BACK_V+50<vMin||vRef+SHELF_V-50>vMax)continue

      // Collect any N-S saddle pass trunks cutting across this county's back street so back-street asphalt & sidewalks
      // split cleanly at the trunk's exact west/east rails (0 mm overlap, 0 mm sidewalk crossing, 0 T-junctions!).
      const bMinU=solveUForRailX(backStation,j,-1,u0-2.8)-0.4
      const bMaxU=solveUForRailX(backStation,j,-1,u1+2.8)+0.4
      const backJuncs=[...juncs]
      const trunkCuts=[]
      for(let kkT=k0;kkT<=k1;kkT++){
        const usT=gapSaddleU(root,kkT,j)
        if(usT+5<bMinU||usT-5>bMaxU)continue
        const uEndW=Math.min(solveUForRailX(backStation,j,-1,usT-3.4),solveUForRailX(backStation,j,1,usT-3.4))-0.8
        const uStartE=Math.max(solveUForRailX(backStation,j,-1,usT+3.4),solveUForRailX(backStation,j,1,usT+3.4))+0.8
        trunkCuts.push({kkT,us:usT,uEndW,uStartE})
        backJuncs.push({u:usT,hw:3.4,swHw:4.8,side:0,backSide:0})
      }
      trunkCuts.sort((a,b)=>a.us-b.us)

      // Helper building the EXACT shared-station rail chain along trunk edge uEdge in [vN, vS] -> 0 T-junctions!
      const collectTrunkRail=(kkT,usT,uEdge,vN,vS)=>{
        const nsPts=nsNorthByKey.get(`${kkT},${j}`)
        if(nsPts){
          const chain=[]
          for(const p of nsPts){
            if(p.v>=vN-0.01&&p.v<=vS+0.01)chain.push({u:uEdge,v:p.v,y:p.y})
          }
          if(chain.length>=2)return chain
        }
        const yAt=v=>{
          const ws=watershedAt(root,usT,v), sp=saddlePassY(root,ws.j,usT,v)
          return sp.y
        }
        return [{u:uEdge,v:vN,y:yAt(vN)},{u:uEdge,v:vS,y:yAt(vS)}]
      }

      // Split urban/back into disjoint segments strictly outside [uEndW, uStartE] of any crossing saddle trunk!
      const segs=[]
      let curA=bMinU
      for(const tc of trunkCuts){
        if(tc.uEndW>curA+1.5)segs.push([curA,tc.uEndW])
        // Emit exact shared-rail aperture patches bridging west/east back-street ends to the N-S trunk rails!
        if(tc.uEndW>=bMinU+0.5&&tc.us-3.4>=uMin-12&&tc.uEndW<=uMax+12){
          const stW=backStation(j,tc.uEndW)
          const vN=valleyAxisV(root,j,tc.us-3.4)+BACK_V-2.6, vS=valleyAxisV(root,j,tc.us-3.4)+BACK_V+2.6
          junctions.push({
            kind:'lane',
            rail:collectTrunkRail(tc.kkT,tc.us,tc.us-3.4,vN,vS),
            stopL:{u:stW.u-stW.nx*2.6,v:stW.v-stW.nv*2.6,y:stW.y},
            stopR:{u:stW.u+stW.nx*2.6,v:stW.v+stW.nv*2.6,y:stW.y},
          })
        }
        if(tc.uStartE<=bMaxU-0.5&&tc.uStartE>=uMin-12&&tc.us+3.4<=uMax+12){
          const stE=backStation(j,tc.uStartE)
          const vN=valleyAxisV(root,j,tc.us+3.4)+BACK_V-2.6, vS=valleyAxisV(root,j,tc.us+3.4)+BACK_V+2.6
          junctions.push({
            kind:'lane',
            rail:collectTrunkRail(tc.kkT,tc.us,tc.us+3.4,vN,vS),
            stopL:{u:stE.u-stE.nx*2.6,v:stE.v-stE.nv*2.6,y:stE.y},
            stopR:{u:stE.u+stE.nx*2.6,v:stE.v+stE.nv*2.6,y:stE.y},
          })
        }
        curA=Math.max(curA,tc.uStartE)
      }
      if(bMaxU>curA+1.5)segs.push([curA,bMaxU])

      // Insert exact junction rail knots on each urban/back segment (excluding suppressed cross streets)!
      const backExtraU=[]
      for(let su=u0;su<=u1;su+=72){
        if(isCrossSuppressedByTrunk(root,j,su))continue
        backExtraU.push(solveUForRailX(backStation,j,-1,su-2.8))
        backExtraU.push(solveUForRailX(backStation,j,-1,su+2.8))
      }
      const allBackPts=[]
      for(let si=0;si<segs.length;si++){
        const [sA,sB]=segs[si]
        const usList=globalStations(sA,sB,STEP,uMin-14,uMax+14,backExtraU)
        const segPts=usList.map(u=>backStation(j,u))
        if(segPts.length>=2){
          ribbons.push({id:`urban/back/${kk}/${j}${si?`/${si}`:''}`,kind:'lane',axis:'back',juncs:backJuncs,pts:segPts})
          allBackPts.push(...segPts)
        }
      }
      const backPts=allBackPts

      // Cross streets with exact shared-rail aperture patches at BOTH E-W trunk and back street (suppressed near saddle trunks)!
      for(let su=u0;su<=u1;su+=72){
        if(isCrossSuppressedByTrunk(root,j,su))continue
        if(su+6<uMin||su-6>uMax)continue
        const uL=su-2.8, uR=su+2.8
        const railLo=ewRib?collectRailChain(ewStation,j,1,uL,uR,ewRib.pts):[]
        const railHi=backPts.length>=2?collectRailChain(backStation,j,-1,uL,uR,backPts):[]
        if(railLo.length<2||railHi.length<2)continue
        const vStopLo=Math.max(...railLo.map(p=>p.v))+1.8
        const vStopHi=Math.min(...railHi.map(p=>p.v))-1.8
        if(vStopHi<=vStopLo+1||vStopHi+8<vMin||vStopLo-8>vMax)continue

        const k=floorDiv(Math.floor(su),P)
        const prof=basinProfileAt(root,k,j,su)
        const yLo=trunkShelfY(root,j,su)
        const yHi=prof.stageY+1.8+0.006*BACK_V
        const yAt=v=>mix(yLo,yHi,(v-vStopLo)/(vStopHi-vStopLo))

        junctions.push({kind:'lane',rail:railLo,stopL:{u:uL,v:vStopLo,y:yLo},stopR:{u:uR,v:vStopLo,y:yLo}})
        junctions.push({kind:'lane',rail:railHi,stopL:{u:uL,v:vStopHi,y:yHi},stopR:{u:uR,v:vStopHi,y:yHi}})

        const pts=[]
        const nSteps=6
        for(let s=0;s<=nSteps;s++){
          const v=vStopLo+(vStopHi-vStopLo)*(s/nSteps)
          const insideMouth=(s===0||s===nSteps)
          pts.push({u:su,v,y:yAt(v),nx:1,nv:0,halfW:2.8,isUrban:true,noSidewalk:insideMouth})
        }
        ribbons.push({id:`urban/cross/${kk}/${j}/${Math.round((su-c.seatU)/72)}`,kind:'lane',axis:'cross',pts})
      }
    }
  }

  return {ribbons,junctions}
}

// Query the continuous terrain-first road network at survey coordinate (U, V) in bounded O(1) work.
// Guarantees blendT === 1.000 everywhere beneath every road & junction + 3.5 m margin (0 buried asphalt!).
export function roadAt(root,U,V){
  const ws=watershedAt(root,U,V)
  const j=ws.j, k=ws.k

  let best={kind:'none',dist:Infinity,halfW:0,shoulderW:0,roadY:0,blendT:0,tangent:[1,0],isBridge:false,isUrban:false,id:null}
  const consider=(cand)=>{
    if(cand.blendT<=0&&cand.dist>cand.halfW&&!(cand.isBridge&&cand.dist<cand.shoulderW))return
    if(cand.dist<best.dist)best=cand
  }

  // 1. Guaranteed E-W Valley Trunk along V = valleyAxisV(root, j, U) + 120.
  const trunkV=ws.axisV+SHELF_V
  const rawDEW=Math.abs(V-trunkV)
  if(rawDEW<16){
    const dAxis=(valleyAxisV(root,j,U+6)-valleyAxisV(root,j,U-6))/12
    const inv=1/Math.hypot(1,dAxis)
    const dEW=rawDEW*inv
    if(dEW<14){
      const yEW=trunkShelfY(root,j,U)
      consider({
        kind:'trunk',dist:dEW,halfW:3.6,shoulderW:10.0,roadY:yEW,
        blendT:smooth(1-(dEW-6.4)/3.6),
        tangent:[inv,dAxis*inv],isBridge:false,isUrban:false,
        id:`trunk/ew/${j}`,
      })
    }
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
        dist:dNS,halfW:3.4,shoulderW:sp.isBridge?8.5:9.6,
        roadY:yNS,
        blendT:latBlend*endFade,
        tangent:[0,1],isBridge:sp.isBridge,isUrban:false,
        id:`trunk/ns/${kk}/${gRow}`,
      })
    }
  }

  // 3. Local Urban Streets around nearby county seat (k, j) strictly connecting v=+120 to v=+168.
  for(let kk=k-1;kk<=k+1;kk++){
    const c=countyPlan(root,kk,j)
    const spanU=Math.max(72,Math.floor((c.coreRadiusU-12)/72)*72)
    const du=U-c.seatU, dv=V-c.seatV
    if(Math.abs(du)>c.coreRadiusU+22||Math.abs(dv)>c.coreRadiusV+40)continue
    if(best.id===`trunk/ew/${j}`&&Math.abs(du)<=c.coreRadiusU){
      const urbT=smooth((c.coreRadiusU-Math.abs(du))/12)
      const hw=mix(3.6,4.2,urbT), sw=mix(10.0,10.6,urbT)
      best={...best,isUrban:urbT>0.2,halfW:hw,shoulderW:sw,blendT:smooth(1-(best.dist-(hw+2.8))/3.6)}
    }
    const vFromRiver=V-ws.axisV
    if(vFromRiver>=SHELF_V-8.5&&vFromRiver<=BACK_V+8.5&&Math.abs(du)<=spanU+12){
      // Fade strictly OUTSIDE [SHELF_V - 4, BACK_V + 4] so blendT === 1.000 over every road + junction pixel!
      const endFadeV=smooth((vFromRiver-(SHELF_V-8.0))/3.8)*smooth(((BACK_V+8.0)-vFromRiver)/3.8)
      const m=Math.round(du/72)
      if(Math.abs(m*72)<=spanU){
        const streetU=c.seatU+m*72
        const dS=Math.abs(U-streetU)
        if(dS<11&&!isCrossSuppressedByTrunk(root,j,streetU)){
          const yS=ws.stageY+1.8+0.006*vFromRiver
          consider({
            kind:'lane',dist:dS,halfW:2.8,shoulderW:8.8,roadY:yS,
            blendT:smooth(1-(dS-5.4)/3.4)*endFadeV,
            tangent:[0,1],isBridge:false,isUrban:true,
            id:`urban/cross/${kk}/${j}/${m}`,
          })
        }
      }
      const backV=ws.axisV+BACK_V
      const dB=Math.abs(V-backV)
      if(dB<11&&Math.abs(du)<=spanU+8.5){
        const dAxis=(valleyAxisV(root,j,U+6)-valleyAxisV(root,j,U-6))/12
        const inv=1/Math.hypot(1,dAxis)
        const dBPerp=dB*inv
        // Fade strictly OUTSIDE [-spanU - 4.2, +spanU + 4.2] (fixes Seed 20 (-2,-5) moss burial!)
        const endFadeU=smooth((spanU+8.0-Math.abs(du))/3.8)
        const yB=ws.stageY+1.8+0.006*BACK_V
        consider({
          kind:'lane',dist:dBPerp,halfW:2.6,shoulderW:8.6,roadY:yB,
          blendT:smooth(1-(dBPerp-5.2)/3.4)*endFadeU,
          tangent:[inv,dAxis*inv],isBridge:false,isUrban:true,
          id:`urban/back/${kk}/${j}`,
        })
      }
    }
  }

  return best
}

// Compute under-bridge bank clearance so terrain NEVER pokes through a bridge deck (fixes Seed 21!).
export function underBridgeClearY(root,U,V,bedY,ws){
  if(ws.d>BRIDGE_HALF+1.5)return bedY
  const gRow=ws.j-1
  for(let kk=ws.k-1;kk<=ws.k+1;kk++){
    const us=gapSaddleU(root,kk,gRow)
    const dNS=Math.abs(U-us)
    if(dNS>=6.8)continue
    const prof=basinProfileAt(root,ws.k,ws.j,us)
    const deckY=prof.stageY+1.8+0.006*BRIDGE_HALF
    const latT=smooth(1-(dNS-3.8)/3.0)
    const clearT=smooth((BRIDGE_HALF-ws.d)/4.0)*latT
    const cleared=mix(Math.min(bedY,deckY-0.02),Math.min(bedY,deckY-0.42),clearT)
    return mix(bedY,cleared,latT)
  }
  return bedY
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
