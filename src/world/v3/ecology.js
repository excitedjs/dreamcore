// Globally Addressable Terrain-Driven Ecology & 3D Rock Outcrops (RFC §3.3).
// Trees (6 m jittered grid), rock crags (8 m grid), and shrubs/grass (4 m grid) are evaluated purely
// from L0 baseAt + roads + compound exclusions — 0 tile-border seams, 0 half-buried cliff trees!
import {child,unit,pick} from './seed.js'
import {floorDiv} from './frame.js'
import {slopeAt,heightAt} from './terrain.js'
import {roadAt} from './roads.js'
import {padContains} from './zoning.js'
import {publicFrontage,shopApproaches} from './commercial.js'

const SPECIES_BANK=['willow','willow','camphor']
const SPECIES_LOW=['camphor','pagoda','plane','poplar']
const SPECIES_HILL=['camphor','camphor','pagoda','plane']

// Deterministic globally-addressed ecology scatter inside survey bounds [uMin, uMax] x [vMin, vMax].
export function ecologyInBounds(root,uMin,uMax,vMin,vMax,compounds,{needShrubs=true}={}){
  const trees=[], rocks=[], shrubs=[]
  const approaches=compounds.filter(publicFrontage).flatMap(shopApproaches)
  const clearOfCompounds=(u,v,pad)=>{
    for(const strip of approaches)if(padContains(strip,u,v,pad))return false
    for(const c of compounds){
      if(padContains(c,u,v,pad))return false
      // Preserve the same entrance corridor as street furniture, expanded
      // by the scatter item's clearance. Internal court slabs have no gate.
      if(c.court&&!c.court.gate)continue
      const fu=c.faceU??0,fv=c.faceV??1,du=u-c.su,dv=v-c.sv
      const along=du*fv-dv*fu,forward=du*fu+dv*fv
      if(Math.abs(along)<5.2+pad&&forward>c.d*.5-pad&&forward<c.d*.5+11+pad)return false
    }
    return true
  }

  // 1. Globally addressed 7 m jittered woodland/bank tree grid (only on stable slopes grad12 <= 0.48!).
  const tPitch=7
  const tx0=floorDiv(Math.floor(uMin),tPitch), tx1=floorDiv(Math.floor(uMax),tPitch)
  const tz0=floorDiv(Math.floor(vMin),tPitch), tz1=floorDiv(Math.floor(vMax),tPitch)
  const ecoNode=child(root,'ecology',0)

  for(let ix=tx0;ix<=tx1;ix++)for(let iz=tz0;iz<=tz1;iz++){
    const n=child(ecoNode,'tree',ix,iz)
    const present=unit(n,'present',0)
    if(present>0.48)continue
    const u=ix*tPitch+(0.15+0.70*unit(n,'u',0))*tPitch
    const v=iz*tPitch+(0.15+0.70*unit(n,'v',0))*tPitch
    if(u<uMin||u>uMax||v<vMin||v>vMax)continue
    if(!clearOfCompounds(u,v,2.8))continue
    const rd=roadAt(root,u,v)
    if(rd.kind!=='none'&&rd.dist<rd.halfW+3.0)continue
    const b=slopeAt(root,u,v)
    if(b.wet||b.bedY<b.stageY+0.95||b.grad12>0.48||b.soilDepth<0.22)continue

    // Ecological density follows moisture, bank proximity, and forested mountain flanks (never uniform spam!).
    const nearBank=b.bedY<b.floodY+1.8
    const onHill=b.bedY>6.0&&b.grad12>0.08
    const prob=nearBank?0.42:onHill?0.48*(1-b.exposure*0.6):0.14
    if(present>prob)continue

    const species=nearBank?pick(n,SPECIES_BANK,'sp',0):onHill?pick(n,SPECIES_HILL,'sp',0):pick(n,SPECIES_LOW,'sp',0)
    const height=6.8+unit(n,'h',0)*(onHill?5.8:3.4)
    const width=0.62+unit(n,'w',0)*0.36
    const sink=0.18+Math.min(0.55,b.grad12*0.6)
    trees.push({
      id:n.id,seed:n.a,u,v,y:b.bedY-sink,species,height,width,
    })
  }

  // 2. Globally addressed 9 m exposed 3D polyhedral rock crags on steep/exposed mountain geology!
  const rPitch=9
  const rx0=floorDiv(Math.floor(uMin),rPitch), rx1=floorDiv(Math.floor(uMax),rPitch)
  const rz0=floorDiv(Math.floor(vMin),rPitch), rz1=floorDiv(Math.floor(vMax),rPitch)
  for(let ix=rx0;ix<=rx1;ix++)for(let iz=rz0;iz<=rz1;iz++){
    const n=child(ecoNode,'rock',ix,iz)
    const present=unit(n,'present',0)
    if(present>0.73)continue
    const u=ix*rPitch+(0.2+0.6*unit(n,'u',0))*rPitch
    const v=iz*rPitch+(0.2+0.6*unit(n,'v',0))*rPitch
    if(u<uMin||u>uMax||v<vMin||v>vMax)continue
    const h0=heightAt(root,u,v)
    if(h0.wet||h0.tRange<0.05)continue
    if(!clearOfCompounds(u,v,3.2))continue
    const size=1.5+unit(n,'s',0)*2.2
    const rd=roadAt(root,u,v)
    if(rd.kind!=='none'&&rd.dist<rd.halfW+Math.max(3.6,size*1.4))continue
    const b=slopeAt(root,u,v)
    if(b.wet||(b.grad12<0.26&&b.exposure<0.42))continue
    const prob=Math.min(0.72,0.18+b.exposure*0.55)
    if(present>prob)continue
    rocks.push({
      id:n.id,seed:n.a,u,v,size,
      yaw:unit(n,'yaw',0)*Math.PI*2,
      rock:b.rock,
    })
  }

  // 3. Globally addressed 4.5 m dense 3D mountain shrubs & hillside brush cover on vegetated hills (full LOD only)!
  if(needShrubs){
    const sPitch=4.5
    const sx0=floorDiv(Math.floor(uMin),sPitch), sx1=floorDiv(Math.floor(uMax),sPitch)
    const sz0=floorDiv(Math.floor(vMin),sPitch), sz1=floorDiv(Math.floor(vMax),sPitch)
    for(let ix=sx0;ix<=sx1;ix++)for(let iz=sz0;iz<=sz1;iz++){
      const n=child(ecoNode,'shrub',ix,iz)
      const present=unit(n,'present',0)
      if(present>0.45)continue
      const u=ix*sPitch+(0.15+0.70*unit(n,'u',0))*sPitch
      const v=iz*sPitch+(0.15+0.70*unit(n,'v',0))*sPitch
      if(u<uMin||u>uMax||v<vMin||v>vMax)continue
      const h0=heightAt(root,u,v)
      if(h0.wet||h0.bedY<4.2)continue
      if(!clearOfCompounds(u,v,1.8))continue
      const rd=roadAt(root,u,v)
      if(rd.kind!=='none'&&rd.dist<rd.halfW+2.2)continue
      const b=slopeAt(root,u,v)
      if(b.wet||b.bedY<4.2||b.grad12>0.68)continue
      const prob=0.45*(1-b.exposure*0.45)
      if(present>prob)continue
      shrubs.push({
        id:n.id,seed:n.a,u,v,y:b.bedY-0.12,
        w:0.9+unit(n,'w',0)*1.1,
        h:0.65+unit(n,'h',0)*1.05,
        yaw:unit(n,'yaw',0)*Math.PI*2,
      })
    }
  }

  return {trees,rocks,shrubs}
}
