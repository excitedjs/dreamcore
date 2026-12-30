// Pure 15-Level Compositional Semantic Seed Tree & Programme Spec (RFC §5.1–§5.3).
// Derives L08 Compound -> L09 Sub-zone -> L10 Building -> L11 Wing -> L12 Floor ->
// L13 Unit/Bay -> L14 Fixture/Sign -> L15 Prop/Flora/Wear with zero geometry side-effects.
// Changing any leaf (e.g. one tenant's curtain or prop) NEVER mutates sibling buildings, gates, roads or proxies!
import {child,unit,bits,pick} from '../seed.js'
import {stems} from '../../plates.js'
import {streetProgram} from '../../commerce.js'

export const COHORT_NAMES=Object.freeze([
  '红砖工房','红瓦粉墙','青砖里院','白瓷砖新村','黄墙板楼','褐砖住宅'
])

export const ESTATE_LAYOUTS=Object.freeze([
  'courtyardBar',  // 南北单栋带前院车棚水池
  'staggeredYard', // 错位小院带砖仓房与棋桌
  'gateSpine',     // 门卫院门居中+晾衣公告区
  'workUnitCourt', // 单位大院带乒乓球台与单车棚
])
export const COURT_LANE=3.0

// Find a seeded cyclic permutation that separates visual prop families as
// well as sign names. The cycle boundary is constrained too, so parcels can
// independently consume consecutive slots without introducing a repeat.
const tradeSchedules=new WeakMap()
function tradeSchedule(composition,pool){
  const cached=tradeSchedules.get(composition)
  if(cached)return cached
  const hash=i=>{
    let x=(composition.tradeSeed^Math.imul(i+1,0x9e3779b9))>>>0
    x=Math.imul(x^(x>>>16),0x85ebca6b);x=Math.imul(x^(x>>>13),0xc2b2ae35)
    return (x^(x>>>16))>>>0
  }
  const order=pool.map((_,i)=>i).sort((a,b)=>hash(a)-hash(b)||a-b)
  const result=[],used=new Set()
  const visit=()=>{
    if(result.length===pool.length)
      return pool[result[0]].variant!==pool[result.at(-1)].variant
    for(const i of order){
      if(used.has(i)||result.length&&pool[result.at(-1)].variant===pool[i].variant)continue
      used.add(i);result.push(i)
      if(visit())return true
      result.pop();used.delete(i)
    }
    return false
  }
  if(!visit())throw new Error('Shop program cannot separate adjacent visual families')
  tradeSchedules.set(composition,result)
  return result
}

const MARKET_PAIRS=[
  [{style:1,sign:'shopProduce',variant:'produce',levels:2},{style:1,sign:'noodle',variant:'food',levels:2}],
  [{style:1,sign:'shopProduce',variant:'produce',levels:2},{style:1,sign:'bun',variant:'food',levels:2}],
  [{style:1,sign:'shopProduce',variant:'produce',levels:2},{style:4,sign:'civicGoods',variant:'hardware',levels:2}],
]
const PROGRAM_POOLS={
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

const BLOCK_PROGRAMS={market:'菜市生活街',workshop:'修理铺街',leisure:'影像文化街',neighborhood:'街坊便民街'}

// Preview the same lightweight tenant choices used by the building spec.
// Rotations change a scheduled block's cyclic order, not its programme.
function commerceSelection(comp,frontZone,extraRotation=comp.composition?.cornerRotation??0){
  const trade=comp.composition?.trade
  const prog=Object.hasOwn(BLOCK_PROGRAMS,trade)?{id:trade,name:BLOCK_PROGRAMS[trade]}:streetProgram(comp.node.a)
  const pool=PROGRAM_POOLS[prog.id]??PROGRAM_POOLS.neighborhood
  const count=(comp.w??19.8)>=22?3:2
  const scheduled=Number.isInteger(comp.tradeOffset)&&comp.composition
  const schedule=scheduled?tradeSchedule(comp.composition,pool):null
  const radioSlot=scheduled&&Number.isInteger(comp.composition.serviceOffset)?schedule.findIndex(i=>pool[i].sign==='radio'):-1
  const rotation=(radioSlot<0?0:radioSlot-comp.composition.serviceOffset)+extraRotation
  const base=scheduled?((comp.tradeOffset+rotation)%pool.length+pool.length)%pool.length:bits(frontZone,'slotBase',0)%pool.length
  const stride=scheduled?1:1+(bits(frontZone,'slotStep',0)%(pool.length-1))
  const used=new Set(),selected=[]
  for(let s=0;s<count;s++){
    let t
    if(comp.kind==='market'&&s<2)t=MARKET_PAIRS[bits(frontZone,'mp',0)%MARKET_PAIRS.length][s]
    else{
      let slot=(base+s*stride)%pool.length
      while(used.has(pool[schedule?schedule[slot]:slot].sign))slot=(slot+1)%pool.length
      t=pool[schedule?schedule[slot]:slot]
    }
    used.add(t.sign);selected.push(t)
  }
  let corner
  if(comp.corner&&comp.kind==='commerce'){
    const variants=new Set(selected.map(s=>s.variant))
    const available=items=>items.filter(t=>!used.has(t.sign)&&!variants.has(t.variant))
    const options=available(pool),fallback=available(PROGRAM_POOLS.neighborhood)
    corner=pick(comp.node,options.length?options:fallback,'cornerTenant')
  }
  return {prog,pool,selected,corner}
}

export function cornerTradeChoices(comp,rotation=comp.composition?.cornerRotation??0){
  const selection=commerceSelection(comp,child(comp.node,'zone','frontage',0),rotation)
  const edge=comp.corner.side>0?selection.selected.at(-1):selection.selected[0]
  return {main:edge.sign,side:selection.corner.sign,period:selection.pool.length}
}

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
    const {court}=comp
    const nameIndex=court?(court.seed>>>0)%stems.length:stemIdx
    const name=`${stems[nameIndex]}新村`
    const plateId=`estate${nameIndex}`
    const layout=court?ESTATE_LAYOUTS[(court.seed>>>8)%ESTATE_LAYOUTS.length]:pick(cNode,ESTATE_LAYOUTS,'layout',0)
    const gateZone=rec(child(cNode,'zone','gate',0))
    const courtZone=rec(child(cNode,'zone','courtyard',0))
    const serviceZone=rec(child(cNode,'zone','service',0))

    const b0=rec(child(courtZone,'building',0))
    const slots=court&&comp.w>=33.9?9:court&&comp.w>=25.9?7:5
    const levels=court?3+(court.index+(court.seed>>>16))%3:3+Math.floor(unit(b0,'floors',0)*3)
    const width=court?comp.w-2.04-unit(b0,'width',0)*.26:slots*3.6
    const depth=court?Math.min(17.2,comp.d-6.79-unit(b0,'depth',0)*.20):9.2+unit(b0,'depth',0)*.6
    const unitNum=court?court.index%64:bits(b0,'unitPlate',0)%24
    const offset=(unit(b0,'offset',0)*2-1)*.16
    const setback=1.07+unit(b0,'setback',0)*.31

    // L11 Wings -> L12 Floors -> L13 Households -> L14 Fixtures -> L15 Details/Wear (ALWAYS populated identically regardless of collectTrace!)
    const wings=[]
    for(let w=0;w<2;w++){
      const wNode=rec(child(b0,'wing',w===0?'west':'east',w))
      const floorSpecs=[]
      for(let fl=0;fl<levels;fl++){
        const flNode=rec(child(wNode,'floor',fl))
        const units=[]
        const baysPerWing=w===0?(slots+1)/2:(slots-1)/2
        for(let bay=0;bay<baysPerWing;bay++){
          const uNode=rec(child(flNode,'unit',w===0?'front':'rear',bay))
          const curtain=bits(uNode,'curtain',0)%9
          const occupied=unit(uNode,'occ',0)<0.86
          const fixtures=[]
          for(const fRole of ['casement','grille','ac','rack']){
            const fNode=rec(child(uNode,'fixture',fRole,0))
            const facadeFixture=!court||fl>0||(fRole!=='ac'&&fRole!=='rack')
            const present=facadeFixture&&unit(fNode,'on',0)<(fRole==='casement'?1:fRole==='ac'?0.28:0.48)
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

    const entry={standX:0,standZ:(comp.d??20.4)*.5+3.0,lookX:0,lookZ:4.0,lookY:3.2}
    if(court?.gate)Object.assign(entry,{lookZ:comp.d*.5-2.2,lookY:2.8})
    const hasBikeShed=unit(shedNode,'on',0)<0.82, hasBrickStores=unit(storeNode,'on',0)<0.68
    const workZ=court?(setback+depth+.45-COURT_LANE-.19)*.5:0
    const shedKind=!court||court.gate?null:
      hasBikeShed&&(layout==='workUnitCourt'||court.index%3===1)?'bikes':
      hasBrickStores&&court.index%3===2?'stores':null
    const shed=shedKind?{
      kind:shedKind,x:(court.index%2===0?-1:1)*comp.w*.25,z:workZ+.02,yaw:0,width:5.12,depth:1.76,
    }:null
    return {
      kind:'estate',
      id:cNode.id,
      institutionId:`estate/${court?.id??cNode.a}`,
      displayName:name,
      plateId,
      shortLabel:name,
      family,
      cohortName:COHORT_NAMES[family],
      layout,
      building:{id:b0.id,seed:b0.a,slots,width,levels,depth,unitNum,wings,...(court?{offset,setback}:{})},
      entry,
      props:{
        gate:{id:gateNode.id,seed:court?.seed??gateNode.a,plate:plateId,family},
        hasBikeShed,
        hasBrickStores,
        ...(court?{workZ,shed}:{}),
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
    const frontZone=rec(child(cNode,'zone','frontage',0))
    const stallZone=rec(child(cNode,'zone','stalls',0))
    // Distinct 1990s shops matched to the street program / market theme.
    // Never duplicate the same trade, never emit a second conflicting market name (marketSign='和平菜场') inside
    // a named bazaar arch ('向阳菜场'), and never put noodle/photo shops inside a 修理铺街!
    const {prog,selected,corner}=commerceSelection(comp,frontZone)
    const shops=[]
    // Wider plots support three smaller rental fronts; leave room for their
    // small rotation and the shared 0.22 m gaps at the plot edges.
    const plotWidth=comp.w??19.8
    const shopCount=plotWidth>=22.0?3:2
    // Only surveyed ordinary frontages may request a joined shelter. The
    // emitter independently rejects unsuitable geometry and keeps the
    // original individual awnings when no safe pair fits.
    const shadeRun=comp.kind==='commerce'&&comp.frontage!=null&&!comp.corner&&['canvas','metal'].includes(comp.composition?.shade)&&
      unit(cNode,'sharedShade')<.48?{start:bits(cNode,'shadePair')%(shopCount-1),count:2,
        style:comp.composition.shade,seed:bits(cNode,'shadeShelter')}:null
    const availableWidth=plotWidth-1.1-0.22*(shopCount-1)
    for(let s=0;s<shopCount;s++){
      const bNode=rec(child(frontZone,'building',s))
      const uNode=rec(child(bNode,'unit','shop',0))
      const t=selected[s]
      const signNode=rec(child(uNode,'fixture','sign',0))
      const wearNode=rec(child(signNode,'detail','wear',0))
      shops.push({
        id:bNode.id,
        seed:bNode.a,
        width:availableWidth/shopCount+(s-(shopCount-1)*0.5)*0.5*(unit(frontZone,'widthSkew',0)-0.5),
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
    // The perpendicular corner wing is a separate tenant, not a second
    // sign for the end shop. Prefer the block's trade palette, then a nearby
    // everyday service if the main wing already covers all of its families.
    let cornerShop
    if(comp.corner&&comp.kind==='commerce'){
      const t=corner
      const bNode=rec(child(frontZone,'building','corner'))
      const uNode=rec(child(bNode,'unit','shop',0))
      const signNode=rec(child(uNode,'fixture','sign',0))
      const wearNode=rec(child(signNode,'detail','wear',0))
      cornerShop={id:bNode.id,seed:bNode.a,width:6,levels:t.levels,style:t.style,
        sign:t.sign,variant:t.variant,family,dz:0,dyaw:0,wear:unit(wearNode,'v',0)}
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
      ...(shadeRun?{shadeRun}:{}),
      ...(cornerShop?{cornerShop}:{}),
      ...(comp.openBlock?{openBlock:comp.openBlock}:{}),
      ...(comp.corner?{corner:comp.corner}:{}),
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

  // Large campus zones carry stable, independently addressed semantic seeds down to L15.
  const campusSeeds=()=>Object.fromEntries(['gate','yard','service'].map(role=>{
    const zone=rec(child(cNode,'zone',role,0))
    const building=rec(child(zone,'building',0))
    const wing=rec(child(building,'wing',role,0))
    const floor=rec(child(wing,'floor',0))
    const unitNode=rec(child(floor,'unit',role,0))
    const fixture=rec(child(unitNode,'fixture',role,0))
    const detail=rec(child(fixture,'detail',role,0))
    return [role,detail.a]
  }))

  if(comp.kind==='hospital'){
    const bNode=rec(child(cNode,'building',0))
    const large=comp.large===true
    const campus=large?campusSeeds():null
    return {
      kind:'hospital',
      id:cNode.id,
      institutionId:`hospital/${cNode.a}`,
      displayName:large?`${comp.countyName}人民医院`:`${comp.countyName}卫生院`,
      plateId:large?'hospitalCounty':'hospitalClinic',
      shortLabel:large?'人民医院':'卫生院',
      large,
      entry:large?{standX:0,standZ:25.5,lookX:0,lookZ:0,lookY:4.2}:{standX:0,standZ:12.4,lookX:0,lookZ:0,lookY:4.2},
      ...(large?{campus}:{}),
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
    const large=comp.large===true
    const campus=large?campusSeeds():null
    return {
      kind:'school',
      id:cNode.id,
      institutionId:`school/${cNode.a}`,
      displayName:central?`${comp.countyName}中心小学`:`${comp.countyName}第一小学`,
      plateId:central?'schoolCentral':'schoolFirst',
      shortLabel:central?'中心小学':'第一小学',
      large,
      central,
      // Aim at the entrance gate in local +Z.
      entry:large?{standX:0,standZ:25.5,lookX:0,lookZ:20,lookY:3.2}:{standX:0,standZ:16.2,lookX:0,lookZ:8.0,lookY:3.2},
      ...(large?{campus}:{}),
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
    const large=comp.large===true
    const campus=large?campusSeeds():null
    return {
      kind:'factory',
      id:cNode.id,
      institutionId:`factory/${cNode.a}`,
      // Matches the literal printed enamel signboard on the factory gate ('cotton' = 市第二棉纺织厂)!
      displayName:'市第二棉纺织厂',
      plateId:'cotton',
      shortLabel:'市第二棉纺织厂',
      entry:large?{standX:0,standZ:25.5,lookX:0,lookZ:18,lookY:4.0}:{standX:0,standZ:12.8,lookX:0,lookZ:0,lookY:4.0},
      ...(large?{large,campus}:{}),
      seed:bNode.a,
      family,
      trace,
    }
  }

  if(comp.kind==='infill'){
    const zone=rec(child(cNode,'zone',comp.use))
    const building=rec(child(zone,'building',0))
    const label=comp.use==='shop'?'沿街店铺':comp.use==='home'?'里巷民居':'修理工棚'
    return {kind:comp.kind,id:cNode.id,institutionId:'infill/'+cNode.a,seed:building.a,shortLabel:label,displayName:label,
      entry:{standX:0,standZ:comp.d/2-.08,lookX:0,lookZ:0,lookY:1.6},trace}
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
