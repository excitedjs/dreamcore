// Exact tile clipper: clips structural triangles, vertical walls, and barriers to [x0, x1] x [z0, z1]
// in exact display ticks (Q = 1024/m), preserving identical boundary 3D vertices across adjacent tiles!
import {orient2D} from './frame.js'
import {triangulateConvex3D,roundDivBig} from './surface.js'

function gcdBig(a,b){
  a=a<0n?-a:a; b=b<0n?-b:b
  while(b!==0n){const t=a%b;a=b;b=t}
  return a===0n?1n:a
}
function normRat(n,d){
  if(d<0n){n=-n;d=-d}
  const g=gcdBig(n,d)
  return [n/g,d/g]
}

// Clip a 3D rational polygon [{xn,xd,yn,yd,zn,zd}] against an axis-aligned half-plane:
// axis='x'|'z', limit=BigInt, keepGreater=true (>= limit) or false (<= limit).
// Canonicalizes segment endpoints (p <= q) before interpolating BOTH the other horizontal axis AND Y
// along the shared 3D edge — so two incident triangles sharing an edge ALWAYS get identical Y ticks!
function clipAxisRational(poly,axis,limit,keepGreater){
  if(poly.length<3)return []
  const inside=p=>{
    const n=axis==='x'?p.xn:p.zn, d=axis==='x'?p.xd:p.zd
    return keepGreater?(n>=limit*d):(n<=limit*d)
  }
  const cmpRat=(an,ad,bn,bd)=>an*bd-bn*ad
  const hit=(rawP,rawQ)=>{
    // Canonical endpoint ordering so shared edge (A,B) vs (B,A) yields identical rational (x, y, z)!
    const cx=cmpRat(rawP.xn,rawP.xd,rawQ.xn,rawQ.xd)
    const cz=cx===0n?cmpRat(rawP.zn,rawP.zd,rawQ.zn,rawQ.zd):cx
    const p=cz<=0n?rawP:rawQ, q=cz<=0n?rawQ:rawP

    const pn=axis==='x'?p.xn:p.zn, pd=axis==='x'?p.xd:p.zd
    const qn=axis==='x'?q.xn:q.zn, qd=axis==='x'?q.xd:q.zd
    const on=axis==='x'?p.zn:p.xn, od=axis==='x'?p.zd:p.xd
    const rn=axis==='x'?q.zn:q.xn, rd=axis==='x'?q.zd:q.xd
    const tNum=(limit*pd-pn)*qd
    const tDen=qn*pd-pn*qd
    if(tDen===0n)return p
    const [othN,othD]=normRat(on*rd*tDen+tNum*(rn*od-on*rd),od*rd*tDen)
    const [yN,yD]=normRat(p.yn*q.yd*tDen+tNum*(q.yn*p.yd-p.yn*q.yd),p.yd*q.yd*tDen)
    return axis==='x'
      ?{xn:limit,xd:1n,yn:yN,yd:yD,zn:othN,zd:othD}
      :{xn:othN,xd:othD,yn:yN,yd:yD,zn:limit,zd:1n}
  }
  const out=[]
  for(let i=0;i<poly.length;i++){
    const curr=poly[i], prev=poly[(i+poly.length-1)%poly.length]
    const cIn=inside(curr), pIn=inside(prev)
    if(cIn){
      if(!pIn)out.push(hit(prev,curr))
      out.push(curr)
    }else if(pIn){
      out.push(hit(prev,curr))
    }
  }
  return out
}

// Clip a single 3D structural triangle [a, b, c] (each [xQ, yQ, zQ]) to tile bounds {x0, x1, z0, z1}.
// Carries exact BigInt rationals for ALL THREE coordinates (X, Y, Z) through all 4 tile borders and
// quantizes ONCE at the end — guaranteeing bit-identical (xQ, yQ, zQ) on every shared 3D edge!
// Exact 3D rational clip of ANY convex polygon (e.g. a 4-vertex road ribbon quad) to tile bounds,
// returning the clipped quantized polygon vertices (preserving all exact shared boundary vertices!).
export function clipConvexPolyToTile(poly,bounds){
  let cur=poly.map(([x,y,z])=>({xn:BigInt(x),xd:1n,yn:BigInt(y),yd:1n,zn:BigInt(z),zd:1n}))
  cur=clipAxisRational(cur,'x',BigInt(bounds.x0),true)
  cur=clipAxisRational(cur,'x',BigInt(bounds.x1),false)
  cur=clipAxisRational(cur,'z',BigInt(bounds.z0),true)
  cur=clipAxisRational(cur,'z',BigInt(bounds.z1),false)
  const pts=[]
  for(const p of cur){
    const q=[Number(roundDivBig(p.xn,p.xd)),Number(roundDivBig(p.yn,p.yd)),Number(roundDivBig(p.zn,p.zd))]
    const prev=pts[pts.length-1]
    if(!prev||prev[0]!==q[0]||prev[1]!==q[1]||prev[2]!==q[2])pts.push(q)
  }
  if(pts.length>1){
    const first=pts[0], last=pts[pts.length-1]
    if(first[0]===last[0]&&first[1]===last[1]&&first[2]===last[2])pts.pop()
  }
  return pts.length>=3?pts:[]
}

// Exact 3D rational clip of a single segment [a, b] (each [xQ, yQ, zQ]) to tile bounds {x0, x1, z0, z1}.
// Uses the EXACT same canonicalized BigInt rational edge intersection as clipConvexPolyToTile so
// vertical curb tops share BIT-IDENTICAL integer ticks (0.000 mm seam mismatch!) with clipped top quads!
export function clipSegment3DToTile(a,b,bounds){
  let p={xn:BigInt(a[0]),xd:1n,yn:BigInt(a[1]),yd:1n,zn:BigInt(a[2]),zd:1n}
  let q={xn:BigInt(b[0]),xd:1n,yn:BigInt(b[1]),yd:1n,zn:BigInt(b[2]),zd:1n}
  const planes=[
    ['x',BigInt(bounds.x0),true],
    ['x',BigInt(bounds.x1),false],
    ['z',BigInt(bounds.z0),true],
    ['z',BigInt(bounds.z1),false],
  ]
  const cmpRat=(an,ad,bn,bd)=>an*bd-bn*ad
  for(const [axis,limit,keepGreater] of planes){
    const inside=v=>{
      const n=axis==='x'?v.xn:v.zn, d=axis==='x'?v.xd:v.zd
      return keepGreater?(n>=limit*d):(n<=limit*d)
    }
    const pIn=inside(p), qIn=inside(q)
    if(!pIn&&!qIn)return null
    if(pIn&&qIn)continue
    const cx=cmpRat(p.xn,p.xd,q.xn,q.xd)
    const cz=cx===0n?cmpRat(p.zn,p.zd,q.zn,q.zd):cx
    const lo=cz<=0n?p:q, hi=cz<=0n?q:p
    const pn=axis==='x'?lo.xn:lo.zn, pd=axis==='x'?lo.xd:lo.zd
    const qn=axis==='x'?hi.xn:hi.zn, qd=axis==='x'?hi.xd:hi.zd
    const on=axis==='x'?lo.zn:lo.xn, od=axis==='x'?lo.zd:lo.xd
    const rn=axis==='x'?hi.zn:hi.xn, rd=axis==='x'?hi.zd:hi.xd
    const tNum=(limit*pd-pn)*qd
    const tDen=qn*pd-pn*qd
    if(tDen===0n)return null
    const [othN,othD]=normRat(on*rd*tDen+tNum*(rn*od-on*rd),od*rd*tDen)
    const [yN,yD]=normRat(lo.yn*hi.yd*tDen+tNum*(hi.yn*lo.yd-lo.yn*hi.yd),lo.yd*hi.yd*tDen)
    const m=axis==='x'
      ?{xn:limit,xd:1n,yn:yN,yd:yD,zn:othN,zd:othD}
      :{xn:othN,xd:othD,yn:yN,yd:yD,zn:limit,zd:1n}
    if(!pIn)p=m; else q=m
  }
  const pQ=[Number(roundDivBig(p.xn,p.xd)),Number(roundDivBig(p.yn,p.yd)),Number(roundDivBig(p.zn,p.zd))]
  const qQ=[Number(roundDivBig(q.xn,q.xd)),Number(roundDivBig(q.yn,q.yd)),Number(roundDivBig(q.zn,q.zd))]
  if(pQ[0]===qQ[0]&&pQ[2]===qQ[2])return null
  return [pQ,qQ]
}

export function clipTriToTile(tri,bounds){
  const {x0,x1,z0,z1}=bounds
  let poly=tri.map(([x,y,z])=>({xn:BigInt(x),xd:1n,yn:BigInt(y),yd:1n,zn:BigInt(z),zd:1n}))
  poly=clipAxisRational(poly,'x',BigInt(x0),true)
  poly=clipAxisRational(poly,'x',BigInt(x1),false)
  poly=clipAxisRational(poly,'z',BigInt(z0),true)
  poly=clipAxisRational(poly,'z',BigInt(z1),false)
  if(poly.length<3)return []

  const verts=[]
  for(const p of poly){
    const x=roundDivBig(p.xn,p.xd), yQ=roundDivBig(p.yn,p.yd), z=roundDivBig(p.zn,p.zd)
    const last=verts[verts.length-1]
    if(last&&last[0]===x&&last[2]===z)continue
    verts.push([x,yQ,z])
  }
  if(verts.length>1&&verts[0][0]===verts[verts.length-1][0]&&verts[0][2]===verts[verts.length-1][2])verts.pop()
  if(verts.length<3)return []
  return triangulateConvex3D(verts)
}

// Clip a 2D line segment [a, b] to half-open tile [x0, x1) x [z0, z1) using Liang-Barsky.
// Collinear walls lying exactly on x === x1 or z === z1 are owned by the +1 tile (zero duplicate emission!).
export function clipSegmentToTile(a,b,bounds){
  const {x0,x1,z0,z1}=bounds
  // Half-open tie rule for segments lying directly on tile boundaries:
  if(a[0]===x1&&b[0]===x1)return null
  if(a[1]===z1&&b[1]===z1)return null
  let t0=0, t1=1
  const dx=b[0]-a[0], dz=b[1]-a[1]
  const clip=(p,q)=>{
    if(p===0)return q>=0
    const r=q/p
    if(p<0){if(r>t1)return false; if(r>t0)t0=r}
    else{if(r<t0)return false; if(r<t1)t1=r}
    return true
  }
  if(!clip(-dx,a[0]-x0))return null
  if(!clip(dx,x1-a[0]))return null
  if(!clip(-dz,a[1]-z0))return null
  if(!clip(dz,z1-a[1]))return null
  if(t1-t0<=1e-9)return null
  const pa=[a[0]+Math.round(dx*t0),a[1]+Math.round(dz*t0)]
  const pb=[a[0]+Math.round(dx*t1),a[1]+Math.round(dz*t1)]
  if(pa[0]===pb[0]&&pa[1]===pb[1])return null
  return {t0,t1,a:pa,b:pb}
}

export function clipWallToTile(wall,bounds){
  const seg=clipSegmentToTile(wall.a,wall.b,bounds)
  if(!seg)return null
  const lerp=(u,v,t)=>u+Math.round((v-u)*t)
  return {
    ...wall,
    a:seg.a,b:seg.b,
    yLoA:lerp(wall.yLoA,wall.yLoB,seg.t0),
    yHiA:lerp(wall.yHiA,wall.yHiB,seg.t0),
    yLoB:lerp(wall.yLoA,wall.yLoB,seg.t1),
    yHiB:lerp(wall.yHiA,wall.yHiB,seg.t1),
  }
}

// Visible parapet/cheek caps use strict half-open tile ownership (ZERO duplicate caps across seams!).
export function clipCapToTile(bar,bounds){
  if(!(bar.visibleCapTopQ>bar.visibleCapBotQ+10))return null
  const seg=clipSegmentToTile(bar.a,bar.b,bounds)
  if(!seg)return null
  return {...bar,a:seg.a,b:seg.b}
}

// Collision barriers extend slightly across tile edges so a Walker within 0.26 m of a seam hits them seamlessly.
export function clipBarrierToTile(bar,bounds){
  const pad=Math.round(0.35*1024)
  const exp={x0:bounds.x0-pad,x1:bounds.x1+pad,z0:bounds.z0-pad,z1:bounds.z1+pad}
  const seg=clipSegmentToTile(bar.a,bar.b,exp)
  if(!seg)return null
  return {...bar,a:seg.a,b:seg.b}
}
