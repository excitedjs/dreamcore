// Dense 1990s county-town walk-up shells over existing street-front shops.
// The ground floor stays the authored highStreet() shop (levels:1); this helper
// masks its single-storey roof ornament and builds the weathered residential
// floors above it. Local +Z faces the street, like the shop layouts.
import {local,seeded,box,flat,panel,quad,solid,column,rod,hangingFabric,M,FX} from '../../geometry.js'

const BASE_Y=4.394
const PALETTES=[
  {wall:0xb3aa97,mat:M.plaster,trim:0x8e897d,frame:0x4f5d57},
  {wall:0xa37a64,mat:M.redbrick,trim:0x8a8477,frame:0x4c5952},
  {wall:0xb9b3a2,mat:M.brick,trim:0x8f8b7e,frame:0x5d5347},
  // Neutral cement render replaces the old striped tile palette on large walls.
  {wall:0xa8a294,mat:M.plaster,trim:0x858176,frame:0x475651},
  {wall:0xa99f8a,mat:M.plaster,trim:0x858174,frame:0x5b5146},
]
// The block's construction history provides the family of finishes; the
// section seed still varies the actual shade and household details.
const CHARACTER_PALETTES={workUnit:[0,2,3],riverside:[0,3,4],oldStreet:[1,2,4],civic:[0,2,3],residential:[0,3,4]}
const cloths=[0xbfd2d1,0xd9cdb5,0x394f6c,0x963235,0xd39782,0xe0d6c9,0x718981]
// Warm/cool occupied-room glazing; roughly 30% of rooms are lit around 0.9.
const litTints=[0xffe0aa,0xffd08a,0xe8efd8,0xbfd7e8,0xf3c98f]

function mix(x){
  x=(x^61)^(x>>>16)
  x=Math.imul(x,0x9e3779b1)
  x^=x>>>13
  x=Math.imul(x,0x85ebca6b)
  x^=x>>>16
  return x>>>0
}
function hash(seed,salt=0){
  return mix(((seed>>>0)^Math.imul((salt|0)+1,0x9e3779b9))>>>0)
}
function h01(seed,salt){return hash(seed,salt)/4294967296}
function hRange(seed,salt,lo,hi){return lo+(hi-lo)*h01(seed,salt)}
function hInt(seed,salt,n){return Math.floor(h01(seed,salt)*n)}
function shade(hex,k){
  const c=v=>Math.max(0,Math.min(255,Math.round(v*k)))
  return (c((hex>>16)&255)<<16)|(c((hex>>8)&255)<<8)|c(hex&255)
}
function roomLight(seed,salt){
  if(h01(seed,salt)>=.30)return null
  return {
    tint:litTints[hInt(seed,salt+4096,litTints.length)],
    glow:.86+.08*h01(seed,salt+8192),
  }
}

// Pure deterministic descriptor list aligned with commerceShopLayouts().layouts.
// Call once per compound inside emitCommerceCompound; pass the same layouts
// from commerceShopLayouts(comp,spec).layouts. Returns [] outside open blocks.
export function openBlockLayouts(comp,spec,layouts){
  const ob=comp?.openBlock
  if(!ob||spec?.kind==='market'||!Array.isArray(layouts)||!layouts.length)return []
  const groupSeed=(ob.seed??comp.node?.a??0)>>>0
  const rawFloors=Number.isFinite(ob.floors)?ob.floors:(comp.floors??4)
  const floors=Math.max(4,Math.min(6,Math.round(rawFloors)))
  const upperFloors=floors-1
  const pitch=2.76+.16*h01(groupSeed,2)
  const choices=CHARACTER_PALETTES[comp.composition?.character]
  const pal=PALETTES[choices?choices[hInt(groupSeed,1,choices.length)]:hInt(groupSeed,1,PALETTES.length)]
  const groupTrim=pal.trim
  // Exposed gable ends: primary-range ends not covered by an adjoining row
  // section. The recessed corner wing does not cover the street-facing gable.
  const normal=layouts.filter(l=>!l.cornerWing)
  const covered=(lay,side)=>{
    if(lay.cornerWing)return true
    const half=l=>l.w*.5*Math.abs(Math.cos(l.syaw??0))+3.9*Math.abs(Math.sin(l.syaw??0))
    const a0=lay.sx-half(lay),a1=lay.sx+half(lay)
    for(const b of normal){
      if(b===lay)continue
      if(Math.abs((lay.sz??0)-(b.sz??0))>1.6)continue
      const b0=b.sx-half(b),b1=b.sx+half(b)
      const gap=side<0?a0-b1:b0-a1
      if(gap>=-.6&&gap<=.8)return true
    }
    return false
  }
  return layouts.map((lay,i)=>{
    const sh=lay.sh??{}
    const w=lay.w??sh.width??6
    const seed=mix(groupSeed^((sh.seed??0)>>>0)^Math.imul(i+1,0x85ebca6b))
    const wall=shade(pal.wall,.94+.12*h01(seed,1))
    const trim=shade(groupTrim,.96+.08*h01(seed,2))
    // A shallow jettied upper wall also encloses highStreet's old roof
    // ornament (max z≈3.92). Every section stays inside the existing pad.
    const front=3.94+.10*h01(seed,3)
    const back=-3.605
    const depth=front-back
    const roofLift=.18*h01(seed,4)
    const roofY=BASE_Y+upperFloors*pitch+roofLift
    const bays=Math.max(2,Math.min(4,Math.round(w/3.15)))
    const span=w/bays
    const bayShift=hRange(seed,5,-.08,.08)
    const households=1+(h01(seed,6)<.45?1:0)
    const balconies=[]
    const balconyBay=hInt(seed,7,bays)
    for(let f=1;f<=upperFloors;f++){
      if(h01(seed,100+f)<.58){
        const bw=Math.max(1.9,Math.min(span-.38,2.35+.35*h01(seed,200+f)))
        const raw=(balconyBay+.5-bays*.5)*span+bayShift+hRange(seed,300+f,-.12,.12)
        const x=Math.max(-w*.5+bw*.5+.12,Math.min(w*.5-bw*.5-.12,raw))
        balconies.push({
          floor:f,x,w:bw,
          // The cantilever is deep enough to read as a balcony from the
          // pavement, while staying behind the shop awning and plot edge.
          depth:.62+.16*h01(seed,400+f),
          enclosed:h01(seed,500+f)<.24,
        })
      }
    }
    const bhOn=h01(seed,8)<.55
    const bulkhead=bhOn?{
      x:Math.max(-w*.5+1.4,Math.min(w*.5-1.4,hRange(seed,9,-.18,.18)*w)),
      z:hRange(seed,10,-1.35,-.55),
      w:Math.min(2.7,Math.max(1.6,w*.3)),
      d:1.8,
      h:1.05+.25*h01(seed,11),
    }:null
    const acOn=h01(seed,12)<.16
    const ac=acOn?{
      floor:1+hInt(seed,13,Math.max(1,upperFloors)),
      bay:hInt(seed,14,bays),
    }:null
    const laundryOn=h01(seed,15)<.55
    const laundry=laundryOn?{
      floor:1+hInt(seed,16,Math.max(1,upperFloors)),
      bay:hInt(seed,17,bays),
      count:h01(seed,18)<.32?2:1,
    }:null
    return {
      id:`${ob.id??'open'}/upper/${i}`,
      groupId:ob.id??'open',
      seed,index:i,cornerWing:!!lay.cornerWing,
      sx:lay.sx,sz:lay.sz,syaw:lay.syaw,
      w,d:depth,front,back,cz:(front+back)*.5,
      baseY:BASE_Y,floors,upperFloors,pitch,roofY,
      wall,mat:pal.mat,trim,frame:pal.frame,
      bays,span,bayShift,households,
      // Shared construction family; occupancy remains section/floor specific.
      facadeRhythm:hInt(groupSeed,41,3), roofProfile:hInt(groupSeed,42,2),
      gables:lay.cornerWing?[]:[-1,1].filter(side=>!covered(lay,side)),
      balconies,bulkhead,ac,laundry,
    }
  })
}

// Small condenser kept to one household on a minority of sections.
function condenser(sec,x,y){
  const z=sec.front+.20
  box(x,y,z,.78,.44,.30,0xc0c1b5,M.paint)
  panel(x-.06,y,z+.156,.54,.32,M.iron,0x4a524c)
  panel(x+.27,y+.10,z+.158,.12,.08,M.plain,0x55767a)
  for(let i=-2;i<=2;i++)panel(x-.06,y+i*.055,z+.162,.50,.018,M.iron,0x8d9187)
  for(const s of [-1,1])box(x+s*.28,y-.25,z-.05,.045,.06,.36,0x5c625c,M.iron)
}

function dryingRack(sec,x,y,floor){
  const length=1.18, z=sec.front+.40
  box(x,y,z,length,.038,.038,0x676d64,M.iron)
  for(const s of [-1,1])box(x+s*(length*.5-.04),y,sec.front+.20,.035,.035,.40,0x676d64,M.iron)
  const n=sec.laundry?.count??1
  for(let i=0;i<n;i++){
    const gx=x+(n===1?0:(i-.5)*.54)
    const tint=cloths[hInt(sec.seed,700+floor*7+i,cloths.length)]
    const shirt=h01(sec.seed,800+floor*7+i)<.48
    local(gx,y-.01,z-.01,0,()=>hangingFabric(0,1.02,.40,.48,tint,shirt,i+floor*.7))
  }
}

// Gable casement on an exposed end wall; local frame is the gable face.
function gableWindow(sec,gseed,side,lx,y,f,ww,wh,index,trim,frame){
  const room=roomLight(gseed,2100+f*19+index*7)
  const tint=room?room.tint:((hash(gseed,2200+f*13+index)%5===0)?0xc6b99d:0x7c918d)
  panel(lx,y,.032,ww,wh,'curtain'+((sec.seed+f*3+index)%9),tint,FX.glass,room?room.glow:0)
  panel(lx,y+wh*.5+.055,.044,ww+.20,.085,M.paint,frame)
  panel(lx,y-wh*.5-.055,.048,ww+.24,.085,M.stone,trim)
  for(const s of [-1,1])panel(lx+s*(ww*.5+.045),y,.044,.075,wh+.10,M.paint,frame)
  panel(lx,y,.040,.05,wh,M.paint,frame)
  panel(lx,y+wh*.20,.040,ww,.045,M.paint,frame)
  if(hash(gseed,2300+f*11+index)%5<2){
    const drape=cloths[hash(gseed,2350+f*11+index)%cloths.length]
    panel(lx-ww*.5+.11,y,.036,.17,wh*.92,M.plain,drape,FX.fabric)
    if(hash(gseed,2380+f*11+index)%2)panel(lx+ww*.5-.11,y,.036,.17,wh*.92,M.plain,drape,FX.fabric)
  }
  if(hash(gseed,2400+f*11+index)%5<2){
    const iron=0x4f564f
    for(const dy of [-wh*.38,0,wh*.38])panel(lx,y+dy,.058,ww+.12,.026,M.iron,iron)
    for(let k=-2;k<=2;k++)panel(lx+k*ww*.24,y,.058,.022,wh,M.iron,iron)
  }
}

// Exposed end wall: neutral render cladding over the stripe-prone wall
// material, older concrete decoration, gable casements and service stacks.
function emitGable(sec,side,proxy){
  const {baseY,roofY,trim,frame,upperFloors,pitch}=sec
  const depth=sec.front-sec.back
  // Local x runs along the gable depth; front (street end) is o=0.
  const pos=o=>side*(o-depth*.5)
  if(proxy){
    // One dark street-side casement per floor; keeps proxy within budget.
    for(let f=1;f<=upperFloors;f++){
      const y=baseY+(f-.5)*pitch+.12
      panel(pos(1.7),y,.018,1.28,1.28,M.plain,0x5f6f6c)
    }
    return
  }
  const gseed=mix(sec.seed^Math.imul(side<0?0x1f3d5b79:0x6a09e667,0x9e3779b1))
  const height=roofY-baseY
  const clad=shade(0x9f9c92,.94+.10*h01(gseed,1))
  const cladW=depth-.14,cladH=height-.30,cladY=baseY+.18+cladH*.5
  // Restrained neutral cladding with concrete belts, damp dado and pilasters.
  panel(0,cladY,.012,cladW,cladH,M.plaster,clad)
  panel(0,baseY+.09,.022,depth-.04,.18,M.stone,trim)
  panel(0,roofY-.08,.022,depth-.04,.16,M.stone,shade(trim,1.04))
  panel(0,baseY+.48,.018,depth-.20,.46,M.stone,shade(clad,.82))
  for(let f=1;f<upperFloors;f++)
    panel(0,baseY+f*pitch,.024,depth-.10,.10,M.stone,shade(trim,1.03))
  for(const e of [-1,1])
    panel(e*(depth*.5-.14),cladY,.020,.18,cladH,M.plaster,shade(clad,.92))
  panel(pos(depth*(.32+.16*h01(gseed,2))),cladY,.016,.028,cladH,M.plain,shade(clad,.78))
  // Enclosed service balcony stack on a minority of gables.
  const hasBalcony=h01(gseed,80)<.44
  const balW=1.48+.24*h01(gseed,81)
  const balX=pos(depth*.72)
  const balD=.17+.04*h01(gseed,82)
  // Patch repairs and faded painted panel.
  for(let i=0;i<5;i++){
    const px=pos(.55+h01(gseed,10+i)*(depth-1.1))
    if(hasBalcony&&Math.abs(px-balX)<balW*.5+.15)continue
    const py=baseY+.42+h01(gseed,20+i)*(height-.86)
    const pw=.32+.42*h01(gseed,30+i),ph=.24+.36*h01(gseed,40+i)
    const tone=hInt(gseed,50+i,4)
    if(tone===0)panel(px,py,.017,pw,ph,M.plaster,shade(clad,1.07))
    else if(tone===1)panel(px,py,.017,pw,ph,M.stone,0x86847b)
    else if(tone===2)panel(px,py,.017,pw,ph,M.redbrick,0x8f6656)
    else panel(px,py,.017,pw,ph,M.plaster,shade(clad,.88))
  }
  if(h01(gseed,3)<.36){
    const signTones=[0x8b8c82,0x8c8477,0x818a86]
    const so=hasBalcony?depth*.42:depth*(.52+.12*h01(gseed,4))
    const sx=pos(so)
    const sy=baseY+.75*pitch+.37
    panel(sx,sy,.018,1.65+.5*h01(gseed,5),.30,M.plaster,signTones[hInt(gseed,6,3)])
    panel(sx,sy+.05,.019,1.25,.05,M.plaster,0x9c9788)
  }
  if(hasBalcony){
    box(balX,cladY,.012+balD*.5,balW,cladH,balD,shade(clad,.92),M.plaster,FX.wall)
    for(let f=1;f<upperFloors;f++)
      panel(balX,baseY+f*pitch,balD+.026,balW,.10,M.stone,shade(trim,1.02))
    for(let f=1;f<=upperFloors;f++){
      const y=baseY+(f-.5)*pitch+.14
      const room=roomLight(gseed,2500+f*11)
      const ww=balW-.32,wh=Math.min(1.18,pitch-.92)
      panel(balX,y,balD+.030,ww,wh,M.plain,room?room.tint:0x758783,FX.glass,room?room.glow:0)
      panel(balX,y+wh*.5+.05,balD+.038,ww+.16,.07,M.paint,frame)
      panel(balX,y-wh*.5-.05,balD+.038,ww+.18,.07,M.stone,trim)
      for(const s of [-1,1])panel(balX+s*(ww*.5+.04),y,balD+.038,.065,wh+.08,M.paint,frame)
      panel(balX,y,balD+.036,.045,wh,M.paint,frame)
    }
    box(balX-balW*.5+.12,cladY,balD+.035,.06,cladH,.06,0x6b7168,M.iron)
  }
  // Gable casements, street side first (front of gable).
  for(let f=1;f<=upperFloors;f++){
    const y=baseY+(f-.5)*pitch+.12
    const oMain=1.52+.22*h01(gseed,70)
    gableWindow(sec,gseed,side,pos(oMain),y,f,1.34+.10*h01(gseed,71),1.42,0,trim,frame)
    const blocked=h01(gseed,60+f*3)<.15
    const lx2=pos(hasBalcony?3.85:4.35)
    if(blocked){
      panel(lx2,y,.024,1.02,1.18,M.brick,shade(clad,.80))
      panel(lx2,y+.64,.030,1.18,.10,M.stone,trim)
      panel(lx2,y-.64,.030,1.22,.10,M.stone,trim)
      for(const s of [-1,1])panel(lx2+s*.56,y,.030,.08,1.24,M.stone,trim)
      panel(lx2,y,.032,.05,1.18,M.stone,shade(trim,.86))
    }else{
      gableWindow(sec,gseed,side,lx2,y,f,.98,1.18,1,trim,frame)
    }
  }
  // Downpipes, conduit, meter box and vents.
  const pipeLx=pos(.22+.08*h01(gseed,90))
  box(pipeLx,cladY,.055,.085,cladH,.085,0x666c64,M.iron)
  for(let y=baseY+.75;y<roofY-.35;y+=2.2)
    panel(pipeLx,y,.102,.16,.04,M.iron,0x555d55)
  if(h01(gseed,91)<.62){
    const cLx=pos(depth-.24-.10*h01(gseed,92))
    box(cLx,cladY,.045,.05,cladH,.05,0x5f665f,M.iron)
    panel(cLx,baseY+1.2*pitch,.073,1.1,.045,M.iron,0x5f665f)
  }
  if(h01(gseed,93)<.52){
    const mx=pos(depth*(.34+.08*h01(gseed,94))),my=baseY+.55
    box(mx,my,.075,.34,.46,.12,0x7b8076,M.iron)
    panel(mx,my,.138,.22,.30,M.plain,0x6d746c)
  }
  if(h01(gseed,95)<.42){
    const vx=pos(depth*(.60+.12*h01(gseed,96))),vy=baseY+height-.55
    box(vx,vy,.045,.36,.28,.08,0x7d7f76,M.iron)
    for(let i=-1;i<=1;i++)panel(vx,vy+i*.075,.088,.30,.022,M.iron,0x555b55)
  }
}

// Emits the upper residential mass and facade for one section. Call at the
// compound-local frame (inside local(lx,comp.padY,lz,yawDisplay,...)); this
// helper applies section.sx/sz/syaw itself. Full pass adds matching upper OBB
// collision; proxy pass emits the corresponding silhouette without collision.
export function emitOpenBlockUpper(sec,proxy){
  if(!sec)return
  local(sec.sx,0,sec.sz,sec.syaw,()=>{
    const {w,front,back,cz,baseY,roofY,wall,mat,trim,frame,bays,span,bayShift}=sec
    const height=roofY-baseY, depth=front-back
    // Main opaque upper mass. Starts at the old cornice top and fully masks
    // the single-storey highStreet roof (ridge, parapet, shed and crown).
    box(0,baseY+height*.5,cz,w,height,depth,wall,mat,FX.wall)
    // Roof slab / cap shared by both LODs.
    if(!proxy)flat(0,roofY+.012,cz,w-.03,depth-.03,0x68675f,M.roof)
    // The same front parapet mass appears at both detail levels. A stepped
    // family has the original maximum height but a shorter raised centre.
    if(proxy){
      // Proxy presents the same roof outline with just the visible face.
      if(sec.roofProfile){
        panel(0,roofY+.11,front+.011,w,.22,mat,wall,FX.wall)
        panel(0,roofY+.28,front+.011,w*.48,.12,mat,wall,FX.wall)
      }else panel(0,roofY+.17,front+.011,w,.34,mat,wall,FX.wall)
    }else if(sec.roofProfile){
      box(0,roofY+.11,front-.09,w,.22,.20,wall,mat,FX.wall)
      box(0,roofY+.28,front-.09,w*.48,.12,.20,wall,mat,FX.wall)
    }else box(0,roofY+.17,front-.09,w,.34,.20,wall,mat,FX.wall)
    if(proxy){
      // Roof bulkhead silhouette; facade base remains the shop cornice.
      if(sec.bulkhead){
        const b=sec.bulkhead
        // Three visible faces retain the bulkhead silhouette at street level
        // without drawing the hidden bottom, back and roof in the proxy.
        panel(b.x,roofY+b.h*.5,b.z+b.d*.5,b.w,b.h,mat,wall,FX.wall)
        for(const s of [-1,1])
          local(b.x+s*b.w*.5,roofY+b.h*.5,b.z,s*Math.PI/2,()=>
            panel(0,0,0,b.d,b.h,mat,wall,FX.wall))
      }
      // Two dark window columns per floor (no FX.glass in proxy, preserving
      // the ground-shop glazing contract on sh.levels=1).
      const idx=bays===2?[0,1]:[0,bays-1]
      for(let f=1;f<=sec.upperFloors;f++){
        const y=baseY+(f-.5)*sec.pitch+.12
        for(const i of idx){
          const x=(i+.5-bays*.5)*span+bayShift
          panel(x,y,front+.018,Math.min(1.42,span*.44),1.24,M.plain,0x61716f)
        }
        const bal=sec.balconies.find(b=>b.floor===f)
        if(bal){
          const by=baseY+(f-1)*sec.pitch+.10
          flat(bal.x,by,front+bal.depth*.5,bal.w,bal.depth,trim,M.stone)
          panel(bal.x,by+.26,front+bal.depth-.03,bal.w,.52,M.plain,bal.enclosed?0x7b817b:0x73766c)
        }
      }
      for(const side of sec.gables??[])
        local(side*w*.5,0,cz,side*Math.PI/2,()=>emitGable(sec,side,true))
      return
    }
    // Full pass: exact upper collision inside the shop footprint, covered by
    // extractProxyPropSolids() so proxy tiles never draw duplicate boxes.
    solid(0,baseY+height*.5,.02,w-.16,height,6.96)

    // Concrete belt at the old shop cornice line.
    box(0,baseY+.09,front-.07,w+.04,.18,.18,trim,M.stone)

    // Weathered facade: patch repairs behind the joinery.
    seeded(sec.seed^0x51a7,()=>{
      for(let i=0;i<6;i++){
        const pw=.28+(hash(sec.seed,1000+i)%100)/100*.55
        const ph=.22+(hash(sec.seed,1050+i)%100)/100*.5
        const px=Math.max(-w*.5+pw*.5+.06,Math.min(w*.5-pw*.5-.06,(hash(sec.seed,900+i)/4294967296-.5)*(w-.6)))
        const py=baseY+.35+(hash(sec.seed,950+i)/4294967296)*(height-.7)
        const tone=hash(sec.seed,1100+i)%4
        if(tone===0)panel(px,py,front+.007,pw,ph,M.plaster,0x8f8778)
        else if(tone===1)panel(px,py,front+.007,pw,ph,M.redbrick,0x9a6450)
        else if(tone===2)panel(px,py,front+.007,pw,ph,M.stone,0x7e7f76)
        else panel(px,py,front+.007,pw,ph,M.plaster,0xa9a08c)
      }
    })

    // Floor slab bands and roof parapet.
    for(let f=1;f<sec.upperFloors;f++)
      box(0,baseY+f*sec.pitch,front+.015,w,.12,.10,trim,M.stone)
    box(0,roofY+.15,back+.10,w,.30,.20,wall,mat,FX.wall)
    for(const s of [-1,1])
      box(s*(w*.5-.09),roofY+.13,cz,.18,.28,depth-.24,wall,mat,FX.wall)

    // Projecting pier strips give each construction family a recognisable
    // bay rhythm. They occupy the window gaps and stop at the roof band.
    if(sec.facadeRhythm!==0){
      for(let i=1;i<bays;i++){
        if(sec.facadeRhythm===2 && i%2===0)continue
        const x=(i-bays*.5)*span+bayShift
        box(x,baseY+height*.5,front+.032,.14,height-.34,.10,shade(trim,.94),M.stone)
      }
    }

    // Residential bays: casements, weathered frames, some cages/curtains.
    seeded(sec.seed^0x2f19,()=>{
      for(let f=1;f<=sec.upperFloors;f++){
        const y=baseY+(f-.5)*sec.pitch+.12
        const bal=sec.balconies.find(b=>b.floor===f)
        for(let i=0;i<bays;i++){
          const x=(i+.5-bays*.5)*span+bayShift
          const ww=Math.min(1.50,span-.78),wh=1.34
          const room=roomLight(sec.seed,1250+f*17+i)
          const tint=room?room.tint:((hash(sec.seed,1200+f*17+i)%5===0)?0xc6b99d:0x7c918d)
          panel(x,y,front+.022,ww,wh,'curtain'+((sec.seed+f*3+i)%9),tint,FX.glass,room?room.glow:0)
          // Frame joinery.
          panel(x,y+wh*.5+.055,front+.040,ww+.20,.085,M.paint,frame)
          panel(x,y-wh*.5-.055,front+.045,ww+.24,.085,M.stone,trim)
          for(const s of [-1,1])panel(x+s*(ww*.5+.045),y,front+.040,.075,wh+.10,M.paint,frame)
          panel(x,y,front+.036,.05,wh,M.paint,frame)
          panel(x,y+wh*.20,front+.036,ww,.045,M.paint,frame)
          // Drapes on some occupied rooms.
          if(hash(sec.seed,1300+f*17+i)%5<2){
            const drape=cloths[hash(sec.seed,1350+f*17+i)%cloths.length]
            panel(x-ww*.5+.12,y,front+.034,.19,wh*.92,M.plain,drape,FX.fabric)
            if(hash(sec.seed,1400+f*17+i)%2)panel(x+ww*.5-.12,y,front+.034,.19,wh*.92,M.plain,drape,FX.fabric)
          }
          // Security grilles on a minority.
          if(hash(sec.seed,1450+f*17+i)%5<2){
            const iron=0x4f564f
            for(const dy of [-wh*.38,0,wh*.38])panel(x,y+dy,front+.058,ww+.12,.026,M.iron,iron)
            for(let k=-2;k<=2;k++)panel(x+k*ww*.24,y,front+.058,.022,wh,M.iron,iron)
          }
          // Small sill clutter / pots.
          if(hash(sec.seed,1500+f*17+i)%9===0){
            box(x+ww*.24,y-wh*.5-.14,front+.12,.22,.16,.18,0x8f7b68,M.plaster)
            panel(x+ww*.24,y-wh*.5-.01,front+.21,.20,.12,M.plain,0x5d7d52,FX.foliage)
          }
        }
        // Weathered projecting balconies with parapet, rail and clutter.
        if(bal){
          const by=baseY+(f-1)*sec.pitch+.10
          box(bal.x,by,front+bal.depth*.5,bal.w,.13,bal.depth,trim,M.stone)
          if(bal.enclosed){
            box(bal.x,by+.55,front+bal.depth-.05,bal.w,1.04,.10,wall,mat,FX.wall)
            const balRoom=roomLight(sec.seed,1550+f*11)
            panel(bal.x,by+.62,front+bal.depth+.012,bal.w-.32,.70,M.plain,balRoom?balRoom.tint:0x758783,FX.glass,balRoom?balRoom.glow:0)
            panel(bal.x,by+1.02,front+bal.depth+.018,bal.w-.16,.06,M.paint,frame)
            panel(bal.x,by+.62,front+bal.depth+.018,.05,.74,M.paint,frame)
          }else{
            box(bal.x,by+.23,front+bal.depth-.06,bal.w,.42,.10,wall,mat,FX.wall)
            // A low solid parapet supports a full-height tubular handrail.
            const railZ=front+bal.depth-.045,iron=0x4e554f
            panel(bal.x,by+.94,railZ,bal.w,.045,M.iron,iron)
            const bars=Math.max(6,Math.round(bal.w/.23))
            for(let k=0;k<=bars;k++)
              panel(bal.x-bal.w*.5+bal.w*k/bars,by+.69,railZ+.024,.025,.49,M.iron,iron)
            for(const s of [-1,1]){
              local(bal.x+s*(bal.w*.5-.02),by+.94,front+bal.depth*.5,s*Math.PI/2,()=>
                panel(0,0,0,bal.depth-.08,.045,M.iron,iron))
            }
            // A folded towel hangs over a minority of occupied rails.
            if(hash(sec.seed,1570+f)%4===0){
              const x=bal.x+bal.w*.18, z=railZ+.028, col=cloths[hash(sec.seed,1580+f)%cloths.length]
              quad([x-.22,by+.58,z+.016],[x+.22,by+.58,z+.016],[x+.22,by+.95,z],[x-.22,by+.95,z],col,M.plain,FX.fabric)
              quad([x-.22,by+.95,z],[x+.22,by+.95,z],[x+.22,by+.78,z-.07],[x-.22,by+.78,z-.07],col,M.plain,FX.fabric)
            }
            for(const s of [-1,1])
              local(bal.x+s*bal.w*.5,by+.36,front+bal.depth*.5,s*Math.PI/2,()=>
                panel(0,0,0,bal.depth-.08,.40,mat,wall))
            if(hash(sec.seed,1550+f)%3===0){
              box(bal.x-bal.w*.28,by+.20,front+bal.depth-.18,.34,.28,.26,0x8a755c,M.wood)
              panel(bal.x-bal.w*.28,by+.34,front+bal.depth-.04,.26,.18,M.plain,0x5d7d52,FX.foliage)
            }
          }
        }
      }
      // Rear service windows visible above the alley annex.
      for(let f=1;f<=sec.upperFloors;f++){
        const y=baseY+(f-.5)*sec.pitch+.12
        for(let i=0;i<Math.min(2,bays);i++){
          const x=(i+.5-Math.min(2,bays)*.5)*(w/Math.min(2,bays))*.82
          const room=roomLight(sec.seed,1800+f*7+i)
          local(x,y,back-.016,Math.PI,()=>{
            panel(0,0,0,1.05,1.05,'curtain'+((sec.seed+f*5+i)%9),room?room.tint:0x6f817d,FX.glass,room?room.glow:0)
            panel(0,-.575,.014,1.16,.07,M.stone,trim)
            panel(0,.575,.014,1.16,.07,M.stone,trim)
          })
        }
      }
    })

    // Downpipe, small paper notices and occasional laundry/AC.
    const pipeX=w*.5-.20
    box(pipeX,baseY+height*.5,front+.045,.085,height,.085,0x6d736a,M.iron)
    for(let y=baseY+.8;y<roofY-.4;y+=2.3)
      box(pipeX,y,front+.075,.15,.045,.025,0x555d55,M.iron)
    for(let i=0;i<3;i++){
      const fx=(hash(sec.seed,1600+i)/4294967296-.5)*(w*.5)
      const fy=baseY+.28+hash(sec.seed,1620+i)%100/100*.35
      panel(fx,fy,front+.024,.20,.27,'flyer'+(hash(sec.seed,1640+i)%6),0xffffff,FX.paper)
    }
    if(sec.ac){
      const x=(sec.ac.bay+.5-bays*.5)*span+bayShift
      const y=baseY+(sec.ac.floor-.5)*sec.pitch-.34
      condenser(sec,x,y)
    }
    if(sec.laundry){
      const x=(sec.laundry.bay+.5-bays*.5)*span+bayShift
      const y=baseY+(sec.laundry.floor-.5)*sec.pitch+.56
      dryingRack(sec,x,y,sec.laundry.floor)
    }
    // Roof clutter: stair head, tank / solar heater / aerial.
    if(sec.bulkhead){
      const b=sec.bulkhead, by=roofY+b.h*.5
      box(b.x,by,b.z,b.w,b.h,b.d,wall,mat,FX.wall)
      flat(b.x,roofY+b.h+.02,b.z,b.w+.10,b.d+.10,0x6b6a62,M.roof)
      local(b.x,by,b.z+b.d*.5+.012,0,()=>{
        panel(0,0,0,.72,Math.min(1.75,b.h-.18),M.wood,0x4c5f58)
        panel(0,.12,0,.08,.10,M.iron,0x333a35)
      })
      if(hash(sec.seed,1700)%3===0){
        const tx=b.x-b.w*.35
        column(tx,roofY+.12,b.z,.43,.82,0xaeb3aa,M.iron,8)
        column(tx,roofY+.95,b.z,.46,.06,0x8f948b,M.iron,8)
      }
    }
    if(hash(sec.seed,1710)%4===0){
      const ax=(hash(sec.seed,1711)/4294967296-.5)*(w-.8),az=back+1.1
      rod([ax,roofY,az],[ax,roofY+2.35,az],.026,0x4c534e,M.iron,4)
      for(let i=0;i<3;i++)
        box(ax,roofY+1.55+i*.27,az,.62-i*.14,.028,.028,0x4c534e,M.iron)
    }
    for(const side of sec.gables??[])
      local(side*w*.5,0,cz,side*Math.PI/2,()=>emitGable(sec,side,false))
  })
}
