// Close the two surveyed ends of each urban footway. At a junction the
// main road follows its curved rail, while the side street is cut square.
// Their offset lines meet at a mitre, both for the kerb and the back edge.

import {toQ} from './frame.js'
import {SIDEWALK_W,WALK_LIFT,MITRE_DEPTH} from './roads.js'
import {KERB_W} from './pavement.js'

const between=(a,b,t)=>a.map((x,i)=>Math.round(x+(b[i]-x)*t))
const offset=(a,b)=>between(a,b,KERB_W/SIDEWALK_W)
const lift=toQ(WALK_LIFT)
const same=(a,b)=>a[0]===b[0]&&a[2]===b[2]

// An acute turn can leave a concave panel at the back of the
// pavement. The terrain cutter and the tile clipper both require convex
// input. Split only on the interior diagonal, before either operation.
const area=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])
export function turnPanels(a,b,c,d){
  const abc=area(a,b,c),cda=area(c,d,a),bcd=area(b,c,d),dab=area(d,a,b)
  if(abc*cda>0&&bcd*dab>0)return [[a,b,c,d]]
  const parts=abc*cda>0?[[a,b,c],[c,d,a]]:[[b,c,d],[d,a,b]]
  return parts.filter(t=>area(...t)!==0)
}

export function sidewalkTurns(ribbons,snapPt,emit){
  const branches=new Map()
  for(const r of ribbons)if(r.cross)branches.set(r.id,r)
  const point=(u,v,y)=>{
    const [x,z]=snapPt(u,v)
    return [x,toQ(y)+lift,z]
  }
  for(const r of ribbons)for(const j of r.juncs??[]){
    if(!j.crossId)continue
    const side=j.side
    const branch=branches.get(j.crossId)??branches.get(j.crossId+(side===1?'/north':'/south'))
    if(!branch)continue
    const mouth=side===1?branch.cross.lowerMouth:branch.cross.upperMouth
    const rail=(p,w=0)=>point(p.u+side*p.nx*(p.halfW+w),p.v+side*p.nv*(p.halfW+w),p.y)
    for(const sign of [-1,1]){
      const stop=sign<0?mouth.stopL:mouth.stopR
      const end=r.pts.findIndex(p=>Math.abs(p.u-(j.u+sign*j.swHw))<1.1e-4)
      const start=r.pts.findIndex(p=>Math.abs(p.u+side*p.nx*p.halfW-stop.u)<1.1e-4)
      if(end<0||start<0||(end-start)*sign<=0)continue
      const a=r.pts[end],o=r.pts[start]
      if(!a.isUrban||a.noSidewalk)continue
      const outer=rail(a,SIDEWALK_W),inner=rail(a)
      const b=point(stop.u,stop.v,stop.y),back=point(stop.u+sign*SIDEWALK_W,stop.v,stop.y)
      const corner=rail(o),normal=rail(o,SIDEWALK_W)
      const hinge=sign<0?mouth.rail[0]:mouth.rail.at(-1)
      // At acute angles the back of the mitre may reach past the
      // square stop. Taper the inside corner to leave a short back edge
      // before the first full course, keeping both road rails unchanged.
      const ratio=(1-side*sign*o.nx)/o.nv
      const depth=Math.min(SIDEWALK_W*ratio,MITRE_DEPTH)
      const joint=point(stop.u+sign*SIDEWALK_W,hinge.v+side*depth,o.y)
      const lip=offset(corner,joint)
      const cut=[corner,lip,joint]
      // Opposite mouths sometimes add intermediate knots to the main
      // street. Keep every asphalt vertex and distribute the shorter
      // outer edges in the same order, without folding a short last bay.
      const rows=[cut]
      for(let i=start+sign;i!==end;i+=sign){
        const p=r.pts[i],t=(p.u-o.u)/(a.u-o.u)
        const q=rail(p),edge=between(joint,outer,t),rim=between(lip,offset(inner,outer),t)
        edge[1]=rim[1]=q[1]
        if(!same(q,inner)&&!same(q,rows.at(-1)[0]))rows.push([q,rim,edge])
      }
      rows.push([inner,offset(inner,outer),outer])
      emit(r,side,[corner,normal,outer,inner],rows)
      const crossNormal=point(stop.u+sign*SIDEWALK_W,hinge.v,o.y)
      emit(branch,sign,[corner,crossNormal,back,b],[cut,[b,offset(b,back),back]])
    }
  }
}
