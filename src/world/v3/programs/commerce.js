// Phase 3 Commercial Street, Open Market & Civic Shop Emitters (L08..L15).
// Drives authentic highStreet() shops, striped tarpaulin marketTent/marketStall + bazaar enamel archway,
// civicShop() (邮电局 / 供销合作社 / 新华书店), deliveryTrike(), iceCart(), and bicycles!
import {local,seeded,box,flat,panel,quad,triangle,solid,ground,M,FX} from '../../geometry.js'
import {highStreet,shopLayout,shopSilhouette} from '../../districts/highstreet.js'
import {componentKey,householdKey,property} from '../../household.js'
import {civicShop} from '../../districts/civic.js'
import {marketStall,marketTent,deliveryTrike} from '../../districts/street-furniture.js'
import {brickStores} from '../../districts/outbuildings.js'
import {iceCart} from '../../details/streetlife.js'
import {bench,bicycle,notice,pot,laundry} from '../../props.js'
import {emitTerracePlinth} from './estate.js'

// The rear alley has a three-bay brick store and an old pitched-roof
// workshop. Keep a metre-wide slot between them for bikes and deliveries.
export function rearBuildings(comp){
  const half=(comp.w??19.8)/2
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
  const shopBaseZ=isMarket?-2.6:2.2
  const out=[]
  let curX=-totalW*0.5
  for(let i=0;i<shops.length;i++){
    const sh=shops[i], sx=curX+sh.width*0.5
    const sz=shopBaseZ+(isMarket?0:(sh.dz??0)), syaw=isMarket?0:(sh.dyaw??0)
    out.push({sh,i,sx,sz,syaw,w:sh.width})
    curX+=sh.width+gap
  }
  return {totalW,isMarket,layouts:out}
}

// The compiler already draws the shop's collision solids, including both
// display counters. Leave the door open between them in the far mesh too.
// Omit faces buried inside the adjoining market masonry. Visible sides and
// roof outlines remain identical; collision is supplied by the full emitter.
function marketProxyBox(x,y,z,w,h,d,col,mat,fx=0,{top=true,bottom=true,back=true}={}){
  const a=x-w/2,b=x+w/2,c=y-h/2,e=y+h/2,f=z-d/2,g=z+d/2
  quad([a,c,g],[b,c,g],[b,e,g],[a,e,g],col,mat,fx)
  if(back)quad([b,c,f],[a,c,f],[a,e,f],[b,e,f],col,mat,fx)
  quad([b,c,g],[b,c,f],[b,e,f],[b,e,g],col,mat,fx)
  quad([a,c,f],[a,c,g],[a,e,g],[a,e,f],col,mat,fx)
  if(top)quad([a,e,g],[b,e,g],[b,e,f],[a,e,f],col,mat,fx)
  if(bottom)quad([a,c,f],[b,c,f],[b,c,g],[a,c,g],col,mat,fx)
}

function distantShop(sh,market=false){
  const {width,seed,levels,variant}=sh
  const {wall,mat,paint,opening,centre,door}=shopLayout({...sh,family:sh.family%5})
  const {eave,pitch,bays,span,kitchen,hasBay,ridge,parapet,shed}=shopSilhouette(sh)
  const top=eave+.174
  if(market){
    marketProxyBox(0,(2.78+eave)*.5,0,width-.16,eave-2.78,7,wall,mat,FX.wall,{top:false,bottom:false})
    marketProxyBox(0,eave+.087,.064,width,.174,7.408,0xa39d8d,M.plaster,0,{bottom:false})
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
  const a=width/2-.36,rigid=variant==='repair'||variant==='arcade'
  const reach=rigid?4.52:4.86,edge=rigid?2.95:2.46
  quad([-a,edge,reach],[a,edge,reach],[a,2.95,3.5],[-a,2.95,3.5],rigid?0x58686a:paint,M.paint,FX.canvas)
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
        if(market)marketProxyBox(x,y-.36,3.9,span-.7,2.44,.82,wall,mat,FX.wall,{back:false})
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

export function emitCommerceCompound(lx,lz,comp,spec,yawDisplay,proxy){
  local(lx,comp.padY,lz,yawDisplay,()=>{
    if(spec.kind==='civicShop'){
      emitTerracePlinth(23.2,14.8,0x8b877e,proxy,0)
      local(0,0,-1.2,0,()=>{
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
    const rear=rearBuildings(comp)
    const padW=Math.max(comp.w??19.8,totalW+0.5), padD=comp.d??16.4
    // Corner shops back directly onto the adjoining block's courtyard.
    // Finish the stone at the rear lot line while keeping the front step.
    const crossShop=!isMarket&&typeof comp.frontage==='string'
    emitTerracePlinth(padW,padD,0x858279,proxy,0,crossShop?0:.15)

    if(proxy){
      for(const {sh,sx,sz,syaw} of layouts)local(sx,0,sz,syaw,()=>distantShop(sh,isMarket))
      if(isMarket){
        flat(0,.092,.464,totalW,1.248,0x9e9b8d,M.floor)
        marketArch(spec.plateId)
      }else{
        // Rear pitched-roof cottage annex & brick store (z=-5.26 matches rotated brickStores's local z=-0.14 exactly!)
        emitRearAlleyAnnex(rear,spec.family,true)
        box(rear.storeX,1.14,-5.26,8.62,2.28,3.88,0x9b6e58,M.redbrick,FX.wall)
      }
      return
    }

    for(const {sh,sx,sz,syaw} of layouts){
      local(sx,0,sz,syaw,()=>{
        seeded(sh.seed,()=>highStreet({
          width:sh.width,levels:sh.levels,style:sh.style,sign:sh.sign,variant:sh.variant,family:sh.family%5,seed:sh.seed,
        }))
        // Exact walkable support for highStreet()'s 0.092 m recessed storefront threshold (opening = width - 1.22)!
        ground(0,0.092,3.064,sh.width-1.22,1.248)
      })
    }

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
    }else{
      // Rear old-town annex (pitched-roof brick cottage + brickStores + hanging laundry) facing the rear stone alley!
      // Park bicycle in the open 2.0 m rear service yard (z=-2.3) & iceCart at outer left pier so NO front display or doorway is ever touched!
      emitRearAlleyAnnex(rear,spec.family,false)
      local(rear.storeX,0,-5.4,Math.PI,()=>seeded(spec.stallSeed^0x72,()=>brickStores()))
      seeded(spec.stallSeed^0x66,()=>{
        if(spec.hasIceCart)local(-padW*0.5+0.95,0,7.55,0,()=>iceCart())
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
