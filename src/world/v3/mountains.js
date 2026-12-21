// Continuous, seed-dependent bedrock relief in metres.
import {siteU} from './sites.js'
import {lakeWidth} from './drainage.js'
import {BASIN_PITCH as P} from './limits.js'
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

// Signed upper-slope detail in metres. Local rock erodes along strike.
// Settlement suitability uses the broader regional relief field above.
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

// Erodible rock at the heads of adjacent drainage basins separates the
// outcrops. Each outcrop has irregularly spaced cores at different heights,
// bearings and distances from the two rivers. Address by the warped point,
// so neither a basin address nor a height tile clips the physical outcrop.
const outcrops=new Map()
function outcrop(seed,k,j){
  const key=seed+'/'+k+'/'+j
  if(outcrops.has(key))return outcrops.get(key)
  const draw=role=>hash(seed^role,k,j)
  const body=[]
  const count=draw(410)<-.3?2:3
  for(let i=0;i<count;i++){
    const r=n=>draw(620+i*13+n)
    body.push({
      x:.15+.7*(i+.5+.42*r(0))/count, z:.55+.265*r(1),
      rx:.33+.105*r(2), rz:.255+.10*r(3),
      tilt:.77*r(4), height:124+39*r(5),
    })
  }
  if(outcrops.size>=512)outcrops.delete(outcrops.keys().next().value)
  outcrops.set(key,body)
  return body
}

// A rock contact joins the heads of two sediment fans. A resistant
// section can continue across the contact and join adjacent massifs.
function contact(root,k,j){
  const fan=siteU(root,k,j)-k*P
  return k*P+Math.max(fan+142,288+156*hash(root.b^0x90736,k,j))
}

const contacts=new Map()
function resistant(root,k,j){
  const key=root.id+'/'+k+'/'+j
  if(contacts.has(key))return contacts.get(key)
  const strength=n=>hash(root.b^0x302814,n,j)
  const rock=strength(k)
  let h=0
  if(rock>strength(k-1)&&rock>strength(k+1)){
    // Alluvial basins with a large permanent lake erode the weaker joins.
    const erosion=Math.max(lakeWidth(root,k,j),lakeWidth(root,k,j+1))
    h=(132+50*rock)*Math.min(1,Math.max(0,1-erosion/24)*3)
  }
  if(contacts.size>=1024)contacts.delete(contacts.keys().next().value)
  contacts.set(key,h)
  return h
}

export function uplift(root,U,V,geo,j,lower,upper){
  const seed=root.b
  const x=U+82*noise(seed^0x7346,(U+V*.52)/455,(V-.37*U)/395)
    +29*noise(seed^0x47ad,(U-.4*V)/192,(V+.42*U)/210)
  const z=V+105*noise(seed^0x168a,(V-.42*U)/380,(U+.5*V)/467)
    +27*noise(seed^0x82a9,(U+.26*V)/167,(V-.6*U)/190)
  const fraction=Math.min(1,Math.max(0,((V-lower)/(upper-lower)-.24)/.58))
  const divide=k=>lerp(contact(root,k,j),contact(root,k,j+1),fade(fraction))
  let k=Math.floor(x/P)
  if(x<divide(k))k--
  const left=divide(k),right=divide(k+1)
  const t=(x-left)/(right-left),s=(z-lower)/(upper-lower)
  let mass=0
  const side=t<.5?k:k+1
  const strength=resistant(root,side,j)
  if(strength>0){
    const dx=(x-(t<.5?left:right))/405
    const dz=(s-.53-.135*hash(seed^4328,side,j)+dx*.21)/.36
    const r=dx*dx+dz*dz
    if(r<1)mass=(strength*(1-r)**2)**2
  }
  for(const m of outcrop(seed,k,j)){
    const dx=t-m.x,dz=s-m.z-m.tilt*dx
    const radius=Math.min(m.rx,m.x-.091,.909-m.x)
    const r=dx*dx/(radius*radius)+dz*dz/(m.rz*m.rz)
    if(r<1){
      const h=m.height*(1-r)**2
      mass+=h*h
    }
  }
  // A broad weathered base binds the outcrops. The patterns of bedrock,
  // joints and surface drainage all have different orientations.
  const broad=Math.max(0,1-((t-.5)/.427)**2)
  // A regional change of bedrock strength turns whole stretches of
  // the divide into lower, rolling foothills.
  const weathering=noise(seed^0xc7d9,(U+.55*V)/1750,(V-.78*U)/869)
  const hardness=fade(Math.min(1,Math.max(0,(weathering+.61)/.96)))
  const foundation=mountainRelief(root,U,V,geo)
  const cut=noise(seed^0xf018a,(x+.31*z)/185,(z-.38*x)/220)
  // Round only this uplift fold's tightest crests. The settlement-scoring
  // mountainRelief field keeps its original ridge profile.
  const foldNoise=noise(seed^0x381ab,(x+.72*z)/430,(z-.68*x)/212)
  const fold=1-Math.sqrt(foldNoise*foldNoise+.016)/Math.sqrt(1.016)
  const raw=(Math.sqrt(mass)*(.49+.0025*foundation)+broad*broad*(12+.5*foundation))*
    (.67+.34*cut+.50*fold*fold)*(.31+1.03*hardness)
  const foothills=noise(seed^0x4b11,(x+.45*z)/321,(z-.29*x)/244)
  const detail=mountainCragDetail(root,x*.82+z*.44,z*.82-x*.44)
  const floor=8.35+2.3*noise(seed^0x75a1,U/520,V/480)+.55*noise(seed^0x56f2,x/210,z/180)
  return {height:raw/(1+raw*.00086)+Math.min(1,raw/115)*.44*detail+Math.max(0,foothills)**2*3.8,floor}
}
