// In town the 3 m terrain lattice lies below both the sidewalk and the
// foundations. Pave the spaces between those finished edges at their own
// heights. Clip in display ticks so a corner shared by streamed tiles can
// be rebuilt without loading the owner of the adjacent building.
import {Q,NATURAL_WALK_MAX_GRADE} from './limits.js'
import {publicFrontage,forecourtRun} from './commercial.js'
import {clipConvexPolyToTile} from './clip.js'
import {toQ} from './frame.js'

const reach=5*Q
// Leave room for clipping and float conversion below the navigation limit.
const repairGrade=NATURAL_WALK_MAX_GRADE-.01
const wallGrade=.29,approachGrade=.16
const jointGrade=.23
const area=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0])

function footprint(corners,street){
  let winding=0
  for(let i=2;i<corners.length;i++)winding+=area(corners[0],corners[i-1],corners[i])
  if(winding>0)corners.reverse()
  const xs=corners.map(p=>p[0]),zs=corners.map(p=>p[2])
  // Snapping a junction to the tile grid can collapse a short rail.
  // A zero-length edge has neither a clipping half-plane nor a projection.
  const edges=corners.map((a,i)=>{
    const b=corners[(i+1)%corners.length],dx=b[0]-a[0],dz=b[2]-a[2]
    return {a,b,dx,dz,len2:dx*dx+dz*dz}
  }).filter(e=>e.len2>0)
  if(!winding)return null
  return {street,edges,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)}
}

// Subtract one convex footprint. Interpolate the original terrain height
// for the transition back to natural ground, including at tile boundaries.
function subtract(poly,shape,out){
  if(shape.edges.some(({a,b})=>poly.every(p=>area(a,b,p)>=0))){
    out.push(poly)
    return
  }
  let pending=poly
  for(const {a,b} of shape.edges){
    const inside=[],outside=[]
    let p=pending.at(-1),d=area(a,b,p)
    for(const q of pending){
      const e=area(a,b,q)
      if(d*e<0){
        const t=d/(d-e)
        const cut=p.map((v,i)=>v+(q[i]-v)*t)
        inside.push(cut)
        outside.push(cut)
      }
      if(e<=0)inside.push(q)
      if(e>=0)outside.push(q)
      p=q
      d=e
    }
    if(outside.length>=3)out.push(outside)
    if(inside.length<3)return
    pending=inside
  }
}

// Fit the gentlest triangulation of a clipped convex piece. A simple fan
// can skip a collinear shared vertex, or create a steep sliver beside it.
function stitch(poly,corners,nearby,slope,emit){
  const points=[],anchors=[]
  function add(p){
    const v=grade(p,nearby)
    if(!anchors.some(q=>q.v[0]===v[0]&&q.v[2]===v[2]))anchors.push({p,v})
  }
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length]
    add(a)
    const along=p=>(p[0]-a[0])*(b[0]-a[0])+(p[2]-a[2])*(b[2]-a[2])
    const end=along(b)
    const cuts=corners.filter(p=>Math.abs(area(a,b,p))<1e-5&&along(p)>1e-5&&along(p)<end-1e-5)
    for(const p of cuts.sort((p,q)=>along(p)-along(q))){
      const t=along(p)/end
      add([p[0],a[1]+t*(b[1]-a[1]),p[2]])
    }
  }
  // The grade can break along a long edge when a third, lower lot
  // meets two level ones. Refine that edge from the same midpoint
  // on both sides so the lower corner cannot pull down the whole span.
  for(let i=0;i<anchors.length;i++){
    const {p,v}=anchors[i],{p:q,v:w}=anchors[(i+1)%anchors.length]
    points.push(v)
    if((w[0]-v[0])**2+(w[2]-v[2])**2<(Q*.85)**2)continue
    const mid=grade(p.map((x,j)=>(x+q[j])/2),nearby,true)
    if(mid&&mid[1]-(v[1]+w[1])*.5>.022*Q)points.push(mid)
  }
  if(points.length<=3){
    if(points.length===3&&area(...points)<0)emit(...points)
    return
  }
  const n=points.length,table=Array.from({length:n},()=>[])
  for(let len=2;len<n;len++)for(let i=0;i+len<n;i++){
    const j=i+len
    let best=Infinity,split
    for(let k=i+1;k<j;k++){
      if(area(points[i],points[k],points[j])>=0)continue
      const peak=Math.max(slope(points[i],points[k],points[j]),
        table[i][k]?.peak??0,table[k][j]?.peak??0)
      if(peak<best){best=peak;split=k}
    }
    table[i][j]={peak:best,split}
  }
  function draw(i,j){
    const k=table[i][j]?.split
    if(k===undefined)return
    emit(points[i],points[k],points[j])
    draw(i,k)
    draw(k,j)
  }
  draw(0,n-1)
}

function carve(a,b,c,shapes){
  const x0=Math.min(a[0],b[0],c[0]),x1=Math.max(a[0],b[0],c[0])
  const z0=Math.min(a[2],b[2],c[2]),z1=Math.max(a[2],b[2],c[2])
  let pieces=[[a,b,c]]
  for(const s of shapes){
    if(s.x1<=x0||s.x0>=x1||s.z1<=z0||s.z0>=z1)continue
    const next=[]
    for(const poly of pieces)subtract(poly,s,next)
    pieces=next
    if(!pieces.length)break
  }
  return pieces
}

function grade(p,shapes,refine=false){
  const x=Math.round(p[0]),z=Math.round(p[2]),base=Math.round(p[1])
  let near=Infinity,weight=0,sum=0,cap=Infinity,pad=Infinity
  let highest=-Infinity,shared=-Infinity,wallCap=Infinity
  for(const shape of shapes){
    if(x<shape.x0-reach||x>shape.x1+reach||z<shape.z0-reach||z>shape.z1+reach)continue
    let best=reach*reach,y,gate=false,end=Infinity
    for(const {a,b,dx,dz,len2,entrance} of shape.edges){
      // The subgrade is cut at lattice crossings and neighbouring
      // footprints. Keep the exact same rounded vertices for a sloping
      // lot boundary. Rounding a single long edge independently would
      // otherwise leave hairline gaps between the two triangulations.
      if(shape.cuts&&!refine&&dx&&dz&&Math.abs(area(a,b,p))<.001*Math.sqrt(len2)){
        const along=(p[0]-a[0])*dx+(p[2]-a[2])*dz
        if(along>0&&along<len2)shape.cuts.set(x+','+z,[x,a[1],z])
      }
      const u=x-a[0],v=z-a[2]
      const t=Math.max(0,Math.min(1,(u*dx+v*dz)/len2))
      const d=(u-t*dx)**2+(v-t*dz)**2
      if(d>=best)continue
      best=d
      y=a[1]+t*(b[1]-a[1])
      gate=entrance&&Math.abs(t-.5)*Math.sqrt(len2)<2.5*Q
      if(!shape.street)end=Math.min(t,1-t)*Math.sqrt(len2)
    }
    if(y===undefined)continue
    const d=Math.sqrt(best)
    if(!shape.street)pad=Math.min(pad,d)
    // On a steep site leave the step at the higher retaining wall. Do
    // not raise the low sidewalk or build a steep ramp across a tiny joint.
    // Closed yard walls retain the exterior grade. Only the gate
    // directly connects a public approach to the interior court.
    const wall=shape.enclosed&&!gate
    // Two perpendicular approaches can rise together at an outside
    // corner. Ease their combined grade back to the single approach
    // limit within the last half metre of each side.
    const corner=Math.max(0,1-end/(.5*Q))
    if(wall)wallCap=Math.min(wallCap,y+d*wallGrade)
    else{
      cap=Math.min(cap,y+d*(approachGrade+.06*corner))
      if(!shape.street){
        // Two open frontages define a common apron even when a lower
        // enclosed terrace touches its end. Bound the crossfall from
        // the lower of the two, fading out distant edges at the search limit.
        const low=y-d*.03/Math.min(1,(reach-d)/(3*Q))
        shared=Math.max(shared,Math.min(low,highest))
        highest=Math.max(highest,low)
      }
    }
    near=Math.min(near,d)
    const w=(1-d/reach)**2/Math.max(1,d)
    weight+=w
    sum+=w*y
  }
  if(pad>=reach)return [x,base,z]
  // Avoid splitting a long edge inside the narrow foundation overhang.
  if(refine&&near<.15*Q)return null
  const target=sum/weight
  const taper=Math.min(1,(reach-pad)/(2*Q),(reach-near)/(3*Q))
  // Only a solid wall can retain the extra rise. Keep every street
  // and actual doorway cap, and limit that allowance to one riser.
  const apron=Math.max(Math.min(target,wallCap),Math.min(wallCap+.15*Q,shared))
  const rise=Math.min(cap,apron)-base-2
  return [x,Math.fround(base+rise*taper),z]
}

// A private plot only needs the original clipped polygon for fallback
// support. Forecourts share every oblique cut with the exterior paving.
// Fan the level bed around an interior point when rounding has made an
// edge slightly non-convex. Axis-aligned lots need no extra vertices.
export function lotSurface(pad,bounds,emit){
  const pts=clipConvexPolyToTile(pad.edges.map(e=>e.a),bounds)
  if(pts.length<3)return
  const cuts=pts.map(()=>[])
  let split=false
  if(pad.cuts)for(const p of pad.cuts.values()){
    if(pts.some(v=>p[0]===v[0]&&p[2]===v[2]))continue
    let best=-1,dist=2
    for(let i=0;i<pts.length;i++){
      const a=pts[i],b=pts[(i+1)%pts.length]
      const dx=b[0]-a[0],dz=b[2]-a[2]
      if(!dx||!dz)continue
      const t=((p[0]-a[0])*dx+(p[2]-a[2])*dz)/(dx*dx+dz*dz)
      if(t<=0||t>=1)continue
      const d=Math.abs(area(a,b,p))/Math.hypot(dx,dz)
      if(d<dist){dist=d;best=i}
    }
    if(best>=0){
      cuts[best].push(p)
      split=true
    }
  }
  if(!split){
    for(let i=2;i<pts.length;i++)if(area(pts[0],pts[i-1],pts[i])<0)emit(pts[0],pts[i-1],pts[i])
    return
  }
  const mid=[0,pts[0][1],0]
  for(const p of pts){mid[0]+=p[0];mid[2]+=p[2]}
  mid[0]=Math.round(mid[0]/pts.length)
  mid[2]=Math.round(mid[2]/pts.length)
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[(i+1)%pts.length]
    const along=p=>(p[0]-a[0])*(b[0]-a[0])+(p[2]-a[2])*(b[2]-a[2])
    let start=a
    const row=cuts[i].sort((p,q)=>along(p)-along(q))
    row.push(b)
    for(const [k,end] of row.entries()){
      // An exact collinear cut cannot change the level surface or its edge.
      if(k+1<row.length&&area(start,end,row[k+1])===0)continue
      if(area(mid,start,end)<0)emit(mid,start,end)
      start=end
    }
  }
}

export function gradeJoins(frame,bounds,compounds,slope){
  const shapes=[]
  for(const c of compounds){
    if(c.sector==='village')continue
    const [x,z]=frame.pointToDisplay(toQ(c.su),toQ(c.sv))
    const [a,b]=frame.vecToDisplay(c.faceU,c.faceV)
    // Private plinths overlap the subgrade by two ticks. Commercial
    // forecourts belong to the public pavement and share its cut line.
    const publicLot=publicFrontage(c)
    const inset=publicLot?0:2/Q
    const w=c.w*.5-inset,d=c.d*.5-inset
    const point=(u,v)=>[x+toQ(u*b+v*a),toQ(c.padY),z+toQ(v*b-u*a)]
    // Boundary walls are 240 mm thick on a centreline 170 mm inside
    // the court. End the exterior grade just inside their outer face.
    const rim=.065
    const left=-w+(c.court?.left?rim:0),right=w-(c.court?.right?rim:0)
    const back=-d+(c.court?.rear?rim:0),front=d-(c.court?.front?rim:forecourtRun(c))
    const pad=footprint([point(left,back),point(left,front),point(right,front),point(right,back)],false)
    if(publicLot){pad.shop=c;pad.cuts=new Map()}
    if(c.court){
      pad.enclosed=true
      if(c.court.gate)pad.edges[1].entrance=true
    }
    if(pad.x1>=bounds.x0-reach&&pad.x0<=bounds.x1+reach&&
       pad.z1>=bounds.z0-reach&&pad.z0<=bounds.z1+reach)shapes.push(pad)
  }
  if(!shapes.length)return null
  const pads=shapes.slice()
  const street=corners=>{
    const shape=footprint(corners,true)
    if(shape)shapes.push(shape)
  }
  const vertices=new Map(),faces=[]
  function vertex(p){
    const k=(p[0]-bounds.x0)*(bounds.z1-bounds.z0+1)+p[2]-bounds.z0
    let v=vertices.get(k)
    if(!v){
      v=p
      v.id=vertices.size
      vertices.set(k,v)
    }
    return v
  }

  // A near-parallel cut can leave facets only millimetres wide. Relax
  // shared vertices against the longest edge of each steep face while
  // keeping tile boundaries fixed. Distribute the correction across
  // all three corners in proportion to their barycentric weights.
  function settle(){
    const fixed=p=>p[0]===bounds.x0||p[0]===bounds.x1||p[2]===bounds.z0||p[2]===bounds.z1
    // The grid and pad edges sometimes intersect at a very shallow angle.
    // A grid diagonal is not a physical boundary. Where two faces share
    // material, try the opposite diagonal before moving any ground.
    function rejoin(){
      const lookup=new Map()
      const key=(a,b)=>a.id*vertices.size+b.id
      const store=face=>{
        const t=face.tri
        for(let i=0;i<3;i++)lookup.set(key(t[i],t[(i+1)%3]),face)
      }
      for(const f of faces)store(f)
      for(const f of faces){
        const tri=f.tri,old=slope(...tri)
        if(old<=repairGrade)continue
        for(let i=0;i<3;i++){
          const a=tri[i],b=tri[(i+1)%3],c=tri[(i+2)%3]
          const g=lookup.get(key(b,a))
          if(!g||g.style.mat!==f.style.mat||g.style.fx!==f.style.fx)continue
          const d=g.tri[(g.tri.indexOf(b)+2)%3]
          if(area(c,d,b)>=0||area(d,c,a)>=0)continue
          if(Math.max(slope(c,d,b),slope(d,c,a))>=Math.max(old,slope(...g.tri)))continue
          lookup.delete(key(a,b))
          lookup.delete(key(b,a))
          f.tri=[c,d,b]
          g.tri=[d,c,a]
          store(f)
          store(g)
          break
        }
      }
    }
    if(!faces.some(f=>slope(...f.tri)>repairGrade))return
    rejoin()
    for(let pass=0;pass<40;pass++){
      let changed=false
      for(const {tri} of faces){
        if(slope(...tri)<=.33)continue
        // Prefer the seam itself as the reference if two corners
        // are fixed. This leaves a free altitude to adjust instead of
        // extrapolating a large displacement through a tiny weight.
        let len=0,a,b,c
        for(let i=0;i<3;i++){
          const p=tri[i],q=tri[(i+1)%3],d=(q[0]-p[0])**2+(q[2]-p[2])**2
          if(fixed(p)&&fixed(q)){len=d;a=p;b=q;c=tri[(i+2)%3];break}
          if(d>len){len=d;a=p;b=q;c=tri[(i+2)%3]}
        }
        const change=b[1]-a[1],max=wallGrade*Math.sqrt(len)
        if(Math.abs(change)>max&&!(fixed(a)&&fixed(b))){
          const amount=(change-Math.sign(change)*max)/(fixed(a)||fixed(b)?1:2)
          if(!fixed(a))a[1]=Math.fround(a[1]+amount)
          if(!fixed(b))b[1]=Math.fround(b[1]-amount)
          changed=true
        }
        const t=((c[0]-a[0])*(b[0]-a[0])+(c[2]-a[2])*(b[2]-a[2]))/len
        const allowance=Math.sqrt(Math.max(0,jointGrade**2-(b[1]-a[1])**2/len)/len)*Math.abs(area(a,b,c))
        const error=c[1]-a[1]-t*(b[1]-a[1])
        const delta=Math.abs(error)-allowance
        if(delta<.00001)continue
        const wa=fixed(a)?0:1-t,wb=fixed(b)?0:t,wc=fixed(c)?0:-1
        const weight=wa*wa+wb*wb+wc*wc
        if(!weight)continue
        const k=Math.sign(error)*delta/weight
        for(const [p,w] of [[a,wa],[b,wb],[c,wc]]){
          const y=Math.fround(p[1]+w*k)
          if(y!==p[1]){p[1]=y;changed=true}
        }
      }
      if(!changed)break
      // Recheck diagonals after neighbouring vertices have moved.
      if(pass===8)rejoin()
    }
  }

  function finish(){
    settle()
    for(const {tri,emit} of faces)emit(...tri)
  }

  function pave(a,b,c,emit,style){
    const x0=Math.min(a[0],b[0],c[0]),x1=Math.max(a[0],b[0],c[0])
    const z0=Math.min(a[2],b[2],c[2]),z1=Math.max(a[2],b[2],c[2])
    const nearby=shapes.filter(s=>s.x1>=x0-reach&&s.x0<=x1+reach&&s.z1>=z0-reach&&s.z0<=z1+reach)
    if(!nearby.some(s=>!s.street))return false
    const pieces=carve(a,b,c,nearby)
    if(!pieces.length)return true
    // The grid alternates diagonals, so the cell across any edge is
    // its reflection. Include its cuts even across a streamed tile seam.
    const corners=new Set(pieces.flat())
    for(const [p,q,r] of [[a,b,c],[b,c,a],[c,a,b]]){
      const x=p[0]===q[0]?2*p[0]-r[0]:p[2]===q[2]?r[0]:p[0]+q[0]-r[0]
      const z=p[2]===q[2]?2*p[2]-r[2]:p[0]===q[0]?r[2]:p[2]+q[2]-r[2]
      for(const poly of carve(q,p,[x,0,z],nearby)){
        for(const v of poly)if(Math.abs(area(p,q,v))<1e-5)corners.add(v)
      }
    }
    const all=[...corners]
    for(const poly of pieces)stitch(poly,all,nearby,slope,(...points)=>{
      faces.push({tri:points.map(vertex),emit,style})
    })
    return true
  }
  return {street,pads,pave,finish}
}
