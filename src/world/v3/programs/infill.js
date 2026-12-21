// Compact, closed buildings for small spaces between larger planned lots.
// Local +Z faces the street. The pad, eaves and all detail stay inside w × d.
import {local,box,flat,panel,quad,triangle,solid,ground,M,FX} from '../../geometry.js'
import {bits} from '../seed.js'

const shops=['shopProduce','shopTailor','civicGoods','noodle','barber','workshop','pharmacy','book']
const walls=[
  [0xb8b1a0,M.plaster],[0xa47a65,M.redbrick],[0xc2c0b0,M.tile],
  [0xafa696,M.brick],[0xc0b6a1,M.plaster],[0x98715f,M.redbrick],
]
const doors=[0x3c5c51,0x654b3b,0x52615d,0x6b4b40]
const awnings=[0x9a4437,0x446879,0x617461,0x9b7048]

// A shop's back rooms overlook the service lane. Narrow gables get a high
// light or vent instead of another shopfront. Keep even the sill inside the
// 8 cm left between the back wall and the neighbouring lot.
function laneWall(length,levels,shed,gable,variant,proxy){
  const count=gable?1:Math.max(1,Math.min(4,Math.floor(length/2.75)))
  const step=length/count
  const frame=variant&1?0x495d5a:0x54453c
  const high=shed||gable
  const w=high?.86:1.36,h=shed?.38:high?.63:1.23
  for(let f=0;f<levels;f++){
    const y=2.8*f+(high?2.02:1.55)
    for(let i=0;i<count;i++){
      const x=gable?length*(variant&2?.17:-.17):(i+.5-count/2)*step
      if(proxy){
        if(f===levels-1&&i===Math.floor(count/2))panel(x,y,.023,w,h,M.plain,0x617170)
        continue
      }
      panel(x,y,.014,w+.13,h+.14,M.wood,frame)
      panel(x,y,.023,w,h,M.plain,shed?0x333530:0x778983,shed?0:FX.glass)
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

// Structural extents are shared by the near and far models. The front strip
// is reserved for a tiny threshold and a shallow awning, within the pad.
export function emitInfill(lx,lz,comp,spec,yawDisplay,proxy){
  const {w,d,use}=comp,levels=comp.floors
  if(!Number.isFinite(w)||!Number.isFinite(d)||w<4.4||w>17||d<3.6||d>10.5||
    !Number.isInteger(levels)||levels<1||levels>3||!['shop','home','shed'].includes(use))
    throw new RangeError('Invalid infill dimensions, floors or use')
  const node=comp.buildingNode??comp.node
  const variant=bits(node,'infillVariant',0), roofKind=bits(node,'infillRoof',0)%3
  const [wall,wallMat]=walls[variant%walls.length]
  const doorCol=doors[(variant>>>4)%doors.length],awning=awnings[(variant>>>7)%awnings.length]
  const sign=shops[bits(node,'infillTrade',0)%shops.length]
  const bw=w-.20,bd=d-.58,bz=-.21,front=bz+bd*.5,back=bz-bd*.5
  const halfW=bw*.5,base=3.0,height=base+(levels-1)*2.8
  const doorW=use==='shed'?Math.min(2.2,bw*.48):Math.min(1.25,bw*.28)
  const doorX=use==='shop'?-bw*.22:use==='home'?-bw*.25:0
  local(lx,comp.padY,lz,yawDisplay,()=>{
    // A retaining skirt reaches 1.2 m below padY. Full detail supplies the
    // collider and walkable support, including proxy-halo physics extraction.
    box(0,-.6,0,w,1.2,d,0x77746c,M.stone)
    box(0,height*.5,bz,bw,height,bd,wall,wallMat,FX.wall)
    if(!proxy){
      solid(0,height*.5,bz,bw,height,bd)
      ground(0,0,0,w,d)
    }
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
    local(0,0,back,Math.PI,()=>laneWall(bw,levels,use==='shed',false,variant,proxy))
    for(const side of [-1,1])local(side*halfW,0,bz,side*Math.PI/2,()=>{
      laneWall(bd,levels,use==='shed',true,variant^(side>0?2:0),proxy)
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
      const windowX=bw*.21, windowW=Math.min(bw*.34,2.25)
      panel(windowX,1.54,front+.025,windowW,1.54,M.plain,0x6d8580,FX.glass)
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
      const y=3.0+(floor-.5)*2.8,span=bw/bays,ww=Math.min(1.45,span-.48)
      for(let i=0;i<bays;i++){
        const x=(i+.5-bays*.5)*span
        panel(x,y,front+.02,ww,1.35,M.plain,0x778e87,FX.glass)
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
  })
}
