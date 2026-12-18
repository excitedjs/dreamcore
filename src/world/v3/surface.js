// Exact planar polygon-minus-holes partition & deterministic triangulation (RFC §4.3).
// Every exposed horizontal point belongs to EXACTLY ONE structural face (zero overlaps, zero gaps!).
import {orient2D} from './frame.js'

// Signed area * 2 of a 2D polygon in integer ticks (BigInt exact).
export function polyArea2(pts){
  let sum=0n
  for(let i=0;i<pts.length;i++){
    const a=pts[i], b=pts[(i+1)%pts.length]
    sum+=BigInt(a[0])*BigInt(b[1])-BigInt(b[0])*BigInt(a[1])
  }
  return sum
}

// Exact BigInt division rounded to nearest integer (ties toward +Infinity), zero Float64 drift!
export function roundDivBig(num,den){
  if(den<0n){num=-num;den=-den}
  // floor((2*num + den) / (2*den))
  const twoNum=num*2n+den, twoDen=den*2n
  let q=twoNum/twoDen
  const r=twoNum%twoDen
  if(r<0n)q-=1n
  return Number(q)
}

// Canonical exact intersection of segment [p, q] with infinite line [a, b], independent of BOTH
// segment direction (p,q vs q,p) AND half-plane line direction (a,b vs b,a)!
export function intersectSegmentLineExact(p,q,ax,az,bx,bz){
  const pFirst=p[0]<q[0]||(p[0]===q[0]&&p[1]<=q[1])
  const P0=pFirst?p:q, P1=pFirst?q:p
  const aFirst=ax<bx||(ax===bx&&az<=bz)
  const A0x=BigInt(aFirst?ax:bx), A0z=BigInt(aFirst?az:bz)
  const A1x=BigInt(aFirst?bx:ax), A1z=BigInt(aFirst?bz:az)

  const dx1=A1x-A0x, dz1=A1z-A0z
  const dx2=BigInt(P1[0])-BigInt(P0[0]), dz2=BigInt(P1[1])-BigInt(P0[1])
  const den=dx1*dz2-dz1*dx2
  if(den===0n)return P0
  // Parameter t = orient(A0, A1, P0) / (orient(A0, A1, P0) - orient(A0, A1, P1)) = num / (-den)
  const num=(A0x-BigInt(P0[0]))*dz1-(A0z-BigInt(P0[1]))*dx1
  const x=P0[0]+roundDivBig(dx2*num,-den)
  const z=P0[1]+roundDivBig(dz2*num,-den)
  if(P0.length>=3&&P1.length>=3){
    const dy=BigInt(P1[2])-BigInt(P0[2])
    const y=P0[2]+roundDivBig(dy*num,-den)
    return [x,z,y]
  }
  return [x,z]
}

// Clip a convex or simple polygon against a half-plane a -> b (keeping left side: orient2D(a,b,p) >= 0).
// Uses exact canonical BigInt intersections so adjacent tiles clipping the same segment ALWAYS agree!
export function clipPolyHalfPlane(poly,ax,az,bx,bz){
  if(poly.length<3)return []
  const out=[]
  const inside=p=>orient2D(ax,az,bx,bz,p[0],p[1])>=0n
  for(let i=0;i<poly.length;i++){
    const curr=poly[i], prev=poly[(i+poly.length-1)%poly.length]
    const cIn=inside(curr), pIn=inside(prev)
    if(cIn){
      if(!pIn)out.push(intersectSegmentLineExact(prev,curr,ax,az,bx,bz))
      out.push(curr)
    }else if(pIn){
      out.push(intersectSegmentLineExact(prev,curr,ax,az,bx,bz))
    }
  }
  // Remove consecutive duplicate vertices.
  const clean=[]
  for(const p of out){
    const last=clean[clean.length-1]
    if(!last||last[0]!==p[0]||last[1]!==p[1])clean.push(p)
  }
  if(clean.length>1&&clean[0][0]===clean[clean.length-1][0]&&clean[0][1]===clean[clean.length-1][1])clean.pop()
  return clean.length>=3&&polyArea2(clean)!==0n?clean:[]
}

// Subtract a convex polygon hole (ordered CCW: positive area2) from a convex polygon P,
// returning a disjoint set of convex polygons whose union is EXACTLY P \ hole!
export function subtractConvexFromConvex(poly,hole){
  if(poly.length<3)return []
  // Ensure hole is CCW (positive orient2D on interior).
  const H=polyArea2(hole)>=0n?hole:[...hole].reverse()
  // Quick disjoint check: clip poly by H; if empty, poly is untouched.
  let inside=poly
  for(let i=0;i<H.length;i++){
    const a=H[i], b=H[(i+1)%H.length]
    inside=clipPolyHalfPlane(inside,a[0],a[1],b[0],b[1])
    if(!inside.length)return [poly]
  }
  // Partition P \ H by sequentially peeling off the half-plane OUTSIDE each edge of H!
  const pieces=[]
  let rem=poly
  for(let i=0;i<H.length;i++){
    const a=H[i], b=H[(i+1)%H.length]
    // Outside half-plane of edge a->b is left side of b->a!
    const outPiece=clipPolyHalfPlane(rem,b[0],b[1],a[0],a[1])
    if(outPiece.length>=3)pieces.push(outPiece)
    rem=clipPolyHalfPlane(rem,a[0],a[1],b[0],b[1])
    if(!rem.length)break
  }
  return pieces
}

// Subtract an array of convex holes from a list of convex polygons cleanly (exact non-overlapping partition!).
export function subtractHolesConvex(polys,holes){
  let cur=polys
  for(const h of holes){
    const next=[]
    for(const p of cur)next.push(...subtractConvexFromConvex(p,h))
    cur=next
  }
  return cur
}

// Deterministic fan triangulation of a convex polygon with 3D vertices [xQ, yQ, zQ] (upward +Y winding).
export function triangulateConvex3D(verts){
  if(verts.length<3)return []
  // Compute signed XZ area using orient2D(a,b,c) = (bx-ax)*(cz-az) - (bz-az)*(cx-ax).
  // In right-handed coordinates (+X right, +Y up, +Z toward viewer), upward (+Y) normal requires
  // (b-a) x (c-a) = (dz1*dx2 - dx1*dz2) > 0, i.e. orient2D(a,b,c) < 0!
  const pts2=verts.map(v=>[v[0],v[2]])
  const ordered=polyArea2(pts2)<0n?verts:[...verts].reverse()
  const tris=[]
  for(let i=1;i<ordered.length-1;i++){
    const a=ordered[0], b=ordered[i], c=ordered[i+1]
    if(orient2D(a[0],a[2],b[0],b[2],c[0],c[2])<0n)tris.push([a,b,c])
  }
  return tris
}

// Evaluate a planar height field yQ = plane(xQ, zQ) on a 2D polygon to produce 3D vertices [xQ, yQ, zQ].
export function liftPoly(poly2,evalYQ){
  return poly2.map(([xQ,zQ])=>[xQ,evalYQ(xQ,zQ),zQ])
}

// Pure BigInt point-in-triangle test for CCW triangle (a, b, c) in 2D integer ticks.
function pointInTriCCW(p,a,b,c){
  const o1=orient2D(a[0],a[1],b[0],b[1],p[0],p[1])
  const o2=orient2D(b[0],b[1],c[0],c[1],p[0],p[1])
  const o3=orient2D(c[0],c[1],a[0],a[1],p[0],p[1])
  return o1>=0n&&o2>=0n&&o3>=0n
}

// Pure BigInt proper segment intersection check (open interiors of [a,b] and [c,d]).
function segsProperlyCross(a,b,c,d){
  const o1=orient2D(a[0],a[1],b[0],b[1],c[0],c[1])
  const o2=orient2D(a[0],a[1],b[0],b[1],d[0],d[1])
  const o3=orient2D(c[0],c[1],d[0],d[1],a[0],a[1])
  const o4=orient2D(c[0],c[1],d[0],d[1],b[0],b[1])
  return ((o1>0n&&o2<0n)||(o1<0n&&o2>0n))&&((o3>0n&&o4<0n)||(o3<0n&&o4>0n))
}

// Pure BigInt point-on-open-segment check (strictly between a and b).
function pointOnOpenSeg(p,a,b){
  if(orient2D(a[0],a[1],b[0],b[1],p[0],p[1])!==0n)return false
  const minX=a[0]<b[0]?a[0]:b[0], maxX=a[0]>b[0]?a[0]:b[0]
  const minZ=a[1]<b[1]?a[1]:b[1], maxZ=a[1]>b[1]?a[1]:b[1]
  return p[0]>=minX&&p[0]<=maxX&&p[1]>=minZ&&p[1]<=maxZ&&
    !(p[0]===a[0]&&p[1]===a[1])&&!(p[0]===b[0]&&p[1]===b[1])
}

// Check if direction (curr -> target) lies strictly inside the interior cone of CCW polygon vertex (prev, curr, next).
function inInteriorCone(prev,curr,next,target){
  const reflex=orient2D(prev[0],prev[1],curr[0],curr[1],next[0],next[1])<=0n
  const o1=orient2D(curr[0],curr[1],next[0],next[1],target[0],target[1])
  const o2=orient2D(prev[0],prev[1],curr[0],curr[1],target[0],target[1])
  if(!reflex)return o1>0n&&o2>0n
  return !(o1<=0n&&o2<=0n)
}

// Deterministic pure-BigInt ear-clipping triangulation of a simple/weakly-simple CCW 2D polygon (zero new vertices!).
// Fail-closed: throws if exact BigInt projected area is not conserved to 0n!
export function earClipSimple2D(ring){
  const pts=[]
  for(const p of ring){
    const last=pts[pts.length-1]
    if(!last||last[0]!==p[0]||last[1]!==p[1])pts.push(p)
  }
  if(pts.length>1&&pts[0][0]===pts[pts.length-1][0]&&pts[0][1]===pts[pts.length-1][1])pts.pop()
  if(pts.length<3)return []
  const work=polyArea2(pts)>=0n?[...pts]:[...pts].reverse()
  const expectedArea2=polyArea2(work)
  const tris=[]
  let guard=work.length*work.length+16
  while(work.length>3&&guard-->0){
    let cut=-1
    for(let i=0;i<work.length;i++){
      const prev=work[(i+work.length-1)%work.length]
      const curr=work[i]
      const next=work[(i+1)%work.length]
      if(orient2D(prev[0],prev[1],curr[0],curr[1],next[0],next[1])<=0n)continue
      let empty=true
      for(let j=0;j<work.length;j++){
        const p=work[j]
        if((p[0]===prev[0]&&p[1]===prev[1])||(p[0]===curr[0]&&p[1]===curr[1])||(p[0]===next[0]&&p[1]===next[1]))continue
        if(pointInTriCCW(p,prev,curr,next)){empty=false;break}
      }
      if(empty){cut=i;break}
    }
    if(cut<0){
      const col=work.findIndex((_,i)=>{
        const prev=work[(i+work.length-1)%work.length], curr=work[i], next=work[(i+1)%work.length]
        return orient2D(prev[0],prev[1],curr[0],curr[1],next[0],next[1])===0n
      })
      if(col>=0){work.splice(col,1);continue}
      throw new Error(`earClipSimple2D failed to find valid ear (${work.length} vertices remaining)`)
    }
    const prev=work[(cut+work.length-1)%work.length], curr=work[cut], next=work[(cut+1)%work.length]
    tris.push([prev,curr,next])
    work.splice(cut,1)
  }
  if(work.length===3&&orient2D(work[0][0],work[0][1],work[1][0],work[1][1],work[2][0],work[2][1])>0n){
    tris.push([work[0],work[1],work[2]])
  }
  let gotArea2=0n
  for(const [a,b,c] of tris)gotArea2+=orient2D(a[0],a[1],b[0],b[1],c[0],c[1])
  if(gotArea2!==expectedArea2){
    throw new Error(`earClipSimple2D area conservation failed: got ${gotArea2}, expected ${expectedArea2}`)
  }
  return tris
}

// Connect strictly interior simple hole polygons into a CCW outer polygon via deterministic
// mutually-visible diagonal bridges (zero new vertices!) and fail-closed exact BigInt ear-clipping!
export function triangulatePolyWithHoles3D(outer,holes,evalYQ){
  let ring=polyArea2(outer)>=0n?[...outer]:[...outer].reverse()
  const outerArea2=polyArea2(ring)
  let holesArea2=0n
  // Canonical input-order-independent hole sorting: (maxX desc, maxZ desc, minX desc, minZ desc).
  const orderedHoles=holes.map(h=>{
    const cw=polyArea2(h)<=0n?[...h]:[...h].reverse()
    holesArea2+=-polyArea2(cw)
    let maxIdx=0, minX=cw[0][0], minZ=cw[0][1]
    for(let i=0;i<cw.length;i++){
      if(cw[i][0]<minX)minX=cw[i][0]
      if(cw[i][1]<minZ)minZ=cw[i][1]
      if(cw[i][0]>cw[maxIdx][0]||(cw[i][0]===cw[maxIdx][0]&&cw[i][1]>cw[maxIdx][1]))maxIdx=i
    }
    return {cw,maxIdx,maxX:cw[maxIdx][0],maxZ:cw[maxIdx][1],minX,minZ}
  }).sort((a,b)=>(b.maxX-a.maxX)||(b.maxZ-a.maxZ)||(b.minX-a.minX)||(b.minZ-a.minZ))

  for(let hi=0;hi<orderedHoles.length;hi++){
    const {cw,maxIdx}=orderedHoles[hi]
    const hPt=cw[maxIdx]
    const hPrev=cw[(maxIdx+cw.length-1)%cw.length], hNext=cw[(maxIdx+1)%cw.length]
    const cands=ring.map((p,idx)=>({idx,p,d2:BigInt(p[0]-hPt[0])**2n+BigInt(p[1]-hPt[1])**2n}))
      .sort((a,b)=>(a.d2<b.d2?-1:a.d2>b.d2?1:a.idx-b.idx))
    let bridgeIdx=-1
    for(const {idx,p} of cands){
      if(p[0]===hPt[0]&&p[1]===hPt[1])continue
      const rPrev=ring[(idx+ring.length-1)%ring.length], rNext=ring[(idx+1)%ring.length]
      // Must leave hPt strictly into the exterior of CW hole (i.e. interior cone of CW hole is exterior!)
      // and arrive at ring[idx] strictly inside the interior cone of CCW ring!
      if(!inInteriorCone(rPrev,p,rNext,hPt))continue
      if(!inInteriorCone(hPrev,hPt,hNext,p))continue
      let clear=true
      // Must not cross any edge of current ring or pass through any other vertex of ring.
      for(let k=0;k<ring.length;k++){
        const a=ring[k], b=ring[(k+1)%ring.length]
        if(segsProperlyCross(hPt,p,a,b)||pointOnOpenSeg(a,hPt,p)){clear=false;break}
      }
      if(!clear)continue
      // Must not cross any edge or vertex of THIS hole or ANY remaining unmerged hole!
      for(let hj=hi;hj<orderedHoles.length&&clear;hj++){
        const other=orderedHoles[hj].cw
        for(let k=0;k<other.length;k++){
          const a=other[k], b=other[(k+1)%other.length]
          if(segsProperlyCross(hPt,p,a,b)||pointOnOpenSeg(a,hPt,p)){clear=false;break}
        }
      }
      if(clear){bridgeIdx=idx;break}
    }
    if(bridgeIdx<0)throw new Error('Failed to find valid visible bridge for polygon hole')
    const merged=[]
    for(let i=0;i<=bridgeIdx;i++)merged.push(ring[i])
    for(let k=0;k<cw.length;k++)merged.push(cw[(maxIdx+k)%cw.length])
    merged.push(cw[maxIdx])
    for(let i=bridgeIdx;i<ring.length;i++)merged.push(ring[i])
    ring=merged
  }
  const tris2=earClipSimple2D(ring)
  let sum2=0n
  for(const [a,b,c] of tris2)sum2+=orient2D(a[0],a[1],b[0],b[1],c[0],c[1])
  if(sum2!==outerArea2-holesArea2){
    throw new Error(`triangulatePolyWithHoles3D exact area failed: ${sum2} vs ${outerArea2-holesArea2}`)
  }
  return tris2.map(([a,b,c])=>[
    [a[0],evalYQ(a[0],a[1]),a[1]],
    [c[0],evalYQ(c[0],c[1]),c[1]],
    [b[0],evalYQ(b[0],b[1]),b[1]],
  ])
}
