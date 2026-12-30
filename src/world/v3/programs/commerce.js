// Phase 3 Commercial Street, Open Market & Civic Shop Emitters (L08..L15).
// Drives authentic highStreet() shops, striped tarpaulin marketTent/marketStall + bazaar enamel archway,
// civicShop() (邮电局 / 供销合作社 / 新华书店), deliveryTrike(), iceCart(), and bicycles!
import {local,lod,seeded,box,flat,panel,quad,triangle,column,solid,ground,M,FX} from '../../geometry.js'
import {highStreet,shopLayout,shopSilhouette} from '../../districts/highstreet.js'
import {componentKey,householdKey,property} from '../../household.js'
import {civicShop} from '../../districts/civic.js'
import {marketStall,marketTent,deliveryTrike} from '../../districts/street-furniture.js'
import {brickStores} from '../../districts/outbuildings.js'
import {iceCart} from '../../details/streetlife.js'
import {emitDongfengCartFittings} from '../../details/dongfeng-models.js'
import {emitShopPacketStrips,emitCornerHatchHood} from '../../details/dongfeng-hanging.js'
import {stockShelves} from '../../details/stock.js'
import {bench,bicycle,notice,pot,laundry} from '../../props.js'
import {proxyBox,retainingFoundation} from './foundation.js'
import {cornerReturn,civicShopZ,forecourtRun,shopAxisZ} from '../commercial.js'
import {openBlockLayouts,emitOpenBlockUpper} from './open-block.js'
import {shadeRun,emitShadeRun} from './shade-run.js'

// The rear alley has a three-bay brick store and an old pitched-roof
// workshop. Keep a metre-wide slot between them for bikes and deliveries.
export function rearBuildings(comp){
  const half=(comp.w??19.8)/2
  // The L return replaces the brick stores. Mirror the remaining stockroom
  // against the opposite boundary, leaving 1.4 m behind the return shop.
  if(comp.corner)return {x:-comp.corner.side*5.125,width:2*half-11.35}
  const storeX=half-5
  const width=2*half-11
  return {storeX,width,x:-4.85,passageX:storeX-4.85}
}

function emitRearAlleyAnnex({x,width},family,proxy){
  const col=family%2===0?0xb3aa98:0x9c705b, mat=family%2===0?M.plaster:M.redbrick
  const h=width/2, e=h+.25
  local(x,0,-5.2,Math.PI,()=>{
    box(0,1.5,0,width,3.0,4.6,col,mat,FX.wall)
    quad([-e,3,2.55],[e,3,2.55],[e,4.05,0],[-e,4.05,0],0x595e5b,M.roof)
    quad([e,3,-2.55],[-e,3,-2.55],[-e,4.05,0],[e,4.05,0],0x595e5b,M.roof)
    triangle([h,3,2.55],[h,3,-2.55],[h,4.05,0],col,mat)
    triangle([-h,3,-2.55],[-h,3,2.55],[-h,4.05,0],col,mat)
    if(!proxy){
      solid(0,1.5,0,width,3.0,4.6)
      box(0,0.42,2.32,width+.02,0.84,0.06,0x7d7a72,M.stone)
      const bays=width>=11?2:1
      for(let i=0;i<bays;i++){
        const mid=(i+.5-bays*.5)*width/bays
        box(mid,1.08,2.33,1.15,2.10,0.08,0x3c5243,M.wood)
        for(const side of [-1,1]){
          const wx=mid+side*width/bays*.28
          box(wx,1.52,2.33,1.32,1.12,0.08,0x3c474c,M.glass,FX.glass)
          box(wx,0.92,2.38,1.44,0.08,0.14,0x8c897f,M.stone)
        }
      }
      box(h-1.25,4.15,-0.9,0.46,1.15,0.46,0x8b6252,M.redbrick)
    }
  })
}

// Shared exact shop-transform layout used by BOTH proxy rendering and extractProxyPropSolids() collision filtering!
export function commerceShopLayouts(comp,spec){
  const shops=spec.shops, gap=0.22, isMarket=spec.kind==='market'
  const totalW=shops.reduce((s,sh)=>s+sh.width,0)+gap*(shops.length-1)
  const shopBaseZ=isMarket?-2.6:shopAxisZ
  const out=[]
  let curX=-totalW*0.5
  for(let i=0;i<shops.length;i++){
    const original=shops[i],sh=comp.openBlock?{...original,levels:1}:original,sx=curX+sh.width*0.5
    const sz=shopBaseZ+(isMarket?0:(sh.dz??0)), syaw=isMarket?0:(sh.dyaw??0)
    out.push({sh,i,sx,sz:comp.corner?shopBaseZ:sz,syaw:comp.corner?0:syaw,w:sh.width})
    curX+=sh.width+gap
  }
  if(comp.corner&&!isMarket){
    // The rear half of a near-junction pad becomes a perpendicular return.
    // Its farthest awning/sign remains inside the lot and the walls meet the
    // near end of the main wing, so the same owner streams the complete L.
    const side=comp.corner.side, edge=side>0?out.at(-1):out[0]
    const wing=cornerReturn(comp), tenant=spec.cornerShop??edge.sh
    out.push({sh:{...tenant,width:wing.w,...(comp.openBlock?{levels:1}:{})},i:shops.length,...wing})
  }
  return {totalW,isMarket,layouts:out}
}

// The compiler already draws the shop's collision solids, including both
// display counters. Leave the door open between them in the far mesh too.
function distantShop(sh,market=false,omitAwning=false){
  const {width,seed,levels,variant}=sh
  const {wall,mat,paint,opening,centre,door}=shopLayout({...sh,family:sh.family%5})
  const {eave,pitch,bays,span,kitchen,hasBay,ridge,parapet,shed}=shopSilhouette(sh)
  const top=eave+.174
  if(market){
    proxyBox(0,(2.78+eave)*.5,0,width-.16,eave-2.78,7,wall,mat,FX.wall,{top:false,bottom:false})
    proxyBox(0,eave+.087,.064,width,.174,7.408,0xa39d8d,M.plaster,0,{bottom:false})
  }else{
    box(0,(2.78+eave)*.5,0,width-.16,eave-2.78,7,wall,mat,FX.wall)
    box(0,eave+.087,.064,width,.174,7.408,0xa39d8d,M.plaster)
    box(0,.046,3.064,opening,.092,1.248,0x9e9b8d,M.floor)
  }
  for(const s of [-1,1]){
    const a=centre+s*door/2,b=s*opening/2
    panel((a+b)/2,1.68,3.35,Math.abs(a-b),1.88,'curtain'+sh.style,0x768783,FX.glass,.25)
  }
  panel(0,3.535,3.524,width-.23,1.42,M.paint,paint)
  panel(0,3.535,3.56,width-.85,1.16,sh.sign,0xeee4d1,FX.neon,.62)
  if(!omitAwning){
    const a=width/2-.36,rigid=variant==='repair'||variant==='arcade'
    const reach=rigid?4.52:4.86,edge=rigid?2.95:2.46
    quad([-a,edge,reach],[a,edge,reach],[a,2.95,3.5],[-a,2.95,3.5],rigid?0x58686a:paint,M.paint,FX.canvas)
  }
  const curtain=id=>'curtain'+Math.floor(property(componentKey(id,'curtain'),'pattern')(0,9))
  for(let k=1;k<levels;k++){
    const y=4.22+(k-1)*pitch+1.765
    for(let i=0;i<bays;i++){
      const x=(i+.5-bays*.5)*span
      const front=householdKey(seed,'front',k,i),rear=householdKey(seed,'rear',k,i)
      const win=componentKey(front,'window'),lit=property(win,'light')()<.38
      const w=Math.min(span-.92,property(win,'width')(1.7,2.21))
      const bay=(hasBay||k===1)&&i===kitchen
      if(bay){
        if(market)proxyBox(x,y-.36,3.9,span-.7,2.44,.82,wall,mat,FX.wall,{back:false})
        else box(x,y-.36,3.9,span-.7,2.44,.82,wall,mat,FX.wall)
      }
      panel(x,y,bay?4.34:3.55,w,property(win,'height')(1.4,1.65),curtain(front),
        lit?0xc6b99d:0x879994,FX.glass,lit?property(win,'brightness')(.55,1.18):0)
      local(x,y,-3.53,Math.PI,()=>panel(0,0,0,w*.83,1.36,curtain(rear),0x75827c,FX.glass,
        property(componentKey(rear,'window'),'light')()<.22?.63:0))
    }
  }
  if(ridge){
    const x=width*.5-.05
    for(const s of [-1,1]){
      quad([-x,top+.004,3.594*s],[x,top+.004,3.594*s],[x,ridge,0],[-x,ridge,0],0x65645b,M.roof)
      triangle([s*x,top,3.594],[s*x,top,-3.594],[s*x,ridge,0],wall,mat,FX.wall)
    }
  }else{
    for(const s of [-1,1])local(0,top+parapet/2,s*3.48,s>0?0:Math.PI,()=>panel(0,0,0,width-.13,parapet,mat,wall))
    if(shed){
      const {x,w,y,h,front,paint,mat,base}=shed
      const l=x-w/2,r=x+w/2,b=front-2.614
      const height=z=>y+h+.424-.443*(z-front+2.751)/3.375
      const low=height(front),high=height(b)
      panel(x,(y+low)/2,front,w,low-y,mat,paint)
      local(x,(y+high)/2,b,Math.PI,()=>panel(0,0,0,w,high-y,mat,paint))
      for(const u of [l,r])quad([u,y,front],[u,y,b],[u,high,b],[u,low,front],paint,mat,FX.wall)
      const roof=(u,z)=>[u,height(z),z]
      quad(roof(l-.292,front+.624),roof(r+.292,front+.624),roof(r+.292,b-.137),roof(l-.292,b-.137),base,M.iron)
    }
  }
}

function marketArch(plate){
  box(0,3.65,7.6,5.2,.92,.28,0x934328,M.paint)
  for(const side of [-1,1])local(0,3.65,7.6+.16*side,side>0?0:Math.PI,()=>panel(0,0,0,3.4,.82,plate))
}

// Small goods on the quiet display window, opposite the existing pavement
// counter. The shop's real doorway remains clear all the way to the street.
function shopLife(sh){
  const {opening,door,centre}=shopLayout({...sh,family:sh.family%5})
  const s=centre>0?1:-1
  const inner=centre+s*(door/2+.24),outer=s*(opening/2-.12)
  const room=Math.abs(outer-inner), x=(outer+inner)/2, width=Math.min(1.7,room)
  const key=componentKey(sh.seed,'v3 storefront life')
  const ad=Math.floor(property(key,'notice')(0,6))
  const pier=-s*(sh.width/2-.31)
  // Authored Dongfeng's faded paper advertisements live on the masonry
  // piers, above the painted plinth and away from the shop's doorway.
  panel(pier,1.64,3.671,.27,.43,'ad'+ad,0xd7c8aa,FX.paper)
  panel(pier,2.15,3.672,.21,.22,'ad'+((ad+2)%6),0xbfb99e,FX.paper)
  if(width<.46||sh.variant==='shutter')return
  // The authored shelf illustration sits behind the small dimensional stock;
  // an offer handbill is pasted to the glass in front of it.
  // Bring the display close to the glass. The old small central panel left
  // most of the generous storefront as a dark curtain in a street view.
  // This stays on the non-door side, clear of the authored pavement counter.
  const variant=sh.variant
  if(variant==='food')
    panel(x,1.5,3.339,width,1.42,'shelf',0xd0c3a9,FX.shop,.42)
  else{
    panel(x,1.5,3.339,width,1.42,M.paint,variant==='produce'?0x79866f:0x8e9282,FX.shop,.10)
    if(variant==='produce'){
      // Shallow stacked wooden trays with distinct fruits and vegetables,
      // instead of the eatery's packaged-food shelf art and menu.
      for(let row=0;row<2;row++)for(let i=0;i<3;i++){
        const X=x+(i-1)*width/3,Y=1.13+row*.40,tw=width*.27
        panel(X,Y,3.451,tw,.24,M.wood,0x8d704f)
        for(let j=0;j<3;j++)panel(X+(j-1)*tw*.28,Y+.14,3.453,
          Math.min(.10,tw*.23),.08,M.plain,[0x77914e,0xb65841,0xc89951][(ad+i+row+j)%3],FX.foliage)
      }
    }else if(variant==='books'){
      for(let row=0;row<3;row++)for(let i=0;i<7;i++){
        const X=x+(i-3)*width/7,y=1.02+row*.36
        panel(X,y,3.346,width/8,.27,M.plain,[0x9d725e,0x87948a,0xc7b592,0x738982][(ad+i+row)%4],FX.paper)
      }
    }else if(variant==='tailor'||variant==='laundry'){
      for(let i=0;i<4;i++)panel(x+(i-1.5)*width/4,1.55,3.346,width*.18,.75,M.plain,
        [0xb29a8d,0x728c83,0xc7b99b,0x778a93][(ad+i)%4],FX.fabric)
    }else if(sh.sign==='workshop'){
      keyBlanks(x,1.83,3.346,width*.87,sh.seed)
    }else if(variant==='hardware'||variant==='repair'){
      for(let i=0;i<5;i++){
        const X=x+(i-2)*width/6
        panel(X,1.60,3.346,.035,.55,M.iron,0x424f49)
        panel(X,1.36,3.348,.13,.055,M.iron,0xa0a391)
      }
    }else{
      for(let i=0;i<3;i++)panel(x+(i-1)*width/3,1.56,3.346,width*.23,.39,M.paint,
        [0x697f79,0x9d806f,0xb5ad93][(ad+i)%3])
    }
  }
  box(x,.77,3.405,width,.045,.14,0x8d7963,M.wood)
  box(x,1.20,3.405,width,.045,.14,0x8d7963,M.wood)
  const colors=variant==='produce'?[0x79904b,0xaf5840,0xc68a42]:
    variant==='food'?[0xd1c19b,0xac7650,0x859b80]:
    variant==='electronics'||variant==='photo'||variant==='arcade'?[0x3d4b49,0x6d746b,0x8b6c4d]:
    variant==='repair'||variant==='hardware'?[0x777b6f,0x9a8b70,0x554e43]:
    variant==='tailor'||variant==='laundry'?[0x8c7976,0x667f78,0xb4a98d]:
    [0x98685a,0x647c79,0xc4b58e]
  const n=width>.7?3:2, item=width/n*.76
  for(let i=0;i<n;i++){
    const X=x+(i+.5-n/2)*width/n, h=.22+.045*((ad+i)%3)
    const color=colors[(i+ad)%colors.length]
    if(variant==='food'||variant==='clinic'){
      // Reuse the tin / jar rhythm of the authored food counter.
      const r=Math.min(.055,item*.34)
      column(X,.795,3.41,r,h,color,M.paint,6)
      column(X,.795+h,3.41,r*.92,.028,0xc5b99c,M.iron,6)
      panel(X,.795+h*.55,3.467,item*.5,.07,M.plain,0xdfd4b7,FX.paper)
    }else if(variant==='electronics'||variant==='photo'||variant==='arcade'){
      // Small radio / camera cases with a glass dial and metal switches.
      box(X,.795+h*.42,3.41,item,h*.84,.11,color,M.paint)
      panel(X,.795+h*.49,3.468,item*.68,h*.32,M.plain,0x9da99c,FX.glass)
      box(X+item*.28,.795+h*.22,3.47,.025,.025,.018,0xd1c9ae,M.iron)
    }else if(variant==='tailor'||variant==='laundry'){
      // Folded fabric lengths and a hanging colour swatch.
      for(let j=0;j<3;j++)box(X,.82+j*.07,3.41,item,.065,.11,colors[(i+j)%3],M.plain,FX.fabric)
      panel(X,1.22,3.47,item*.7,.35,M.plain,color,FX.fabric)
    }else if(variant==='books'){
      // Several thin book spines, rather than a row of generic cartons.
      for(let j=0;j<3;j++)box(X+(j-1)*item*.29,.795+h/2,3.41,item*.24,h,.11,colors[(i+j)%3],M.plain,FX.paper)
    }else if(variant==='produce'){
      box(X,.795+h*.4,3.41,item,h*.8,.11,0x86684b,M.wood)
      for(let j=0;j<3;j++)panel(X+(j-1)*item*.25,.795+h*.8,3.471,
        Math.min(.08,item*.20),.07,M.plain,colors[(i+j)%3],FX.foliage)
    }else{
      box(X,.795+h/2,3.41,item,h,.11,color,M.plain,FX.paper)
      panel(X,.795+h*.56,3.468,item*.64,h*.26,M.plain,0xdfd4b7,FX.paper)
    }
  }
  if(variant==='food'||variant==='hardware')
    panel(x,1.53,3.352,Math.min(width,.72),.38,'offer'+sh.style,0xe6d8b9,FX.paper)
  else if(variant==='produce')panel(x,2.13,3.352,.28,.14,'price'+ad%3,0xe6d8b9,FX.paper)
}

// Add joinery and trade-specific wares to highStreet's existing counter;
// its original collider remains the physical footprint of these details.
function keyBlanks(x,y,z,width,seed){
  const metal=[0xc2b896,0xa3a897,0xd1c8a7]
  for(let row=0;row<2;row++)for(let i=0;i<5;i++){
    const X=x+(i-2)*width/5,Y=y-row*.27
    const r=.030,h=.09+.018*((seed+i+row*2)%4),c=metal[(seed+i+row)%metal.length]
    // Dark peg, octagonal bow and a small dark keyhole, followed by a
    // short stem; only a few blanks get visible teeth.
    panel(X,Y+.048,z,.035,.024,M.iron,0x515c54)
    quad([X-r,Y-.017,z+.003],[X+r,Y-.017,z+.003],[X+.017,Y+r,z+.003],[X-.017,Y+r,z+.003],c,M.iron)
    quad([X-.017,Y-r,z+.003],[X+.017,Y-r,z+.003],[X+r,Y-.017,z+.003],[X-r,Y-.017,z+.003],c,M.iron)
    if((i+row)%4!==0)panel(X,Y,z+.004,.016,.016,M.iron,0x62665b)
    panel(X,Y-r-h*.5,z+.003,.025,h,M.iron,c)
    if((i+row)%3===0)panel(X+.020,Y-r-h*.80,z+.004,.045,.018,M.iron,c)
  }
}

function shopCounterCraft(sh){
  const {centre}=shopLayout({...sh,family:sh.family%5})
  const side=centre>0?-1:1, x=side*(sh.width/2-1.25)
  if(sh.sign==='workshop'){
    // The shared repair counter normally carries tyre rings. A shallow key
    // board in front of it turns this particular shop into a cobbler/locksmith.
    const boardZ=4.29
    box(x,1.38,boardZ,1.19,.78,.07,0x8c8069,M.wood)
    keyBlanks(x,1.68,boardZ+.038,1.02,sh.seed)
    box(x,.83,4.305,1.24,.07,.10,0xb3a489,M.wood)
  }else if(sh.variant==='electronics'||sh.variant==='photo'){
    // Existing cases span y=1.07..1.53 and z=3.805..4.235; their
    // counter top is y=1.06. Small feet bridge that actual 1 cm gap.
    for(let i=0;i<2;i++){
      const X=x+(i-.5)*.64
      for(const s of [-1,1])box(X+s*.19,1.065,4.16,.065,.01,.10,0x484b44,M.iron)
      // Surround the existing glass panel without covering it; a narrow
      // side strip carries a small octagonal dial and vent slots.
      for(const s of [-1,1])panel(X+s*.229,1.30,4.247,.022,.33,M.iron,0x3e4540)
      for(const s of [-1,1])panel(X,1.30+s*.16,4.247,.44,.022,M.iron,0x3e4540)
      const dx=X+.259,dy=1.23,r=.022,dz=4.239
      quad([dx-r,dy-.013,dz],[dx+r,dy-.013,dz],[dx+.013,dy+r,dz],[dx-.013,dy+r,dz],0xc1b99f,M.iron)
      quad([dx-.013,dy-r,dz],[dx+.013,dy-r,dz],[dx+r,dy-.013,dz],[dx-r,dy-.013,dz],0xc1b99f,M.iron)
      panel(dx,dy,dz+.002,.012,.012,M.iron,0x62665b)
      for(let k=0;k<3;k++)panel(dx,1.32+k*.025,dz,.040,.008,M.iron,0x9a9e8e)
    }
    const face=4.35
    panel(x,.50,face+.002,1.05,.66,M.wood,0x77634f)
    for(const s of [-1,1])box(x+s*.57,.51,face+.005,.04,.92,.02,0x6a5848,M.wood)
    box(x,.72,face+.005,1.19,.045,.02,0x6a5848,M.wood)
    for(const s of [-1,1])panel(x+s*.24,.50,face+.016,.08,.035,M.iron,0xb8ad91)
  }else if(sh.variant==='arcade'){
    // The existing cabinet is an arcade machine, not a second TV shop.
    panel(x,1.515,4.423,.98,.07,'video',0xd7c5a0,FX.neon,.35)
    for(const s of [-1,1]){
      box(x+s*.60,.70,4.38,.035,1.20,.02,0x8f695e,M.paint)
      box(x+s*.52,1.25,4.425,.035,.60,.02,0x8f695e,M.paint)
    }
  }else if(sh.variant==='clinic'){
    box(x,.49,4.333,1.05,.86,.045,0xe1dac4,M.paint)
    for(const s of [-1,1])box(x+s*.48,.49,4.36,.035,.78,.025,0x89998b,M.iron)
    box(x,.83,4.36,1.00,.035,.025,0x89998b,M.iron)
    for(const s of [-1,1])box(x+s*.07,.48,4.37,.035,.11,.025,0x788b7e,M.iron)
  }else if(sh.variant==='repair'||sh.variant==='hardware'){
    const face=sh.variant==='repair'?4.31:4.34
    panel(x,.47,face+.002,1.04,.65,M.wood,0x82715a)
    for(const s of [-1,1])box(x+s*.54,.47,face+.005,.045,.78,.02,0x61584b,M.wood)
    box(x,.69,face+.005,1.11,.05,.02,0x61584b,M.wood)
    for(const s of [-1,1])box(x+s*.24,.50,face+.016,.10,.035,.02,0xb4aa91,M.iron)
  }
}

// Fit a shallow trade-specific return along the inside wall. It is visible
// through the open door, unlike stock placed against the deep rear wall. The
// joinery is visual only, close to the existing wall, and never crosses the
// entrance or adds lights/colliders. The grocery uses Dongfeng's authored
// stock strips; other trades get their own much cheaper silhouettes.
function shopInteriorReturn(sh){
  const variant=sh.variant
  if(variant==='shutter')return
  if(variant==='hardware'||variant==='repair'){
    // Behind highStreet's existing tools, above its rear workbench. The
    // lighter enamel tool board makes the trade legible through the door.
    panel(0,1.55,-3.215,Math.min(sh.width-1,3.5),1.45,M.paint,0xb0b4a1,FX.shop,.12)
  }
  const side=(sh.seed&1)?1:-1, wall=side*(sh.width*.5-.24)
  local(wall,0,.35,-side*Math.PI/2,()=>{
    const width=2.45
    box(0,.43,.13,width,.86,.26,0x667568,M.paint)
    box(0,.89,.14,width+.08,.07,.29,0x9e9075,M.wood)
    if(variant==='food'){
      stockShelves(0,1.62,.04,width,1.36,4+(sh.seed>>>3)%3,0xe3d6ba,.12)
      for(const y of [.95,1.64,2.31])box(0,y,.12,width,.055,.24,0x697269,M.wood)
    }else if(variant==='produce'){
      for(let row=0;row<2;row++){
        const y=1.05+row*.49
        box(0,y,.12,width,.055,.24,0x70644e,M.wood)
        for(let i=0;i<4;i++){
          const X=(i-1.5)*.52
          panel(X,y+.14,.225,.43,.24,M.wood,0x8b7151)
          for(let j=0;j<2;j++)panel(X+(j-.5)*.16,y+.29,.228,.14,.08,M.plain,
            [0x6d8950,0xb15d43,0xc29d5d][(sh.seed+i+row+j)%3],FX.foliage)
        }
      }
    }else if(variant==='tailor'||variant==='laundry'){
      box(0,2.19,.12,width,.045,.20,0x6f7569,M.iron)
      for(let i=0;i<6;i++){
        const x=(i-2.5)*.35,h=.65+.09*((sh.seed+i)%3)
        panel(x,1.78-h*.5,.14,.28,h,M.plain,[0xa68d82,0x6f8981,0xb8aa90,0x7f858d][(sh.seed+i)%4],FX.fabric)
      }
    }else if(variant==='books'){
      for(let row=0;row<3;row++){
        const y=1.01+row*.42
        box(0,y,.10,width,.045,.20,0x81725c,M.wood)
        for(let i=0;i<9;i++){
          const x=(i-4)*.24,h=.24+.035*((sh.seed+i+row)%3)
          panel(x,y+.03+h*.5,.175,.19,h,M.plain,[0x9a6454,0x778579,0xb2a586,0x6e7d85][(i+row+sh.seed)%4],FX.paper)
        }
      }
    }else{
      // Repair, electronics, pharmacy and barber shops retain their own
      // counter display; a framed notice and two ledges complete the room.
      panel(0,1.63,.035,1.8,.95,M.paint,0x8b9181,FX.shop,.10)
      for(const y of [1.15,2.10])box(0,y,.11,width,.055,.20,0x746e5b,M.wood)
      panel(0,1.62,.041,.65,.48,'offer'+sh.style,0xd9ccb0,FX.paper)
    }
  })
}

// This is intentionally geometry only: no collision or support changes, and
// the compiler never calls it for proxy tiles.
export function emitStoreLifeDetails(comp,spec){
  if(spec.kind==='civicShop'){
    const variant=spec.variant??0,ad=(spec.propSeed>>>3)%6
    for(const s of [-1,1]){
      panel(s*10.35,1.56,3.666,.48,.68,'ad'+((ad+(s>0?1:0))%6),0xd8cdb3,FX.paper)
      panel(s*10.35,2.18,3.667,.32,.34,'flyer'+((ad+3)%6),0xbfc4ae,FX.paper)
      if(variant!==0){
        const x=s*8.64, colors=variant===2?[0x905b4b,0x6f7f7c,0xb29f76]:[0x9f7150,0x68877b,0xc6aa77]
        box(x,.69,3.68,1.25,.06,.18,0x806b52,M.wood)
        for(let i=0;i<4;i++){
          const X=x+(i-1.5)*.27,h=.28+.06*((ad+i)%3)
          box(X,.72+h/2,3.69,.19,h,.12,colors[(i+ad)%3],M.plain,FX.paper)
          panel(X,.72+h*.55,3.755,.13,.09,M.plain,0xe4d8ba,FX.paper)
        }
      }
    }
    return
  }
  const {layouts,isMarket}=commerceShopLayouts(comp,spec)
  for(const {sh,sx,sz,syaw} of layouts)local(sx,0,sz,syaw,()=>{
    shopLife(sh);shopInteriorReturn(sh);shopCounterCraft(sh)
    if((sh.variant==='food'||sh.variant==='produce'||sh.sign==='civicGoods')&&((sh.seed>>>5)&3)===0)
      emitShopPacketStrips({...shopLayout({...sh,family:sh.family%5}),seed:sh.seed})
  })
  if(isMarket){
    const ad=(spec.stallSeed>>>4)%6
    for(const s of [-1,1]){
      const x=s*2.35
      panel(x,1.65,7.773,.29,.48,'ad'+((ad+(s>0?1:0))%6),0xd8c8a6,FX.paper)
      panel(x,2.2,7.774,.24,.32,'flyer'+((ad+3)%6),0xc8b99e,FX.paper)
    }
  }
}

// The exposed end of the first street-facing wing addresses the other
// pavement as well. Reuse its own shop name and authored paper graphics on
// the masonry end wall; nothing projects into either shop's doorway.
export function emitCornerShopWrap(comp,layouts){
  const side=comp.corner.side,primary=layouts.filter(l=>!l.cornerWing)
  const edge=side>0?primary.at(-1):primary[0], sh=edge.sh
  const ad=Math.floor(property(componentKey(sh.seed,'corner bills'),'variant')(0,6))
  local(edge.sx+side*(sh.width/2-.052),0,edge.sz+.7,side*Math.PI/2,()=>{
    box(0,2.18,-.015,3.65,.72,.06,0x625f51,M.wood)
    // The main name and blade already identify the shop. The side has a
    // modest direction plaque and a local notice, rather than a third large
    // copy of the same name. Goods shops can carry a period advertisement.
    panel(-1.20,2.18,.02,.87,.25,sh.sign,0xeee2c3,FX.paper)
    const noticeBoard=(sh.variant==='food'||sh.variant==='produce'||sh.sign==='civicGoods')?'ad'+ad:'notice'
    panel(.46,2.18,.021,1.85,.55,noticeBoard,0xe1d4bb,FX.paper)
    const notice=(sh.variant==='food'||sh.variant==='hardware')?'offer'+sh.style:'ad'+ad
    panel(-1.14,1.22,.025,.64,.78,notice,0xe2d4b5,FX.paper)
    // A shallow framed showcase and its own little hood give the return
    // elevation depth instead of leaving the shop graphics pasted on brick.
    box(.62,1.28,.055,1.42,1.05,.11,0x4e6158,M.wood)
    if(sh.variant==='food')
      panel(.62,1.28,.116,1.25,.88,'shelf',0xd1c5aa,FX.shop,.42)
    else panel(.62,1.28,.116,1.25,.88,M.paint,0x9ba295)
    panel(.62,1.28,.122,.045,.88,M.paint,0x4e6158)
    const hood=(sh.variant==='food'||sh.variant==='produce'||sh.variant==='hardware'||sh.variant==='repair')&&((sh.seed>>>0)%3===0)
    if(hood)emitCornerHatchHood(sh.seed)
    else quad([-.16,1.87,.04],[1.40,1.87,.04],[1.40,1.76,.19],[-.16,1.76,.19],0x66766d,M.paint,FX.canvas)
    box(.62,.79,.10,1.48,.07,.25,0x806b52,M.wood)
    panel(1.55,1.63,.029,.32,.46,'flyer'+ad,0xddd0b2,FX.paper)
    panel(1.55,1.06,.03,.26,.34,'ad'+((ad+2)%6),0xd0bfa1,FX.paper)
    // Small wall-mounted rack and printed goods sit above the plinth; the
    // walking surface and collision remain exactly as in the ground shop.
    for(let i=0;i<4;i++){
      const X=.62+(i-1.5)*.28,h=.22+.04*((ad+i)%3)
      box(X,.82+h/2,.15,.18,h,.11,[0x9d604b,0x71877a,0xc4aa79][(ad+i)%3],M.plain,FX.paper)
      panel(X,.82+h*.5,.21,.12,.07,M.plain,0xeadcb9,FX.paper)
    }
  })
}

export function emitCommerceCompound(lx,lz,comp,spec,yawDisplay,proxy){
  local(lx,comp.padY,lz,yawDisplay,()=>{
    if(spec.kind==='civicShop'){
      retainingFoundation(comp.w??23.2,comp.d??14.8,proxy)
      local(0,0,civicShopZ,0,()=>{
        civicShop({variant:spec.variant},proxy)
        // Weathered dark tar-gravel roof membrane ABOVE civicShop's 7.15 m parapet box + raised parapet border & bulkheads!
        flat(0,7.16,0,21.2,9.2,0x5a5852,M.stone)
        for(const s of [-1,1])box(0,7.28,s*4.68,21.6,0.24,0.24,0x8a877d,M.stone)
        for(const s of [-1,1])box(s*10.68,7.28,0,0.24,0.24,9.6,0x8a877d,M.stone)
        box(-6.8,7.96,-2.2,3.8,1.6,3.0,0x9b978c,M.plaster,FX.wall)
        box(-6.8,8.84,-2.2,4.1,0.16,3.3,0x76736b,M.stone)
        box(5.6,7.64,-2.4,2.4,0.95,1.8,0x7c7a72,M.stone)
      })
      if(!proxy){
        lod(1,()=>emitStoreLifeDetails(comp,spec))
        seeded(spec.propSeed,()=>{
          bicycle(-7.8,5.4,0.22,0x2b4a43,spec.propSeed^1)
          bicycle(-6.6,5.6,-0.15,0x453e36,spec.propSeed^2)
          bench(6.8,5.5,0)
          notice(9.2,4.8,-0.2)
          pot(-3.8,0,4.8,0.34)
          pot(3.8,0,4.8,0.34)
        })
      }
      return
    }

    // Commerce shops face the pavement, with small depth and yaw changes.
    // Market shops sit behind the arch and leave a central aisle between stalls.
    const {totalW,isMarket,layouts}=commerceShopLayouts(comp,spec)
    const shared=shadeRun(comp,layouts,spec.shadeRun)
    const chosen=shared?new Set([spec.shadeRun.start,spec.shadeRun.start+1]):new Set()
    const upper=openBlockLayouts(comp,spec,layouts)
    const rear=rearBuildings(comp)
    const padW=Math.max(comp.w??19.8,totalW+0.5), padD=comp.d??16.4
    const run=forecourtRun(comp)
    local(0,0,-run/2,0,()=>retainingFoundation(comp.w??19.8,padD-run,proxy))

    if(proxy){
      for(const {sh,i,sx,sz,syaw} of layouts)local(sx,0,sz,syaw,()=>distantShop(sh,isMarket,chosen.has(i)))
      emitShadeRun(shared,true)
      for(const section of upper)emitOpenBlockUpper(section,true)
      if(isMarket){
        flat(0,.092,.464,totalW,1.248,0x9e9b8d,M.floor)
        marketArch(spec.plateId)
      }else{
        // Rear pitched-roof cottage annex & brick store (z=-5.26 matches rotated brickStores's local z=-0.14 exactly!)
        emitRearAlleyAnnex(rear,spec.family,true)
        if(!comp.corner)box(rear.storeX,1.14,-5.26,8.62,2.28,3.88,0x9b6e58,M.redbrick,FX.wall)
      }
      return
    }

    for(const {sh,i,sx,sz,syaw} of layouts){
      local(sx,0,sz,syaw,()=>{
        seeded(sh.seed,()=>highStreet({
          width:sh.width,levels:sh.levels,style:sh.style,sign:sh.sign,variant:sh.variant,family:sh.family%5,seed:sh.seed,lightingSeed:sh.seed,omitAwning:chosen.has(i),
        }))
        // Exact walkable support for highStreet()'s 0.092 m recessed storefront threshold (opening = width - 1.22)!
        ground(0,0.092,3.064,sh.width-1.22,1.248)
      })
    }
    emitShadeRun(shared,false)
    for(const section of upper)emitOpenBlockUpper(section,false)
    lod(1,()=>{
      emitStoreLifeDetails(comp,spec)
      if(comp.corner)emitCornerShopWrap(comp,layouts)
    })

    // L15 Forecourt, Market Life & Layered Rear Back-Alley Annexes!
    if(isMarket){
      for(const s of [-1,1]){
        box(s*2.35,1.8,7.6,0.34,3.6,0.34,0x8f3f2d,M.redbrick)
        solid(s*2.35,1.8,7.6,0.38,3.6,0.38)
      }
      marketArch(spec.plateId)
      const flip=(spec.stallSeed&1)?1:-1
      local(-4.8,0,4.2,0.06*flip,()=>seeded(spec.stallSeed^0x11,()=>marketTent({style:(spec.stallSeed>>>1)&1})))
      local(4.8,0,4.2,-0.08*flip,()=>seeded(spec.stallSeed^0x22,()=>marketStall({style:(spec.stallSeed>>>2)%3})))
      if(spec.hasTrike)local(7.8,0,5.6,-0.35*flip,()=>seeded(spec.stallSeed^0x33,()=>deliveryTrike({style:spec.trikeStyle,cab:spec.trikeCab})))
    }else if(comp.corner){
      emitRearAlleyAnnex(rear,spec.family,false)
    }else{
      // Rear old-town annex (pitched-roof brick cottage + brickStores + hanging laundry) facing the rear stone alley!
      // Park bicycle in the open 2.0 m rear service yard (z=-2.3) & iceCart at outer left pier so NO front display or doorway is ever touched!
      emitRearAlleyAnnex(rear,spec.family,false)
      local(rear.storeX,0,-5.4,Math.PI,()=>seeded(spec.stallSeed^0x72,()=>brickStores()))
      seeded(spec.stallSeed^0x66,()=>{
        if(spec.hasIceCart)local(-padW*0.5+0.95,0,7.55,0,()=>{iceCart();emitDongfengCartFittings()})
        bicycle(rear.passageX,-2.95,Math.PI*0.5,0x2b4d46,spec.stallSeed^1)
        // The line is supported above the service-yard paving, clear of the
        // store doors on the opposite side and the passage between buildings.
        local(rear.storeX,0,-2.6,0.08,()=>{
          for(const x of [-1.6,1.6])box(x,1.125,0,0.07,2.25,0.07,0x58625b,M.iron)
          laundry(0,2.25,0,3.2)
        })
      })
    }
  })
}
