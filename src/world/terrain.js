// Continuous 3D macro-terrain elevation & county topography field.
// Produces genuine forested mountains (+8..+26 m), contoured terraced hillsides (+1.5..+9 m),
// wide fertile valleys (~0 m), hilltop plateau towns (+4.6..+6.4 m), and stepped
// mountainside towns (+0..+7.2 m) while keeping rivers & lakes naturally at valley level (0 m).
import {key,stream} from './world-seed.js'

const TAU=Math.PI*2
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}

const topoCache=new Map()
export function countyTopography(city){
  if(!city)return {type:'lowland',baseElev:0,stepY:0,dirZ:1}
  const hit=topoCache.get(city.id)
  if(hit)return hit
  const r=stream(key(city.id,'topography'))
  const roll=r()
  // 35% Hilltop Mountain Town, 30% Stepped Hillside Town, 25% Valley Basin Town, 10% Rolling Lowland
  let out
  if(roll<.35){
    out={type:'hilltop',baseElev:r(7.2,9.2),stepY:0,dirZ:1}
  }else if(roll<.65){
    out={type:'hillside',baseElev:0,stepY:r(3.4,4.2),dirZ:r()<.5?-1:1}
  }else if(roll<.90){
    out={type:'valley',baseElev:0,stepY:0,dirZ:1}
  }else{
    out={type:'lowland',baseElev:0,stepY:0,dirZ:1}
  }
  if(topoCache.size>512)topoCache.clear()
  topoCache.set(city.id,out)
  return out
}

// Deterministic elevation (in metres) for an urban district terrace.
// All cells within one district [left..right) × [top..bottom) share one exact elevation
// so multi-cell estates, 2×1 civic compounds, and street props sit flush at 0.000 mm.
export function urbanTileElev(worldSeed,site){
  if(worldSeed==null||!site||!site.city)return 0
  if(site.kind==='river'||site.kind==='lake'||site.kind==='fields'||site.kind==='village')return 0
  const topo=countyTopography(site.city)
  const ch=site.city.channel
  if(topo.type==='hilltop'){
    if(site.left>ch)return 0
    if(site.right===ch)return Math.round(topo.baseElev*.5*100)/100
    return Math.round(topo.baseElev*100)/100
  }
  if(topo.type==='hillside'){
    if(site.left>ch)return 0
    const dBand=Math.round((site.top-site.city.j)/3.5)*topo.dirZ
    const maxTier=site.right===ch?1:2
    const tier=clamp(dBand,0,maxTier)
    return Math.round(tier*topo.stepY*100)/100
  }
  return 0
}

const phaseCache=new Map()
function worldPhases(worldSeed){
  const k=worldSeed>>>0
  const hit=phaseCache.get(k)
  if(hit)return hit
  const r=stream(key(k,'terrain/macro-phases'))
  const p={
    a1:r(0,TAU),a2:r(0,TAU),a3:r(0,TAU),a4:r(0,TAU),
    b1:r(0,TAU),b2:r(0,TAU),b3:r(0,TAU),b4:r(0,TAU),
    w1:r(0,TAU),w2:r(0,TAU)
  }
  if(phaseCache.size>64)phaseCache.clear()
  phaseCache.set(k,p)
  return p
}

// Smooth, globally continuous multi-octave warped mountain & valley field in unrotated world metres (X, Z).
// Tuned to the streaming visibility window (~80-115 m valley-to-peak span) so dramatic forested mountains
// (+14..+26 m), contoured terraced hillsides (+2..+10 m), and fertile valleys (~0 m) are clearly visible together.
export function mountainField(worldSeed,X,Z,roadDamp=0){
  if(worldSeed==null)return 0
  const p=worldPhases(worldSeed)
  // Smooth regional mountain range amplitude (16..26 m), 100% continuous across county borders.
  const amp=16.5+9.5*(.5+.5*Math.sin(X/260+p.w1)*Math.cos(Z/280+p.w2))

  // Domain warp curves mountain ranges & valleys organically off the orthogonal grid.
  const wx=X+24*Math.sin(Z/68+p.w1)+11*Math.cos((X+Z)/52+p.w2)
  const wz=Z+24*Math.cos(X/72+p.w2)+11*Math.sin((X-Z)/56+p.w1)

  // Macro range wave (~160-220 m wavelength => 80-110 m from valley floor to mountain crest!).
  const m1=Math.sin(wx/46+p.a1)*Math.cos(wz/50+p.a2)
  const m2=Math.sin((wx*.72+wz*.69)/36+p.a3)*Math.cos((wx*.69-wz*.72)/40+p.a4)
  const macro=.58*m1+.42*m2

  // Ridged mountain peaks & spurs.
  const ridge1=1-Math.abs(Math.sin(wx/34+p.b1)*Math.cos(wz/38+p.b2))
  const ridge2=1-Math.abs(Math.sin((wx*.6-wz*.8)/25+p.b3))
  const ridgeShape=Math.pow(clamp(.62*ridge1+.38*ridge2,0,1),1.38)

  // Medium hillside spurs & gullies.
  const detail=.55*Math.sin(wx/22+p.b4)*Math.cos(wz/24+p.b1)+.45*Math.sin((wx+wz)/17+p.b2)

  // Clear separation: fertile flat valley floors (~0 m) beside steeply rising terraced foothills & forested peaks (+12..+26 m).
  const hillMask=smooth((macro+.06)/.54)
  const gentleDip=smooth((-.08-macro)/.48)
  let h=hillMask*(amp*(.42+.58*ridgeShape)+1.35*detail)-gentleDip*.06*(.5+.5*detail)

  if(roadDamp>0){
    const damped=clamp(h,-.06,9.5)
    h=h*(1-roadDamp)+damped*roadDamp
  }
  return h
}
