// Phase 1 Four-Tile Shared-Contract Developer Fixture (RFC §7 Phase 1).
// Spans display tiles (0,0), (1,0), (0,1), (1,1) => [0, 72] x [0, 72] m in exact ticks (Q=1024/m).
// Exercises simultaneously:
//   1. Exact 8.0 m -> 9.5 m stair (N=9 risers, 170-171 ticks each) split right across tile seam z=36!
//   2. Descending 11.2 m -> 9.5 m courtyard stair cutting cleanly through upper yard & curb (731 counterexample)!
//   3. Continuous skewed road (x = 28 + 0.20*z, width 6 m) sloping smoothly 8.0 m -> 10.88 m across the 4-tile junction!
//   4. Stepped retaining walls beside both openings with continuous safety barriers (zero under-clip!).
//   5. Exact disjoint planar ground partition whose union equals [0, 72] x [0, 72] with 0.000 mm seam error!
import {Q,TILE_TICKS} from './limits.js'
import {world} from './seed.js'
import {baseAt} from './terrain.js'
import {toQ,createFrame} from './frame.js'
import {buildStairGeometry,buildApronGeometry} from './transitions.js'
import {solveBorder} from './borders.js'
import {triangulatePolyWithHoles3D,triangulateConvex3D,liftPoly} from './surface.js'
import {clipTriToTile,clipWallToTile,clipCapToTile,clipBarrierToTile} from './clip.js'
import {emitGroundTile} from './emit/ground.js'

const T=TILE_TICKS // 36864 ticks (36 m)
const W2=2*T       // 73728 ticks (72 m)

// Build the complete deterministic 4-tile ground plan anchored to L0 baseAt(world(731), ...).
export function buildPhase1FixturePlan(seed=731,westDir=[0,1]){
  const root=world(seed)
  // Sample L0 continuous terrain at a dry foothill bench to anchor the fixture's base elevation datum!
  const l0Sample=baseAt(root,120,240)
  const datumOffsetQ=toQ(Math.round((l0Sample.bedY-8.0)*4)/4)
  const faces=[] // {role, passable, tri:[[xQ,yQ,zQ]x3]}
  const walls=[]
  const barriers=[]

  // Preserve the exact 1.5 m worked stair rise (8.0 -> 9.5 m relative, anchored to L0 datum!)
  const yLo=toQ(8.0)+datumOffsetQ
  const yMid=toQ(9.5)+datumOffsetQ
  const yHi=toQ(11.2)+datumOffsetQ

  // Region A: Skewed continuous sloped road corridor matching exact vertices on BOTH sides:
  //   - North half [0, 36]: single quad matching westNorthShoulder & eastRoadNorth.
  //   - South half [36, 72]: clean fan from (roadX0(36), 36) to east knots [36, 38, 48, 72] & (roadX0(72), 72)
  //     -> ONE unsplit west edge [36, 72] + THREE exact east edges [36,38], [38,48], [48,72] -> ZERO T-junctions!
  const roadX0=zQ=>toQ(33-3.0)+Math.round(0.125*(zQ-T))
  const roadX1=zQ=>toQ(33+3.0)+Math.round(0.125*(zQ-T))
  const roadYQ=zQ=>yLo+Math.round(0.035*zQ)
  const zAp0=toQ(38.0), zAp1=toQ(48.0)
  const northRoad=[[roadX0(0),0],[roadX1(0),0],[roadX1(T),T],[roadX0(T),T]]
  for(const tri of triangulateConvex3D(liftPoly(northRoad,(_,zQ)=>roadYQ(zQ)))){
    faces.push({role:'road',passable:true,tri})
  }
  const rP=zQ=>[roadX0(zQ),roadYQ(zQ),zQ], rE=zQ=>[roadX1(zQ),roadYQ(zQ),zQ]
  const southRoadFans=[
    [rP(T),rE(zAp0),rE(T)],
    [rP(T),rE(zAp1),rE(zAp0)],
    [rP(T),rE(W2),rE(zAp1)],
    [rP(T),rP(W2),rE(W2)],
  ]
  for(const tri of southRoadFans)faces.push({role:'road',passable:true,tri})

  // Region B: West side split at z = 36 m into West-North (yLo) and West-South (yMid),
  // joined by the exact 1.5 m worked staircase (N=9 rises, straddling z=36!).
  // Uses ONE unified exact triangulation path (triangulatePolyWithHoles3D + exact rational clipTriToTile)
  // so BOTH axis-aligned and arbitrary rotated stairs conserve 0n BigInt area across tile borders!
  const [wfx,wfz]=westDir
  const stairWest=buildStairGeometry({
    id:'fixture/stair-west-1.5m',
    oxQ:toQ(14.0)-Math.round(wfx*toQ(2.6)),
    ozQ:T-Math.round(wfz*toQ(2.6)),
    fx:wfx,fz:wfz,
    halfWidthQ:toQ(1.4),
    loQ:yLo,hiQ:yMid,runQ:toQ(5.2),
    adjLeftYQ:yMid,adjRightYQ:yMid,
  })
  if(!stairWest.ok)throw Error('West stair failed: '+stairWest.reason)
  for(const f of stairWest.faces){
    for(const tri of triangulateConvex3D(f.quad))faces.push({role:f.role,passable:true,tri})
  }
  walls.push(...stairWest.walls)
  barriers.push(...stairWest.barriers)

  const xWestSplit=toQ(24.0)
  const westCoreFull=[[0,0],[xWestSplit,0],[xWestSplit,W2],[0,W2]]
  const westCoreTris=triangulatePolyWithHoles3D(westCoreFull,[stairWest.boundaryPoly],()=>yLo)
  const northBox={x0:0,x1:xWestSplit,z0:0,z1:T}
  const southBox={x0:0,x1:xWestSplit,z0:T,z1:W2}
  for(const tri of westCoreTris){
    for(const ct of clipTriToTile(tri,northBox)){
      faces.push({role:'terrace',passable:true,tri:ct.map(([x,,z])=>[x,yLo,z])})
    }
    for(const ct of clipTriToTile(tri,southBox)){
      faces.push({role:'yard',passable:true,tri:ct.map(([x,,z])=>[x,yMid,z])})
    }
  }
  // West shoulders match the single west road edges [0, T] and [T, W2] (ZERO T-junctions & 0n rotated stair area!).
  const westNorthShoulder=[[xWestSplit,0],[roadX0(0),0],[roadX0(T),T],[xWestSplit,T]]
  const westSouthShoulder=[[xWestSplit,T],[roadX0(T),T],[roadX0(W2),W2],[xWestSplit,W2]]
  for(const tri of triangulateConvex3D(liftPoly(westNorthShoulder,()=>yLo)))faces.push({role:'terrace',passable:true,tri})
  for(const tri of triangulateConvex3D(liftPoly(westSouthShoulder,()=>yMid)))faces.push({role:'yard',passable:true,tri})

  // Derive exact opening span [s0Q, s1Q] along z = T directly from stairWest.boundaryPoly's intersection with z = T!
  let openMinX=Infinity, openMaxX=-Infinity
  const bp=stairWest.boundaryPoly
  for(let k=0;k<bp.length;k++){
    const a=bp[k], b=bp[(k+1)%bp.length]
    if((a[1]<=T&&b[1]>=T)||(b[1]<=T&&a[1]>=T)){
      if(a[1]===b[1]){openMinX=Math.min(openMinX,a[0],b[0]);openMaxX=Math.max(openMaxX,a[0],b[0])}
      else{
        const xHit=a[0]+Math.round((b[0]-a[0])*(T-a[1])/(b[1]-a[1]))
        openMinX=Math.min(openMinX,xHit); openMaxX=Math.max(openMaxX,xHit)
      }
    }
  }
  // Include cheek-wall clearance on rotated entries so wall caps never intrude into the rotated stairwell!
  const rotClear=wfx===0?0:toQ(0.22)
  const bWestSplit=solveBorder({
    id:'fixture/border-west-z36',
    a:[0,T],b:[roadX0(T),T],
    profileA:[{sQ:0,yQ:yLo},{sQ:roadX0(T),yQ:yLo}],
    profileB:[{sQ:0,yQ:yMid},{sQ:roadX0(T),yQ:yMid}],
    openings:[{id:'westStair',s0Q:Math.max(0,openMinX-rotClear),s1Q:Math.min(roadX0(T),openMaxX+rotClear),certified:true}],
  })
  walls.push(...bWestSplit.walls)
  barriers.push(...bWestSplit.barriers)

  const lenWN=Math.round(Math.hypot(roadX0(T)-roadX0(0),T))
  const bRoadWN=solveBorder({
    id:'fixture/border-road-wn',
    a:[roadX0(0),0],b:[roadX0(T),T],
    profileA:[{sQ:0,yQ:yLo},{sQ:lenWN,yQ:yLo}],
    profileB:[{sQ:0,yQ:roadYQ(0)},{sQ:lenWN,yQ:roadYQ(T)}],
  })
  walls.push(...bRoadWN.walls)
  barriers.push(...bRoadWN.barriers)

  const lenWS=Math.round(Math.hypot(roadX0(W2)-roadX0(T),T))
  const bRoadWS=solveBorder({
    id:'fixture/border-road-ws',
    a:[roadX0(T),T],b:[roadX0(W2),W2],
    profileA:[{sQ:0,yQ:yMid},{sQ:lenWS,yQ:yMid}],
    profileB:[{sQ:0,yQ:roadYQ(T)},{sQ:lenWS,yQ:roadYQ(W2)}],
  })
  walls.push(...bRoadWS.walls)
  barriers.push(...bRoadWS.barriers)

  // Region C: East side split into East Apron (yMid) and East Upper Courtyard (yHi),
  // joined by the 11-rise descending courtyard staircase (with intermediate landing!) at z=44 m,
  // AND joined to the skewed road across z in [38, 48] m by a CERTIFIED sloped apron (zero step jump!).
  const xSplitE=toQ(48.0)
  const stairEast=buildStairGeometry({
    id:'fixture/stair-east-1.7m',
    oxQ:toQ(46.8),ozQ:toQ(44.0),
    fx:1,fz:0,
    halfWidthQ:toQ(1.4),
    loQ:yMid,hiQ:yHi,runQ:toQ(6.8),
    adjLeftYQ:yHi,adjRightYQ:yHi,
  })
  if(!stairEast.ok)throw Error('East stair failed: '+stairEast.reason)
  // Split stairEast faces cleanly across x = xSplitE (48 m) so landing edges share exact vertices with
  // the adjoining sidewalk/yard split at x = 48 m (ZERO T-junctions even under full XYZ vertex checking!).
  const eastLClip={x0:0,x1:xSplitE,z0:0,z1:W2}, eastRClip={x0:xSplitE,x1:W2,z0:0,z1:W2}
  for(const f of stairEast.faces){
    for(const tri of triangulateConvex3D(f.quad)){
      for(const ct of clipTriToTile(tri,eastLClip))faces.push({role:f.role,passable:true,tri:ct})
      for(const ct of clipTriToTile(tri,eastRClip))faces.push({role:f.role,passable:true,tri:ct})
    }
  }
  walls.push(...stairEast.walls)
  barriers.push(...stairEast.barriers)

  // Certified sloped apron bridging skewed road [roadX1(z), xEastRoadPad] cleanly over z in [38, 48] m!
  const xEastRoadPad=toQ(44.0)
  const eastApronTransition=buildApronGeometry({
    id:'fixture/apron-east-road',
    a0:[roadX1(zAp0),zAp0],a1:[roadX1(zAp1),zAp1],
    b0:[xEastRoadPad,zAp0],b1:[xEastRoadPad,zAp1],
    yA0:roadYQ(zAp0),yA1:roadYQ(zAp1),
    yB0:yMid,yB1:yMid,
  })
  if(!eastApronTransition.ok)throw Error('East road apron failed: '+eastApronTransition.reason)
  for(const f of eastApronTransition.faces){
    for(const tri of triangulateConvex3D(f.quad))faces.push({role:f.role,passable:true,tri})
  }
  walls.push(...eastApronTransition.walls)
  barriers.push(...eastApronTransition.barriers)

  // Partition eastRoadShoulder cleanly at [0, T, zAp0, zAp1, W2] (matching road bands with ZERO T-junctions!),
  // and carve stairEast out of the combined [44, 72] x [0, 72] domain via exact triangulatePolyWithHoles3D!
  for(const [za,zb] of [[0,T],[T,zAp0],[zAp1,W2]]){
    const sh=[[roadX1(za),za],[xEastRoadPad,za],[xEastRoadPad,zb],[roadX1(zb),zb]]
    for(const tri of triangulateConvex3D(liftPoly(sh,()=>yMid))){
      faces.push({role:'sidewalk',passable:true,tri})
    }
  }
  // Split [44, 72] into z-bands [0, T] (north) and [T, zAp0] + [zAp0, zAp1] (contains stairEast!) + [zAp1, W2]
  // so EVERY vertex at z=T, zAp0, zAp1 along x=44 m matches eastRoadShoulder with ZERO T-junctions!
  const eastLeftBand=(za,zb)=>{
    const p=[[xEastRoadPad,za],[xSplitE,za],[xSplitE,zb],[xEastRoadPad,zb]]
    for(const tri of triangulateConvex3D(liftPoly(p,()=>yMid)))faces.push({role:'sidewalk',passable:true,tri})
  }
  const eastRightBand=(za,zb)=>{
    const p=[[xSplitE,za],[W2,za],[W2,zb],[xSplitE,zb]]
    for(const tri of triangulateConvex3D(liftPoly(p,()=>yHi)))faces.push({role:'yard',passable:true,tri})
  }
  eastLeftBand(0,T); eastRightBand(0,T)
  eastLeftBand(T,zAp0); eastRightBand(T,zAp0)
  eastLeftBand(zAp1,W2); eastRightBand(zAp1,W2)
  // Middle band [44, 72] x [38, 48] contains stairEast strictly inside -> exact triangulatePolyWithHoles3D + rational clip at x=48!
  const eastMidFull=[[xEastRoadPad,zAp0],[W2,zAp0],[W2,zAp1],[xEastRoadPad,zAp1]]
  const eastMidTris=triangulatePolyWithHoles3D(eastMidFull,[stairEast.boundaryPoly],()=>yMid)
  const eastLBox={x0:xEastRoadPad,x1:xSplitE,z0:zAp0,z1:zAp1}
  const eastRBox={x0:xSplitE,x1:W2,z0:zAp0,z1:zAp1}
  for(const tri of eastMidTris){
    for(const ct of clipTriToTile(tri,eastLBox))faces.push({role:'sidewalk',passable:true,tri:ct.map(([x,,z])=>[x,yMid,z])})
    for(const ct of clipTriToTile(tri,eastRBox))faces.push({role:'yard',passable:true,tri:ct.map(([x,,z])=>[x,yHi,z])})
  }

  const bEastSplit=solveBorder({
    id:'fixture/border-east-x48',
    a:[xSplitE,0],b:[xSplitE,W2],
    profileA:[{sQ:0,yQ:yMid},{sQ:W2,yQ:yMid}],
    profileB:[{sQ:0,yQ:yHi},{sQ:W2,yQ:yHi}],
    openings:[{id:'eastStair',s0Q:toQ(44.0-1.4),s1Q:toQ(44.0+1.4),certified:true}],
  })
  walls.push(...bEastSplit.walls)
  barriers.push(...bEastSplit.barriers)

  // Exact rail stations for zAp0 and zAp1 along the skewed east road rail!
  const lenE=Math.round(Math.hypot(roadX1(W2)-roadX1(0),W2))
  const sAp0=Math.round(Math.hypot(roadX1(zAp0)-roadX1(0),zAp0))
  const sAp1=Math.round(Math.hypot(roadX1(zAp1)-roadX1(0),zAp1))
  const bRoadE=solveBorder({
    id:'fixture/border-road-e',
    a:[roadX1(0),0],b:[roadX1(W2),W2],
    profileA:[{sQ:0,yQ:roadYQ(0)},{sQ:lenE,yQ:roadYQ(W2)}],
    profileB:[{sQ:0,yQ:yMid},{sQ:lenE,yQ:yMid}],
    openings:[{id:'eastRoadJoin',s0Q:sAp0,s1Q:sAp1,certified:true}],
  })
  walls.push(...bRoadE.walls)
  barriers.push(...bRoadE.barriers)

  return {
    l0Sample,yLo,yMid,yHi,
    faces,walls,barriers,
    stairs:[stairWest,stairEast],
    routes:{
      westStair:{from:[14.0,32.5],to:[14.0,39.5],yLo:yLo/Q,yHi:yMid/Q},
      eastStair:{from:[46.0,44.0],to:[54.4,44.0],yLo:yMid/Q,yHi:yHi/Q},
      eastRoadApron:{from:[34.0,39.0],to:[45.5,39.0]},
      skewRoad:{from:[roadX0(toQ(2))/Q+3,2.0],to:[roadX0(toQ(70))/Q+3,70.0]},
      blockedWestWall:{from:[8.0,35.2],to:[8.0,36.8]},
      blockedEastWall:{from:[47.2,20.0],to:[48.8,20.0]},
      blockedCheek:{from:[12.2,36.0],to:[13.5,36.0]},
    },
  }
}

// Clip and emit one independent tile (i, j) in {0,1}x{0,1} from the shared Phase 1 fixture plan.
export function compileFixtureTile(i,j,proxy=false,seed=731,westDir=[0,1]){
  const plan=buildPhase1FixturePlan(seed,westDir)
  const frame=createFrame(0,0,0)
  const bounds=frame.tileBoundsDisplay(i,j)
  const clippedTris=[]
  for(const f of plan.faces){
    for(const tri of clipTriToTile(f.tri,bounds)){
      clippedTris.push({role:f.role,passable:f.passable,tri})
    }
  }
  const clippedWalls=[]
  for(const w of plan.walls){
    const cw=clipWallToTile(w,bounds)
    if(cw)clippedWalls.push(cw)
  }
  const clippedCaps=[]
  const clippedBarriers=[]
  for(const b of plan.barriers){
    const cc=clipCapToTile(b,bounds)
    if(cc)clippedCaps.push(cc)
    const cb=clipBarrierToTile(b,bounds)
    if(cb)clippedBarriers.push(cb)
  }
  const emitted=emitGroundTile({
    cxQ:bounds.cx,czQ:bounds.cz,
    tris:clippedTris,walls:clippedWalls,caps:clippedCaps,barriers:clippedBarriers,
  },proxy)
  return {
    i,j,proxy,
    bounds,
    ox:bounds.cx/Q,oz:bounds.cz/Q,
    clippedTris,
    clippedWalls,
    clippedCaps,
    ...emitted,
  }
}
