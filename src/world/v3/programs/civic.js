// Phase 3 Civic, Educational, Industrial, Park & Rural Village Compound Emitters (L08..L15).
// Emits grounded walkable terraces (ground() + entry steps), schools with full sports yard + seated gate wall,
// hospitals, cinemas, pocket parks, factories with matched 'cotton' enamel signboards, and rural hamlets!
import {local,seeded,rand,box,flat,panel,quad,triangle,column,solid,ground,M,FX} from '../../geometry.js'
import {hospital,cinema,school,flagPole,basketballHoop,schoolGate} from '../../districts/civic.js'
import {parkPavilion,parkWall,pingPongTable,flowerBed,parkPatch} from '../../districts/park.js'
import {yardScene} from '../../districts/estate-life.js'
import {bikeShed,washStand} from '../../districts/outbuildings.js'
import {oldLaneHouse,patchedWall} from '../../districts/oldlane.js'
import {deliveryTrike} from '../../districts/street-furniture.js'
import {iceCart} from '../../details/streetlife.js'
import {bench,bicycle,laundry,pot,tuft} from '../../props.js'
import {emitTerracePlinth} from './estate.js'
import {emitOrganicTree} from '../streetlife.js'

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

export function emitCivicCompound(lx,lz,comp,spec,yawDisplay,proxy){
  local(lx,comp.padY,lz,yawDisplay,()=>{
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
          local(-8.0,0,6.2,0,()=>bikeShed())
          bench(6.2,6.4,0)
          pot(-3.6,0,5.2,0.35)
          pot(3.6,0,5.2,0.35)
        })
      }
      return
    }

    if(spec.kind==='cinema'){
      emitTerracePlinth(24.0,22.4,0x85827a,proxy,0)
      local(0,0,-1.4,0,()=>cinema({palace:spec.palace},proxy))
      if(!proxy){
        seeded(spec.seed,()=>{
          local(-7.8,0,9.2,0.15,()=>iceCart())
          for(let k=0;k<4;k++)bicycle(4.6+k*1.15,9.4,0.12,k%2?0x26443d:0x443d35,spec.seed^k)
          bench(-3.4,9.6,0)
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
      local(-7.5,0,6.4,Math.PI*0.5,()=>basketballHoop({},proxy))
      local(7.5,0,6.4,-Math.PI*0.5,()=>basketballHoop({},proxy))
      local(0,0,-0.4,0,()=>{
        flagPole({},proxy)
        // Upper flag dais walkable top support (y=0.38, 1.4 x 1.4 m -> fixes 14 cm buried feet!)
        if(!proxy)ground(0,0.38,0,1.4,1.4)
      })
      local(0,0,11.8,0,()=>schoolGate({central:spec.central},proxy))
      emitOrganicTree(-10.4,0,1.8,spec.yardSeed^0x81,!proxy,{species:'plane',height:8.2})
      emitOrganicTree(10.4,0,1.8,spec.yardSeed^0x82,!proxy,{species:'camphor',height:7.8})
      if(!proxy){
        local(9.8,0,6.4,-Math.PI*0.5,()=>seeded(spec.yardSeed^0x11,()=>bikeShed()))
        local(-9.8,0,6.4,Math.PI*0.5,()=>pingPongTable({},false))
        seeded(spec.yardSeed^0x22,()=>{
          for(let k=0;k<3;k++)bicycle(6.8+k*1.05,11.2,0.1,0x2d4e47,spec.yardSeed^k)
        })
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
          if(!proxy)quad([x0,h+1.8,-d*0.5],[x1,h+1.8,-d*0.5],[x1,h,-d*0.5],[x0,h,-d*0.5],0x48585c,M.glass,FX.glass)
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
            box(wx,3.2,d*0.5+0.04,2.4,2.2,0.08,0x3d4b4f,M.glass,FX.glass)
            box(wx,2.05,d*0.5+0.08,2.55,0.12,0.16,0x8c877c,M.stone)
          }
          box(0,1.9,d*0.5+0.06,3.4,3.8,0.12,0x3c5c50,M.iron)
        }
      })
      if(!proxy){
        local(-7.2,0,6.6,0,()=>seeded(spec.seed^0x11,()=>bikeShed()))
        local(6.6,0,6.6,-0.25,()=>seeded(spec.seed^0x22,()=>deliveryTrike({style:spec.trikeStyle??1,cab:true})))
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
      local(-4.5,0,-1.8,0.03,()=>seeded(spec.seed,()=>oldLaneHouse({width:8.6,style:spec.style})))
      local(4.5,0,-1.5,-0.04,()=>seeded(spec.seed^0x5a,()=>oldLaneHouse({width:8.4,style:(spec.style+1)%4})))
      // Split front courtyard brick wall leaving a 4.0 m open lane gateway centered at x=0, z=5.8!
      local(-5.4,0,5.8,0,()=>seeded(spec.yardSeed^0x11,()=>patchedWall({width:6.8,style:spec.style})))
      local(5.4,0,5.8,0,()=>seeded(spec.yardSeed^0x12,()=>patchedWall({width:6.8,style:(spec.style+1)%4})))
      seeded(spec.yardSeed^0x22,()=>{
        local(4.8,0,2.8,-Math.PI*0.5,()=>washStand())
        laundry(-4.2,0,3.0,3.2,0.08)
        bicycle(-2.4,3.8,0.35,0x32524c,spec.yardSeed^1)
        pot(-5.6,0,4.6,0.38)
        pot(3.8,0,4.6,0.34)
        tuft(-6.4,0.01,5.2,0.55,spec.yardSeed^3)
        tuft(6.4,0.01,5.2,0.52,spec.yardSeed^4)
      })
    }else{
      local(0,0,-1.6,0,()=>seeded(spec.seed,()=>oldLaneHouse({width:spec.width,style:spec.style})))
      local(-4.4,0,5.8,0,()=>seeded(spec.yardSeed^0x11,()=>patchedWall({width:5.2,style:spec.style})))
      local(4.4,0,5.8,0,()=>seeded(spec.yardSeed^0x12,()=>patchedWall({width:5.2,style:(spec.style+1)%4})))
      seeded(spec.yardSeed^0x22,()=>{
        local(4.6,0,2.2,-Math.PI*0.5,()=>washStand())
        laundry(-3.6,0,2.8,2.8,0.1)
        bicycle(-1.8,3.6,0.35,0x32524c,spec.yardSeed^1)
        pot(-4.8,0,4.4,0.38)
        pot(3.8,0,4.4,0.34)
        tuft(-6.4,0.01,5.2,0.55,spec.yardSeed^3)
        tuft(6.4,0.01,5.2,0.52,spec.yardSeed^4)
      })
    }
  })
}
