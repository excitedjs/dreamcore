// Phase 3 Dongfeng-Grade Urban Streetscape Emitter (L14/L15 Street Infrastructure & Life).
// Enforces strict carriageway clearance (roadAt >= halfW + 0.75), road-bounded drain/manhole stations,
// non-overlapping furniture reservations (>= 2.8 m), exact local grounding (finishedHeightAt),
// globally deduplicated 30 m utility poles with EXACT rotated crossarm sockets shared across full & proxy LODs,
// 4 unique overhead conductors (0 duplicates!), and v3-isolated grounded traffic lights!
import {local,seeded,lod,box,flat,column,wire,loop,rod,solid,ground,light,bladeLeaf,vary,rand,cross,unit as vunit,vadd,vmul,M,FX,TAU} from '../geometry.js'
import {child,unit,bits} from './seed.js'
import {toQ,fromQ,floorDiv} from './frame.js'
import {valleyAxisV} from './watershed.js'
import {roadAt,finishedHeightAt,SHELF_V,BACK_V} from './roads.js'
import {countyPlan} from './county.js'
import {compoundsInBounds} from './zoning.js'
import {lamp,pole,bench,tuft} from '../props.js'
import {busStop} from '../districts/street-furniture.js'
import {BASIN_PITCH} from './limits.js'

const P=BASIN_PITCH

// v3-isolated 1990s grounded cantilever traffic signal with embedded plinth (-0.35 m) & double-sided framed street blade.
// Kept isolated in v3/streetlife.js so legacy districts/civic.js stays 100% bit-identical!
function v3TrafficLight(){
  const post=0x484e4a, housing=0x2a2d2b
  // Concrete plinth embedded 0.35 m below local ground so sloped curbs NEVER expose a floating base!
  box(0,-0.02,0,0.46,0.66,0.46,0x7d7a72,M.stone)
  column(0,0.26,0,0.10,4.85,post,M.iron,8,0.085)
  solid(0,1.5,0,0.44,3.0,0.44)
  rod([0,4.82,0],[2.85,4.82,0],0.068,post,M.iron,6,0.056)
  rod([0,4.28,0],[0.78,4.82,0],0.036,post,M.iron,5,0.036)
  // Double-sided framed street-name blade with crisp white border & painted cross-arrow marks.
  box(1.18,4.82,0,1.16,0.34,0.04,0x274d84,M.paint)
  for(const faceZ of [-0.024,0.024]){
    box(1.18,4.97,faceZ,1.10,0.025,0.008,0xe6e1d3,M.paint)
    box(1.18,4.67,faceZ,1.10,0.025,0.008,0xe6e1d3,M.paint)
    box(0.64,4.82,faceZ,0.025,0.32,0.008,0xe6e1d3,M.paint)
    box(1.72,4.82,faceZ,0.025,0.32,0.008,0xe6e1d3,M.paint)
    box(1.18,4.85,faceZ,0.72,0.055,0.008,0xe6e1d3,M.paint)
    box(1.18,4.76,faceZ,0.46,0.032,0.008,0xd4cfc0,M.paint)
  }
  box(2.55,4.38,0,0.42,1.12,0.32,housing,M.iron)
  // Double-sided red/amber/green lenses & visors so oncoming traffic sees lit signals from BOTH directions!
  for(const faceS of [-1,1]){
    for(const [dy,col,glow] of [[0.32,0x7a1b16,0],[0,0x7a5c14,0],[-0.32,0x46e078,3.2]]){
      box(2.55,4.38+dy,faceS*0.17,0.22,0.22,0.04,col,M.plain,glow>0?FX.lamp:0,glow)
      box(2.55,4.38+dy+0.11,faceS*0.24,0.26,0.03,0.14,housing,M.iron)
    }
    light(2.55,4.06,faceS*0.32,0.42,1)
  }
}

// Muted 1990s summer olive-green palettes calibrated to match vegetation/stand.js hero trees under FX.foliage translucency!
const TREE_SPECIES={
  plane:{kind:0,tint:0x44622b,size:0.62,breadth:0.44,bark:0x6d5f4c},
  poplar:{kind:1,tint:0x4a6932,size:0.54,breadth:0.42,bark:0x837966},
  pagoda:{kind:2,tint:0x50682e,size:0.54,breadth:0.38,bark:0x675743},
  camphor:{kind:3,tint:0x345626,size:0.58,breadth:0.38,bark:0x645144},
  willow:{kind:4,tint:0x4e6830,size:0.68,breadth:0.20,bark:0x5f5342},
}
const UP=[0,1,0]

// Lush 3D-rolled feathery leaf-spray organic tree (ZERO cones, ZERO flat discs, ZERO winter sticks!).
// Full LOD anchors 140+ overlapping 3D-rolled summer leaves tightly onto 9 branch nodes (primary in detail=0, secondary in lod(1)).
// Proxy LOD uses 7 staggered multi-level deep olive-green 3D-rolled volumetric tufts (~58 tris total, matching hero trees seamlessly!).
export function emitOrganicTree(lx,y,lz,seed,full,{whitewash=false,species='plane',height=null,spread=null}={}){
  const sp=TREE_SPECIES[species]??TREE_SPECIES.plane
  const isWillow=species==='willow', isPoplar=species==='poplar'
  seeded(seed,()=>local(lx,y,lz,rand(0,TAU),()=>{
    const h=height??(6.8+rand(0,2.2))
    const r=(spread??(isPoplar?0.58:isWillow?1.08:0.96))*(2.0+h*0.18)
    const bark=vary(sp.bark,rand(0.9,1.1))
    const trunkTop=h*(isPoplar?0.42:0.46)

    // Rooted tapered trunk (+ iconic 1990s whitewashed lower trunk & WALKABLE concrete tree pit curb!)
    if(full&&whitewash){
      box(0,0.04,0,1.16,0.22,1.16,0x848178,M.stone)
      ground(0,0.15,0,1.16,1.16)
      flat(0,0.155,0,0.94,0.94,0x4c4639,M.soil)
    }
    column(0,-0.35,0,Math.max(0.14,h*0.023),trunkTop+0.35,bark,full?M.bark:M.wood,full?6:4,Math.max(0.09,h*0.015))
    if(whitewash)column(0,0.05,0,Math.max(0.15,h*0.024),1.15,0xd4d0c4,M.paint,full?6:4,Math.max(0.13,h*0.021))
    if(full)solid(0,1.2,0,0.42,2.4,0.42)

    if(!full){
      // Volumetric multi-tier proxy (~38 tris): tapered trunk up into 5 irregular staggered deep-olive 3D-rolled leaf tufts!
      for(let f=0;f<5;f++){
        const tier=f/4 // Stagger from lower skirt (0.20) up to irregular apex (0.94) — breaks up any umbrella cap!
        const az=f*2.39996+rand(-0.32,0.32)
        const pitch=isWillow?rand(-0.72,-0.18):rand(-0.42,0.58)
        const dir=vunit([Math.cos(az)*Math.cos(pitch),Math.sin(pitch),Math.sin(az)*Math.cos(pitch)])
        const across=vunit(cross(UP,dir))
        const norm=vunit(vadd(cross(dir,across),vmul(across,rand(-1.35,1.35))))
        const len=r*rand(0.76,1.12)*(1.08-0.22*tier)
        const cr=r*(0.12+0.36*(1-tier*0.65))*rand(0.75,1.15)
        const cy=trunkTop+(h-trunkTop)*(0.18+0.74*tier+rand(-0.06,0.06))
        const orig=[Math.cos(az+0.5)*cr-dir[0]*len*0.35,cy-dir[1]*len*0.35,Math.sin(az+0.5)*cr-dir[2]*len*0.35]
        const tip=vadd(orig,vmul(dir,len))
        const half=vmul(vunit(cross(norm,dir)),len*0.48)
        const fold=vmul(norm,len*0.18)
        const shade=(0.74+0.28*tier)*rand(0.88,1.08)
        bladeLeaf(orig,tip,half,fold,vary(sp.tint,shade),isWillow?0.9:0.57,sp.kind)
      }
      return
    }

    // Full LOD: 4 forked primary limbs + 9 branch nodes emitting 135 tightly-anchored lush 3D-rolled olive summer leaves!
    const nLimbs=4
    const tips=[]
    for(let b=0;b<nLimbs;b++){
      const a=b*TAU/nLimbs+rand(-0.36,0.36)
      const reach=r*rand(0.42,0.68), tipY=h*rand(0.62,0.90)
      const mid=[Math.cos(a)*reach*0.48,trunkTop+(tipY-trunkTop)*0.46,Math.sin(a)*reach*0.48]
      const tip=[Math.cos(a)*reach,tipY,Math.sin(a)*reach]
      rod([0,trunkTop*0.86,0],mid,0.082,bark,M.bark,5,0.05)
      rod(mid,tip,0.05,bark,M.bark,4,0.025)
      tips.push([tip,a,0.85],[mid,a+0.45,0.52])
    }
    tips.push([[rand(-0.18,0.18),h*0.92,rand(-0.18,0.18)],rand(0,TAU),1.0])

    for(let ti=0;ti<tips.length;ti++){
      const [rootPt,baseAz,tier]=tips[ti]
      for(let sIdx=0;sIdx<3;sIdx++){
        const nLeaves=5
        const emitShoot=()=>{
          const shootAz=baseAz+sIdx*2.15+rand(-0.48,0.48)
          const shootPitch=isWillow?rand(-0.82,-0.22):isPoplar?rand(0.12,0.62):rand(-0.26,0.46)
          const fwd=vunit([Math.cos(shootAz),shootPitch,Math.sin(shootAz)])
          // Keep shoots tightly anchored onto each branch node (0.16..0.34*r) so leaves form a lush connected crown (no floating specks!)
          const shootLen=r*rand(0.16,0.34)
          for(let j=0;j<nLeaves;j++){
            const t=0.05+0.95*(j/(nLeaves-1))
            const orig=vadd(rootPt,vmul(fwd,shootLen*t))
            const la=shootAz+(j%2?-1:1)*rand(0.55,1.85)
            const dir=vunit([Math.cos(la),rand(-0.68,0.62)+(isWillow?-1.10:0.06),Math.sin(la)])
            const len=sp.size*rand(0.82,1.32)*(1.08-0.16*t)
            const tip=vadd(orig,vmul(dir,len))
            const across=vunit(cross(UP,dir))
            const norm=vunit(vadd(cross(dir,across),vmul(across,rand(-1.25,1.25))))
            const half=vmul(vunit(cross(norm,dir)),len*sp.breadth)
            const fold=vmul(norm,len*0.14)
            const shade=(0.74+0.30*tier)*(0.86+0.18*t)*rand(0.86,1.12)
            bladeLeaf(orig,tip,half,fold,vary(sp.tint,shade),isWillow?0.95:0.57,sp.kind)
          }
        }
        if(sIdx>=1)lod(1,emitShoot)
        else emitShoot()
      }
    }
  }))
}
export function emitStreetTree(lx,y,lz,seed,full,whitewash=true){
  emitOrganicTree(lx,y,lz,seed,full,{whitewash,species:'plane'})
}

export function emitUrbanStreetlife(survey,bounds,ribbons,full,nearCompounds=[]){
  const {root,frame}=survey
  const {x0,x1,z0,z1,cx,cz}=bounds
  const streetNode=child(root,'streetlife',0)
  const reserved=[] // Non-overlapping furniture reservations [u, v, rad] in survey space!

  const ownsPt=(u,v)=>{
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(u),toQ(v))
    if(dxQ<x0||dxQ>=x1||dzQ<z0||dzQ>=z1)return null
    return {lx:fromQ(dxQ-cx),lz:fromQ(dzQ-cz)}
  }

  // Check whether a sidewalk coordinate (u, v) falls inside ANY compound entrance / landmark sightline corridor!
  const blocksSightlineIn=(u,v,list)=>{
    for(const c of list){
      const fv=c.faceV??1
      const frontV=c.sv+fv*(c.d*0.5)
      if(Math.abs(u-c.su)<5.2&&Math.abs(v-(frontV+fv*4.2))<6.8)return true
    }
    return false
  }

  // Reserve a non-overlapping sidewalk furniture spot strictly clear of ALL carriageways, entrances & neighboring furniture!
  const tryReserve=(u,v,rad=1.5)=>{
    const rd=roadAt(root,u,v)
    if(rd.kind!=='none'&&rd.dist<rd.halfW+0.75)return false
    if(blocksSightlineIn(u,v,nearCompounds))return false
    for(const [ru,rv,rr] of reserved){
      if(Math.hypot(u-ru,v-rv)<rad+rr)return false
    }
    reserved.push([u,v,rad])
    return true
  }

  // Exact curved E-W centerline & normal at ANY longitude u on valley row j (never drifts onto curved asphalt!).
  const ewFrame=(j,u,offsetV)=>{
    const v=valleyAxisV(root,j,u)+offsetV
    const dAxis=(valleyAxisV(root,j,u+6)-valleyAxisV(root,j,u-6))/12
    const inv=1/Math.hypot(1,dAxis)
    return {u,v,nx:-dAxis*inv,nv:inv,tx:inv,tz:dAxis*inv}
  }

  for(const rib of ribbons){
    const isEW=rib.axis==='ew', isBack=rib.axis==='back'
    if(!isEW&&!isBack)continue
    const rowJ=Number(rib.id.split('/')[isEW?2:3])
    if(!Number.isFinite(rowJ))continue
    const offsetV=isEW?SHELF_V:BACK_V
    const uMinRib=Math.min(rib.pts[0].u,rib.pts[rib.pts.length-1].u)
    const uMaxRib=Math.max(rib.pts[0].u,rib.pts[rib.pts.length-1].u)

    const isUrbanAt=u=>{
      const k=floorDiv(Math.floor(u),P)
      for(let kk=k-1;kk<=k+1;kk++){
        const c=countyPlan(root,kk,rowJ)
        if(Math.abs(u-c.seatU)<=c.coreRadiusU-4)return true
      }
      return false
    }
    const nearJunc=(u,side)=>{
      if(!rib.juncs)return false
      for(const jn of rib.juncs){
        const match=isBack?(jn.backSide===0||jn.backSide===side):(jn.side===0||jn.side===side)
        if(match&&Math.abs(u-jn.u)<6.5)return true
      }
      return false
    }

    // 1. Globally deduplicated 30 m Concrete Utility Poles + Single-Owner Overhead Power Wires!
    // Deterministically shifts any pole that falls inside a compound entrance / landmark sightline corridor!
    if(isEW){
      const p0=Math.floor((uMinRib-30)/30), p1=Math.ceil((uMaxRib+30)/30)
      const vMidEW=valleyAxisV(root,rowJ,(uMinRib+uMaxRib)*0.5)+SHELF_V
      // Query compounds ONCE for the entire pole span (deterministically identical across adjacent tiles!)
      const poleCompounds=compoundsInBounds(root,p0*30-28,p1*30+28,vMidEW-48,vMidEW+48)
      const poles=[]
      for(let pIdx=p0;pIdx<=p1;pIdx++){
        let u=pIdx*30
        if(!isUrbanAt(u)||nearJunc(u,-1))continue
        let ef=ewFrame(rowJ,u,SHELF_V)
        let pu=ef.u-ef.nx*(4.2+1.02), pv=ef.v-ef.nv*(4.2+1.02)
        if(blocksSightlineIn(pu,pv,poleCompounds)){
          let shifted=false
          for(const off of [5.8,-5.8,8.5,-8.5]){
            const u2=u+off
            if(!isUrbanAt(u2)||nearJunc(u2,-1))continue
            const ef2=ewFrame(rowJ,u2,SHELF_V)
            const pu2=ef2.u-ef2.nx*(4.2+1.02), pv2=ef2.v-ef2.nv*(4.2+1.02)
            if(!blocksSightlineIn(pu2,pv2,poleCompounds)){u=u2;ef=ef2;pu=pu2;pv=pv2;shifted=true;break}
          }
          if(!shifted)continue
        }
        const [pxQ,pzQ]=frame.pointToDisplay(toQ(pu),toQ(pv))
        const lx=fromQ(pxQ-cx), lz=fromQ(pzQ-cz)
        const py=finishedHeightAt(root,pu,pv)
        const topH=11.8
        const owned=pxQ>=x0&&pxQ<x1&&pzQ>=z0&&pzQ<z1
        const [txD,tzD]=frame.vecToDisplay(ef.tx,ef.tz)
        const yawRoad=Math.atan2(txD,tzD)
        reserved.push([pu,pv,1.8])
        poles.push({pIdx,lx,ly:py,lz,topH,owned,yawRoad})
        if(owned){
          if(full){
            const pNode=child(streetNode,'pole',rowJ,pIdx)
            local(lx,py-0.08,lz,yawRoad,()=>seeded(pNode.a,()=>pole(0,0,0,topH)))
          }else{
            // Lightweight proxy utility pole matching BOTH crossarms AND ceramic insulator sockets (0 mm wire gap across LODs!).
            local(lx,py-0.08,lz,yawRoad,()=>{
              column(0,0,0,0.16,topH,0x948d7e,M.stone,5,0.10)
              box(0,topH-0.26,0,2.16,0.12,0.14,0x4c483f,M.iron)
              box(0,topH-1.30,0,2.16,0.12,0.14,0x4c483f,M.iron)
              for(const xL of [-0.52,0.52])box(xL,topH-0.13,0,0.12,0.26,0.12,0xb1b2a3,M.plain)
              for(const xL of [-0.64,0.64])box(xL,topH-1.17,0,0.12,0.26,0.12,0xb1b2a3,M.plain)
            })
          }
        }
      }
      // Emit 4 UNIQUE conductors per pole-to-pole span (0 duplicates!), anchored directly to pole()'s EXACT
      // rotated insulator sockets: upper crossarm (xLocal=+-0.52, y=topH-0.04) & lower crossarm (xLocal=+-0.64, y=topH-1.08)!
      if(full){
        const poleSocket=(p,xL,yL)=>[
          p.lx+Math.cos(p.yawRoad)*xL,
          p.ly-0.08+yL,
          p.lz-Math.sin(p.yawRoad)*xL,
        ]
        for(let k=1;k<poles.length;k++){
          const a=poles[k-1], b=poles[k]
          if(!a.owned||b.pIdx!==a.pIdx+1)continue
          for(const xL of [-0.52,0.52]){
            wire(poleSocket(a,xL,a.topH-0.04),poleSocket(b,xL,b.topH-0.04),0.56,0.015)
          }
          for(const xL of [-0.64,0.64]){
            wire(poleSocket(a,xL,a.topH-1.08),poleSocket(b,xL,b.topH-1.08),0.70,0.018)
          }
        }
      }
    }

    // Reserve Main/Back street lamps, traffic lights & bus stops BEFORE branching on !full so
    // proxy and full street trees reserve the EXACT SAME spots (zero LOD tree pop-in/mismatch!).
    const tlSpots=[], lampSpots=[], busSpots=[], benchSpots=[]
    if(isEW&&rib.juncs){
      for(const jn of rib.juncs){
        if(jn.hw!==2.8)continue
        const tu=jn.u+4.6
        if(tu<uMinRib+1||tu>uMaxRib-1||!isUrbanAt(tu))continue
        const ef=ewFrame(rowJ,tu,SHELF_V)
        const tv=ef.v+ef.nv*(4.2+0.96), tU=ef.u+ef.nx*(4.2+0.96)
        const o=ownsPt(tU,tv)
        if(o&&tryReserve(tU,tv,1.6))tlSpots.push({tU,tv,o,ef})
      }
    }
    const s0=Math.floor(uMinRib/18), s1=Math.ceil(uMaxRib/18)
    for(let sIdx=s0;sIdx<=s1;sIdx++){
      const u=sIdx*18+9
      if(u<uMinRib+1||u>uMaxRib-1||!isUrbanAt(u))continue
      const ef=ewFrame(rowJ,u,offsetV)
      const hw=isEW?4.2:2.6
      const lampSide=isEW?(Math.abs(sIdx)%2===0?1:-1):-1
      if(!nearJunc(u,lampSide)){
        const lu=ef.u+lampSide*ef.nx*(hw+0.92), lv=ef.v+lampSide*ef.nv*(hw+0.92)
        const o=ownsPt(lu,lv)
        if(o&&tryReserve(lu,lv,1.4))lampSpots.push({sIdx,lu,lv,o,ef,lampSide})
      }
      const dNode=child(streetNode,'curb',rowJ,sIdx,isEW?0:1)
      if(isEW&&Math.abs(sIdx)%4===2&&u-5>=uMinRib+1&&!nearJunc(u-5,-1)){
        const efB=ewFrame(rowJ,u-5,SHELF_V)
        const bu=efB.u-efB.nx*(hw+1.05), bv=efB.v-efB.nv*(hw+1.05)
        const o=ownsPt(bu,bv)
        if(o&&tryReserve(bu,bv,2.2))busSpots.push({dNode,bu,bv,o,efB})
      }else if(unit(dNode,'bench',0)<0.22&&u+5<=uMaxRib-1&&!nearJunc(u+5,-1)){
        const efB=ewFrame(rowJ,u+5,offsetV)
        const bu=efB.u-efB.nx*(hw+0.95), bv=efB.v-efB.nv*(hw+0.95)
        const o=ownsPt(bu,bv)
        if(o&&tryReserve(bu,bv,1.4))benchSpots.push({dNode,bu,bv,o,efB})
      }
    }

    // 4. Continuous 1990s Whitewashed-Trunk Urban Street Trees (涂白行道树) matching identically in BOTH full & proxy!
    // Sightline clearance is enforced inside tryReserve() for ALL street trees, poles, lamps, benches & bus stops!
    const t0=Math.floor(uMinRib/16), t1=Math.ceil(uMaxRib/16)
    for(let tIdx=t0;tIdx<=t1;tIdx++){
      const u=tIdx*16+4
      if(u<uMinRib+1||u>uMaxRib-1||!isUrbanAt(u))continue
      const ef=ewFrame(rowJ,u,offsetV)
      const hw=isEW?4.2:2.6
      for(const side of (isEW?[-1,1]:[-1])){
        if(nearJunc(u,side))continue
        const tu=ef.u+side*ef.nx*(hw+0.88), tv=ef.v+side*ef.nv*(hw+0.88)
        const o=ownsPt(tu,tv)
        if(!o||!tryReserve(tu,tv,1.35))continue
        const ty=finishedHeightAt(root,tu,tv)
        const tNode=child(streetNode,'stree',rowJ,tIdx,side>0?1:0,isEW?0:1)
        emitStreetTree(o.lx,ty-0.02,o.lz,tNode.a,full)
      }
    }

    if(!full)continue

    // 2. Traffic Lights (pre-reserved above!)
    for(const {tU,tv,o,ef} of tlSpots){
      const ty=finishedHeightAt(root,tU,tv)
      const [txD,tzD]=frame.vecToDisplay(ef.tx,ef.tz)
      local(o.lx,ty-0.06,o.lz,Math.atan2(txD,tzD),()=>v3TrafficLight())
    }

    // 3. Street Lamps, Bus Stops, Benches, Storm Drains, Manholes & Curb Tufts!
    for(const {sIdx,lu,lv,o,ef,lampSide} of lampSpots){
      const ly=finishedHeightAt(root,lu,lv)
      if(ly+5.2>=23.8)continue
      const [nxD,nzD]=frame.vecToDisplay(ef.nx,ef.nv)
      const yawOut=Math.atan2(nxD,nzD)
      const lNode=child(streetNode,'lamp',rowJ,sIdx,isEW?0:1)
      const yawLamp=lampSide>0?yawOut+Math.PI:yawOut
      local(o.lx,ly-0.06,o.lz,0,()=>seeded(lNode.a,()=>lamp(0,0,yawLamp,5.15)))
    }
    for(const {dNode,bu,bv,o,efB} of busSpots){
      const by=finishedHeightAt(root,bu,bv)
      const [nxD,nzD]=frame.vecToDisplay(efB.nx,efB.nv)
      local(o.lx,by-0.06,o.lz,Math.atan2(nxD,nzD),()=>{
        box(0,-0.16,0,3.8,0.36,1.5,0x858178,M.stone)
        seeded(dNode.a,()=>busStop({style:bits(dNode,'bs',0)%3}))
      })
    }
    for(const {dNode,bu,bv,o,efB} of benchSpots){
      const by=finishedHeightAt(root,bu,bv)
      const [nxD,nzD]=frame.vecToDisplay(efB.nx,efB.nv)
      local(o.lx,by-0.04,o.lz,Math.atan2(nxD,nzD),()=>seeded(dNode.a,()=>bench(0,0,0)))
    }
    for(let sIdx=s0;sIdx<=s1;sIdx++){
      const u=sIdx*18+9
      if(u<uMinRib+1||u>uMaxRib-1||!isUrbanAt(u))continue
      const ef=ewFrame(rowJ,u,offsetV)
      const hw=isEW?4.2:2.6
      const [txD,tzD]=frame.vecToDisplay(ef.tx,ef.tz)
      const yawRoad=Math.atan2(txD,tzD)
      const dNode=child(streetNode,'curb',rowJ,sIdx,isEW?0:1)
      // Kerbside cast-iron storm drain grate + road manhole cover strictly verified ON actual asphalt carriageway!
      const dSide=(sIdx&1)?1:-1
      if(!nearJunc(u,dSide)){
        const du=ef.u+dSide*ef.nx*(hw-0.42), dv=ef.v+dSide*ef.nv*(hw-0.42)
        const rdD=roadAt(root,du,dv)
        const oD=rdD.kind!=='none'&&rdD.dist<=rdD.halfW-0.18?ownsPt(du,dv):null
        if(oD){
          const dy=finishedHeightAt(root,du,dv)
          local(oD.lx,dy+0.006,oD.lz,yawRoad,()=>{
            flat(0,0,0,0.34,0.62,0x747774,'drain')
            for(let k=-4;k<=4;k++)box(0,0.006,k*0.065,0.30,0.01,0.016,0x5a5d54,M.iron)
          })
        }
      }
      if(isEW&&Math.abs(sIdx)%2===0){
        const mu=ef.u+ef.nx*1.2, mv=ef.v+ef.nv*1.2
        const rdM=roadAt(root,mu,mv)
        const oM=rdM.kind!=='none'&&rdM.dist<=rdM.halfW-0.4?ownsPt(mu,mv):null
        if(oM){
          const my=finishedHeightAt(root,mu,mv)
          local(oM.lx,my+0.004,oM.lz,0,()=>{
            column(0,0,0,0.32,0.012,0x454a49,M.iron,16)
            loop(0,0.014,0,0.27,0.009,0x7d7b6a)
          })
        }
      }
      // Curb-edge grass tufts
      if(unit(dNode,'tuft',0)<0.55&&!nearJunc(u,dSide)){
        const tu=ef.u+dSide*ef.nx*(hw+1.22), tv=ef.v+dSide*ef.nv*(hw+1.22)
        const oT=ownsPt(tu,tv)
        if(oT)tuft(oT.lx,finishedHeightAt(root,tu,tv)+0.01,oT.lz,0.42,dNode.a)
      }
    }
  }
}
