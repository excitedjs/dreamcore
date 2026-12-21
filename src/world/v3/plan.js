// One survey-space plan shared by road geometry, frontage allocation and the atlas.
// u is absolute. v measures distance up the bank from the local river axis.
import {countyPlan} from './county.js'
import {pick,unit} from './seed.js'
import {settlementRank} from './settlements.js'
import {BASIN_PITCH as P} from './limits.js'
import {siteU} from './sites.js'

const plans=new WeakMap()
export function townPlan(root,k,j){
  const county=countyPlan(root,k,j)
  const hit=plans.get(county)
  if(hit)return hit
  const {node,archetype,seatU}=county
  const rank=settlementRank(root,k,j)
  if(rank==='village'){
    const result={rank,bands:[],crossings:[],streets:[{v:120,lo:seatU,hi:seatU,halfW:3.6}]}
    plans.set(county,result)
    return result
  }
  const small=rank==='market'
  const mill=archetype==='factoryTown', wharf=archetype==='riverTrade'
  const civic=archetype==='civicCulture', market=archetype==='marketAgri'
  // Leave a clear approach to both mountain highways east of the town.
  const origin=siteU(root,k,j)
  const east=Math.min(origin+198,k*P+408)
  const west=Math.max(origin-345,k*P-500)
  const width=(role,i)=>pick(node,[82,86,91,94,101],role,i)
  const stations=[seatU]
  for(let i=0;i<4;i++){
    const x=stations[0]-width('west',i)
    if(x<west||i===3&&!(mill||market))break
    stations.unshift(x)
  }
  for(let i=0;i<3;i++){
    const x=stations.at(-1)+width('east',i)
    if(x>east)break
    stations.push(x)
  }
  if(small){
    const i=stations.indexOf(seatU)
    stations.splice(i+2)
    stations.splice(0,Math.max(0,i-(unit(node,'streetLength')<.34?2:1)))
  }
  const center=stations.indexOf(seatU)
  const bank=pick(node,[48,49],'bank')
  const back=120+pick(node,[81,82,83,84],'rear')
  const school=back+pick(node,[61,64,67],'school')
  // Even a compact market needs a through street at the trading crossroads.
  // Its rear lane can stop one block either side of that junction.
  const offsets=small?[bank,120,back]:[bank,120,back,school]
  if(!small&&(mill||civic||(!wharf&&unit(node,'annex')<.65)))offsets.push(Math.min(324,school+pick(node,[62,66,69],'edge')))

  // Adjacent neighbourhoods share some through streets. Shorter streets end in
  // T junctions at the edges of older blocks, factories and school grounds.
  const bands=[],crossings=[]
  for(let i=0;i<offsets.length-1;i++){
    let first=0,last=stations.length-1
    if(i===0&&!wharf){first=mill?1:pick(node,[0,1],'dock')}
    if(small&&i===1&&unit(node,'expansion')<.5)first=center-1
    if(i===2){if(!mill)first=pick(node,[0,1],'outer');if(mill)last--}
    if(i===3){first=mill?0:pick(node,[1,2],'extension');last-=civic?0:1}
    first=Math.min(center-1,first)
    last=Math.max(center+1,last)
    const xs=stations.slice(first,last+1)
    // Some long avenues meet a jog at the boundary between old and new districts.
    if(i>0&&xs.length>=4){
      const t=i===1?1:xs.length-2
      const dir=i===2?1:-1
      if(xs[t]!==seatU&&xs[t+dir]!==undefined&&Math.abs(xs[t+dir]-xs[t])>=86)
        xs[t]+=dir*18
    }
    const from=offsets[i],to=offsets[i+1]
    bands.push({from,to,xs,index:i})
  }
  // Old riverside wards face one another across the channel. The bridge
  // continues an existing street on each side, not a ramp ending in a lot.
  const opposite=-pick(node,[52,54,57,60],'quay')
  const parallel=opposite-pick(node,[64,67,71],'warehouse')
  const quayXs=bands[0].xs
  const bridgeU=pick(node,quayXs.filter(u=>Math.abs(u-origin)<150),'bridge')
  crossings.push({u:bridgeU,endU:bridgeU,from:opposite,to:bank,halfW:2.8,bridge:true})
  const addBank=(from,to,xs,index)=>{
    offsets.unshift(from)
    bands.push({from,to,xs,index})
  }
  offsets.unshift(opposite)
  addBank(parallel,opposite,quayXs,-1)
  if(!small&&(wharf||market||unit(node,'north')<.48))
    addBank(parallel-64,parallel,quayXs.length>4?quayXs.slice(1):quayXs,-2)
  // A through street has a single meeting point on each street, even when
  // its neighbouring blocks are planned independently. Preserve the quay,
  // bridge approaches and civic square. Routes fan out beyond the old core.
  const slant=pick(node,[-1,1],'slant')
  const angle=.075+unit(node,'avenue')*.095
  function junction(x,v){
    if(v===bank||v===opposite)return x
    const run=x-seatU, central=Math.abs(run)<=105
    // Carry an avenue through successive blocks on the same bearing.
    // Keep the high street crossing at the seat and the dock on its bridge.
    const rate=slant*(angle+(unit(node,'bearing',run)-.5)*.08)
    const shift=v<0?(v-opposite)*rate:central?
      (v<=back?(run===0?0:Math.sign(run)*Math.min(9,(v-bank)*.10)):Math.sign(run)*9+(v-back)*rate):
      (v-bank)*rate
    return Math.max(west,Math.min(east,x+Math.round(shift)))
  }
  for(const band of bands){
    const {from,to}=band
    band.links=band.xs.map(station=>{
      const u=junction(station,from),endU=junction(station,to)
      const link={station,u,endU,from,to,halfW:2.8}
      crossings.push(link)
      return link
    })
  }
  for(const c of crossings)c.id=`urban/cross/${k}/${j}/${c.from}/${c.u}`
  const streets=offsets.map(v=>{
    const us=crossings.filter(c=>c.from===v||c.to===v).map(c=>c.from===v?c.u:c.endU)
    return {v,lo:Math.min(...us),hi:Math.max(...us),halfW:v===120?4.2:2.6}
  })
  const result={rank,streets,crossings,bands,bridgeU,bank,opposite}
  plans.set(county,result)
  return result
}
