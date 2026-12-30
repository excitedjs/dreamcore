// Compact, closed buildings for small spaces between larger planned lots.
// Local +Z faces the street. The pad, eaves and all detail stay inside w × d.
import {local,lod,box,flat,panel,quad,triangle,solid,ground,M,FX,seeded,rand,pick,vary,
  column,rod,bladeLeaf,hangingFabric} from '../../geometry.js'
import {infillSetback,publicFrontage} from '../commercial.js'
import {retainingFoundation} from './foundation.js'
import {bits,unit,range} from '../seed.js'

const shops=['shopProduce','shopTailor','civicGoods','noodle','barber','workshop','pharmacy','book']
const walls=[
  [0xb8b1a0,M.plaster],[0xa47a65,M.redbrick],[0xc2c0b0,M.tile],
  [0xafa696,M.brick],[0xc0b6a1,M.plaster],[0x98715f,M.redbrick],
]
const characterWalls={workUnit:[0,3,4],riverside:[0,3,4],oldStreet:[1,3,5],civic:[0,2,4],residential:[0,3,4]}
const doors=[0x3c5c51,0x654b3b,0x52615d,0x6b4b40]
const awnings=[0x9a4437,0x446879,0x617461,0x9b7048]

// These rooms are closed. Light the pane, leaving the street light field
// to the actual fixtures outside. A small high vent gets less spill.
function roomGlow(node,face,floor,bay,shop=false){
  const chance=shop?.78:face==='front'?.38:face==='rear'?.27:.18
  if(unit(node,'roomLight',face,floor,bay)>=chance)return 0
  return range(node,.48,shop?.84:typeof face==='number'?.75:1.18,'roomBrightness',face,floor,bay)
}

// A shop's back rooms overlook the service lane. Narrow gables get a high
// light or vent instead of another shopfront. Keep even the sill inside the
// 8 cm left between the back wall and the neighbouring lot.
function laneWall(length,levels,shed,side,variant,proxy,node,daylight=false){
  const gable=side!==0
  const count=gable?1:Math.max(1,Math.min(4,Math.floor(length/2.75)))
  const step=length/count
  const frame=variant&1?0x495d5a:0x54453c
  const high=shed||gable
  const primary=daylight&&!shed
  const w=primary?(gable?Math.min(2.2,length*.52):Math.min(2.2,step*.62)):high?.86:1.36
  const h=primary?1.40:shed?.38:high?.63:1.23
  for(let f=0;f<levels;f++){
    const y=2.8*f+(primary?1.55:high?2.02:1.55)
    for(let i=0;i<count;i++){
      const x=gable?length*(variant&2?.17:-.17):(i+.5-count/2)*step
      if(proxy){
        if(f===levels-1&&i===Math.floor(count/2))panel(x,y,.023,w,h,M.plain,0x617170)
        continue
      }
      panel(x,y,.014,w+.13,h+.14,M.wood,frame)
      const glow=shed?0:roomGlow(node,side||'rear',f,i)
      panel(x,y,.023,w,h,M.plain,shed?0x333530:glow?0xbab3a4:0x778983,shed?0:FX.glass,glow)
      if(shed){
        for(let j=-1;j<=1;j++)panel(x,y+j*.105,.033,w,.035,M.iron,0x73736c)
      }else{
        panel(x,y,.032,.05,h,M.iron,frame)
        panel(x,y+h*.19,.034,w,.045,M.iron,frame)
        box(x,y-h/2-.075,.035,w+.22,.09,.07,0x8d887e,M.stone)
      }
    }
  }
  if(!proxy)panel(0,.21,.012,length,.42,M.stone,0x77766d)
}

// Full-detail shop dressing borrows the authored high-street language:
// enamel sign frames and blade signs, cloth valances, and trade-specific
// goods set on the pavement strip beside the doorway.
function signDressing(sw,sign,paint,levels,halfW,front){
  const z=front+.033
  for(const y of [2.97,2.31])panel(0,y,z,sw+.10,.05,M.iron,0x4e554f)
  for(const x of [-sw/2-.035,sw/2+.035])panel(x,2.64,z,.05,.61,M.iron,0x4e554f)
  if(levels>1){
    // A small double-sided blade sign hangs clear of the upper casements.
    const bx=-(halfW-.14),bz=front+.20
    box(bx,3.46,bz,.07,.44,.44,vary(paint,.9),M.paint)
    local(bx+.039,3.46,bz,Math.PI/2,()=>panel(0,0,0,.36,.18,sign,0xffffff,FX.neon,.55))
    local(bx-.039,3.46,bz,-Math.PI/2,()=>panel(0,0,0,.36,.18,sign,0xffffff,FX.neon,.55))
    box(bx,3.71,bz-.02,.05,.04,.30,0x4e554f,M.iron)
  }
}

function awningDressing(awW,awning,front,variant){
  const zEnd=front+.30,seg=Math.max(3,Math.round(awW/.55))
  for(let i=0;i<seg;i++){
    const x0=-awW*.5+awW*i/seg,x1=-awW*.5+awW*(i+1)/seg
    const drop=(variant+i)%6===0?.16:.10
    quad([x0,2.12-drop,zEnd+.002],[x1,2.12-drop,zEnd+.002],
      [x1,2.12,zEnd+.002],[x0,2.12,zEnd+.002],
      i%2?0xd6ccb3:awning,M.plain,FX.canvas)
  }
  for(const k of [-.32,0,.32]){
    const x=awW*k
    quad([x-.018,2.305,front+.04],[x+.018,2.305,front+.04],
      [x+.018,2.125,zEnd-.01],[x-.018,2.125,zEnd-.01],0xb8a88e,M.plain,FX.canvas)
  }
}

function shopGoods(sign,x,width,variant,front,halfW){
  const z=front+.16,gw=Math.min(width*.92,1.85)
  if(sign==='shopProduce'){
    const n=gw>1.25?3:2,cw=gw/n-.04
    for(let i=0;i<n;i++){
      const cx=x-gw*.5+(i+.5)*gw/n
      box(cx,.17,z,cw,.32,.26,i%2?0x8b6a47:0x7d6042,M.wood)
      panel(cx,.17,z+.132,cw-.05,.05,M.plain,0x4b3b2b)
      const h=.10+(variant+i)%2*.03
      box(cx,.34+h*.5,z-.02+(i%2)*.03,cw-.12,h,.18,
        [0x6f8f4a,0xa94b3a,0xd6a24a][i%3],M.plain,FX.foliage)
    }
    panel(x+gw*.5-.24,.36,z+.14,.24,.16,'price'+(variant%3),0xffffff)
  }else if(sign==='noodle'){
    const sx=x-gw*.28,px=x+gw*.26,tx=x+gw*.08
    // One tall bamboo steamer stack with painted tier seams.
    column(sx,.125,z,.175,.25,0xc79a5a,M.wood,7)
    for(const y of [.085,.17])panel(sx,y,z+.175,.30,.022,M.wood,0x8d5e32)
    column(sx,.25,z,.18,.016,0x8d5e32,M.wood,7)
    column(px,0,z,.145,.22,0xb9bcb1,M.iron,7)
    column(px,.22,z,.155,.035,0xbec3b7,M.iron,7)
    box(px,.29,z,.09,.035,.05,0x4e4f49,M.iron)
    for(const s of [-1,1])box(px+s*.17,.17,z,.10,.035,.05,0x4e4f49,M.iron)
    box(tx,.38,z-.02,gw*.46,.045,.22,0x9a7d5b,M.wood)
    for(const s of [-1,1])panel(tx+s*gw*.16,.19,z-.12,.04,.38,M.wood,0x6d5740)
    for(const s of [-1,1])column(tx+s*.11,.42,z,.065,.045,0xd8d0b8,M.paint,6)
  }else if(sign==='barber'){
    const px=x+((variant&1)?gw*.26:-gw*.26),pz=front+.09
    box(px,1.34,pz,.13,1.02,.13,0xd8d0bb,M.paint)
    for(let i=0;i<4;i++)
      panel(px,1.06+i*.19,pz+.068,.10,.085,i%2?0xb12c24:0x355e97,M.plain,FX.neon,.45)
    for(const y of [.79,1.89])box(px,y,pz,.19,.06,.17,0x505852,M.iron)
    box(px,1.95,pz,.11,.10,.11,0xb12c24,M.paint)
    const tx=x-gw*.22
    box(tx,.39,z,.34,.06,.30,0x87684a,M.wood)
    for(const s of [-1,1])box(tx+s*.13,.19,z,.05,.38,.26,0x6f563d,M.wood)
  }else if(sign==='workshop'){
    const tx=x-gw*.24
    column(tx,.055,z,.235,.11,0x2f322f,M.plain,9)
    column(tx+.03,.165,z,.225,.10,0x343834,M.plain,9)
    column(tx-.20,.25,z+.02,.13,.05,0x2b2e2b,M.plain,8)
    box(x+gw*.16,.18,z,gw*.42,.34,.26,0x7b6448,M.wood)
    box(x+gw*.16,.38,z,gw*.42,.05,.27,0x967b59,M.wood)
    for(let i=0;i<3;i++)
      box(x+gw*.04+i*.10,.43,z+.02,.045,.09,.045,[0x555b57,0x9a7c4e,0x87483b][i],M.iron)
  }else if(sign==='pharmacy'){
    // White enamel cross cabinet mounted left of the door, plus a bottle display.
    const cx=-(halfW-.25)
    box(cx,1.10,front+.07,.36,.48,.10,0xe2ddca,M.paint)
    panel(cx,1.10,front+.124,.15,.055,M.plain,0x2f7b4f,FX.neon,.35)
    panel(cx,1.10,front+.126,.055,.15,M.plain,0x2f7b4f,FX.neon,.35)
    box(x-gw*.08,.18,z,gw*.66,.32,.26,0xd9d3be,M.paint)
    for(let i=0;i<4;i++)
      column(x-gw*.34+i*.15,.36,z,.052,.18,[0x6a8c7a,0x9a6b4e,0xc3b383,0x7e8c9a][i],M.plain,7,.03,FX.bottle)
  }else if(sign==='shopTailor'){
    const tx=x
    box(tx,.38,z,gw*.66,.05,.26,0x8a6d4d,M.wood)
    for(const s of [-1,1])box(tx+s*gw*.28,.19,z,.05,.38,.24,0x6e563b,M.wood)
    for(let i=0;i<4;i++)
      box(tx-gw*.24+(i%2)*.19,.43+Math.floor(i/2)*.065,z+(i%2?.03:-.03),.19,.06,.16,
        [0x8e4b57,0x4d6c82,0xc1a35d,0x6f7d5a][i],M.plain,FX.fabric)
    column(x+gw*.42,.09,z,.07,.62,0x8e4b57,M.plain,6,.07)
    column(x+gw*.34,.09,z+.02,.065,.56,0x4d6c82,M.plain,6)
  }else if(sign==='book'){
    const tx=x
    box(tx,.38,z,gw*.72,.05,.28,0x8a6d4d,M.wood)
    for(const s of [-1,1])box(tx+s*gw*.31,.19,z,.05,.38,.25,0x6e563b,M.wood)
    for(let i=0;i<5;i++){
      const bx=tx-gw*.28+(i%3)*.17,by=.43+(i>=3?.05:0),bz=z+(i%2?.04:-.03)
      box(bx,by,bz,.19,.055,.15,[0x9a4a3c,0x476b7b,0xc0a45f,0x6f7f56,0x7c5a6e][i],M.plain,FX.paper)
    }
    panel(tx,.62,front+.035,.34,.24,'photo',0xffffff)
    box(tx+gw*.42,.38,z,.28,.055,.25,0x87684a,M.wood)
    for(const s of [-1,1])box(tx+gw*.42,.19,z+s*.09,.04,.38,.04,0x6f563d,M.wood)
  }else{
    // civicGoods: stacked enamel basins, a crate and a leaning broom.
    const bx=x-gw*.22
    for(let i=0;i<3;i++)
      column(bx,.04+i*.085,z,.19-.015*i,.08,[0x9a3f36,0xd6cfb9,0x3f6b78][i],M.plain,9)
    box(x+gw*.14,.17,z,gw*.42,.30,.26,0x84684a,M.wood)
    for(let i=0;i<3;i++)
      box(x+gw*.02+i*.10,.34,z,.07,.12,.12,[0x6e8a56,0xc2a66a,0x8e6d52][i],M.plain,FX.paper)
    const broomX=x+gw*.43
    rod([broomX,1.55,front+.04],[broomX,0,front+.22],.024,0xa5895f,M.wood,5)
    box(broomX,0,front+.24,.22,.07,.14,0xb59a67,M.grain)
  }
}

function pottedPlant(x,z){
  const terra=rand()<.5?0x9d684a:0x85816d
  column(x,0,z,.10,.24,terra,M.plaster,7,.145)
  flat(x,.242,z,.22,.22,0x4d4835,M.soil)
  const tint=vary(rand()<.5?0x63824e:0x718b56)
  for(let k=0;k<4;k++){
    const a=k*Math.PI/2+rand(-.25,.25),dx=Math.cos(a),dz=Math.sin(a)
    const y=.24+rand(0,.05),rise=rand(.18,.30),spread=rand(.11,.17)
    bladeLeaf([x,y,z],[x+dx*spread,y+rise,z+dz*spread],
      [-dz*.045,0,dx*.045],[0,.02,0],tint,.2,3)
  }
}

function homeDressing(variant,doorX,doorW,levels,halfW,front){
  flat(doorX,.052,front+.17,doorW*.62,.22,0x6f5b46,M.plain,FX.fabric)
  panel(doorX+doorW*.5+.22,2.25,front+.024,.24,.15,'no'+(variant%9),0xffffff)
  const side=variant&1?1:-1
  pottedPlant(side*(halfW-.28),front+.17)
  if(variant%2===0){
    const sx=-side*(halfW-.27)
    box(sx,.37,front+.16,.28,.055,.26,0x87684a,M.wood)
    for(const s of [-1,1])box(sx+s*.11,.185,front+.16,.045,.34,.22,0x6f563d,M.wood)
    column(sx+.02,.40,front+.15,.055,.24,rand()<.5?0xa74635:0x476f60,M.paint,6)
    box(sx+.02,.65,front+.15,.045,.035,.045,0xd9d1b7,M.iron)
  }else if(variant%3===0){
    const cx=-side*(halfW-.22)
    for(let i=0;i<3;i++)box(cx,.055+i*.11,front+.12,.16,.10,.16,0x383936,M.plain)
  }
}

function shedDressing(variant,doorX,doorW,front,halfW){
  const z=front+.077
  for(const y of [.55,1.55])panel(doorX,y,z,doorW*.78,.07,M.iron,0x4a4f4a)
  panel(doorX+doorW*.30,1.03,front+.088,.09,.12,M.iron,0x3c403c)
  box(doorX+doorW*.30,1.00,front+.105,.07,.10,.04,0x9a8b5f,M.iron)
  const side=variant&1?1:-1
  const cx=side*(halfW-.40)
  box(cx,.15,front+.16,.52,.30,.28,0x82684a,M.wood)
  panel(cx,.15,front+.302,.44,.045,M.wood,0x5f4c37)
  box(cx,.39,front+.14,.46,.18,.24,0x96795a,M.wood)
  if(variant%3!==0){
    const tx=-side*(halfW-.40),tz=front+.26
    column(tx,.055,tz,.21,.11,0x2e312e,M.plain,8)
    column(tx+.02,.165,tz,.20,.10,0x343834,M.plain,8)
  }else{
    const bx=-side*(halfW-.30)
    rod([bx,1.52,front+.04],[bx,0,front+.22],.023,0xa5895f,M.wood,5)
    box(bx,0,front+.24,.18,.07,.13,0xb59a67,M.grain)
  }
}

function upperLife(variant,bays,span,levels,front){
  if(levels<2)return
  const bayX=i=>(i+.5-bays*.5)*span
  for(let floor=1;floor<levels;floor++){
    const y=3.0+(floor-.5)*2.8
    for(let i=0;i<bays;i++){
      if((variant+floor+i)%3===0)
        panel(bayX(i)-Math.min(1.45,span-.48)*.28,y,front+.024,
          Math.min(1.45,span-.48)*.34,1.18,'curtain'+((variant+floor+i)%9),0xf0e6d2)
    }
  }
  const pickBay=Math.floor(rand(0,bays)),laundryBay=pickBay
  if(variant%3!==0){
    const x=bayX(laundryBay),ry=3.70,rz=front+.18
    box(x,ry,rz,.86,.035,.035,0x777b6f,M.iron)
    for(const s of [-1,1])box(x+s*.40,ry,front+.09,.035,.035,.20,0x777b6f,M.iron)
    local(x,ry,rz-.005,0,()=>hangingFabric(0,1.3,.44,.50,
      vary(pick([0xbec8bd,0x7c9c9b,0xc9b7a2,0x9a6d62])),rand()<.55,rand(0,6)))
  }
  // Most ordinary homes have no air conditioner; at most one household on
  // an occasional building, never a unit on every upper bay.
  if(bays>1&&variant%6===0){
    const x=bayX((laundryBay+1)%bays),ay=3.42,az=front+.15
    box(x,ay,az,.66,.40,.26,0xbfc0b4,M.iron)
    for(const s of [-1,1])box(x+s*.24,ay-.21,front+.11,.04,.045,.22,0x6f746d,M.iron)
    for(let i=0;i<3;i++)panel(x,ay-.09+i*.09,az+.132,.52,.028,M.iron,0x70756e)
  }
}

// Structural extents are shared by the near and far models. The front strip
// is reserved for a tiny threshold and a shallow awning, within the pad.
export function emitInfill(lx,lz,comp,spec,yawDisplay,proxy){
  const {w,d,use}=comp,levels=comp.floors
  if(!Number.isFinite(w)||!Number.isFinite(d)||w<4.4||w>17||d<3.6||d>10.5||
    !Number.isInteger(levels)||levels<1||levels>3||!['shop','home','shed'].includes(use))
    throw new RangeError('Invalid infill dimensions, floors or use')
  const node=comp.buildingNode??comp.node
  const variant=bits(node,'infillVariant',0), roofKind=bits(node,'infillRoof',0)%3
  const wallChoices=characterWalls[comp.composition?.character]
  const [wall,wallMat]=walls[wallChoices?wallChoices[variant%wallChoices.length]:variant%walls.length]
  const doorCol=doors[(variant>>>4)%doors.length],awning=awnings[(variant>>>7)%awnings.length]
  const sign=shops[bits(node,'infillTrade',0)%shops.length]
  const bw=w-.20,bd=d-.58,front=d/2-infillSetback,bz=front-bd/2,back=bz-bd*.5
  const halfW=bw*.5,base=3.0,height=base+(levels-1)*2.8
  // Prefer the widest daylight windows toward survey +V, independent of the
  // entrance door. Local projection of survey south is [-faceU, faceV].
  const southX=-(comp.faceU??0),southZ=comp.faceV??1
  let daylightFace=null
  if(use==='home'){
    if(Math.abs(southX)>Math.abs(southZ))daylightFace=southX>0?'right':'left'
    else if(southZ<0)daylightFace='rear'
  }
  const primaryRear=daylightFace==='rear'
  const primaryRight=daylightFace==='right'
  const primaryLeft=daylightFace==='left'
  const secondary=daylightFace!==null
  const doorW=use==='shed'?Math.min(2.2,bw*.48):Math.min(1.25,bw*.28)
  const doorX=use==='shop'?-bw*.22:use==='home'?-bw*.25:0
  local(lx,comp.padY,lz,yawDisplay,()=>{
    // A retaining skirt reaches 1.2 m below padY. Full detail supplies the
    // collider and walkable support, including proxy-halo physics extraction.
    if(publicFrontage(comp))retainingFoundation(w,d,proxy,1.2,0x77746c)
    else{
      box(0,-.6,0,w,1.2,d,0x77746c,M.stone)
      if(!proxy)ground(0,0,0,w,d)
    }
    box(0,height*.5,bz,bw,height,bd,wall,wallMat,FX.wall)
    if(!proxy)solid(0,height*.5,bz,bw,height,bd)
    const stepZ=(front+d*.5)*.5,stepD=d*.5-front
    flat(doorX,.045,stepZ,doorW+.18,stepD,0xaaa397,M.stone)
    if(!proxy)ground(doorX,.045,stepZ,doorW+.18,stepD)

    // Low eaves and all gable corners remain inside the plot outline.
    const edge=halfW+.04,z0=back-.04,z1=front+.04
    if(roofKind===0){
      flat(0,height+.04,bz,bw+.08,bd+.08,0x66665e,M.roof)
    }else{
      const ridge=height+(roofKind===1?.62:.91)
      quad([-edge,height,z1],[edge,height,z1],[edge,ridge,bz],[-edge,ridge,bz],0x65665e,M.roof)
      quad([edge,height,z0],[-edge,height,z0],[-edge,ridge,bz],[edge,ridge,bz],0x555b56,M.roof)
      triangle([edge,height,z1],[edge,height,z0],[edge,ridge,bz],wall,wallMat,FX.wall)
      triangle([-edge,height,z0],[-edge,height,z1],[-edge,ridge,bz],wall,wallMat,FX.wall)
    }

    // Far silhouettes include the same door and shop name, without the
    // expensive near façade and stock. All interiors remain closed.
    panel(doorX,1.04,front+.012,doorW,2.08,M.wood,doorCol)
    if(use==='shop')panel(0,2.64,front+.018,Math.min(bw-.35,4.8),.60,sign,0xffffff)
    local(0,0,back,Math.PI,()=>laneWall(bw,levels,use==='shed',0,variant,proxy,node,primaryRear))
    for(const side of [-1,1])local(side*halfW,0,bz,side*Math.PI/2,()=>{
      laneWall(bd,levels,use==='shed',side,variant^(side>0?2:0),proxy,node,
        side>0?primaryRight:primaryLeft)
    })
    if(proxy)return

    // Weathered skirting and upright joinery sit flush with the façade.
    box(0,.23,front+.014,bw,.46,.025,0x807b6e,M.stone)
    box(doorX,1.04,front+.03,doorW+.10,2.12,.025,0x5a584c,M.wood)
    panel(doorX,1.05,front+.047,doorW-.08,2.00,M.wood,doorCol)
    box(doorX+doorW*.30,1.03,front+.064,.055,.16,.025,0xb8ae8b,M.iron)
    if(use==='shed'){
      // Plank store doors and an old painted lintel.
      for(let i=1;i<6;i++)box(doorX-doorW*.5+doorW*i/6,1.04,front+.065,.022,1.94,.018,0x3d4840,M.wood)
      box(doorX,2.13,front+.032,doorW+.24,.12,.04,0x8d7b68,M.wood)
    }else{
      const windowX=bw*.21, windowW=secondary?Math.min(bw*.20,1.15):Math.min(bw*.34,2.25)
      const glow=roomGlow(node,'front',0,0,use==='shop')
      const glass=use==='shop'?'shelf':'curtain'+(bits(node,'curtain',0,0)%9)
      panel(windowX,1.54,front+.025,windowW,1.54,glass,glow?0xbab3a4:0x6d8580,FX.glass,glow)
      for(const x of [windowX-windowW*.5,windowX,windowX+windowW*.5])
        box(x,1.54,front+.042,.055,1.62,.035,0x55655b,M.iron)
      for(const y of [.73,1.54,2.35])box(windowX,y,front+.043,windowW+.10,.055,.035,0x69766a,M.iron)
      if(use==='shop'){
        // A partly lowered roll-up shutter leaves the glazed goods display visible.
        const shutterH=.62+((variant>>>12)%3)*.22
        box(windowX,2.32-shutterH*.5,front+.07,windowW,shutterH,.045,0x909184,M.shutter)
        for(let y=2.32-shutterH+.10;y<2.3;y+=.15)box(windowX,y,front+.097,windowW,.018,.018,0x70776e,M.iron)
        // Shallow folding awning never exceeds the front edge of the pad.
        const awW=Math.min(bw-.25,5.0),reach=.30,zEnd=front+reach
        quad([-awW*.5,2.30,front+.04],[awW*.5,2.30,front+.04],
          [awW*.5,2.12,zEnd],[-awW*.5,2.12,zEnd],awning,M.plain,FX.canvas)
        box(0,2.10,zEnd,awW,.065,.035,0xbda987,M.paint)
      }else{
        // Home windows commonly have a simple painted security grille.
        for(let i=-2;i<=2;i++)box(windowX+i*windowW/5,1.54,front+.065,.024,1.46,.025,0x3e5149,M.iron)
      }
    }
    // Upstairs rental rooms have independent small casement windows.
    const bays=Math.max(1,Math.min(5,Math.floor(bw/2.6)))
    for(let floor=1;floor<levels;floor++){
      const y=3.0+(floor-.5)*2.8,span=bw/bays
      const ww=secondary?Math.min(.95,span-.48):Math.min(1.45,span-.48)
      for(let i=0;i<bays;i++){
        const x=(i+.5-bays*.5)*span
        const glow=use==='shed'?0:roomGlow(node,'front',floor,i)
        const glass=use==='shed'?M.plain:'curtain'+(bits(node,'curtain',floor,i)%9)
        panel(x,y,front+.02,ww,1.35,glass,glow?0xbab3a4:0x778e87,FX.glass,glow)
        box(x,y,front+.038,.045,1.40,.032,0x526057,M.iron)
        box(x,y-.72,front+.04,ww+.12,.08,.07,0x999487,M.stone)
      }
    }
    // Surface-mounted rain pipe and small repairs break up repeated walls.
    const pipeX=halfW-.12
    box(pipeX,height*.5,front+.06,.075,height,.075,0x737970,M.iron)
    for(let y=.7;y<height;y+=2.4)box(pipeX,y,front+.10,.15,.045,.025,0x515b53,M.iron)
    const patchX=(variant&1?-1:1)*(halfW-.35)
    panel(patchX,1.75,front+.017,.28,.42,'notice',0xb7a38c)

    // Handcrafted street-level dressing, isolated from placement RNG.
    lod(1,()=>seeded(bits(node,'infillLife',variant),()=>{
      box(0,height-.04,front+.045,bw+.02,.09,.07,0x71685a,M.wood)
      if(roofKind===0)box(0,height+.13,front-.02,bw,.18,.10,wall,wallMat)
      const flySide=variant&1?1:-1
      for(let i=0;i<3;i++){
        const fy=1.46+i*.17+rand(-.03,.03),fx=flySide*(halfW-.30)+rand(-.05,.05)
        panel(fx,fy,front+.019,.13,.17,'flyer'+((variant+i)%6),0xffffff,FX.paper)
      }
      if(use==='shop'){
        const windowX=bw*.21,windowW=Math.min(bw*.34,2.25)
        signDressing(Math.min(bw-.35,4.8),sign,awning,levels,halfW,front)
        awningDressing(Math.min(bw-.25,5.0),awning,front,variant)
        shopGoods(sign,windowX,windowW,variant,front,halfW)
        panel(doorX,2.20,front+.028,.20,.13,'no'+(variant%9),0xffffff)
      }else if(use==='home'){
        homeDressing(variant,doorX,doorW,levels,halfW,front)
      }else{
        shedDressing(variant,doorX,doorW,front,halfW)
        panel(doorX+doorW*.5+.22,2.25,front+.024,.22,.14,'no'+(variant%9),0xffffff)
      }
      upperLife(variant,bays,bw/bays,levels,front)
    }))
  })
}
