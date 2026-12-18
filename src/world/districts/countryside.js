import {M,FX,TAU,flat,quad,triangle,box,column,rod,solid,seeded,rand,vary,local,bladeLeaf} from '../geometry.js'
import {grassFan,shrubSpray} from '../vegetation/understory.js'
import {key,stream} from '../world-seed.js'
import {mountainField} from '../terrain.js'
import {highwayDistance} from '../region.js'

const EDGE=18, SIZE=36, ROAD=-.071, WATER=-.36, BRIDGE_Y=.055
const CELL=19.5, CANAL_NS=76, CANAL_EW=88
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
const clampWidth=n=>Math.max(0,Math.min(36,Number.isFinite(n)?n:0))

function hash2(seed,a,b){
  let x=(seed^Math.imul(a|0,0x9e3779b1)^Math.imul(b|0,0x85ebca6b)^0x27d4eb2d)>>>0
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}
const u01=h=>h/4294967296

function worldPhases(worldSeed){
  const s=worldSeed>>>0
  return {
    p1:u01(hash2(s,11,3))*TAU, p2:u01(hash2(s,23,7))*TAU,
    p3:u01(hash2(s,37,13))*TAU, p4:u01(hash2(s,53,19))*TAU,
    q1:u01(hash2(s,71,29))*TAU, q2:u01(hash2(s,89,31))*TAU,
    q3:u01(hash2(s,101,41))*TAU, q4:u01(hash2(s,127,47))*TAU
  }
}

function warpPoint(ph,X,Z){
  return [
    X+3.2*Math.sin(Z/24+ph.p1)+1.45*Math.sin((X+Z)/13.5+ph.p2),
    Z+3.2*Math.sin(X/26+ph.p3)+1.45*Math.sin((X-Z)/14.5+ph.p4)
  ]
}

// Continuous domain-warped Voronoi field in global metres. Adjacent field tiles
// evaluate the exact same cell sites so dikes and paddies cross 36 m seams seamlessly.
function voronoiAt(worldSeed,ph,X,Z){
  const [wx,wz]=warpPoint(ph,X,Z)
  const gx=Math.floor(wx/CELL), gz=Math.floor(wz/CELL)
  let d0=1e9, d1=1e9, h0=0, sx0=0, sz0=0
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
    const cx=gx+dx, cz=gz+dz
    const h=hash2(worldSeed,cx*17+3,cz*31+5)
    const sx=(cx+.16+.68*u01(h))*CELL
    const sz=(cz+.16+.68*u01(hash2(h,cx,cz)))*CELL
    const dist=Math.hypot(wx-sx,wz-sz)
    if(dist<d0){d1=d0;d0=dist;h0=h;sx0=sx;sz0=sz}
    else if(dist<d1){d1=dist}
  }
  const edgeDist=(d1-d0)*.5
  return {edgeDist,hash:h0,sx:sx0,sz:sz0}
}

// Continuous meandering irrigation canal network in global coordinates.
function rawCanal(worldSeed,ph,X,Z){
  let best=1e9, tx=0, tz=1, hwBest=1
  // Primary N-S meandering canals
  const bx=Math.round(X/CANAL_NS)
  for(let b=bx-1;b<=bx+1;b++){
    const h=hash2(worldSeed,b,0x1a3)
    if(u01(h)>.72)continue
    const base=b*CANAL_NS+(u01(hash2(h,1,2))-.5)*34
    const pA=u01(hash2(h,3,4))*TAU, pB=u01(hash2(h,5,6))*TAU
    const cx=base+9.2*Math.sin(Z/34+pA)+3.6*Math.sin(Z/14.5+pB)
    const dxdz=(9.2/34)*Math.cos(Z/34+pA)+(3.6/14.5)*Math.cos(Z/14.5+pB)
    const invLen=1/Math.hypot(dxdz,1)
    const hw=.92+.26*Math.sin(Z/18+pA)
    const dist=Math.abs(X-cx)*invLen-hw
    if(dist<best){best=dist;tx=dxdz*invLen;tz=invLen;hwBest=hw}
  }
  // Secondary E-W branch canals
  const bz=Math.round(Z/CANAL_EW)
  for(let b=bz-1;b<=bz+1;b++){
    const h=hash2(worldSeed,0x5b7,b)
    if(u01(h)>.52)continue
    const base=b*CANAL_EW+(u01(hash2(h,7,8))-.5)*38
    const pA=u01(hash2(h,9,10))*TAU, pB=u01(hash2(h,11,12))*TAU
    const cz=base+7.4*Math.sin(X/29+pA)+2.7*Math.sin(X/12.5+pB)
    const dzdx=(7.4/29)*Math.cos(X/29+pA)+(2.7/12.5)*Math.cos(X/12.5+pB)
    const invLen=1/Math.hypot(1,dzdx)
    const hw=.68+.19*Math.sin(X/16+pA)
    const dist=Math.abs(Z-cz)*invLen-hw
    if(dist<best){best=dist;tx=invLen;tz=dzdx*invLen;hwBest=hw}
  }
  return {dist:best,tx,tz,hw:hwBest}
}

// Smoothly clamp terrain relief & canals to zero near roads, village yards, and
// any tile border/corner shared with a non-fields neighbour (town, river, lake, village).
function boundaryMask(cfg,x,z){
  let d=1e9
  if(cfg.north>0)d=Math.min(d,z-(-EDGE+cfg.north))
  else if(!cfg.openN)d=Math.min(d,z+EDGE)
  if(cfg.west>0)d=Math.min(d,x-(-EDGE+cfg.west))
  else if(!cfg.openW)d=Math.min(d,x+EDGE)
  if(!cfg.openS)d=Math.min(d,EDGE-z)
  if(!cfg.openE)d=Math.min(d,EDGE-x)
  if(cfg.village)d=Math.min(d,z-2.1)
  if(!cfg.openNW)d=Math.min(d,Math.hypot(x+EDGE,z+EDGE))
  if(!cfg.openNE)d=Math.min(d,Math.hypot(EDGE-x,z+EDGE))
  if(!cfg.openSW)d=Math.min(d,Math.hypot(x+EDGE,EDGE-z))
  if(!cfg.openSE)d=Math.min(d,Math.hypot(EDGE-x,EDGE-z))
  return smooth((d-1.55)/2.2)
}

// Globally continuous 3D macro elevation across countryside tiles, smoothly anchored
// to non-rural borders (bilinear sloped towns, rivers, lakes) with 0.000 mm seam error.
function macroState(cfg,x,z){
  if(!cfg.terrain)return {my:0,mm:0}
  const u=clamp((x+EDGE)/SIZE,0,1), v=clamp((z+EDGE)/SIZE,0,1)
  const aN=cfg.h00*(1-u)+cfg.h10*u, aS=cfg.h01*(1-u)+cfg.h11*u
  const aW=cfg.h00*(1-v)+cfg.h01*v, aE=cfg.h10*(1-v)+cfg.h11*v
  let mm=1, wSum=0, aSum=0
  const addBorder=(dist,elev)=>{
    mm=Math.min(mm,smooth(dist/18))
    if(dist<26){const wt=1/(dist*dist+1e-6);wSum+=wt;aSum+=wt*elev}
  }
  if(!cfg.ruralN)addBorder(z+EDGE,aN)
  if(!cfg.ruralS)addBorder(EDGE-z,aS)
  if(!cfg.ruralW)addBorder(x+EDGE,aW)
  if(!cfg.ruralE)addBorder(EDGE-x,aE)
  if(!cfg.ruralNW)addBorder(Math.hypot(x+EDGE,z+EDGE),cfg.h00)
  if(!cfg.ruralNE)addBorder(Math.hypot(EDGE-x,z+EDGE),cfg.h10)
  if(!cfg.ruralSW)addBorder(Math.hypot(x+EDGE,EDGE-z),cfg.h01)
  if(!cfg.ruralSE)addBorder(Math.hypot(EDGE-x,EDGE-z),cfg.h11)
  const anchor=wSum>0?aSum/wSum:0
  const X=cfg.ox+x, Z=cfg.oz+z
  const dHwy=highwayDistance(cfg.worldSeed,X,Z)
  const hwyDamp=1-smooth((dHwy-14)/48)
  const mf=mountainField(cfg.worldSeed,X,Z,hwyDamp)
  return {my:anchor*(1-mm)+mf*mm,mm}
}
function macroElev(cfg,x,z){return macroState(cfg,x,z).my}

// Continuous S-curving rural road centerline (straightens smoothly to 0 at urban & river borders).
function roadCenterZ(cfg,x){
  const base=-EDGE+cfg.north*.5
  if(!cfg.terrain||cfg.north<=0)return base
  const mm=macroState(cfg,x,base).mm
  const X=cfg.ox+x
  const wave=2.4+1.65*Math.sin(X/38+cfg.ph.p1)+.75*Math.cos(X/18+cfg.ph.p2)
  return base+wave*mm
}
function roadCenterX(cfg,z){
  const base=-EDGE+cfg.west*.5
  if(!cfg.terrain||cfg.west<=0)return base
  const mm=macroState(cfg,base,z).mm
  const Z=cfg.oz+z
  const wave=2.4+1.65*Math.sin(Z/38+cfg.ph.p3)+.75*Math.cos(Z/18+cfg.ph.p4)
  return base+wave*mm
}
function roadDist(cfg,x,z){
  let d=1e9
  if(cfg.north>0)d=Math.min(d,Math.abs(z-roadCenterZ(cfg,x))-cfg.north*.5)
  if(cfg.west>0)d=Math.min(d,Math.abs(x-roadCenterX(cfg,z))-cfg.west*.5)
  return d
}
export function countryRoadZ(item,x){
  const cfg=makeConfig(item)
  return roadCenterZ(cfg,x)
}

// Smooth village yard blend weight: flat across the angled hamlet courtyard,
// tapering cleanly to 0 at all four outer borders & along the curved road edge.
function villageWeight(cfg,x,z){
  if(!cfg.village||!cfg.terrain)return 0
  const minZ=cfg.north>0?-EDGE+cfg.north+5.2:-14.5
  const minX=cfg.west>0?-EDGE+cfg.west+5.2:-15.2
  const wx=Math.min(smooth((x-minX)/2.4),smooth((16.8-x)/2.4))
  const wz=Math.min(smooth((z-minZ)/2.2),smooth((10.5-z)/4.2))
  return wx*wz
}

function makeConfig(item){
  const seed=item.seed>>>0, family=item.family>>>0, worldSeed=(item.worldSeed??0)>>>0
  const north=clampWidth(item.north), west=clampWidth(item.west)
  const village=!!item.village, i=item.i??0, j=item.j??0
  const terrain=!!item.terrain
  const openN=!village&&!north&&!!item.openN
  const openS=!village&&!!item.openS
  const openW=!village&&!west&&!!item.openW
  const openE=!village&&!!item.openE
  const openNW=openN&&openW&&!!item.openNW
  const openNE=openN&&openE&&!!item.openNE
  const openSW=openS&&openW&&!!item.openSW
  const openSE=openS&&openE&&!!item.openSE
  const ph=worldPhases(worldSeed)
  const ox=i*SIZE+EDGE, oz=j*SIZE+EDGE
  const palette=stream(key(family,'countryside/crops'))
  const phase=Math.floor(palette(0,5))
  const cfg={seed,family,worldSeed,north,west,village,terrain,i,j,ox,oz,ph,phase,
    openN,openS,openW,openE,openNW,openNE,openSW,openSE,
    ruralN:item.ruralN??true,ruralS:item.ruralS??true,ruralW:item.ruralW??true,ruralE:item.ruralE??true,
    ruralNW:item.ruralNW??true,ruralNE:item.ruralNE??true,ruralSW:item.ruralSW??true,ruralSE:item.ruralSE??true,
    h00:item.h00??0,h10:item.h10??0,h01:item.h01??0,h11:item.h11??0,
    southRoad:!!item.southRoad,eastRoad:!!item.eastRoad,villageY:0,
    pond:null,bridge:null,structures:[],trees:[]}
  if(village&&terrain){
    cfg.villageY=Math.round(macroElev(cfg,1.5,1.0)*100)/100
  }

  // Optional organic farm pond in flat valley open fields clear of canals and borders.
  if(!village){
    const pr=stream(key(seed,'countryside/pond'))
    if(pr()<.15){
      const px=pr(-5.5,5.5), pz=pr(-3.5,5.5)
      if(boundaryMask(cfg,px,pz)>.92&&macroElev(cfg,px,pz)<.85&&rawCanal(worldSeed,ph,ox+px,oz+pz).dist>6.5){
        cfg.pond={x:px,z:pz,rx:pr(4.2,5.6),rz:pr(3.5,4.8),a:pr(0,TAU),b:pr(0,TAU)}
      }
    }
  }

  const waterDistRaw=(x,z)=>{
    const m=boundaryMask(cfg,x,z)
    const my=macroElev(cfg,x,z)
    const slopeDry=cfg.terrain?smooth((my-.7)/1.1)*8.0:0
    let wd=rawCanal(worldSeed,ph,ox+x,oz+z).dist+(1-smooth((m-.3)/.52))*5.5+slopeDry
    if(cfg.pond){
      const dx=x-cfg.pond.x, dz=z-cfg.pond.z
      const ang=Math.atan2(dz/cfg.pond.rz,dx/cfg.pond.rx)
      const edge=1+.085*Math.sin(3*ang+cfg.pond.a)+.05*Math.sin(5*ang+cfg.pond.b)
      const pd=(Math.hypot(dx/cfg.pond.rx,dz/cfg.pond.rz)-edge)*Math.min(cfg.pond.rx,cfg.pond.rz)
      wd=Math.min(wd,pd+slopeDry)
    }
    return wd
  }
  cfg.waterDist=waterDistRaw

  // Optional stone slab footbridge where a meandering valley canal crosses the interior.
  // Measure actual terrain height on BOTH banks (including ponds & paddy dips!) so
  // both ends land smoothly on dry ground (step <= 0.14m).
  if(!village){
    let bestC=null, bestScore=1e9
    for(let gz=-9;gz<=9;gz+=3)for(let gx=-9;gx<=9;gx+=3){
      if(boundaryMask(cfg,gx,gz)<.88)continue
      if(cfg.terrain&&macroElev(cfg,gx,gz)>.65)continue
      const c=rawCanal(worldSeed,ph,ox+gx,oz+gz)
      const sc=Math.abs(c.dist+c.hw)+Math.hypot(gx,gz)*.05
      if(c.dist<-.25&&sc<bestScore){bestScore=sc;bestC={x:gx,z:gz,tx:c.tx,tz:c.tz,hw:c.hw}}
    }
    if(bestC&&stream(key(seed,'countryside/bridge'))()<.62){
      const nx=-bestC.tz, nz=bestC.tx
      let cx=bestC.x, cz=bestC.z
      for(let s=0;s<4;s++){
        const c0=rawCanal(worldSeed,ph,ox+cx,oz+cz).dist
        const cP=rawCanal(worldSeed,ph,ox+cx+nx*.2,oz+cz+nz*.2).dist
        const step=cP<c0?.25:-.25
        const cn=rawCanal(worldSeed,ph,ox+cx+nx*step,oz+cz+nz*step).dist
        if(cn<c0){cx+=nx*step;cz+=nz*step}
      }
      const findBank=dir=>{
        for(let d=.9;d<=5.2;d+=.2){
          const bx=cx+nx*dir*d, bz=cz+nz*dir*d
          if(Math.abs(bx)>14.6||Math.abs(bz)>14.6)return null
          if(waterDistRaw(bx,bz)<1.25)continue
          if(waterDistRaw(bx+nx*dir*1.0,bz+nz*dir*1.0)<1.1)continue
          if(waterDistRaw(bx+nx*dir*1.6,bz+nz*dir*1.6)<.85)continue
          const y=evalTerrain(cfg,bx,bz).y
          const yOut=evalTerrain(cfg,bx+nx*dir*.6,bz+nz*dir*.6).y
          const yFar=evalTerrain(cfg,bx+nx*dir*1.2,bz+nz*dir*1.2).y
          if(y>=-.14&&y<=.25&&yOut>=-.16&&yOut<=.28&&yFar>=-.20&&yFar<=.35)return {d:d+.35,y}
        }
        return null
      }
      const pPos=findBank(1), pNeg=findBank(-1)
      if(pPos&&pNeg&&boundaryMask(cfg,cx,cz)>.85){
        const shift=(pPos.d-pNeg.d)*.5
        const bx=cx+nx*shift, bz=cz+nz*shift
        const span=pPos.d+pNeg.d
        if(Math.abs(bx)<11.0&&Math.abs(bz)<11.0&&span<=9.0&&boundaryMask(cfg,bx,bz)>.82){
          const ramp=.95, endOff=span*.5+ramp
          const yPos=evalTerrain(cfg,bx+bestC.tz*endOff,bz-bestC.tx*endOff).y
          const yNeg=evalTerrain(cfg,bx-bestC.tz*endOff,bz+bestC.tx*endOff).y
          if(Math.abs(yPos-BRIDGE_Y)<=.28&&Math.abs(yNeg-BRIDGE_Y)<=.28){
            cfg.bridge={x:bx,z:bz,yaw:Math.atan2(bestC.tx,bestC.tz),span,halfW:1.0,
              ramp,yPos,yNeg}
          }
        }
      }
    }
  }

  const minX=-EDGE+Math.max(west,1.6)+2.2, minZ=-EDGE+Math.max(north,1.6)+2.2
  const validProp=(x,z,pad=2.4)=>{
    if(x<minX||x>15.2-pad||z<(village?5.2:minZ)||z>15.2-pad)return false
    if(cfg.terrain&&roadDist(cfg,x,z)<pad+1.4)return false
    if(waterDistRaw(x,z)<pad+.9)return false
    if(cfg.bridge&&onBridge(cfg.bridge,x,z,pad+2.4,pad+2.2))return false
    if(cfg.structures.some(s=>Math.hypot(x-s.x,z-s.z)<pad+s.r))return false
    return true
  }

  // Place rural anchors deterministically from tile seed (never family).
  // Keep greenhouses & haystacks on flat valley/gentle terrace slopes (never steep mountain flanks!).
  const sr=stream(key(seed,'countryside/structures'))
  const centerMy=macroElev(cfg,0,0)
  const localSlope=(x,z)=>Math.hypot(macroElev(cfg,x+3,z)-macroElev(cfg,x-3,z),macroElev(cfg,x,z+3)-macroElev(cfg,x,z-3))/6
  if(!village&&!cfg.pond&&centerMy<2.5&&sr()<.14){
    for(let t=0;t<10;t++){
      const gx=sr(-8.5,8.5), gz=sr(-7.5,8.5)
      if(!validProp(gx,gz,4.5))continue
      if(cfg.terrain&&(macroElev(cfg,gx,gz)>2.2||localSlope(gx,gz)>.12))continue
      const v=voronoiAt(worldSeed,ph,ox+gx,oz+gz)
      const yaw=((v.hash&255)/256)*Math.PI
      cfg.structures.push({type:'greenhouse',x:gx,z:gz,yaw,length:sr(7.6,9.4),width:sr(3.4,4.1),r:5.2})
      break
    }
  }
  if(centerMy<2.5&&sr()<.18){
    // Irrigation pump houses ONLY belong beside an actual valley canal or pond bank (no dry-field pumps!).
    for(let t=0;t<18;t++){
      const px=sr(-10.5,11.5), pz=sr(village?5:-9.5,11.5)
      const wd=waterDistRaw(px,pz)
      if(wd<1.6||wd>4.5)continue
      if(px<minX||px>13.0||pz<(village?4.2:minZ)||pz>13.0)continue
      if(cfg.bridge&&Math.hypot(px-cfg.bridge.x,pz-cfg.bridge.z)<5.4)continue
      if(cfg.structures.some(s=>Math.hypot(px-s.x,pz-s.z)<2.3+s.r))continue
      const c=rawCanal(worldSeed,ph,ox+px,oz+pz)
      cfg.structures.push({type:'pump',x:px,z:pz,yaw:Math.atan2(c.tx,c.tz),r:2.3})
      break
    }
  }
  if(centerMy<3.5&&sr()<.24){
    for(let t=0;t<8;t++){
      const hx=sr(-11,11.5), hz=sr(village?4.5:-10,11.5)
      if(!validProp(hx,hz,2.1))continue
      if(cfg.terrain&&(macroElev(cfg,hx,hz)>3.2||localSlope(hx,hz)>.16))continue
      const first={type:'haystack',x:hx,z:hz,yaw:sr(0,TAU),radius:sr(1.25,1.52),height:sr(2.1,2.65),r:1.8}
      cfg.structures.push(first)
      // Place companion smaller haystack at 3.2m clear of the primary stack.
      const ang=sr(0,TAU), hx2=hx+Math.cos(ang)*3.2, hz2=hz+Math.sin(ang)*3.2
      if(sr()<.48&&hx2>minX&&hx2<13.5&&hz2>(village?4.5:minZ)&&hz2<13.5&&waterDistRaw(hx2,hz2)>2.2&&
        !(cfg.bridge&&onBridge(cfg.bridge,hx2,hz2,3.4,2.8))&&
        cfg.structures.slice(0,-1).every(s=>Math.hypot(hx2-s.x,hz2-s.z)>1.8+s.r)){
        cfg.structures.push({type:'haystack',x:hx2,z:hz2,yaw:sr(0,TAU),radius:sr(.95,1.12),height:sr(1.65,2.0),r:1.4})
      }
      break
    }
  }

  // Exposed 3D layered rock outcrops & boulders on steep mountain flanks and ridge shoulders.
  if(cfg.terrain&&!village&&(centerMy>3.2||localSlope(0,0)>.30)){
    const rr=stream(key(seed,'countryside/rocks'))
    const wantR=centerMy>10?Math.floor(rr(3,6)):Math.floor(rr(2,5))
    for(let k=0;k<wantR*5&&cfg.structures.length<wantR+2;k++){
      const rx=rr(-12.2,12.2), rz=rr(-12.2,12.2)
      if(roadDist(cfg,rx,rz)<3.4)continue
      if(waterDistRaw(rx,rz)<2.2)continue
      const rmy=macroElev(cfg,rx,rz), rsl=localSlope(rx,rz)
      if(rmy<2.6&&rsl<.30)continue
      if(cfg.structures.some(s=>Math.hypot(rx-s.x,rz-s.z)<3.2+s.r))continue
      const size=rr(1.8,3.6)*(rsl>.42?1.25:1.0)
      cfg.structures.push({type:'rock',x:rx,z:rz,yaw:rr(0,TAU),size,tilt:rr(-.24,.24),
        seed:key(seed,'rock/'+k),r:size*.75})
    }
  }

  // Natural field-margin, pond-bank & dense mountain woodland forests (never planted on sheer cliffs!).
  const tr=stream(key(seed,'countryside/trees'))
  if(cfg.terrain&&!village&&centerMy>3.2){
    const want=centerMy>12?Math.floor(tr(9,14)):Math.floor(tr(7,11))
    for(let k=0;k<want*5&&cfg.trees.length<want;k++){
      const fx=tr(-13.2,13.2), fz=tr(-13.2,13.2)
      if(roadDist(cfg,fx,fz)<3.0)continue
      if(waterDistRaw(fx,fz)<1.8)continue
      if(localSlope(fx,fz)>.54)continue
      if(cfg.structures.some(s=>Math.hypot(fx-s.x,fz-s.z)<2.6+s.r))continue
      if(cfg.trees.some(t=>Math.hypot(fx-t.x,fz-t.z)<4.8))continue
      cfg.trees.push({x:fx,z:fz,species:tr.pick(['camphor','camphor','pagoda','plane']),
        height:tr(7.8,13.0),width:tr(.76,1.04),seed:key(seed,'mount/tree/'+cfg.trees.length)})
    }
  }else if(cfg.pond){
    const ang=tr(0,TAU), dist=Math.max(cfg.pond.rx,cfg.pond.rz)+1.5
    const tx=cfg.pond.x+Math.cos(ang)*dist, tz=cfg.pond.z+Math.sin(ang)*dist
    if(tx>minX&&tx<14.6&&tz>minZ&&tz<14.6&&waterDistRaw(tx,tz)>1.2&&!(cfg.bridge&&onBridge(cfg.bridge,tx,tz,3.6,3.0))){
      cfg.trees.push({x:tx,z:tz,species:tr.pick(['willow','willow','camphor']),
        height:tr(6.8,9.4),width:tr(.58,.72),seed:key(seed,'pond/tree')})
    }
  }else if(tr()<.68){
    for(let attempt=0;attempt<12;attempt++){
      const tx=tr(minX+.6,14.2), tz=tr(village?5.2:minZ+.6,14.2)
      if(!validProp(tx,tz,2.8))continue
      const count=tr()<.44?2:1
      for(let n=0;n<count;n++){
        const tStream=stream(key(seed,'field/tree/'+n+'/placement'))
        const ox2=n?tStream(-3.4,3.4):0, oz2=n?tStream(-3.4,3.4):0
        if(n&&Math.hypot(ox2,oz2)<2.4)continue
        const fx=clamp(tx+ox2,minX+.5,14.5), fz=clamp(tz+oz2,village?5.0:minZ+.5,14.5)
        if(n&&!validProp(fx,fz,2.2))continue
        cfg.trees.push({x:fx,z:fz,species:tStream.pick(['poplar','camphor','plane','pagoda']),
          height:tStream(6.4,9.3),width:tStream(.48,.66),seed:key(seed,'field/tree/'+n)})
      }
      break
    }
  }
  return cfg
}

// Evaluate terrain properties at local tile coordinate (x, z).
// Heights depend strictly on (worldSeed, cfg geometry), NEVER on crop family.
function evalTerrain(cfg,x,z){
  const X=cfg.ox+x, Z=cfg.oz+z
  const m=boundaryMask(cfg,x,z)
  const v=voronoiAt(cfg.worldSeed,cfg.ph,X,Z)
  const wd=cfg.waterDist(x,z)
  const dikeHalf=.62+.14*Math.sin(X/7.3+Z/8.7+cfg.ph.p1)
  const slopeW=.52
  const ms=macroState(cfg,x,z)
  let my=ms.my
  const rawMy=my
  const rd=cfg.terrain?roadDist(cfg,x,z):1e9
  // Contoured agricultural terraces (梯田) wrapping organically along mid-elevation hillsides (2..15 m),
  // faded cleanly at borders and along curved mountain roads so seams match to 0.000 mm.
  const roadClear=cfg.terrain?smooth((rd-.4)/2.2):1
  if(cfg.terrain&&my>1.6&&my<16.0&&ms.mm>0&&m>0&&roadClear>0){
    const tBand=smooth((my-1.6)/1.8)*(1-smooth((my-12.0)/4.0))*ms.mm*m*roadClear
    const stepH=2.1, uT=my/stepH, fT=uT-Math.floor(uT)
    const terraced=(Math.floor(uT)+smooth((fT-.14)/.34))*stepH
    my+=((terraced-my)*.38)*tBand
  }
  const flatValley=cfg.terrain?1-smooth((rawMy-.7)/1.1):1
  // Gently rolling countryside micro-relief, flattened smoothly near boundaries.
  const hill=(.20*Math.sin(X/47+cfg.ph.p2)*Math.cos(Z/53+cfg.ph.p4)+
    .10*Math.sin((X*.7-Z*.7)/29+cfg.ph.p1))*m*roadClear
  // Subtle per-parcel terracing (invariant to family!).
  const terrace=(((v.hash>>>8)%5)-2)*.038*m*flatValley*roadClear
  const raisedBed=(v.hash%5)===3
  const basinDrop=(raisedBed?-.015:-.14)*smooth((v.edgeDist-dikeHalf)/slopeW)*m*flatValley*roadClear
  let y=my+hill+terrace+basinDrop
  if(cfg.village&&cfg.terrain){
    const vw=villageWeight(cfg,x,z)*roadClear
    if(vw>0)y=y*(1-vw)+cfg.villageY*vw
  }
  // Structure pads sit cleanly level near local height.
  for(const s of cfg.structures){
    const d=Math.hypot(x-s.x,z-s.z)
    if(d<s.r+1.5){
      const k=smooth((s.r+1.5-d)/1.5)*roadClear
      const padY=macroElev(cfg,s.x,s.z)+hill+terrace+.02
      y=y*(1-k)+padY*k
    }
  }
  // Tree mounds stay gently above water.
  for(const t of cfg.trees){
    const d=Math.hypot(x-t.x,z-t.z)
    if(d<2.6){
      const k=smooth((2.6-d)/1.6)*roadClear
      y=Math.max(y,my+hill+.04*k)
    }
  }
  // Canal / pond embankment rises slightly then drops smoothly into valley water.
  const bankW=1.22
  if(wd<bankW&&rd>1.0){
    if(wd<=0){
      y=WATER
    }else{
      const t=smooth(wd/bankW)
      const levee=my+hill+.065*m
      y=WATER+(levee-WATER)*t
    }
  }
  // Curved mountain/countryside road bed sits cleanly at macroElev + ROAD with smooth shoulder blend.
  if(cfg.terrain&&(cfg.north>0||cfg.west>0)){
    const ry=ms.my+ROAD
    if(rd<=0)y=ry
    else if(rd<1.3){const t=smooth(rd/1.3);y=ry+(y-ry)*t}
  }
  // Crop kind depends strictly on global Voronoi cell hash (never tile family!)
  // so fields straddling district boundaries never switch crops at 36 m tile seams.
  const kind=(v.hash>>>4)%5
  return {y:y||0,wd,rd,edgeDist:v.edgeDist,dikeHalf,slopeW,hash:v.hash,kind,m,hill,my:rawMy}
}

export function countryPlan({seed=0,family=0,worldSeed=0,north=0,west=0,
  openN=false,openS=false,openE=false,openW=false,
  openNW=false,openNE=false,openSW=false,openSE=false,
  ruralN=true,ruralS=true,ruralW=true,ruralE=true,
  ruralNW=true,ruralNE=true,ruralSW=true,ruralSE=true,
  h00=0,h10=0,h01=0,h11=0,
  southRoad=false,eastRoad=false,terrain=false,
  village=false,i=0,j=0}={}){
  seed=seed>>>0; family=family>>>0; worldSeed=worldSeed>>>0
  north=clampWidth(north); west=clampWidth(west)
  const ground={type:'countryGround',x:0,z:0,yaw:0,seed,family,worldSeed,north,west,
    openN:!!openN,openS:!!openS,openE:!!openE,openW:!!openW,
    openNW:!!openNW,openNE:!!openNE,openSW:!!openSW,openSE:!!openSE,
    village:!!village,i,j}
  if(terrain){
    Object.assign(ground,{terrain:true,
      ruralN:!!ruralN,ruralS:!!ruralS,ruralW:!!ruralW,ruralE:!!ruralE,
      ruralNW:!!ruralNW,ruralNE:!!ruralNE,ruralSW:!!ruralSW,ruralSE:!!ruralSE,
      h00,h10,h01,h11,
      southRoad:!!southRoad,eastRoad:!!eastRoad})
  }
  const cfg=makeConfig(ground)
  const vy=terrain?cfg.villageY:0
  if(terrain&&village)ground.villageY=vy
  const plan=[ground]
  if(village){
    if(terrain){
      // Organic angled rural hamlet clustered naturally beside the curving mountain road (non-orthogonal!).
      const vr=stream(key(seed,'hamlet/organic'))
      const vYaw=vr(-.26,.26)
      const zOff=north>0?2.6:-2.0, xOff=west>0?3.4:0
      const spots=[[-5.8+xOff,zOff-1.2],[3.4+xOff,zOff+.6]]
      for(const [n,[bx,bz]] of spots.entries()){
        const r=stream(key(seed,'house/'+n+'/placement'))
        const hx=clamp(bx+r(-.9,.9),-11.5,11.5), hz=clamp(bz+r(-.9,.9),-6.5,7.5)
        if(roadDist(cfg,hx,hz)<3.8)continue
        const hy=Math.round((evalTerrain(cfg,hx,hz).y-.08)*100)/100
        plan.push({type:'oldLaneHouse',x:hx,y:hy,z:hz,yaw:vYaw+r(-.18,.18),
          width:r(6.4,7.8),style:r.pick([0,0,1,2,3]),seed:key(seed,'house/'+n)})
      }
      for(let k=0;k<2;k++){
        const r=stream(key(seed,'hamlet/tree/'+k))
        const tx=clamp((k===0?11.2:-11.2)+xOff*.4+r(-1.8,1.8),-14,14)
        const tz=clamp(zOff+r(-3.5,4.2),-9,11)
        if(roadDist(cfg,tx,tz)<2.8)continue
        const ty=Math.round((evalTerrain(cfg,tx,tz).y-.35)*100)/100
        plan.push({type:'tree',x:tx,y:ty,z:tz,yaw:0,
          species:r.pick(['camphor','plane','pagoda','willow']),height:r(6.6,9.2),width:r(.58,.78),seed:key(seed,'hamlet/tree/'+k)})
      }
    }else{
      for(const [n,x] of [-7.1,2.1].entries()){
        const r=stream(key(seed,'house/'+n+'/placement'))
        plan.push({type:'oldLaneHouse',x:x+r(-.28,.28),z:-7.4+r(-.32,.32),yaw:0,
          width:r(6.7,7.4),style:r.pick([0,0,1,3]),seed:key(seed,'house/'+n)})
      }
      const r=stream(key(seed,'hamlet/tree/placement'))
      plan.push({type:'tree',x:12.4+r(-.24,.24),z:-8.1+r(-.25,.25),yaw:0,
        species:r.pick(['camphor','plane','pagoda']),height:r(6.2,7.5),width:r(.56,.66),seed:key(seed,'hamlet/tree')})
      if(stream(key(seed,'notice/placement'))()<.7)plan.push({type:'notice',x:8.5,z:.05,yaw:Math.PI,seed:key(seed,'notice')})
      const pot=stream(key(seed,'pot/placement'))
      if(pot()<.65)plan.push({type:'pot',x:-7.4,z:.05,yaw:0,size:pot(.6,.8),seed:key(seed,'pot')})
      if(stream(key(seed,'bicycle/placement'))()<.55)plan.push({type:'bicycle',x:2.5,z:.05,yaw:Math.PI/2,seed:key(seed,'bicycle')})
    }
  }
  for(const t of cfg.trees){
    const item={type:'tree',x:t.x,z:t.z,yaw:0,species:t.species,height:t.height,width:t.width,seed:t.seed}
    if(terrain){
      // Ground root cleanly to slope without over-sinking crowns into hillsides!
      const yC=evalTerrain(cfg,t.x,t.z).y
      const sl=Math.hypot(evalTerrain(cfg,t.x+1.5,t.z).y-evalTerrain(cfg,t.x-1.5,t.z).y,
        evalTerrain(cfg,t.x,t.z+1.5).y-evalTerrain(cfg,t.x,t.z-1.5).y)/3
      const sink=.18+Math.min(.62,sl*.65)
      item.y=Math.round((yC-sink)*100)/100
    }
    plan.push(item)
  }
  return plan
}

// Query a dry point standing ON a rendered dirt dike triangle (using the exact
// 1.5 m grid triangle dd interpolation!) plus a tangent vector along the dike.
export function countryInspect(item){return makeConfig(item)}

export function countryDryPoint(item){
  const cfg=makeConfig(item)
  const left=-EDGE+cfg.west, top=-EDGE+cfg.north
  const fieldStartZ=cfg.village?2.1:top
  const axis=(lo,hi)=>{
    const pts=[lo], n=Math.max(1,Math.round((hi-lo)/1.5))
    for(let k=1;k<n;k++)pts.push(lo+(hi-lo)*k/n)
    pts.push(hi); return pts
  }
  const xs=axis(left,EDGE), zs=axis(fieldStartZ,EDGE)
  const ddGrid=new Float32Array(xs.length*zs.length)
  for(let iz=0;iz<zs.length;iz++)for(let ix=0;ix<xs.length;ix++){
    const info=evalTerrain(cfg,xs[ix],zs[iz])
    ddGrid[ix+iz*xs.length]=info.edgeDist-info.dikeHalf
  }
  const interpDD=(x,z)=>{
    let ix=0; while(ix<xs.length-2&&xs[ix+1]<x)ix++
    let iz=0; while(iz<zs.length-2&&zs[iz+1]<z)iz++
    const u=(x-xs[ix])/(xs[ix+1]-xs[ix]), v=(z-zs[iz])/(zs[iz+1]-zs[iz])
    const d00=ddGrid[ix+iz*xs.length], d10=ddGrid[ix+1+iz*xs.length]
    const d01=ddGrid[ix+(iz+1)*xs.length], d11=ddGrid[ix+1+(iz+1)*xs.length]
    // Matches the diagonal split (a=01, b=11, c=10), (a=01, c=10, d=00) of the mesh!
    return u+v>=1?d01*(1-u)+d10*(1-v)+d11*(u+v-1):d00*(1-u-v)+d10*u+d01*v
  }
  const minX=-EDGE+Math.max(cfg.west,1.6)+1.5
  const minZ=-EDGE+Math.max(cfg.north,1.6)+1.5
  let best=null, bestScore=1e9
  for(let z=minZ;z<=14;z+=1.0)for(let x=minX;x<=14;x+=1.0){
    if(cfg.waterDist(x,z)<1.9)continue
    if(cfg.bridge&&Math.hypot(x-cfg.bridge.x,z-cfg.bridge.z)<4.5)continue
    if(cfg.structures.some(s=>Math.hypot(x-s.x,z-s.z)<s.r+1.8))continue
    if(cfg.trees.some(t=>Math.hypot(x-t.x,z-t.z)<2.4))continue
    const dd=interpDD(x,z)
    if(dd<-.12){
      const score=dd+Math.hypot(x,z)*.025
      if(score<bestScore){bestScore=score;best=[x,z]}
    }
  }
  if(best){
    const [bx,bz]=best
    // Compute dike tangent perpendicular to local gradient of edgeDist.
    const gx=evalTerrain(cfg,bx+.4,bz).edgeDist-evalTerrain(cfg,bx-.4,bz).edgeDist
    const gz=evalTerrain(cfg,bx,bz+.4).edgeDist-evalTerrain(cfg,bx,bz-.4).edgeDist
    const len=Math.hypot(gx,gz)||1
    let tx=-gz/len, tz=gx/len
    // Prefer looking inward toward tile center rather than off the border.
    if(tx*(-bx)+tz*(-bz)<0){tx=-tx;tz=-tz}
    return [bx,bz,tx,tz]
  }
  return [0,Math.min(12,minZ+2),.85,.52]
}

function rect(a,b,c,d,y,color,mat,fx=0){
  if(b>a&&d>c)flat((a+b)/2,y,(c+d)/2,b-a,d-c,color,mat,fx)
}
function asphaltRect(a,b,c,d,cfg=null,xs=null,zs=null){
  if(b<=a||d<=c)return
  const uvScale=13/36
  if(!cfg||!cfg.terrain){
    quad([a,ROAD,d],[b,ROAD,d],[b,ROAD,c],[a,ROAD,c],0x696865,M.asphalt,FX.wet,ROAD,
      [a*uvScale,c*uvScale,b*uvScale,d*uvScale])
    return
  }
  const alongX=(b-a)>=(d-c)
  const pts=alongX?(xs??[a,b]):(zs??[c,d])
  const steps=[]
  for(const p of pts)if(p>=(alongX?a:c)-1e-5&&p<=(alongX?b:d)+1e-5)steps.push(p)
  if(!steps.length||steps[0]>(alongX?a:c)+1e-4)steps.unshift(alongX?a:c)
  if(steps.at(-1)<(alongX?b:d)-1e-4)steps.push(alongX?b:d)
  for(let k=1;k<steps.length;k++){
    const s0=steps[k-1], s1=steps[k]
    const x0=alongX?s0:a, x1=alongX?s1:b, z0=alongX?c:s0, z1=alongX?d:s1
    const y00=macroElev(cfg,x0,z0)+ROAD, y10=macroElev(cfg,x1,z0)+ROAD
    const y11=macroElev(cfg,x1,z1)+ROAD, y01=macroElev(cfg,x0,z1)+ROAD
    quad([x0,y01,z1],[x1,y11,z1],[x1,y10,z0],[x0,y00,z0],0x696865,M.asphalt,FX.wet,ROAD,
      [x0*uvScale,z0*uvScale,x1*uvScale,z1*uvScale])
  }
}
function roadFace(a,b,c,d,cfg=null,pts=null,yGround=null){
  if(!cfg||!cfg.terrain){
    quad([a,ROAD,b],[c,ROAD,d],[c,0,d],[a,0,b],0x85795f,M.soil,FX.earth)
    return
  }
  const horiz=Math.abs(b-d)<1e-5
  const lo=horiz?Math.min(a,c):Math.min(b,d), hi=horiz?Math.max(a,c):Math.max(b,d)
  const rev=horiz?a>c:b>d
  const arr=(pts??[lo,hi]).filter(v=>v>=lo-1e-5&&v<=hi+1e-5)
  if(!arr.length||arr[0]>lo+1e-4)arr.unshift(lo)
  if(arr.at(-1)<hi-1e-4)arr.push(hi)
  if(rev)arr.reverse()
  for(let k=1;k<arr.length;k++){
    const p0=arr[k-1], p1=arr[k]
    const x0=horiz?p0:a, z0=horiz?b:p0, x1=horiz?p1:c, z1=horiz?d:p1
    const r0=macroElev(cfg,x0,z0)+ROAD, r1=macroElev(cfg,x1,z1)+ROAD
    const g0=yGround?yGround(x0,z0):macroElev(cfg,x0,z0)
    const g1=yGround?yGround(x1,z1):macroElev(cfg,x1,z1)
    const col=Math.abs(g0-r0)>.55||Math.abs(g1-r1)>.55?0x7b7565:0x85795f
    const mat=Math.abs(g0-r0)>.55||Math.abs(g1-r1)>.55?M.stone:M.soil
    quad([x0,r0,z0],[x1,r1,z1],[x1,g1,z1],[x0,g0,z0],col,mat,0)
  }
}

function clipField(pts,keyName,keepAbove,flatY=null){
  const out=[]
  for(let i=0;i<pts.length;i++){
    const a=pts[i], b=pts[(i+1)%pts.length]
    const av=a[keyName], bv=b[keyName]
    const A=keepAbove?av>=0:av<=0, B=keepAbove?bv>=0:bv<=0
    if(A)out.push(a)
    if(A!==B){
      const t=av/(av-bv)
      out.push({
        x:a.x+(b.x-a.x)*t, z:a.z+(b.z-a.z)*t,
        y:flatY!==null?flatY:a.y+(b.y-a.y)*t,
        wd:a.wd+(b.wd-a.wd)*t,
        dd:a.dd+(b.dd-a.dd)*t,
        rd:(a.rd??1e9)+((b.rd??1e9)-(a.rd??1e9))*t
      })
    }
  }
  return out
}
function clipWater(pts,land){return clipField(pts,'wd',land,WATER)}
function emitPoly(pts,color,mat,fx=0){
  if(pts.length<3)return
  const p=q=>[q.x,q.y,q.z]
  for(let i=1;i<pts.length-1;i++)triangle(p(pts[0]),p(pts[i]),p(pts[i+1]),color,mat,fx)
}
function sampleTri(pts,x,z){
  for(let i=1;i<pts.length-1;i++){
    const a=pts[0], b=pts[i], c=pts[i+1]
    const den=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z)
    if(Math.abs(den)<1e-10)continue
    const u=((b.z-c.z)*(x-c.x)+(c.x-b.x)*(z-c.z))/den
    const v=((c.z-a.z)*(x-c.x)+(a.x-c.x)*(z-c.z))/den, w=1-u-v
    if(u>=-1e-7&&v>=-1e-7&&w>=-1e-7)return u*a.y+v*b.y+w*c.y
  }
  return null
}

function bridgeHeight(br,x,z){
  if(!br)return null
  const c=Math.cos(br.yaw), s=Math.sin(br.yaw)
  const dx=x-br.x, dz=z-br.z
  const along=dx*s+dz*c, across=dx*c-dz*s
  const halfSpan=br.span*.5, ramp=br.ramp??.95
  if(Math.abs(along)>br.halfW)return null
  if(Math.abs(across)<=halfSpan)return BRIDGE_Y
  if(Math.abs(across)<=halfSpan+ramp){
    const t=(Math.abs(across)-halfSpan)/ramp
    const endY=across>0?(br.yPos??-.08):(br.yNeg??-.08)
    return BRIDGE_Y+(endY-BRIDGE_Y)*t
  }
  return null
}
function onBridge(br,x,z,padAcross=0,padAlong=0){
  if(!br)return false
  const c=Math.cos(br.yaw), s=Math.sin(br.yaw)
  const dx=x-br.x, dz=z-br.z
  const along=dx*s+dz*c, across=dx*c-dz*s
  return Math.abs(across)<=br.span*.5+padAcross&&Math.abs(along)<=br.halfW+padAlong
}

function drawBridge(br,proxy){
  local(br.x,0,br.z,br.yaw,()=>{
    // Stone slab spanning across the canal with graded approach ramps & side kerbs.
    const span=br.span, w=br.halfW*2, ramp=br.ramp??.95
    box(0,BRIDGE_Y-.09,0,span,.18,w,0x939083,M.stone)
    for(const sx of [-span*.44,span*.44])box(sx,-.24,0,.44,.52,w+.16,0x767468,M.stone)
    // Graded approach ramps on both ends so Walker steps smoothly onto the bridge.
    for(const [dir,endY] of [[1,br.yPos??-.08],[-1,br.yNeg??-.08]]){
      const x0=dir*span*.5, x1=dir*(span*.5+ramp), hw=br.halfW
      const a=[x0,BRIDGE_Y,-hw], b=[x0,BRIDGE_Y,hw], c=[x1,endY,hw], d=[x1,endY,-hw]
      if(dir>0)quad(b,c,d,a,0x8b8779,M.stone)
      else quad(a,d,c,b,0x8b8779,M.stone)
    }
    if(!proxy){
      for(const sz of [-br.halfW+.09,br.halfW-.09]){
        box(0,BRIDGE_Y+.11,sz,span-.08,.22,.16,0xa29d8e,M.stone)
      }
      for(const sign of [-1,1]){
        // Solid side-rail barriers cover the full span + both ramps onto dry bank.
        solid(0,.42,sign*(br.halfW+.06),span+ramp*2.1,1.1,.28)
      }
      for(const oz of [-.55,0,.55])box(0,BRIDGE_Y-.005,oz,span-.04,.02,.52,vary(0x9a9586,rand(.96,1.04)),M.stone)
    }
  })
}

function drawGreenhouse(g,baseY,proxy){
  local(g.x,baseY,g.z,g.yaw,()=>{
    const L=g.length, W=g.width, H=2.15, segs=proxy?4:6
    // Dark tilled soil bed inside.
    flat(0,.02,0,W-.35,L-.35,0x5a4c39,M.soil,FX.earth)
    const pt=(i,z)=>{
      const a=Math.PI*i/segs
      return [Math.cos(a)*W*.5,Math.sin(a)*H,z]
    }
    const film=0xd6d7cb
    for(let i=0;i<segs;i++){
      const a0=pt(i,-L/2), a1=pt(i+1,-L/2), b0=pt(i,L/2), b1=pt(i+1,L/2)
      quad(a0,b0,b1,a1,vary(film,.95+.07*Math.sin(i*.9)),M.paint,FX.canvas)
      if(!proxy)quad(b0,a0,a1,b1,0xb9bcb2,M.paint,FX.canvas)
    }
    // Back endwall closed; front endwall has dark open doorway.
    for(let i=0;i<segs;i++){
      const p0=pt(i,-L/2), p1=pt(i+1,-L/2)
      triangle([0,0,-L/2],p1,p0,0xc6c8bc,M.paint,FX.canvas)
    }
    // Front gable flanks around doorway.
    box(-W*.32,.95,L/2,W*.34,1.9,.06,0xc8c9be,M.paint,FX.canvas)
    box(W*.32,.95,L/2,W*.34,1.9,.06,0xc8c9be,M.paint,FX.canvas)
    box(0,1.88,L/2,W*.42,.38,.06,0xc8c9be,M.paint,FX.canvas)
    if(!proxy){
      // Exposed steel/bamboo hoop ribs.
      const ribs=Math.max(4,Math.round(L/1.45))
      for(let k=0;k<=ribs;k++){
        const z=-L/2+L*k/ribs
        for(let i=0;i<segs;i++)rod(pt(i,z),pt(i+1,z),.022,0x6d6a5c,M.wood,4,.022,0,0,false)
      }
      // Interior vegetable rows visible from doorway.
      for(const rx of [-W*.24,W*.24])for(let rz=-L*.4;rz<=L*.4;rz+=.85){
        local(rx,.025,rz,rand(0,TAU),()=>grassFan(.42,.26,vary(0x5d8242)))
      }
      solid(0,1.05,0,W+.1,2.1,L+.1)
    }
  })
}

function drawHaystack(h,baseY,proxy){
  local(h.x,baseY,h.z,h.yaw,()=>{
    const r=h.radius, H=h.height, sides=proxy?6:11
    // Wooden center pole peeking out the peak.
    column(0,0,0,.05,H+.34,0x6b5842,M.wood,5,.038)
    // Softly curved multi-tier straw profile (organic hand-piled shape).
    if(proxy){
      column(0,0,0,r*.92,H*.56,0xb39450,M.soil,sides,r*1.02)
      column(0,H*.55,0,r*1.02,H*.48,0xc4a45c,M.soil,sides,.12)
    }else{
      column(0,0,0,r*.86,H*.26,0x9e8043,M.soil,sides,r*.98)
      column(0,H*.25,0,r*.98,H*.32,0xb49551,M.soil,sides,r*1.03)
      column(0,H*.56,0,r*1.03,H*.26,0xc1a158,M.soil,sides,r*.66)
      column(0,H*.81,0,r*.66,H*.22,0xc8a960,M.soil,sides,.1)
      // Loose golden straw tufts around the base.
      for(let k=0;k<9;k++){
        const a=k*TAU/9+rand(-.2,.2), d=r*rand(.82,1.06)
        local(Math.cos(a)*d,.01,Math.sin(a)*d,a,()=>grassFan(.58,.3,vary(0xc2a256)))
      }
      solid(0,H*.5,0,r*1.9,H,r*1.9)
    }
  })
}

// Irregular jagged polyhedral rock boulder/crag (zero 90° box corners or flat concrete roofs!).
function rockCrag(cx,cy,cz,rx,ry,rz,col,r,sides=6){
  const apex=[cx+r(-rx*.28,rx*.28),cy+ry*r(.92,1.15),cz+r(-rz*.28,rz*.28)]
  const mid=[], base=[]
  for(let k=0;k<sides;k++){
    const a=k*TAU/sides+r(-.22,.22), rad=r(.74,1.22)
    const ca=Math.cos(a), sa=Math.sin(a)
    mid.push([cx+ca*rx*rad*.76,cy+ry*r(.46,.72),cz+sa*rz*rad*.76])
    base.push([cx+ca*rx*rad*1.12,cy-ry*.28,cz+sa*rz*rad*1.12])
  }
  for(let k=0;k<sides;k++){
    const n=(k+1)%sides
    const cTop=vary(col,r(.92,1.10)), cSide=vary(col,r(.76,.96))
    triangle(mid[n],mid[k],apex,cTop,M.plain)
    triangle(base[n],base[k],mid[k],cSide,M.soil)
    triangle(base[n],mid[k],mid[n],cSide,M.soil)
  }
}

function drawRockOutcrop(rk,baseY,proxy){
  const r=stream(rk.seed)
  const s=rk.size
  local(rk.x,baseY-.45,rk.z,rk.yaw,()=>{
    const cMain=r.pick([0x7a766b,0x6d6a60,0x857f71,0x666359])
    const cDark=r.pick([0x5c5951,0x636056,0x55534b])
    if(proxy){
      // Single organic 5-sided irregular crag (15 triangles, zero rectangular bunker look!).
      rockCrag(0,0,0,s*.95,s*.68,s*.78,cMain,r,5)
      return
    }
    // Cluster of 3 interlocking jagged limestone/granite crags + 2 low scree boulders.
    rockCrag(0,0,0,s*1.05,s*.76,s*.82,cMain,r,6)
    rockCrag(s*.58,-.08,s*.24,s*.66,s*.52,s*.58,cDark,r,5)
    rockCrag(-s*.52,-.06,-s*.22,s*.62,s*.46,s*.54,vary(cMain,1.06),r,5)
    for(let k=0;k<2;k++){
      const a=r(0,TAU), dist=s*r(.78,1.15), bs=r(.38,.72)
      rockCrag(Math.cos(a)*dist,-.12,Math.sin(a)*dist,bs*1.1,bs*.55,bs*.9,vary(cDark,r(.9,1.1)),r,5)
    }
    solid(0,s*.32,0,s*1.2,s*.85,s*1.0)
  })
}

function drawPump(p,baseY,proxy){
  local(p.x,baseY,p.z,p.yaw,()=>{
    box(0,.78,0,2.25,1.56,2.05,0xa7a095,M.plaster)
    if(!proxy)solid(0,.78,0,2.25,1.56,2.05)
    quad([-1.28,1.52,1.15],[1.28,1.52,1.15],[1.28,2.12,0],[-1.28,2.12,0],0x70645a,M.roof)
    quad([1.28,1.52,-1.15],[-1.28,1.52,-1.15],[-1.28,2.12,0],[1.28,2.12,0],0x655c53,M.roof)
    if(!proxy){
      box(0,.67,1.035,.75,1.34,.035,0x655a47,M.wood)
      box(.27,.68,1.06,.035,.055,.03,0xb0a77f,M.iron)
      for(let n=-3;n<=3;n++)box(n*.29,1.825,.58,.025,.025,1.28,0x514b44,M.roof)
      // Iron irrigation outlet pipe on the side.
      rod([1.12,.55,0],[1.85,.55,0],.055,0x5b615d,M.iron,6,.055)
      rod([1.85,.55,0],[1.85,.04,0],.055,0x5b615d,M.iron,6,.055)
    }
  })
}

function drawTrellis(x,y,z,yaw,length){
  local(x,y,z,yaw,()=>{
    const h=1.42, spread=.42, posts=Math.max(2,Math.round(length/1.25))
    for(let i=0;i<=posts;i++){
      const u=-length/2+length*i/posts
      rod([u,0,-spread],[u,h,0],.024,0x8f8257,M.wood,4,.016,0,0,false)
      rod([u,0,spread],[u,h,0],.024,0x8f8257,M.wood,4,.016,0,0,false)
    }
    rod([-length/2,h-.03,0],[length/2,h-.03,0],.022,0x85794f,M.wood,4,.022,0,0,false)
    for(let i=0;i<posts*2;i++){
      const u=rand(-length*.46,length*.46), s=i%2?1:-1, fy=rand(.35,1.28)
      const fz=s*spread*(1-fy/h)
      shrubSpray([u,fy+.18,fz+s*.14],[u,fy,fz],.48,rand(0,TAU),.3,0,.42,vary(0x5b8241,rand(.86,1.14)))
    }
  })
}

function garden(a,b,seed){
  const r=stream(key(seed,'vegetables'))
  for(let x=a+.32;x<b-.32;x+=.82)for(let z=-1.05;z<1.35;z+=.82){
    if(r()<.08)continue
    const X=x+r(-.16,.16), Z=z+r(-.16,.16), color=vary(0x648646,r(.87,1.13))
    for(let n=0;n<4;n++){
      const angle=n*Math.PI/2+r(-.35,.35), dx=Math.cos(angle), dz=Math.sin(angle)
      const spread=r(.18,.26), height=r(.18,.32), width=r(.065,.09)
      bladeLeaf([X,.006,Z],[X+dx*spread,.006+height,Z+dz*spread],
        [-dz*width,0,dx*width],[0,.025,0],color,.2,3)
    }
  }
  const br=stream(key(seed,'border'))
  for(let x=a+.35;x<b-.35;x+=.75){
    const X=x+br(-.15,.15), Z=1.42+br(-.1,.1), yaw=br(0,TAU), w=br(.65,1), h=br(.24,.44), col=vary(0x8d9b58,br(.86,1.12))
    seeded(key(seed,`border:${x}`),()=>local(X,.008,Z,yaw,()=>grassFan(w,h,col)))
  }
}

// Angled crop planting per Voronoi parcel so neighbouring fields show distinct
// row orientations, colour contrasts, trellises, reeds, and wildflower patches.
function populateCrops(cfg,heightAt){
  const minX=cfg.openW?-EDGE+.12:-EDGE+Math.max(cfg.west,1.6)+.35
  const minZ=cfg.village?2.45:(cfg.openN?-EDGE+.12:-EDGE+Math.max(cfg.north,1.6)+.35)
  const maxX=cfg.openE?EDGE-.12:EDGE-.35, maxZ=cfg.openS?EDGE-.12:EDGE-.35
  if(minX>=maxX||minZ>=maxZ)return

  // Discover all Voronoi cells overlapping this tile, anchored to global site coords.
  const cells=new Map()
  for(let z=minZ;z<=maxZ;z+=3)for(let x=minX;x<=maxX;x+=3){
    const v=voronoiAt(cfg.worldSeed,cfg.ph,cfg.ox+x,cfg.oz+z)
    if(!cells.has(v.hash)){
      const kind=(v.hash>>>4)%5
      const angle=((v.hash&255)/256)*Math.PI
      cells.set(v.hash,{hash:v.hash,kind,angle,sx:v.sx-cfg.ox,sz:v.sz-cfg.oz,minX:x-4,maxX:x+4,minZ:z-4,maxZ:z+4})
    }else{
      const c=cells.get(v.hash)
      c.minX=Math.min(c.minX,x-4); c.maxX=Math.max(c.maxX,x+4)
      c.minZ=Math.min(c.minZ,z-4); c.maxZ=Math.max(c.maxZ,z+4)
    }
  }

  const clearOf=(x,z)=>{
    if(x<minX||x>maxX||z<minZ||z>maxZ)return false
    if(cfg.terrain&&roadDist(cfg,x,z)<1.2)return false
    if(cfg.bridge&&Math.hypot(x-cfg.bridge.x,z-cfg.bridge.z)<cfg.bridge.span*.55+1.1)return false
    for(const s of cfg.structures)if(Math.hypot(x-s.x,z-s.z)<s.r+.6)return false
    for(const t of cfg.trees)if(Math.hypot(x-t.x,z-t.z)<2.0)return false
    return true
  }

  // Constant global crop spacing (independent of tile road area!) so adjacent open
  // field tiles share seamless crop density across every 36 m seam.
  const colors=[0x87a846,0x5f853a,0xc7a84e,0x5a8243,0x798f4c]

  for(const cell of cells.values()){
    const cA=Math.cos(cell.angle), sA=Math.sin(cell.angle)
    const bx0=Math.max(minX,cell.minX), bx1=Math.min(maxX,cell.maxX)
    const bz0=Math.max(minZ,cell.minZ), bz1=Math.min(maxZ,cell.maxZ)
    const stepU=cell.kind===3?.84:cell.kind===4?1.14:.60
    const stepV=cell.kind===3?.90:cell.kind===4?1.14:.68
    // Project tile-clipped box into global cell-site frame so crop rows cross seams seamlessly.
    let uMin=1e9, uMax=-1e9, vMin=1e9, vMax=-1e9
    for(const cx of [bx0,bx1])for(const cz of [bz0,bz1]){
      const dx=cx-cell.sx, dz=cz-cell.sz
      const u=dx*cA+dz*sA, v=-dx*sA+dz*cA
      if(u<uMin)uMin=u; if(u>uMax)uMax=u
      if(v<vMin)vMin=v; if(v>vMax)vMax=v
    }
    const iu0=Math.floor(uMin/stepU), iu1=Math.ceil(uMax/stepU)
    const iv0=Math.floor(vMin/stepV), iv1=Math.ceil(vMax/stepV)
    let trellises=0

    for(let iu=iu0;iu<=iu1;iu++)for(let iv=iv0;iv<=iv1;iv++){
      const r=stream(hash2(cell.hash,iu,iv))
      const u=iu*stepU, v=iv*stepV
      const x=cell.sx+cA*u-sA*v+r(-.12,.12)
      const z=cell.sz+sA*u+cA*v+r(-.12,.12)
      if(!clearOf(x,z))continue
      const info=evalTerrain(cfg,x,z)
      if(info.hash!==cell.hash)continue
      if(cfg.terrain&&info.my>3.5)continue
      if(info.wd<.82||info.edgeDist<info.dikeHalf+info.slopeW*.55)continue
      if(r()<.07)continue
      const y=heightAt(x,z)
      if(y===null||y<WATER+.08)continue
      const col=vary(colors[cell.kind],r(.86,1.14))
      if(cell.kind===3){
        for(let n=0;n<4;n++){
          const ang=n*Math.PI/2+r(-.35,.35), dx=Math.cos(ang), dz=Math.sin(ang)
          const spread=r(.18,.28), height=r(.18,.33), width=r(.065,.09)
          bladeLeaf([x,y,z],[x+dx*spread,y+height,z+dz*spread],
            [-dz*width,0,dx*width],[0,.025,0],col,.2,3)
        }
        if(trellises<1&&Math.abs(x)<14.5&&Math.abs(z)<14.5&&info.edgeDist>2.6&&info.wd>2.6&&r()<.05){
          trellises++
          drawTrellis(x,y,z,cell.angle,r(2.4,3.6))
        }
      }else if(cell.kind===4){
        if(r()<.32)continue
        local(x,y+.005,z,r(0,TAU),()=>grassFan(r(.85,1.38),r(.28,.64),col))
        if(r()<.18){
          const fh=r(.26,.46), fcol=r.pick([0xe3dcb0,0xe6cc7e,0xc7a4b6])
          quad([x-.06,y+fh,z],[x+.06,y+fh,z],[x+.06,y+fh+.085,z],[x-.06,y+fh+.085,z],fcol,M.plain)
        }
      }else{
        const h=cell.kind===0?r(.40,.64):cell.kind===2?r(.58,.90):r(.50,.82)
        local(x,y,z,cell.angle+r(-.28,.28),()=>grassFan(r(1.12,1.52),h,col))
      }
    }
  }

  // Lush reeds & bank grass along meandering canals and ponds.
  const rr=stream(key(cfg.seed,'countryside/reeds'))
  for(let k=0;k<120;k++){
    const x=rr(minX,maxX), z=rr(minZ,maxZ)
    if(!clearOf(x,z))continue
    const wd=cfg.waterDist(x,z)
    if(wd<.12||wd>1.25)continue
    const y=heightAt(x,z)
    if(y===null)continue
    const col=vary(rr.pick([0x64793c,0x758a47,0x879650,0x959958]),rr(.88,1.12))
    local(x,y-.02,z,rr(0,TAU),()=>grassFan(rr(.52,.94),rr(.46,1.08),col))
  }

  // Soft grass tufts along curved earthen dikes so borders look naturally worn.
  const dr=stream(key(cfg.seed,'countryside/dike-grass'))
  for(let k=0;k<95;k++){
    const x=dr(minX,maxX), z=dr(minZ,maxZ)
    if(!clearOf(x,z))continue
    const info=evalTerrain(cfg,x,z)
    if(info.wd<1.0||info.edgeDist>info.dikeHalf+.26)continue
    const y=heightAt(x,z)
    if(y===null)continue
    local(x,y+.003,z,dr(0,TAU),()=>grassFan(dr(.50,.88),dr(.20,.42),vary(0x7a8d4a,dr(.88,1.12))))
  }

  // Dense 3D mountain brush, shrubs, ferns & wild-grass ground cover on green hillsides
  // so vegetated mountain flanks read as real overgrown flora, NOT a bare green texture!
  if(cfg.terrain&&(macroElev(cfg,0,0)>2.2||macroElev(cfg,-12,-12)>3.0||macroElev(cfg,12,12)>3.0)){
    const mr=stream(key(cfg.seed,'countryside/mountain-flora'))
    const slopeAt=(x,z)=>Math.hypot(macroElev(cfg,x+2,z)-macroElev(cfg,x-2,z),macroElev(cfg,x,z+2)-macroElev(cfg,x,z-2))*.25
    // 1. 32-46 multi-spray 3D mountain bushes & hillside shrubs blanketing green flanks.
    const wantBushes=Math.floor(mr(32,46))
    let placedBushes=0
    for(let k=0;k<wantBushes*3&&placedBushes<wantBushes;k++){
      const x=mr(minX,maxX), z=mr(minZ,maxZ)
      if(!clearOf(x,z))continue
      const my=macroElev(cfg,x,z)
      if(my<1.8||slopeAt(x,z)>.72)continue
      const y=heightAt(x,z)
      if(y===null)continue
      const bCol=vary(mr.pick([0x435e2d,0x506b34,0x5e743b,0x395226,0x6b773f]),mr(.88,1.12))
      const bh=mr(.75,1.80), bw=mr(.85,1.70)
      const sprays=bh>1.15?3:2
      for(let s=0;s<sprays;s++){
        const a=mr(0,TAU), off=s?mr(.24,.58):0
        const bx=x+Math.cos(a)*off, bz=z+Math.sin(a)*off
        const by=heightAt(bx,bz)??y
        shrubSpray([bx,by+bh*mr(.68,1.0),bz],[bx,by-.24,bz],bw*mr(.8,1.15),mr(0,TAU),.42,0,.55,vary(bCol,mr(.92,1.08)))
      }
      placedBushes++
    }
    // 2. 210 dense wild-grass, fern & hillside weed tussocks blanketing the green slopes.
    for(let k=0;k<215;k++){
      const x=mr(minX,maxX), z=mr(minZ,maxZ)
      if(!clearOf(x,z))continue
      const my=macroElev(cfg,x,z)
      if(my<1.6||slopeAt(x,z)>.75)continue
      const y=heightAt(x,z)
      if(y===null)continue
      const col=vary(mr.pick([0x496632,0x587339,0x667c40,0x768245,0x3f5b2c]),mr(.86,1.14))
      local(x,y-.05,z,mr(0,TAU),()=>grassFan(mr(.88,1.65),mr(.36,.90),col))
    }
  }
  // Wild shrubs around tree bases and field margins.
  const tr=stream(key(cfg.seed,'countryside/tree-scrub'))
  for(const t of cfg.trees){
    for(let k=0;k<6;k++){
      const a=tr(0,TAU), d=tr(.9,2.1), x=t.x+Math.cos(a)*d, z=t.z+Math.sin(a)*d
      if(Math.abs(x)>17.3||Math.abs(z)>17.3)continue
      const y=heightAt(x,z)??0
      local(x,y+.005,z,tr(0,TAU),()=>grassFan(tr(.65,1.15),tr(.24,.54),vary(0x6e8749)))
    }
  }
}

export function countryGround(item,proxy=false){
  const cfg=makeConfig(item)
  const {north,west,village}=cfg
  const curvedRoad=cfg.terrain&&(north>0||west>0)
  const left=curvedRoad?-EDGE:-EDGE+west, top=curvedRoad?-EDGE:-EDGE+north
  const fieldStartZ=village&&!cfg.terrain?2.1:top
  const step=cfg.terrain&&proxy?2.25:1.5

  // Build adaptive X/Z grid covering the tile (or non-road area in legacy flat test mode).
  const axis=(lo,hi,extras=[])=>{
    const pts=[lo]
    const n=Math.max(1,Math.round((hi-lo)/step))
    for(let k=1;k<n;k++)pts.push(lo+(hi-lo)*k/n)
    pts.push(hi)
    for(const e of extras)if(e>lo+1e-4&&e<hi-1e-4)pts.push(e)
    pts.sort((a,b)=>a-b)
    return pts.filter((v,k)=>k===0||v-pts[k-1]>1e-4)
  }
  const xs=axis(left,EDGE,village&&!cfg.terrain?[-EDGE+Math.max(west,1.6)]:[])
  const zs=axis(fieldStartZ,EDGE)
  const nx=xs.length-1, nz=zs.length-1
  const verts=new Array(xs.length*zs.length)
  for(let iz=0;iz<zs.length;iz++)for(let ix=0;ix<xs.length;ix++){
    const x=xs[ix], z=zs[iz]
    const info=evalTerrain(cfg,x,z)
    verts[ix+iz*xs.length]={x,z,y:info.y,wd:info.wd,dd:info.edgeDist-info.dikeHalf,rd:info.rd}
  }

  const samples=new Array(nx*nz)
  const cropBase=[0x758b4e,0x678144,0x9b8e4c,0x6d5c43,0x79894f]

  const terrainHeight=(x,z)=>{
    if(x<-EDGE||x>EDGE||z<-EDGE||z>EDGE)return null
    if(!curvedRoad&&(north>0&&z<=top||west>0&&x<=left))return ROAD
    if(curvedRoad&&roadDist(cfg,x,z)<=0)return macroElev(cfg,x,z)+ROAD
    const bh=bridgeHeight(cfg.bridge,x,z)
    if(bh!==null)return bh
    if(village&&!cfg.terrain&&z<fieldStartZ){
      if(x>=-EDGE+Math.max(west,1.6)&&z>=-2.7&&z<=-1.6)return .003
      return 0
    }
    let ix=0
    while(ix<nx-1&&xs[ix+1]<x)ix++
    let iz=0
    while(iz<nz-1&&zs[iz+1]<z)iz++
    const faces=samples[ix+iz*nx]
    if(typeof faces==='number')return faces
    if(faces){
      for(const f of faces){
        const y=sampleTri(f,x,z)
        if(y!==null)return y
      }
    }
    return evalTerrain(cfg,x,z).y
  }

  seeded(key(cfg.seed,'countryside/geometry'),()=>{
    if(!curvedRoad){
      asphaltRect(-EDGE,EDGE,-EDGE,top)
      asphaltRect(-EDGE,left,top,EDGE)
      if(north>0)roadFace(left,top,EDGE,top)
      if(west>0)roadFace(left,EDGE,left,top)
    }
    if(!proxy){
      // Faded 1995 dashed centre lines following the curved 3D mountain/country road.
      if(north>=5.2){
        for(let t=-EDGE+Math.max(west,1.4);t+2.2<=EDGE-1.2;t+=5.6){
          if(!cfg.terrain){
            flat(t+1.1,ROAD+.004,-EDGE+north*.5,2.2,.11,0x9e9888,M.paint)
          }else{
            const z0=roadCenterZ(cfg,t), z1=roadCenterZ(cfg,t+2.2)
            const y0=macroElev(cfg,t,z0)+ROAD+.012, y1=macroElev(cfg,t+2.2,z1)+ROAD+.012
            quad([t,y0,z0+.055],[t+2.2,y1,z1+.055],[t+2.2,y1,z1-.055],[t,y0,z0-.055],0x9e9888,M.paint)
          }
        }
      }
      if(west>=5.0){
        for(let t=-EDGE+Math.max(north,1.4);t+2.2<=EDGE-1.2;t+=5.6){
          if(!cfg.terrain){
            flat(-EDGE+west*.5,ROAD+.004,t+1.1,.11,2.2,0x9e9888,M.paint)
          }else{
            const x0=roadCenterX(cfg,t), x1=roadCenterX(cfg,t+2.2)
            const y0=macroElev(cfg,x0,t)+ROAD+.012, y1=macroElev(cfg,x1,t+2.2)+ROAD+.012
            quad([x1-.055,y1,t+2.2],[x1+.055,y1,t+2.2],[x0+.055,y0,t],[x0-.055,y0,t],0x9e9888,M.paint)
          }
        }
      }
    }

    if(village&&!cfg.terrain){
      const margin=-EDGE+Math.max(west,1.6)
      rect(left,margin,top,fieldStartZ,0,0x827657,M.soil,FX.earth)
      rect(margin,EDGE,top,fieldStartZ,0,0x8b8065,M.soil,FX.earth)
      rect(margin,EDGE,-2.7,-1.6,.003,0xaaa080,M.soil,FX.earth)
      if(stream(key(cfg.seed,'countryside/threshing'))()<.55){
        flat(-1.4,.007,-.3,4.2,2.1,0xc6a95e,M.soil,FX.earth)
      }
      if(stream(key(cfg.seed,'countryside/hamlet-shed'))()<.12){
        drawPump({x:13.5,z:.2,yaw:0},0,proxy)
      }
      if(!proxy){
        for(const [n,[a,b]] of [[-12,-9.3],[-4.8,-2],[5.1,7.2]].entries()){
          if(a>margin+.2)garden(a,b,key(cfg.seed,'countryside/garden/'+n))
        }
        const fenceX=Math.max(margin+.6,-12.5)
        for(let fx=fenceX;fx<fenceX+4.8;fx+=.65)rod([fx,0,1.72],[fx,.76,1.72],.022,0x8b7e53,M.wood,4,.018,0,0,false)
        rod([fenceX,.55,1.72],[fenceX+4.5,.55,1.72],.02,0x8b7e53,M.wood,4,.02,0,0,false)
      }
      if(stream(key(cfg.seed,'countryside/hamlet-pole'))()<.8){
        const x=15.4, z=-3.55
        column(x,0,z,.13,6.9,0x96978b,M.stone,8,.085)
        box(x,6.55,z,1.15,.09,.1,0x504d42,M.wood)
        if(!proxy){
          for(const dx of [-.46,.46])column(x+dx,6.6,z,.06,.14,0xb0b0a0,M.plain,6)
          solid(x,1,z,.24,2,.24)
        }
      }
    }

    // Continuous organic terrain mesh with exact shoreline, curved road, dike & 3D mountain biome shading.
    for(let iz=0;iz<nz;iz++){
      let run=-1
      for(let ix=0;ix<nx;ix++){
        const a=verts[ix+(iz+1)*xs.length], b=verts[ix+1+(iz+1)*xs.length]
        const c=verts[ix+1+iz*xs.length], d=verts[ix+iz*xs.length]
        const flatCell=!curvedRoad&&a.y===b.y&&a.y===c.y&&a.y===d.y&&Math.min(a.wd,b.wd,c.wd,d.wd)>0
        const faces=flatCell?a.y:[]
        const mx=(a.x+b.x+c.x+d.x)*.25, mz=(a.z+b.z+c.z+d.z)*.25
        const info=evalTerrain(cfg,mx,mz)
        const tone=.94+.07*Math.sin((cfg.ox+mx)/11+cfg.ph.p3)*Math.cos((cfg.oz+mz)/13+cfg.ph.p1)
        const cellSlope=cfg.terrain?Math.hypot((b.y-a.y)/Math.max(.1,b.x-a.x),(a.y-d.y)/Math.max(.1,a.z-d.z)):0
        const mixCol=(c0,c1,t)=>{
          const r0=(c0>>16)&255,g0=(c0>>8)&255,b0=c0&255
          const r1=(c1>>16)&255,g1=(c1>>8)&255,b1=c1&255
          return (Math.round(r0+(r1-r0)*t)<<16)|(Math.round(g0+(g1-g0)*t)<<8)|Math.round(b0+(b1-b0)*t)
        }
        const forestT=cfg.terrain?smooth((info.my-1.8)/4.2):0
        const cragNoise=.5+.5*Math.sin((cfg.ox+mx)/19+cfg.ph.p1)*Math.cos((cfg.oz+mz)/23+cfg.ph.p2)
        // Exposed cliff rock ONLY on genuinely steep crags (>32° slope) or high rocky outcrops — never M.stone grid!
        const slopeRock=smooth((cellSlope-.62)/.32)*smooth((info.my-4.0)/5.0)
        const crestRock=smooth((cragNoise-.64)/.22)*smooth((info.my-14.0)/10.0)*smooth((cellSlope-.36)/.24)
        const rockT=cfg.terrain?clamp(Math.max(slopeRock,crestRock*.8),0,1):0
        const screeT=cfg.terrain?smooth((cellSlope-.48)/.20)*(1-rockT)*smooth((info.my-3.5)/4.0):0
        const riserT=cfg.terrain?smooth((cellSlope-.24)/.22)*smooth((info.my-1.4)/1.6)*(1-forestT):0
        const isMountainSurface=cfg.terrain&&(forestT>.36||rockT>.32)
        const dikeCol=vary(0x827954,tone)
        const bankCol=vary(0x787451,tone)
        // 100% smooth continuous foliage green & organic oblique patchiness (ZERO horizontal zebra banding!).
        const elevT=smooth(info.my/42)
        const patch=.5+.5*Math.sin((cfg.ox+mx)/27+cfg.ph.p2)*Math.cos((cfg.oz+mz)/31-cfg.ph.p3)
        const lowForest=mixCol(0x4b6834,0x60773d,patch)
        const highForest=mixCol(0x324f27,0x456031,patch)
        const forestBase=mixCol(lowForest,highForest,elevT)
        const lushCol=mixCol(cropBase[info.kind],forestBase,forestT)
        const screeCol=mixCol(lushCol,0x766e54,Math.max(riserT*.45,screeT*.42))
        const rockCol=mixCol(0x6d695e,0x827c6e,cragNoise)
        const blendedCol=mixCol(screeCol,rockCol,rockT*.90)
        const cropCol=vary(blendedCol,tone)
        // Never use M.stone (paving-slab grid!) on natural hillsides: use M.soil/M.plain for cliff rock and M.moss for hills.
        const cropMat=rockT>.48?M.soil:screeT>.58?M.soil:forestT>.30?M.moss:(info.kind===3&&riserT<.3?M.soil:M.moss)

        const emitLand=poly=>{
          if(poly.length<3)return
          if(isMountainSurface){
            emitPoly(poly,cropCol,cropMat,0)
            return
          }
          if(proxy){
            const isDike=info.wd<.78||info.edgeDist<info.dikeHalf+.1
            emitPoly(poly,isDike?dikeCol:cropCol,isDike?M.soil:cropMat,0)
            return
          }
          const minD=Math.min(...poly.map(p=>p.dd)), maxD=Math.max(...poly.map(p=>p.dd))
          if(maxD<=0){
            emitPoly(poly,dikeCol,M.soil,0)
          }else if(minD>=0){
            const isWaterBank=info.wd<.72
            emitPoly(poly,isWaterBank?bankCol:cropCol,isWaterBank?M.soil:cropMat,0)
          }else{
            const dike=clipField(poly,'dd',false), field=clipField(poly,'dd',true)
            emitPoly(dike,dikeCol,M.soil,0)
            emitPoly(field,info.wd<.72?bankCol:cropCol,info.wd<.72?M.soil:cropMat,0)
          }
        }
        const emitRoadOrLand=poly=>{
          if(!curvedRoad){emitLand(poly);return}
          const minR=Math.min(...poly.map(p=>p.rd)), maxR=Math.max(...poly.map(p=>p.rd))
          if(maxR<=0){
            emitPoly(poly,0x5c5c58,M.asphalt,FX.wet)
          }else if(minR>=0){
            emitLand(poly)
          }else{
            const roadP=clipField(poly,'rd',false), landP=clipField(poly,'rd',true)
            emitPoly(roadP,0x5c5c58,M.asphalt,FX.wet)
            emitLand(landP)
          }
        }

        const tris=((ix+iz)&1)?[[a,b,c],[a,c,d]]:[[a,b,d],[b,c,d]]
        for(const tri of tris){
          const minW=Math.min(tri[0].wd,tri[1].wd,tri[2].wd)
          const maxW=Math.max(tri[0].wd,tri[1].wd,tri[2].wd)
          if(minW>=0){
            emitRoadOrLand(tri)
            if(!flatCell)faces.push(tri)
          }else if(maxW<=0){
            const wTri=tri.map(p=>({x:p.x,z:p.z,y:WATER,wd:p.wd,dd:p.dd,rd:p.rd}))
            emitPoly(wTri,0x526e64,M.plain,FX.pool)
            if(!flatCell)faces.push(wTri)
          }else{
            const land=clipWater(tri,true), water=clipWater(tri,false)
            emitRoadOrLand(land)
            emitPoly(water,0x526e64,M.plain,FX.pool)
            if(!flatCell){
              if(land.length>=3)faces.push(land)
              if(water.length>=3)faces.push(water)
            }
          }
        }
        samples[ix+iz*nx]=faces

        // Water safety barriers in full detail — clear the bridge deck & approach ramps
        // tightly so bank water colliders meet the full-ramp side rails with zero gap.
        const inDeck=cfg.bridge&&onBridge(cfg.bridge,mx,mz,(cfg.bridge.ramp??.95)+.15,.65)
        const submerged=Math.max(a.wd,b.wd,c.wd,d.wd)<-.06&&!inDeck
        if(!proxy){
          if(submerged&&run<0)run=ix
          if(run>=0&&(!submerged||ix===nx-1)){
            const end=submerged&&ix===nx-1?ix+1:ix
            const x0=xs[run], x1=xs[end], z0=zs[iz], z1=zs[iz+1]
            solid((x0+x1)*.5,.12,(z0+z1)*.5,x1-x0,1.2,z1-z0,false)
            run=-1
          }
        }
      }
    }

    if(cfg.bridge)drawBridge(cfg.bridge,proxy)
    for(const s of cfg.structures){
      const by=terrainHeight(s.x,s.z)??0
      if(s.type==='greenhouse')drawGreenhouse(s,by,proxy)
      else if(s.type==='haystack')drawHaystack(s,by,proxy)
      else if(s.type==='pump')drawPump(s,by,proxy)
      else if(s.type==='rock')drawRockOutcrop(s,by,proxy)
    }
    if(proxy&&cfg.terrain&&macroElev(cfg,0,0)>2.8){
      // Organic faceted 3D shrub mounds on distant proxy mountain flanks (~110 tris) so hillsides stay lush & bumpy.
      const pr=stream(key(cfg.seed,'countryside/proxy-scrub'))
      for(let k=0;k<11;k++){
        const px=pr(-13.5,13.5), pz=pr(-13.5,13.5)
        if(roadDist(cfg,px,pz)<2.5)continue
        const py=terrainHeight(px,pz)
        if(py===null||py<2.4)continue
        const bw=pr(1.6,2.8), bh=pr(.9,1.7), col=pr.pick([0x415e2c,0x4f6b34,0x375124,0x5a733a])
        const apex=[px+pr(-.3,.3),py+bh,pz+pr(-.3,.3)], ring=[]
        for(let s=0;s<5;s++){
          const a=s*TAU/5+pr(-.2,.2), rad=bw*pr(.42,.62)
          ring.push([px+Math.cos(a)*rad,py-.22,pz+Math.sin(a)*rad])
        }
        for(let s=0;s<5;s++)triangle(ring[(s+1)%5],ring[s],apex,vary(col,pr(.9,1.12)),M.moss)
      }
    }
    if(!proxy)populateCrops(cfg,terrainHeight)
  })

  return terrainHeight
}
