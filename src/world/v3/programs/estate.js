// Phase 3 Residential Estate Compound Emitter (L08..L15 — Dongfeng-Grade Courtyard Living!).
// Actively consumes ALL 15 seed levels: 6 distinct cohorts, 4 distinct courtyard layouts,
// and per-unit wings/floors/units/fixtures/details (mutating any leaf visibly updates ONLY that bay!).
import {local,seeded,rand,pick,vary,box,flat,panel,quad,triangle,ground,solid,column,rod,tube,wire,hangingFabric,bladeLeaf,light,lod,M,FX} from '../../geometry.js'
import {estateIdentity,balconyBay} from '../../architecture.js'
import {component,componentKey,householdKey,property} from '../../household.js'
import {house,houseFinish} from '../../districts/houses.js'
import {estateGate,yardScene} from '../../districts/estate-life.js'
import {bikeShed,washStand} from '../../districts/outbuildings.js'
import {pingPongTable} from '../../districts/park.js'
import {awning,bench,bicycle,notice,laundry,pot,tuft} from '../../props.js'
import {emitOrganicTree} from '../streetlife.js'
import {COURT_LANE} from './spec.js'
import {toQ,fromQ} from '../frame.js'

// Grounded terrace plinth with walkable ground() support + 2-step front entrance apron (0 mm foot sinking!).
export function emitTerracePlinth(w,d,col=0x87837a,proxy=false,entryX=0,rearRim=.15){
  const centreZ=(.15-rearRim)/2, depth=d+(.15+rearRim)
  box(0,-0.75,centreZ,w+0.3,1.5,depth,0x736f65,M.stone)
  flat(0,0.004,0,w,d,col,M.stone,FX.wet)
  // Two-step concrete entry apron on front (+Z) edge bridging cleanly down to sloped sidewalk/ground.
  const aw=Math.min(5.2,w*0.35), zF=d*0.5
  box(entryX,-0.22,zF+0.42,aw,0.28,0.84,0x8d897e,M.stone)
  box(entryX,-0.38,zF+0.88,aw+0.4,0.28,0.52,0x837f75,M.stone)
  if(!proxy){
    ground(0,0,centreZ,w+0.3,depth)
    ground(0,0.004,0,w,d)
    ground(entryX,-0.08,zF+0.42,aw,0.84)
    ground(entryX,-0.24,zF+0.88,aw+0.4,0.52)
  }
}

// Air conditioners were an uncommon household upgrade in these blocks.
function cooledHouseholds(building){
  const cooling=componentKey(building.seed,'residential cooling')
  const roll=property(cooling,'adoption')()
  if(roll>=.24)return new Set()
  const stair=(building.slots-1)/2
  const occupied=building.wings[0].floors.slice(1).flatMap(({floor})=>
    building.wings.flatMap(wing=>wing.floors[floor].units)
      .filter((unit,bay)=>bay!==stair&&unit.occupied&&unit.fixtures.some(fixture=>fixture.role==='ac'&&fixture.present)))
  const offset=Math.floor(property(cooling,'households')(0,occupied.length))
  const count=Math.min(roll<.08?2:1,occupied.length)
  return new Set(Array.from({length:count},(_,i)=>occupied[(offset+i)%occupied.length].id))
}

// Actively render per-unit L11..L15 household details on the front facade directly from spec.building.wings!
// Guarantees mutating ANY unit's curtain, AC, rack, grille, wear, or prop visibly changes ONLY that unit's geometry!
function emitUnitInheritanceDetails(building,slabX,slabZ,side){
  const {slots,levels,depth,wings}=building
  const pitch=3.6, frontZ=.04
  const midBay=Math.floor((slots-1)/2)
  local(slabX,0,slabZ+side*depth*.5,side>0?0:Math.PI,()=>{
    for(let floor=0;floor<levels;floor++){
      const wy=floor*3.05+1.55
      const units=wings.flatMap(wing=>wing.floors[floor].units)
      for(let bayIdx=0;bayIdx<slots;bayIdx++){
        // Preserve the open ground-floor lobby passage (house() gap=3.55 m centered on midBay)!
        if(floor===0&&bayIdx===midBay)continue
        const u=units[side===1?bayIdx:slots-1-bayIdx]
        const wx=(bayIdx-midBay)*pitch
        // Curtain / occupancy tint inset panel driven directly by L13 u.curtain & u.occupied!
        const cTint=u.occupied?(0x889990+((u.curtain*0x070503)&0x2f2f2f)):0x3c4340
        panel(wx,wy,frontZ+0.015,0.42,0.56,'curtain'+(u.curtain%9),cTint,FX.glass,u.occupied&&floor===0?0.35:0)
        for(const fx of u.fixtures){
          if(!fx.present)continue
          const dWear=fx.details.find(d=>d.role==='wear')?.v??0.5
          const dProp=fx.details.find(d=>d.role==='prop')?.v??0.5
          if(fx.role==='rack'&&floor>=1){
            // Per-unit drying rack / hanging cloth driven directly by L14 rack + L15 prop color!
            box(wx,wy+0.64,frontZ+0.34,1.35,0.03,0.03,0x555952,M.iron)
            const clothCol=[0xc8d2d0,0xd6c7a8,0x8c3c36,0x48627a][Math.floor(dProp*4)%4]
            panel(wx+(dProp-0.5)*0.4,wy+0.26,frontZ+0.35,0.48,0.68,M.plain,clothCol)
          }else if(fx.role==='grille'&&floor===0){
            // Per-unit ground-floor iron security bars!
            box(wx,wy,frontZ+0.12,1.52,0.035,0.035,0x4c544e,M.iron)
            box(wx,wy-0.48,frontZ+0.12,1.52,0.035,0.035,0x4c544e,M.iron)
          }else if(fx.role==='casement'){
            // L15 windowsill clay pot & weathered plaster stain driven by detail nodes!
            if(dProp>0.42)box(wx-0.52,wy-0.70,frontZ+0.12,0.18,0.16,0.18,0x9d6448,M.plaster)
            if(dWear>0.55)panel(wx+0.48,wy-0.82,frontZ+0.008,0.36,0.22,M.moss,0x6e715b)
          }
        }
      }
    }
  })
}

const COURT_FLOOR=.012, COURT_FOUNDATION=-2.35, PASSAGE=3.55

function courtyardCenter(lx,lz,yaw,{su=0,sv=0,faceU=0,faceV=1}){
  // Streaming anchors each pad at its snapped survey centre. Restore the
  // surveyed centre in the same frame for meshes and physics, so neighbouring
  // pads share the original rectangular joins at any angle.
  const du=su-fromQ(toQ(su)), dv=sv-fromQ(toQ(sv))
  const x=faceV*du-faceU*dv, z=faceU*du+faceV*dv
  const c=Math.cos(yaw), s=Math.sin(yaw)
  return [lx+c*x+s*z,lz+c*z-s*x]
}

function courtBlock(proxy,x,y,z,w,h,d,color,mat,fx=0){
  box(x,y,z,w,h,d,color,mat,fx)
  if(!proxy)solid(x,y,z,w,h,d)
}

function courtyardGate(z,identity,plate,proxy){
  const pier=identity.material===M.brick?0x898d83:0x9a795f
  for(const x of [-2.17,2.17]){
    courtBlock(proxy,x,1.48,z,.66,2.96,.68,pier,M.brick,FX.wall)
    courtBlock(proxy,x,.17,z,.75,.34,.74,0x79796e,M.stone)
    if(!proxy){
      box(x,2.93,z,.79,.15,.79,0x99988c,M.stone)
      // Hang the lamp from the lintel, clear of the solid pier below it.
      const lampX=x-Math.sign(x)*.68
      box(lampX,2.96,z,.38,.17,.36,0xffe4af,M.paint,FX.lamp,2)
      light(lampX,2.82,z,.88)
      panel(x,1.63,z+.343,.26,.42,'notice',0xd7c6a2)
    }
  }
  const truss=identity.gate===1
  const color=truss?0x4f5c51:identity.entry
  box(0,3.46,z,4.64,.83,truss?.19:.43,color,truss?M.iron:M.stone)
  if(!proxy)box(0,3.46,z+.19,3.43,.86,.10,0x775c42,M.wood)
  panel(0,3.46,z+.242,3.3,.8,plate)
  if(!truss){
    if(!proxy)box(0,3.92,z,4.91,.12,.63,0x827d70,M.stone)
    if(identity.roof)for(const s of [-1,1]){
      const edge=z+s*.34
      quad([-s*2.47,3.98,edge],[s*2.47,3.98,edge],[s*2.47,4.30,z],[-s*2.47,4.30,z],0x7b5747,M.roof)
    }
  }
}

function courtyardBoundary(court,bounds,spec,identity,proxy){
  const {left,right,rear,front}=bounds
  const {plate}=spec.props.gate
  const brick=identity.type===2||identity.type===3
  const mat=brick?M.brick:M.redbrick, color=brick?0x888a80:0x92735e
  const wallH=identity.wallStyle===1?1.78:1.62
  const wall=(start,end,z)=>{
    const w=end-start
    if(w<.01)return
    const x=(start+end)/2
    courtBlock(proxy,x,wallH/2,z,w,wallH,.24,color,mat,FX.wall)
    if(!proxy){
      box(x,wallH+.045,z,w,.09,.32,0x8a897e,M.stone)
      box(x,.19,z,w,.36,.255,identity.base,M.brick,FX.wall)
    }
  }
  for(const side of [-1,1]){
    if(!(side===-1?court.left:court.right))continue
    const x=side===-1?left:right, a=side===-1?rear:front, b=side===-1?front:rear
    const start=side===-1?rear:-front, end=side===-1?front:-rear
    local(x-side*.17,0,0,side*Math.PI/2,()=>wall(start,end,0))
    quad([x,COURT_FOUNDATION,a],[x,COURT_FOUNDATION,b],
      [x,COURT_FLOOR,b],[x,COURT_FLOOR,a],0x767268,M.stone)
  }
  const start=left+(court.left?.33:0), end=right-(court.right?.33:0)
  for(const side of [-1,1]){
    if(!(side===-1?court.rear:court.front))continue
    const edge=side===-1?rear:front, z=edge-side*.17
    const a=side===-1?right:left, b=side===-1?left:right
    if(side===1&&court.gate){
      wall(start,-2.17,z)
      courtyardGate(z,identity,plate,proxy)
      wall(2.17,end,z)
    }else wall(start,end,z)
    quad([a,COURT_FOUNDATION,edge],[b,COURT_FOUNDATION,edge],
      [b,COURT_FLOOR,edge],[a,COURT_FLOOR,edge],0x767268,M.stone)
  }
}

function courtyardGateLife(front,slabFront,building,gateSeed,identity){
  const hand=gateSeed&1?1:-1
  // As at the authored entrance, the parked leaf runs alongside the wall.
  // Its inner end is beyond the stone pier and the apron stays open.
  const z=front-.368, x=hand*3.43
  local(x,0,z,Math.PI,()=>{
    for(const y of [.17,1.46])panel(0,y,0,1.68,.053,M.iron,identity.frame)
    for(let i=0;i<=7;i++)panel((i-3.5)*.231,.815,0,.028,1.31,M.iron,identity.frame)
    quad([-.78,.54,.002],[.78,1.16,.002],[.78,1.20,.002],[-.78,.58,.002],0x586760,M.iron)
    panel(hand*.78,.86,.006,.085,.16,M.iron,0x876c51)
  })
  for(const [dx,y,w,h,asset] of [[3.04,1.17,.31,.43,'notice'],[3.42,1.11,.25,.34,'ad3'],[3.74,1.20,.27,.36,'ad5']])
    panel(-hand*dx,y,front-.039,w,h,asset,0xd9c7a6)

  const bay=(building.slots-1)/2+hand
  const unit=householdKey(building.seed,'front',0,bay)
  const shade=componentKey(unit,'awning')
  component(unit,'awning geometry',()=>awning(building.offset+hand*building.width/building.slots,
    COURT_FLOOR+2.68,slabFront+.008,.89,property(shade,'reach')(.44,.59),property(shade,'stripe')()<.5))
}

function courtyardSlabRoof(w,d,h,identity,col,seed,proxy){
  const {roof,material,entry}=identity
  box(0,h+.12,0,w+.54,.24,d+.55,0xa7a394,M.stone)
  if(roof){
    const x=w/2+.27,z=d/2+.25,rise=(roof===1?1.38:.79)+(seed>>>25)*.0055
    const tint=roof===1?0x855c49:0x5f6560
    for(const s of [-1,1]){
      const edge=z*s
      quad([-s*x,h+.24,edge],[s*x,h+.24,edge],[s*x,h+.24+rise,0],[-s*x,h+.24+rise,0],tint,M.roof)
      triangle([s*x,h+.24,-s*z],[s*x,h+.24,s*z],[s*x,h+.24+rise,0],col,material,FX.wall)
      if(!proxy)seeded(seed^(s*0x3492f0c),()=>{
        for(let strip=0;strip<5;strip++){
          const center=rand(-x*.8,x*.8), wide=rand(.28,1.24)
          const near=rand(.18,.56), far=Math.min(.99,near+rand(.15,.42))
          const a=center-s*wide,b=center+s*wide
          const y=t=>h+.254+rise*(1-t), dz=t=>edge*t
          quad([a,y(far),dz(far)],[b,y(far),dz(far)],[b,y(near),dz(near)],[a,y(near),dz(near)],
            vary(tint,rand(.68,.86)),M.roof)
        }
      })
    }
    box(0,h+.24+rise,0,w+.62,.11,.20,tint,M.roof)
  }else{
    for(const s of [-1,1]){
      box(0,h+.53,s*(d/2-.06),w,.58,.18,col,material,FX.wall)
      box(s*(w/2-.08),h+.53,0,.16,.58,d-.31,col,material,FX.wall)
      box(0,h+.83,s*(d/2-.06),w+.12,.09,.25,0x999a8e,M.stone)
    }
    seeded(seed^0x41751636,()=>{
      const x=w*rand(-.31,.31), z=d*rand(-.19,.19)
      if((seed&3)!==0){
        const top=rand(1.26,2.08), wide=rand(2.34,3.6), deep=rand(1.96,2.82)
        box(x,h+(top+.24)*.5,z,wide,top-.24,deep,col,material,FX.wall)
        box(x,h+top+.055,z,wide+.21,.11,deep+.28,entry,M.stone)
        if(!proxy)panel(x,h+top*.70,z+deep*.5+.003,1.5,.62,'curtain3',0x60706d,FX.glass)
      }else{
        const r=.64
        box(x,h+.48,z,1.1,.48,1.1,0x747b74,M.stone)
        column(x,h+.72,z,r,1.04,0x929992,M.paint,8,r,FX.metal)
        column(x,h+1.76,z,r+.06,.11,0x676e67,M.iron,8)
      }
      if(!proxy){
        for(let patch=0;patch<6;patch++){
          const px=w*rand(-.40,.40),pz=d*rand(-.33,.33)
          flat(px,h+.246+patch*.0008,pz,rand(1.1,3.7),rand(.42,1.9),vary(0x62685d,rand(.82,1.07)),M.asphalt)
        }
        const sx=x>0?-w*.31:w*.31
        for(let n=0;n<1+(seed>>>10)%3;n++){
          const z2=d*.25-n*1.7
          box(sx,h+.93,z2,1.54,.29,.33,0xa4aba5,M.iron,FX.metal)
          quad([sx-.77,h+.29,z2+.85],[sx+.77,h+.29,z2+.85],[sx+.77,h+.87,z2+.09],[sx-.77,h+.87,z2+.09],0x50636c,M.iron,FX.glass,.07)
        }
      }
    })
  }
  for(const s of [-1,1]){
    const x=s*w*(.26+((seed>>>(2+s))&7)*.009)
    const chimney=roof===1?1.45+(s===1?.31:0):.98+(s===1?.36:0)
    box(x,h+chimney/2,-d*.25,.68,chimney,.65,identity.base,M.brick)
    if(!proxy)box(x,h+chimney+.04,-d*.25,.86,.08,.81,0x77756a,M.stone)
  }
  const ax=w*((seed&2)?-.31:.33), top=h+2.54
  box(ax,h+1.3,0,.048,2.6,.048,0x56564b,M.iron)
  box(ax,top,0,1.6,.035,.035,0x4c4f45,M.iron)
  if(!proxy)for(let i=-2;i<=2;i++)box(ax+i*.31,top,0,.022,.025,.65-Math.abs(i)*.09,0x656659,M.iron)
}

// Match houses.windowUnit's independent household draws. A curtain change
// should never switch a lamp on, and a vacant flat stays dark on every side.
function roomGlow(seed,occupied,chance){
  if(!occupied)return 0
  const window=componentKey(seed,'window')
  return property(window,'light')()<chance?property(window,'brightness')(.48,1.47):0
}

function courtyardWindow(unit,x,y,width,stair,balconyWidth,closed,identity,proxy,cooled,projection,glow){
  const height=stair?1.9:1.57
  const trim=identity.frame, sill=0xaba798
  const figure=proxy?0x7a8981:glow?0xbab3a4:unit.occupied?0x929f96:0x65736e
  panel(x,y,.096,width,height,proxy?'curtain0':`curtain${unit.curtain%9}`,figure,FX.glass,glow)
  if(proxy)return
  // The shallow jambs leave glazing visibly behind the forward masonry edges.
  for(const s of [-1,1])box(x+s*(width*.5+.065),y,.056,.13,height+.12,.19,0x959286,M.stone)
  box(x,y+height*.5+.06,.060,width+.26,.121,.18,0x959286,M.stone)
  box(x,y-height*.5-.07,.104,width+.27,.123,.26,sill,M.stone)
  lod(1,()=>{
    for(const k of [-1,1])panel(x+k*(width/2+.045),y,.164,.065,height,M.iron,trim)
    for(const dy of [-.47,.24,.47])panel(x,y+height*dy,.112,width,.055,M.iron,trim)
    for(const k of [-1,1])panel(x+k*width*.178,y,.114,.048,height,M.iron,trim)
  })
  for(const fx of unit.fixtures){
    if(!fx.present)continue
    const wear=fx.details[0]?.v??.5, prop=fx.details[1]?.v??.5
    if(fx.role==='casement'){
      panel(x+(prop-.5)*.65,y-height*.53-.09,.027,.36+prop*.26,.14+wear*.12,M.moss,vary(0x848678,.77+wear*.37))
    }else if(fx.role==='grille'){
      const n=5+Math.floor(prop*4)
      for(let i=0;i<=n;i++)box(x+width*(i/n-.5),y,.217,.019,height,.028,vary(0x535e53,.8+wear*.32),M.iron)
      box(x,y-.29,.224,width+.11,.031,.031,trim,M.iron)
    }else if(fx.role==='ac'&&cooled){
      const dx=stair?x+(prop-.5)*.27:x+(prop<.5?-1:1)*(width/2+.31), ay=y-(stair?1.32:.62)
      const az=balconyWidth?1.37*projection:.27
      box(dx,ay,az,.58,.39,.38,vary(0xc7c6b8,.88+wear*.18),M.paint)
      panel(dx-.058,ay,az+.193,.314,.28,M.iron,0x414740)
      for(let i=-2;i<=2;i++)panel(dx-.058,ay+i*.043,az+.196,.279,.012,M.iron,0x747b70)
      box(dx,ay-.231,az-.024,.62,.058,.47,0x6d6e61,M.iron)
    }else if(fx.role==='rack'){
      const front=closed?1.44*projection:balconyWidth?1.23*projection:.37
      const cloth=[0xc8d2d0,0xd6c7a8,0x895448,0x51757b][Math.floor(prop*4)%4]
      const dx=x+(prop-.5)*.74, railY=y+.35
      const bracket=0x666e64, mountZ=closed?1.22*projection:0
      const mountX=closed?balconyWidth*.32:width/2+.17
      lod(1,()=>{
        for(const side of [-1,1]){
          const wallX=x+side*mountX, tipX=dx+side*.51
          box(wallX,railY-.17,mountZ+.014,.068,.36,.028,bracket,M.iron)
          rod([wallX,railY,mountZ],[tipX,railY,front],.016,bracket,M.iron,4)
          rod([wallX,railY-.31,mountZ],[tipX,railY,front],.012,bracket,M.iron,4)
        }
      })
      box(dx,railY,front,1.09,.031,.042,bracket,M.iron)
      quad([dx-.32,y-.32,front+.041],[dx+.34,y-.30,front+.066],
        [dx+.35,y+.34,front],[dx-.35,y+.34,front],vary(cloth,.87+wear*.23),M.plain,FX.cloth)
    }
  }
}

function courtyardBalcony(x,y,width,identity,closed,proxy,projection,glow){
  const depth=1.24*projection, z=.55*projection, railZ=1.14*projection
  if(proxy){
    flat(x,y+.11,z,width,depth,0xa5a294,M.stone)
    panel(x,y+.47,railZ,width,.99,M.paint,identity.paint)
    if(closed)panel(x,y+1.69,railZ,width,1.24,'curtain4',0x82968d,FX.glass)
    return
  }
  box(x,y+.02,z,width,.19,depth,0xa5a294,M.stone)
  box(x,y+.99,railZ,width+.07,.087,.13,0x7f8980,M.iron)
  for(const s of [-1,1])box(x+s*(width/2-.065),y+.52,z,.13,.91,depth,identity.paint,M.paint,FX.wall)
  if(closed||identity.rail===2){
    box(x,y+.52,railZ,width,.91,.12,identity.paint,M.tile,FX.wall)
    if(closed){
      box(x,y+1.67,railZ,width,1.38,.12,identity.frame,M.paint)
      // The enclosure hides the room pane. Carry its light through the outer glass.
      panel(x,y+1.70,railZ+.062,width-.13,1.24,'curtain4',glow?0xbab3a4:0x82968d,FX.glass,glow*.8)
      for(const dx of [-.32,0,.32])box(x+dx*width,y+1.68,railZ+.076,.058,1.35,.038,identity.frame,M.iron)
    }
  }else{
    const count=12
    for(let k=0;k<=count;k++)box(x+(k/count-.5)*width,y+.53,railZ,.031,.88,.042,identity.railPaint,M.iron)
  }
}

function balconyHousehold(x,y,width,projection,seed,drying,planting){
  lod(1,()=>{
    if(drying){
      const length=Math.min(2.27,width-.34), z=1.12*projection, height=y+2.60
      for(const s of [-1,1]){
        const end=x+s*length*.5
        rod([end,height,0],[end,height,z],.014,0x68675d,M.iron,4)
        rod([end,height-.28,0],[end,height,z],.011,0x68675d,M.iron,4)
      }
      component(seed,'balcony laundry',()=>laundry(x,height,z,length))
    }
    if(planting){
      const potSeed=componentKey(seed,'balcony trough')
      const hand=property(potSeed,'side')()<.5?-1:1
      const cx=x+hand*width*.25, z=1.13*projection, depth=.24*projection
      box(cx,y+1.018,z,.63,.21,depth,0x9b6452,M.plaster)
      box(cx,y+1.126,z,.68,.039,depth+.022,0xb19b81,M.stone)
      flat(cx,y+1.148,z,.59,depth-.025,0x514635,M.soil)
      for(let i=-2;i<=2;i++){
        const px=cx+i*.105, h=property(potSeed,`shoot:${i}`)(.12,.27)
        quad([px-.042,y+1.149,z],[px+.03,y+1.149,z+.015],
          [px+.07,y+1.13+h*.52,z+.06],[px+hand*.11,y+1.149+h,z+.04],i%2?0x648449:0x496d43)
      }
    }
  })
}

function courtyardPassageLife(seed,identity,levels){
  const passage=componentKey(seed,'stairs and letterboxes')
  const mailSide=property(passage,'mail side')()<.5?-1:1
  const doors=[[0x49685c,0x3c554d],[0x647570,0x475e57],[0x7d6653,0x5e5044]]
  for(const side of [-1,1])local(side*PASSAGE/2,0,0,-side*Math.PI/2,()=>{
    for(const z of [-2.19,2.19]){
      const [paint,inset]=property(passage,`door:${side}:${z}`).pick(doors)
      box(z,1.06,.021,1.12,2.12,.052,0x49473c,M.iron)
      box(z,1.06,.058,.99,2.08,.027,paint,M.paint)
      box(z,2.16,.065,1.16,.12,.14,identity.entry,M.stone)
      panel(z,1.60,.073,.32,.35,'door')
      lod(1,()=>{
        for(const y of [.39,.87])panel(z,y,.074,.82,.33,M.iron,inset)
        panel(z-.355,1.08,.077,.082,.18,M.iron,0x443e34)
        box(z-.334,1.10,.103,.118,.036,.052,0xc2a16d,M.iron)
        panel(z,2.28,.006,.46,.15,'enter',0xe0d2b6)
      })
    }
    if(side!==mailSide){
      panel(0,1.5,.002,.64,.45,'notice',0xc5bea5)
      return
    }
    lod(1,()=>{
      const rows=levels>=5?3:2
      box(0,1.16+rows*.105,.058,1.25,rows*.21+.048,.13,0x415a50,M.paint)
      for(let row=0;row<rows;row++)for(let i=0;i<4;i++){
        const x=(i-1.5)*.297, y=1.265+row*.21
        panel(x,y,.126,.277,.192,M.iron,0x4e6b60)
        panel(x,y+.041,.129,.184,.023,M.iron,0x222826)
        panel(x-.036,y-.041,.13,.087,.028,M.plain,0xc7bea2)
      }
    })
  })
}

function courtyardSlab(building,identity,slabX,slabZ,proxy,livingSide){
  const {slots,width:w,levels,depth,seed,unitNum,wings}=building
  const pitch=w/slots,h=3.05*levels
  const color=vary(identity.wall,identity.finish*(.95+(seed&127)/1600))
  const mat=identity.material
  const cooling=proxy?null:cooledHouseholds(building)
  local(slabX,COURT_FLOOR,slabZ,0,()=>{
    const wing=(w-PASSAGE)/2
    for(const s of [-1,1]){
      const xx=s*(w+PASSAGE)/4
      courtBlock(proxy,xx,1.525,0,wing,3.05,depth,color,mat,FX.wall)
      if(!proxy)box(xx,.56,0,wing,1.12,depth+.04,identity.base,M.brick,FX.wall)
    }
    box(0,(h+3.05)/2,0,w,h-3.05,depth,color,mat,FX.wall)
    courtyardSlabRoof(w,depth,h,identity,color,seed,proxy)
    flat(0,.005,0,PASSAGE,depth,0x777c73,M.stone,FX.wet)
    if(!proxy){
      const passage=componentKey(seed,'passage lamps')
      const fluorescent=property(passage,'fixture')()<.68
      for(const end of [-1,0,1]){
        const z=end*depth*.33
        const power=property(passage,`power:${end}`)(.55,.82)
        box(0,2.99,z,PASSAGE,.11,.23,0xaaa595,M.stone)
        box(0,2.91,z,.86,.07,.17,fluorescent?0xefffda:0xffe4af,M.plain,FX.lamp,power*3.2)
        light(0,2.82,z,power,fluorescent?1:0)
      }
      courtyardPassageLife(seed,identity,levels)
    }
    for(const side of [1,-1])local(0,0,side*depth/2,side>0?0:Math.PI,()=>{
      const bay=(slots-1)/2
      const entryPierD=side>0?.38:.16
      const living=side===livingSide
      // The rear setback is shallower, so its balconies tuck into the lot.
      const projection=side>0?1:Math.min(1,(building.setback-.12)/1.56)
      for(const s of [-1,1]){
        courtBlock(proxy,s*2.02,1.50,entryPierD*.5,.32,3,entryPierD,identity.entry,M.stone)
        if(!proxy){
          box(s*1.26,(h+3.05)/2,.071,.17,h-3.05,.18,identity.entry,M.stone)
          column(s*(w/2-.24),.09,.124,.051,h-.06,0x85887a,M.iron,5)
          for(let floor=1;floor<levels;floor++)box(s*(w/2-.24),floor*3.05,.125,.16,.056,.17,0x5b5e51,M.iron)
        }
      }
      box(0,3.15,.40,4.76,.21,.83,identity.entry,M.stone)
      panel(0,3.15,.817,.79,.17,'enter')
      panel(-2.02,1.63,entryPierD+.008,.28,.23,'notice',0xd0cab2)
      // The concrete header keeps the address visible beside the entrance sign.
      panel(1.34,3.15,.817,.43,.195,`unit${unitNum}`)
      let laundryLines=0, planters=0, windowLaundry=0, shadeCount=0, sillGardens=0
      for(let floor=0;floor<levels;floor++){
        const y=3.05*floor
        if(!proxy)box(0,y+2.91,.036,w+.06,.111,.14,identity.band,M.stone)
        const units=wings.flatMap(wing=>wing.floors[floor].units)
        for(let j=0;j<slots;j++){
          const x=(j-bay)*pitch, stair=j===bay
          if(stair&&floor===0)continue
          const unit=units[side===1?j:slots-1-j]
          const balconyWidth=living&&floor>0&&balconyBay(identity.balconies,j,slots)?pitch-.48:0
          const closed=balconyWidth>0&&((seed>>>((j+floor*5)%24))&7)<Math.round(identity.closed*8)
          const household=householdKey(seed,side===1?'front':'rear',floor,j)
          const glow=proxy?0:roomGlow(household,unit.occupied,stair?.49:living?.46:.34)
          if(balconyWidth){
            courtyardBalcony(x,y+.02,balconyWidth,identity,closed,proxy,projection,glow)
            if(!proxy&&!closed&&unit.occupied){
              const balcony=componentKey(household,'balcony')
              const drying=laundryLines<3&&!unit.fixtures.some(f=>f.role==='rack'&&f.present)&&
                property(balcony,'laundry presence')()<.40
              const planting=planters<6&&!drying&&property(balcony,'plants')()<.46
              if(drying||planting)balconyHousehold(x,y+.02,balconyWidth,projection,household,drying,planting)
              laundryLines+=Number(drying)
              planters+=Number(planting)
            }
          }
          const window=living?unit:{...unit,fixtures:[],curtain:(unit.curtain+floor+3)%9}
          courtyardWindow(window,x,y+(stair?1.48:1.62),stair?1.38:balconyWidth?2.15:identity.window,
            stair,balconyWidth,closed,identity,proxy,cooling?.has(unit.id),projection,glow)
          // An occasional fabric sunshade belongs to an occupied ground-floor
          // window. Its shallow projection stays inside the building setback.
          if(floor===0&&!stair&&unit.occupied&&shadeCount<1){
            const shade=componentKey(household,'window shade')
            if(property(shade,'presence')()<.65){
              shadeCount++
              const aw=Math.min(identity.window+.24,pitch-.35), reach=.56
              const tint=property(shade,'color').pick([0x758771,0xa47e6b,0x899294])
              const strips=proxy?1:4
              for(let k=0;k<strips;k++){
                const a=x-aw/2+aw*k/strips,b=x-aw/2+aw*(k+1)/strips
                quad([a,2.48,reach],[b,2.48,reach],[b,2.70,.07],[a,2.70,.07],
                  !proxy&&k%2?0xc6c1a5:tint,M.plain)
                if(!proxy)quad([a,2.34,reach],[b,2.34,reach],[b,2.48,reach],[a,2.48,reach],
                  k%2?0xc6c1a5:tint,M.plain)
              }
              if(!proxy)lod(1,()=>{
                for(const s of [-1,1])rod([x+s*aw*.46,2.14,.07],[x+s*aw*.46,2.48,reach],.014,identity.frame,M.iron,4)
              })
            }
          }
          // A single shared drying rail at a non-balcony window supplies a
          // legible household moment without obstructing the lane below.
          if(!proxy&&!stair&&floor>=1&&floor<=2&&!balconyWidth&&unit.occupied&&windowLaundry<2&&
            !window.fixtures.some(f=>f.role==='rack'&&f.present)){
            const drying=componentKey(household,'window drying')
            if(property(drying,'presence')()<.55){
              windowLaundry++
              lod(1,()=>component(household,'window drying geometry',()=>{
                for(const s of [-1,1])rod([x+s*.87,y+2.4,.08],[x+s*.87,y+2.4,.52],.014,0x666d61,M.iron,4)
                box(x,y+2.4,.52,1.78,.033,.033,0x666d61,M.iron)
                laundry(x,y+2.4,.52,1.7)
              }))
            }
          }
          // A few households keep plants on the ground-floor sill. Their
          // shallow troughs stay against the facade, away from the passage.
          if(!proxy&&floor===0&&!stair&&unit.occupied&&sillGardens<1){
            const sill=componentKey(household,'sill garden')
            if(property(sill,'presence')()<.6){
              sillGardens++
              lod(1,()=>{
              const dx=property(sill,'side')()<.5?-.32:.32
              box(x+dx,.78,.19,.70,.16,.24,0x956b55,M.plaster)
              flat(x+dx,.865,.19,.64,.19,0x554a39,M.soil)
              for(let k=0;k<7;k++){
                const a=k*2.399, ph=property(sill,`leaf:${k}`)(.25,.39)
                const root=x+dx+(k-3)*.065
                bladeLeaf([root,.87,.19],[root+Math.cos(a)*.14,.87+ph,.19+Math.sin(a)*.08],
                  [-Math.sin(a)*.05,0,Math.cos(a)*.05],[0,.025,0],k%2?0x718b52:0x587946,.2,3)
              }
              })
            }
          }
        }
      }
      if(!proxy)seeded(seed^(side*0x541ae0c8),()=>{
        // A vine belongs to one building end, not every window. It stays
        // on the masonry strip beside the outer bay and above the footing.
        if((seed&3)!==0&&(side===((seed&4)?1:-1)))seeded(seed^0x3a4b52,()=>lod(1,()=>{
          const edge=(seed&8)?1:-1, vx=edge*(w/2-.20)
          let previous=[vx,.22,.18]
          for(let n=0;n<7;n++){
            const next=[vx+edge*rand(-.06,.06),.46+n*.27,.18]
            rod(previous,next,.009,0x68734d,M.wood,3,.007)
            const reach=(n%2?1:-1)*rand(.10,.18)
            bladeLeaf(next,[next[0]+reach,next[1]+.12,.20],[0,.045,0],[0,0,.02],vary(0x65844f),.2,3)
            previous=next
          }
        }))
        // Repointed bricks, repaired plaster and damp below the gutter.
        const repair=mat===M.plaster?0x9d947d:identity.base
        for(let j=0;j<slots;j++){
          const x=(j-bay)*pitch+rand(-.95,.95)
          panel(x,h-rand(.27,.40),.007,rand(.45,1.45),rand(.17,.29),mat,vary(repair,rand(.85,1.12)),FX.wall)
          if(j%2===0)panel(x,h-rand(.92,1.27),.005,rand(.15,.26),rand(.62,1.14),M.moss,vary(0x878873,rand(.76,1.1)))
          if(j!==bay)panel(x,rand(.36,.64),.024,rand(.24,.94),rand(.09,.32),M.brick,vary(repair,rand(.75,1.15)))
        }
      })
    })
    for(const side of [-1,1])local(side*w/2,0,0,side*Math.PI/2,()=>{
      if(!proxy)box(0,h*.5,.046,.81,h,.105,identity.entry,M.stone)
      panel(0,h-1.04,.102,1.36,.81,`unit${unitNum}`)
      for(let floor=0;floor<levels;floor++){
        const y=3.05*floor+1.62
        const endUnit=side<0?wings[0].floors[floor].units[0]:wings[1].floors[floor].units.at(-1)
        for(const x of [-depth*.27,depth*.27]){
          const glow=proxy?0:roomGlow(householdKey(seed,`end:${side}`,floor,Math.sign(x)),endUnit.occupied,.36)
          panel(x,y,.009,1.16,1.24,'curtain2',glow?0xbab3a4:0x849089,FX.glass,glow)
          if(!proxy){
            box(x,y-.67,.053,1.32,.089,.14,identity.band,M.stone)
            panel(x,y,.016,.046,1.24,M.iron,identity.frame)
          }
        }
      }
    })
  })
}

function courtWashCorner(proxy){
  courtBlock(proxy,0,.36,0,2.27,.72,.91,0x938e7f,M.stone)
  box(0,.73,0,2.37,.13,1.01,0xb3b2a0,M.stone)
  if(proxy)return
  for(const x of [-.56,.56]){
    box(x,.813,-.016,.89,.035,.69,0x747e77,M.paint,FX.wet)
    for(const z of [-.45,.45])box(x,.86,z,1.13,.13,.09,0xb8b6a4,M.stone)
    box(x,.97,-.41,.049,.27,.049,0x68756c,M.iron)
    box(x,1.10,-.33,.045,.05,.19,0x969a8b,M.iron)
  }
  column(-.52,.838,.075,.195,.083,0xe2e5d4,M.paint,9,.23)
  column(-.52,.918,.075,.213,.018,0x6c8e91,M.paint,9)
  box(.93,.947,.23,.21,.056,.33,0xa29477,M.wood)
  lod(1,()=>{
    // A washboard rests inside the right basin, with an enamel cup between the two.
    quad([.29,.835,.30],[.68,.835,.30],[.68,.951,-.085],[.29,.951,-.085],0xa5845e,M.wood)
    for(let i=0;i<4;i++){
      const t=(i+1)/5, y=.839+t*.116, z=.30-t*.385
      quad([.31,y,z],[.66,y,z],[.66,y+.004,z-.014],[.31,y+.004,z-.014],0xc3a881,M.wood)
    }
    column(-.058,.795,.25,.073,.095,0xe0dcd0,M.paint,5,.091)
    column(-.058,.886,.25,.092,.013,0x567783,M.paint,5)
  })
}

function courtWorkShed(proxy,locked,bike,identity){
  const wood=0x726658, metal=0x68736a
  const a=2.56, r=-.86, f=.90
  const roofY=z=>2.15+(f-z)*.33/(f-r)
  if(locked){
    const w=4.92, back=-.79, front=.47, low=roofY(front), high=roofY(back)
    courtBlock(proxy,0,low/2,(back+front)*.5,w,low,front-back,identity.base,M.brick,FX.wall)
    // Taper the brickwork to the underside of the roof at both eaves.
    quad([w/2,low,back],[-w/2,low,back],[-w/2,high,back],[w/2,high,back],identity.base,M.brick,FX.wall)
    for(const side of [-1,1]){
      const x=side*w/2
      const slope=[[x,low,front],[x,low,back],[x,high,back]]
      if(side<0)slope.reverse()
      triangle(...slope,identity.base,M.brick,FX.wall)
    }
  }else{
    courtBlock(proxy,0,.47,-.75,4.87,.94,.12,wood,M.wood)
    for(const z of [-.75,.66]){
      const back=z-.06, front=z+.06, low=roofY(front), high=roofY(back), base=low-.08, edge=2.46
      for(const x of [-2.34,2.34]){
        // The rear feet already sit inside the screen's collision footprint.
        if(z<0&&proxy){
          const y=(base+.94)*.5, height=base-.94
          panel(x,y,z,.125,height,M.iron,metal)
          local(x,0,z,Math.PI/2,()=>panel(0,y,0,.12,height,M.iron,metal))
        }else if(z<0)box(x,base/2,z,.125,base,.12,metal,M.iron)
        else courtBlock(proxy,x,base/2,z,.125,base,.13,metal,M.iron)
      }
      // Two purlins carry the sloping sheet across the front and rear posts.
      panel(0,(base+low)*.5,front,edge*2,low-base,M.iron,metal)
      local(0,0,back,Math.PI,()=>panel(0,(base+high)*.5,0,edge*2,high-base,M.iron,metal))
      for(const side of [-1,1]){
        const x=side*edge
        const end=[[x,base,front],[x,base,back],[x,high,back],[x,low,front]]
        if(side<0)end.reverse()
        quad(...end,metal,M.iron)
      }
      quad([-edge,base,back],[edge,base,back],[edge,base,front],[-edge,base,front],metal,M.iron)
    }
  }
  quad([-a,2.15,f],[a,2.15,f],[a,2.48,r],[-a,2.48,r],0x7a8077,M.roof)
  if(!proxy)box(0,2.13,f,a*2,.071,.077,metal,M.iron)
  if(!proxy)for(let i=-12;i<=12;i++){
    const x=i*.20
    quad([x,2.153,f],[x+.043,2.153,f],[x+.043,2.483,r],[x,2.483,r],i%3?0x858880:0x6d766d,M.roof)
  }
  if(locked){
    for(const s of [-1,1]){
      if(proxy)panel(s*1.21,.99,.508,1.58,1.8,M.wood,0x546d61)
      else box(s*1.21,.99,.50,1.58,1.8,.072,0x546d61,M.wood)
      if(!proxy){
        for(let i=-3;i<=3;i++)box(s*1.21+i*.213,.99,.539,.025,1.74,.016,0x616f5d,M.wood)
        box(s*1.21,.98,.566,.17,.08,.047,0x484e46,M.iron)
      }
    }
  }else if(bike){
    if(proxy)local(-.72,0,.07,bike.yaw,()=>box(0,.49,0,1.68,.91,.366,bike.col,M.iron))
    else bicycle(-.72,.07,bike.yaw,bike.col,bike.seed)
  }
}

function courtLaundry(seed,proxy){
  const length=3.16, top=1.88, sag=.126
  for(const x of [-length/2,length/2])courtBlock(proxy,x,top/2,0,.081,top,.081,0x777e72,M.iron)
  if(proxy){
    const mid=top-sag
    for(const [x,y,X,Y] of [[-length/2,top,0,mid],[0,mid,length/2,top]]){
      quad([x,y,0],[X,Y,0],[X,Y+.023,0],[x,y+.023,0],0x777e72,M.iron)
    }
  }else wire([-length/2,top,0],[length/2,top,0],sag,.011,0x484337)
  // Keep the existing two seeded garments. Each cloth is a soft obstruction
  // for the walker, and has a matching silhouette in the distant mesh.
  const cord=x=>{
    const t=x/length+.5
    return top-4*sag*t*(1-t)
  }
  seeded(seed,()=>{
    for(let i=0;i<2;i++){
      const x=((i+.55)/2-.5)*length, shirt=rand()<.56
      const w=rand(.64,.96), h=shirt?w*1.26:rand(.68,1.44)
      const color=pick([0xd8d2ab,0xb8cbd6,0xd9dfd5,0xb24c47,0x517578,0x9da994,0x345381,0xc6a17e])
      if(proxy)panel(x,cord(x)-h*.5,0,w,h,shirt?'shirt':M.plain,color)
      else{
        local(0,top,0,0,()=>hangingFabric(x,length,w,h,color,shirt,i*2.84))
        solid(x,cord(x)-h*.5,0,w,h+.08,.14,false)
        for(const side of [-1,1]){
          const grip=x+side*w*(shirt?.172:.358)
          box(grip,cord(grip),.012,.029,.091,.035,0xc2986e,M.wood)
        }
      }
    }
  })
}

function courtNotice(proxy){
  for(const x of [-.96,.96])courtBlock(proxy,x,1.05,0,.074,2.1,.086,0x4c665c,M.iron)
  courtBlock(proxy,0,1.62,0,2.04,.91,.115,0x4c665c,M.paint)
  box(0,2.13,.006,2.14,.11,.30,0x5e7170,M.roof)
  panel(0,1.93,.06,.70,.18,'courtTitle')
  panel(-.46,1.55,.06,.83,.56,'notice')
  panel(.52,1.55,.06,.68,.55,'ad5',0xdfd6bd)
}

// The front of a rear-living slab has no projecting balconies. Its existing
// utility pole and stair trim provide two supports without new obstacles.
export function courtyardDryingLine(comp,spec,slabFront){
  const {w,court}=comp, {building,props}=spec
  const side=court.index%2===0?1:-1
  const seed=componentKey(props.yardSeed,'court overhead drying')
  const poleX=-side*(w*.5-.65), wallX=building.offset-side*1.26, wallZ=slabFront+.14
  const dx=wallX-poleX,dz=wallZ-props.workZ,length=Math.hypot(dx,dz)
  if((comp.livingSide??1)!==-1||property(seed,'presence')()>=.44||length<=4||Math.abs(dz)<=1.15)return null
  return {seed,poleX,poleZ:props.workZ,wallX,wallZ,length}
}

function courtHouseholdWork(comp,spec,slabFront,identity,proxy){
  const {w,court}=comp, {props,layout}=spec
  const left=-w*.25, right=w*.25
  const z=props.workZ
  const side=(court.index%2===0)?1:-1
  local(0,COURT_FLOOR,0,0,()=>{
    if(props.shed){
      const {x,z,yaw,kind}=props.shed
      local(x,0,z-.02,yaw,()=>courtWorkShed(proxy,kind==='stores',props.bikes[0],identity))
    }else local(side*left,0,z,0,()=>{
      if(court.gate||layout==='gateSpine')courtNotice(proxy)
      else courtWashCorner(proxy)
    })
    local(side*right,0,z,0,()=>{
      if(props.hasLaundry||layout==='staggeredYard'){
        courtLaundry(props.yardSeed,proxy)
        courtBlock(proxy,0,.13,.48,.58,.26,.51,0x7b9183,M.paint)
        if(!proxy)flat(0,.263,.48,.46,.41,0x586f64,M.paint,FX.wet)
      }else{
        const y=.443
        courtBlock(proxy,0,y/2,0,1.94,y,.48,0x8d8c7e,M.stone)
        box(0,y,.02,1.96,.058,.51,0x817055,M.wood)
        if(!proxy)lod(1,()=>{
          // Thermos and folded paper on the bench, as at the authored porter window.
          const thermos=componentKey(props.yardSeed,'bench thermos')
          const tint=property(thermos,'color').pick([0xa74635,0x476f60])
          column(-.64,.472,.105,.058,.219,tint,M.paint,5,.05)
          column(-.64,.691,.105,.043,.031,0xd9d1b7,M.iron,5)
          panel(-.574,.589,.105,.032,.108,M.iron,0x403e39)
          flat(-.32,.487,.058,.29,.205,0xd4cab2)
          for(let i=0;i<3;i++)flat(-.32,.489,.005+i*.028,.24,.009,0x8c8070,M.plain)
        })
      }
    })
    if(court.gate||court.index%3===0){
      const bike=props.bikes[1], x=side*(right+2.09), angle=side*Math.PI/2+bike.yaw*.21
      if(proxy)local(x,0,z,angle,()=>box(0,.49,0,1.68,.91,.366,bike.col,M.iron))
      else bicycle(x,z,angle,bike.col,bike.seed)
    }
    const treeX=side*(w*.5-.99)
    const planterZ=z+.29
    courtBlock(proxy,treeX,.145,planterZ,1.30,.29,1.22,0x898a7c,M.stone)
    flat(treeX,.291,planterZ,1.10,1.02,0x605645,M.soil)
    if(court.index%3!==2){
      emitOrganicTree(treeX,.30,planterZ,props.yardSeed^0x92,!proxy,{
        whitewash:false,species:court.index%2===0?'poplar':'pagoda',
        height:6.55+(props.yardSeed&7)*.18,spread:court.index%2===0?.62:.72,
      })
    }else if(!proxy)for(let i=-1;i<=1;i++)tuft(treeX+.31*i,.301,planterZ,.44,props.yardSeed^i)
    if(!proxy)for(let i=-1;i<=1;i++){
      const sx=treeX-.16*side, sz=planterZ+i*.33
      tuft(sx,.301,sz,.31,props.yardSeed^(i+17))
    }
  })
  const poleX=-side*(w*.5-.65)
  courtBlock(proxy,poleX,2.36,z,.086,4.72,.086,0x7f8171,M.iron)
  if(!proxy){
    const line=courtyardDryingLine(comp,spec,slabFront)
    if(line){
      const {seed,poleX,poleZ,wallX,wallZ,length}=line
      const yaw=-Math.atan2(wallZ-poleZ,wallX-poleX)
      // Cord, pegs and cloth share the base LOD so feature-page sampling
      // cannot leave a garment without its support.
      lod(0,()=>component(seed,'line geometry',()=>local((poleX+wallX)*.5,4.68,(poleZ+wallZ)*.5,yaw,()=>{
        wire([-length/2,0,0],[length/2,0,0],.126,.020,0x9e9786,7)
        for(let i=0;i<2;i++){
          const along=length*((i===0?.32:.69)+rand(-.035,.035)-.5)
          const width=rand(.67,.87),height=rand(.75,1.10),shirt=rand()<.5
          hangingFabric(along,length,width,height,pick([0xd8d2ab,0xb8cbd6,0xd9dfd5,0x9d6559]),shirt,i*2.84)
          for(const s of [-1,1]){
            const grip=along+s*width*(shirt?.172:.358),t=.5+grip/length
            box(grip,-.504*t*(1-t),.006,.052,.10,.052,0xb18b69,M.wood)
          }
        }
      })))
    }
  }
  if(!proxy)lod(1,()=>{
    const {width,offset}=spec.building
    const meterX=offset-side*(width*.5-.13), frontZ=slabFront+.045
    // The porcelain blocks and strapped junction box serve the existing drop wires.
    if(court.gate){
      for(const y of [2.43,2.83])panel(poleX,y,z+.047,.13,.036,M.iron,0x514c42)
      box(poleX,2.64,z+.08,.24,.36,.12,0x686c60,M.iron)
      panel(poleX,2.66,z+.143,.20,.22,M.paint,0x877f6a)
      tube([[poleX,2.81,z+.10],[poleX,3.07,z+.10],[poleX,3.21,z+.035],[poleX,4.42,z+.035]],.015,0x494640,M.iron,3)
      for(const dx of [-.052,.052])panel(poleX+dx,4.73,z+.02,.044,.087,M.plaster,0xc7c4ad)
    }
    box(meterX,3.42,frontZ,.24,.52,.08,0x5e6860,M.iron)
    panel(meterX,3.44,frontZ+.042,.15,.16,'notice')
    box(poleX,4.71,z,.099,.13,.33,0x7c8073,M.iron)
    for(const dz of [-.115,.115])wire([poleX,4.65,z+dz],[meterX,3.66+dz,frontZ],.13,.014,0x514f47,6)
  })
}

function emitSharedCourtyard(lx,lz,comp,spec,yaw,proxy){
  const {w,d,court}=comp
  const {building,family}=spec
  const identity=estateIdentity(family)
  const roofPattern=(court.index+(court.seed>>>27))%4
  const slabIdentity={...identity,roof:roofPattern===3?identity.roof:roofPattern}
  const slabZ=building.setback+(building.depth-d)*.5
  const slabFront=slabZ+building.depth*.5
  const front=d*.5, laneStart=front-COURT_LANE
  const bounds={left:-w*.5,right:w*.5,rear:-front,front}
  const [x,z]=courtyardCenter(lx,lz,yaw,comp)
  local(x,comp.padY,z,yaw,()=>{
    flat(0,COURT_FLOOR,-COURT_LANE*.5,w,d-COURT_LANE,identity.court[2],M.paving,FX.wet)
    // District character changes the paving as a coherent surface, rather
    // than scattering unrelated patches into the clear circulation lane.
    const character=comp.composition?.character
    const laneColor=character==='oldStreet'?0x8f8272:character==='riverside'?0x858b81:
      character==='workUnit'?0x8a8679:identity.court[2]
    flat(0,COURT_FLOOR,(laneStart+front)*.5,w,COURT_LANE,laneColor,M.paving,FX.wet)
    if(!proxy)ground(0,COURT_FLOOR,0,w,d)
    courtyardBoundary(court,bounds,spec,identity,proxy)
    if(court.gate){
      for(const [z,h,width,depth] of [[.31,-.134,3.58,.62],[.91,-.28,3.82,.58]]){
        box(0,(COURT_FOUNDATION+h)*.5,front+z,width,h-COURT_FOUNDATION,depth,0x817e71,M.stone)
        if(!proxy)ground(0,h,front+z,width,depth)
      }
      if(!proxy)lod(1,()=>courtyardGateLife(front,slabFront,building,court.seed,identity))
    }
    const pathZ=(slabFront+laneStart)*.5
    flat(building.offset,COURT_FLOOR+.003,pathZ,3.55,laneStart-slabFront,0x91948a,M.stone)
    if(!proxy)seeded(spec.props.yardSeed,()=>{
      for(const s of [-1,1]){
        const x=s*w*.25,z=laneStart+.10
        flat(x,COURT_FLOOR+.003,z,1.18,.15,0x6d7168,M.iron)
        for(let i=-4;i<=4;i++)flat(x+i*.12,COURT_FLOOR+.004,z,.041,.094,0x4b4f47,M.plain)
        flat(x+s*.84,COURT_FLOOR+.003,z+.36,rand(.46,1.25),rand(.16,.32),0x6b7165,M.stone,FX.wet)
      }
    })
    courtyardSlab(building,slabIdentity,building.offset,slabZ,proxy,comp.livingSide??1)
    courtHouseholdWork(comp,spec,slabFront,identity,proxy)
  })
}

export function emitEstateCompound(lx,lz,comp,spec,yawDisplay,proxy){
  if(comp.court){
    emitSharedCourtyard(lx,lz,comp,spec,yawDisplay,proxy)
    return
  }
  const {building,family,layout,props}=spec
  const {slots,levels,depth,seed,unitNum}=building
  const w=slots*3.6 // 18.0 m
  const h=levels*3.05
  const padW=comp.w??24.0, padD=comp.d??20.4
  const compact=padD<19.0
  const identity=estateIdentity(family)
  // Guarantee 6 genuinely distinct cohort architectural finishes (family 5 = 褐砖住宅 warm umber brick!).
  const [rawCol,rawMat]=houseFinish(family,seed)
  const wallCol=family===5?0x8e6452:rawCol
  const wallMat=family===5?M.redbrick:rawMat
  const slabX=padW<21.5?0:(layout==='staggeredYard'?1.4:layout==='workUnitCourt'?-1.2:0)
  // Keep house() rear balconies/pillars (-depth/2 - 1.28 m) strictly inside the rear courtyard wall & grounded plinth!
  const slabZ=compact?-2.3:-3.2
  const slabFrontZ=slabZ+depth*0.5 // +1.9 m on compact, +1.0 m on standard
  // Seat gateZ 1.55 m inside the front edge so estateGate()'s 3.10 m deep porter lodge rests 100% on the grounded plinth!
  const gateZ=padD*0.5-1.55 // 7.25 m on compact Row 2, 8.65 m on standard Row 0/3
  const midZ=(slabFrontZ+(gateZ-1.65))*0.5 // +3.75 m on compact, +4.0 m on standard (strictly clear of slab & porter!)

  local(lx,comp.padY,lz,yawDisplay,()=>{
    emitTerracePlinth(padW,padD,0x89857b,proxy,0)

    // Authentic 1990s brick courtyard perimeter walls enclosing left, right & rear edges of the compound!
    const wallH=1.85, wallColP=family%2===0?0x9a6d59:0xa89f8d, wallMatP=family%2===0?M.redbrick:M.plaster
    const xSide=padW*0.5-0.18, zRear=-padD*0.5+0.18
    for(const s of [-1,1]){
      box(s*xSide,wallH*0.5,0,0.28,wallH,padD-0.4,wallColP,wallMatP,FX.wall)
      box(s*xSide,wallH+0.05,0,0.36,0.10,padD-0.3,0x8c887d,M.stone)
      if(!proxy)solid(s*xSide,wallH*0.5,0,0.34,wallH,padD-0.4)
    }
    box(0,wallH*0.5,zRear,padW-0.3,wallH,0.28,wallColP,wallMatP,FX.wall)
    box(0,wallH+0.05,zRear,padW-0.2,0.10,0.36,0x8c887d,M.stone)
    if(!proxy)solid(0,wallH*0.5,zRear,padW-0.3,wallH,0.34)

    // Dongfeng-grade feathery courtyard shade trees in front courtyard corners (strictly clear of slab, porter & outbuildings!)
    const txL=-padW*0.5+1.8, txR=padW*0.5-1.8
    emitOrganicTree(txL,0,gateZ-2.1,props.gate.seed^0x91,!proxy,{species:'camphor',height:7.6})
    emitOrganicTree(txR,0,gateZ-2.1,props.yardSeed^0x92,!proxy,{species:'plane',height:7.2})

    if(proxy){
      // Preserve exact open 3.55 m ground-floor passage; all gate/courtyard solid props are emitted 1:1 from shared physics!
      const wingW=(w-3.55)*0.5
      local(slabX,0,slabZ,0,()=>{
        for(const s of [-1,1])box(s*(w+3.55)*0.25,1.52,0,wingW,3.04,depth,wallCol,wallMat,FX.wall)
        box(0,3.04+(h-3.04)*0.5,0,w,h-3.04,depth,wallCol,wallMat,FX.wall)
        if(identity.roof===0&&family!==5){
          box(0,h+0.35,0,w+0.3,0.7,depth+0.3,0x8a877c,M.stone)
        }else{
          const rise=family===5?0.85:identity.roof===1?1.0:0.65, hw=w*0.5+0.25, hd=depth*0.5+0.25
          const rc=family===5?0x5e4a41:identity.roof===1?0x855d4e:0x606662
          quad([-hw,h+0.15,hd],[hw,h+0.15,hd],[hw,h+0.15+rise,0],[-hw,h+0.15+rise,0],rc,M.roof)
          quad([hw,h+0.15,-hd],[-hw,h+0.15,-hd],[-hw,h+0.15+rise,0],[hw,h+0.15+rise,0],rc,M.roof)
          triangle([hw,h+0.15,hd],[hw,h+0.15,-hd],[hw,h+0.15+rise,0],wallCol,wallMat)
          triangle([-hw,h+0.15,-hd],[-hw,h+0.15,hd],[-hw,h+0.15+rise,0],wallCol,wallMat)
        }
      })
      return
    }

    // Full Dongfeng-grade residential slab + distinct 6th cohort brick dado accent!
    const cooling=cooledHouseholds(building)
    const livingSide=comp.livingSide??1
    const units=Array.from({length:levels},(_,floor)=>building.wings.flatMap(wing=>wing.floors[floor].units))
    seeded(seed,()=>{
      house(slabX,slabZ,0,unitNum,levels,slots,false,depth,{
        family:family%5,seed,livingSide,
        allowCooling:(floor,bay)=>cooling.has(units[floor][livingSide===1?bay:slots-1-bay]?.id),
      })
      if(family===5){
        // Distinct 6th cohort (褐砖住宅) warm umber brick parapet cap + split dado flanking the open 3.55 m passage!
        box(slabX,h+0.55,slabZ,w+0.22,0.45,depth+0.22,0x7d5444,M.redbrick)
        const wingW=(w-3.55)*0.5
        for(const side of [-1,1])box(slabX+side*(w+3.55)*0.25,0.62,slabZ+depth*0.5+0.04,wingW,1.24,0.06,0x765041,M.redbrick)
      }
    })

    // Actively render per-unit L11..L15 household details directly from spec.building.wings!
    emitUnitInheritanceDetails(building,slabX,slabZ,livingSide)

    // Front street-facing Estate Gate (brick pillars, lattice gate, ivy, porter lodge, gate lamp!)
    local(0,0,gateZ,0,()=>{
      estateGate({seed:props.gate.seed,family:family%5,plate:props.gate.plate})
    })

    // Four genuinely distinct courtyard layouts with strictly disjoint reserved slots inside [slabFrontZ+1.2, gateZ-1.8]!
    // Zero slab/wall/porter/prop self-intersections on BOTH compact (19.8x17.6) & standard (24.0x20.4) lots!
    const wideCourt=!compact&&padW>=23.5
    const xLeft=wideCourt?-6.3:-5.4, xRight=wideCourt?6.0:5.2
    const benchZ=gateZ-2.25 // 5.0 m on compact, 6.4 m on standard: >= 2.8 m clear of slab, >= 0.7 m clear of porter, opposite notice (-3.4)!
    if(layout==='courtyardBar'){
      if(wideCourt&&props.hasBikeShed)local(xLeft,0,midZ,0,()=>seeded(props.gate.seed^0x111,()=>bikeShed()))
      else if(props.hasWashStand)local(xLeft,0,midZ,0,()=>seeded(props.yardSeed^0x333,()=>washStand()))
      if(props.hasYardScene)local(xRight,0,midZ,0,()=>yardScene({seed:props.yardSeed,variant:props.yardVariant}))
    }else if(layout==='staggeredYard'){
      local(xLeft,0,midZ,0,()=>seeded(props.yardSeed^0x333,()=>washStand()))
      seeded(props.yardSeed^0x555,()=>laundry(xRight,0,midZ,3.0,0.08))
      if(props.hasYardScene)local(2.8,0,benchZ,0,()=>bench(0,0,0))
    }else if(layout==='gateSpine'){
      local(xLeft,0,midZ,0,()=>seeded(props.yardSeed^0x333,()=>washStand()))
      if(props.hasYardScene)local(xRight,0,midZ,0,()=>yardScene({seed:props.yardSeed,variant:(props.yardVariant+1)%3}))
      else seeded(props.gate.seed^0x777,()=>{bench(xRight,midZ,0)})
      if(wideCourt)seeded(props.gate.seed^0x779,()=>{bench(2.8,benchZ,0)})
    }else{
      // workUnitCourt: outdoor ping-pong table + horizontal bike shed (on wide lots) or washStand (on compact lots)!
      local(xRight,0,midZ,0,()=>pingPongTable({},false))
      if(wideCourt)local(xLeft,0,midZ,0,()=>seeded(props.gate.seed^0x111,()=>bikeShed()))
      else local(xLeft,0,midZ,0,()=>seeded(props.yardSeed^0x333,()=>washStand()))
    }

    // Notice board strictly on left-front corner (-3.4, gateZ-2.2); benches only on right side (+3.2) -> 0 overlap!
    if(props.hasNotice)local(-3.4,0,gateZ-2.2,0.18,()=>seeded(props.gate.seed^0x444,()=>notice(0,0,0)))
    if(props.hasLaundry&&layout!=='staggeredYard'&&wideCourt)seeded(props.yardSeed^0x555,()=>laundry(3.6,0,slabFrontZ+1.35,3.0,0.12))
    seeded(props.gate.seed^0x666,()=>{
      pot(-2.5,0,slabFrontZ+1.1,0.34)
      pot(2.5,0,slabFrontZ+1.1,0.36)
      for(let i=0;i<Math.min(2,props.bikes.length);i++){
        const bk=props.bikes[i]
        bicycle(-2.3+i*1.3,gateZ-2.6+(i%2)*0.3,bk.yaw,bk.col,bk.seed)
      }
      for(const [tx,tz] of [[-padW*0.44,gateZ-0.9],[padW*0.44,gateZ-0.9]]){
        tuft(tx,0.01,tz,0.46,props.gate.seed^Math.round(tx*17+tz*31))
      }
    })
  })
}
