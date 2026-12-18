// Pure 15-Level Compositional Semantic Seed Tree & Programme Spec (RFC §5.1–§5.3).
// Derives L08 Compound -> L09 Sub-zone -> L10 Building -> L11 Wing -> L12 Floor ->
// L13 Unit/Bay -> L14 Fixture/Sign -> L15 Prop/Flora/Wear with zero geometry side-effects.
// Changing any leaf (e.g. one tenant's curtain or prop) NEVER mutates sibling buildings, gates, roads or proxies!
import {child,unit,bits,pick} from '../seed.js'
import {stems} from '../../plates.js'
import {tenancy,streetProgram} from '../../commerce.js'

export const COHORT_NAMES=Object.freeze([
  '红砖工房','红瓦粉墙','青砖里院','白瓷砖新村','黄墙板楼','褐砖住宅'
])

export const ESTATE_LAYOUTS=Object.freeze([
  'courtyardBar',  // 南北单栋带前院车棚水池
  'staggeredYard', // 错位小院带砖仓房与棋桌
  'gateSpine',     // 门卫院门居中+晾衣公告区
  'workUnitCourt', // 单位大院带乒乓球台与单车棚
])

const CIVIC_SHOP_SPECS=Object.freeze([
  {variant:0,institutionId:'post',displayName:'邮电局',plateId:'civicPost',shortLabel:'中国邮电'},
  {variant:1,institutionId:'coop',displayName:'供销社',plateId:'civicCoop',shortLabel:'供销合作社'},
  {variant:2,institutionId:'books',displayName:'新华书店',plateId:'civicBooks',shortLabel:'新华书店'},
])

// Build complete 15-level semantic spec + explicit trace for ANY L08 Compound.
// When `trace=true`, enumerates every instantiated L09..L15 semantic address (hundreds per estate!).
export function buildCompoundSpec(comp,{collectTrace=false}={}){
  const cNode=comp.node // L08 Compound node (descended from World->Region->Geo->Basin->County->Sector->District->Compound)
  const trace=collectTrace?[cNode.id]:null
  const rec=n=>{if(trace)trace.push(n.id);return n}

  const family=comp.cohort%6
  const stemIdx=bits(cNode,'stem',0)%stems.length
  const stemName=stems[stemIdx]

  if(comp.kind==='estate'){
    const layout=pick(cNode,ESTATE_LAYOUTS,'layout',0)
    const gateZone=rec(child(cNode,'zone','gate',0))
    const courtZone=rec(child(cNode,'zone','courtyard',0))
    const serviceZone=rec(child(cNode,'zone','service',0))

    // L10 Building slab (5 bays = 18.0 m x 9.4 m fits cleanly with rich Dongfeng courtyard in front!)
    const b0=rec(child(courtZone,'building',0))
    const slots=5
    const levels=3+Math.floor(unit(b0,'floors',0)*3) // 3..5 storeys
    const depth=9.2+unit(b0,'depth',0)*0.6
    const unitNum=bits(b0,'unitPlate',0)%24

    // L11 Wings -> L12 Floors -> L13 Households -> L14 Fixtures -> L15 Details/Wear (ALWAYS populated identically regardless of collectTrace!)
    const wings=[]
    for(let w=0;w<2;w++){
      const wNode=rec(child(b0,'wing',w===0?'west':'east',w))
      const floorSpecs=[]
      for(let fl=0;fl<levels;fl++){
        const flNode=rec(child(wNode,'floor',fl))
        const units=[]
        const baysPerWing=w===0?3:2
        for(let bay=0;bay<baysPerWing;bay++){
          const uNode=rec(child(flNode,'unit',w===0?'front':'rear',bay))
          const curtain=bits(uNode,'curtain',0)%9
          const occupied=unit(uNode,'occ',0)<0.86
          const fixtures=[]
          for(const fRole of ['casement','grille','ac','rack']){
            const fNode=rec(child(uNode,'fixture',fRole,0))
            const present=unit(fNode,'on',0)<(fRole==='casement'?1:fRole==='ac'?0.28:0.48)
            const details=[]
            if(present){
              for(const dRole of ['wear','prop']){
                const dNode=rec(child(fNode,'detail',dRole,0))
                details.push({id:dNode.id,role:dRole,v:unit(dNode,'val',0)})
              }
            }
            fixtures.push({id:fNode.id,role:fRole,present,details})
          }
          units.push({id:uNode.id,curtain,occupied,fixtures})
        }
        floorSpecs.push({id:flNode.id,floor:fl,units})
      }
      wings.push({id:wNode.id,floors:floorSpecs})
    }

    // L14/L15 Courtyard Dongfeng domestic props (each independently seeded under its own L09 sub-zone!)
    const gateNode=rec(child(gateZone,'fixture','estateGate',0))
    const shedNode=rec(child(serviceZone,'fixture','bikeShed',0))
    const storeNode=rec(child(serviceZone,'fixture','brickStores',0))
    const washNode=rec(child(serviceZone,'fixture','washStand',0))
    const chessNode=rec(child(courtZone,'fixture','yardScene',0))
    const noticeNode=rec(child(gateZone,'fixture','notice',0))
    const laundryNode=rec(child(courtZone,'fixture','laundry',0))
    const bikes=[]
    for(let k=0;k<3;k++){
      const bn=rec(child(serviceZone,'detail','bicycle',k))
      bikes.push({id:bn.id,seed:bn.a,yaw:(unit(bn,'yaw',0)-0.5)*0.5,col:pick(bn,[0x243d3a,0x345854,0x453e36,0x50574b],'col',0)})
    }

    return {
      kind:'estate',
      id:cNode.id,
      institutionId:`estate/${cNode.a}`,
      displayName:`${stemName}新村`,
      plateId:`estate${stemIdx}`,
      shortLabel:`${stemName}新村`,
      family,
      cohortName:COHORT_NAMES[family],
      layout,
      building:{id:b0.id,seed:b0.a,slots,levels,depth,unitNum,wings},
      entry:{standX:0,standZ:(comp.d??20.4)*0.5+3.0,lookX:0,lookZ:4.0,lookY:3.2},
      props:{
        gate:{id:gateNode.id,seed:gateNode.a,plate:`estate${stemIdx}`,family},
        hasBikeShed:unit(shedNode,'on',0)<0.82,
        hasBrickStores:unit(storeNode,'on',0)<0.68,
        hasWashStand:unit(washNode,'on',0)<0.78,
        hasYardScene:unit(chessNode,'on',0)<0.85,
        yardVariant:bits(chessNode,'var',0)%3,
        yardSeed:chessNode.a,
        hasNotice:unit(noticeNode,'on',0)<0.75,
        hasLaundry:unit(laundryNode,'on',0)<0.80,
        bikes,
      },
      trace,
    }
  }

  if(comp.kind==='commerce'||comp.kind==='market'){
    const prog=streetProgram(cNode.a)
    const frontZone=rec(child(cNode,'zone','frontage',0))
    const stallZone=rec(child(cNode,'zone','stalls',0))
    // Two DISTINCT side-by-side 1990s highStreet shops matched STRICTLY to the street program / market theme!
    // Never duplicate the same trade, never emit a second conflicting market name (marketSign='和平菜场') inside
    // a named bazaar arch ('向阳菜场'), and never put noodle/photo shops inside a 修理铺街!
    const marketPairs=[
      [{style:1,sign:'shopProduce',variant:'produce',levels:2},{style:1,sign:'noodle',variant:'food',levels:2}],
      [{style:1,sign:'shopProduce',variant:'produce',levels:2},{style:1,sign:'bun',variant:'food',levels:2}],
      [{style:1,sign:'shopProduce',variant:'produce',levels:2},{style:4,sign:'civicGoods',variant:'hardware',levels:2}],
    ]
    const programPools={
      market:[
        {style:1,sign:'shopProduce',variant:'produce',levels:2},
        {style:1,sign:'noodle',variant:'food',levels:2},
        {style:1,sign:'bun',variant:'food',levels:2},
        {style:1,sign:'food',variant:'food',levels:2},
        {style:4,sign:'civicGoods',variant:'hardware',levels:2},
        {style:4,sign:'pharmacy',variant:'clinic',levels:2},
        {style:2,sign:'barber',variant:'barber',levels:2},
      ],
      workshop:[
        {style:3,sign:'workshop',variant:'repair',levels:2},
        {style:3,sign:'locks',variant:'repair',levels:2},
        {style:0,sign:'electric',variant:'electronics',levels:2},
        {style:0,sign:'radio',variant:'electronics',levels:2},
        {style:4,sign:'supply',variant:'hardware',levels:2},
        {style:4,sign:'civicGoods',variant:'hardware',levels:2},
      ],
      leisure:[
        {style:0,sign:'video',variant:'arcade',levels:2},
        {style:5,sign:'civicBooks',variant:'books',levels:2},
        {style:5,sign:'civicNews',variant:'books',levels:2},
        {style:5,sign:'book',variant:'books',levels:2},
        {style:0,sign:'photo',variant:'photo',levels:2},
        {style:0,sign:'radio',variant:'electronics',levels:2},
        {style:5,sign:'shopTailor',variant:'tailor',levels:2},
      ],
      neighborhood:[
        {style:4,sign:'pharmacy',variant:'clinic',levels:2},
        {style:2,sign:'barber',variant:'barber',levels:2},
        {style:5,sign:'wash',variant:'laundry',levels:2},
        {style:5,sign:'shopTailor',variant:'tailor',levels:2},
        {style:1,sign:'shopProduce',variant:'produce',levels:2},
        {style:4,sign:'supply',variant:'hardware',levels:2},
        {style:1,sign:'noodle',variant:'food',levels:2},
        {style:1,sign:'food',variant:'food',levels:2},
      ],
    }
    const pool=programPools[prog.id]??programPools.neighborhood
    const shops=[]
    // 2 tight shoulder-to-shoulder highStreet storefronts per 20 m Dongfeng lot (= 6 continuous storefronts per 72 m block!)
    // with authentic Dongfeng organic depth stagger (+-0.45 m) & yaw micro-jitter (+-0.03 rad) like streets.js!
    const shopCount=2
    const baseSlot=bits(frontZone,'slotBase',0)%pool.length
    const strideSlot=1+(bits(frontZone,'slotStep',0)%(pool.length-1))
    const usedSigns=new Set()
    for(let s=0;s<shopCount;s++){
      const bNode=rec(child(frontZone,'building',s))
      const uNode=rec(child(bNode,'unit','shop',0))
      let t
      if(comp.kind==='market'){
        t=marketPairs[bits(frontZone,'mp',0)%marketPairs.length][s]
      }else{
        let idx=(baseSlot+s*strideSlot)%pool.length
        while(usedSigns.has(pool[idx].sign))idx=(idx+1)%pool.length
        t=pool[idx]
        usedSigns.add(t.sign)
      }
      const signNode=rec(child(uNode,'fixture','sign',0))
      const wearNode=rec(child(signNode,'detail','wear',0))
      shops.push({
        id:bNode.id,
        seed:bNode.a,
        width:comp.kind==='commerce'?(8.8+unit(bNode,'w',0)*0.9):(9.0+unit(bNode,'w',0)*0.8),
        levels:Math.min(4,Math.max(2,t.levels+(unit(bNode,'lv',0)<0.38?1:0))),
        style:t.style,
        sign:t.sign,
        variant:t.variant,
        family,
        dz:(unit(bNode,'dz',0)-0.5)*0.85,
        dyaw:(unit(bNode,'dy',0)-0.5)*0.055,
        wear:unit(wearNode,'v',0),
      })
    }
    const cartNode=rec(child(stallZone,'detail','iceCart',0))
    const trikeNode=rec(child(stallZone,'detail','trike',0))
    return {
      kind:comp.kind,
      id:cNode.id,
      institutionId:`${comp.kind}/${cNode.a}`,
      displayName:comp.kind==='market'?`${stemName}菜场`:`${comp.countyName}${prog.name}`,
      plateId:comp.kind==='market'?`bazaar${stemIdx}`:shops[0].sign,
      shortLabel:comp.kind==='market'?`${stemName}菜场`:prog.name,
      family,
      programId:prog.id,
      shops,
      entry:{standX:0,standZ:11.6,lookX:0,lookZ:0,lookY:3.4},
      hasIceCart:unit(cartNode,'on',0)<0.55,
      hasTrike:unit(trikeNode,'on',0)<0.68,
      trikeStyle:bits(trikeNode,'st',0)%3,
      trikeCab:unit(trikeNode,'cab',0)<0.35,
      stallSeed:stallZone.a,
      trace,
    }
  }

  if(comp.kind==='civicShop'){
    const chosen=pick(cNode,CIVIC_SHOP_SPECS,'civicKind',0)
    const bNode=rec(child(cNode,'building',0))
    const propNode=rec(child(cNode,'zone','forecourt',0))
    return {
      kind:'civicShop',
      id:cNode.id,
      ...chosen,
      displayName:`${comp.countyName}${chosen.displayName}`,
      entry:{standX:0,standZ:11.2,lookX:0,lookZ:0,lookY:3.6},
      seed:bNode.a,
      propSeed:propNode.a,
      trace,
    }
  }

  if(comp.kind==='hospital'){
    const bNode=rec(child(cNode,'building',0))
    const large=false
    return {
      kind:'hospital',
      id:cNode.id,
      institutionId:`hospital/${cNode.a}`,
      displayName:`${comp.countyName}卫生院`,
      plateId:'hospitalClinic',
      shortLabel:'卫生院',
      large,
      entry:{standX:0,standZ:12.4,lookX:0,lookZ:0,lookY:4.2},
      seed:bNode.a,
      trace,
    }
  }

  if(comp.kind==='cinema'){
    const bNode=rec(child(cNode,'building',0))
    const palace=unit(bNode,'palace',0)<0.42
    return {
      kind:'cinema',
      id:cNode.id,
      institutionId:`cinema/${cNode.a}`,
      displayName:palace?`${comp.countyName}工人文化宫`:`${comp.countyName}人民电影院`,
      plateId:palace?'cinemaCulture':'cinemaPeople',
      shortLabel:palace?'工人文化宫':'人民电影院',
      palace,
      entry:{standX:0,standZ:14.6,lookX:0,lookZ:2.0,lookY:4.5},
      seed:bNode.a,
      trace,
    }
  }

  if(comp.kind==='school'){
    const bNode=rec(child(cNode,'building',0))
    const yardZone=rec(child(cNode,'zone','playground',0))
    const central=unit(bNode,'central',0)<0.45
    return {
      kind:'school',
      id:cNode.id,
      institutionId:`school/${cNode.a}`,
      displayName:central?`${comp.countyName}中心小学`:`${comp.countyName}第一小学`,
      plateId:central?'schoolCentral':'schoolFirst',
      shortLabel:central?'中心小学':'第一小学',
      large:false,
      central,
      // Aim directly at the centered schoolGate socket at local x=0, z=+11.8!
      entry:{standX:0,standZ:16.2,lookX:0,lookZ:8.0,lookY:3.2},
      seed:bNode.a,
      yardSeed:yardZone.a,
      trace,
    }
  }

  if(comp.kind==='park'){
    const courtZone=rec(child(cNode,'zone','garden',0))
    const variant=bits(courtZone,'var',0)%3
    return {
      kind:'park',
      id:cNode.id,
      institutionId:`park/${cNode.a}`,
      displayName:`${comp.countyName}街心公园`,
      plateId:'parkGate',
      shortLabel:'街心公园',
      variant,
      entry:{standX:0,standZ:(comp.d??20.4)*0.5+3.0,lookX:0,lookZ:2.0,lookY:2.6},
      seed:courtZone.a,
      trace,
    }
  }

  if(comp.kind==='factory'){
    const bNode=rec(child(cNode,'building',0))
    return {
      kind:'factory',
      id:cNode.id,
      institutionId:`factory/${cNode.a}`,
      // Matches the literal printed enamel signboard on the factory gate ('cotton' = 市第二棉纺织厂)!
      displayName:'市第二棉纺织厂',
      plateId:'cotton',
      shortLabel:'市第二棉纺织厂',
      entry:{standX:0,standZ:12.8,lookX:0,lookZ:0,lookY:4.0},
      seed:bNode.a,
      family,
      trace,
    }
  }

  // Rural village hamlet (curved-tile oldLaneHouse + courtyard wall + domestic props)
  const bNode=rec(child(cNode,'building',0))
  const yardZone=rec(child(cNode,'zone','yard',0))
  return {
    kind:'hamlet',
    id:cNode.id,
    institutionId:`hamlet/${cNode.a}`,
    displayName:`${stemName}村`,
    plateId:null,
    shortLabel:`${stemName}村`,
    width:8.5+unit(bNode,'w',0)*2.5,
    style:bits(bNode,'st',0)%4,
    seed:bNode.a,
    yardSeed:yardZone.a,
    hasSecondCottage:unit(yardZone,'c2',0)<0.45,
    trace,
  }
}
