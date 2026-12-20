// One survey-space plan shared by road geometry, frontage allocation and the atlas.
// u is absolute. v measures distance up the bank from the local river axis.
import {countyPlan} from './county.js'
import {pick,unit} from './seed.js'
import {BASIN_PITCH} from './limits.js'

const plans=new WeakMap()
export function townPlan(root,k,j){
  const county=countyPlan(root,k,j)
  const hit=plans.get(county)
  if(hit)return hit
  const {node,archetype,seatU}=county
  const mill=archetype==='factoryTown', wharf=archetype==='riverTrade'
  const civic=archetype==='civicCulture', market=archetype==='marketAgri'
  // Leave a clear approach to both mountain highways east of the town.
  const east=k*BASIN_PITCH+198
  const west=k*BASIN_PITCH-345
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
  const center=stations.indexOf(seatU)
  const bank=pick(node,[48,49,50,51],'bank')
  const back=120+pick(node,[76,78,80,81],'rear')
  const school=back+pick(node,[61,64,67],'school')
  const offsets=[bank,120,back,school]
  if(mill||civic||(!wharf&&unit(node,'annex')<.65))offsets.push(Math.min(324,school+pick(node,[62,66,69],'edge')))

  // Adjacent neighbourhoods share some through streets. Shorter streets end in
  // T junctions at the edges of older blocks, factories and school grounds.
  const bands=[],crossings=[]
  for(let i=0;i<offsets.length-1;i++){
    let first=0,last=stations.length-1
    if(i===0&&!wharf){first=mill?1:pick(node,[0,1],'dock')}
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
    for(const u of xs)crossings.push({u,from,to,halfW:2.8})
    bands.push({from,to,xs,index:i})
  }
  // Old riverside wards face one another across the channel. The bridge
  // continues an existing street on each side, not a ramp ending in a lot.
  const opposite=-pick(node,[52,54,57,60],'quay')
  const parallel=opposite-pick(node,[64,67,71],'warehouse')
  const quayXs=bands[0].xs
  const bridgeU=pick(node,quayXs.filter(u=>Math.abs(u-k*BASIN_PITCH)<150),'bridge')
  crossings.push({u:bridgeU,from:opposite,to:bank,halfW:2.8,bridge:true})
  const addBank=(from,to,xs,index)=>{
    offsets.unshift(from)
    for(const u of xs)crossings.push({u,from,to,halfW:2.8})
    bands.push({from,to,xs,index})
  }
  offsets.unshift(opposite)
  addBank(parallel,opposite,quayXs,-1)
  if(wharf||market||unit(node,'north')<.48)
    addBank(parallel-64,parallel,quayXs.length>4?quayXs.slice(1):quayXs,-2)
  const streets=offsets.map(v=>{
    const us=crossings.filter(c=>c.from===v||c.to===v).map(c=>c.u)
    return {v,lo:Math.min(...us),hi:Math.max(...us),halfW:v===120?4.2:2.6}
  })
  const result={streets,crossings,bands,bridgeU,bank,opposite}
  plans.set(county,result)
  return result
}
