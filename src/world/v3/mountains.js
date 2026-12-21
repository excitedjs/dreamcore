// Continuous, seed-dependent raw relief in metres. Masks for valleys, passes and
// settlements belong to the terrain caller; this function does not inspect them.
// A fixed world-space orientation avoids rotating coordinates with position.
const fade=t=>t*t*(3-2*t)
const lerp=(a,b,t)=>a+(b-a)*t

// Integer lattice hash avoids allocating seed-tree addresses on each height query.
function hash(seed,x,z){
  let h=(seed^Math.imul(x,0x1f123bb5)^Math.imul(z,0x5f356495))|0
  h=Math.imul(h^(h>>>16),0x7feb352d)
  h=Math.imul(h^(h>>>15),0x846ca68b)
  return ((h^(h>>>16))>>>0)/2147483648-1
}
function noise(seed,x,z){
  const ix=Math.floor(x), iz=Math.floor(z), tx=fade(x-ix), tz=fade(z-iz)
  return lerp(lerp(hash(seed,ix,iz),hash(seed,ix+1,iz),tx),
    lerp(hash(seed,ix,iz+1),hash(seed,ix+1,iz+1),tx),tz)
}
// A rounded crest, with no absolute-value cusp at the ridge line.
function ridge(n){
  const r=1-Math.sqrt(n*n+0.0121)/Math.sqrt(1.0121)
  return Math.max(0,r)
}

export function mountainRelief(root,U,V,geo){
  const a=(root.a/4294967296)*Math.PI
  const c=Math.cos(a), s=Math.sin(a)
  const x=U*c+V*s, z=-U*s+V*c
  const seed=root.b|0
  // Broad, meandering range with several overlapping ridges and side spurs.
  const warp=noise(seed^0x351217,x/2800,z/1700)*350
  const macro=ridge(noise(seed^0x61b733,x/2500,(z+warp)/610))
  const spur=ridge(noise(seed^0x2ac841,(x+z*.30)/970,(z-warp*.32)/310))
  const foothill=ridge(noise(seed^0x1e0a5d,x/510,z/230))
  // Cross-strike spurs and drainage run down the flanks of the long ridge.
  // Warping their coordinates bends them instead of making parallel stripes.
  const branchX=x+100*noise(seed^0x5a61f1,x/800,z/900)
  const spurCross=ridge(noise(seed^0x18943d,branchX/330,(z+x*.15)/820))
  const channel=ridge(noise(seed^0x34c91a,branchX/220,(z-x*.10)/750))
  const gully=channel*channel*channel
  const crag=noise(seed^0x74c21b,x/210,z/115)
  const outcrop=ridge(noise(seed^0x4d7729,x/155,z/125))
  const crest=noise(seed^0x4c1037,x/520,z/900)
  // Incisions and subsidiary ridges remain below the larger massif rather
  // than being added as isolated, needle-like peaks. Scales remain visible on
  // the coarser 48–96 m distance meshes.
  const mass=macro*macro*(3-2*macro)
  const amplitude=0.88+0.24*((geo?.hardness ?? 0.5))
  return amplitude*(12+mass*(105+24*crest+24*spurCross-30*gully+10*crag+10*outcrop)
    +30*spur*(0.35+0.65*mass)+10*foothill)
}

// Signed detail in metres, for the rendered upper mountain only. Keep this
// separate from mountainRelief: pass and settlement planning use the latter
// as a stable score. The caller supplies the ridge and road-protection masks.
export function mountainCragDetail(root,U,V){
  const a=(root.a/4294967296)*Math.PI
  const c=Math.cos(a), s=Math.sin(a)
  const x=U*c+V*s, z=-U*s+V*c, seed=root.b|0
  const bend=95*noise(seed^0x1bc389,x/620,z/740)
  // Branching, cross-strike arêtes break up the skyline at 96 m LOD.
  const r=ridge(noise(seed^0x71a23f,(x+bend)/260,(z-.16*x)/570))
  const arrete=r*r*r
  // Rocky protrusions vary along those arêtes; no isolated needle cusps.
  const n=noise(seed^0x52d007,x/180,z/180)
  const rock=Math.max(0,n)
  const channel=ridge(noise(seed^0x28b523,(x+bend)/155,(z+.12*x)/640))
  const erode=channel*channel*channel*channel
  return 62*(arrete-.45)+55*rock*rock-20*erode+12*noise(seed^0x57d80c,x/120,z/130)
}
