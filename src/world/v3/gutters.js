import {lod,quad,triangle,M,TAU} from '../geometry.js'
import {fromQ,toQ} from './frame.js'
import {ROAD_LIFT,roadAt} from './roads.js'
import {unit} from './seed.js'
import {TILE_TICKS} from './limits.js'

const DRAIN_STEP=7.56, COVER_STEP=20
const DRAIN_TRIANGLES=20, COVER_TRIANGLES=90
const TRIANGLE_LIMIT=1500
const JUNCTION_CLEARANCE=2
const ARM_MOUTH_CLEARANCE=5.5, BRIDGE_STOP_CLEARANCE=4.8, ARM_MAX_GRADE=.03
const FIXTURES=[['drain',-1,DRAIN_STEP],['drain',1,DRAIN_STEP],['cover',-1,COVER_STEP]]
const ARM_FIXTURES=[['drain',-1,DRAIN_STEP],['drain',1,DRAIN_STEP],['cover',-1,34]]
const railCache=new WeakMap()

// Match the road compiler's fixed-point station rails. The maximum of both
// possible triangle diagonals is a conservative height for a detail decal.
function snapRail(q){
  const edge=Math.round(q/TILE_TICKS)*TILE_TICKS
  return Math.abs(q-edge)<=36?edge:q
}

function ribbonRails(frame,ribbon){
  let cache=railCache.get(ribbon)
  if(cache?.frame!==frame){
    const rails=ribbon.pts.map(p=>[-1,1].map(side=>{
      const [x,z]=frame.pointToDisplay(toQ(p.u+side*p.nx*p.halfW),toQ(p.v+side*p.nv*p.halfW))
      return [snapRail(x),toQ(p.y)+toQ(ROAD_LIFT),snapRail(z)]
    }))
    cache={frame,rails}
    railCache.set(ribbon,cache)
  }
  return cache.rails
}

function triangleY(x,z,a,b,c){
  const ax=a[0]-x, az=a[2]-z, bx=b[0]-x, bz=b[2]-z, cx=c[0]-x, cz=c[2]-z
  const den=(bx-ax)*(cz-az)-(bz-az)*(cx-ax)
  if(den===0)return -Infinity
  const u=(bx*cz-bz*cx)/den, v=(cx*az-cz*ax)/den, w=1-u-v
  return Math.min(u,v,w)>=-1e-7?u*a[1]+v*b[1]+w*c[1]:-Infinity
}

export function ribbonRoadSurface(survey,ribbon,u,v){
  const {frame}=survey
  const [x,z]=frame.pointToDisplay(toQ(u),toQ(v)), rails=ribbonRails(frame,ribbon)
  let y=-Infinity
  for(let i=1;i<rails.length;i++){
    const [a,b]=rails[i-1], [d,c]=rails[i]
    if((x<a[0]&&x<b[0]&&x<c[0]&&x<d[0])||(x>a[0]&&x>b[0]&&x>c[0]&&x>d[0])||
       (z<a[2]&&z<b[2]&&z<c[2]&&z<d[2])||(z>a[2]&&z>b[2]&&z>c[2]&&z>d[2]))continue
    y=Math.max(y,triangleY(x,z,a,b,c),triangleY(x,z,a,c,d),triangleY(x,z,a,b,d),triangleY(x,z,b,c,d))
  }
  return Number.isFinite(y)?fromQ(y):null
}

function inTile(frame,bounds,u,v,margin){
  const [x,z]=frame.pointToDisplay(toQ(u),toQ(v))
  const m=toQ(margin)
  return x-m>=bounds.x0&&x+m<bounds.x1&&z-m>=bounds.z0&&z+m<bounds.z1
}

export function gutterPlacements(survey,bounds,ribbons){
  const {root,frame}=survey, placements=[]
  const seen=new Set()
  let triangles=0
  for(const ribbon of ribbons){
    const isCross=ribbon.axis==='cross'
    if((!isCross&&ribbon.axis!=='ew'&&ribbon.axis!=='back')||seen.has(ribbon.id))continue
    seen.add(ribbon.id)
    const cross=ribbon.cross
    const section=isCross?cross?.sections?.find(s=>s.id===ribbon.id):null
    if(isCross&&!section)continue
    const along=isCross?'v':'u'
    // Crosswalks project past the squared mouths. At the other end of a
    // bridge approach, reserve its actual stop rather than a clipped endpoint.
    const start=isCross?section.a+(section.a===cross.vLo?ARM_MOUTH_CLEARANCE:BRIDGE_STOP_CLEARANCE):-Infinity
    const end=isCross?section.b-(section.b===cross.vHi?ARM_MOUTH_CLEARANCE:BRIDGE_STOP_CLEARANCE):Infinity
    if(end<=start)continue
    const address=[ribbon.axis,...ribbon.id.split('/').slice(2).map(id=>id==='north'||id==='south'?id:Number(id))]
    for(const [kind,side,step] of (isCross?ARM_FIXTURES:FIXTURES)){
      const isDrain=kind==='drain', price=isDrain?DRAIN_TRIANGLES:COVER_TRIANGLES
      const phase=step*unit(root,'gutterPhase',...address,kind,side)
      for(let i=1;i<ribbon.pts.length;i++){
        const a=ribbon.pts[i-1],b=ribbon.pts[i]
        if(!a.isUrban||!b.isUrban||b[along]<=a[along])continue
        if(isCross&&Math.abs(b.y-a.y)>ARM_MAX_GRADE*Math.hypot(b.u-a.u,b.v-a.v))continue
        const lo=Math.max(start,a[along]), hi=Math.min(end,b[along])
        for(let index=Math.ceil((lo-phase)/step);index*step+phase<hi;index++){
          const station=index*step+phase
          if((ribbon.juncs??[]).some(j=>Math.abs(station-j.u)<(j.swHw??j.hw)+JUNCTION_CLEARANCE))continue
          const t=(station-a[along])/(b[along]-a[along])
          const nx0=a.nx+(b.nx-a.nx)*t, nv0=a.nv+(b.nv-a.nv)*t
          const n=Math.hypot(nx0,nv0), nx=nx0/n, nv=nv0/n
          const halfW=a.halfW+(b.halfW-a.halfW)*t
          const offset=side*(isDrain?halfW-.46:1.46)
          const u=a.u+(b.u-a.u)*t+offset*nx, v=a.v+(b.v-a.v)*t+offset*nv
          // A normal offset on a skewed street can put the drain inside
          // the turning walk's clearance even when its station is clear.
          if(ribbon.juncs?.some(j=>Math.abs(u-j.u)<=(j.swHw??j.hw)+1.5))continue
          const halfWidth=isDrain?.165:.43, halfLength=isDrain?.31:.42
          if(!inTile(frame,bounds,u,v,Math.hypot(halfWidth,halfLength)))continue
          const rd=roadAt(root,u,v)
          if(rd.id!==ribbon.id||rd.isBridge||rd.dist>rd.halfW-halfWidth-.08)continue
          if(ribbonRoadSurface(survey,ribbon,u,v)===null)continue
          if(triangles+price>TRIANGLE_LIMIT)return placements
          triangles+=price
          placements.push({kind,ribbon,u,v,nx,nv,halfWidth,halfLength,
            marking:!isDrain&&unit(root,'gutterMark',...address,index)<.44})
        }
      }
    }
  }
  return placements
}

export function emitGutters(survey,bounds,ribbons){
  const {frame}=survey
  // Reuse Dongfeng's drain plate and metalwork dimensions. Every corner
  // follows the local asphalt instead of lifting a flat prop over the grade.
  lod(1,()=>{
    for(const {kind,ribbon,u,v,nx,nv,marking} of gutterPlacements(survey,bounds,ribbons)){
      const point=(x,z,h)=>{
        const U=u+x*nx-z*nv, V=v+x*nv+z*nx
        const y=ribbonRoadSurface(survey,ribbon,U,V)
        if(y===null)return null
        const [dx,dz]=frame.pointToDisplay(toQ(U),toQ(V))
        return [fromQ(dx-bounds.cx),y+h,fromQ(dz-bounds.cz)]
      }
      const plate=(x,z,w,d,h,col,mat)=>{
        const a=point(x-w/2,z+d/2,h), b=point(x+w/2,z+d/2,h)
        const c=point(x+w/2,z-d/2,h), e=point(x-w/2,z-d/2,h)
        if(a&&b&&c&&e)quad(a,b,c,e,col,mat)
      }
      if(kind==='drain'){
        plate(0,0,.33,.62,.007,0x747774,'drain')
        for(let i=-4;i<=4;i++)plate(0,i*.065,.303,.016,.013,0x5a5d54,M.iron)
      }else{
        const ring=(r,h)=>Array.from({length:24},(_,i)=>{
          const a=i*TAU/24
          return point(r*Math.cos(a),r*Math.sin(a),h)
        })
        const cap=ring(.316,.010), inner=ring(.260,.017), outer=ring(.278,.017), center=point(0,0,.010)
        if(!center||[...cap,...inner,...outer].some(p=>!p))continue
        for(let i=0;i<24;i++){
          const j=(i+1)%24
          triangle(center,cap[j],cap[i],0x454a49,M.iron)
          quad(outer[i],inner[i],inner[j],outer[j],0x7d7b6a,M.iron)
        }
        for(let i=-3;i<=3;i++)plate(0,i*.062,.38-Math.abs(i)*.055,.014,.019,0x727565,M.iron)
        if(marking){
          plate(.31,.36,.145,.019,.009,0x7e7955,M.paint)
          plate(.374,.316,.019,.081,.009,0x7e7955,M.paint)
        }
      }
    }
  })
}
