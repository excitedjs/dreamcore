// v3 Streaming Tile Compiler & WindowBuilder (Phase 2 — RFC §6).
// Compiles any display tile (i, j) independently from L0 terrain + watershed + roads + zoning + ecology,
// emitting exact shared-vertex ground meshes, exact 0%-crossfall clipped road ribbons & bridges,
// grounded 1990s building shells with full-ring halo colliders, globally addressed ecology,
// exact transferable support index, exact 164x164 lighting ground raster, certified landmarks & ray trees.
import {begin,finish} from './canopy.js'
import {triangle,quad,box,solid,local,vary,seeded,rand,stride,M,FX,TAU} from '../geometry.js'
import {plant} from '../vegetation/stand.js'
import {grassFan,shrubSpray} from '../vegetation/understory.js'
import {addresses,blockSize,farRing,nearRing} from '../town.js'
import {prepareBlockMesh} from '../../render/geometry-pages.js'
import {townFields} from '../../resources/town-light.js'
import {rayPrimitives} from '../../render/reflections/rayworld.js'
import {buildRayTree,MAX_PRIMITIVES} from '../../render/reflections/raytree.js'
import {Q,TILE_SIZE,TILE_TICKS,NATURAL_WALK_MAX_GRADE} from './limits.js'
import {world,pick} from './seed.js'
import {toQ,fromQ} from './frame.js'
import {clipConvexPolyToTile,clipSegment3DToTile,clipTriToTile,clipCapToTile,clipBarrierToTile} from './clip.js'
import {packSupport,createSupportSampler,transferListOf} from './support.js'
import {createSurvey} from './county.js'
import {streetV} from './alignment.js'
import {heightAt} from './terrain.js'
import {smooth,mix} from './geology.js'
import {roadAt,saddlePassY,bridgesInBounds,roadRibbonsInBounds,underBridgeClearY,finishedGroundAt,finishedHeightAt,SHELF_V,BRIDGE_HALF,ROAD_LIFT,WALK_LIFT,SIDEWALK_W,blocksSidewalk} from './roads.js'
import {compoundsInBounds,isUrbanPavedAt,padExtents} from './zoning.js'
import {createFarmland} from './farmland.js'
import {emitRiverLife} from './river-life.js'
import {emitBridgeLife} from './bridge-life.js'
import {ecologyInBounds} from './ecology.js'
import {buildCompoundSpec} from './programs/spec.js'
import {publicFrontage} from './commercial.js'
import {proxyBox} from './programs/foundation.js'
import {emitInfill} from './programs/infill.js'
import {emitEstateCompound} from './programs/estate.js'
import {emitCommerceCompound,commerceShopLayouts,rearBuildings} from './programs/commerce.js'
import {emitCivicCompound,hamletCottageLayouts} from './programs/civic.js'
import {emitUrbanStreetlife,emitOrganicTree} from './streetlife.js'
import {emitStreetScatter} from './scatter.js'
import {sidewalkTurns,turnPanels} from './sidewalk-turns.js'
import {paveWalk,walkPattern} from './pavement.js'
import {publicFootway,FOOTWAY_REACH} from './footway.js'
import {gradeJoins,lotSurface} from './grade-joins.js'
import {streetSurface} from './street-surface.js'
import {waterTowersInBounds,emitWaterTower} from './water-tower.js'
import {homeView} from './home-view.js'

const GRID_N=12                  // 12 x 12 cells of 3 m each (3072 ticks/cell)
const STEP_Q=TILE_TICKS/GRID_N   // 3072 ticks = 3.0 m exact
const MAX_CACHE=28
const MAX_TILE_RAYS=42000
const MAX_PROXY_TREES=14
const MAX_HERO_TREES=1           // <= 1 hero plant() tree per 36m tile guarantees detail bytes < 5 MiB (RFC §6.4)!
const MAX_FULL_TREES=14
const MAX_ROCKS_PROXY=8
const MAX_ROCKS_FULL=12
const MAX_SHRUBS_FULL=20
const MAX_WALKABLE_NAT_GRAD=NATURAL_WALK_MAX_GRADE-.005 // Strictly below RFC 35% natural walkable slope limit

const ROCK_COLORS={
  sandstone:[0x8c7f6c,0x7a6f5e],
  limestone:[0x827f77,0x6e6c65],
  granite:[0x77746d,0x63615b],
  shale:[0x696861,0x585751],
}

function clamp(x,a,b){return x<a?a:x>b?b:x}

function mixColor(c0,c1,t){
  t=clamp(t,0,1)
  const r0=(c0>>16)&255, g0=(c0>>8)&255, b0=c0&255
  const r1=(c1>>16)&255, g1=(c1>>8)&255, b1=c1&255
  return (Math.round(r0+(r1-r0)*t)<<16)|(Math.round(g0+(g1-g0)*t)<<8)|Math.round(b0+(b1-b0)*t)
}

// Merge multiple geometry.js detail-0 batches into ONE single proxy mesh (RFC §6.4).
function mergeMeshesToOne(meshes){
  if(meshes.length<=1)return meshes
  let totalFloats=0, totalIdx=0
  for(const m of meshes){totalFloats+=m.data.length;totalIdx+=m.index.length}
  const data=new Float32Array(totalFloats)
  const verts=totalFloats/stride
  const index=verts>65535?new Uint32Array(totalIdx):new Uint16Array(totalIdx)
  let fOff=0, iOff=0, vBase=0
  for(const m of meshes){
    data.set(m.data,fOff)
    for(let k=0;k<m.index.length;k++)index[iOff+k]=m.index[k]+vBase
    vBase+=m.data.length/stride
    fOff+=m.data.length
    iOff+=m.index.length
  }
  return [{data,index,detail:0}]
}

// Deterministic survey bounding box for display tile (i, j) with margin in metres.
function tileSurveyBounds(frame,i,j,marginM=0){
  const b=frame.tileBoundsDisplay(i,j)
  const mQ=toQ(marginM)
  const corners=[
    frame.pointToSurvey(b.x0-mQ,b.z0-mQ),
    frame.pointToSurvey(b.x1+mQ,b.z0-mQ),
    frame.pointToSurvey(b.x0-mQ,b.z1+mQ),
    frame.pointToSurvey(b.x1+mQ,b.z1+mQ),
  ]
  let uMin=Infinity, uMax=-Infinity, vMin=Infinity, vMax=-Infinity
  for(const [uQ,vQ] of corners){
    const u=fromQ(uQ), v=fromQ(vQ)
    if(u<uMin)uMin=u; if(u>uMax)uMax=u
    if(v<vMin)vMin=v; if(v>vMax)vMax=v
  }
  return {uMin,uMax,vMin,vMax,bounds:b}
}

// Exact 3D triangle slope (|nx, nz| / |ny|) directly from the emitted vertices [p0, p1, p2].
function triSlopeFromQ(p0,p1,p2){
  const e1x=p1[0]-p0[0], e1y=p1[1]-p0[1], e1z=p1[2]-p0[2]
  const e2x=p2[0]-p0[0], e2y=p2[1]-p0[1], e2z=p2[2]-p0[2]
  const nx=e1y*e2z-e1z*e2y
  const ny=e1z*e2x-e1x*e2z
  const nz=e1x*e2y-e1y*e2x
  const ay=Math.abs(ny)
  if(ay<1e-6)return Infinity
  return Math.hypot(nx,nz)/ay
}

// Snap any global display tick coordinate within <= 36 ticks (3.5 cm) of a tile edge k * TILE_TICKS
// onto that exact tile edge BEFORE clipping. Applied identically across adjacent tiles, this guarantees
// 0-tick seam match AND eliminates sub-36-tick clipping slivers (bounding integer Y quantization crossfall <= 1.35% < 2%!).
function snapToTileGrid(q){
  const k=Math.round(q/TILE_TICKS)
  const edge=k*TILE_TICKS
  return Math.abs(q-edge)<=36?edge:q
}

// A diagonal pass rail can cut across two grid lines within centimetres
// of their intersection. Independent rounding there creates a one-tick
// step on a very short edge. Evaluate all such cuts at the common corner
// using the original station lines, independent of the clipping tile.
function snapPassHeights(pts,a,b,c,d){
  if(a[1]===c[1])return
  const reach=64 // ticks, 6.25 cm
  for(const p of pts){
    // A clipping edge can skim a station at any point on a tile
    // side. Keep the same station height for cuts within one tick of
    // rise, using a tile-independent distance to its transverse line.
    const px=Math.round(p[0]/TILE_TICKS)*TILE_TICKS
    const pz=Math.round(p[2]/TILE_TICKS)*TILE_TICKS
    const corner=Math.abs(p[0]-px)<=reach&&Math.abs(p[2]-pz)<=reach
    const x=corner?px:p[0],z=corner?pz:p[2]
    const distance=(l,r)=>{
      const dx=r[0]-l[0], dz=r[2]-l[2]
      return Math.abs(dx*(z-l[2])-dz*(x-l[0]))/Math.hypot(dx,dz)
    }
    const start=distance(a,b), end=distance(c,d)
    if(!corner&&start>reach&&end>reach)continue
    // A cut shared between consecutive quads must keep the station Y.
    p[1]=start<=reach?a[1]:end<=reach?c[1]:
      a[1]+Math.round((c[1]-a[1])*start/(start+end))
  }
}

// Exact canonical BigInt zero-crossing of signed (yQ - stageYQ) along edge (va, vb).
// Sorts endpoints by (xQ, zQ) first so adjacent tiles compute the BIT-IDENTICAL shoreline vertex!
function shorelineCrossing(va,vb){
  const flip=va.xQ>vb.xQ||(va.xQ===vb.xQ&&va.zQ>vb.zQ)
  const p0=flip?vb:va, p1=flip?va:vb
  const d0=BigInt(p0.yQ-p0.stageYQ), d1=BigInt(p1.yQ-p1.stageYQ)
  const den=d0-d1 // non-zero since opposite signs
  const num=d0    // t = d0 / (d0 - d1) in (0, 1)
  const interp=(a,b)=>{
    const A=BigInt(a), B=BigInt(b)
    const v=A*den+(B-A)*num
    // Round to nearest (half away / toward +Inf consistent across both tiles!)
    const absDen=den<0n?-den:den
    const signedNum=den<0n?-v:v
    const half=absDen/2n
    const q=signedNum>=0n?(signedNum+half)/absDen:-((-signedNum+half)/absDen)
    return Number(q)
  }
  const xQ=interp(p0.xQ,p1.xQ)
  const zQ=interp(p0.zQ,p1.zQ)
  const yQ=interp(p0.yQ,p1.yQ)
  return {xQ,zQ,yQ,stageYQ:yQ}
}

// Clip a 3-vertex lattice triangle [va, vb, vc] into exact dry (yQ >= stageYQ) and wet (yQ <= stageYQ)
// sub-triangles along the shared shoreline zero-crossing (0.000 mm walkable underwater, 0.000 mm dry -Infinity!).
function splitWetDryTri(va,vb,vc){
  const da=va.yQ-va.stageYQ, db=vb.yQ-vb.stageYQ, dc=vc.yQ-vc.stageYQ
  const aDry=da>=0, bDry=db>=0, cDry=dc>=0
  if(aDry&&bDry&&cDry)return {dry:[[va,vb,vc]],wet:[]}
  if(!aDry&&!bDry&&!cDry)return {dry:[],wet:[[va,vb,vc]]}
  // Rotate vertices so v0 is the lone vertex on its side of zero, preserving exact CCW winding [v0, v1, v2].
  let v0,v1,v2,v0Dry
  if(aDry!==bDry&&aDry!==cDry){v0=va;v1=vb;v2=vc;v0Dry=aDry}
  else if(bDry!==aDry&&bDry!==cDry){v0=vb;v1=vc;v2=va;v0Dry=bDry}
  else{v0=vc;v1=va;v2=vb;v0Dry=cDry}
  const m01=shorelineCrossing(v0,v1)
  const m02=shorelineCrossing(v0,v2)
  const solo=[[v0,m01,m02]]
  const pair=[[m01,v1,v2],[m01,v2,m02]]
  return v0Dry?{dry:solo,wet:pair}:{dry:pair,wet:solo}
}

// Natural continuous terrain shading (zero horizontal banding, zero M.stone waffle grid on hillsides!).
function terrainCellStyle(role,base,urbanPaved=false){
  if(role==='riverbed')return {col:0x5b5547,mat:M.soil,fx:0}
  if(role==='rock'){
    const pal=ROCK_COLORS[base.rock]??ROCK_COLORS.limestone
    const col=mixColor(pal[1],pal[0],clamp(base.exposure,0,1))
    return {col,mat:M.soil,fx:0}
  }
  if(urbanPaved&&base.grad12<=0.14){
    return {col:0x838077,mat:M.paving,fx:FX.wet}
  }
  // Dark wet soil at the water line fades into the grass on the upper bank.
  const bank=base.bedY-base.stageY
  if(bank<.5)return {col:mixColor(0x665644,0x706b48,clamp(bank*2,0,1)),mat:M.soil,fx:FX.wet}
  const dryEarth=0x82785e
  const lushGrass=0x5d723b
  const hillBrush=0x4e6438
  const grassT=clamp(0.25+base.moisture*0.65-base.exposure*0.45,0,1)
  const colGrass=mixColor(lushGrass,hillBrush,clamp((base.bedY-5)/24,0,1))
  const col=mixColor(dryEarth,colGrass,grassT)
  const mat=base.exposure>0.36||base.soilDepth<0.45?M.soil:M.moss
  return {col,mat,fx:0}
}

// Read the actual checkerboard terrain triangles. A rock can span a tile
// edge, so reconstruct and cache the adjoining lattice vertices as needed.
function rockGroundSampler(root,frame,grid,x0,z0){
  const stride=GRID_N+1,adjacent=new Map()
  const vertex=(gx,gz)=>{
    if(gx>=0&&gx<=GRID_N&&gz>=0&&gz<=GRID_N)return grid[gz*stride+gx].yQ
    const key=gx+','+gz
    const cached=adjacent.get(key)
    if(cached!==undefined)return cached
    const [uQ,vQ]=frame.pointToSurvey(x0+gx*STEP_Q,z0+gz*STEP_Q)
    const u=fromQ(uQ),v=fromQ(vQ),h=heightAt(root,u,v),road=roadAt(root,u,v)
    const bed=underBridgeClearY(root,u,v,h.bedY,h.ws)
    const y=toQ(road.kind!=='none'&&road.kind!=='bridge'&&road.blendT>0
      ?mix(bed,road.roadY-.015,road.blendT):bed)
    adjacent.set(key,y)
    return y
  }
  return (localX,localZ)=>{
    const x=localX/3+GRID_N/2,z=localZ/3+GRID_N/2
    const gx=Math.floor(x),gz=Math.floor(z),u=x-gx,v=z-gz
    const a=vertex(gx,gz),b=vertex(gx+1,gz),c=vertex(gx,gz+1),d=vertex(gx+1,gz+1)
    // Tile width is an even number of cells, so parity continues at seams.
    if((gx+gz)&1)return fromQ(u>=v?a+(b-a)*u+(d-b)*v:a+(d-c)*u+(c-a)*v)
    return fromQ(u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v))
  }
}

// An outcrop leans out of the slope. Its entire lower rim is sunk through
// the terrain triangles, including grid and diagonal crossings between its
// vertices, so steep or concave ground cannot expose a floating underside.
function rockCrag(cx,cy,cz,rx,ry,rz,col,rFn,tilt,embed,sides=6){
  const apex=tilt(cx+rFn(-rx*.26,rx*.26),cy+ry*rFn(.9,1.15),cz+rFn(-rz*.26,rz*.26))
  const mid=[], base=[]
  for(let k=0;k<sides;k++){
    const a=k*TAU/sides+rFn(-.2,.2), rad=rFn(.76,1.2)
    const ca=Math.cos(a), sa=Math.sin(a)
    mid.push(tilt(cx+ca*rx*rad*.76,cy+ry*rFn(.45,.7),cz+sa*rz*rad*.76))
    base.push(tilt(cx+ca*rx*rad*1.12,cy-ry*.3,cz+sa*rz*rad*1.12))
  }
  embed(base)
  for(let k=0;k<sides;k++){
    const n=(k+1)%sides
    const cTop=vary(col,rFn(.92,1.08)), cSide=vary(col,rFn(.76,.95))
    triangle(mid[n],mid[k],apex,cTop,M.plain)
    triangle(base[n],base[k],mid[k],cSide,M.soil)
    triangle(base[n],mid[k],mid[n],cSide,M.soil)
  }
}

function emitRockOutcrop(rk,proxy,ground){
  const {lx,lz,yaw,size:s}=rk
  const pal=ROCK_COLORS[rk.rock]??ROCK_COLORS.limestone
  const c=Math.cos(yaw),d=Math.sin(yaw)
  const worldPoint=([x,y,z])=>[lx+c*x+d*z,y,lz+c*z-d*x]
  const y=ground(lx,lz)-.14
  const at=(x,z)=>ground(lx+c*x+d*z,lz+c*z-d*x)
  const sx=(at(1.2,0)-at(-1.2,0))/2.4,sz=(at(0,1.2)-at(0,-1.2))/2.4
  const scale=1/Math.hypot(sx,1.5,sz),nx=-sx*scale,ny=1.5*scale,nz=-sz*scale
  const tilt=(x,y,z)=>{
    const along=nx*x+nz*z, turn=y-along/(1+ny)
    return [x+nx*turn,ny*y-along,z+nz*turn]
  }
  const embed=rim=>{
    for(const p of rim){
      const [wx,,wz]=worldPoint(p)
      p[1]=Math.min(p[1],ground(wx,wz)-y-.12)
    }
    for(let i=0;i<rim.length;i++){
      const a=rim[i],b=rim[(i+1)%rim.length]
      const [ax,ay,az]=worldPoint(a),[bx,by,bz]=worldPoint(b)
      let drop=0
      const scan=(start,end)=>{
        if(start===end)return
        const lo=Math.min(start,end),hi=Math.max(start,end)
        for(let line=(Math.floor(lo/3)+1)*3;line<hi;line+=3){
          const t=(line-start)/(end-start)
          const surface=ground(mix(ax,bx,t),mix(az,bz,t))-y-.12
          drop=Math.max(drop,mix(ay,by,t)-surface)
        }
      }
      // Tile centres and terrain diagonal origins lie on this 3 m lattice.
      scan(ax,bx);scan(az,bz);scan(ax+az,bx+bz);scan(ax-az,bx-bz)
      a[1]-=drop;b[1]-=drop
    }
  }
  seeded(rk.seed,()=>local(lx,y,lz,yaw,()=>{
    if(proxy){
      rockCrag(0,0,0,s*.92,s*.64,s*.76,pal[0],rand,tilt,embed,5)
      return
    }
    rockCrag(0,0,0,s*1.02,s*.72,s*.82,pal[0],rand,tilt,embed,6)
    rockCrag(s*.54,-.08,s*.22,s*.62,s*.48,s*.55,pal[1],rand,tilt,embed,5)
    rockCrag(-s*.48,-.06,-s*.2,s*.58,s*.44,s*.52,vary(pal[0],1.06),rand,tilt,embed,5)
    solid(...tilt(0,s*.3,0),s*1.1,s*.85,s*.95)
  }))
}

// Real organic forked-limb + bladeLeaf() woodland & proxy trees (ZERO polygonal "Red Alert" cones!!).
function emitWoodlandTree(lx,y,lz,tr){
  emitOrganicTree(lx,y,lz,tr.seed,true,{species:tr.species,height:tr.height,spread:tr.width,urban:false})
}
function emitProxyTree(lx,y,lz,tr){
  emitOrganicTree(lx,y,lz,tr.seed,false,{species:tr.species,height:tr.height,spread:tr.width})
}

// Extract the EXACT structural collision & walkable level descriptors for a PROXY-owned compound overhanging
// into the active full ring by running its shared full programme emitter (discarding meshes; cached by comp.id!).
// Guarantees 100% identical Walker collision & landing support across proxy/full transitions (fixes Seed 1 school/park
// & Seed 28 cinema landing!) while keeping proxy tiles themselves 100% physics-free (0 collision, 0 levels, 0 lights)!
function extractCompoundPhysics(comp,spec,yawDisplay){
  begin({diagnostics:false})
  if(spec.kind==='infill')emitInfill(0,0,comp,spec,yawDisplay,false)
  else if(spec.kind==='estate')emitEstateCompound(0,0,comp,spec,yawDisplay,false)
  else if(spec.kind==='commerce'||spec.kind==='market'||spec.kind==='civicShop')emitCommerceCompound(0,0,comp,spec,yawDisplay,false)
  else emitCivicCompound(0,0,comp,spec,yawDisplay,false)
  const built=finish()
  return {collision:built.collision,levels:built.levels}
}

// Extract exact exposed non-building solid OBBs (in compound-local space, yaw=0) so proxy compounds
// render EVERY exposed collision-bearing prop/pillar/bench/shelter/wares/gate 1:1 with shared physics!
// A solid is skipped ONLY if its ENTIRE occupied XZ volume [sx+-ex, sz+-ez] lies strictly inside an already-rendered
// proxy architectural shell volume — guaranteeing zero invisible obstacles on all 10 compound kinds!
function extractProxyPropSolids(comp,spec){
  const {collision}=extractCompoundPhysics(comp,spec,0)
  const out=[]
  const k=spec.kind
  const padW=comp.w??24.0, padD=comp.d??20.4
  const slabX=k==='estate'?(padW<21.5?0:(spec.layout==='staggeredYard'?1.4:spec.layout==='workUnitCourt'?-1.2:0)):0
  const slabHalfW=k==='estate'?spec.building.slots*1.8:0
  const slabHalfD=k==='estate'?spec.building.depth*0.5:0
  const estSlabZ=padD<19.0?-2.3:-3.2
  const rear=k==='commerce'?rearBuildings(comp):null
  const shopLayouts=(k==='commerce'||k==='market')?commerceShopLayouts(comp,spec).layouts:null
  const cottageLayouts=k==='hamlet'?hamletCottageLayouts(comp,spec):null
  // Transform a compound-local OBB [sx,sz,hx,hz,c,s] into a sub-building local frame (ox,oz,yaw) and return its local AABB half-extents.
  const inLocalFrame=(sx,sz,hx,hz,c,s,ox,oz,yaw)=>{
    const cy=Math.cos(yaw), sy=Math.sin(yaw)
    const dx=sx-ox, dz=sz-oz
    const lx=dx*cy-dz*sy, lz=dx*sy+dz*cy
    const rc=c*cy+s*sy, rs=s*cy-c*sy
    return {lx,lz,ex:Math.abs(rc)*hx+Math.abs(rs)*hz,ez:Math.abs(rs)*hx+Math.abs(rc)*hz}
  }
  for(const boxArr of collision){
    const [sx,sy,sz,hx,hy,hz,c,s]=boxArr
    const ex=Math.abs(c)*hx+Math.abs(s)*hz
    const ez=Math.abs(s)*hx+Math.abs(c)*hz
    // Skip organic courtyard tree trunks (hx=0.21, hy=1.2, hz=0.21) already rendered identically by emitOrganicTree!
    if(Math.abs(hx-0.21)<0.02&&Math.abs(hy-1.2)<0.05&&Math.abs(hz-0.21)<0.02)continue
    if(k==='estate'){
      const insideSlab=(sx-ex>=slabX-slabHalfW-0.02)&&(sx+ex<=slabX+slabHalfW+0.02)&&(sz-ez>=estSlabZ-slabHalfD-0.02)&&(sz+ez<=estSlabZ+slabHalfD+0.02)
      const onPerimWall=(Math.abs(Math.abs(sx)-(padW*0.5-0.18))<0.15&&ex<0.35)||(Math.abs(sz-(-padD*0.5+0.18))<0.15&&ez<0.35)
      if(insideSlab||onPerimWall)continue
    }else if(k==='market'||k==='commerce'){
      // Check upper-floor shop volume in EACH shop's exact rotated (sx, sz, syaw) frame!
      // NEVER skip ground-floor shop solids (sy-hy < padY+2.74) because proxy omits ground-floor cores so open shop bays & walls match 1:1!
      let covered=false
      if(sy-hy>=comp.padY+2.72){
        for(const sh of shopLayouts){
          const lf=inLocalFrame(sx,sz,hx,hz,c,s,sh.sx,sh.sz,sh.syaw)
          if(Math.abs(lf.lx)+lf.ex<=sh.w*0.5+0.02&&Math.abs(lf.lz)+lf.ez<=3.54){covered=true;break}
        }
      }
      // Only cull solids actually covered by the rear buildings.
      if(!covered&&rear){
        const inAnnex=(Math.abs(sx-rear.x)+ex<=rear.width*.5+.05&&sz-ez>=-7.55&&sz+ez<=-2.85&&sy+hy<=comp.padY+3.1)
        const inStore=rear.storeX!=null&&Math.abs(sx-rear.storeX)+ex<=4.36&&sz-ez>=-7.25&&sz+ez<=-3.28&&sy+hy<=comp.padY+2.35
        if(inAnnex||inStore)covered=true
      }
      if(covered)continue
    }else if(k==='hospital'){
      if(sz+ez<=-1.8+5.52&&Math.abs(sx)+ex<=10.52)continue
    }else if(k==='cinema'){
      const inAud=(sz+ez<=-3.6+7.52&&Math.abs(sx)+ex<=10.82)
      const inLob=(sz-ez>=3.88&&sz+ez<=7.92&&Math.abs(sx)+ex<=8.82)
      if(inAud||inLob)continue
    }else if(k==='school'){
      const inBody=(sz+ez<=-1.4&&Math.abs(sx)+ex<=11.12)
      const inGate=(sz-ez>=11.4&&Math.abs(sx)+ex<=8.4)
      const inFlag=(Math.abs(sx)+ex<=0.5&&Math.abs(sz+0.4)+ez<=0.5)
      const inHoop=(Math.abs(Math.abs(sx)-7.5)+ex<=0.5&&Math.abs(sz-6.4)+ez<=0.5)
      if(inBody||inGate||inFlag||inHoop)continue
    }else if(k==='civicShop'){
      if(sz+ez<=-1.2+4.82&&Math.abs(sx)+ex<=10.82)continue
    }else if(k==='park'){
      const wallZ=padD*0.5-0.4
      const inWall=(sz-ez>=wallZ-0.4)
      const fz1=padD<19.0?3.8:4.8
      const inBed1=(Math.abs(sx+6.2)+ex<=2.3&&Math.abs(sz-fz1)+ez<=1.35)
      const inBed2=(Math.abs(sx-6.2)+ex<=2.3&&Math.abs(sz+4.2)+ez<=1.35)
      const inPavCol=(ex<=0.25&&ez<=0.25&&Math.abs(sx)<2.2&&sz>-4.0&&sz<0.4)
      if(inWall||inBed1||inBed2||inPavCol)continue
    }else if(k==='factory'){
      if(sz+ez<=-2.0+6.35&&Math.abs(sx)+ex<=10.75)continue
    }else if(k==='hamlet'){
      let covered=false
      for(const ct of cottageLayouts){
        const lf=inLocalFrame(sx,sz,hx,hz,c,s,ct.cx,ct.cz,ct.cyaw)
        const inLower=(Math.abs(lf.lx)+lf.ex<=ct.w*0.5+0.04&&Math.abs(lf.lz)+lf.ez<=2.79&&sy+hy<=comp.padY+ct.h+0.06)
        const inUpper=ct.tall&&(lf.lx-lf.ex>=ct.offset-ct.upper*0.5-0.04&&lf.lx+lf.ex<=ct.offset+ct.upper*0.5+0.04&&Math.abs(lf.lz)+lf.ez<=2.79&&sy-hy>=comp.padY+ct.h-0.08&&sy+hy<=comp.padY+ct.eaves+0.08)
        if(inLower||inUpper){covered=true;break}
      }
      if(covered)continue
    }
    out.push(boxArr)
  }
  return out
}

// Compile ONE display tile (i, j) completely independently in either full or proxy LOD.
export function compileV3Tile(survey,i,j,full=true,{exactSupportOnly=false}={}){
  const {root,frame}=survey
  const proxy=!full
  const {uMin,uMax,vMin,vMax,bounds}=tileSurveyBounds(frame,i,j,0)
  const {x0,x1,z0,z1,cx,cz}=bounds

  // 1. Sample shared 13 x 13 display-tick terrain lattice + 1-ring halo (15 x 15 single-tap heightAt!).
  // Adjacent tiles compute BIT-IDENTICAL yQ, stageYQ, grad, exposure & roles along every shared tile boundary!
  const H_STRIDE=GRID_N+3 // 15
  const hGrid=new Array(H_STRIDE*H_STRIDE)
  for(let hz=0;hz<H_STRIDE;hz++){
    const zQ=z0+(hz-1)*STEP_Q
    for(let hx=0;hx<H_STRIDE;hx++){
      const xQ=x0+(hx-1)*STEP_Q
      const [uQ,vQ]=frame.pointToSurvey(xQ,zQ)
      const u=fromQ(uQ), v=fromQ(vQ)
      hGrid[hz*H_STRIDE+hx]={xQ,zQ,u,v,h:heightAt(root,u,v)}
    }
  }
  const grid=new Array((GRID_N+1)*(GRID_N+1))
  for(let gz=0;gz<=GRID_N;gz++){
    const hz=gz+1
    for(let gx=0;gx<=GRID_N;gx++){
      const hx=gx+1
      const c=hGrid[hz*H_STRIDE+hx]
      const hL=hGrid[hz*H_STRIDE+hx-1].h.bedY, hR=hGrid[hz*H_STRIDE+hx+1].h.bedY
      const hD=hGrid[(hz-1)*H_STRIDE+hx].h.bedY, hU=hGrid[(hz+1)*H_STRIDE+hx].h.bedY
      const grad=Math.hypot((hR-hL)/6,(hU-hD)/6)
      const curv=(hL+hR+hD+hU-4*c.h.bedY)/9
      const geo=c.h.geo, ws=c.h.ws
      const exposure=clamp(smooth((grad-0.25)/0.35)*0.65+smooth(curv*35)*0.35+c.h.tRange*0.2*geo.hardness,0,1)
      const soilDepth=clamp((1.15-0.85*exposure)*(1-0.4*geo.hardness)+(c.h.wet?0.3:0),0.05,1.8)
      const moisture=clamp(0.35+0.4*geo.rainfall+0.35*smooth(1-ws.channelD/90)-0.3*exposure-0.25*smooth(grad/0.5),0,1)
      const clearedBedY=underBridgeClearY(root,c.u,c.v,c.h.bedY,ws)
      const base={
        bedY:clearedBedY,stageY:c.h.stageY,wet:c.h.wet,floodY:c.h.floodY,
        grad12:grad,exposure,soilDepth,moisture,rock:geo.rock,
      }
      const rd=roadAt(root,c.u,c.v)
      let y, role
      if(rd.kind!=='none'&&rd.kind!=='bridge'&&rd.blendT>0){
        // Depress graded subgrade 1.5 cm beneath asphalt crown so 3 m lattice chords NEVER poke through asphalt!
        y=mix(clearedBedY,rd.roadY-0.015,rd.blendT)
        role='natural'
      }else if(c.h.wet){
        y=clearedBedY; role='riverbed'
      }else{
        y=clearedBedY; role=grad>0.38||exposure>0.58?'rock':'natural'
      }
      grid[gz*(GRID_N+1)+gx]={
        xQ:c.xQ,zQ:c.zQ,u:c.u,v:c.v,
        yQ:toQ(y),
        stageYQ:toQ(c.h.stageY),
        s:{y,role,base,rd},
      }
    }
  }

  // 2. Enumerate bridges, continuous road ribbons + shared-rail junction patches, compounds, and ecology.
  const bridges=bridgesInBounds(root,uMin-6,uMax+6,vMin-6,vMax+6)
  const compoundsAll=compoundsInBounds(root,uMin-22,uMax+22,vMin-22,vMax+22)
  const shops=full?compoundsAll.filter(publicFrontage):[]
  const halo=shops.length?FOOTWAY_REACH:8
  const {ribbons,junctions}=roadRibbonsInBounds(root,uMin-halo,uMax+halo,vMin-halo,vMax+halo)
  const towers=waterTowersInBounds(root,uMin-22,uMax+22,vMin-22,vMax+22)
  const reserved=compoundsAll.concat(towers.map(t=>({
    id:t.id,kind:'waterTower',su:t.u,sv:t.v,w:t.radius*2,d:t.radius*2,faceU:0,faceV:1,padY:t.y,
  })))
  const farm=createFarmland(survey,bounds,reserved,full)
  const dryFaces=[]
  const eco=ecologyInBounds(root,uMin-2,uMax+2,vMin-2,vMax+2,reserved,{needShrubs:!proxy})

  const ownsDisplay=(u,v)=>{
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(u),toQ(v))
    if(dxQ<x0||dxQ>=x1||dzQ<z0||dzQ>=z1)return null
    return {dxQ,dzQ,lx:fromQ(dxQ-cx),lz:fromQ(dzQ-cz)}
  }

  const ownedCompounds=[]
  for(const c of compoundsAll){
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(c.su),toQ(c.sv))
    const lx=fromQ(dxQ-cx), lz=fromQ(dzQ-cz)
    if(dxQ>=x0&&dxQ<x1&&dzQ>=z0&&dzQ<z1){
      ownedCompounds.push({...c,dxQ,dzQ,lx,lz})
    }
  }

  const ownedTrees=[], ownedRocks=[], ownedShrubs=[]
  const treeCap=proxy?MAX_PROXY_TREES:MAX_FULL_TREES
  for(const tr of eco.trees){
    if(farm.plantedAt(tr.u,tr.v))continue
    if(ownedTrees.length>=treeCap)break
    const o=ownsDisplay(tr.u,tr.v)
    if(o)ownedTrees.push({...tr,...o})
  }
  const rockCap=proxy?MAX_ROCKS_PROXY:MAX_ROCKS_FULL
  for(const rk of eco.rocks){
    if(farm.plantedAt(rk.u,rk.v))continue
    if(ownedRocks.length>=rockCap)break
    const o=ownsDisplay(rk.u,rk.v)
    if(o)ownedRocks.push({...rk,...o})
  }
  if(!proxy){
    for(const sh of eco.shrubs){
      if(farm.plantedAt(sh.u,sh.v))continue
      if(ownedShrubs.length>=MAX_SHRUBS_FULL)break
      const o=ownsDisplay(sh.u,sh.v)
      if(o)ownedShrubs.push({...sh,...o})
    }
  }

  // Precompute compound specs & (for proxy tiles) exact non-building solid OBBs BEFORE begin() so proxy meshes
  // match shared physics 1:1 with zero nested begin() calls!
  const compoundSpecs=new Map(), proxyPropMap=new Map()
  for(const comp of ownedCompounds){
    const spec=buildCompoundSpec(comp)
    compoundSpecs.set(comp.id,spec)
    if(proxy&&!comp.large&&!comp.court&&comp.kind!=='infill')proxyPropMap.set(comp.id,extractProxyPropSolids(comp,spec))
  }

  // 3. Emit geometry via geometry.js + collect exact structural support triangles.
  begin({diagnostics:false})
  const supportTris=[]
  const visibleStreet=full?streetSurface():null
  const pavementBed=full?streetSurface():null
  const joins=gradeJoins(frame,bounds,compoundsAll,triSlopeFromQ)
  const footway=full&&(shops.length||junctions.length)?publicFootway(bounds,visibleStreet):null
  const toLocal=(xQ,yQ,zQ)=>[fromQ(xQ-cx),fromQ(yQ),fromQ(zQ-cz)]

  // Where the terrain is cut to the road outline, the road carries
  // its own compacted base. It follows the exact same clipped rails.
  let roadBase=false
  const subgrade=([x,y,z])=>[x,y-ROAD_LIFT,z]
  const pushGroundTri=(p0,p1,p2,col,mat,fx,passable,isStair=false,datum=0,edge=null)=>{
    const a=toLocal(...p0), b=toLocal(...p1), c=toLocal(...p2)
    if(fx===FX.earth){
      for(const p of [a,b,c])p[1]-=.006
      pavementBed.add(a,b,c)
    }
    if(full&&mat===M.asphalt)visibleStreet.add(a,b,c)
    if(footway&&mat===M.paving&&fx===FX.wet)footway.bed(a,b,c)
    const uv=[a[0]/4,a[2]/4,b[0]/4,b[2]/4,c[0]/4,c[2]/4]
    triangle(a,b,c,col,mat,fx,datum,uv,edge)
    if(roadBase&&mat===M.asphalt)triangle(subgrade(a),subgrade(b),subgrade(c),0x645f56,M.paving,0,0,uv)
    if(!proxy&&fx!==FX.rainwater){
      supportTris.push({
        tri:[
          [p0[0]-cx,p0[1],p0[2]-cz],
          [p1[0]-cx,p1[1],p1[2]-cz],
          [p2[0]-cx,p2[1],p2[2]-cz],
        ],
        passable,
        isStair,
      })
    }
  }

  // Exact BigInt rational clip of a FULL convex 4-vertex road quad to tile bounds,
  // followed by deterministic min-max-slope triangulation preserving ALL shared boundary vertices!
  // Eliminates spurious diagonal sliver intersections & bounds quantized crossfall <= 0.1% (fixes Seed 100!).
  const emitClippedQuad=(q0,q1,q2,q3,col,mat,fx,passable,pass=false,datum=0)=>{
    // Ensure consistent CCW winding in XZ (+Y normal) before convex clipping.
    const e1x=q2[0]-q0[0], e1z=q2[2]-q0[2]
    const e2x=q1[0]-q0[0], e2z=q1[2]-q0[2]
    // Order full 4-vertex convex quad consistently in XZ (+Y CCW)
    const quadCCW=(e1z*e2x-e1x*e2z)>=0?[q0,q3,q2,q1]:[q0,q1,q2,q3]
    const pts=clipConvexPolyToTile(quadCCW,bounds)
    if(pts.length<3)return false
    if(pass)snapPassHeights(pts,q0,q1,q2,q3)
    const oriented=(a,b,c)=>{
      const ax=b[0]-a[0], az=b[2]-a[2], bx=c[0]-a[0], bz=c[2]-a[2]
      return (az*bx-ax*bz)>=0?[a,b,c]:[a,c,b]
    }
    const triList=[]
    if(pts.length===3){
      triList.push(oriented(pts[0],pts[1],pts[2]))
    }else if(pts.length===4){
      // Compare both legal diagonals (0-2 vs 1-3) using actual quantized 3D triangle slope!
      const tA=[oriented(pts[0],pts[1],pts[2]),oriented(pts[0],pts[2],pts[3])]
      const tB=[oriented(pts[1],pts[2],pts[3]),oriented(pts[1],pts[3],pts[0])]
      const gA=Math.max(triSlopeFromQ(...tA[0]),triSlopeFromQ(...tA[1]))
      const gB=Math.max(triSlopeFromQ(...tB[0]),triSlopeFromQ(...tB[1]))
      triList.push(...(gA<=gB?tA:tB))
    }else{
      // Choose deterministic fan pivot minimizing peak quantized 3D triangle slope!
      let bestTris=null, bestG=Infinity
      for(let pivot=0;pivot<pts.length;pivot++){
        const cand=[]
        let maxG=0
        for(let k=1;k<pts.length-1;k++){
          const t=oriented(pts[pivot],pts[(pivot+k)%pts.length],pts[(pivot+k+1)%pts.length])
          const g=triSlopeFromQ(...t)
          if(g>maxG)maxG=g
          cand.push(t)
        }
        if(maxG<bestG){bestG=maxG;bestTris=cand}
      }
      if(bestTris)triList.push(...bestTris)
    }
    // Survey both original rails before clipping. Even on a tile cut along
    // the middle of a lane, fines should accumulate only by the real kerb.
    const across=p=>{
      const left=Math.abs((p[0]-q0[0])*(q3[2]-q0[2])-(p[2]-q0[2])*(q3[0]-q0[0]))/leftLength
      const right=Math.abs((p[0]-q1[0])*(q2[2]-q1[2])-(p[2]-q1[2])*(q2[0]-q1[0]))/rightLength
      return (left-right)/Math.max(left+right,1)
    }
    const street=mat===M.asphalt
    const leftLength=street?Math.max(1,Math.hypot(q3[0]-q0[0],q3[2]-q0[2])):0
    const rightLength=street?Math.max(1,Math.hypot(q2[0]-q1[0],q2[2]-q1[2])):0
    let emitted=false
    for(const t of triList){
      const area2=Math.abs((t[1][0]-t[0][0])*(t[2][2]-t[0][2])-(t[1][2]-t[0][2])*(t[2][0]-t[0][0]))
      if(area2<1)continue
      pushGroundTri(t[0],t[1],t[2],col,mat,fx,passable,false,datum,street?t.map(across):null)
      emitted=true
    }
    return emitted
  }

  const townFaces=[]
  // 3a. Shared 12x12 terrain lattice with EXACT signed bed-stage shoreline clipping!
  // Guarantees: 0.000 mm walkable underwater terrain, 0.000 mm dry bank returning -Infinity, and 0-tick water seam match!
  for(let gz=0;gz<GRID_N;gz++){
    for(let gx=0;gx<GRID_N;gx++){
      const v00=grid[gz*(GRID_N+1)+gx]
      const v10=grid[gz*(GRID_N+1)+gx+1]
      const v01=grid[(gz+1)*(GRID_N+1)+gx]
      const v11=grid[(gz+1)*(GRID_N+1)+gx+1]

      const tris=((gx+gz)&1)===0
        ?[[v00,v01,v10],[v10,v01,v11]]
        :[[v00,v01,v11],[v00,v11,v10]]

      for(const [va,vb,vc] of tris){
        const baseMid={
          bedY:(va.s.base.bedY+vb.s.base.bedY+vc.s.base.bedY)/3,
          stageY:(va.s.base.stageY+vb.s.base.stageY+vc.s.base.stageY)/3,
          grad12:(va.s.base.grad12+vb.s.base.grad12+vc.s.base.grad12)/3,
          exposure:(va.s.base.exposure+vb.s.base.exposure+vc.s.base.exposure)/3,
          moisture:(va.s.base.moisture+vb.s.base.moisture+vc.s.base.moisture)/3,
          soilDepth:(va.s.base.soilDepth+vb.s.base.soilDepth+vc.s.base.soilDepth)/3,
          rock:va.s.base.rock,
        }
        const {dry,wet}=splitWetDryTri(va,vb,vc)
        const dryRole=(baseMid.grad12>0.38||baseMid.exposure>0.58)?'rock':'natural'
        const midU=(va.u+vb.u+vc.u)/3, midV=(va.v+vb.v+vc.v)/3
        const paved=isUrbanPavedAt(root,midU,midV)
        const stDry=(!paved&&dryRole==='natural'?farm.styleAt(midU,midV,baseMid):null)??terrainCellStyle(dryRole,baseMid,paved)
        const stBed=terrainCellStyle('riverbed',baseMid)

        for(const [d0,d1,d2] of dry){
          const p0=[d0.xQ,d0.yQ,d0.zQ], p1=[d1.xQ,d1.yQ,d1.zQ], p2=[d2.xQ,d2.yQ,d2.zQ]
          const area2=Math.abs((p1[0]-p0[0])*(p2[2]-p0[2])-(p1[2]-p0[2])*(p2[0]-p0[0]))
          if(area2<1)continue
          const triGrad=triSlopeFromQ(p0,p1,p2)
          if(!wet.length&&!paved&&dryRole==='natural')dryFaces.push([p0,p1,p2])
          if(joins&&!wet.length)townFaces.push([p0,p1,p2,stDry])
          else pushGroundTri(p0,p1,p2,stDry.col,stDry.mat,stDry.fx,triGrad<=MAX_WALKABLE_NAT_GRAD)
        }
        for(const [w0,w1,w2] of wet){
          const b0=[w0.xQ,w0.yQ,w0.zQ], b1=[w1.xQ,w1.yQ,w1.zQ], b2=[w2.xQ,w2.yQ,w2.zQ]
          const area2=Math.abs((b1[0]-b0[0])*(b2[2]-b0[2])-(b1[2]-b0[2])*(b2[0]-b0[0]))
          if(area2<1)continue
          // Submerged riverbed (non-passable) + exact per-vertex water surface meeting dry bank at 0.000 mm!
          pushGroundTri(b0,b1,b2,stBed.col,stBed.mat,stBed.fx,false)
          pushGroundTri([w0.xQ,w0.stageYQ,w0.zQ],[w1.xQ,w1.stageYQ,w1.zQ],[w2.xQ,w2.stageYQ,w2.zQ],0x4c6860,M.plain,FX.pool,false)
        }
      }
    }
  }

  farm.emit(dryFaces)

  // 3b. Exact Clipped Continuous Road Ribbons (globally anchored, full-quad clipped -> crossfall < 0.2%!).
  roadBase=Boolean(joins)
  const roads=[]
  const ROAD_LIFT_Q=toQ(ROAD_LIFT)
  const WALK_LIFT_Q=toQ(WALK_LIFT)
  const snapPt=(u,v)=>{
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(u),toQ(v))
    return [snapToTileGrid(dxQ),snapToTileGrid(dzQ)]
  }
  // Exact BigInt rational clipped vertical curb/retaining-skirt wall (shares BIT-IDENTICAL integer ticks
  // with clipConvexPolyToTile on the top edge -> 0.000 mm mismatch; plunges >= 35 cm below finished terrain!).
  // Never enters supportTris (horizontal top surfaces only) and never leaks outside tile bounds!
  const emitClippedCurbWall=(ax,az,yTopA,yBotA,bx,bz,yTopB,yBotB,outX,outZ,col)=>{
    if(proxy)return
    const topSeg=clipSegment3DToTile([ax,yTopA,az],[bx,yTopB,bz],bounds)
    if(!topSeg)return
    const botSeg=clipSegment3DToTile([ax,yBotA,az],[bx,yBotB,bz],bounds)
    if(!botSeg)return
    const aT=toLocal(...topSeg[0]), bT=toLocal(...topSeg[1])
    const aB=toLocal(...botSeg[0]), bB=toLocal(...botSeg[1])
    const nx=(bT[1]-aT[1])*(bB[2]-aT[2])-(bT[2]-aT[2])*(bB[1]-aT[1])
    const nz=(bT[0]-aT[0])*(bB[1]-aT[1])-(bT[1]-aT[1])*(bB[0]-aT[0])
    const flip=(nx*outX+nz*outZ)<0
    const len=Math.hypot(bT[0]-aT[0],bT[2]-aT[2])
    const h0=Math.max(0.05,aT[1]-aB[1]), h1=Math.max(0.05,bT[1]-bB[1])
    if(flip){
      triangle(aT,bB,bT,col,M.stone,0,0,[0,h0,len,0,len,h1])
      triangle(aT,aB,bB,col,M.stone,0,0,[0,h0,0,0,len,0])
    }else{
      triangle(aT,bT,bB,col,M.stone,0,0,[0,h0,len,h1,len,0])
      triangle(aT,bB,aB,col,M.stone,0,0,[0,h0,len,0,0,0])
    }
  }
  const hasSidewalk=(rib,segIdx,side)=>{
    if(segIdx<0||segIdx>=rib.pts.length-1)return false
    const a=rib.pts[segIdx], b=rib.pts[segIdx+1]
    return (a.isUrban||b.isUrban)&&!blocksSidewalk(rib,a,b,side)
  }
  const turns=[],connected=new Set()
  sidewalkTurns(ribbons,snapPt,(rib,side,rails,rows)=>{
    turns.push({rib,side,rails,rows})
    const [x,,z]=rails[3]
    connected.add(x+','+z)
  })
  for(const rib of ribbons){
    const colAsph=rib.kind==='trunk'?0x51514d:0x66645e
    for(let s=0;s<rib.pts.length-1;s++){
      const pA=rib.pts[s], pB=rib.pts[s+1]
      const yaQ=toQ(pA.y)+ROAD_LIFT_Q, ybQ=toQ(pB.y)+ROAD_LIFT_Q
      const [axL,azL]=snapPt(pA.u-pA.nx*pA.halfW,pA.v-pA.nv*pA.halfW)
      const [axR,azR]=snapPt(pA.u+pA.nx*pA.halfW,pA.v+pA.nv*pA.halfW)
      const [bxL,bzL]=snapPt(pB.u-pB.nx*pB.halfW,pB.v-pB.nv*pB.halfW)
      const [bxR,bzR]=snapPt(pB.u+pB.nx*pB.halfW,pB.v+pB.nv*pB.halfW)
      joins?.street([[axL,yaQ,azL],[axR,yaQ,azR],[bxR,ybQ,bzR],[bxL,ybQ,bzL]])
      const hit=emitClippedQuad([axL,yaQ,azL],[axR,yaQ,azR],[bxR,ybQ,bzR],[bxL,ybQ,bzL],colAsph,M.asphalt,FX.wet,true,rib.axis==='ns')
      if(hit){
        const [mxQ,mzQ]=frame.pointToDisplay(toQ((pA.u+pB.u)*0.5),toQ((pA.v+pB.v)*0.5))
        if(mxQ>=x0&&mxQ<x1&&mzQ>=z0&&mzQ<z1){
          const [tx,tz]=frame.vecToDisplay(pB.u-pA.u,pB.v-pA.v)
          const len=Math.hypot(tx,tz)
          if(len>0.1)roads.push({x:fromQ(mxQ-cx),z:fromQ(mzQ-cz),width:(pA.halfW+pB.halfW),length:len+0.6,yaw:Math.atan2(tx,tz),kind:rib.kind})
        }
      }
      // Solid grounded concrete sidewalks: top slab + exact shared-tick inner curb riser + outer retaining skirt
      // plunged >= 0.35 m below BOTH finished terrain and base terrain + junction end-caps!
      if(pA.isUrban||pB.isUrban){
        const swA=pA.halfW+SIDEWALK_W, swB=pB.halfW+SIDEWALK_W
        const wYaQ=toQ(pA.y)+WALK_LIFT_Q, wYbQ=toQ(pB.y)+WALK_LIFT_Q
        for(const side of [-1,1]){
          const blocked=blocksSidewalk(rib,pA,pB,side)
          if(blocked&&!footway)continue
          const uA0=pA.u+side*pA.nx*pA.halfW, vA0=pA.v+side*pA.nv*pA.halfW
          const uB0=pB.u+side*pB.nx*pB.halfW, vB0=pB.v+side*pB.nv*pB.halfW
          const uA1=pA.u+side*pA.nx*swA, vA1=pA.v+side*pA.nv*swA
          const uB1=pB.u+side*pB.nx*swB, vB1=pB.v+side*pB.nv*swB
          const [sAx0,sAz0]=snapPt(uA0,vA0)
          const [sAx1,sAz1]=snapPt(uA1,vA1)
          const [sBx0,sBz0]=snapPt(uB0,vB0)
          const [sBx1,sBz1]=snapPt(uB1,vB1)
          const rails=[[sAx0,wYaQ,sAz0],[sAx1,wYaQ,sAz1],[sBx1,wYbQ,sBz1],[sBx0,wYbQ,sBz0]]
          const pattern=full?walkPattern(root,rib,side,rails):null
          if(pattern)footway?.span(pattern,blocked,rib)
          if(blocked)continue
          if(joins){
            // The soil extends two ticks under the adjoining ground so
            // the subgrade remains closed along oblique street edges.
            const inset=(p,q)=>p.map((n,k)=>n+Math.round((q[k]-n)*2/(SIDEWALK_W*Q)))
            joins.street([rails[0],inset(rails[1],rails[0]),inset(rails[2],rails[3]),rails[3]])
          }
          const swHit=proxy?emitClippedQuad(...rails,0x838077,M.paving,FX.wet,true):
            paveWalk(bounds,rib,rails,pattern,emitClippedQuad,(pA.u+pB.u)*.5,visibleStreet,pavementBed.sample)
          if(!proxy&&swHit){
            const groundBot=(refQ,u,v)=>Math.min(refQ-toQ(0.22),toQ(finishedHeightAt(root,u,v)-0.35),toQ(heightAt(root,u,v).bedY-0.35))
            const inBotA=groundBot(yaQ,uA0,vA0), inBotB=groundBot(ybQ,uB0,vB0)
            const outBotA=groundBot(wYaQ,uA1,vA1), outBotB=groundBot(wYbQ,uB1,vB1)
            emitClippedCurbWall(sAx0,sAz0,wYaQ,inBotA,sBx0,sBz0,wYbQ,inBotB,sAx0-sAx1,sAz0-sAz1,0x78756d)
            emitClippedCurbWall(sAx1,sAz1,wYaQ,outBotA,sBx1,sBz1,wYbQ,outBotB,sAx1-sAx0,sAz1-sAz0,0x6f6c64)
            if(!hasSidewalk(rib,s-1,side)&&!connected.has(sAx0+','+sAz0)){
              emitClippedCurbWall(sAx0,sAz0,wYaQ,inBotA,sAx1,sAz1,wYaQ,outBotA,sAx0-sBx0,sAz0-sBz0,0x747169)
            }
            if(!hasSidewalk(rib,s+1,side)&&!connected.has(sBx0+','+sBz0)){
              emitClippedCurbWall(sBx0,sBz0,wYbQ,inBotB,sBx1,sBz1,wYbQ,outBotB,sBx0-sAx0,sBz0-sAz0,0x747169)
            }
          }
        }
      }
    }
  }

  // Emit exact shared-rail junction aperture patches connecting curved E-W / back outer rails directly to
  // N-S / cross stop lines using BIT-IDENTICAL snapped XYZ ticks (0 mm gap, 0 mm double asphalt, 0 T-junctions!).
  const emitClippedTri=(a,b,c,col,mat,fx,passable)=>{
    const e1x=b[0]-a[0], e1z=b[2]-a[2], e2x=c[0]-a[0], e2z=c[2]-a[2]
    const triCCW=(e1z*e2x-e1x*e2z)>=0?[a,b,c]:[a,c,b]
    const pts=clipConvexPolyToTile(triCCW,bounds)
    if(pts.length<3)return
    const oriented=(p,q,r)=>{
      const ax=q[0]-p[0], az=q[2]-p[2], bx=r[0]-p[0], bz=r[2]-p[2]
      return (az*bx-ax*bz)>=0?[p,q,r]:[p,r,q]
    }
    if(pts.length===3){
      const t=oriented(pts[0],pts[1],pts[2])
      if(Math.abs((t[1][0]-t[0][0])*(t[2][2]-t[0][2])-(t[1][2]-t[0][2])*(t[2][0]-t[0][0]))>=1)pushGroundTri(t[0],t[1],t[2],col,mat,fx,passable)
    }else if(pts.length===4){
      const tA=[oriented(pts[0],pts[1],pts[2]),oriented(pts[0],pts[2],pts[3])]
      const tB=[oriented(pts[1],pts[2],pts[3]),oriented(pts[1],pts[3],pts[0])]
      const gA=Math.max(triSlopeFromQ(...tA[0]),triSlopeFromQ(...tA[1]))
      const gB=Math.max(triSlopeFromQ(...tB[0]),triSlopeFromQ(...tB[1]))
      for(const t of (gA<=gB?tA:tB))pushGroundTri(t[0],t[1],t[2],col,mat,fx,passable)
    }else{
      for(let k=1;k<pts.length-1;k++){
        const t=oriented(pts[0],pts[k],pts[k+1])
        pushGroundTri(t[0],t[1],t[2],col,mat,fx,passable)
      }
    }
  }
  for(const jp of junctions){
    const colAsph=jp.kind==='trunk'?0x51514d:0x66645e
    const railQ=jp.rail.map(p=>{
      const [rx,rz]=snapPt(p.u,p.v)
      return [rx,toQ(p.y)+ROAD_LIFT_Q,rz]
    })
    const [sLx,sLz]=snapPt(jp.stopL.u,jp.stopL.v)
    const [sRx,sRz]=snapPt(jp.stopR.u,jp.stopR.v)
    const sL=[sLx,toQ(jp.stopL.y)+ROAD_LIFT_Q,sLz]
    const sR=[sRx,toQ(jp.stopR.y)+ROAD_LIFT_Q,sRz]
    if(railQ.length===2){
      joins?.street([...railQ,sR,sL])
      emitClippedQuad(railQ[0],railQ[1],sR,sL,colAsph,M.asphalt,FX.wet,true)
    }else{
      // Exact fan partitioning [R_0..R_{m-1}, sR, sL] with ZERO interior T-junctions on either boundary!
      const m=railQ.length
      const fill=(a,b,c)=>{
        joins?.street([a,b,c])
        emitClippedTri(a,b,c,colAsph,M.asphalt,FX.wet,true)
      }
      for(let k=0;k<m-2;k++)fill(railQ[k],railQ[k+1],sL)
      fill(railQ[m-2],sR,sL)
      fill(railQ[m-2],railQ[m-1],sR)
    }
  }

  // Connect both surveyed walks, independently of shopfront placement.
  // Use the very same cut for visible stone, walking support and far ground.
  const drawPanel=(poly,color,material)=>{
    if(poly.length===3)emitClippedTri(...poly,color,material,FX.wet,true)
    else emitClippedQuad(...poly,color,material,FX.wet,true)
  }
  for(const {rib,side,rails,rows} of turns){
    const draw=()=>{
      for(let i=1;i<rows.length;i++){
        const [a,b,c]=rows[i-1],[d,e,f]=rows[i]
        for(const poly of turnPanels(a,c,f,d)){
          joins?.street(poly)
          if(proxy)drawPanel(poly,0x838077,M.paving)
        }
        if(proxy)continue
        for(const poly of turnPanels(a,b,e,d))drawPanel(poly,0x928e84,M.stone)
        for(const poly of turnPanels(b,c,f,e))drawPanel(poly,0x838077,M.paving)
        const wall=(p,q,r)=>emitClippedCurbWall(p[0],p[2],p[1],p[1]-toQ(.5),
          q[0],q[2],q[1],q[1]-toQ(.5),p[0]-r[0],p[2]-r[2],0x78756d)
        wall(a,d,c)
        wall(c,f,a)
      }
    }
    if(footway)footway.turn(walkPattern(root,rib,side,rails),draw)
    else draw()
  }
  roadBase=false
  for(const [a,b,c,style] of townFaces){
    const emit=(p,q,r)=>pushGroundTri(p,q,r,style.col,style.mat,style.fx,triSlopeFromQ(p,q,r)<=MAX_WALKABLE_NAT_GRAD)
    if(!joins.pave(a,b,c,emit,style))emit(a,b,c)
  }
  if(joins){
    // A neighbouring lot may be owned by a proxy. Keep its support inside
    // its actual perimeter, never across the approach from the footway.
    for(const pad of joins.pads){
      if(!full&&!pad.shop)continue
      if(pad.shop){
        // The lot is a level part of the same ground plan, including when
        // its building is streamed by a different tile. It has no box lid.
        lotSurface(pad,bounds,(a,b,d)=>pushGroundTri(a,b,d,0x838077,M.paving,FX.wet,true))
      }else{
        lotSurface(pad,bounds,(a,b,d)=>{
          const tri=[a,b,d].map(([x,y,z])=>[x-cx,y,z-cz])
          supportTris.push({tri,passable:true})
        })
      }
    }
  }
  joins?.finish()
  if(footway){
    // A setback can be wider than the grade solver's local influence.
    // Plan the entire approach, including shops across a tile edge.
    for(const c of shops){
      const layout=c.kind==='commerce'||c.kind==='market'?
        commerceShopLayouts(c,compoundSpecs.get(c.id)??buildCompoundSpec(c)).layouts:[]
      footway.frontage(c,layout,frame)
    }
    footway.finish()
  }

  // 3c. Certified Continuous River Bridges (exact same snapPt & toQ(baseY)+ROAD_LIFT_Q as trunk/ns -> 0-tick abutment join!).
  const bridgePiers=[]
  for(const br of bridges){
    const stations=[br.v0,br.bridgeV0,br.axisV-18,br.axisV,br.axisV+18,br.bridgeV1,br.v1]
    const baseYOf=v=>Math.abs(v-br.axisV)<=BRIDGE_HALF?br.deckY:saddlePassY(root,br.riverRow,br.us,v).y
    for(let s=0;s<stations.length-1;s++){
      const va=stations[s], vb=stations[s+1]
      const yaQ=toQ(baseYOf(va))+ROAD_LIFT_Q, ybQ=toQ(baseYOf(vb))+ROAD_LIFT_Q
      const [axL,azL]=snapPt(br.us-br.halfW,va)
      const [axR,azR]=snapPt(br.us+br.halfW,va)
      const [bxL,bzL]=snapPt(br.us-br.halfW,vb)
      const [bxR,bzR]=snapPt(br.us+br.halfW,vb)
      const hit=emitClippedQuad([axL,yaQ,azL],[axR,yaQ,azR],[bxR,ybQ,bzR],[bxL,ybQ,bzL],0x595854,M.asphalt,FX.wet,true)
      if(hit){
        const [mxQ,mzQ]=frame.pointToDisplay(toQ(br.us),toQ((va+vb)*0.5))
        if(mxQ>=x0&&mxQ<x1&&mzQ>=z0&&mzQ<z1){
          const [tx,tz]=frame.vecToDisplay(0,vb-va)
          roads.push({x:fromQ(mxQ-cx),z:fromQ(mzQ-cz),width:br.halfW*2,length:Math.abs(vb-va)+0.6,yaw:Math.atan2(tx,tz),kind:'bridge'})
        }
      }
      // Left & right stone parapet curbs + underside girder fascia (unique half-open caps) + padded full barriers!
      const vaQ=toQ(va), vbQ=toQ(vb)
      for(const side of [-1,1]){
        const uEdge=toQ(br.us+side*(br.halfW+0.12))
        const [paX,paZ]=frame.pointToDisplay(uEdge,vaQ)
        const [pbX,pbZ]=frame.pointToDisplay(uEdge,vbQ)
        const yTopQ=Math.max(yaQ,ybQ)+toQ(0.65), yBotQ=Math.min(yaQ,ybQ)-toQ(0.42)
        const cap=clipCapToTile({
          a:[paX,paZ],b:[pbX,pbZ],thickQ:toQ(0.24),visibleCapTopQ:yTopQ,visibleCapBotQ:yBotQ,
        },bounds)
        if(cap){
          const ax=fromQ(cap.a[0]-cx), az=fromQ(cap.a[1]-cz)
          const bx=fromQ(cap.b[0]-cx), bz=fromQ(cap.b[1]-cz)
          const len=Math.hypot(bx-ax,bz-az)
          if(len>1e-3){
            const yaw=Math.atan2(bx-ax,bz-az)
            const ch=fromQ(yTopQ-yBotQ), cy=fromQ(yTopQ+yBotQ)*0.5
            local((ax+bx)*0.5,cy,(az+bz)*0.5,yaw,()=>box(0,0,0,0.24,ch,len,0x858075,M.stone))
          }
        }
        if(!proxy){
          const bar=clipBarrierToTile({
            a:[paX,paZ],b:[pbX,pbZ],thickQ:toQ(0.32),
            yLoQ:Math.min(yaQ,ybQ)-toQ(1.2),yHiQ:Math.max(yaQ,ybQ)+toQ(2.2),
          },bounds)
          if(bar){
            const ax=fromQ(bar.a[0]-cx), az=fromQ(bar.a[1]-cz)
            const bx=fromQ(bar.b[0]-cx), bz=fromQ(bar.b[1]-cz)
            const len=Math.hypot(bx-ax,bz-az)
            if(len>1e-3){
              const yaw=Math.atan2(bx-ax,bz-az)
              const h=fromQ(bar.yHiQ-bar.yLoQ), cy=fromQ(bar.yHiQ+bar.yLoQ)*0.5
              local((ax+bx)*0.5,cy,(az+bz)*0.5,yaw,()=>solid(0,0,0,0.34,h,len+0.12,false))
            }
          }
        }
      }
    }
    for(const dv of [-24,-12,0,12,24]){
      const o=ownsDisplay(br.us,br.axisV+dv)
      if(o)bridgePiers.push({...o,deckY:br.deckY,bedY:br.bedY})
    }
  }
  for(const pier of bridgePiers){
    const topY=fromQ(toQ(pier.deckY)+ROAD_LIFT_Q)
    const h=Math.max(1.5,topY-(pier.bedY-0.8))
    const cy=topY-h*0.5
    local(pier.lx,cy,pier.lz,0,()=>box(0,0,0,5.6,h,1.2,0x777369,M.stone))
  }

  if(full)emitBridgeLife(survey,bounds,bridges)

  // 3d. Phase 3 15-Level Dongfeng-Grade Compound Programmes + Urban Streetlife!
  for(const comp of ownedCompounds){
    const [fx,fz]=frame.vecToDisplay(comp.faceU??0,comp.faceV??1)
    const yawDisplay=Math.atan2(fx,fz)
    const spec=compoundSpecs.get(comp.id)??buildCompoundSpec(comp)
    if(spec.kind==='infill'){
      emitInfill(comp.lx,comp.lz,comp,spec,yawDisplay,proxy)
    }else if(spec.kind==='estate'){
      emitEstateCompound(comp.lx,comp.lz,comp,spec,yawDisplay,proxy)
    }else if(spec.kind==='commerce'||spec.kind==='market'||spec.kind==='civicShop'){
      emitCommerceCompound(comp.lx,comp.lz,comp,spec,yawDisplay,proxy)
    }else{
      emitCivicCompound(comp.lx,comp.lz,comp,spec,yawDisplay,proxy)
    }
    if(proxy){
      // Keep each collision silhouette. Grounded objects on the public
      // bed need no underside coplanar with the finished street.
      const pSolids=proxyPropMap.get(comp.id)
      if(pSolids&&pSolids.length){
        local(comp.lx,0,comp.lz,yawDisplay,()=>{
          for(const [sx,sy,sz,hx,hy,hz,c,s] of pSolids){
            const col=hy<0.15?0x5c7c88:hy>1.1&&hx<0.45&&hz<0.45?0x8c503e:0x8a8274
            const grounded=publicFrontage(comp)&&Math.abs(sy-hy-comp.padY)<1e-5&&
              Math.abs(sx)+Math.abs(c)*hx+Math.abs(s)*hz<=comp.w/2&&
              Math.abs(sz)+Math.abs(s)*hx+Math.abs(c)*hz<=comp.d/2
            local(sx,sy,sz,Math.atan2(s,c),()=>{
              if(grounded)proxyBox(0,0,0,hx*2,hy*2,hz*2,col,M.stone,0,{bottom:false})
              else box(0,0,0,hx*2,hy*2,hz*2,col,M.stone)
            })
          }
        })
      }
    }
  }
  // Emit urban streetscape (full detail + matching proxy utility poles & sightline-clear street trees!).
  for(const t of towers){
    const o=ownsDisplay(t.u,t.v)
    if(o)emitWaterTower(t,o.lx,o.lz,t.yaw+frame.turn*Math.PI/2,proxy)
  }
  const support=proxy?null:packSupport(supportTris,{raster:!exactSupportOnly})
  const busStops=emitUrbanStreetlife(survey,bounds,ribbons,full,reserved,{sampleSurface:visibleStreet?.sample})
  emitRiverLife(survey,bounds,full,reserved)
  if(full)emitStreetScatter(survey,bounds,ribbons,reserved,createSupportSampler(support),busStops,visibleStreet.sample)

  // 3e. Globally Addressed Ecology with hard detail-byte reservation (<= 5 MiB including 65*verts+indexBytes!).
  // Tiles hosting rich Dongfeng compounds reserve their detail budget for buildings & streetlife first.
  const canopies=[], treePoints=[]
  const hasHeavyCompound=ownedCompounds.some(c=>c.kind==='estate'||c.kind==='commerce'||c.kind==='market'||c.kind==='school'||c.kind==='cinema')
  let heroUsed=0, heroCap=hasHeavyCompound?0:MAX_HERO_TREES
  for(const tr of ownedTrees){
    treePoints.push([tr.lx,tr.lz])
    canopies.push([tr.lx,tr.y+tr.height,tr.lz,tr.width,tr.y])
    if(proxy){
      emitProxyTree(tr.lx,tr.y,tr.lz,tr)
    }else if(heroUsed<heroCap&&tr.y<8.0){
      heroUsed++
      local(tr.lx,tr.y,tr.lz,0,()=>plant(0,0,tr.height,tr.width,tr.seed,tr.species,[]))
    }else{
      emitWoodlandTree(tr.lx,tr.y,tr.lz,tr)
    }
  }
  if(ownedRocks.length){
    const rockGround=rockGroundSampler(root,frame,grid,x0,z0)
    for(const rk of ownedRocks)emitRockOutcrop(rk,proxy,rockGround)
  }
  if(!proxy){
    for(const sh of ownedShrubs){
      seeded(sh.seed,()=>local(sh.lx,sh.y,sh.lz,sh.yaw,()=>{
        for(let k=0;k<4;k++){
          const a=k*TAU/4+rand(-0.35,0.35), reach=sh.w*rand(0.32,0.52), tipY=sh.h*rand(0.65,1.05)
          shrubSpray([Math.cos(a)*reach,tipY,Math.sin(a)*reach],[0,0.04,0],sh.w,a,rand(0.2,0.5),rand(-0.5,0.5),sh.w*0.85,vary(0x526937,rand(0.88,1.12)))
        }
        grassFan(sh.w*0.65,sh.h*0.6,vary(0x63773e,rand(0.9,1.1)))
      }))
    }
  }

  const built=finish()
  const meshes=proxy?mergeMeshesToOne(built.meshes):built.meshes
  canopies.push(...built.urbanCanopies)

  const mapItems=[]
  for(const t of towers){
    const o=ownsDisplay(t.u,t.v)
    if(o)mapItems.push({type:'waterTower',x:o.lx,z:o.lz})
  }
  for(const comp of ownedCompounds){
    const [fx,fz]=frame.vecToDisplay(comp.faceU??0,comp.faceV??1)
    const mType=comp.kind==='estate'||comp.use==='home'?'house':
      comp.kind==='park'?'parkPavilion':
      comp.kind==='factory'?'textileMill':
      comp.kind==='hospital'||comp.kind==='cinema'||comp.kind==='school'||comp.kind==='civicShop'?comp.kind:'highStreet'
    mapItems.push({
      type:mType,kind:comp.kind,use:comp.use,
      x:comp.lx,z:comp.lz,yaw:Math.atan2(fx,fz),width:comp.w,depth:comp.d,
    })
  }
  for(const tr of ownedTrees)mapItems.push({type:'tree',x:tr.lx,z:tr.lz})

  let rays=null, ground36=null
  if(full){
    // Prioritize structural non-foliage base meshes FIRST; if raw primitives exceed MAX_TILE_RAYS,
    // select the MAX_TILE_RAYS largest-area primitives so NO large wall/roof/facade is EVER dropped by tiny trim fittings!
    const structMeshes=meshes.filter(m=>!m.detail&&m.data[12]!==FX.foliage)
    const extraMeshes=[...meshes.filter(m=>!m.detail&&m.data[12]===FX.foliage),...meshes.filter(m=>m.detail)]
    const rawS=rayPrimitives({meshes:structMeshes},16384)
    if(rawS.count>MAX_TILE_RAYS){
      const idxs=new Int32Array(rawS.count)
      const areas=new Float32Array(rawS.count)
      const b=rawS.bounds
      for(let p=0;p<rawS.count;p++){
        idxs[p]=p
        const dx=b[p*6+3]-b[p*6], dy=b[p*6+4]-b[p*6+1], dz=b[p*6+5]-b[p*6+2]
        areas[p]=dx*dy+dy*dz+dz*dx
      }
      idxs.sort((a,b)=>areas[b]-areas[a])
      const words=new Uint32Array(MAX_TILE_RAYS*16), bounds=new Float32Array(MAX_TILE_RAYS*6)
      for(let k=0;k<MAX_TILE_RAYS;k++){
        const src=idxs[k]
        words.set(rawS.words.subarray(src*16,src*16+16),k*16)
        bounds.set(rawS.bounds.subarray(src*6,src*6+6),k*6)
      }
      rays={words,bounds,count:MAX_TILE_RAYS}
    }else{
      const raw=rayPrimitives({meshes:[...structMeshes,...extraMeshes]},16384)
      const count=Math.min(raw.count,MAX_TILE_RAYS)
      rays={words:raw.words.slice(0,count*16),bounds:raw.bounds.slice(0,count*6),count}
    }
    // Exact 36x36 per-metre ground slice sampled DIRECTLY from createSupportSampler at exact metre centers (-17.5 + k)!
    ground36=new Float32Array(TILE_SIZE*TILE_SIZE)
    const exactSampler=createSupportSampler(support,0,0)
    for(let lz=0;lz<TILE_SIZE;lz++){
      const zLocal=-17.5+lz
      for(let lx=0;lx<TILE_SIZE;lx++){
        const xLocal=-17.5+lx
        const h=exactSampler(xLocal,zLocal)
        if(Number.isFinite(h)){
          ground36[lz*TILE_SIZE+lx]=h
        }else{
          const [uQ,vQ]=frame.pointToSurvey(x0+toQ(lx+0.5),z0+toQ(lz+0.5))
          ground36[lz*TILE_SIZE+lx]=finishedHeightAt(root,fromQ(uQ),fromQ(vQ))
        }
      }
    }
  }

  return {
    tile:{
      meshes,
      support,
      heights:support?.heights??null,
      gen:'v3',
    },
    collision:proxy?[]:built.collision,
    levels:proxy?[]:built.levels,
    lights:proxy?[]:built.lights,
    contacts:proxy?[]:built.contacts,
    clocks:proxy?[]:built.clocks,
    canopies:proxy?[]:canopies,
    trees:proxy?[]:treePoints,
    roads:proxy?[]:roads,
    mapItems:proxy?[]:mapItems,
    compounds:proxy?[]:ownedCompounds,
    ground36,
    rays,
  }
}

// Build sorted BVH ray tree from full tile ray buffers (deterministic distance + key ordering!).
function buildReflections(parts){
  const ordered=parts.slice().sort((p,q)=>(p.x*p.x+p.z*p.z)-(q.x*q.x+q.z*q.z)||(p.key<q.key?-1:p.key>q.key?1:0))
  let count=0
  for(const part of ordered){
    if(!part.rays||count+part.rays.count>MAX_PRIMITIVES)break
    count+=part.rays.count
  }
  if(!count)return null
  const words=new Uint32Array(count*16), v=new Float32Array(words.buffer), bounds=new Float32Array(count*6)
  let offset=0
  for(const {rays,x,z} of ordered){
    if(!rays||offset===count)break
    if(offset+rays.count>count)break
    words.set(rays.words,offset*16)
    bounds.set(rays.bounds,offset*6)
    for(let i=offset;i<offset+rays.count;i++){
      v[16*i]+=x; v[16*i+2]+=z
      bounds[6*i]+=x; bounds[6*i+2]+=z; bounds[6*i+3]+=x; bounds[6*i+5]+=z
    }
    offset+=rays.count
  }
  return buildRayTree(words,bounds,count)
}

// Build certified dry & collision-clear landmarks verified against ACTUAL full-tile support & collision boxes!
function buildV3Landmarks(survey,a,b,fullEntries,collision=[]){
  const {root,frame,home}=survey
  const originXQ=a*TILE_TICKS, originZQ=b*TILE_TICKS
  const stops=[]

  const exactFloorAt=(wx,wz)=>{
    for(const e of fullEntries){
      if(!e.sampler)continue
      const h=e.sampler(wx,wz)
      if(h!=null)return h
    }
    return -Infinity
  }

  // Verify Walker clearance (>= 0.50 m > RADIUS 0.28 m) against EVERY active collision box in the full window!
  const clearOfCollisions=(wx,wy,wz,pad=0.50)=>{
    for(const [cx,cy,cz,w,half,d,c,s] of collision){
      if(cy-half>wy+1.75||cy+half<wy+0.15)continue
      const xx=c*(wx-cx)-s*(wz-cz), zz=s*(wx-cx)+c*(wz-cz)
      if(Math.abs(xx)<w+pad&&Math.abs(zz)<d+pad)return false
    }
    return true
  }

  // Find exact dry, collision-clear standing position near (wx0, wz0) using tiny spiral nudges.
  const findSafeStand=(wx0,wz0,level)=>{
    for(const [ox,oz] of [[0,0],[1.2,0],[-1.2,0],[0,1.2],[0,-1.2],[2.2,1.5],[-2.2,1.5],[2.2,-1.5],[-2.2,-1.5]]){
      const wx=wx0+ox, wz=wz0+oz
      if(Math.max(Math.abs(wx),Math.abs(wz))>64)continue
      const groundY=exactFloorAt(wx,wz)
      if(!Number.isFinite(groundY))continue
      // A court is one common raised terrace. Its emitted walkable level
      // participates in Walker.floor separately from the terrain sampler.
      const fy=Math.max(groundY,level??-Infinity)
      if(clearOfCollisions(wx,fy,wz))return [wx,fy,wz]
    }
    return null
  }

  const addStop=(name,d2,u,v,lookU,lookV,lookYOff=1.5,level)=>{
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(u),toQ(v))
    const wx0=fromQ(dxQ-originXQ), wz0=fromQ(dzQ-originZQ)
    if(Math.max(Math.abs(wx0),Math.abs(wz0))>64)return
    const safe=findSafeStand(wx0,wz0,level)
    if(!safe)return
    const [wx,floorY,wz]=safe
    const [lxQ,lzQ]=frame.pointToDisplay(toQ(lookU),toQ(lookV))
    const tx=fromQ(lxQ-originXQ), tz=fromQ(lzQ-originZQ)
    stops.push({
      name,d:d2,
      eye:[wx,floorY+1.58,wz],
      target:[tx,floorY+lookYOff,tz],
    })
  }

  // Always emit home county seat crossing when inside window (guaranteed dry on E-W trunk!).
  const seatV=streetV(root,0,home.seatU,SHELF_V)
  // Keep Home on the crossing, but look across one of its actual corners.
  const du=pick(home.node,[-23,-18,17,21],'viewAlong')
  const dv=pick(home.node,[-11,-7,8,12],'viewAcross')
  const [homeXQ,homeZQ]=frame.pointToDisplay(toQ(home.seatU),toQ(seatV))
  const nearby=Math.max(Math.abs(fromQ(homeXQ-originXQ)),Math.abs(fromQ(homeZQ-originZQ)))<=64
  const view=nearby?homeView({survey,seatV,collision,originXQ,originZQ}):null
  addStop(`${home.name}十字街`,-1,home.seatU,seatV,
    view?.lookU??home.seatU+du,view?.lookV??seatV+dv,view?.lookYOff??3.2)

  // One interior view per work-unit compound. Look along the shared cycle
  // lane from the central passage so residents can walk to the next slab.
  const yards=new Map()
  for(const {x,z,compounds} of fullEntries){
    for(const c of compounds){
      if(c.kind==='hamlet'||c.kind==='infill')continue
      const wx=x+c.lx, wz=z+c.lz
      if(Math.max(Math.abs(wx),Math.abs(wz))>70)continue
      const spec=buildCompoundSpec(c)
      const ent=spec.entry??{standX:0,standZ:c.d*0.5+4.2,lookX:0,lookZ:0,lookY:3.2}
      // Rotate local entrance socket by compound's survey facing yaw (yaw=0 -> +V, yaw=PI -> -V)!
      const cosY=Math.cos(c.yaw??0), sinY=Math.sin(c.yaw??0)
      const toSurvey=(lx0,lz0)=>[c.su+lx0*cosY+lz0*sinY,c.sv-lx0*sinY+lz0*cosY]
      const dist=wx*wx+wz*wz
      if(c.court){
        const [u,v]=toSurvey(0,c.d*.5-1.6)
        const [tu,tv]=toSurvey(c.court.right?-12:12,c.d*.5-4.9)
        if(!yards.has(c.court.id)||yards.get(c.court.id)[1]>dist)
          yards.set(c.court.id,[spec.displayName+'院里',dist,u,v,tu,tv,3.4,c.padY+.012])
        if(!c.court.gate)continue
      }
      const [standU,standV]=toSurvey(ent.standX,ent.standZ)
      const [lookU,lookV]=toSurvey(ent.lookX,ent.lookZ)
      addStop(spec.displayName,wx*wx+wz*wz,standU,standV,lookU,lookV,ent.lookY)
    }
  }

  for(const yard of yards.values())addStop(...yard)

  // Guaranteed supported dry & collision-clear fallback when out in open water/mountains!
  if(!stops.length){
    let found=null
    outer:for(let r=0;r<=64;r+=3){
      const steps=r===0?1:Math.max(8,Math.round(TAU*r/4))
      for(let s=0;s<steps;s++){
        const ang=(s/steps)*TAU
        const wx=r*Math.cos(ang), wz=r*Math.sin(ang)
        if(Math.max(Math.abs(wx),Math.abs(wz))>66)continue
        const fy=exactFloorAt(wx,wz)
        if(Number.isFinite(fy)&&clearOfCollisions(wx,fy,wz)){found=[wx,fy,wz];break outer}
      }
    }
    if(found){
      const [wx,fy,wz]=found
      stops.push({
        name:'山野远眺',d:0,
        eye:[wx,fy+1.58,wz],
        target:[wx+18,fy+2.2,wz+6],
      })
    }
  }

  const seen=new Map()
  const unique=[],extra=[]
  const names=new Set()
  for(const s of stops.sort((p,q)=>p.d-q.d)){
    const key=s.name.endsWith('新村院里')?'院里':s.name
    if(names.has(key))extra.push(s)
    else {names.add(key);unique.push(s)}
  }
  // Reserve one walk through the nearest yard, even at a busy market
  // crossing with more distinct shop names than the navigator can list.
  const yard=unique.findIndex(s=>s.name.endsWith('新村院里'))
  if(yard>=9)unique.splice(8,0,unique.splice(yard,1)[0])
  return unique.concat(extra).slice(0,Math.max(5,Math.min(9,unique.length))).map(({name,eye,target})=>{
    const n=(seen.get(name)??0)+1
    seen.set(name,n)
    return [n>1?`${name}·${n}`:name,eye,target]
  })
}

export class V3WindowBuilder{
  constructor(seed){
    this.seed=seed>>>0
    this.gen='v3'
    this.survey=createSurvey(this.seed,world(this.seed))
    this.cache=new Map()
    this.proxyPhysicsCache=new Map()
  }
  touch(key,data){
    this.cache.delete(key)
    this.cache.set(key,data)
    while(this.cache.size>MAX_CACHE)this.cache.delete(this.cache.keys().next().value)
  }
  // Shared cache record preparation used by BOTH build() and buildRays() so supportCopy is NEVER dropped!
  extractCachedData(generated,full){
    const tile=generated.tile
    delete generated.tile
    if(full&&tile.support){
      generated.supportCopy={
        xyzQ:tile.support.xyzQ.slice(),
        kind:new Uint8Array(tile.support.kind),
        binStart:new Uint32Array(tile.support.binStart),
        binTri:new Uint32Array(tile.support.binTri),
      }
    }
    return {tile,data:generated}
  }
  build(a,b,resident=[],{needRays=true,exactSupportOnly=false}={}){
    const blocks=[], parts=[], fullEntries=[], known=new Set(resident)
    // A nonresident tile must be regenerated to replace its transferred mesh,
    // so keeping its metadata and ray buffers cannot avoid that work. Drop
    // obsolete entries, while retaining the displayed window for speculative
    // requests that may never be accepted.
    for(const key of this.cache.keys())if(!known.has(key))this.cache.delete(key)
    const metadata={collision:[],levels:[],lights:[],clocks:[],contacts:[],canopies:[]}
    const roads=[], mapItems=[], trees=[], transfers=[]

    for(const address of addresses(a,b,farRing)){
      const {i,j,x,z,key,full}=address
      let data=this.cache.get(key), tile=null
      if(!known.has(key)||(full&&!data)){
        const generated=compileV3Tile(this.survey,i,j,full,{exactSupportOnly})
        const extracted=this.extractCachedData(generated,full)
        tile=extracted.tile
        data=extracted.data
        for(const mesh of tile.meshes){
          prepareBlockMesh(mesh,transfers)
          transfers.push(mesh.data.buffer,mesh.index.buffer)
        }
        if(full&&tile.support){
          transfers.push(...transferListOf(tile.support))
        }
      }
      blocks.push({key,x,z,tile})
      if(!full)continue
      this.touch(key,data)
      for(const field in metadata){
        for(const [u,y,v,...tail] of data[field]){
          metadata[field].push([x+u,y,z+v,...tail])
        }
      }
      for(const r of data.roads)roads.push({...r,x:x+r.x,z:z+r.z})
      for(const item of data.mapItems)mapItems.push({...item,x:x+item.x,z:z+item.z})
      for(const [tx,tz] of data.trees)trees.push([x+tx,z+tz])
      const sampler=data.supportCopy?createSupportSampler(data.supportCopy,x,z):null
      fullEntries.push({x,z,compounds:data.compounds,ground36:data.ground36,sampler})
      parts.push({key,rays:data.rays,x,z})
    }

    // Window-level PROXY-ONLY structural physics (collision + walkable levels):
    // ONLY compounds owned by a proxy tile outside the active full ring whose footprint overhangs near the full ring
    // inject their exact shared-emitter collision & levels — NEVER duplicating full-owned compounds!
    const fullTiles=new Set()
    for(const {i,j,full} of addresses(a,b,farRing))if(full)fullTiles.add(`${i},${j}`)
    const originXQ=a*TILE_TICKS, originZQ=b*TILE_TICKS
    const corners=[
      this.survey.frame.pointToSurvey(originXQ-110*Q,originZQ-110*Q),
      this.survey.frame.pointToSurvey(originXQ+110*Q,originZQ-110*Q),
      this.survey.frame.pointToSurvey(originXQ-110*Q,originZQ+110*Q),
      this.survey.frame.pointToSurvey(originXQ+110*Q,originZQ+110*Q),
    ]
    let uLo=Infinity, uHi=-Infinity, vLo=Infinity, vHi=-Infinity
    for(const [uq,vq] of corners){
      const u=fromQ(uq), v=fromQ(vq)
      if(u<uLo)uLo=u; if(u>uHi)uHi=u; if(v<vLo)vLo=v; if(v>vHi)vHi=v
    }
    for(const comp of compoundsInBounds(this.survey.root,uLo,uHi,vLo,vHi)){
      const [dxQ,dzQ]=this.survey.frame.pointToDisplay(toQ(comp.su),toQ(comp.sv))
      const ti=Math.floor(dxQ/TILE_TICKS), tj=Math.floor(dzQ/TILE_TICKS)
      if(fullTiles.has(`${ti},${tj}`))continue // Owned by an active full tile -> real colliders & levels already emitted!
      const wx=fromQ(dxQ-originXQ), wz=fromQ(dzQ-originZQ)
      if(Math.max(Math.abs(wx),Math.abs(wz))>nearRing*blockSize+Math.max(...padExtents(comp))+2)continue
      let phys=this.proxyPhysicsCache.get(comp.id)
      if(phys){
        // Refresh LRU recency on hit!
        this.proxyPhysicsCache.delete(comp.id)
        this.proxyPhysicsCache.set(comp.id,phys)
      }else{
        const [fx,fz]=this.survey.frame.vecToDisplay(comp.faceU??0,comp.faceV??1)
        phys=extractCompoundPhysics(comp,buildCompoundSpec(comp),Math.atan2(fx,fz))
        while(this.proxyPhysicsCache.size>=64)this.proxyPhysicsCache.delete(this.proxyPhysicsCache.keys().next().value)
        this.proxyPhysicsCache.set(comp.id,phys)
      }
      for(const [u,y,v,...tail] of phys.collision)metadata.collision.push([wx+u,y,wz+v,...tail])
      for(const [u,y,v,...tail] of phys.levels)metadata.levels.push([wx+u,y,wz+v,...tail])
    }

    // A tower can overhang the full ring just like a compound. Keep all four
    // piers solid even when their owner only supplies the distant silhouette.
    const {root,frame}=this.survey
    for(const t of waterTowersInBounds(root,uLo,uHi,vLo,vHi)){
      const [x,z]=frame.pointToDisplay(toQ(t.u),toQ(t.v))
      if(fullTiles.has(`${Math.floor(x/TILE_TICKS)},${Math.floor(z/TILE_TICKS)}`))continue
      const wx=fromQ(x-originXQ),wz=fromQ(z-originZQ)
      if(Math.max(Math.abs(wx),Math.abs(wz))>nearRing*blockSize+t.radius)continue
      begin({diagnostics:false})
      emitWaterTower(t,wx,wz,t.yaw+frame.turn*Math.PI/2,false)
      metadata.collision.push(...finish().collision)
    }
    const landmarks=buildV3Landmarks(this.survey,a,b,fullEntries,metadata.collision)

    // 164 x 164 exact terrain elevation lookup: copy cached 36x36 slices for inner 144x144 full ring,
    // and sample the outer 10 m apron directly from finishedHeightAt!
    const ground=new Float32Array(164*164)
    const filled=new Uint8Array(164*164)
    for(const {x,z,ground36} of fullEntries){
      if(!ground36)continue
      const gx0=Math.round(x-18+82), gz0=Math.round(z-18+82)
      for(let lz=0;lz<TILE_SIZE;lz++){
        const gz=gz0+lz
        if(gz<0||gz>=164)continue
        for(let lx=0;lx<TILE_SIZE;lx++){
          const gx=gx0+lx
          if(gx<0||gx>=164)continue
          ground[gx+gz*164]=ground36[lz*TILE_SIZE+lx]
          filled[gx+gz*164]=1
        }
      }
    }
    // Reuse only apron samples: the full tiles use their support mesh and can
    // differ from finishedHeightAt. A window move retains much of the apron.
    const previous=this.groundApron
    const shiftX=previous?(a-previous.a)*TILE_SIZE:0
    const shiftZ=previous?(b-previous.b)*TILE_SIZE:0
    for(let gz=0;gz<164;gz++){
      const zQ=originZQ+toQ(gz-81.5)
      for(let gx=0;gx<164;gx++){
        const idx=gx+gz*164
        if(filled[idx])continue
        const px=gx+shiftX,pz=gz+shiftZ
        if(previous&&px>=0&&px<164&&pz>=0&&pz<164&&!previous.filled[px+pz*164]){
          ground[idx]=previous.ground[px+pz*164]
          continue
        }
        const xQ=originXQ+toQ(gx-81.5)
        const [uQ,vQ]=frame.pointToSurvey(xQ,zQ)
        ground[idx]=finishedHeightAt(root,fromQ(uQ),fromQ(vQ))
      }
    }
    // The outgoing ground buffer is transferred to the main thread.
    this.groundApron={a,b,filled,ground:ground.slice()}

    const fields=townFields({...metadata,ground},frame)
    fields.ground=ground
    for(const values of Object.values(fields))transfers.push(values.buffer)

    const rays=needRays?buildReflections(parts):null
    if(rays)transfers.push(rays.data.buffer)

    const message={
      seed:this.seed,
      gen:'v3',
      a,b,
      blocks,
      fields,
      rays,
      raysPending:!needRays,
      landmarks,
      roads,
      mapItems,
      trees,
      ...metadata,
      travelLimit:nearRing*blockSize-2,
    }
    return {message,transfers}
  }
  buildRays(a,b){
    const parts=[]
    for(const address of addresses(a,b,nearRing)){
      const {i,j,x,z,key}=address
      let data=this.cache.get(key)
      if(!data){
        const generated=compileV3Tile(this.survey,i,j,true)
        data=this.extractCachedData(generated,true).data
        this.touch(key,data)
      }
      parts.push({key,rays:data.rays,x,z})
    }
    const rays=buildReflections(parts)
    const transfers=rays?[rays.data.buffer]:[]
    return {message:{kind:'rays',seed:this.seed,gen:'v3',a,b,rays},transfers}
  }
}
