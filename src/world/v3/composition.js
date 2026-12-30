// Block-scale character is chosen before individual lots.  Context restricts
// the palette; the district address, not tile load order, chooses within it.
import {pick,bits} from './seed.js'
import {toQ} from './frame.js'
import {cornerTradeChoices} from './programs/spec.js'

// Different atlas IDs can carry identical lettering. Keep the alias policy
// here so junction coordination compares the names a visitor actually sees.
export function canonicalShopSign(id){return id==='clinic'?'photo':id}

export function blockComposition(county,block,distance){
  const near=distance<195
  const character=block.sector==='industry'?'workUnit':
    block.band<0?'riverside':block.sector==='oldStreet'?'oldStreet':
    block.sector==='civicEdu'?'civic':'residential'
  let choices=near?['market','neighborhood','leisure','workshop']:['neighborhood','neighborhood','workshop']
  if(block.corner==='market')choices=['market']
  else if(block.corner==='cinema')choices=['leisure']
  else if(character==='workUnit'||county.archetype==='factoryTown')choices=['workshop','workshop','neighborhood']
  else if(character==='riverside'||county.archetype==='marketAgri')choices=['market','market','neighborhood']
  const shades=character==='workUnit'?['metal','metal','canvas']:
    character==='riverside'||character==='oldStreet'?['canvas','canvas','metal']:['canvas','metal']
  return Object.freeze({character,trade:pick(block.node,choices,'blockTrade'),tradeSeed:bits(block.node,'tradeSchedule'),
    shade:pick(block.node,shades,'sharedShade')})
}

// Coordinate whole blocks around the junction. A block is scored once even
// if it owns multiple corners; its trade pool and the pinned service remain.
// Quantized squared distance and canonical IDs make ties independent of
// traversal order and platform sort locale.
export function coordinateCornerTrades(groups,center){
  if(!center)return
  const distance=p=>{
    const x=toQ(p.su-center.u),z=toQ(p.sv-center.v)
    return x*x+z*z
  }
  const idOrder=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0
  const entries=[]
  for(const [composition,parcels] of groups){
    const corners=parcels.filter(p=>p.kind==='commerce'&&p.corner).sort(idOrder)
    if(corners.length)entries.push({composition,parcels,corners,
      distance:Math.min(...corners.map(distance)),id:corners[0].id})
  }
  entries.sort((a,b)=>a.distance-b.distance||idOrder(a,b))
  const used=new Map()
  for(const group of entries){
    const {composition,parcels,corners}=group
    const period=Number.isInteger(composition.serviceOffset)?1:cornerTradeChoices(corners[0],0).period
    let best=null
    for(let shift=0;shift<period;shift++){
      const local=new Map(used),signs=[]
      let score=0
      for(const p of corners){
        const {main,side}=cornerTradeChoices(p,shift)
        for(const [id,weight] of [[main,3],[side,2]]){
          const sign=canonicalShopSign(id)
          score+=(local.get(sign)??0)*weight
          local.set(sign,(local.get(sign)??0)+1)
          signs.push(sign)
        }
      }
      if(!best||score<best.score)best={shift,score,signs}
      if(score===0)break
    }
    if((composition.cornerRotation??0)!==best.shift){
      const {cornerRotation:previous,...base}=composition
      const coordinated=Object.freeze(best.shift?{...base,cornerRotation:best.shift}:base)
      for(const p of parcels)p.composition=coordinated
    }
    for(const sign of best.signs)used.set(sign,(used.get(sign)??0)+1)
  }
}
