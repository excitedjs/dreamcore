// Phase 3 Commercial Street, Open Market & Civic Shop Emitters (L08..L15).
// Drives authentic highStreet() shops, striped tarpaulin marketTent/marketStall + bazaar enamel archway,
// civicShop() (邮电局 / 供销合作社 / 新华书店), deliveryTrike(), iceCart(), and bicycles!
import {local,seeded,box,panel,solid,M,FX} from '../../geometry.js'
import {highStreet} from '../../districts/highstreet.js'
import {civicShop} from '../../districts/civic.js'
import {marketStall,marketTent,deliveryTrike} from '../../districts/street-furniture.js'
import {iceCart} from '../../details/streetlife.js'
import {bench,bicycle,notice,pot} from '../../props.js'
import {emitTerracePlinth} from './estate.js'

export function emitCommerceCompound(lx,lz,comp,spec,yawDisplay,proxy){
  local(lx,comp.padY,lz,yawDisplay,()=>{
    if(spec.kind==='civicShop'){
      emitTerracePlinth(23.2,14.8,0x8b877e,proxy,0)
      local(0,0,-1.2,0,()=>civicShop({variant:spec.variant},proxy))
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

    // Commerce / Market compound: two DISTINCT highStreet storefronts + rich street-level market life!
    const s0=spec.shops[0], s1=spec.shops[1]
    const totalW=s0.width+s1.width+0.6
    const padW=Math.max(21.6,totalW+1.2), padD=16.4
    emitTerracePlinth(padW,padD,0x858279,proxy,0)

    if(proxy){
      // Exact rear-core ground floor (matches highStreet block depth 5.94 at z=-0.53!) + upper storeys;
      // ALL recessed doors, shopfront piers, sidewalk wares, market stalls & arch pillars emit 1:1 from shared physics!
      const x0=-s1.width*0.5-0.25, x1=s0.width*0.5+0.25
      const h0=4.2+(s0.levels-1)*2.95, h1=4.2+(s1.levels-1)*2.95
      box(x0,1.395,-3.13,s0.width-0.16,2.79,5.94,0xa69278,M.brick,FX.wall)
      box(x0,2.79+(h0-2.79)*0.5,-2.6,s0.width-0.16,h0-2.79,7.0,0xb4a995,M.plaster,FX.wall)
      box(x1,1.395,-3.13,s1.width-0.16,2.79,5.94,0xa69278,M.brick,FX.wall)
      box(x1,2.79+(h1-2.79)*0.5,-2.6,s1.width-0.16,h1-2.79,7.0,0xa79e8d,M.plaster,FX.wall)
      if(spec.kind==='market'){
        box(0,3.65,7.6,5.2,0.92,0.28,0x934328,M.paint)
      }
      return
    }

    const x0=-s1.width*0.5-0.25, x1=s0.width*0.5+0.25
    local(x0,0,-2.6,0,()=>seeded(s0.seed,()=>highStreet({
      width:s0.width,levels:s0.levels,style:s0.style,sign:s0.sign,variant:s0.variant,family:s0.family%5,seed:s0.seed,
    })))
    local(x1,0,-2.6,0,()=>seeded(s1.seed,()=>highStreet({
      width:s1.width,levels:s1.levels,style:s1.style,sign:s1.sign,variant:s1.variant,family:s1.family%5,seed:s1.seed,
    })))

    // L15 Forecourt & Market Life!
    if(spec.kind==='market'){
      // Overhead 1990s Market Arch bearing the compound's exact bazaar0..19 enamel plaque (fixes Seed 9!)
      for(const s of [-1,1]){
        box(s*2.35,1.8,7.6,0.34,3.6,0.34,0x8f3f2d,M.redbrick)
        solid(s*2.35,1.8,7.6,0.38,3.6,0.38)
      }
      box(0,3.65,7.6,5.2,0.92,0.28,0x934328,M.paint)
      panel(0,3.65,7.76,3.4,0.82,spec.plateId,0xffffff)
      panel(0,3.65,7.44,3.4,0.82,spec.plateId,0xffffff)
      local(-4.8,0,4.2,0.06,()=>seeded(spec.stallSeed^0x11,()=>marketTent({style:0})))
      local(4.8,0,4.2,-0.08,()=>seeded(spec.stallSeed^0x22,()=>marketStall({style:1})))
      local(7.8,0,5.6,-0.35,()=>seeded(spec.stallSeed^0x33,()=>deliveryTrike({style:spec.trikeStyle,cab:false})))
    }else{
      if(spec.hasIceCart){
        local(-5.4,0,4.4,0.22,()=>seeded(spec.stallSeed^0x44,()=>iceCart()))
      }
      if(spec.hasTrike){
        local(5.8,0,4.8,-0.35,()=>seeded(spec.stallSeed^0x55,()=>deliveryTrike({style:spec.trikeStyle,cab:spec.trikeCab})))
      }
      seeded(spec.stallSeed^0x66,()=>{
        bicycle(-1.8,4.6,0.3,0x2b4d46,spec.stallSeed^1)
        bicycle(1.6,4.8,-0.25,0x494037,spec.stallSeed^2)
        bench(-8.2,4.4,0)
      })
    }
  })
}
