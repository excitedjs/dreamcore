import {estateIdentity,balconyBay} from '../architecture.js'
export {estateIdentity} from '../architecture.js'
import {stockShelves} from '../details/stock.js'
import {merchandise} from '../details/merchandise.js'
import {roofDetail} from './rooftops.js'
import {key,stream} from '../world-seed.js'
import {householdKey,householdProfile,component,componentKey,property} from '../household.js'
import {shopLettering} from '../details/lettering.js'
import {shopRoof,signLamps,shopEntrance} from '../details/storefront.js'
import {Q,PI,TAU,local,lod,rand,pick,vary,seeded,box,block,quad,triangle,flat,panel,rod,column,tube,solid,light,wire,loop,card,M,FX} from '../geometry.js'
import {verge,pot,bicycle,awning,bench,laundry} from '../props.js'

const green=0x37625a, metal=0x646a60, dark=0x3b403c, wood=0x785036
// Neighborhoods share a masonry family; buildings have a restrained local tint.
export function houseFinish(family,seed){
  const design=estateIdentity(family)
  const shade=stream(key(seed,'house finish'))(.963,1.037)
  return [vary(design.wall,design.finish*shade),design.material]
}

// The stairwell and gable are visible down an alley even when the front
// balconies face a side court. Keep pipes and the number plate accessible.
function endWall(identity,height,depth){
  const {entry,band,gable}=identity
  if(gable==='piers'){
    for(const sign of [-1,1]){
      box(sign*1.52,height*.5,.075,.32,height,.17,entry,M.stone)
      box(sign*(depth/2-.24),height*.5,.066,.32,height,.145,band,M.stone)
    }
  }else if(gable==='spine'){
    box(0,height/2,.021,1.69,height,.064,entry,M.paint,FX.wall)
    for(const sign of [-1,1])box(sign*.843,height/2,.062,.054,height,.099,band,M.stone)
  }else{
    // A row of recessed air bricks below the eaves.
    for(const sign of [-1,1]){
      box(sign*1.41,height-.42,.06,.74,.395,.16,entry,M.brick)
      for(let r=0;r<2;r++)for(let k=-1;k<=1;k++)
        panel(sign*1.41+k*.207,height-.5+.154*r,.142,.124,.092,M.plain,0x473e32)
    }
  }
}
function estateRoof(w,depth,h,col,mat,identity,seed){
  const half=w/2,d=depth/2,r=stream(key(seed,'roof features'))
  const tint=identity.roof===1?0x855d4e:0x606662
  box(0,h+.148,0,w+.57,.362,depth+.64,0x999587,7)
  box(0,h+.38,0,w+.34,.166,depth+.44,0x756f62,7)
  if(identity.roof===0){
    // A flat roof has an inset parapet, per-building concrete weathering tone, tar patches & solar heaters.
    const slabCol=vary(0x85887d,r(.86,1.12))
    flat(0,h+.47,0,w+.2,depth+.3,slabCol,M.stone)
    for(const side of [-1,1]){
      box(0,h+.72,side*(d-.13),w,.5,.22,col,mat,FX.wall)
      box(side*(half-.1),h+.72,0,.2,.5,depth-.25,col,mat,FX.wall)
      box(0,h+.99,side*(d-.13),w+.08,.07,.29,0xaaa99a,M.stone)
    }
    // Weathered dark asphalt/tar waterproofing patches break up uniform flat grey roofs.
    const patches=1+Math.floor(r(0,3))
    for(let p=0;p<patches;p++){
      const pw=r(2.4,Math.min(6.2,w*.28)), pd=r(1.8,Math.min(4.2,depth*.44))
      const px=r(-half+pw*.5+.8,half-pw*.5-.8), pz=r(-d+pd*.5+.8,d-pd*.5-.8)
      flat(px,h+.485,pz,pw,pd,vary(0x525550,r(.88,1.12)),M.asphalt)
    }
    // Iconic 1990s county rooftop solar water heaters (太阳能热水器) on a subset of flat roofs.
    const heaters=r()<.78?1+Math.floor(r(0,3)):0
    for(let k=0;k<heaters;k++){
      const sx=r(-half+2.2,half-2.2), sz=r(-d+1.6,d-1.6)
      if(Math.abs(sx)<2.2&&Math.abs(sz)<1.4)continue
      // Small iron support frame + angled dark-blue collector panel + silver cylindrical tank.
      for(const leg of [-.65,.65])box(sx+leg,h+.84,sz-.32,.05,.72,.05,0x6e756c,M.iron)
      quad([sx-.78,h+.56,sz+.48],[sx+.78,h+.56,sz+.48],[sx+.78,h+1.26,sz-.26],[sx-.78,h+1.26,sz-.26],0x2b3e52,M.plain,FX.glass,.14)
      box(sx,h+1.34,sz-.32,1.56,.34,.34,0xc2c7c0,M.iron,FX.metal)
    }
    // Projecting central stairwell tower cap on taller seeded slabs (breaks monolithic flat rooflines!).
    if(h>=12.0&&w>=24&&(seed&1)){
      box(0,h+1.35,0,3.8,1.75,3.2,col,mat,FX.wall)
      box(0,h+2.28,0,4.2,.14,3.6,identity.entry??0x8c8a7e,M.stone)
      panel(0,h+1.35,1.62,1.65,1.15,'curtain0',0x728580,FX.glass,.28)
    }
    // Stepped decorative rooftop corner trellis/parapet accent on taller 5-6 storey slabs.
    if(h>=15.0&&w>=24&&(seed%3===0)){
      for(const s of [-1,1]){
        box(s*(half-1.9),h+1.28,0,3.4,.52,depth-.4,identity.entry??0x969386,M.stone)
      }
    }
  }else{
    const rise=identity.roof===1?.95:.61
    for(const side of [-1,1]){
      quad([-half-.29,h+.47,d*side],[half+.29,h+.47,d*side],[half+.29,h+.47+rise,0],[-half-.29,h+.47+rise,0],tint,M.roof)
      box(0,h+.65,side*d,w+.012,.37,.19,0xb4ad99,M.stone)
      box(0,h+.86,side*d,w+.23,.07,.3,0x938f85,M.stone)
    }
    for(const end of [-1,1]){
      const x=end*(half+.29)
      triangle([x,h+.47,end*d],[x,h+.47,-end*d],[x,h+.47+rise,0],col,mat,FX.wall)
    }
    box(0,h+.47+rise,0,w+.3,.09,.17,identity.roof===1?0x704e43:0x747971,M.roof)
  }
  // Roof structures remain inside the slab and below the old aerial height.
  const type=Math.floor(r(0,3)),reach=Math.min(w*.23,Math.max(0,half-1.2)),xx=r(-reach,reach),base=h+(identity.roof===0?1.02:1.46)
  // A level kerb penetrates the sloping tiles under the rooftop equipment.
  const seats=h+.46
  box(xx,(base+seats)/2,0,type===0?2.27:2,base-seats,type===0?1.82:1.32,0x928d7e,M.stone)
  if(type===0){
    box(xx,base+.55,0,2.25,1.1,1.8,0xa8a493,M.plaster,FX.wall)
    box(xx,base+1.13,0,2.39,.09,1.94,0x777b70,M.stone)
    panel(xx,base+.57,.908,.73,.85,-1,0x59675f)
  }else if(type===1){
    for(const side of [-1,1])box(xx+side*.44,base+.22,0,.11,.44,1.08,0x737b70,M.iron)
    column(xx,base+.44,0,.58,1.05,0x8d9991,M.paint,10,.58,FX.metal)
    column(xx,base+1.49,0,.61,.07,0x6f7b73,M.iron,10)
  }else{
    for(const side of [-1,1]){
      box(xx+side*.65,base+.28,0,.44,.56,.44,0x938b78,M.brick)
      box(xx+side*.65,base+.59,0,.55,.08,.55,0x777970,M.stone)
    }
  }
}
function windowUnit(x,y,z,w,h,far=false,bars=false,lampChance=.36,residential=false,profile){
  const windowSeed=profile?componentKey(profile.seed,'window'):null
  const paint=windowSeed===null?pick([0x395953,0x4e6359,0xbbbbab,0x717775,0x45706f,0x52493a]):(profile.windowPaint??property(windowSeed,'paint').pick([0x395953,0x4e6359,0xbbbbab,0x717775,0x45706f,0x52493a]))
  const c=profile?profile.curtain:pick([0,0,1,2,3,4,5,5,6,7,8]),lit=(windowSeed===null?rand():property(windowSeed,'light')())<lampChance
  const tint=lit?vary(0xbab3a4,windowSeed===null?rand(.72,1.06):property(windowSeed,'lit tint')(.72,1.06)):vary(0x85948f,windowSeed===null?rand(.52,1.07):property(windowSeed,'glass tint')(.52,1.07))
  const p=far?.052:.07
  panel(x,y,z+.028,w,h,'curtain'+c,tint,FX.glass,lit?(windowSeed===null?rand(.48,1.47):property(windowSeed,'brightness')(.48,1.47)):0)
  if(profile&&profile.drape)lod(1,()=>{
    const width=w*(profile.drape===1?.16:.26)
    for(const side of [-1,1])panel(x+side*(w-width)*.5,y,z+.039,width,h*.95,-1,profile.fabric)
  })
  if(far){
    box(x,y-h*.5,z+.09,w+.13,.087,.21,0xaba99d,3)
    panel(x,y,z+.054,.049,h,-1,paint)
    panel(x,y+h*.23,z+.055,w,.073,-1,paint)
    return
  }
  if(residential)lod(1,()=>{
    // A shallow plaster reveal surrounds the older steel sash; the darker
    // inner edges make the glazing read as set back into the masonry.
    for(const k of [-1,1]){
      box(x+k*(w*.5+.12),y,z+.105,.12,h+.23,.24,0xa19c8c,7)
      box(x+k*(w*.5+.035),y,z+.105,.048,h,.18,0x676d61,7)
    }
    box(x,y+h*.5+.12,z+.105,w+.35,.12,.25,0xaaa594,7)
    box(x,y-h*.5-.14,z+.115,w+.4,.07,.34,0x77796c,7)
  })
  box(x,y-h*.5-.048,z+.04,w+.3,.137,.39,0xada994,7)
  box(x,y+h*.5+.05,z+.086,w+.23,.112,.259,0xa39c8c,7)
  for(const k of [-1,1]){
    box(x+k*(w/2+.056),y,z+.053,.129,h+.077,.158,0xb5b4a4,7)
    box(x+k*(w/2-.033),y,z+.057,p,h,.096,paint,10)
    box(x,y+k*(h/2-.029),z+.066,w,.072,.086,paint,10)
  }
  box(x,y+h*.244,z+.081,w,.054,.073,paint,10)
  if(profile&&profile.frameStyle===1)box(x,y,z+.084,.058,h,.078,paint,10)
  else for(let k of [-1,1])box(x+k*w*.161,y,z+.084,.058,h,.078,paint,10)
  if(bars){
    if(y<2)solid(x,y,z+.137,w+.3,h+.15,.298)
    lod(1,()=>{
      const count=profile?[6,9,12][profile.guard]:9
      for(let i=0;i<=count;i++)box(x-w*.523+i*w*1.046/count,y,z+.243,.019,h+.098,.025,metal,10)
      for(const k of profile&&profile.guard===0?[-1,1]:[-1,1,0])box(x,y+k*h*.429,z+.25,w+.17,.026,.038,metal,10)
      if(profile&&profile.guard===2)for(let i=0;i<3;i++)
        box(x,y+(i-1)*h*.22,z+.251,w+.14,.022,.035,metal,10)
    })
  }else if((windowSeed===null?rand():property(windowSeed,'open')())<.18){
    // Outward opening steel window.
    local(x-w*.48,y-h*.12,z+.094,-.97,()=>{
      const W=w*.31,H=h*.676
      panel(W*.5,0,0,W,H,-1,0x879e98,1)
      for(let i of [0,1]){
        box(i*W,0,0,.051,H,.064,paint,10)
        box(W*.5,(i-.5)*H,0,W,.052,.064,paint,10)
      }
    })
  }
}
function aircon(x,y,z,profile){
  const c=profile?profile.acColor:vary(0xcac9b9)
  if(y<2)solid(x+.06,y,z,.99,.66,.53)
  // Folded, weathered enamel casing; the service cover is on the right.
  box(x,y,z,.87,.563,.41,c,M.paint,FX.metal)
  panel(x-.12,y,z+.206,.505,.497,M.iron,0x343c3a)
  panel(x+.29,y+.13,z+.207,.138,.062,-1,0x365965)
  for(let k of [-1,1]){
    box(x+.35*k,y-.321,z,.045,.061,.548,0x716b5d,M.iron,FX.metal)
    rod([x+k*.35,y-.316,z+.2],[x+k*.35,y-.45,z-.21],.02,0x716b5d,M.iron,4,.02,FX.metal)
  }
  tube([[x+.43,y-.075,z],[x+.605,y-.116,z],[x+.62,y-.38,z-.106],[x+.513,y-.45,z-.235]],.032,0xb5aa8e,M.paint,5)
  lod(1,()=>{
    // Dark condenser fins and a raised circular wire guard over the fan.
    for(let i=0;i<9;i++)panel(x-.12,y-.19+i*.047,z+.209,.46,.008,M.iron,0x56605a,FX.metal)
    if(!profile||profile.acType!==1)loop(x-.12,y,z+.225,.205,.008,0x777e74,true,12)
    if(profile&&profile.acType===1)for(const side of [-1,1])
      box(x-.12+side*.21,y,z+.225,.015,.4,.018,0x777e74,M.iron)
    for(let i=-2;i<=2;i++){
      const dy=i*.068, half=Math.sqrt(.198*.198-dy*dy)
      rod([x-.12-half,y+dy,z+.226],[x-.12+half,y+dy,z+.226],.0045,0x8b8f80,M.iron,4,.0045,FX.metal,0,false)
    }
    // Narrow joints, fasteners and cable stay visible only at close range.
    panel(x+.202,y,z+.208,.008,.49,-1,0x86877a)
    panel(x+.31,y-.185,z+.208,.18,.006,-1,0x929286)
    for(const dx of [-.39,.39])for(const dy of [-.24,.24])
      panel(x+dx,y+dy,z+.208,.012,.012,-1,0x555b53,FX.metal)
    tube([[x+.435,y-.14,z-.025],[x+.565,y-.2,z-.035],[x+.57,y-.37,z-.13],[x+.5,y-.44,z-.22]],.009,0x383a34,-1,4)
  })
}
function balcony(x,y,z,w,level,seed,identity){
  const prop=(name,legacy)=>seed==null?legacy():property(componentKey(seed,'balcony'),name)()
  const paint=seed==null?pick([0x628274,0xafb39c,0xbfb097,0x87978d,0x586f67]):vary(identity.paint,property(componentKey(seed,'balcony'),'paint')(.908,1.078))
  const clad=prop('cladding',rand)<(identity?[.11,.44,.86][identity.rail]:.53), enclosure=prop('enclosure',rand)<(identity?.closed??.24)
  box(x,y+.056,z+.59,w,.194,1.42,0xb4b09c,7)
  // Cast concrete slab and the small return walls give the balcony an
  // identifiable profile even where the railing is seen against a window.
  box(x,y-.058,z+.61,w+.1,.095,1.48,0x898d80,7)
  for(const k of [-1,1])box(x+k*(w*.5-.09),y+.23,z+.61,.18,.35,1.32,0xa7a594,7)
  lod(1,()=>{
    box(x,y+.135,z+1.305,w+.06,.055,.1,0xd0c9b4,7)
    for(const k of [-1,1]){
      box(x+k*(w*.5-.24),y-.16,z+.42,.14,.16,.93,0x939586,7)
      box(x+k*(w*.5-.09),y+.48,z+1.23,.12,.62,.13,0x818b7c,7)
    }
  })
  if(clad||enclosure){
    box(x,y+.606,z+1.219,w,.921,.164,paint,prop('cladding material',rand)<.4?14:3,10)
    for(let k of [-1,1])box(x+k*(w*.5-.079),y+.61,z+.57,.154,.91,1.18,paint,3)
  }else{
    const N=Math.floor(w/(identity?[.146,.21,.26][identity.rail]:.146)),rail=identity?identity.railPaint:green
    for(let i=0;i<=N;i++)box(x-w*.5+w*i/N,y+.64,z+1.249,.024,1.003,.027,rail,10)
    for(let k of [-1,1])for(let i=1;i<=7;i++)box(x+k*w*.5,y+.646,z+.16*i,.025,1,.029,rail,10)
    if(identity&&identity.rail===2)for(const q of [-.21,.16])box(x,y+.64+q,z+1.25,w,.033,.038,rail,10)
  }
  box(x,y+1.119,z+1.258,w+.09,.098,.195,metal,7)
  for(let k of [-1,1]){
    box(x+k*(w*.5-.025),y+1.117,z+.63,.08,.078,1.26,metal,10)
    box(x+k*(w*.5-.035),y+1.98,z+1.226,.069,1.89,.064,green,10)
  }
  if(enclosure)component(seed,'balcony window',()=>windowUnit(x,y+1.957,z+1.206,w-.17,1.636,true,false,.6))
  else {
    if(prop('laundry presence',rand)<.51)component(seed,'laundry',()=>laundry(x,y+2.562,z+1.37,w*.94))
    if(prop('pot presence',rand)<.4)component(seed,'balcony pot',()=>pot(x-w*.33,y+1.166,z+1.239,.31))
  }
  if(prop('awning presence',rand)<.165)component(seed,'balcony awning',()=>awning(x,y+2.88,z+1.24,w+.19,.63,level%2===0))
  // Use the balcony's existing choices for variety, without consuming the
  // shared random stream. Enclosed balconies keep their unobstructed glazing.
  const gardenKey=Math.abs(Math.round(x*10)+level*17+(paint&255))
  if(!enclosure&&gardenKey%3===0)lod(1,()=>{
    const palette=[0xe98c83,0xf0b75c,0xe7a5ac,0xf1d9a2]
    const flower=palette[gardenKey%palette.length]
    const cx=x+.36+(gardenKey%3)*.12, cz=z+1.32
    const width=.87+((gardenKey/3)%3)*.12
    // A shallow earthenware or painted trough hooks over the front rail.
    box(cx,y+1.13,cz,width,.23,.28,gardenKey%2?0x9d6751:0x718678,3)
    box(cx,y+1.255,cz,width+.05,.045,.31,0xb6a88b,7)
    box(cx,y+1.278,cz,width-.04,.018,.23,0x51493a,8)
    // Flat, individually angled leaf blades and flower heads read as soft
    // irregular clusters without costly stems or billboard textures.
    for(let i=0;i<9;i++){
      const dx=(i/8-.5)*(width-.09),height=.14+((gardenKey+i*7)%5)*.027
      const xx=cx+dx, zz=cz+((i%3)-1)*.045
      const leaf=i%2?0x62834b:0x466c45
      quad([xx-.11,y+1.3,zz],[xx,y+1.3+height,zz+.025],
        [xx+.045,y+1.32+height*.55,zz+.04],[xx+.03,y+1.3,zz+.02],leaf)
      if(i%2===0){
        const fy=y+1.34+height, size=.065+(i%3)*.012
        quad([xx-size,fy,zz+.05],[xx,fy-size*.65,zz+.05],
          [xx+size,fy,zz+.05],[xx,fy+size,zz+.05],flower)
        quad([xx-size*.55,fy+.015,zz+.054],[xx,fy-size*.4,zz+.054],
          [xx+size*.55,fy+.015,zz+.054],[xx,fy+size*.66,zz+.054],0xf4d29a)
      }
    }
    for(let i=0;i<3;i++){
      const xx=cx+(i-1)*width*.31, drop=.24+((gardenKey+i)%3)*.09
      const front=cz+.16
      for(let j=0;j<3;j++){
        const yy=y+1.18-drop*j/3, side=(j%2?1:-1)*.055
        quad([xx,yy,front],[xx+side-.05,yy-.075,front+.015],
          [xx+side,yy-.13,front+.02],[xx+.035,yy-.06,front],
          j%2?0x658950:0x4d754a)
      }
    }
  })
}
// Door jamb openings must also interrupt both continuous dado cap strips.
const lobbyDoors=[-2.61,2.61],lobbyDoorFrame=1.28
function lobbyCapSpans(d,mail){
  const edge=d*.5, clearance=lobbyDoorFrame*.5+.08, mailHalf=.76
  const cuts=[[lobbyDoors[0]-clearance,lobbyDoors[0]+clearance],
    ...(mail?[[-mailHalf,mailHalf]]:[]),[lobbyDoors[1]-clearance,lobbyDoors[1]+clearance]]
  const spans=[];let start=-edge
  for(const [a,b] of cuts){if(a>start)spans.push([start,Math.min(a,edge)]);start=Math.max(start,b)}
  if(start<edge)spans.push([start,edge])
  return spans.filter(([a,b])=>b>a)
}
function lobby(w,d){
  const spans={[-1]:lobbyCapSpans(d,false),[1]:lobbyCapSpans(d,true)}
  // Open passage through a residential slab, with inset entry doors.
  flat(0,.049,0,w,d,0x918c79,2)
  box(0,3.021,0,w,.141,d,0xd8d2be,3)
  lod(1,()=>{
    // Repeated soffit beams and a low wall cap carry the eye through the
    // passage without narrowing its walkable opening.
    for(const z of [-3,-1,1,3])box(0,2.92,z,w,.16,.16,0xaaa899,7)
    for(const k of [-1,1])for(const [a,b] of spans[k])
      box(k*(w*.5-.11),1.48,(a+b)*.5,.16,.12,b-a,0xaca997,7)
  })
  for(let k of [-1,1]){
    box(k*(w/2-.038),.692,0,.085,1.36,d+.11,0x587a69,12)
    for(const [a,b] of spans[k])
      box(k*(w/2-.04),1.427,(a+b)*.5,.095,.089,b-a,0x475046,10)
    local(-k*(w/2-.068),0,0,k*Q,()=>{
      for(let dz of lobbyDoors){
        box(dz,1.1,-.00425,lobbyDoorFrame,2.23,.1275,0x453e37,10)
        box(dz,1.098,.068,1.134,2.16,.069,green,12)
        for(let j=0;j<4;j++)box(dz,.35+j*.486,.113,.963,.396,.033,0x365a54,10)
        box(dz+.389,.993,.148,.166,.059,.129,0xc1995b)
        panel(dz,1.528,.131,.339,.339,'door')
        // Mount the enamel unit plate on the structural passage wall.
        box(dz,2.381,-.058,.49,.20,.02,0x78817b,7)
        panel(dz,2.381,-.047,.458,.166,'enter')
      }
      if(k===1){
        // Backboard reaches into the existing wall; the notice sits above
        // both dado strips and cannot float in front of the masonry.
        box(0,1.90,.0015,.882,.668,.139,0x9a9889,7)
        panel(0,1.90,.073,.832,.618,'notice')
      }
      else for(let j=0;j<5;j++)for(let p=0;p<3;p++){
        box((j-2)*.294,1.36+p*.233,.0565,.28,.212,.249,vary(0x345c55),10)
        panel((j-2)*.294,1.406+p*.233,.183,.205,.022,-1,0x222826)
      }
    })
  }
  for(let z of [-4,0,4]){
    box(0,2.908,z,w,.226,.253,0xb8b3a4,7)
    box(0,2.776,z,1.137,.077,.138,0xefffda,-1,FX.lamp,3)
    light(0,2.56,z,.92,1)
  }
}
export function house(x,z,yaw,num,levels=5,slots=9,far=false,depth=10.2,family){
  return component(family?.seed,'building',()=>buildHouse(x,z,yaw,num,levels,slots,far,depth,family))
}
function buildHouse(x,z,yaw,num,levels,slots,far,depth,family){
  const pitch=3.6,w=slots*pitch,half=w/2,d=depth/2,gap=3.55,h=levels*3.05
  const identity=family?estateIdentity(family.family):null
  const brick=family?null:pick([0,1,2,3])
  const [col,mat]=family?houseFinish(family.family,family.seed):[[0xc1baa5,0xb2957c,0x995d47,0xccc4ae][brick],[3,5,6,3][brick]]
  const sill=identity?identity.base:[0x68756a,0x82786a,0x958974,0x66817a][brick]
  local(x,0,z,yaw,()=>{
    const passage=!far
    if(passage){
      for(let k of [-1,1]){
        const a=k*(w+gap)*.25
        block(a,1.52,0,(w-gap)*.5,3.04,depth,col,mat,10)
        box(a,.645,0,(w-gap)*.5+.038,1.29,depth+.043,sill,4,10)
      }
      block(0,3.02+(h-3.02)*.5,0,w,h-3.02,depth,col,mat,10)
      lobby(gap,depth)
    }else block(0,h/2,0,w,h,depth,col,mat,10)
    if(identity)estateRoof(w,depth,h,col,mat,identity,family.seed)
    else {
      box(0,h+.148,0,w+.57,.362,depth+.64,0x999587,7)
      box(0,h+.38,0,w+.34,.166,depth+.44,0x756f62,7)
      for(const side of [-1,1]){
        const pitchRoof=far?1.03:.81
        quad([-half-.29,h+.47,d*side],[half+.29,h+.47,d*side],[half+.29,h+.47+pitchRoof,0],[-half-.29,h+.47+pitchRoof,0],0x575956,11)
        box(0,h+.659,side*d,w+.012,.468,.191,0xb4ad99,7)
        box(0,h+.907,side*d,w+.23,.088,.326,0x938f85,7)
        if(!far)for(const g of [-1,1]){
          box(g*w*.281,h+1.04,side*2.745,.651,1.403,.636,0x9d8d74,5)
          box(g*w*.281,h+1.775,side*2.745,.8,.14,.785,0x635f58,7)
        }
      }
      // Close the triangular ends of the pitched roof above the eaves.
      for(const end of [-1,1]){
        const x=end*(half+.29),base=h+.47,ridge=base+(far?1.03:.81)
        triangle([x,base,end*d],[x,base,-end*d],[x,ridge,0],col,mat,10)
      }
    }
    for(const side of [1,-1])local(0,0,d*side,side>0?0:PI,()=>{
      const distant=far||side!==(family?.livingSide??1)
      const bal=[]
      for(let j=0;j<slots;j++)bal[j]=!distant&&balconyBay(identity?.balconies,j,slots)
      if(identity&&!far){
        // The projecting sides of the stairwell bind all the landings.
        for(const sign of [-1,1])box(sign*1.16,(h+3.28)/2,.12,.19,h-3.28,.25,identity.entry,M.stone)
      }
      for(let l=0;l<levels;l++){
        const y=3.05*l
        if(!far){
          box(0,y+2.983,.014,w+.1,.123,.204,vary(identity?.band??0xb5aa94),7)
          if(l===0)box(0,3.023,.7,5.29,.188,1.68,0xbab6a8,7)
        }
        for(let j=0;j<slots;j++){
          const X=pitch*(j-(slots-1)*.5),mid=j===(slots-1)/2
          if(l===0&&mid&&passage)continue
          const household=family?householdKey(family.seed,side,l,j):null
          if(household===null){
            if(mid&&passage)windowUnit(X,y+1.39,0,1.375,2.03,distant,true,.46,true)
            else if(l>0&&bal[j]){
              windowUnit(X,y+1.41,0,2.516,2.26,false,false,.48,true)
              balcony(X,y+.025,0,3.292,l)
            }else{
              windowUnit(X,y+1.611,.002,rand(1.76,2.08),1.648,distant,l===0||rand()<.14,.36,true)
              if(!distant&&rand()<.56&&j<slots-1&&!mid)aircon(X,y+.52,.46)
              if(!distant&&rand()<.19)awning(X,y+2.554,.127,2.34,.875,rand()<.5)
              if(!distant&&l===0&&rand()<.39)pot(X+.37,y+.783,.27,.327)
            }
          }else{
            const profile=householdProfile(household),window=componentKey(household,'window')
            profile.windowPaint=identity.frame;profile.frameStyle=identity.rail
            const guard=componentKey(household,'guard'),ac=componentKey(household,'ac')
            if(mid&&passage)component(household,'window geometry',()=>windowUnit(X,y+1.39,0,1.375,2.03,distant,true,.46,true,profile))
            else if(l>0&&bal[j]){
              component(household,'window geometry',()=>windowUnit(X,y+1.41,0,2.516,2.26,false,false,.48,true,profile))
              component(household,'balcony geometry',()=>balcony(X,y+.025,0,3.292,l,household,identity))
              if(family.allowCooling?.(l,j))
                component(household,'ac geometry',()=>aircon(X+.71,y+.52,1.38,profile))
            }else{
              const width=identity.window+property(window,'width')(-.037,.037),bars=l===0||property(guard,'presence')()<.36
              component(household,'window geometry',()=>windowUnit(X,y+1.611,.002,width,1.648,distant,bars,.36,true,profile))
              if(!distant&&!mid&&(family.allowCooling?family.allowCooling(l,j):j<slots-1&&property(ac,'presence')()<.20))
                component(household,'ac geometry',()=>aircon(X,y+.52,.46,profile))
              const shade=componentKey(household,'awning')
              if(!distant&&property(shade,'presence')()<.19)component(household,'awning geometry',()=>awning(X,y+2.554,.127,2.34,.875,property(shade,'stripe')()<.5))
              const plant=componentKey(household,'pot')
              if(!distant&&l===0&&property(plant,'presence')()<.39)component(household,'pot geometry',()=>pot(X+.37,y+.783,.27,.327))
            }
          }
        }
      }
      if(!far){
        // Projecting masonry around the through-passage and its concrete
        // hood mark the entrance as a separate volume on both elevations.
        for(const k of [-1,1]){
          block(k*(gap*.5+.29),1.52,.22,.26,3.04,.46,identity?identity.entry:0xaaa491,7)
          box(k*(gap*.5+.29),.18,.28,.36,.36,.55,0x777e70,7)
        }
        box(0,3.10,.34,gap+.9,.23,.72,identity?identity.entry:0xaba796,7)
        box(0,3.24,.34,gap+1.02,.08,.82,0xd0c7b3,7)
        lod(1,()=>{
          box(0,2.92,.33,gap+.55,.08,.63,0x7e8174,7)
          for(const k of [-1,1])box(k*(gap*.5+.29),2.86,.38,.37,.12,.59,0xc4bca8,7)
        })
        for(let i of [-1,1]){
          for(const xx of [i*(half-.171),i*1.91]){
            column(xx,.26,.143,.07,h-.11,0x989c8f,10,7)
            rod([xx,.26,.143],[xx,.11,.395],.075,0x727768,10)
            for(let j=0;j<=levels;j++)box(xx,j*3.05+.32,.14,.19,.061,.19,dark,10)
          }
          box(i*(gap*.5+.17),1.28,.091,.338,2.59,.324,0x8c8977,7)
        }
        if(identity)lod(1,()=>{
          for(const k of [-1,1])for(let j=0;j<4;j++)
            panel(k*(gap*.5+.29),.5+j*.48,.458,.2,.11,M.tile,identity.frame)
        })
        // Mount the entry plate on the forward edge of the hood, with its
        // solid backing overlapping the masonry instead of floating in air.
        box(0,3.35,1.55,1.12,.52,.12,0x777f7a,7)
        panel(0,3.375,1.614,1.048,.396,'enter')
        // The doorway piers provide narrow mounting surfaces between the
        // drainpipes and the adjacent barred window openings.
        for(const k of [-1,1])box(k*2.17,1.86,.466,.42,.34,.045,0xaaa491,7)
        panel(2.17,1.86,.491,.40,.258,family?'unit'+(num%64):'no'+(num%9))
        panel(-2.17,1.86,.491,.40,.302,'notice',0xe4dac2)
        box(-1.051,2.834,1.012,.171,.158,.171,0xecd4a2,-1,3,4)
        light(-1,2.65,1.073,.77)
      }
    })
    for(let i of [-1,1])local(i*half,0,0,i*Q,()=>{
      if(identity&&!far)endWall(identity,h,depth)
      for(let k=0;k<levels;k++){
        const y=3.05*k
        for(let side of [-1,1]){
          const unit=family?householdKey(family.seed,`end:${i}`,k,side):null
          const profile=unit===null?undefined:householdProfile(unit)
          if(profile){profile.windowPaint=identity.frame;profile.frameStyle=identity.rail}
          component(unit,'window geometry',()=>windowUnit(side*2.921,y+1.73,.025,1.57,1.467,far||k>2,k===0,.36,true,profile))
        }
        if(!far)box(0,y+2.975,.045,depth,.084,.121,identity?.band??0xc3bba5,7)
      }
      if(!far){
        panel(0,h-2,.072,1.572,.967,family?'unit'+(num%64):'no'+(num%9))
        column(-.92,.09,.104,.067,h+.1,0x695e47,10)
        column(1.023,.09,.104,.05,h+.1,0x817b6d,10)
      }
    })
    const aerials=identity?Math.floor(stream(key(family.seed,'aerial count'))(1,5)):5
    if(!far) for(let j=0;j<aerials;j++){
      const xx=rand(-w*.44,w*.44),hh=h+rand(2.64,4.07)
      column(xx,h,.3,.034,hh-h,0x584f42)
      rod([xx-1,hh,.3],[xx+1,hh,.3],.021,dark)
      for(let k=0;k<6;k++)rod([xx-.8+k*.323,hh,-.28],[xx-.8+k*.323,hh,.88],.013,dark,-1,4)
    }
  })
  if(far&&!family)roofDetail(x,z,yaw,levels,slots,depth)
}
function bottles(x,y,z,rows,num){
  for(let k=0;k<rows;k++)for(let j=0;j<num;j++){
    const X=x+j*.088,Z=z+k*.091
    const c=pick([0xca5810,0x29734c,0xb84515,0x4c351f])
    const label=pick([0xe6c05e,0xf0ddb3,0xb13825])
    column(X,y,Z,.038,.164,c,-1,8,.036,17)
    column(X,y+.164,Z,.036,.065,c,-1,8,.016,17)
    column(X,y+.229,Z,.016,.05,c,-1,8,.014,17)
    column(X,y+.279,Z,.018,.013,0xc0aa75,-1,8,.018,FX.metal)
    column(X,y+.074,Z,.039,.05,label,-1,8,.039,18)
    lod(2,()=>{
      column(X,y+.004,Z,.0385,.011,c,-1,8,.0385,17)
      column(X,y+.267,Z,.017,.009,c,-1,8,.017,17)
      column(X,y+.286,Z,.0185,.006,0xd2bf91,-1,12,.0185,FX.metal)
      for(let t=0;t<4;t++){
        const a=t*TAU/4
        column(X+Math.cos(a)*.018,y+.279,Z+Math.sin(a)*.018,.002,.01,0x887958,-1,4)
      }
      const accent=label===0xb13825?0xe7d6ac:0x9a3e2c
      panel(X,y+.111,Z+.0396,.043,.004,-1,accent,18)
      panel(X,y+.087,Z+.0397,.043,.003,-1,accent,18)
      panel(X,y+.1,Z+.0398,.023,.013,-1,accent,18)
      panel(X-.013,y+.08,Z+.0399,.008,.002,-1,0x8f8169,18)
    })
  }
}
function cooler(x,z,base){
  local(x,base+.038,z,0,()=>{
    for(const side of [-1,1])box(side*.624,-.017,0,.105,.042,.72,dark,M.iron)
    block(0,.412,0,1.512,.821,.818,0xd3dad3,12)
    box(0,.721,0,1.56,.1,.846,0x307e86,10)
    box(0,.806,0,1.55,.062,.86,0x669a99,M.iron)
    box(0,.063,0,1.526,.084,.827,0x497e7b,M.paint)
    for(let k of [-.373,.373]){
      box(k,.864,0,.728,.063,.759,0xd6e2d4,M.paint)
      box(k,.898,0,.645,.017,.674,0x8daeb0,M.iron,FX.metal)
      tube([[k-.112,.901,.26],[k-.107,.946,.26],[k+.107,.946,.26],[k+.112,.901,.26]],.014,0x445351,M.iron,7)
      lod(2,()=>{
        for(let j=0;j<11;j++)box(k*2.032,.182+j*.027,-.055,.008,.013,.408,0x445351,M.iron)
      })
    }
    panel(0,.433,.413,1.153,.293,'fridge')
  })
}
export function shop(floor=()=>0){
  const w=9.6,d=6.36
  flat(0,.094,0,w,d,0xaba797,2)
  block(0,1.9,-3.141,w,3.8,.18,0xcabc98,3,10)
  for(let s of [-1,1])block(s*4.727,1.87,0,.19,3.74,d+.06,0xc9be99,3,10)
  for(let s of [-1,1]){
    block(s*3.774,1.6,3.063,2.046,3.2,.221,0xc8bb94,3,10)
    box(s*3.774,.609,3.176,2.04,1.21,.049,0x52736b,12)
    panel(s*3.788,1.705,3.211,1.031,1.542,s===1?'ad0':'ad1')
    box(s*2.734,1.47,3.204,.161,2.94,.164,green,10)
    for(let i=0;i<4;i++){
      const x=s*(3.3+i*.389)
      pot(x,floor(x,3.542),3.542,rand(.273,.418))
    }
  }
  box(0,3.389,3.056,5.72,.93,.228,0xc0b393,3)
  block(0,3.786,0,w+.62,.256,d+.81,0x898773,7)
  shopRoof()
  shopEntrance()
  box(0,3.649,3.625,7.236,1.372,.237,0x65251c,10)
  shopLettering(0,3.649,3.756,7.183,1.331)
  awning(0,3.001,3.265,9.523,1.751,true)
  signLamps()
  local(4.833,0,3.696,Q,()=>{
    block(0,2.784,0,.916,2.236,.168,red,10)
    panel(0,2.784,.093,.871,2.211,'cold',0xffedd3,12,.92)
    local(0,0,-.098,PI,()=>panel(0,2.784,0,.871,2.21,'cold',0xffedd3,12,.92))
    for(const s of [-1,1]){
      box(s*.468,2.784,0,.041,2.286,.216,green,M.iron)
      box(0,2.784+s*1.137,0,.979,.059,.235,green,M.iron)
      box(.539,2.781+s*.848,0,.16,.054,.096,dark,M.iron)
    }
    light(0,2.691,.385,.74)
  })
  local(4.836,0,0,Q,()=>{
    box(0,.611,0,d,1.208,.035,green,12)
    windowUnit(.792,1.691,.035,2.911,1.484,false,true,.85)
    panel(-1.788,1.849,.062,1.077,1.627,'ad0')
    panel(2.703,2.008,.068,.574,1.802,'phone',0xffffff,12,.74)
    shopLettering(0,3.083,.063,3.694,.777)
    // Hand-painted beverage advertisement below the windows.
    panel(.733,.554,.039,2.63,.733,'box',0xcfcbb7)
    bench(.694,.76,0,floor(.694,.76)+.005)
  })
  // Deep shelves, shelves on the returns, a counter, crates and an old freezer.
  for(let k of [-1,1]){
    block(k*2.144,1.528,-2.741,4.24,2.867,.564,green,10)
    stockShelves(k*2.144,1.551,-2.438,4.133,2.77,k<0?0:1,0xfdf1d6,.11)
    for(let i=0;i<=6;i++)box(k*2.144,.154+i*.464,-2.394,4.258,.041,.215,green,10)
    local(k*4.533,0,0,-k*Q,()=>{
      stockShelves(0,1.484,.099,4.885,2.658,k<0?2:3,0xe1d3b5,.07)
      block(0,.451,.389,4.9,.76,.658,green,12)
      for(let j=0;j<5;j++)box(0,.83+.495*j,.184,4.92,.065,.331,wood,M.wood)
      bottles(-1.7,.884,.573,1,8)
    })
    box(k*2.122,3.537,-.059,2.34,.091,.183,0xefeccf,-1,12,3)
    light(k*2.122,3.29,-.138,1.75,1)
  }
  block(.44,.583,.135,5.02,.968,.794,0x557675,12)
  box(.44,1.099,.135,5.17,.097,.845,0xb49b72,M.wood)
  for(let j=0;j<3;j++)stockShelves(-1.176+j*1.613,.644,.538,1.526,.737,4+j,0xa29f8e,.018)
  bottles(-1.889,1.148,-.059,3,8)
  for(let j=0;j<4;j++){
    const x=1.256+j*.347, tint=pick([0xcf932e,0xae502d,0xdf8323])
    column(x,1.149,.152,.126,.029,tint,M.plain,20,.145,FX.bottle)
    column(x,1.178,.152,.145,.223,tint,M.plain,20,.145,FX.bottle)
    column(x,1.401,.152,.145,.048,tint,M.plain,20,.107,FX.bottle)
    column(x,1.449,.152,.115,.032,0xaa3827,M.iron,20,.111,FX.metal)
    panel(x,1.282,.299,.131,.079,M.plain,0xf5ddac)
    panel(x,1.292,.30,.093,.012,M.plain,0xb33223)
  }
  for(let x of [-2.14,0,2.14])box(x,2.988,3.277,.109,.18,.201,metal)
  panel(-3.48,1.966,2.929,.84,1.243,'ad2')
  cooler(-1.547,3.951,floor(-1.547,3.951))
  for(let n=0;n<2;n++){
    const xx=1.742+n*.716,offset=floor(xx,4.033)-.078
    local(0,offset,0,0,()=>{
      // Open crate rests on the paving at the bottom of its slatted sides.
      solid(xx,.246,4.033,.658,.373,.493)
      box(xx,.25,4.033,.658,.11,.493,red,10)
      box(xx,.185,4.033,.679,.042,.511,0xb53929,M.paint)
      for(const z of [3.803,4.263])box(xx,.249,z,.658,.342,.033,0xa53c2d,M.paint)
      for(const s of [-1,1]){
        box(xx+.316*s,.249,4.033,.056,.342,.505,0x953422,M.paint)
        for(let i=-1;i<=1;i++)box(xx+.333*s,.251,4.033+i*.122,.033,.31,.027,0xbc4635,M.paint)
      }
      panel(xx,.258,4.289,.585,.186,'box')
      lod(1,()=>bottles(xx-.263,.306,3.884,4,7))
    })
  }
  local(0,floor(3.621,4.9),0,0,()=>bicycle(3.621,4.9,.176,0x475958))
  merchandise()
  pot(5.237,floor(5.237,2.772),2.772,.609)
  verge(5.217,-2.634,.46,1.372,17)
}
const red=0xa52d1f
