import {M,FX,PI,TAU,box,column,flat,panel,quad,triangle,rod,solid,ground,light,local,rand,vary} from '../geometry.js'
import {grassFan,shrubSpray} from '../vegetation/understory.js'

// Traditional 1990s neighbourhood park square pavilion (四角亭).
// Walkable stepped stone plinth registered via ground() so feet never sink.
export function parkPavilion(item,proxy=false){
  const r=2.15, colPos=1.72, eaveY=3.08, peakY=4.72
  // Stepped stone plinth (walkable low steps around all sides).
  box(0,.10,0,r*2.24,.20,r*2.24,0x8f8c7e,M.stone)
  box(0,.26,0,r*1.98,.14,r*1.98,0x9e9a8b,M.stone)
  if(!proxy){
    ground(0,.20,0,r*2.24,r*2.24)
    ground(0,.33,0,r*1.98,r*1.98)
  }
  // Four weathered oxide-red timber pillars on stone bases.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=sx*colPos, z=sz*colPos
    box(x,.44,z,.30,.22,.30,0xa29d8f,M.stone)
    column(x,.54,z,.115,eaveY-.44,0x793a2d,M.wood,proxy?6:10,.105)
    if(!proxy)solid(x,1.5,z,.32,2.8,.32)
  }
  // Tie beams and decorative cornice under eaves.
  for(const s of [-1,1]){
    box(0,eaveY-.12,s*colPos,colPos*2+.28,.22,.16,0x733529,M.wood)
    box(s*colPos,eaveY-.12,0,.16,.22,colPos*2+.28,0x733529,M.wood)
  }
  // Built-in wooden benches on two opposite sides (leaving N-S walkway clear).
  if(!proxy){
    for(const sx of [-1,1]){
      box(sx*colPos,.68,0,.44,.07,2.45,0x8b4a32,M.wood)
      box(sx*(colPos+.16),1.06,0,.07,.48,2.45,0x783929,M.wood)
      for(const sz of [-.95,0,.95])box(sx*colPos,.50,sz,.36,.32,.10,0x8d887a,M.stone)
      solid(sx*colPos,.82,0,.48,1.1,2.5)
    }
  }
  // Sweeping pyramidal dark-tile roof with slightly upturned corner eaves.
  const eave=r*1.42, mid=r*.72, midY=3.86
  const ring=(rad,y,lift=0)=>[[-rad,y+lift,rad],[rad,y+lift,rad],[rad,y+lift,-rad],[-rad,y+lift,-rad]]
  const lo=ring(eave,eaveY-.08,.07), mi=ring(mid,midY), apex=[0,peakY,0]
  for(let i=0;i<4;i++){
    const j=(i+1)%4
    const edgeMid=[(lo[i][0]+lo[j][0])*.5,eaveY-.10,(lo[i][2]+lo[j][2])*.5]
    triangle(lo[i],edgeMid,mi[i],0x4f5551,M.roof)
    triangle(edgeMid,lo[j],mi[j],0x4f5551,M.roof)
    triangle(edgeMid,mi[j],mi[i],0x4b514d,M.roof)
    triangle(mi[i],mi[j],apex,0x464c48,M.roof)
    if(!proxy){
      rod(lo[i],mi[i],.05,0x676b64,M.stone,4,.042)
      rod(mi[i],apex,.042,0x676b64,M.stone,4,.032)
    }
  }
  // Underside ceiling soffit.
  flat(0,eaveY-.11,0,eave*1.74,eave*1.74,0x65503c,M.wood)
  // Roof finial & plain frosted hanging bulb (1995 park glow).
  column(0,peakY-.05,0,.16,.38,0x7d7a6e,M.stone,proxy?6:10,.04)
  if(!proxy){
    rod([0,eaveY-.11,0],[0,eaveY-.56,0],.018,0x3d3b36,M.iron,4)
    column(0,eaveY-.78,0,.13,.22,0xffdfa4,M.plain,10,.13,FX.lamp,2.2)
    light(0,eaveY-.86,0,1.25,0)
  }
}

// 1995 slotted masonry park boundary wall (花格围墙) with open pedestrian gate & plaque.
export function parkWall(item,proxy=false){
  const w=item.width??16, gap=3.2, side=(w-gap)*.5
  for(const s of [-1,1]){
    const cx=s*(gap*.5+side*.5)
    box(cx,.28,0,side,.56,.26,0x996b54,M.redbrick,FX.wall)
    box(cx,.98,0,side,.12,.32,0xa29d8f,M.stone)
    if(!proxy){
      const posts=Math.max(2,Math.round(side/.8))
      for(let i=0;i<=posts;i++){
        const px=cx-side*.5+side*i/posts
        box(px,.74,0,.12,.38,.20,0x9a9486,M.stone)
      }
      solid(cx,.6,0,side,1.2,.30)
    }else{
      box(cx,.74,0,side,.36,.18,0x989386,M.stone)
    }
    // Pedestrian gate piers flanking the 3.2 m entry.
    box(s*(gap*.5+.26),1.15,0,.52,2.30,.52,0xc0b7a2,M.plaster,FX.wall)
    box(s*(gap*.5+.26),2.34,0,.62,.10,.62,0x9a9588,M.stone)
    if(!proxy)solid(s*(gap*.5+.26),1.15,0,.56,2.30,.56)
  }
  // Overhead gate lintel beam holding the 4.14:1 horizontal '街心公园' plaque with zero distortion.
  box(0,2.62,0,gap+1.04,.60,.42,0xc0b7a2,M.plaster,FX.wall)
  box(0,2.96,0,gap+1.18,.08,.50,0x9a9588,M.stone)
  panel(0,2.62,.22,2.24,.54,'parkGate',0xffffff)
}

// Packed-earth and mossy lawn pad to break up paved stone inside 1995 pocket parks.
export function parkPatch(item,proxy=false){
  const w=item.width??8, d=item.depth??8, grassy=!!item.grass
  flat(0,.008,0,w,d,grassy?0x687b44:0x9c8e6f,grassy?M.moss:M.soil)
  if(!proxy&&grassy){
    const n=Math.min(18,Math.round(w*d*.28))
    for(let i=0;i<n;i++){
      const x=rand(-w*.44,w*.44), z=rand(-d*.44,d*.44)
      local(x,.01,z,rand(0,TAU),()=>grassFan(rand(.5,.9),rand(.18,.42),vary(0x698243)))
    }
  }
}

// Iconic 1990s outdoor concrete ping-pong table (露天水泥乒乓球台).
export function pingPongTable(item,proxy=false){
  const L=2.74, W=1.52, H=.76
  // Two sturdy brick-and-plaster pedestal legs.
  for(const sx of [-.84,.84]){
    box(sx,H*.46,0,.22,H*.92,W*.68,0x8f8c81,M.stone)
  }
  // Smooth concrete playing slab.
  box(0,H-.04,0,L,.08,W,0x7c867e,M.stone)
  // Low central concrete/brick net.
  box(0,H+.075,0,.045,.15,W+.08,0x9e9a8d,M.stone)
  if(!proxy){
    // Crisp white painted court border & center line.
    const y=H+.003
    flat(0,y,W*.5-.025,L-.02,.035,0xdedad0,M.paint)
    flat(0,y,-W*.5+.025,L-.02,.035,0xdedad0,M.paint)
    flat(L*.5-.025,y,0,.035,W-.02,0xdedad0,M.paint)
    flat(-L*.5+.025,y,0,.035,W-.02,0xdedad0,M.paint)
    flat(0,y,0,L-.04,.026,0xd8d4ca,M.paint)
    solid(0,H*.5,0,L+.06,H+.18,W+.06)
  }
}

// Raised red-brick park planter bed with open perimeter stone coping and lush flowers.
export function flowerBed(item,proxy=false){
  const w=item.width??4.4, d=item.depth??2.6, h=.34, rim=.16
  box(0,h*.5,0,w,h,d,0x9a6953,M.redbrick,FX.wall)
  // Four perimeter coping stones framing an open soil/moss planting bed.
  for(const sz of [-1,1])box(0,h+.03,sz*(d*.5-rim*.42),w+.08,.06,rim,0xa6a192,M.stone)
  for(const sx of [-1,1])box(sx*(w*.5-rim*.42),h+.03,0,rim,.06,d-rim*1.6,0xa6a192,M.stone)
  flat(0,h+.015,0,w-rim*1.7,d-rim*1.7,0x584c3a,M.soil)
  flat(0,h+.022,0,w-rim*2.1,d-rim*2.1,0x58713a,M.moss)
  if(!proxy){
    solid(0,h*.55,0,w+.06,h+.14,d+.06)
    const nx=Math.max(2,Math.round(w/.95)), nz=Math.max(2,Math.round(d/.95))
    for(let ix=0;ix<nx;ix++)for(let iz=0;iz<nz;iz++){
      const x=-w*.36+(ix+.5)*(w*.72)/nx+rand(-.12,.12)
      const z=-d*.34+(iz+.5)*(d*.68)/nz+rand(-.10,.10)
      local(x,h+.02,z,rand(0,TAU),()=>grassFan(rand(.62,1.02),rand(.26,.52),vary(0x5d7e3d)))
      if(rand()<.78){
        const ang=rand(0,TAU), sh=rand(.42,.78)
        shrubSpray([x+Math.cos(ang)*.22,h+sh,z+Math.sin(ang)*.22],[x,h+.02,z],.68,ang,.42,0,.58,vary(0x4f7843))
      }
      if(rand()<.72){
        const fh=h+rand(.34,.64), fc=vary([0xd95649,0xe8c454,0xd984a0,0xebe2c2][Math.floor(rand(0,4))])
        for(const [dx,dz] of [[0,0],[.09,.06],[-.08,.07]]){
          quad([x+dx-.065,fh,z+dz],[x+dx+.065,fh,z+dz],[x+dx+.065,fh+.11,z+dz],[x+dx-.065,fh+.11,z+dz],fc,M.plain)
        }
      }
    }
  }
}

// Lightweight distant silhouette for the iconic 56×20 m textile mill compound.
export function textileMillProxy(){
  box(0,.02,0,55.98,.04,19.98,0x948d7e,M.stone)
  // Main brick workshop hall + factory window strips + 5 sawtooth roof ridges.
  box(0,3.0,-4.09,37.64,6.0,10.58,0x9b684e,M.redbrick,FX.wall)
  box(0,6.10,-4.01,38,.18,11.24,0x9a9789,M.stone)
  for(const s of [-1,1]){
    const z=s>0?1.24:-9.42
    for(const k of [-1,1])box(k*10.9,3.28,z,14.4,3.1,.06,0x677975,M.plain,FX.glass)
  }
  for(let j=-2;j<=2;j++){
    const x=j*7.6, a=x-3.8, b=x+3.8, ridge=x-2.92, back=-9.6, front=1.58, h=6.18, H=8.17
    quad([ridge,H,front],[b,h,front],[b,h,back],[ridge,H,back],0x656969,M.roof)
    quad([a,h,front],[ridge,H,front],[ridge,H,back],[a,h,back],0x7d908b,M.plain,FX.glass,.3)
  }
  // 26 m brick smokestack with red-and-white aviation warning bands.
  column(-23.4,0,-5,1.8,19.0,0x995e45,M.redbrick,10,1.08)
  column(-23.4,19.0,-5,1.08,1.5,0xd6c9a6,M.plaster,10,1.02)
  column(-23.4,20.5,-5,1.02,1.5,0xa3412a,M.redbrick,10,.96)
  column(-23.4,22.0,-5,.96,1.5,0xd6c9a6,M.plaster,10,.90)
  column(-23.4,23.5,-5,.90,1.6,0xa3412a,M.redbrick,10,.84)
  column(-23.4,25.1,-5,.84,.9,0x50463e,M.brick,10,.84)
  // 17 m elevated mushroom water reservoir with teal paint rings and cone roof.
  column(23,0,-2,1.65,10.5,0xaea893,M.plaster,10,1.28)
  column(23,10.5,-2,1.28,1.7,0x9a9789,M.stone,12,2.85)
  column(23,12.2,-2,2.85,.4,0x436966,M.paint,12,2.85)
  column(23,12.6,-2,2.85,2.7,0xc0b59b,M.plaster,12,2.85)
  column(23,15.3,-2,2.85,.45,0x4d726d,M.paint,12,2.85)
  column(23,15.75,-2,2.83,.95,0x8b897d,M.stone,12,.45)
  // Boiler house, guardroom & front gate arch.
  box(-23.39,2.2,3.61,6.58,4.4,6.25,0x967057,M.brick,FX.wall)
  box(7.48,1.6,7.51,4.92,3.2,3.94,0xbdb59f,M.plaster,FX.wall)
  box(0,4.8,9.2,9.84,1.62,.9,0x8a3024,M.paint)
  // Perimeter walls.
  box(0,1.18,-9.82,55.7,2.36,.28,0x9b684e,M.brick,FX.wall)
  for(const s of [-1,1])box(s*27.78,1.18,-.24,.33,2.36,18.94,0x98745d,M.brick,FX.wall)
}
