// Set out the public forecourt from the kerb, cutting the same courses at
// shopfronts, changes of grade and streaming boundaries. All clipping is in
// tile-local metres. Street stations, brick addresses and thresholds are
// evaluated before clipping, so a neighbour needs no resident shop mesh.
import {local,pavingBlock,seeded} from '../geometry.js'
import {thresholdDepth} from '../districts/highstreet.js'
import {layPaver} from '../footpath.js'
import {Q} from './limits.js'
import {SHELF_V,SIDEWALK_W} from './roads.js'
import {civicShopZ,infillSetback} from './commercial.js'
import {toQ} from './frame.js'

const side=(a,b,p)=>(b[2]-a[2])*(p[0]-a[0])-(b[0]-a[0])*(p[2]-a[2])
const overlaps=(a,b)=>a.x1>b.x0&&a.z1>b.z0&&a.x0<b.x1&&a.z0<b.z1
function region(poly){
  let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity
  for(const [x,,z] of poly){
    x0=Math.min(x0,x);x1=Math.max(x1,x)
    z0=Math.min(z0,z);z1=Math.max(z1,z)
  }
  return {poly,x0,x1,z0,z1}
}

// All masks wind upwards. Preserve interpolants on cut edges, including
// the original joint coordinates of a stone that spans several triangles.
function cut(poly,mask,rest){
  for(let i=0;i<mask.length;i++){
    const a=mask[i],b=mask[(i+1)%mask.length]
    const inside=[],outside=[]
    let p=poly.at(-1),d=side(a,b,p)
    for(const q of poly){
      const e=side(a,b,q)
      if(d*e<0){
        const t=d/(d-e),r=p.map((x,k)=>x+(q[k]-x)*t)
        inside.push(r)
        if(rest)outside.push(r)
      }
      if(e>=0)inside.push(q)
      if(rest&&e<=0)outside.push(q)
      p=q;d=e
    }
    if(rest&&outside.length>=3)rest.push(outside)
    if(inside.length<3)return null
    poly=inside
  }
  return poly
}

// Keep both ends of an approach in the survey even if one lies in the
// next streamed tile. This is the projection range, not a visible seam.
export const FOOTWAY_REACH=14
const reach=FOOTWAY_REACH
const zero=()=>0
export function publicFootway({cx,cz},visible){
  const faces=[],spans=[],fronts=[],leftEnds=[],rightEnds=[]
  function bed(a,b,c){
    const det=side(a,b,c)
    if(det<1e-9)return
    const plane=p=>a[1]+((b[1]-a[1])*side(a,p,c)+(c[1]-a[1])*side(a,b,p))/det
    faces.push({...region([a,b,c]),plane})
  }
  function frontage(c,shops,frame){
    const [x,z]=frame.pointToDisplay(toQ(c.su),toQ(c.sv))
    const [u,v]=frame.vecToDisplay(c.faceU,c.faceV)
    const at=(s,t)=>[(x-cx)/Q+s*v+t*u,0,(z-cz)/Q+t*v-s*u]
    // Cover the gaps between tenancies as well. The jambs bound the
    // private sill, the whole elevation determines the public finish.
    const primary=shops.filter(s=>!s.cornerWing)
    if(!primary.length){
      const front=c.kind==='infill'?c.d/2-infillSetback:civicShopZ+9.6/2
      primary.push({sx:0,sz:front,syaw:0})
    }
    for(const [i,s] of primary.entries()){
      const l=i?(primary[i-1].sx+primary[i-1].w/2+s.sx-s.w/2)/2:-c.w/2
      const r=i+1<primary.length?(primary[i+1].sx-primary[i+1].w/2+s.sx+s.w/2)/2:c.w/2
      const sill=t=>s.sz+(shops.length?thresholdDepth:0)/Math.cos(s.syaw)-(t-s.sx)*Math.tan(s.syaw)
      const front={...region([at(l,sill(l)),at(l,sill(l)+reach),at(r,sill(r)+reach),at(r,sill(r))]),
        u,v,street:c.frontage}
      fronts.push(front)
      if(i===0)leftEnds.push(front)
      if(i===primary.length-1)rightEnds.push(front)
    }
    for(const s of shops)if(s.cornerWing){
      const sign=Math.sign(s.syaw),x0=s.sx+sign*thresholdDepth,x1=x0+sign*reach
      // Wrap the outside of the L around the end wall, stepping back
      // to its actual gable instead of extending into the primary shop.
      const end=sign>0?primary.at(-1):primary[0]
      const gable=end.sx+sign*end.w/2
      const wrap=(x,a,b)=>{
        const poly=[at(x,a),at(x1,a),at(x1,b),at(x,b)]
        fronts.push({...region(sign>0?poly:poly.reverse()),u:sign*v,v:-sign*u,street:s.frontage})
      }
      wrap(x0,s.sz+s.w/2,-c.d/2)
      // Continue around the blind end of the shop to meet the cross
      // sidewalk. Its carved bed, not the parcel limit, cuts the bricks.
      wrap(gable,c.d/2+SIDEWALK_W,s.sz+s.w/2)
    }
  }
  function span(pattern,blocked,rib){
    const street=rib.axis==='ew'?SHELF_V:rib.cross?.id??rib.offsetV
    if(street==null)return
    const {linear,L,edge,direction}=pattern
    const at=(s,t)=>[(linear(s,t,0)-cx)/Q,0,(linear(s,t,2)-cz)/Q]
    const start=blocked?pattern.kerb:edge
    const a=at(0,start),b=at(0,reach),c=at(L,reach),d=at(L,start)
    const poly=direction>0?[a,b,c,d]:[d,c,b,a]
    if(poly.some((p,i)=>side(p,poly[(i+1)%4],poly[(i+2)%4])<=0))return
    const u=(b[0]-a[0]+c[0]-d[0])*.5/(start-reach)
    const v=(b[2]-a[2]+c[2]-d[2])*.5/(start-reach)
    spans.push({...region(poly),pattern,at,u,v,blocked,street})
  }
  // A turn has a surveyed bed of its own, even on a vacant corner.
  // Trim each bond against its half of the mitre, before any frontage
  // can claim the same surface.
  function turn(pattern,draw){
    const start=faces.length
    draw()
    const pieces=faces.splice(start)
    if(!pieces.length||!pattern)return
    const {linear}=pattern
    const at=(s,t)=>[(linear(s,t,0)-cx)/Q,0,(linear(s,t,2)-cz)/Q]
    lay({pattern,at,blocked:true},pieces)
  }
  function finish(){
    if(!fronts.length)return
    // One continuous row across the small setbacks between adjacent lots.
    // Leave an opening when there is space for a separate footpath.
    for(const right of rightEnds)for(const left of leftEnds){
      const {u,v,street}=right
      if(street!==left.street||u*left.u+v*left.v<.96)continue
      const [a,b]=[right.poly[3],right.poly[2]], [d,c]=left.poly
      const x=d[0]-a[0],z=d[2]-a[2]
      if(x*v-z*u<=0||Math.hypot(x,z)>SIDEWALK_W)continue
      // On converging streets the projections can meet before the kerb.
      // Continue only to that point, where the two frontages overlap.
      const end=side(a,b,c),start=side(a,b,d)
      if(start<=0||side(d,a,c)<=0)continue
      const poly=end>0?[a,b,c,d]:[a,d.map((k,i)=>k+(c[i]-k)*start/(start-end)),d]
      fronts.push({...region(poly),u,v,street})
    }
    // Each bed fragment can belong to only one frontage, even at a return.
    // Claim it before laying any courses so an overlap never adds a lid.
    const occupied=new Map()
    for(const span of spans){
      const pieces=[]
      for(const f of fronts){
        if(f.street!==span.street||!overlaps(f,span)||f.u*span.u+f.v*span.v<.75)continue
        const mask=cut(f.poly,span.poly)
        if(!mask)continue
        const bounds=region(mask)
        for(const face of faces){
          if(!overlaps(bounds,face))continue
          const remain=[]
          for(const poly of occupied.get(face)??[face.poly]){
            const piece=cut(poly,mask,remain)
            if(piece)pieces.push({...region(piece),plane:face.plane})
          }
          occupied.set(face,remain)
        }
      }
      if(pieces.length)lay(span,pieces)
    }
  }
  function lay({pattern,at,blocked},pieces){
    const {L,style,direction,nz,course}=pattern
    for(let j=blocked?0:nz;;j++){
      const {z0:t0,z1:t1,count,station,brick}=course(j)
      if(t0>=reach)break
      const row=region([at(0,t0),at(L,t0),at(0,t1),at(L,t1)])
      const rowFaces=pieces.filter(p=>overlaps(p,row))
      if(!rowFaces.length)continue
      for(let i=0;i<count;i++){
        const lo=station(i),hi=station(i+1)
        const cell=region([at(lo,t0),at(hi,t0),at(lo,t1),at(hi,t1)])
        const under=rowFaces.filter(p=>overlaps(p,cell))
        if(!under.length)continue
        seeded(brick(i),()=>layPaver(style,lo,hi,t0,t1,zero,.35,0,(stones,col,x,z,w,h,u,v)=>{
          const crown=stones.map(([s,y,t,r,f])=>{
            const [px,,pz]=at(s,t)
            return [px,.0025+Math.min(.001,Math.max(-.001,y*.35)),pz,r,f]
          })
          if(direction<0)crown.reverse()
          for(const face of under){
            const pts=cut(crown,face.poly)
            if(!pts)continue
            // Remove coincident cut points before computing the face normal.
            const corners=pts.filter((p,i)=>Math.abs(side(pts[(i+pts.length-1)%pts.length],p,pts[(i+1)%pts.length]))>1e-9)
            if(corners.length<3)continue
            // A clipped stone can share vertices with its other fragments.
            // Never write one plane's offsets back into the source crown.
            const datum=face.plane(corners[0])
            const top=corners.map(p=>[p[0],p[1]+face.plane(p)-datum,p[2],p[3],p[4]])
            local(0,datum,0,0,()=>pavingBlock(top,col,top[0][0],top[0][2],w,h,u+(cx/Q/1.87)%1,v+(cz/Q/1.87)%1))
            const absolute=top.map(([x,y,z])=>[x,datum+y,z])
            for(let k=2;k<absolute.length;k++)visible.add(absolute[0],absolute[k-1],absolute[k])
          }
        }))
      }
    }
  }
  return {bed,span,turn,frontage,finish}
}
