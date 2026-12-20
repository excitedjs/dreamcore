import {M,FX,PI,Q,TAU,box,block,column,flat,panel,quad,triangle,rod,loop,solid,ground,light,local,lod,rand,vary} from '../geometry.js'
import {key,stream} from '../world-seed.js'

const greenSteel=0x35564c, stone=0x9f9a88, plaster=0xc5bca6, whiteTile=0xdedcd1
const blueTile=0xc2d3d7, redBrick=0xa05b46, dadoGreen=0x567563, woodBrown=0x74543c
const mass=(proxy,x,y,z,w,h,d,c,m,fx=0)=>proxy?box(x,y,z,w,h,d,c,m,fx):block(x,y,z,w,h,d,c,m,fx)

function casement(x,y,z,w,h,glow=0,proxy=false,card='curtain2'){
  const tint=glow>0?0xc9bd9f:0x768883
  panel(x,y,z+.02,w,h,card,tint,FX.glass,glow)
  if(proxy)return
  box(x,y-h*.5-.05,z+.06,w+.18,.10,.16,stone,M.stone)
  box(x,y+h*.5+.05,z+.05,w+.18,.10,.14,stone,M.stone)
  for(const s of [-1,1])box(x+s*(w*.5+.03),y,z+.04,.06,h,.08,greenSteel,M.iron)
  box(x,y+h*.22,z+.04,w,.05,.07,greenSteel,M.iron)
  lod(1,()=>{
    const cols=w>1.5?3:2
    for(let i=1;i<cols;i++)box(x-w*.5+w*i/cols,y,z+.035,.04,h,.06,greenSteel,M.iron)
  })
}

function redCross(x,y,z,size=.9){
  const arm=size*.34
  box(x,y,z,size,arm,.08,0xb82c24,M.paint)
  box(x,y,z,arm,size,.08,0xb82c24,M.paint)
}

// 1990s Chinese County People's Hospital (large=true, 46×13.5 m, 3 storeys)
// or Township Health Clinic (large=false, 21×11 m, 2 storeys).
// Faces +Z toward the street; forecourt steps sit on +Z.
export function hospital(item,proxy=false){
  const large=!!item.large
  const w=large?46:21, d=large?13.5:11, floors=large?3:2, fh=3.30
  const bodyH=floors*fh, para=large?.55:.45, totalH=bodyH+para
  const frontZ=d*.5, backZ=-d*.5
  const wallCol=large?whiteTile:redBrick, wallMat=large?M.tile:M.redbrick

  // Main masonry volume + plinth + stone cornice + roof parapet.
  mass(proxy,0,bodyH*.5,0,w,bodyH,d,wallCol,wallMat,FX.wall)
  box(0,.38,0,w+.12,.76,d+.12,large?blueTile:stone,large?M.tile:M.stone,FX.wall)
  box(0,bodyH+.08,0,w+.32,.18,d+.32,stone,M.stone)
  box(0,bodyH+para*.5,0,w,.55,d,wallCol,wallMat,FX.wall)
  flat(0,bodyH+.18,0,w-.4,d-.4,0x78766d,M.stone)

  // Floor belt courses and vertical aggregate pilasters.
  for(let k=1;k<floors;k++){
    box(0,k*fh,frontZ+.04,w+.1,.14,.14,stone,M.stone)
    if(!proxy)box(0,k*fh,backZ-.04,w+.1,.14,.14,stone,M.stone)
  }

  // Facade window rhythm.
  const bays=large?10:5, pitch=w/bays
  for(let k=0;k<floors;k++)for(let i=0;i<bays;i++){
    const x=(i+.5-bays*.5)*pitch, y=k*fh+1.75
    const centerBay=large?(i===4||i===5):i===2
    if(k===0&&centerBay)continue
    const lit=k===0&&Math.abs(x)<pitch*2?.82:((i*7+k*3)%4===0?.46:0)
    casement(x,y,frontZ,1.62,1.38,lit,proxy,'curtain'+((i+k)%8))
    if(!proxy)local(x,y,backZ,PI,()=>casement(0,0,0,1.45,1.28,lit*.5,false,'curtain'+((i+2)%8)))
  }
  if(!proxy){
    for(const s of [-1,1])local(s*w*.5,0,0,s*Q,()=>{
      for(let k=0;k<floors;k++)for(const oz of [-2.4,2.4])
        casement(oz,k*fh+1.75,0,1.35,1.28,0,false,'curtain3')
    })
  }

  // Central entrance recess, stone steps, concrete canopy & double doors.
  const hoodW=large?8.8:4.4, hoodD=large?2.35:1.6, hoodY=3.22
  box(0,hoodY,frontZ+hoodD*.5,hoodW,.24,hoodD,stone,M.stone)
  for(const s of [-1,1]){
    box(s*(hoodW*.5-.26),hoodY*.5,frontZ+hoodD-.24,.34,hoodY,.34,stone,M.stone)
    if(!proxy)solid(s*(hoodW*.5-.26),1.5,frontZ+hoodD-.24,.4,3,.4)
  }
  // Walkable two-step concrete entry threshold.
  box(0,.10,frontZ+1.15,hoodW-.4,.20,2.3,0x9b9689,M.stone)
  box(0,.22,frontZ+.65,hoodW-.9,.12,1.3,0xa6a194,M.stone)
  if(!proxy){
    ground(0,.20,frontZ+1.15,hoodW-.4,2.3)
    ground(0,.28,frontZ+.65,hoodW-.9,1.3)
  }
  // Green dado wainscot split around the central double doors so doors are never occluded.
  const dadoSide=(hoodW-3.2)*.5
  if(dadoSide>.3){
    for(const s of [-1,1])box(s*(1.45+dadoSide*.5),.78,frontZ+.02,dadoSide,1.02,.03,dadoGreen,M.paint)
  }
  for(const s of [-1,1]){
    panel(s*.68,1.52,frontZ+.055,1.22,2.24,M.wood,greenSteel)
    panel(s*.68,1.82,frontZ+.075,.92,1.25,'curtain0',0xc4b898,FX.glass,.85)
  }

  // Iconic 3D Crimson Red Cross + county/clinic fascia signs.
  const crossY=totalH+.95
  box(0,totalH+.65,frontZ+.04,large?7.6:4.4,1.35,.22,whiteTile,M.tile)
  redCross(large?-3.1:-1.65,totalH+.68,frontZ+.16,large?.95:.75)
  panel(large?.55:.38,totalH+.68,frontZ+.18,large?5.2:3.0,large?1.18:.76,
    large?'hospitalCounty':'hospitalClinic',0xffffff)
  panel(0,hoodY+.02,frontZ+hoodD+.04,large?2.4:1.9,.54,'hospitalOpd',0xffffff)
  if(large){
    // Emergency side entrance sign & registration window on ground floor.
    panel(w*.5-3.2,2.78,frontZ+.05,1.4,.48,'hospitalEr',0xffffff)
    if(!proxy){
      box(w*.5-3.2,1.22,frontZ+.04,1.4,2.3,.08,greenSteel,M.wood)
    }
  }
  if(!proxy){
    for(const sx of large?[-2.2,2.2]:[0]){
      box(sx,hoodY-.14,frontZ+hoodD*.55,1.15,.06,.12,0xe7eddc,M.plain,FX.lamp,2.2)
    }
    light(0,hoodY-.38,frontZ+hoodD*.55,large?1.25:.95,1)
    // Rooftop stairwell bulkheads & concrete water tank.
    box(large?-14:-5.5,totalH+1.1,-2.2,4.2,2.2,3.4,wallCol,wallMat,FX.wall)
    if(large)box(14,totalH+1.1,-2.2,4.2,2.2,3.4,wallCol,wallMat,FX.wall)
  }
}

// 1990s County Cinema (人民电影院) or Workers' Cultural Palace (工人文化宫).
// Footprint 22×20 m; auditorium behind a recessed 4-pier columned lobby facing +Z.
export function cinema(item,proxy=false){
  const palace=!!item.palace
  const audW=21.6, audD=15.0, eaveH=7.0, ridgeH=8.65
  const audZ=-2.2, lobbyW=17.6, lobbyD=4.0, lobbyZ=audZ+audD*.5+lobbyD*.5 // 7.3
  const frontZ=lobbyZ+lobbyD*.5 // 9.3

  // High mostly-blind brick auditorium hall.
  mass(proxy,0,eaveH*.5,audZ,audW,eaveH,audD,redBrick,M.redbrick,FX.wall)
  box(0,.35,audZ,audW+.16,.70,audD+.16,stone,M.stone)
  if(palace){
    // Stepped Cultural Palace parapet roofline.
    box(0,eaveH+.45,audZ,audW+.2,.9,audD+.2,plaster,M.plaster,FX.wall)
    box(0,eaveH+1.25,audZ+audD*.5-.4,12.4,1.1,.55,plaster,M.plaster,FX.wall)
  }else{
    // Pitched dark-tile auditorium gable roof.
    const hx=audW*.5+.2, z0=audZ-audD*.5-.2, z1=audZ+audD*.5+.2
    quad([-hx,eaveH,z1],[0,ridgeH,z1],[0,ridgeH,z0],[-hx,eaveH,z0],0x4d514b,M.roof)
    quad([0,ridgeH,z1],[hx,eaveH,z1],[hx,eaveH,z0],[0,ridgeH,z0],0x474b45,M.roof)
    triangle([-hx,eaveH,z1],[hx,eaveH,z1],[0,ridgeH,z1],redBrick,M.redbrick,FX.wall)
    triangle([hx,eaveH,z0],[-hx,eaveH,z0],[0,ridgeH,z0],redBrick,M.redbrick,FX.wall)
  }
  // Brick pilasters along the blind side walls to give monumental 1980s/90s rhythm.
  if(!proxy){
    for(const s of [-1,1])for(let k=-2;k<=2;k++){
      box(s*(audW*.5+.08),eaveH*.5,audZ+k*3.2,.18,eaveH,.44,0x8d523d,M.redbrick,FX.wall)
    }
  }

  // Front columned lobby & recessed ticket/entry bays.
  const lobbyH=5.35
  mass(proxy,0,lobbyH*.5,lobbyZ-.55,lobbyW-1.2,lobbyH,lobbyD-1.1,plaster,M.plaster,FX.wall)
  // Upper lobby fascia header & cantilevered concrete marquee canopy.
  box(0,lobbyH+.35,lobbyZ+.25,lobbyW+.4,1.15,lobbyD+.5,plaster,M.plaster,FX.wall)
  box(0,3.62,frontZ+.85,14.6,.24,1.95,stone,M.stone)

  // Four cream sand-finish piers framing 3 wide entry bays.
  for(const px of [-6.3,-2.1,2.1,6.3]){
    box(px,lobbyH*.5,frontZ-.22,.46,lobbyH,.48,0xc7b99b,M.plaster,FX.wall)
    if(!proxy)solid(px,1.5,frontZ-.22,.5,3,.52)
  }
  // Three-rise concrete entrance steps: top landing extends flush back to the lobby wall
  // (z=8.15..9.95, y=0.45) so walkers step seamlessly from stairs right up to the doors!
  const doorZ=frontZ-1.08 // 8.22
  box(0,.225,(doorZ-.06+frontZ+.55)*.5,13.6,.45,frontZ+.55-(doorZ-.06),0x9d998c,M.stone)
  box(0,.15,frontZ+.76,14.0,.30,.44,0x969285,M.stone)
  box(0,.075,frontZ+1.18,14.4,.15,.44,0x8f8b7e,M.stone)
  if(!proxy){
    ground(0,.45,(doorZ-.06+frontZ+.55)*.5,13.6,frontZ+.55-(doorZ-.06))
    ground(0,.30,frontZ+.76,14.0,.44)
    ground(0,.15,frontZ+1.18,14.4,.44)
  }
  // Recessed maroon double doors & warm glowing lobby transoms (sitting cleanly on the 0.45m landing).
  for(const bx of [0,4.2]){
    panel(bx,1.65,doorZ+.04,2.3,2.38,M.wood,0x672e2b)
    panel(bx,3.45,doorZ+.04,3.1,.92,'curtain1',0xd9c79b,FX.glass,.92)
    if(!proxy)for(const sx of [-.6,.6])panel(bx+sx,1.92,doorZ+.07,.75,.95,'curtain0',0xd5c49a,FX.glass,.68)
  }
  // Dedicated left bay ticket booth (售票处) — unoccluded and directly reachable from the landing!
  panel(-4.2,2.42,doorZ+.05,1.55,.42,'cinemaTicket',0xffffff)
  panel(-4.2,1.68,doorZ+.05,1.35,.72,'curtain0',0xd5c59c,FX.glass,.82)
  box(-4.2,1.26,doorZ+.16,1.6,.09,.32,stone,M.stone)
  panel(-4.2,3.45,doorZ+.04,3.1,.92,'curtain1',0xd9c79b,FX.glass,.88)
  // Rooftop title sign.
  panel(0,lobbyH+.38,frontZ+.54,5.4,1.32,palace?'cinemaCulture':'cinemaPeople',0xffffff)
  // Two grounded brick-pedestal movie poster cases flanking the entrance (using real film titles!).
  const posters=['cinemaPoster0','cinemaPoster1']
  const pIdx=(item.seed>>>0)%posters.length
  for(const [px,k] of [[-7.65,0],[7.65,1]]){
    const kz=frontZ+.22
    // Solid brick base pedestal grounded cleanly at y=0 (never floating!).
    box(px,.48,kz,1.68,.96,.34,redBrick,M.redbrick,FX.wall)
    box(px,1.56,kz,1.72,1.24,.24,0x69342b,M.wood)
    box(px,2.24,kz,1.88,.12,.38,stone,M.stone)
    panel(px,1.56,kz+.13,1.52,.98,posters[(pIdx+k)%posters.length],0xffffff)
    if(k===1)panel(px,2.48,kz+.10,1.42,.36,'cinemaShows',0xffffff)
    if(!proxy){
      solid(px,1.1,kz,1.76,2.2,.4)
      box(px,2.14,kz+.22,1.2,.05,.12,0xffe4b0,M.plain,FX.lamp,1.6)
    }
  }
  if(!proxy){
    for(const sx of [-3.4,3.4]){
      box(sx,3.48,frontZ+.95,.95,.06,.12,0xffe2ae,M.plain,FX.lamp,2.1)
      light(sx,3.25,frontZ+.95,.85,0)
    }
  }
}

// 1990s Chinese Open-Gallery Elementary School Teaching Building (外廊式教学楼).
// large=true: 42×11.2 m (3 storeys); large=false: 22×10.4 m (2 storeys).
export function school(item,proxy=false){
  const large=!!item.large
  const w=large?42:22, d=large?11.2:10.4, gal=2.05
  const bodyD=d-gal, floors=large?3:2, fh=3.20
  const bodyH=floors*fh, para=.68, totalH=bodyH+para
  const bodyZ=-gal*.5, frontWallZ=bodyZ+bodyD*.5, galFrontZ=d*.5

  // Main classroom block behind the open exterior corridor.
  mass(proxy,0,bodyH*.5,bodyZ,w,bodyH,bodyD,plaster,M.plaster,FX.wall)
  box(0,.12,0,w+.2,.24,d+.2,stone,M.stone)
  // Roof parapet & rear cornice.
  box(0,bodyH+para*.5,0,w,para,d,plaster,M.plaster,FX.wall)
  box(0,bodyH+para+.04,0,w+.24,.10,d+.24,stone,M.stone)
  flat(0,bodyH+.14,0,w-.35,d-.35,0x78766d,M.stone)

  // Open exterior gallery floor slabs, columns, green dado, and hollow-aperture railings.
  const bays=large?8:4, pitch=w/bays
  for(let k=0;k<floors;k++){
    const fy=k*fh+.18
    // Gallery slab (ground floor is plinth; upper floors cantilever with columns).
    if(k>0){
      box(0,fy,bodyZ+bodyD*.5+gal*.5,w,.22,gal,stone,M.stone)
      // 1.0 m cast-concrete corridor parapet with rectangular openings (花格栏杆).
      box(0,fy+.34,galFrontZ-.08,w,.44,.14,plaster,M.plaster,FX.wall)
      box(0,fy+.96,galFrontZ-.08,w,.14,.18,stone,M.stone)
      if(!proxy){
        const posts=Math.round(w/1.1)
        for(let p=0;p<=posts;p++){
          const px=-w*.5+w*p/posts
          box(px,fy+.72,galFrontZ-.08,.12,.42,.12,stone,M.stone)
        }
      }else{
        box(0,fy+.72,galFrontZ-.08,w,.34,.10,0x999588,M.stone)
      }
    }
    // Green dado (墙裙) kept flush (z+.012) so wooden classroom doors (z+.055) sit proud in front.
    box(0,fy+.50,frontWallZ+.012,w-.2,.94,.024,dadoGreen,M.paint)
    // Square concrete corridor columns.
    for(let i=0;i<=bays;i++){
      const cx=-w*.5+i*pitch
      const colX=i===0?cx+.18:i===bays?cx-.18:cx
      box(colX,fy+fh*.5,galFrontZ-.18,.30,fh,.30,stone,M.stone)
      if(k===0&&!proxy)solid(colX,1.5,galFrontZ-.18,.34,3,.34)
    }
    // Classroom casement windows & wooden doors per bay.
    for(let i=0;i<bays;i++){
      const bx=-w*.5+(i+.5)*pitch
      const lit=k===0&&i===0?.62:0
      casement(bx-.65,fy+1.72,frontWallZ,1.75,1.25,lit,proxy,'curtain'+((i+k)%6))
      if(!proxy){
        panel(bx+1.15,fy+1.12,frontWallZ+.055,.96,2.14,M.wood,woodBrown)
        local(bx,fy+1.72,bodyZ-bodyD*.5,PI,()=>casement(0,0,0,1.65,1.25,0,false,'curtain2'))
      }
    }
  }
  // Red rooftop school motto plaque ("好好学习 天天向上").
  panel(0,bodyH+para*.52,galFrontZ+.05,large?8.4:6.2,.62,'schoolMotto',0xffffff)
  if(!proxy){
    ground(0,.24,galFrontZ-gal*.5,w,gal)
    box(0,fh-.06,galFrontZ-gal*.5,1.15,.06,.12,0xebefe0,M.plain,FX.lamp,1.8)
    light(0,fh-.32,galFrontZ-gal*.5,.7,1)
  }
}

// School courtyard flag dais (升旗台) + 7m flagpole with crimson flag.
export function flagPole(item,proxy=false){
  box(0,.12,0,2.2,.24,2.2,0x9b968a,M.stone)
  box(0,.30,0,1.4,.16,1.4,0xa9a497,M.stone)
  if(!proxy){
    ground(0,.24,0,2.2,2.2)
    solid(0,1.2,0,.22,2.4,.22)
  }
  column(0,.36,0,.055,6.8,0xb8bab4,M.iron,proxy?5:8,.032)
  column(0,7.18,0,.075,.09,0xd5b357,M.iron,6)
  // Crimson flag fluttering gently in the summer breeze.
  panel(.62,6.55,0,1.18,.78,M.plain,0xb82920,FX.fabric)
}

// 1990s outdoor school concrete/steel basketball hoop (篮球架).
export function basketballHoop(item={},proxy=false){
  // Steel pipe stanchion + overhanging arm (court surface stays flush with schoolyard).
  column(0,0,0,.075,3.25,0x55645c,M.iron,proxy?5:8,.065)
  rod([0,2.75,0],[0,3.15,.95],.045,0x55645c,M.iron,5,.045)
  rod([0,2.25,0],[0,2.92,.92],.032,0x55645c,M.iron,4,.032)
  // Weathered white-painted wooden backboard with red target square.
  box(0,3.38,.98,1.80,1.05,.05,0xdcd7c8,M.wood)
  if(item.v3){
    // Painted outline leaves the middle of the weathered backboard visible.
    for(const y of [3.05,3.47])panel(0,y,1.015,.60,.035,M.paint,0xb53428)
    for(const x of [-.28,.28])panel(x,3.26,1.015,.035,.42,M.paint,0xb53428)
    // An open horizontal steel ring, touching the front face of the board.
    loop(0,3.04,1.24,.23,.018,0xc9552c,false,proxy?10:24)
  }else{
    panel(0,3.26,1.015,.56,.42,M.paint,0xb53428)
    box(0,3.04,1.24,.46,.035,.46,0xc9552c,M.iron)
  }
  if(!proxy)solid(0,1.2,0,.26,2.4,.26)
}

// School brick-and-iron entrance gate with overhead lintel arch and horizontal enamel plaque.
export function schoolGate(item,proxy=false){
  const plaque=item.central?'schoolCentral':'schoolFirst'
  for(const s of [-1,1]){
    box(s*2.35,1.55,0,.68,3.1,.68,plaster,M.plaster,FX.wall)
    box(s*2.35,.28,0,.76,.56,.76,stone,M.stone)
    box(s*2.35,3.16,0,.80,.14,.80,stone,M.stone)
    if(!proxy)solid(s*2.35,1.55,0,.74,3.1,.74)
    // Flanking low red-brick wall + iron grille bars.
    box(s*5.5,.55,0,5.6,1.1,.30,redBrick,M.redbrick,FX.wall)
    box(s*5.5,1.14,0,5.6,.10,.38,stone,M.stone)
    if(!proxy){
      solid(s*5.5,1.0,0,5.6,2.0,.34)
      if(!item.v3){
        for(let k=-2;k<=2;k++)box(s*(3.4+k*.45+1.9),1.62,0,.035,.95,.035,0x414d47,M.iron)
        box(s*5.5,2.08,0,5.6,.05,.06,0x414d47,M.iron)
      }
    }
    if(item.v3){
      const bars=proxy?5:9
      for(let k=0;k<bars;k++){
        const x=2.7+5.6*(k+.5)/bars
        box(s*x,1.62,0,.035,.95,.035,0x414d47,M.iron)
      }
      box(s*5.5,2.08,0,5.6,.05,.06,0x414d47,M.iron)
    }
  }
  // Solid concrete gate lintel beam spanning both piers, holding the horizontal enamel sign.
  box(0,3.55,0,5.42,.92,.44,plaster,M.plaster,FX.wall)
  box(0,4.06,0,5.64,.12,.54,stone,M.stone)
  panel(0,3.55,.24,3.8,.84,plaque,0xffffff)
}

// 1990s County Post Office (中国邮电), Supply Co-op (供销合作社), or Xinhua Bookstore (新华书店).
// Footprint 21.6×9.6 m, 2 storeys (7.15 m), facing +Z.
export function civicShop(item,proxy=false){
  const kind=item.variant??0 // 0=post, 1=coop, 2=books
  const w=21.6, d=9.6, h0=3.60, h1=3.00, para=.55, bodyH=h0+h1, frontZ=d*.5
  const wallCol=kind===0?whiteTile:kind===1?0xc9bca3:0xd4cbb6
  const wallMat=kind===0?M.tile:M.plaster

  mass(proxy,0,bodyH*.5,0,w,bodyH,d,wallCol,wallMat,FX.wall)
  box(0,.34,0,w+.12,.68,d+.12,stone,M.stone)
  box(0,bodyH+.06,0,w+.24,.14,d+.24,stone,M.stone)
  box(0,bodyH+para*.5,0,w,para,d,wallCol,wallMat,FX.wall)
  flat(0,bodyH+.14,0,w-.35,d-.35,0x76746b,M.stone)
  const bays=5, pitch=w/bays
  // Exposed brick side walls + real side & rear casement windows (no blank box elevations!).
  if(kind===1&&!proxy){
    for(const s of [-1,1])box(s*(w*.5+.02),bodyH*.5,0,.04,bodyH-.4,d-.2,redBrick,M.redbrick,FX.wall)
  }
  for(const s of [-1,1])local(s*(w*.5+(kind===1&&!proxy?.04:0)),0,0,s*Q,()=>{
    for(const oz of [-2.3,2.3]){
      casement(oz,1.95,0,1.55,1.36,0,proxy,'curtain2')
      casement(oz,h0+1.55,0,1.55,1.32,0,proxy,'curtain4')
    }
  })
  if(!proxy)local(0,0,-frontZ,PI,()=>{
    for(let i=0;i<bays;i++){
      const x=(i+.5-bays*.5)*pitch
      casement(x,h0+1.55,0,1.5,1.26,0,false,'curtain5')
      if(i!==2)casement(x,1.95,0,1.5,1.32,0,false,'curtain1')
    }
  })

  // Five-bay rhythm: upper casements + ground service windows / counters.
  for(let i=0;i<bays;i++){
    const x=(i+.5-bays*.5)*pitch
    casement(x,h0+1.55,frontZ,1.72,1.36,i===2?.58:0,proxy,'curtain'+((i+kind)%7))
    if(i===2)continue
    if(kind===0){
      casement(x,1.95,frontZ,2.1,1.55,i===1||i===3?.72:0,proxy,'curtain0')
    }else{
      panel(x,1.58,frontZ+.03,pitch-.95,2.45,'shelf',kind===2?0x8a8272:0x7e786c,FX.shop,.36)
      if(!proxy){
        // Removable wooden folding door planks (排门板) stacked on the jamb.
        for(const p of [0,1])box(x-pitch*.42+p*.08,1.32,frontZ+.14,.05,2.35,.26,woodBrown,M.wood)
      }
    }
  }
  // Entry hood, double doors & walkable low stone threshold (doors proud at frontZ+.055).
  box(0,3.28,frontZ+.65,4.8,.20,1.3,stone,M.stone)
  box(0,.09,frontZ+.62,4.4,.18,1.2,0x999487,M.stone)
  if(!proxy)ground(0,.18,frontZ+.62,4.4,1.2)
  panel(0,1.42,frontZ+.065,2.2,2.52,M.wood,kind===0?0x2e5944:woodBrown)
  if(!proxy)panel(0,1.72,frontZ+.085,1.7,1.25,'curtain0',0xcac0a0,FX.glass,.76)

  // Signature 1995 institutional fascia mounted flush on the front of the entry hood (zero occlusion!).
  const mainSign=kind===0?(item.postal?'civicPostal':'civicPost'):kind===1?'civicCoop':'civicBooks'
  const subSign=kind===0?'civicTele':kind===1?'civicGoods':'civicNews'
  box(0,3.92,frontZ+1.27,5.04,1.26,.08,stone,M.stone)
  panel(0,3.92,frontZ+1.32,5.0,1.22,mainSign,0xffffff)
  panel(-6.2,3.18,frontZ+.06,2.3,.56,subSign,0xffffff)
  if(kind===0){
    panel(6.2,3.18,frontZ+.06,2.3,.56,'civicParcels',0xffffff)
    // Iconic 1990s dark-green Chinese street postbox (绿色邮筒).
    const bx=3.25, bz=frontZ+1.15
    column(bx,0,bz,.22,1.12,0x2d5e43,M.iron,proxy?6:10,.22)
    column(bx,1.12,bz,.26,.12,0x265039,M.iron,proxy?6:10,.06)
    box(bx,.86,bz+.21,.22,.05,.04,0x1d2520,M.plain)
    if(!proxy)solid(bx,.6,bz,.5,1.25,.5)
  }else if(kind===1&&!proxy){
    // Weathered canvas sun-awning over the co-op counter bay.
    quad([-8.8,2.55,frontZ+1.25],[-2.6,2.55,frontZ+1.25],[-2.6,2.98,frontZ],[-8.8,2.98,frontZ],0x8c7b5c,M.paint,FX.canvas)
  }
  if(!proxy){
    box(0,3.14,frontZ+.72,1.05,.06,.12,0xe8eedb,M.plain,FX.lamp,1.9)
    light(0,2.85,frontZ+.72,.82,1)
  }
}

// 1990s Chinese County-Town Cantilever Traffic Signal (红绿灯悬臂灯杆).
// Stands at curb corner; cantilever arm extends 4.1 m along +X over the arterial carriageway.
export function trafficLight(item,proxy=false){
  const phase=(item.phase??0)%2 // 0 = green active, 1 = red active
  const poleCol=0x5d6760, housing=0x262c28
  // Concrete plinth + grey-green painted steel vertical mast.
  box(0,.22,0,.52,.44,.52,0x8f8c80,M.stone)
  column(0,.44,0,.11,5.45,poleCol,M.iron,proxy?5:8,.085)
  // Overhead cantilever arm extending out over the carriageway (+X) at y = 5.45 m.
  box(2.05,5.48,0,4.1,.14,.14,poleCol,M.iron)
  // Gusset brace & mast finial cap.
  if(!proxy)box(.65,5.08,0,1.05,.07,.07,poleCol,M.iron)
  box(0,5.94,0,.22,.10,.22,0x777f78,M.iron)
  if(!proxy)solid(0,1.5,0,.52,3.0,.52)

  // Three-aspect traffic signal head helper (Red / Amber / Green with hooded visors).
  const head=(x,y,z,scale=1,yaw=0)=>local(x,y,z,yaw,()=>{
    const w=.44*scale, h=1.22*scale, d=.34*scale
    box(0,0,0,w,h,d,housing,M.iron)
    const greenOn=phase===0, redOn=phase===1
    const lamps=[
      [.36*scale, redOn?0xff4335:0x4a1d19, redOn?2.4:0],
      [0,         0x524018,                 0],
      [-.36*scale,greenOn?0x3ce876:0x173e25,greenOn?2.4:0]
    ]
    for(const [ly,col,emit] of lamps){
      for(const s of [-1,1]){
        panel(0,ly,s*(d*.5+.015),.28*scale,.28*scale,M.plain,col,emit>0?FX.lamp:0,emit)
        if(!proxy)box(0,ly+.15*scale,s*(d*.5+.12*scale),.30*scale,.035*scale,.22*scale,housing,M.iron)
      }
    }
  })

  // Main overhead carriageway signal head + near-side secondary/pedestrian head.
  head(2.75,5.16,0,1.0,0)
  if(!proxy){
    head(.32,3.65,0,.74,0)
    // Blue-and-white county street-name blade mounted on the mast.
    box(.72,3.05,0,1.18,.34,.05,0x275182,M.paint)
    panel(.72,3.05,.032,1.08,.26,M.plain,0x2a5b94)
    // Soft signal glow on the road below at dusk/night.
    light(2.75,4.8,0,.45,phase===0?1:0)
  }
}

// 1990s Cruciform Point-Block Residential Tower (点式小高层住宅楼, 6-7 storeys).
// Compact 14.8 × 14.8 m footprint with stepped corners, recessed corner balconies,
// horizontal ceramic-tile colour bands, and a rooftop water-tank pavilion.
export function pointTower(item,proxy=false){
  const r=stream(key(item.seed??0,'point-tower'))
  const levels=item.levels??(r()<.55?6:7)
  const storey=3.0, h=levels*storey, base=14.4, wing=9.2
  const palette=r.pick([
    [0xdad5c7,M.tile,0x346b5c],    // White ceramic tile + jade-green mosaic band
    [0xd8ccb4,M.tile,0x3a5c7e],    // Cream ceramic tile + cobalt-blue band
    [0xc9bea9,M.plaster,0x94483a], // Warm washed plaster + terracotta band
    [0xd2d4cb,M.tile,0x4c6e68]     // Pale grey-mint tile + slate-green band
  ])
  const [wallCol,wallMat,trimCol]=palette

  // Cruciform stepped-corner core (two intersecting 14.4×9.2 m wings -> real recessed corners!).
  mass(proxy,0,h*.5,0,base,h,wing,wallCol,wallMat,FX.wall)
  mass(proxy,0,h*.5,0,wing,h,base,wallCol,wallMat,FX.wall)
  // Stone plinth + bold 1990s horizontal mosaic spandrel trim bands.
  box(0,.52,0,base+.16,1.04,wing+.16,stone,M.stone)
  box(0,.52,0,wing+.16,1.04,base+.16,stone,M.stone)
  for(let k=1;k<=levels;k++){
    const y=k*storey
    const col=k===levels||k===1?trimCol:stone
    const mat=k===levels||k===1?M.tile:M.stone
    box(0,y,0,base+.14,.22,wing+.14,col,mat)
    box(0,y,0,wing+.14,.22,base+.14,col,mat)
  }
  // Roof parapets & distinctive stepped penthouse water-tank pavilion.
  box(0,h+.38,0,base,.76,wing,wallCol,wallMat,FX.wall)
  box(0,h+.38,0,wing,.76,base,wallCol,wallMat,FX.wall)
  flat(0,h+.18,0,base-.4,wing-.4,0x7b7e76,M.stone)
  flat(0,h+.18,0,wing-.4,base-.4,0x7b7e76,M.stone)
  // Stepped rooftop elevator/stair penthouse + blue/green capped water tank pavilion.
  box(0,h+1.55,0,6.2,2.4,6.2,wallCol,wallMat,FX.wall)
  box(0,h+2.85,0,6.7,.22,6.7,trimCol,M.tile)
  box(0,h+3.55,0,3.6,1.2,3.6,0xcbc4b4,M.plaster)
  box(0,h+4.22,0,4.1,.16,4.1,trimCol,M.tile)

  // Recessed corner balconies tucked neatly into the 4 cruciform notches!
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const bx=sx*(wing*.5+1.25), bz=sz*(wing*.5+1.25)
    for(let k=1;k<levels;k++){
      const y=k*storey
      box(bx,y+.10,bz,2.45,.18,2.45,0xa8a395,M.stone)
      box(bx,y+.58,bz+sz*1.12,2.45,.86,.16,trimCol,M.tile)
      box(bx+sx*1.12,y+.58,bz,.16,.86,2.45,trimCol,M.tile)
    }
  }

  // Four-sided windows (casements on upper levels) + ground entrance canopy on +Z.
  for(const rot of [0,Q,PI,-Q])local(0,0,0,rot,()=>{
    const fz=base*.5
    for(let k=0;k<levels;k++){
      if(k===0&&rot===0)continue
      const y=k*storey+1.55
      for(const wx of [-2.4,0,2.4]){
        casement(wx,y,fz,1.65,1.48,(k+Math.abs(wx))%3===0?.65:0,proxy,'curtain'+((k+Math.round(wx+4))%7))
      }
    }
  })
  // Entrance canopy, steps, and glazed lobby door on +Z.
  const fz=base*.5
  box(0,3.12,fz+.85,4.4,.22,1.7,trimCol,M.tile)
  box(0,.09,fz+.75,4.0,.18,1.5,0x999487,M.stone)
  if(!proxy)ground(0,.18,fz+.75,4.0,1.5)
  panel(0,1.48,fz+.06,2.3,2.56,M.iron,0x36443e)
  if(!proxy){
    panel(0,1.62,fz+.08,1.8,1.95,'curtain0',0xd4c8a6,FX.glass,.8)
    box(0,2.98,fz+.95,1.0,.06,.12,0xfff2cf,M.plain,FX.lamp,2.0)
    light(0,2.7,fz+.95,.85,1)
  }
}
