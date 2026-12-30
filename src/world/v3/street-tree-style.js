import {bits,unit} from './seed.js'

// Adjacent trees share an avenue species, with a land-use bias where a
// surveyed frontage is close enough to affect the street. The station key
// and a bounded parcel search make this independent of tile and LOD order.
export function streetTreeStyle(streetNode,node,u,v,station,side,streetKey,compounds,maxHeight=9.3){
  let nearest=null,distance=20
  for(const c of compounds){
    if(!c.composition||!Number.isFinite(c.su)||!Number.isFinite(c.sv))continue
    const d=Math.hypot(u-c.su,v-c.sv)
    if(d<distance){distance=d;nearest=c}
  }
  const character=nearest?.composition.character
  const palette=character==='residential'?['camphor','plane']:
    character==='civic'||character==='workUnit'?['plane','pagoda']:
    character==='riverside'?['camphor','pagoda']:['plane','pagoda','camphor']
  const run=Math.floor(station/72)
  const species=palette[bits(streetNode,'avenueSpecies',streetKey.replaceAll('/','.'),run,side)%palette.length]
  return {species,height:Math.min(maxHeight,8+unit(node,'avenueHeight')*1.3)}
}
