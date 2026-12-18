// Continuous 3D macro-terrain elevation & county topography field.
// Produces genuine towering ridged mountains (+38..+72 m), deep fertile valleys (~0 m),
// contoured terraced hillsides (梯田), hilltop ridge-dome towns, and continuous rolling
// mountainside towns where EVERY urban street slopes organically with the hills.
import {key,stream} from './world-seed.js'

const TAU=Math.PI*2
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}

const topoCache=new Map()
export function countyTopography(city){
  if(!city)return {type:'foothills',peak:0,grade:0,angle:.6,phase:0}
  const hit=topoCache.get(city.id)
  if(hit)return hit
  const r=stream(key(city.id,'topography/v2'))
  const roll=r()
  // Always orient hillside/ridge axes obliquely off-axis (never pure 0°/90°) so BOTH E-W and N-S streets slope!
  const quad=Math.floor(r(0,4))
  const angle=quad*(Math.PI*.5)+r(.32,1.25)
  const phase=r(0,TAU)
  let out
  if(roll<.35){
    // 35% Hilltop Mountain-Ridge Town: sculpted ridge dome crowning +12..+16 m and sloping down on all sides.
    out={type:'hilltop',peak:r(12.0,16.0),grade:0,angle,phase}
  }else if(roll<.70){
    // 35% Mountainside Sloped Town: continuous diagonal hillside grade (1.7..2.4 m per block) across the whole town!
    out={type:'hillside',peak:0,grade:r(1.7,2.4),angle,phase}
  }else if(roll<.90){
    // 20% Mountain-Ringed Valley Basin Town: concave rolling basin framed by +42..+72 m mountain peaks.
    out={type:'valley',peak:0,grade:0,angle,phase}
  }else{
    // 10% Rolling Foothills Town: gentle rolling streets (0..+9 m) amid terraced hills & valleys.
    out={type:'foothills',peak:0,grade:0,angle,phase}
  }
  if(topoCache.size>512)topoCache.clear()
  topoCache.set(city.id,out)
  return out
}

// Exact continuous elevation (in metres) at 36 m urban lattice intersection (i, j)
// (the NW corner x=-18, z=-18 of block (i, j)). Smoothly tapers to 0 m approaching rivers.
export function urbanCornerElev(worldSeed,city,i,j){
  if(worldSeed==null||!city)return 0
  const ch=city.channel
  const rDist=ch-i
  if(rDist<=0)return 0
  const rDamp=smooth(rDist/2.8)
  const topo=countyTopography(city)
  const ca=Math.cos(topo.angle), sa=Math.sin(topo.angle)
  let h=0
  if(topo.type==='hilltop'){
    const dx=(i-city.i)/Math.max(4.5,city.rx*.95)
    const dz=(j-city.j)/Math.max(4.2,city.rz*.95)
    const u=(dx*ca+dz*sa)*.72, v=(-dx*sa+dz*ca)*1.12
    const dome=Math.max(0,1-(u*u+v*v)*.62)
    const spur=1.7*Math.sin(i*.62+j*.46+topo.phase)*Math.cos(i*.36-j*.68+topo.phase)
    h=clamp(topo.peak*Math.pow(dome,.82)+spur*dome,0,18.5)
  }else if(topo.type==='hillside'){
    const along=(i-city.i)*ca+(j-city.j)*sa
    const base=7.8+along*topo.grade
    const roll=1.65*Math.sin(i*.56-j*.42+topo.phase)+.9*Math.cos(i*.39+j*.65+topo.phase)
    h=clamp(base+roll,0,18.5)
  }else if(topo.type==='valley'){
    const r=Math.hypot((i-city.i)/city.rx,(j-city.j)/city.rz)
    const bowl=Math.pow(clamp(r,0,1.25),1.75)*5.4
    const roll=.9*Math.sin(i*.60+j*.49+topo.phase)*(.35+.65*clamp(r,0,1))
    h=clamp(bowl+roll,0,9.5)
  }else{
    const roll=3.4+2.6*Math.sin(i*.50+j*.44+topo.phase)+1.3*Math.cos(i*.36-j*.59+topo.phase)
    h=clamp(roll,0,10.0)
  }
  return Math.round(h*rDamp*100)/100
}

// Representative elevation for a block (average of its 4 urban lattice corners; 0 for river/lake/rural).
export function urbanTileElev(worldSeed,site,i,j){
  if(worldSeed==null||!site||!site.city)return 0
  if(site.kind==='river'||site.kind==='lake'||site.kind==='fields'||site.kind==='village')return 0
  const ci=i??site.left, cj=j??site.top
  const h=(urbanCornerElev(worldSeed,site.city,ci,cj)+urbanCornerElev(worldSeed,site.city,ci+1,cj)+
    urbanCornerElev(worldSeed,site.city,ci,cj+1)+urbanCornerElev(worldSeed,site.city,ci+1,cj+1))*.25
  return Math.round(h*100)/100
}

const phaseCache=new Map()
function worldPhases(worldSeed){
  const k=worldSeed>>>0
  const hit=phaseCache.get(k)
  if(hit)return hit
  const r=stream(key(k,'terrain/mountain-v2'))
  const rot=r(.38,1.18) // Oblique mountain-chain orientation, never aligned to N/S/E/W!
  const p={
    cR:Math.cos(rot),sR:Math.sin(rot),
    a1:r(0,TAU),a2:r(0,TAU),a3:r(0,TAU),a4:r(0,TAU),
    b1:r(0,TAU),b2:r(0,TAU),b3:r(0,TAU),b4:r(0,TAU),
    w1:r(0,TAU),w2:r(0,TAU)
  }
  if(phaseCache.size>64)phaseCache.clear()
  phaseCache.set(k,p)
  return p
}

// Globally continuous sharp-ridged 3D mountain & deep-valley geomorphology field in world metres (X, Z).
// Wide fertile valley floors sit gently near 0 m (rivers, lakes, canals, rice paddies), while steep
// oblique mountain chains rise dramatically to +38..+72 m with sharp rocky crests, spurs, and ravines.
// Along infinite intercity highway corridors (highwayDamp > 0), peaks ease into scenic +10..+20 m passes
// flanked by towering +50..+72 m mountain walls right beside the road.
export function mountainField(worldSeed,X,Z,highwayDamp=0){
  if(worldSeed==null)return 0
  const p=worldPhases(worldSeed)
  // Rotate world space obliquely so mountain chains & valleys slash diagonally across the grid.
  const rx0=X*p.cR+Z*p.sR, rz0=-X*p.sR+Z*p.cR

  // Strong organic domain warp bends ridges and carves broad winding valleys.
  const wx=rx0+58*Math.sin(rz0/155+p.w1)+26*Math.cos((rx0+rz0)/105+p.w2)
  const wz=rz0+58*Math.cos(rx0/165+p.w2)+26*Math.sin((rx0-rz0)/112+p.w1)

  // Regional range stature: +28 m rolling hills to +54 m sweeping mountain ranges.
  const amp=28+26*(.5+.5*Math.sin(X/390+p.w1)*Math.cos(Z/410+p.w2))

  // Broad natural mountain-range vs wide-valley envelope (240-400 m across so slopes sit at natural 15°-35°!).
  const m1=Math.sin(wx/138+p.a1)*Math.cos(wz/172+p.a2)
  const m2=Math.sin((wx*.76+wz*.65)/88+p.a3)*Math.cos((wx*.65-wz*.76)/106+p.a4)
  const macro=.62*m1+.38*m2

  // 3-octave ridged multifractal: broad sweeping mountain spines + natural eroded spurs + crag details.
  const r1=Math.pow(clamp(1-Math.abs(Math.sin(wx/96+p.b1)*Math.cos(wz/118+p.b2)),0,1),1.45)
  const r2=Math.pow(clamp(1-Math.abs(Math.sin((wx*.62-wz*.78)/52+p.b3)),0,1),1.35)
  const r3=1-Math.abs(Math.sin((wx*.8+wz*.6)/28+p.b4+Math.cos(wz/34+p.a1)*.5))
  const ridge=.54*r1+.32*r2+.14*r3

  // Organic sweeping foothill apron rising smoothly from valley paddies into terraced ranges & rocky ridges.
  const mountMask=Math.pow(smooth((macro+.10)/.64),1.28)
  const valleyMask=smooth((-.08-macro)/.46)
  let h=mountMask*(amp*(.26+.74*ridge))-valleyMask*.06
  // Subtle geological rock strata benches break up smooth conical domes into realistic stepped flanks.
  if(h>3.5){
    const bench=.65*Math.sin(h*.44+wx*.022+p.b1)*smooth((h-3.5)/6.0)
    h=Math.max(0,h+bench)
  }

  // Smoothly carve walkable scenic mountain passes (+8..+15 m) along infinite intercity highways
  // while leaving +32..+54 m mountain ranges rising organically alongside the corridor!
  if(highwayDamp>0){
    const passH=Math.min(h,15.5)*(1-highwayDamp*.38)+Math.min(h,9.5)*(highwayDamp*.38)
    h=h*(1-highwayDamp)+passH*highwayDamp
  }
  return h
}
