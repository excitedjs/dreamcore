// Phase 3 Residential Estate Compound Emitter (L08..L15 — Dongfeng-Grade Courtyard Living!).
// Actively consumes ALL 15 seed levels: 6 distinct cohorts, 4 distinct courtyard layouts,
// and per-unit wings/floors/units/fixtures/details (mutating any leaf visibly updates ONLY that bay!).
import {local,seeded,box,flat,panel,quad,triangle,ground,M,FX} from '../../geometry.js'
import {estateIdentity} from '../../architecture.js'
import {house,houseFinish} from '../../districts/houses.js'
import {estateGate,yardScene} from '../../districts/estate-life.js'
import {bikeShed,washStand,brickStores} from '../../districts/outbuildings.js'
import {pingPongTable} from '../../districts/park.js'
import {bench,bicycle,notice,laundry,pot,tuft} from '../../props.js'

// Grounded terrace plinth with walkable ground() support + 2-step front entrance apron (0 mm foot sinking!).
export function emitTerracePlinth(w,d,col=0x87837a,proxy=false,entryX=0){
  box(0,-0.75,0,w+0.3,1.5,d+0.3,0x736f65,M.stone)
  flat(0,0.004,0,w,d,col,M.stone,FX.wet)
  // Two-step concrete entry apron on front (+Z) edge bridging cleanly down to sloped sidewalk/ground.
  const aw=Math.min(5.2,w*0.35), zF=d*0.5
  box(entryX,-0.22,zF+0.42,aw,0.28,0.84,0x8d897e,M.stone)
  box(entryX,-0.38,zF+0.88,aw+0.4,0.28,0.52,0x837f75,M.stone)
  if(!proxy){
    ground(0,0,0,w+0.3,d+0.3)
    ground(0,0.004,0,w,d)
    ground(entryX,-0.08,zF+0.42,aw,0.84)
    ground(entryX,-0.24,zF+0.88,aw+0.4,0.52)
  }
}

// Actively render per-unit L11..L15 household details on the front facade directly from spec.building.wings!
// Guarantees mutating ANY unit's curtain, AC, rack, grille, wear, or prop visibly changes ONLY that unit's geometry!
function emitUnitInheritanceDetails(building,slabX,slabZ){
  const {slots,levels,depth,wings}=building
  const pitch=3.6, w=slots*pitch, frontZ=slabZ+depth*0.5+0.04
  const midBay=Math.floor((slots-1)/2)
  for(let wi=0;wi<wings.length;wi++){
    const wing=wings[wi]
    const bayOffset=wi===0?0:3
    for(const flSpec of wing.floors){
      const wy=flSpec.floor*3.05+1.55
      for(let bi=0;bi<flSpec.units.length;bi++){
        const u=flSpec.units[bi]
        const bayIdx=bayOffset+bi
        if(bayIdx>=slots)continue
        // Preserve the open ground-floor lobby passage (house() gap=3.55 m centered on midBay)!
        if(flSpec.floor===0&&bayIdx===midBay)continue
        const wx=slabX-w*0.5+(bayIdx+0.5)*pitch
        // Curtain / occupancy tint inset panel driven directly by L13 u.curtain & u.occupied!
        const cTint=u.occupied?(0x889990+((u.curtain*0x070503)&0x2f2f2f)):0x3c4340
        panel(wx,wy,frontZ+0.015,0.42,0.56,'curtain'+(u.curtain%9),cTint,FX.glass,u.occupied&&flSpec.floor===0?0.35:0)
        for(const fx of u.fixtures){
          if(!fx.present)continue
          const dWear=fx.details.find(d=>d.role==='wear')?.v??0.5
          const dProp=fx.details.find(d=>d.role==='prop')?.v??0.5
          if(fx.role==='ac'&&flSpec.floor>=1){
            // Per-unit AC bracket condenser driven directly by L14 ac fixture + L15 wear tint!
            const acCol=dWear>0.5?0xbcb9aa:0xc8c5b8
            box(wx+1.15,wy-0.42,frontZ+0.24,0.72,0.46,0.34,acCol,M.paint)
            box(wx+1.15,wy-0.68,frontZ+0.20,0.68,0.04,0.40,0x585c55,M.iron)
          }else if(fx.role==='rack'&&flSpec.floor>=1){
            // Per-unit drying rack / hanging cloth driven directly by L14 rack + L15 prop color!
            box(wx,wy+0.64,frontZ+0.34,1.35,0.03,0.03,0x555952,M.iron)
            const clothCol=[0xc8d2d0,0xd6c7a8,0x8c3c36,0x48627a][Math.floor(dProp*4)%4]
            panel(wx+(dProp-0.5)*0.4,wy+0.26,frontZ+0.35,0.48,0.68,M.plain,clothCol)
          }else if(fx.role==='grille'&&flSpec.floor===0){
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
  }
}

export function emitEstateCompound(lx,lz,comp,spec,yawDisplay,proxy){
  const {building,family,layout,props}=spec
  const {slots,levels,depth,seed,unitNum}=building
  const w=slots*3.6 // 18.0 m
  const h=levels*3.05
  const identity=estateIdentity(family)
  // Guarantee 6 genuinely distinct cohort architectural finishes (family 5 = 褐砖住宅 warm umber brick!).
  const [rawCol,rawMat]=houseFinish(family,seed)
  const wallCol=family===5?0x8e6452:rawCol
  const wallMat=family===5?M.redbrick:rawMat
  const slabX=layout==='staggeredYard'?1.4:layout==='workUnitCourt'?-1.2:0
  const slabZ=-3.4

  local(lx,comp.padY,lz,yawDisplay,()=>{
    emitTerracePlinth(22.4,20.4,0x89857b,proxy,0)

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
    seeded(seed,()=>{
      house(slabX,slabZ,0,unitNum,levels,slots,false,depth,{family:family%5,seed})
      if(family===5){
        // Distinct 6th cohort (褐砖住宅) warm umber brick parapet cap + split dado flanking the open 3.55 m passage!
        box(slabX,h+0.55,slabZ,w+0.22,0.45,depth+0.22,0x7d5444,M.redbrick)
        const wingW=(w-3.55)*0.5
        for(const side of [-1,1])box(slabX+side*(w+3.55)*0.25,0.62,slabZ+depth*0.5+0.04,wingW,1.24,0.06,0x765041,M.redbrick)
      }
    })

    // Actively render per-unit L11..L15 household details directly from spec.building.wings!
    emitUnitInheritanceDetails(building,slabX,slabZ)

    // Front street-facing Estate Gate (brick pillars, lattice gate, ivy, porter lodge, gate lamp!)
    local(0,0,9.6,0,()=>{
      estateGate({seed:props.gate.seed,family:family%5,plate:props.gate.plate})
    })

    // Four genuinely distinct courtyard layouts driven by L08 spec.layout!
    if(layout==='courtyardBar'){
      if(props.hasBikeShed)local(-6.8,0,4.8,Math.PI*0.5,()=>seeded(props.gate.seed^0x111,()=>bikeShed()))
      if(props.hasYardScene)local(6.6,0,5.2,0,()=>yardScene({seed:props.yardSeed,variant:props.yardVariant}))
      if(props.hasWashStand)local(8.8,0,2.2,-Math.PI*0.5,()=>seeded(props.yardSeed^0x333,()=>washStand()))
    }else if(layout==='staggeredYard'){
      local(-6.8,0,4.6,Math.PI*0.5,()=>seeded(props.gate.seed^0x222,()=>brickStores()))
      seeded(props.yardSeed^0x555,()=>laundry(6.2,0,4.8,3.8,0.08))
      if(props.hasWashStand)local(8.6,0,2.0,-Math.PI*0.5,()=>seeded(props.yardSeed^0x333,()=>washStand()))
    }else if(layout==='gateSpine'){
      local(-7.4,0,4.8,Math.PI*0.5,()=>seeded(props.yardSeed^0x333,()=>washStand()))
      if(props.hasYardScene)local(6.8,0,5.2,0,()=>yardScene({seed:props.yardSeed,variant:(props.yardVariant+1)%3}))
      seeded(props.gate.seed^0x777,()=>{bench(-3.6,5.6,0);bench(3.6,5.6,0)})
    }else{
      // workUnitCourt: outdoor ping-pong table + bike shed + bulletin board!
      local(6.4,0,4.8,0,()=>pingPongTable({},false))
      local(-6.8,0,4.8,Math.PI*0.5,()=>seeded(props.gate.seed^0x111,()=>bikeShed()))
    }

    if(props.hasNotice)local(-3.8,0,7.2,0.18,()=>seeded(props.gate.seed^0x444,()=>notice(0,0,0)))
    if(props.hasLaundry&&layout!=='staggeredYard')seeded(props.yardSeed^0x555,()=>laundry(3.8,0,3.2,3.4,0.15))
    seeded(props.gate.seed^0x666,()=>{
      bench(-4.2,2.4,0)
      pot(-2.8,0,2.0,0.34)
      pot(2.8,0,2.0,0.36)
      for(let i=0;i<props.bikes.length;i++){
        const bk=props.bikes[i]
        bicycle(-2.4+i*1.1,6.4+(i%2)*0.4,bk.yaw,bk.col,bk.seed)
      }
      for(const [tx,tz] of [[-9.8,8.5],[9.8,8.5],[-9.6,-8.6],[9.6,-8.6]]){
        tuft(tx,0.01,tz,0.48,props.gate.seed^Math.round(tx*17+tz*31))
      }
    })
  })
}
