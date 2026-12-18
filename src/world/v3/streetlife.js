// Phase 3 Dongfeng-Grade Urban Streetscape Emitter (L14/L15 Street Infrastructure & Life).
// Enforces strict carriageway clearance (roadAt >= halfW + 0.75), road-bounded drain/manhole stations,
// non-overlapping furniture reservations (>= 2.8 m), exact local grounding (finishedHeightAt),
// globally deduplicated 30 m utility poles with EXACT rotated crossarm sockets shared across full & proxy LODs,
// 4 unique overhead conductors (0 duplicates!), and v3-isolated grounded traffic lights!
import {local,seeded,box,flat,column,wire,loop,rod,solid,light,M,FX} from '../geometry.js'
import {child,unit,bits} from './seed.js'
import {toQ,fromQ,floorDiv} from './frame.js'
import {valleyAxisV} from './watershed.js'
import {roadAt,finishedHeightAt,SHELF_V,BACK_V} from './roads.js'
import {countyPlan} from './county.js'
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
  for(const [dy,col,glow] of [[0.32,0x7a1b16,0],[0,0x7a5c14,0],[-0.32,0x46e078,3.2]]){
    box(2.55,4.38+dy,0.17,0.22,0.22,0.04,col,M.plain,glow>0?FX.lamp:0,glow)
    box(2.55,4.38+dy,0.24,0.26,0.03,0.14,housing,M.iron)
  }
  light(2.55,4.06,0.32,0.42,1)
}

export function emitUrbanStreetlife(survey,bounds,ribbons,full){
  const {root,frame}=survey
  const {x0,x1,z0,z1,cx,cz}=bounds
  const streetNode=child(root,'streetlife',0)
  const reserved=[] // Non-overlapping furniture reservations [u, v, rad] in survey space!

  const ownsPt=(u,v)=>{
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(u),toQ(v))
    if(dxQ<x0||dxQ>=x1||dzQ<z0||dzQ>=z1)return null
    return {lx:fromQ(dxQ-cx),lz:fromQ(dzQ-cz)}
  }

  // Reserve a non-overlapping sidewalk furniture spot strictly clear of ALL carriageways & neighboring furniture!
  const tryReserve=(u,v,rad=1.5)=>{
    const rd=roadAt(root,u,v)
    if(rd.kind!=='none'&&rd.dist<rd.halfW+0.75)return false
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
        const match=isBack?(jn.backSide===side):(jn.side===side)
        if(match&&Math.abs(u-jn.u)<6.5)return true
      }
      return false
    }

    // 1. Globally deduplicated 30 m Concrete Utility Poles + Single-Owner Overhead Power Wires!
    // Emitted on BOTH full AND proxy (10-tri pole mast on proxy!) so wire endpoints NEVER dangle across LOD seams!
    if(isEW){
      const p0=Math.floor((uMinRib-30)/30), p1=Math.ceil((uMaxRib+30)/30)
      const poles=[]
      for(let pIdx=p0;pIdx<=p1;pIdx++){
        const u=pIdx*30
        if(!isUrbanAt(u)||nearJunc(u,-1))continue
        const ef=ewFrame(rowJ,u,SHELF_V)
        const pu=ef.u-ef.nx*(4.2+1.02), pv=ef.v-ef.nv*(4.2+1.02)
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

    if(!full)continue

    // 2. Traffic Lights at exact curved outer sidewalk corners of urban T-junctions (NEVER on asphalt, embedded plinth!).
    if(isEW&&rib.juncs){
      for(const jn of rib.juncs){
        if(jn.hw!==2.8)continue
        const tu=jn.u+4.6
        if(tu<uMinRib+1||tu>uMaxRib-1||!isUrbanAt(tu))continue
        const ef=ewFrame(rowJ,tu,SHELF_V)
        const tv=ef.v+ef.nv*(4.2+0.96), tU=ef.u+ef.nx*(4.2+0.96)
        const o=ownsPt(tU,tv)
        if(!o)continue
        if(!tryReserve(tU,tv,1.6))continue
        const ty=finishedHeightAt(root,tU,tv)
        const [txD,tzD]=frame.vecToDisplay(ef.tx,ef.tz)
        local(o.lx,ty-0.06,o.lz,Math.atan2(txD,tzD),()=>v3TrafficLight())
      }
    }

    // 3. Globally anchored 18 m Street Lamps, Bus Stops, Benches, Storm Drains, Manholes & Curb Tufts!
    // Strictly bounded within actual ribbon extents [uMinRib+1, uMaxRib-1] so NO drain or furniture lands on bare moss!
    const s0=Math.floor(uMinRib/18), s1=Math.ceil(uMaxRib/18)
    for(let sIdx=s0;sIdx<=s1;sIdx++){
      const u=sIdx*18+9 // Offset +9 m from 30 m poles -> avoids pole collisions cleanly!
      if(u<uMinRib+1||u>uMaxRib-1||!isUrbanAt(u))continue
      const ef=ewFrame(rowJ,u,offsetV)
      const hw=isEW?4.2:2.6
      const [txD,tzD]=frame.vecToDisplay(ef.tx,ef.tz)
      const [nxD,nzD]=frame.vecToDisplay(ef.nx,ef.nv)
      const yawRoad=Math.atan2(txD,tzD)
      const yawOut=Math.atan2(nxD,nzD)

      // Street Lamp on alternating sidewalks (verified non-overlapping & < 23.8 m probe ceiling!)
      const lampSide=isEW?(Math.abs(sIdx)%2===0?1:-1):-1
      if(!nearJunc(u,lampSide)){
        const lu=ef.u+lampSide*ef.nx*(hw+0.92), lv=ef.v+lampSide*ef.nv*(hw+0.92)
        const ly=finishedHeightAt(root,lu,lv)
        const o=ownsPt(lu,lv)
        if(o&&ly+5.2<23.8&&tryReserve(lu,lv,1.4)){
          const lNode=child(streetNode,'lamp',rowJ,sIdx,isEW?0:1)
          const yawLamp=lampSide>0?yawOut+Math.PI:yawOut
          local(o.lx,ly-0.06,o.lz,0,()=>seeded(lNode.a,()=>lamp(0,0,yawLamp,5.15)))
        }
      }

      // Bus Stop (every 72 m on north main-street sidewalk, embedded concrete curb pad!) or Sidewalk Bench
      const dNode=child(streetNode,'curb',rowJ,sIdx,isEW?0:1)
      if(isEW&&Math.abs(sIdx)%4===2&&u-5>=uMinRib+1&&!nearJunc(u-5,-1)){
        const efB=ewFrame(rowJ,u-5,SHELF_V)
        const bu=efB.u-efB.nx*(hw+1.05), bv=efB.v-efB.nv*(hw+1.05)
        const o=ownsPt(bu,bv)
        if(o&&tryReserve(bu,bv,2.2)){
          const by=finishedHeightAt(root,bu,bv)
          local(o.lx,by-0.06,o.lz,yawOut,()=>{
            // Concrete foundation pad beneath bus shelter so legs NEVER float on sloped verges!
            box(0,-0.16,0,3.8,0.36,1.5,0x858178,M.stone)
            seeded(dNode.a,()=>busStop({style:bits(dNode,'bs',0)%3}))
          })
        }
      }else if(unit(dNode,'bench',0)<0.22&&u+5<=uMaxRib-1&&!nearJunc(u+5,-1)){
        const efB=ewFrame(rowJ,u+5,offsetV)
        const bu=efB.u-efB.nx*(hw+0.95), bv=efB.v-efB.nv*(hw+0.95)
        const o=ownsPt(bu,bv)
        if(o&&tryReserve(bu,bv,1.4)){
          const by=finishedHeightAt(root,bu,bv)
          local(o.lx,by-0.04,o.lz,yawOut,()=>seeded(dNode.a,()=>bench(0,0,0)))
        }
      }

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
