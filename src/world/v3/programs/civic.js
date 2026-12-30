// Phase 3 Civic, Educational, Industrial, Park & Rural Village Compound Emitters (L08..L15).
// Emits grounded walkable terraces (ground() + entry steps), schools with full sports yard + seated gate wall,
// hospitals, cinemas, pocket parks, factories with matched 'cotton' enamel signboards, and rural hamlets!
import {local,lod,seeded,rand,box,flat,panel,quad,triangle,column,solid,ground,M,FX} from '../../geometry.js'
import {hospital,cinema,school,flagPole,basketballHoop,schoolGate} from '../../districts/civic.js'
import {parkPavilion,parkWall,pingPongTable,flowerBed,parkPatch} from '../../districts/park.js'
import {yardScene} from '../../districts/estate-life.js'
import {bikeShed,washStand} from '../../districts/outbuildings.js'
import {oldLaneHouse,patchedWall} from '../../districts/oldlane.js'
import {deliveryTrike} from '../../districts/street-furniture.js'
import {iceCart} from '../../details/streetlife.js'
import {emitDongfengCartFittings} from '../../details/dongfeng-models.js'
import {bench,bicycle,laundry,pot,tuft} from '../../props.js'
import {emitTerracePlinth} from './estate.js'
import {emitOrganicTree} from '../streetlife.js'

// The authored neighbourhood noticeboard uses these same enamel colours and
// paper plates. Mount a smaller version on an existing wall: its thin frame
// needs no extra collider and stays clear of entries and the pavement.
function wallNotices(title='courtTitle',seed=0){
  box(0,1.52,0,2.35,1.35,.07,0x315451,M.iron)
  box(0,2.23,.01,2.48,.07,.12,0x486566,M.iron)
  panel(0,2.03,.045,1.45,.27,title,0xffffff)
  panel(-.58,1.45,.045,.90,.91,'notice',0xffffff)
  panel(.45,1.45,.045,.86,.91,(seed&1)?'ad3':'ad5',0xffffff)
}

function laundryPosts(x,z,length,yaw){
  local(x,0,z,yaw,()=>{
    for(const s of [-1,1])column(s*length/2,0,0,.025,1.9,0x6e6659,M.iron,6)
  })
}

// Exact deterministic cottage envelopes matching oldLaneHouse({width, style}) 1- and 2-storey geometry!
export function hamletCottageLayouts(comp,spec){
  const padW=comp.w??14.8, doubleLane=padW>=18.0
  const defs=doubleLane
    ?[[-4.5,-1.8,0.03,8.6,spec.style,spec.seed],[4.5,-1.5,-0.04,8.4,(spec.style+1)%4,spec.seed^0x5a]]
    :[[0,-1.6,0,spec.width,spec.style,spec.seed]]
  const out=[]
  for(const [cx,cz,cyaw,width,style,seed] of defs){
    const w=width-0.4, tall=style===1||style===3
    const upper=style===3?w*0.624:w, offset=(upper-w)*0.5
    let h=3.2, eaves=3.2
    seeded(seed,()=>{
      h=rand(3.035,3.37)
      rand(); rand() // Match oldLaneHouse() vary() + paint() RNG draws so eaves is bit-exact!
      eaves=h+(tall?rand(2.81,3.05):0)
    })
    out.push({cx,cz,cyaw,width,w,h,tall,upper,offset,eaves,style,seed})
  }
  return out
}

// All campus structural masses are emitted in both LODs; physics belongs to the full pass.
function campusWall(x,z,w,d,proxy){
  box(x,1.1,z,w,2.2,d,0xa37159,M.redbrick,FX.wall)
  box(x,2.24,z,w+.05,.12,d+.05,0x999383,M.stone)
  if(!proxy)solid(x,1.1,z,w,2.2,d)
}
function campusBoundary(spec,proxy){
  campusWall(-30.3,0,.35,43.6,proxy)
  campusWall(30.3,0,.35,43.6,proxy)
  campusWall(0,-21.8,60.8,.35,proxy)
  const wallCenter=spec.kind==='school'?19.3:17
  const wallWidth=spec.kind==='school'?22:26.4
  campusWall(-wallCenter,21.8,wallWidth,.35,proxy)
  campusWall(wallCenter,21.8,wallWidth,.35,proxy)
  if(spec.kind==='school'){
    // The reused gate includes its own flanking walls, from x=2.7 to 8.3.
    local(0,0,21.8,0,()=>schoolGate({central:spec.central,v3:true},proxy))
  }else{
    for(const x of [-3.5,3.5]){
      box(x,1.65,21.8,.65,3.3,.65,0xc2baa7,M.plaster)
      if(!proxy)solid(x,1.65,21.8,.65,3.3,.65)
    }
    box(0,3.6,21.8,7.6,.7,.5,0xc3baa7,M.plaster)
    panel(0,3.6,22.07,6.2,.58,spec.kind==='hospital'?'hospitalCounty':'cotton',0xffffff)
  }
}
function trackRing(cx,cz,outerX,outerZ,width){
  // Elliptical running lanes, split into short chords to keep proxy geometry bounded.
  for(let lane=0;lane<3;lane++){
    const rx=outerX-lane*width,rz=outerZ-lane*width
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12,b=(i+1)*Math.PI/12
      quad([cx+rx*Math.cos(a),.022,cz+rz*Math.sin(a)],
        [cx+rx*Math.cos(b),.022,cz+rz*Math.sin(b)],
        [cx+(rx-.055)*Math.cos(b),.022,cz+(rz-.055)*Math.sin(b)],
        [cx+(rx-.055)*Math.cos(a),.022,cz+(rz-.055)*Math.sin(a)],0xdfd7c5,M.paint)
    }
  }
}
function campusBikeShed(seed,proxy){
  if(!proxy){seeded(seed,()=>bikeShed());return}
  for(const x of [-3.57,0,3.57])for(const z of [-1.12,1.12]){
    const h=z<0?2.47:2.12
    box(x,h/2,z,.11,h,.11,0x6e5b49,M.wood)
  }
  box(0,.61,-1.24,7.34,1.15,.079,0x8d7860,M.wood)
  box(0,2.32,0,7.6,.14,2.74,0x858c86,M.roof)
}
// Support buildings inside large county hospital / textile mill campuses.
// Local x/z/yaw are relative to the 62 x 46 m terrace pad (gate at +Z).
// Exported so town surveys and tests count the same actual ground footprints.
const HOSPITAL_ADDITIONS=Object.freeze([
  {role:'admission',kind:'hospital',x:23.2,z:14.2,w:8.8,d:8.6,h:5.6,yaw:0},
  {role:'emergency',kind:'hospital',x:-23.2,z:14.2,w:8.8,d:8.6,h:5.6,yaw:0},
  {role:'gatehouse',kind:'hospital',x:7.4,z:19.0,w:4.8,d:3.4,h:3.1,yaw:0},
  {role:'pharmacy',kind:'hospital',x:-7.4,z:19.0,w:4.4,d:3.2,h:3.0,yaw:0},
  {role:'bikeShed',kind:'bikeShed',x:-14.2,z:19.2,w:7.6,d:2.73,h:2.55,yaw:Math.PI},
])
const FACTORY_ADDITIONS=Object.freeze([
  {role:'repairWing',kind:'factory',x:-26.9,z:-5.0,w:5.4,d:14.0,h:4.4,yaw:0},
  {role:'rawWarehouse',kind:'factory',x:-26.5,z:13.3,w:6.4,d:15.4,h:5.2,yaw:0},
  {role:'finishedWarehouse',kind:'factory',x:26.5,z:14.1,w:6.4,d:12.0,h:5.0,yaw:0},
  {role:'gatehouse',kind:'factory',x:7.4,z:19.0,w:4.8,d:3.4,h:3.1,yaw:0},
  {role:'dispatch',kind:'factory',x:-7.4,z:19.0,w:4.4,d:3.2,h:3.0,yaw:0},
  {role:'bikeShed',kind:'bikeShed',x:-15.5,z:19.5,w:7.6,d:2.73,h:2.55,yaw:Math.PI},
])
export function largeCampusAdditions(kind){
  const list=kind==='hospital'?HOSPITAL_ADDITIONS:kind==='factory'?FACTORY_ADDITIONS:null
  return list?list.map(item=>({...item})):[]
}
function campusAdditionBox(b,wallCol,wallMat,proxy){
  box(b.x,b.h/2,b.z,b.w,b.h,b.d,wallCol,wallMat,FX.wall)
  if(!proxy)solid(b.x,b.h/2,b.z,b.w,b.h,b.d)
}
function redCrossMark(x,y,z,size=.5){
  box(x,y,z,size,size*.34,.07,0xb82c24,M.paint)
  box(x,y,z,size*.34,size,.07,0xb82c24,M.paint)
}
function gableRoof(b,rise,ridgeAlong,wallCol,wallMat,roofCol=0x575955){
  const hw=b.w*.5,hd=b.d*.5,yr=b.h+rise
  local(b.x,0,b.z,0,()=>{
    if(ridgeAlong==='x'){
      quad([-hw,yr,0],[-hw,b.h,hd],[hw,b.h,hd],[hw,yr,0],roofCol,M.roof)
      quad([-hw,b.h,-hd],[-hw,yr,0],[hw,yr,0],[hw,b.h,-hd],roofCol,M.roof)
      triangle([hw,b.h,hd],[hw,b.h,-hd],[hw,yr,0],wallCol,wallMat,FX.wall)
      triangle([-hw,b.h,-hd],[-hw,b.h,hd],[-hw,yr,0],wallCol,wallMat,FX.wall)
    }else{
      quad([-hw,b.h,-hd],[-hw,b.h,hd],[0,yr,hd],[0,yr,-hd],roofCol,M.roof)
      quad([0,yr,-hd],[0,yr,hd],[hw,b.h,hd],[hw,b.h,-hd],roofCol,M.roof)
      triangle([-hw,b.h,hd],[hw,b.h,hd],[0,yr,hd],wallCol,wallMat,FX.wall)
      triangle([hw,b.h,-hd],[-hw,b.h,-hd],[0,yr,-hd],wallCol,wallMat,FX.wall)
    }
  })
}
function emitHospitalWingDetails(b,side){
  const wallCol=0xd1ccc0,blueTile=0xc2d3d7,stone=0x9f9a88,green=0x35564c
  const {x,z,w,d,h}=b
  box(x,.35,z,w+.14,.70,d+.14,blueTile,M.tile,FX.wall)
  box(x,2.8,z,w+.10,.14,d+.10,stone,M.stone)
  box(x,h+.22,z,w+.26,.44,d+.26,wallCol,M.tile,FX.wall)
  flat(x,h+.02,z,w-.5,d-.5,0x78766d,M.stone)
  // Rooftop stair bulkhead and cylindrical water tank.
  box(x-side*1.7,h+.95,z-1.5,2.6,1.9,2.2,wallCol,M.tile,FX.wall)
  column(x+side*1.9,h+.75,z+1.4,.72,1.5,0xa9b3ad,M.stone,8)
  // Forecourt-facing wing facade: windows, entrance canopy and enamel sign.
  local(x+side*w*.5,0,z,side>0?Math.PI/2:-Math.PI/2,()=>{
    for(const lx of [-d*.31,d*.31])for(const [yy,lit] of [[1.55,.45],[4.05,.22]]){
      panel(lx,yy,.025,1.45,1.32,'curtain2',lit>0?0xc9bd9f:0x768883,FX.glass,lit)
      box(lx,yy-.71,.06,1.63,.10,.16,stone,M.stone)
      box(lx,yy+.71,.05,1.63,.10,.14,stone,M.stone)
      for(const s of [-1,1])box(lx+s*.76,yy,.04,.06,1.32,.08,green,M.iron)
      box(lx,yy+.29,.04,1.45,.05,.07,green,M.iron)
    }
    panel(0,1.35,.045,1.85,2.45,M.wood,0x672e2b)
    panel(0,1.9,.07,1.05,1.15,'curtain0',0xc4b898,FX.glass,.8)
    box(0,2.82,.52,3.2,.18,1.25,stone,M.stone)
    for(const sx of [-1.15,1.15])box(sx,2.68,.35,.12,.12,.9,stone,M.stone)
    panel(0,3.35,.07,2.45,.55,b.role==='admission'?'hospitalOpd':'hospitalEr',0xffffff)
    redCrossMark(1.8,3.35,.08,.42)
  })
  local(x,0,z+d*.5,0,()=>{
    for(const lx of [-w*.29,w*.29])for(const [yy,lit] of [[1.55,.35],[4.05,.18]]){
      panel(lx,yy,.025,1.3,1.25,'curtain1',lit>0?0xc9bd9f:0x768883,FX.glass,lit)
      box(lx,yy-.67,.05,1.48,.10,.14,stone,M.stone)
      for(const s of [-1,1])box(lx+s*.68,yy,.04,.06,1.25,.08,green,M.iron)
    }
  })
  for(const sz of [-1,1])column(x+side*(w*.5-.14),h*.5,z+sz*(d*.5-.14),.055,h*.92,0x5e6a66,M.iron,6)
}
function emitCampusOffice(b,proxy,{wallCol=0xc8c0ad,wallMat=M.plaster,baseCol=0x9a6d59,baseMat=M.redbrick,side=1}={}){
  campusAdditionBox(b,wallCol,wallMat,proxy)
  if(proxy)return
  const stone=0x9f9a88,green=0x35564c
  box(b.x,.30,b.z,b.w+.10,.60,b.d+.10,baseCol,baseMat,FX.wall)
  box(b.x,b.h+.12,b.z,b.w+.50,.24,b.d+.50,0x8b877c,M.stone)
  local(b.x+side*b.w*.5,0,b.z,side>0?Math.PI/2:-Math.PI/2,()=>{
    const dx=-b.d*.22,wx=b.d*.20
    panel(dx,1.25,.04,.95,2.3,M.wood,0x5b4033)
    box(dx,2.48,.08,1.15,.12,.22,stone,M.stone)
    panel(wx,1.55,.03,1.12,1.08,'curtain2',0x768883,FX.glass,.35)
    box(wx,1.0,.07,1.28,.10,.18,stone,M.stone)
    box(wx,2.12,.05,1.26,.10,.14,stone,M.stone)
    for(const s of [-1,1])box(wx+s*.60,1.55,.04,.06,1.08,.08,green,M.iron)
    box(wx,1.78,.04,1.12,.05,.07,green,M.iron)
    box(dx,2.72,.42,1.42,.12,.80,0x8b877c,M.stone)
  })
  local(b.x,0,b.z+b.d*.5,0,()=>{
    panel(0,1.55,.03,.95,.95,'curtain1',0x768883,FX.glass,.2)
    box(0,1.03,.06,1.12,.09,.15,stone,M.stone)
  })
  column(b.x+side*(b.w*.5-.12),b.h*.5,b.z-b.d*.5+.12,.05,b.h*.9,0x5e6a66,M.iron,6)
}
function emitFactoryWarehouse(b,proxy,{roofRise=1.05,ridgeAlong='z',doorFace='east',doors=[],windows=[],sign=null,canopy=false,vents=[],roofCol=0x575955,wallCol=0x9d6b57,wallMat=M.redbrick}={}){
  campusAdditionBox(b,wallCol,wallMat,proxy)
  gableRoof(b,roofRise,ridgeAlong,wallCol,wallMat,roofCol)
  if(proxy)return
  const stone=0x8c877c,iron=0x45594e,green=0x6f7169
  box(b.x,.34,b.z,b.w+.10,.68,b.d+.10,0x8f877b,M.stone,FX.wall)
  box(b.x,b.h-.10,b.z,b.w+.14,.18,b.d+.14,stone,M.stone)
  const dir=doorFace==='east'?1:-1
  local(b.x+dir*b.w*.5,0,b.z,dir>0?Math.PI/2:-Math.PI/2,()=>{
    for(const px of [-b.d*.5+.22,b.d*.5-.22])box(px,b.h*.5,.07,.32,b.h,.16,0x8e5d4c,M.redbrick,FX.wall)
    for(const dx of doors){
      panel(dx,1.68,.05,2.45,3.36,M.iron,iron)
      box(dx,3.42,.08,2.72,.15,.22,stone,M.stone)
      for(const sx of [-1.18,1.18])box(dx+sx,1.68,.08,.10,3.36,.16,green,M.iron)
      panel(dx,3.72,.04,1.9,.36,'curtain2',0x768883,FX.glass,.18)
    }
    for(const wx of windows){
      panel(wx,b.h-.85,.045,1.75,.62,'curtain2',0x768883,FX.glass,.12)
      box(wx,b.h-1.22,.08,1.93,.10,.18,stone,M.stone)
    }
    if(sign){
      box(sign.x??0,sign.y??b.h-1.0,.08,2.65,.62,.16,0xd8d1be,M.paint)
      panel(sign.x??0,sign.y??b.h-1.0,.17,2.45,.50,sign.plate,0xffffff)
    }
    if(canopy){
      box(0,4.05,.48,Math.min(b.d-1.0,7.2),.14,.95,stone,M.stone)
      for(const sx of [-2.6,2.6])box(sx,3.92,.75,.12,.12,.65,stone,M.stone)
    }
  })
  for(const sz of [-1,1])column(b.x+dir*(b.w*.5-.12),b.h*.5,b.z+sz*(b.d*.5-.14),.05,b.h*.9,0x5e6a66,M.iron,6)
  local(b.x,0,b.z,0,()=>{
    for(const vz of vents)ridgeAlong==='z'
      ? box(0,b.h+roofRise+.16,vz,.62,.34,1.1,0x6c706a,M.iron)
      : box(vz,b.h+roofRise+.16,0,1.1,.34,.62,0x6c706a,M.iron)
  })
}
function emitRepairWing(b,proxy){
  campusAdditionBox(b,0x9d6b57,M.redbrick,proxy)
  gableRoof(b,1.0,'z',0x9d6b57,M.redbrick)
  if(proxy)return
  const stone=0x8c877c
  box(b.x,.30,b.z,b.w+.10,.60,b.d+.10,0x8f877b,M.stone,FX.wall)
  local(b.x,0,b.z+b.d*.5,0,()=>{
    panel(0,1.65,.05,3.15,3.25,M.iron,0x45594e)
    box(0,3.38,.08,3.45,.16,.22,stone,M.stone)
    for(const sx of [-1.55,1.55])box(sx,1.65,.08,.12,3.25,.16,0x6f7169,M.iron)
    panel(1.95,1.75,.04,.75,.8,'curtain2',0x768883,FX.glass,.2)
    box(1.95,1.30,.07,.90,.09,.16,stone,M.stone)
    box(0,3.78,.08,2.55,.58,.14,0xd8d1be,M.paint)
    panel(0,3.78,.16,2.35,.46,'cotton',0xffffff)
  })
  local(b.x,0,b.z,0,()=>box(0,b.h+1.16,2.5,.6,.32,.9,0x6c706a,M.iron))
  column(b.x+b.w*.5-.12,b.h*.5,b.z+b.d*.5-.14,.05,b.h*.9,0x5e6a66,M.iron,6)
}
function emitLargeCampus(comp,spec,proxy){
  emitTerracePlinth(62,46,0x9a9588,proxy,0)
  campusBoundary(spec,proxy)
  if(spec.kind==='school'){
    local(0,0,-15.2,0,()=>school({large:true,central:spec.central},proxy))
    if(!proxy)ground(0,.24,-15.2,42.2,11.4)
    flat(0,.012,5,52,27,0xa77860,M.soil)
    trackRing(0,5,24,12,1.1)
    flat(0,.025,5,25,13,0x929087,M.stone)
    if(!proxy){
      for(const z of [-1,11])flat(0,.03,z,24,.06,0xe2dbc9,M.paint)
      for(const x of [-12,0,12])flat(x,.03,5,.06,12,0xe2dbc9,M.paint)
    }
    local(-12.8,0,5,Math.PI/2,()=>basketballHoop({v3:true},proxy))
    local(12.8,0,5,-Math.PI/2,()=>basketballHoop({v3:true},proxy))
    local(0,0,-8.2,0,()=>flagPole({},proxy))
    if(!proxy){
      ground(0,.38,-8.2,1.4,1.4)
      // A school notice at the street gate and a teaching display on the
      // inside wall make the long boundary read as a lived-in campus.
      lod(1,()=>seeded(spec.campus.yard^0x732,()=>{
        local(-18.5,0,22.02,0,()=>wallNotices('schoolMotto',spec.campus.yard))
        local(-30.06,0,-3,Math.PI/2,()=>wallNotices('schoolMotto',spec.campus.yard^1))
        tuft(-28.7,.02,-6,.32,spec.campus.yard^0x32)
        tuft(-28.5,.02,-4,.28,spec.campus.yard^0x33)
      }))
    }
    local(-27,0,10,Math.PI/2,()=>campusBikeShed(spec.campus.service,proxy))
    local(26,0,-5,Math.PI/2,()=>pingPongTable({},proxy))
  }else if(spec.kind==='hospital'){
    local(0,0,-13.7,0,()=>hospital({large:true},proxy))
    // Existing side wards plus new admission/emergency wings, porter lodge, pharmacy and bike shed.
    for(const x of [-25.5,25.5]){
      box(x,2.6,1.5,6.8,5.2,14,0xd1ccc0,M.tile,FX.wall)
      if(!proxy)solid(x,2.6,1.5,6.8,5.2,14)
      for(const z of [-3,1,5])local(x>0?x-3.41:x+3.41,0,z,x>0?-Math.PI/2:Math.PI/2,()=>{
        panel(0,2.7,0,1.8,1.5,'curtain2',0xa8b8ae,FX.glass)
        if(!proxy)box(0,1.9,.04,2,.12,.18,0xaaa79a,M.stone)
      })
    }
    for(const b of largeCampusAdditions('hospital')){
      if(b.role==='admission'||b.role==='emergency'){
        campusAdditionBox(b,0xd1ccc0,M.tile,proxy)
        if(!proxy)emitHospitalWingDetails(b,b.x>0?-1:1)
      }else if(b.role==='gatehouse'||b.role==='pharmacy'){
        emitCampusOffice(b,proxy,{wallCol:0xd1ccc0,wallMat:M.tile,baseCol:0xc2d3d7,baseMat:M.tile,side:b.x>0?-1:1})
      }else if(b.role==='bikeShed'){
        local(b.x,0,b.z,b.yaw,()=>campusBikeShed(spec.campus.service,proxy))
      }
    }
    flat(0,.014,8,36,24,0xaaa79c,M.paving)
    if(!proxy){
      flat(15.5,.018,14.2,6.6,2.2,0xa39f94,M.paving)
      flat(-15.5,.018,14.2,6.6,2.2,0xa39f94,M.paving)
      for(const x of [-3.2,3.2])flat(x,.03,8,.10,26,0xe2dbc9,M.paint)
      lod(1,()=>local(16,0,22.02,0,()=>wallNotices('hospitalOpd',spec.campus.yard)))
    }
    for(const x of [-14.5,14.5]){
      emitOrganicTree(x,0,11,spec.campus.yard^(x+20),!proxy,{species:'camphor',height:6.5})
      if(proxy)local(x,0,15,x<0?Math.PI/2:-Math.PI/2,()=>box(0,.465,0,2,.9,.53,0x805d43,M.wood))
      else seeded(spec.campus.yard^(x+31),()=>bench(x,15,x<0?Math.PI/2:-Math.PI/2))
    }
  }else{
    // Four sawteeth run along the workshop depth; each has a real vertical glazed riser.
    const left=-24,right=16,z0=-20,z1=2,h=6,pitch=10
    box((left+right)/2,h/2,(z0+z1)/2,right-left,h,z1-z0,0x9d6b57,M.redbrick,FX.wall)
    if(!proxy)solid((left+right)/2,h/2,(z0+z1)/2,right-left,h,z1-z0)
    for(let i=0;i<4;i++){
      const x=left+i*pitch,peak=x+pitch
      quad([x,h,z1],[peak,h+2,z1],[peak,h+2,z0],[x,h,z0],0x575955,M.roof)
      quad([peak,h,z0],[peak,h+2,z0],[peak,h+2,z1],[peak,h,z1],0x708482,M.plain,FX.glass)
      triangle([x,h,z1],[peak,h,z1],[peak,h+2,z1],0x9d6b57,M.redbrick)
      triangle([peak,h,z0],[x,h,z0],[peak,h+2,z0],0x9d6b57,M.redbrick)
    }
    // Chimney and elevated water tank remain recognizable beyond the roofs.
    column(22,0,-14,1.2,18,0x8e5d4c,M.redbrick,8,.75)
    if(!proxy)solid(22,9,-14,2.4,18,2.4)
    for(const x of [20,25])for(const z of [2,7]){
      box(x,3.6,z,.4,7.2,.4,0x88877e,M.stone)
      if(!proxy)solid(x,3.6,z,.4,7.2,.4)
    }
    box(22.5,7.4,4.5,6.2,.4,6.2,0x89877c,M.stone)
    column(22.5,7.6,4.5,2.7,3.6,0xa49d8d,M.stone,10)
    for(const b of largeCampusAdditions('factory')){
      if(b.role==='repairWing')emitRepairWing(b,proxy)
      else if(b.role==='rawWarehouse')emitFactoryWarehouse(b,proxy,{
        roofRise:1.15,ridgeAlong:'z',doorFace:'east',doors:[-6,-2,2,6],
        sign:{plate:'cotton',x:0,y:4.42},vents:[-5.5,0,5.5],
      })
      else if(b.role==='finishedWarehouse')emitFactoryWarehouse(b,proxy,{
        roofRise:1.05,ridgeAlong:'z',doorFace:'west',doors:[-3.6,0,3.6],vents:[-3.4,3.4],canopy:true,
      })
      else if(b.role==='gatehouse'||b.role==='dispatch'){
        emitCampusOffice(b,proxy,{wallCol:0xc8c0ad,wallMat:M.plaster,baseCol:0x9a6d59,baseMat:M.redbrick,side:b.x>0?-1:1})
      }else if(b.role==='bikeShed'){
        local(b.x,0,b.z,b.yaw,()=>campusBikeShed(spec.campus.service,proxy))
      }
    }
    if(!proxy){
      for(let x=-20;x<=12;x+=4){
        box(x,3,2.05,2.2,1.8,.08,0x6d817d,M.plain,FX.glass)
      }
      box(-4,1.6,2.06,4,3.2,.12,0x45594e,M.iron)
      // Concrete loading apron and marked bays remain clear in the central yard.
      flat(7,.016,9.5,32,15,0x8d8980,M.stone)
      for(const x of [3,7,11,15,19])flat(x,.03,9.5,.08,9,0xe2dbc9,M.paint)
      lod(1,()=>{
        local(16,0,22.02,0,()=>wallNotices('cotton',spec.campus.yard))
        // Wrapped cloth bales sit against the inside wall, well away from
        // the gate, warehouse doors and the marked central loading apron.
        for(const [x,y] of [[17.7,.35],[19.15,.35],[18.42,1.05]]){
          box(x,y,20.75,1.32,.66,.8,0xc3b8a0,M.plain,FX.canvas)
          for(const dx of [-.38,.38])box(x+dx,y,21.16,.035,.67,.025,0x746b56,M.wood)
        }
      })
    }
    local(20,0,14,-.2,()=>{
      if(proxy){
        box(-.825,.464,0,1.505,.928,1.26,0x953836,M.iron)
        box(.567,.976,0,1.269,1.952,1.072,0x953836,M.iron)
        box(1.379,.537,0,.445,1.074,.282,0x424340,M.iron)
      }else seeded(spec.campus.yard,()=>deliveryTrike({style:1,cab:true}))
    })
  }
}

// Keep the full 7.6 m shed roof inside the 23.4 m hospital lot.
export const hospitalShedX=-7.8
export function emitCivicCompound(lx,lz,comp,spec,yawDisplay,proxy){
  local(lx,comp.padY,lz,yawDisplay,()=>{
    if(comp.large===true && (spec.kind==='hospital'||spec.kind==='school'||spec.kind==='factory')){
      emitLargeCampus(comp,spec,proxy)
      return
    }
    if(spec.kind==='hospital'){
      emitTerracePlinth(23.4,17.2,0x8b8880,proxy,0)
      local(0,0,-1.8,0,()=>{
        hospital({large:spec.large},proxy)
        // Weathered dark gravel roof membrane ABOVE hospital()'s 7.10 m parapet box + low parapet border rim!
        flat(0,7.12,0,20.6,10.6,0x5a5852,M.stone)
        for(const s of [-1,1])box(0,7.22,s*5.38,21.0,0.20,0.24,0x8a877d,M.stone)
        for(const s of [-1,1])box(s*10.38,7.22,0,0.24,0.20,11.0,0x8a877d,M.stone)
      })
      emitOrganicTree(8.6,0,5.2,spec.seed^0x88,!proxy,{species:'camphor',height:7.4})
      if(!proxy){
        seeded(spec.seed,()=>{
          local(hospitalShedX,0,6.2,0,()=>bikeShed())
          bench(6.2,6.4,0)
          pot(-3.6,0,5.2,0.35)
          pot(3.6,0,5.2,0.35)
        })
        lod(1,()=>seeded(spec.seed^0x725,()=>{
          local(-6.3,0,3.76,0,()=>wallNotices('hospitalOpd',spec.seed))
          tuft(-10.95,.02,-5.8,.26,spec.seed^0x20)
          tuft(10.95,.02,-5.8,.26,spec.seed^0x21)
        }))
      }
      return
    }

    if(spec.kind==='cinema'){
      emitTerracePlinth(24.0,22.4,0x85827a,proxy,0)
      local(0,0,-1.4,0,()=>cinema({palace:spec.palace},proxy))
      if(!proxy){
        seeded(spec.seed,()=>{
          local(-7.8,0,9.2,0.15,()=>{iceCart();emitDongfengCartFittings()})
          for(let k=0;k<4;k++)bicycle(4.6+k*1.15,9.4,0.12,k%2?0x26443d:0x443d35,spec.seed^k)
          bench(-3.4,9.6,0)
        })
        // The authored cinema's film bills continue around the brick side
        // walls, where they can be seen approaching from either direction.
        lod(1,()=>{
          for(const side of [-1,1])local(side*10.84,0,2.0,side*Math.PI/2,()=>{
            box(0,1.65,0,1.65,1.2,.07,0x69342b,M.wood)
            panel(0,1.65,.045,1.46,1.02,side<0?'cinemaPoster0':'cinemaPoster1',0xffffff)
          })
        })
      }
      return
    }

    if(spec.kind==='school'){
      // Full 25.6 x 25.0 m terrace plinth with centered schoolGate (x in [-8.3, +8.3] -> 4.5 m margin on both sides!)
      emitTerracePlinth(25.6,25.0,0x9e8f73,proxy,0)
      flat(0,0.008,-6.2,24.6,11.6,0x87857c,M.stone,FX.wet)
      flat(0,0.012,1.6,21.6,2.4,0x93624d,M.soil)
      flat(0,0.014,6.4,15.6,9.2,0x8c8a82,M.stone,FX.wet)
      if(!proxy){
        flat(0,0.018,1.6,21.4,0.06,0xdad4c2,M.paint)
        flat(0,0.018,2.5,21.4,0.06,0xdad4c2,M.paint)
        flat(0,0.018,1.9,15.4,0.06,0xdad4c2,M.paint)
        flat(0,0.018,10.9,15.4,0.06,0xdad4c2,M.paint)
        flat(-7.6,0.018,6.4,0.06,9.0,0xdad4c2,M.paint)
        flat(7.6,0.018,6.4,0.06,9.0,0xdad4c2,M.paint)
        flat(0,0.018,6.4,0.06,9.0,0xdad4c2,M.paint)
      }
      local(0,0,-6.6,0,()=>{
        school({large:false,central:spec.central},proxy)
        // Full 22.2 x 10.6 m school plinth top support (covers outer 10 cm stone plinth rim without touching districts/civic.js!)
        if(!proxy)ground(0,0.24,0,22.2,10.6)
      })
      local(-7.5,0,6.4,Math.PI*0.5,()=>basketballHoop({v3:true},proxy))
      local(7.5,0,6.4,-Math.PI*0.5,()=>basketballHoop({v3:true},proxy))
      local(0,0,-0.4,0,()=>{
        flagPole({},proxy)
        // Upper flag dais walkable top support (y=0.38, 1.4 x 1.4 m -> fixes 14 cm buried feet!)
        if(!proxy)ground(0,0.38,0,1.4,1.4)
      })
      local(0,0,11.8,0,()=>schoolGate({central:spec.central,v3:true},proxy))
      emitOrganicTree(-10.4,0,1.8,spec.yardSeed^0x81,!proxy,{species:'plane',height:8.2})
      emitOrganicTree(10.4,0,1.8,spec.yardSeed^0x82,!proxy,{species:'camphor',height:7.8})
      if(!proxy){
        local(9.8,0,6.4,-Math.PI*0.5,()=>seeded(spec.yardSeed^0x11,()=>bikeShed()))
        local(-9.8,0,6.4,Math.PI*0.5,()=>pingPongTable({},false))
        seeded(spec.yardSeed^0x22,()=>{
          for(let k=0;k<3;k++)bicycle(6.8+k*1.05,11.2,0.1,0x2d4e47,spec.yardSeed^k)
        })
        lod(1,()=>local(-5.5,0,11.86,0,()=>wallNotices('schoolMotto',spec.yardSeed)))
      }
      return
    }

    if(spec.kind==='park'){
      const padW=comp.w??22.4, padD=comp.d??20.4
      const compact=padD<19.0
      const wallZ=padD*0.5-0.4
      emitTerracePlinth(padW,padD,0x858379,proxy,0)
      local(-5.4,0,-3.2,0,()=>parkPatch({width:9.4,depth:compact?7.8:9.2,grass:true},proxy))
      local(5.4,0,compact?2.8:3.6,0,()=>parkPatch({width:9.4,depth:compact?7.0:8.4,grass:false},proxy))
      local(0,0,-1.8,0,()=>parkPavilion({},proxy))
      local(0,0,wallZ,0,()=>parkWall({width:padW-0.8},proxy))
      local(-6.2,0,compact?3.8:4.8,0,()=>flowerBed({width:4.4,depth:2.4},proxy))
      local(6.2,0,-4.2,0,()=>flowerBed({width:4.4,depth:2.4},proxy))
      emitOrganicTree(-7.6,0,-5.4,spec.seed^0x71,!proxy,{species:'camphor',height:8.0})
      emitOrganicTree(7.4,0,-1.2,spec.seed^0x72,!proxy,{species:'willow',height:7.6})
      emitOrganicTree(-7.4,0,6.6,spec.seed^0x73,!proxy,{species:'plane',height:7.2})
      if(!proxy){
        local(6.4,0,compact?2.8:3.6,0,()=>pingPongTable({},false))
        local(-6.4,0,-4.0,0,()=>yardScene({seed:spec.seed,variant:0}))
        seeded(spec.seed,()=>{
          bench(0,compact?4.4:5.2,Math.PI)
          bench(-5.8,0.8,Math.PI*0.5)
          pot(-2.6,0,wallZ-1.2,0.36)
          pot(2.6,0,wallZ-1.2,0.36)
        })
      }
      return
    }

    if(spec.kind==='factory'){
      const w=21.2, d=12.4, h=6.4
      emitTerracePlinth(23.6,18.8,0x827f76,proxy,0)
      local(0,0,-2.0,0,()=>{
        box(0,h*0.5,0,w,h,d,0x9d6b57,M.redbrick,FX.wall)
        if(!proxy)solid(0,h*0.5,0,w+0.2,h+1.2,d+0.2)
        const bays=3, bw=w/bays
        for(let b=0;b<bays;b++){
          const x0=-w*0.5+b*bw, x1=x0+bw
          quad([x0,h,d*0.5],[x1,h,d*0.5],[x1,h+1.8,-d*0.5],[x0,h+1.8,-d*0.5],0x5c5b57,M.roof)
          if(!proxy)quad([x0,h+1.8,-d*0.5],[x1,h+1.8,-d*0.5],[x1,h,-d*0.5],[x0,h,-d*0.5],0x48585c,M.plain,FX.glass)
        }
        column(w*0.38,h-0.4,-d*0.28,0.68,9.2,0x8e5d4c,M.redbrick,proxy?6:10,0.46)
        // Prominent 1990s factory enamel signboard ('cotton') above main workshop gate canopy (fixes Seed 731 (0,1)!)
        box(0,4.2,d*0.5+0.6,4.6,0.22,1.2,0x88847a,M.stone)
        box(0,4.78,d*0.5+0.55,4.4,0.92,0.16,0xd8d1be,M.paint)
        panel(0,4.78,d*0.5+0.64,4.2,0.84,spec.plateId,0xffffff)
        if(!proxy){
          for(let b=0;b<5;b++){
            const wx=-w*0.5+2.2+b*4.2
            if(b===2)continue
            box(wx,3.2,d*0.5+0.04,2.4,2.2,0.08,0x3d4b4f,M.plain,FX.glass)
            box(wx,2.05,d*0.5+0.08,2.55,0.12,0.16,0x8c877c,M.stone)
          }
          box(0,1.9,d*0.5+0.06,3.4,3.8,0.12,0x3c5c50,M.iron)
        }
      })
      if(!proxy){
        local(-7.2,0,6.6,0,()=>seeded(spec.seed^0x11,()=>bikeShed()))
        local(6.6,0,6.6,-0.25,()=>seeded(spec.seed^0x22,()=>deliveryTrike({style:spec.trikeStyle??1,cab:true})))
        lod(1,()=>local(-6.3,0,4.26,0,()=>wallNotices('cotton',spec.seed)))
      }
      return
    }

    // Old-town riverside lane (w >= 18: 2 shoulder-to-shoulder curved-tile oldLaneHouse cottages + brick fence + tree!)
    // or rural hamlet (single cottage + courtyard wall + washStand)!
    const padW=comp.w??14.8, padD=comp.d??12.8
    const doubleLane=padW>=18.0
    emitTerracePlinth(padW,padD,0x998e75,proxy,0)
    emitOrganicTree(doubleLane?7.6:-5.4,0,doubleLane?3.8:3.6,spec.yardSeed^0x88,!proxy,{species:'willow',height:7.4})
    if(proxy){
      for(const ct of hamletCottageLayouts(comp,spec)){
        const brick=ct.style===1||ct.style===2
        const wallCol=brick?0x98634e:0xb6ad9a, wallMat=brick?M.redbrick:M.plaster
        local(ct.cx,0,ct.cz,ct.cyaw,()=>{
          box(0,ct.h*0.5,0,ct.w,ct.h,5.5,wallCol,wallMat,FX.wall)
          if(ct.tall){
            const upCol=ct.style===3?0x98634e:0xb6ad9a, upMat=ct.style===3?M.redbrick:M.plaster
            box(ct.offset,(ct.h+ct.eaves)*0.5,0,ct.upper,ct.eaves-ct.h,5.5,upCol,upMat,FX.wall)
          }
          const hw=ct.upper*0.5+0.25, hd=3.05, ridge=ct.eaves+1.15
          local(ct.offset,0,0,0,()=>{
            quad([-hw,ct.eaves,hd],[hw,ct.eaves,hd],[hw,ridge,0],[-hw,ridge,0],0x525655,M.roof)
            quad([hw,ct.eaves,-hd],[-hw,ct.eaves,-hd],[-hw,ridge,0],[hw,ridge,0],0x4b4f4e,M.roof)
            triangle([hw,ct.eaves,hd],[hw,ct.eaves,-hd],[hw,ridge,0],wallCol,wallMat)
            triangle([-hw,ct.eaves,-hd],[-hw,ct.eaves,hd],[-hw,ridge,0],wallCol,wallMat)
          })
        })
      }
      return
    }
    if(doubleLane){
      local(-4.5,0,-1.8,0.03,()=>seeded(spec.seed,()=>oldLaneHouse({width:8.6,style:spec.style,v3RearAlign:true})))
      local(4.5,0,-1.5,-0.04,()=>seeded(spec.seed^0x5a,()=>oldLaneHouse({width:8.4,style:(spec.style+1)%4,v3RearAlign:true})))
      // Split front courtyard brick wall leaving a 4.0 m open lane gateway centered at x=0, z=5.8!
      local(-5.4,0,5.8,0,()=>seeded(spec.yardSeed^0x11,()=>patchedWall({width:6.8,style:spec.style})))
      local(5.4,0,5.8,0,()=>seeded(spec.yardSeed^0x12,()=>patchedWall({width:6.8,style:(spec.style+1)%4})))
      seeded(spec.yardSeed^0x22,()=>{
        local(4.8,0,2.8,-Math.PI*0.5,()=>washStand())
        laundry(-4.2,1.9,3.0,3.2,0.08)
        bicycle(-2.4,3.8,0.35,0x32524c,spec.yardSeed^1)
        pot(-5.6,0,4.6,0.38)
        pot(3.8,0,4.6,0.34)
        tuft(-6.4,0.01,5.2,0.55,spec.yardSeed^3)
        tuft(6.4,0.01,5.2,0.52,spec.yardSeed^4)
      })
      lod(1,()=>laundryPosts(-4.2,3.0,3.2,.08))
    }else{
      local(0,0,-1.6,0,()=>seeded(spec.seed,()=>oldLaneHouse({width:spec.width,style:spec.style,v3RearAlign:true})))
      local(-4.4,0,5.8,0,()=>seeded(spec.yardSeed^0x11,()=>patchedWall({width:5.2,style:spec.style})))
      local(4.4,0,5.8,0,()=>seeded(spec.yardSeed^0x12,()=>patchedWall({width:5.2,style:(spec.style+1)%4})))
      seeded(spec.yardSeed^0x22,()=>{
        local(4.6,0,2.2,-Math.PI*0.5,()=>washStand())
        laundry(-3.6,1.9,2.8,2.8,0.1)
        bicycle(-1.8,3.6,0.35,0x32524c,spec.yardSeed^1)
        pot(-4.8,0,4.4,0.38)
        pot(3.8,0,4.4,0.34)
        tuft(-6.4,0.01,5.2,0.55,spec.yardSeed^3)
        tuft(6.4,0.01,5.2,0.52,spec.yardSeed^4)
      })
      lod(1,()=>laundryPosts(-3.6,2.8,2.8,.1))
    }
  })
}
