// Sparse Dongfeng litter, owned by global road stations and drawn only by the
// caller's full-detail pass. The source models remain shared with the authored town.
import {local,lod,seeded,groundContact,TAU} from '../geometry.js'
import {cigaretteEnd} from '../details/litter.js'
import {discardedBottle} from '../details/discarded-bottle.js'
import {discardedPacket} from '../details/discarded-packet.js'
import {fallenLeaf,pebble,twig,wrapper} from '../details/roadscatter.js'
import {unit,bits} from './seed.js'
import {toQ,fromQ} from './frame.js'
import {roadAt} from './roads.js'
import {gutterPlacements,ribbonRoadSurface} from './gutters.js'

const STEP=14, BUDGET=1750
// Conservative triangle maxima for the actual authored models.
const MODELS={butt:{cost:636,r:.046},bottle:{cost:864,r:.15},packet:{cost:260,r:.14},
  leaf:{cost:24,r:.11},stone:{cost:4,r:.04},twig:{cost:6,r:.13},wrapper:{cost:16,r:.09}}
function idNumber(id){let h=2166136261;for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);return h>>>0}
function kindFor(n){return n<.68?'butt':n<.72?'bottle':n<.78?'packet':n<.88?'leaf':n<.94?'stone':n<.97?'twig':'wrapper'}
function clearsDoor(u,v,compounds){
  for(const c of compounds){
    if(!Number.isFinite(c.su)||!Number.isFinite(c.sv))continue
    const fu=c.faceU??0,fv=c.faceV??(fu?0:1),du=u-c.su,dv=v-c.sv
    const along=du*fv-dv*fu,forward=du*fu+dv*fv
    if(Math.abs(along)<1.8&&forward>c.d*.5-1&&forward<c.d*.5+10)return false
  }
  return true
}

// Also exposed for audits and in-game camera probes. Coordinates are survey
// metres; lx/lz are tile-local. Eligibility never depends on iteration order.
export function streetScatterPlacements(survey,bounds,ribbons,nearCompounds=[],sampleWalk=null,busStops=[],sampleVisible=null){
  const {root,frame}=survey
  const pad=toQ(2),expanded={...bounds,x0:bounds.x0-pad,x1:bounds.x1+pad,z0:bounds.z0-pad,z1:bounds.z1+pad}
  const obstacles=gutterPlacements(survey,expanded,ribbons)
  const candidates=[],seen=new Set()
  for(const rib of ribbons){
    const isCross=rib.axis==='cross'
    if((rib.axis!=='ew'&&rib.axis!=='back'&&!isCross)||seen.has(rib.id))continue
    seen.add(rib.id)
    const section=isCross?rib.cross?.sections?.find(s=>s.id===rib.id):null
    if(isCross&&!section)continue
    const axis=isCross?'v':'u'
    // Do not approach crosswalks, bridge decks, or the squared road mouths.
    const start=isCross?section.a+7:-Infinity,end=isCross?section.b-7:Infinity
    const id=idNumber(rib.id),phase=STEP*unit(root,'scatterPhase',id)
    for(let i=1;i<rib.pts.length;i++){
      const a=rib.pts[i-1],b=rib.pts[i]
      if(!a.isUrban||!b.isUrban||b[axis]<=a[axis])continue
      const lo=Math.max(start,a[axis]),hi=Math.min(end,b[axis])
      for(let k=Math.ceil((lo-phase)/STEP);k*STEP+phase<hi;k++){
        const station=k*STEP+phase
        // Crossing bars lie up to 6.4 m away from the junction centre.
        if((rib.juncs??[]).some(j=>Math.abs(station-j.u)<(j.swHw??j.hw)+7))continue
        const t=(station-a[axis])/(b[axis]-a[axis]),nx0=a.nx+(b.nx-a.nx)*t,nv0=a.nv+(b.nv-a.nv)*t
        const len=Math.hypot(nx0,nv0);if(len<1e-8)continue
        const nx=nx0/len,nv=nv0/len,halfW=a.halfW+(b.halfW-a.halfW)*t
        for(const side of [-1,1]){
         for(const surface of (sampleWalk?['road','walk']:['road'])){
          const kind=kindFor(unit(root,'scatterKind',id,k,side,surface)),model=MODELS[kind]
          const inboard=Math.max(.15,model.r+.04),offset=surface==='road'?halfW-inboard:halfW+.35
          const u=(isCross?a.u+(b.u-a.u)*t:station)+side*nx*offset
          const v=(isCross?station:a.v+(b.v-a.v)*t)+side*nv*offset
          let nearStop=false,blockedStop=false
          for(const stop of busStops){
            const du=u-stop.u,dv=v-stop.v,tx=stop.tx??1,tz=stop.tz??0
            if(Math.hypot(du,dv)<12)nearStop=true
            if(Math.abs(du*tx+dv*tz)<(stop.along??3.36)+model.r+.1&&
              Math.abs(-du*tz+dv*tx)<(stop.across??1.04)+model.r+.1)blockedStop=true
          }
          if(blockedStop||unit(root,'scatterChance',id,k,side,surface)>(nearStop?.94:surface==='walk'?.42:.72))continue
          const [x,z]=frame.pointToDisplay(toQ(u),toQ(v)),m=toQ(model.r+.01)
          if(x-m<bounds.x0||x+m>=bounds.x1||z-m<bounds.z0||z+m>=bounds.z1)continue
          if(!clearsDoor(u,v,nearCompounds))continue
          if(surface==='road'&&obstacles.some(o=>Math.hypot(o.u-u,o.v-v)<(o.kind==='cover'?.70:.65)+model.r))continue
          const road=roadAt(root,u,v)
          if(road.kind==='bridge'||road.isBridge)continue
          if(surface==='road'&&(road.id!==rib.id||road.dist>road.halfW-.06))continue
          if(surface==='walk'&&road.kind!=='none'&&road.dist<road.halfW+.06)continue
          const [dx,dz]=frame.vecToDisplay(-nv,nx)
          const along=Math.atan2(-dz,dx)
          const yaw=kind==='bottle'?along+(unit(root,'scatterYaw',id,k,side)-.5)*.5:
            TAU*unit(root,'scatterYaw',id,k,side)
          const lowMax=surface==='walk'?.0025:kind==='butt'?.0015:kind==='stone'?.003:.0035
          // Sample the exact quantized asphalt mesh under the whole model.
          // Reject steep / split surfaces rather than leave a hovering object.
          let low=Infinity,high=-Infinity,valid=true
          for(const du of [-model.r,0,model.r])for(const dv of [-model.r,0,model.r]){
            const [px,pz]=frame.pointToDisplay(toQ(u+du),toQ(v+dv))
            const y=surface==='walk'?sampleWalk(fromQ(px-bounds.cx),fromQ(pz-bounds.cz)):
              ribbonRoadSurface(survey,rib,u+du,v+dv)
            if(!Number.isFinite(y)){valid=false;break}
            low=Math.min(low,y);high=Math.max(high,y)
          }
          if(!valid||high-low>lowMax)continue
          const lx=fromQ(x-bounds.cx),lz=fromQ(z-bounds.cz)
          let contactY=high+(surface==='walk'?-.0024:.0003)
          if(sampleVisible){
            low=Infinity;high=-Infinity
            const probe=(px,pz)=>{
              const h=sampleVisible(px,pz)
              if(!Number.isFinite(h)){valid=false;return}
              low=Math.min(low,h);high=Math.max(high,h)
            }
            for(const dx of [-model.r,0,model.r])for(const dz of [-model.r,0,model.r])probe(lx+dx,lz+dz)
            if(kind==='butt'){
              // The original butt lies along local X. Follow its contact line
              // and either side, including the short ash trail.
              const c=Math.cos(yaw),s=Math.sin(yaw)
              for(let j=0;j<=12;j++)for(const zOff of [-.008,0,.008]){
                const xOff=-.028+j*.056/12
                probe(lx+c*xOff+s*zOff,lz-s*xOff+c*zOff)
              }
            }
            if(!valid||high-low>.0025)continue
            // Keep the paper and ash visible on a level surface while
            // touching the lowest point of the sampled contact footprint.
            contactY=low-.00008
          }
          candidates.push({id:`${rib.id}/${k}/${side}/${surface}`,kind,surface,u,v,y:contactY,yaw,isCross,
            lx,lz,radius:model.r,
            score:unit(root,'scatterOrder',id,k,side,surface)-(nearStop?.25:0),seed:bits(root,'scatterModel',id,k,side,surface),cost:model.cost})
         }
        }
      }
    }
  }
  // Preserve pre-existing street placements when cross arms share this tile.
  candidates.sort((a,b)=>Number(a.isCross)-Number(b.isCross)||a.score-b.score||a.id.localeCompare(b.id))
  const result=[];let used=0
  for(const c of candidates){if(used+c.cost>BUDGET)continue;used+=c.cost;result.push(c)}
  return result
}

export function emitStreetScatter(survey,bounds,ribbons,nearCompounds=[],sampleWalk=null,busStops=[],sampleVisible=null){
  const placements=streetScatterPlacements(survey,bounds,ribbons,nearCompounds,sampleWalk,busStops,sampleVisible)
  lod(1,()=>{for(const p of placements)local(p.lx,p.y,p.lz,p.yaw,()=>seeded(p.seed,()=>{
    if(p.kind==='butt'){groundContact(-.011,.011,.0057);cigaretteEnd()}
    else if(p.kind==='bottle'){groundContact(-.089,.018,.037);discardedBottle()}
    else if(p.kind==='packet'){groundContact(-.039,.032,.051);discardedPacket()}
    else if(p.kind==='leaf')fallenLeaf(.09+(p.seed%80)*.001,p.seed%2===0)
    else if(p.kind==='stone')pebble(.025+(p.seed%35)*.001)
    else if(p.kind==='twig')twig(.12+(p.seed%100)*.001)
    else wrapper()
  }))})
  return placements
}
