// Phase 3 Dongfeng-Grade Urban Streetscape Emitter (L14/L15 Street Infrastructure & Life).
// Enforces strict carriageway clearance (roadAt >= halfW + 0.75), road-bounded drain/manhole stations,
// non-overlapping furniture reservations (>= 2.8 m), exact local grounding (finishedHeightAt),
// globally deduplicated 30 m utility poles with EXACT rotated crossarm sockets shared across full & proxy LODs,
// 4 unique overhead conductors (0 duplicates!), and v3-isolated grounded traffic lights!
import {local,seeded,lod,box,flat,panel,quad,triangle,column,wire,loop,rod,tube,solid,ground,light,bladeLeaf,vary,rand,cross,unit as vunit,vadd,vsub,vmul,M,FX,TAU} from '../geometry.js'
import {urbanCanopy} from './canopy.js'
import {child,unit,bits} from './seed.js'
import {toQ,fromQ} from './frame.js'
import {streetV,streetFrame} from './alignment.js'
import {roadAt,roadRibbonsInBounds,finishedHeightAt,SHELF_V,BACK_V,ROAD_LIFT} from './roads.js'
import {townPlan} from './plan.js'
import {compoundsInBounds,padContains} from './zoning.js'
import {lamp,pole,bench,tuft} from '../props.js'
import {busStop} from '../districts/street-furniture.js'
import {shopLayout,thresholdDepth} from '../districts/highstreet.js'
import {buildCompoundSpec} from './programs/spec.js'
import {commerceShopLayouts} from './programs/commerce.js'
import {bikeDetail} from '../details/bikedetail.js'
import {grassFan} from '../vegetation/understory.js'
import {leafSprays} from '../vegetation/leafdetail.js'
import {emitArbor} from './arbor.js'
import {streetNameForJunction,emitStreetNamePlate} from './street-names.js'
import {emitGutters} from './gutters.js'
import {BASIN_PITCH} from './limits.js'
import {streetTreeStyle} from './street-tree-style.js'

const P=BASIN_PITCH

// v3-isolated 1990s grounded cantilever traffic signal with embedded plinth (-0.35 m) & double-sided framed street blade.
// Kept isolated in v3/streetlife.js so legacy districts/civic.js stays 100% bit-identical!
export function v3TrafficLight(){
  const post=0x484e4a, housing=0x2a2d2b
  // Concrete plinth embedded 0.35 m below local ground so sloped curbs NEVER expose a floating base!
  box(0,-0.02,0,0.46,0.66,0.46,0x7d7a72,M.stone)
  column(0,0.26,0,0.10,4.85,post,M.iron,8,0.085)
  solid(0,1.5,0,0.44,3.0,0.44)
  // Carry the arm above the sign; a drop strap fixes the light housing.
  rod([0,5.12,0],[2.85,5.12,0],0.068,post,M.iron,4,0.056,0,0,false)
  rod([2.55,5.12,0],[2.55,4.93,0],0.036,post,M.iron,4,0.036,0,0,false)
  rod([0,4.28,0],[0.78,5.12,0],0.036,post,M.iron,5,0.036)
  // Two flat steel straps meet the blade and the underside of the arm.
  for(const x of [.82,1.54])
    quad([x-.024,4.985,0],[x+.024,4.985,0],[x+.024,5.075,0],[x-.024,5.075,0],post,M.iron)
  // Double-sided framed street-name blade with crisp white border & painted cross-arrow marks.
  box(1.18,4.82,0,1.16,0.34,0.04,0x274d84,M.paint)
  for(const faceZ of [-0.024,0.024]){
    box(1.18,4.97,faceZ,1.10,0.025,0.008,0xe6e1d3,M.paint)
    box(1.18,4.67,faceZ,1.10,0.025,0.008,0xe6e1d3,M.paint)
    box(0.64,4.82,faceZ,0.025,0.32,0.008,0xe6e1d3,M.paint)
    box(1.72,4.82,faceZ,0.025,0.32,0.008,0xe6e1d3,M.paint)
    // A symmetric direction arrow serves unnamed or not-yet-paged blades.
    // Named plates cover it on both sides, with a stable depth separation.
    const side=Math.sign(faceZ)
    local(1.18,4.82,side*.028,side<0?Math.PI:0,()=>{
      const white=0xe6e1d3
      quad([-.27,-.018,0],[.27,-.018,0],[.27,.018,0],[-.27,.018,0],white,M.paint)
      triangle([-.37,0,0],[-.27,-.06,0],[-.27,.06,0],white,M.paint)
      triangle([.37,0,0],[.27,.06,0],[.27,-.06,0],white,M.paint)
    })
  }
  box(2.55,4.38,0,0.42,1.12,0.32,housing,M.iron)
  // Each direction has a pressed bezel, round lens and a curved rain hood.
  // The housing and the existing phase/light coordinates remain unchanged.
  // The hood stays inside the original projecting visor envelope.
  function lens(axis,side,y,col,glow){
    const base=axis==='z'?.16:.21, tip=axis==='z'?.30:.34
    const point=(u,v,d)=>axis==='z'?[2.55+u,y+v,side*d]:[2.55+side*d,y+v,u]
    rod(point(0,0,base+.002),point(0,0,base+.025),.128,0x454945,M.iron,10,.128,0,0,true)
    rod(point(0,0,base+.027),point(0,0,base+.033),.103,col,M.plain,12,.103,glow?FX.lamp:0,glow,true)
    const radius=.135, segments=8
    for(let i=0;i<segments;i++){
      const a=Math.PI*i/segments,b=Math.PI*(i+1)/segments
      const p=(t,d)=>point(radius*Math.cos(t),radius*Math.sin(t),d)
      quad(p(a,base+.018),p(a,tip),p(b,tip),p(b,base+.018),housing,M.iron)
    }
    // Small retaining screws sit proud of the face plate.
    for(const u of [-.151,.151])box(...point(u,-.12,base+.009),.018,.018,.018,0x8b8e83,M.iron)
  }
  for(const faceS of [-1,1]){
    for(const [dy,col,glow] of [[.32,0x7a1b16,0],[0,0x7a5c14,0],[-.32,0x46e078,3.2]])
      lens('z',faceS,4.38+dy,col,glow)
    light(2.55,4.06,faceS*.32,.42,1)
  }
  // Cross-street traffic sees red while the main-street faces show green.
  for(const faceS of [-1,1]){
    for(const [dy,col,glow] of [[.32,0xe04431,3.2],[0,0x7a5c14,0],[-.32,0x1d5a2b,0]])
      lens('x',faceS,4.38+dy,col,glow)
    light(2.55+faceS*.32,4.70,0,.42,1)
  }
}

// Same grounded post and cantilever as the near signal, without lights or
// collision. Two uncapped triangular rods cost twelve triangles per signal.
export function v3TrafficLightProxy(){
  const post=0x484e4a
  rod([0,-0.06,0],[0,5.11,0],0.10,post,M.iron,3,0.085,0,0,false)
  rod([0,5.12,0],[2.85,5.12,0],0.068,post,M.iron,3,0.056,0,0,false)
}

// A parked, kickstand-supported roadster. Its compact footprint shares the
// same reserved curbside space as a bench and stays off the carriageway.
function curbBicycle(visualOnly=false,color=0x303934,detailSeed=null,slope=0,standY=0,stand=[-.23,.16]){
  const dark=color, metal=0x8e9388
  const point=([x,y,z])=>[x,y+slope*x,z]
  const bar=(a,b,r,c,m=M.iron,n=4)=>rod(point(a),point(b),r,c,m,n)
  for(const x of [-0.55,0.55]){
    loop(x,0.359+slope*x,0,0.336,0.023,0x292c29,true,20)
    loop(x,0.359+slope*x,0,0.303,0.012,metal,true,20)
    bar([x,.359,-.06],[x,.359,.06],.037,metal)
    // Six diameters form twelve visible spokes, each crossing the real hub.
    for(let i=0;i<6;i++){
      const a=i*Math.PI/6,dx=.303*Math.cos(a),dy=.303*Math.sin(a),y=.359+slope*x
      rod([x-dx,y-dy,0],[x+dx,y+dy,0],.0045,0xa9b1a8,M.plain,3,.0045,0,0,false)
    }
  }
  const axle=[-.08,.315,0],seat=[-.24,.849,0],rear=[-.55,.359,0],front=[.55,.359,0],head=[.352,.855,0]
  for(const [a,b] of [[axle,seat],[seat,head],[head,front],[seat,rear],[rear,axle],[axle,[.389,.749,0]]])bar(a,b,.021,dark)
  for(const side of [-1,1]){
    const points=[[.41,.689,0],[.285,1.099,0],[.286,1.099,side*.229],[.14,1.105,side*.229]].map(point)
    tube(points,.016,metal,M.iron,5)
  }
  bar(seat,[-.24,.947,0],.021,metal)
  box(-.27,.963+slope*-.27,0,.256,.065,.157,0x3d322a,M.iron)
  rod(point([-.11,.269,0]),[stand[0],standY+.006,stand[1]],.014,metal,M.iron,4)
  // The authored fittings share these exact frame coordinates. Avoid a
  // detached horizontal detail assembly when the bicycle is pitched.
  if(visualOnly&&detailSeed!==null&&Math.abs(slope)<.008)lod(1,()=>local(0,.009,0,0,()=>seeded(detailSeed,()=>bikeDetail((detailSeed&0xffff)/1000,(detailSeed>>>16)/1000,color))))
  if(!visualOnly)solid(0,0.48,0,1.55,0.95,0.34)
}

// Dongfeng's notice, with the same enamel frame and printed panels. It is
// scenery on the narrow curb strip and deliberately adds no collision.
function curbNotice(feet=[0,0]){
  box(0,1.555,0,3.84,1.63,.106,0x315451,M.iron)
  box(0,2.429,0,4.03,.093,.59,0x486566,M.iron)
  for(const [i,k] of [-1,1].entries())column(k*1.74,feet[i]+.01,0,.053,2.46-feet[i],0x456461,M.iron)
  panel(0,2.177,.06,1.05,.249,'courtTitle')
  panel(-.72,1.438,.061,1.594,1.073,'notice')
  panel(.56,1.438,.061,.694,1.077,'ad3')
  panel(1.376,1.438,.061,.69,1.077,'ad5')
}

// Muted 1990s summer olive-green palettes calibrated to match vegetation/stand.js hero trees under FX.foliage translucency!
const TREE_SPECIES={
  plane:{kind:0,tint:0x44622b,size:0.37,breadth:0.44,bark:0x6d5f4c},
  poplar:{kind:1,tint:0x4a6932,size:0.31,breadth:0.42,bark:0x837966},
  pagoda:{kind:2,tint:0x50682e,size:0.30,breadth:0.38,bark:0x675743},
  camphor:{kind:3,tint:0x345626,size:0.32,breadth:0.38,bark:0x645144},
  willow:{kind:4,tint:0x4e6830,size:0.38,breadth:0.20,bark:0x5f5342},
}
const UP=[0,1,0]
// A 1.25 m pavement leaves 3 cm behind this rim and 30 cm to the kerb.
const TREE_CURB_OFFSET=.76, PIT_WIDTH=.92

// The distant crown groups overlapping sprays at the ends of three forks.
// Both levels share the same trunk dimensions, species and approximate spread.
export function emitOrganicTree(lx,y,lz,seed,full,{whitewash=false,species='plane',height=null,spread=null,pitYaw=0,urban=true}={}){
  const sp=TREE_SPECIES[species]??TREE_SPECIES.plane
  const isWillow=species==='willow', isPoplar=species==='poplar'
  // The pit belongs to the pavement. Only the tree gets a random rotation.
  if(full&&whitewash)local(lx,y,lz,pitYaw,()=>{
    box(0,.04,0,PIT_WIDTH,.22,PIT_WIDTH,0x848178,M.stone)
    ground(0,.15,0,PIT_WIDTH,PIT_WIDTH)
    flat(0,.155,0,PIT_WIDTH-.18,PIT_WIDTH-.18,0x4c4639,M.soil)
    // Young weeds crowd one edge of the pit, with space around the root flare.
    seeded(seed^0x731a,()=>lod(1,()=>{
      const start=rand(0,TAU),count=Math.floor(rand(3,8))
      for(let i=0;i<count;i++){
        const a=start+i*rand(.51,.89),x=.246*Math.cos(a),z=.246*Math.sin(a)
        local(x,.156,z,a,()=>grassFan(rand(.15,.29),rand(.12,.22),vary(0x718449,rand(.83,1.12))))
      }
    }))
  })
  seeded(seed,()=>local(lx,y,lz,rand(0,TAU),()=>{
    const h=height??(6.8+rand(0,2.2))
    const width=spread??(isPoplar?0.65:isWillow?1.18:1.16)
    const r=width*(2.0+h*0.18)
    if(full&&urban)urbanCanopy(h,width)
    const bark=vary(sp.bark,rand(0.9,1.1))
    const trunkTop=h*(isPoplar?0.42:0.46)

    if(!full){
      column(0,-0.35,0,Math.max(0.14,h*0.023),trunkTop+0.35,bark,M.wood,4,Math.max(0.09,h*0.015))
      if(whitewash)column(0,0.05,0,Math.max(0.15,h*0.024),1.15,0xd4d0c4,M.paint,4,Math.max(0.13,h*0.021))
      // Three connected boughs carry overlapping, irregular crossed foliage
      // profiles. The bough ends sit inside their profiles, so neither the
      // foliage nor the high centre can appear detached at bridge range.
      for(let f=0;f<3;f++){
        const az=f*TAU/3+rand(-.25,.25)
        const cr=r*rand(.32,.48), radius=r*rand(.56,.69)
        const x=Math.cos(az)*cr,z=Math.sin(az)*cr
        const cy=h*(f===0?rand(.84,.91):rand(.62,.73))
        rod([0,trunkTop*.90,0],[x,cy,z],.082,bark,M.wood,3,.031,0,0,false)
        for(let plane=0;plane<3;plane++){
          const angle=az+plane*Math.PI/3,dx=Math.cos(angle),dz=Math.sin(angle)
          const width=radius*rand(.85,1.0),rise=radius*rand(.68,.80)
          const low=Math.max(2.85,cy-rise),high=cy+rise
          const color=vary(sp.tint,rand(.78,1.08))
          // Mirroring the same coverage gives neighbouring boughs different
          // silhouettes without a new texture or divergent shader path.
          const uv=rand(0,1)<.5?[0,0,1,1]:[1,0,0,1]
          // FX 26 is a proxy-only clumped cutout, shared by scene and depth.
          // Each card surrounds the supporting bough endpoint at its centre.
          quad([x-dx*width,low,z-dz*width],[x+dx*width,low,z+dz*width],
            [x+dx*width,high,z+dz*width],[x-dx*width,high,z-dz*width],
            color,M.plain,26,0,uv)
        }
      }
      return
    }

    const arbor=emitArbor(seed,{height:h,width,bark,whitewash,species})
    solid(0,1.2,0,0.42,2.4,0.42)

    // Connected, overlapping sprays extend across the crown rather than
    // ending in isolated tufts. All foliage stays above pedestrian headroom.
    const nLimbs=5
    const tips=[]
    for(let b=0;b<nLimbs;b++){
      const base=arbor.tips[b%arbor.tips.length]
      const a=Math.atan2(base[2],base[0])+(b>=3?(b%2?-.8:.8):0)+rand(-.28,.28)
      const reach=r*rand(.12,.30), tipY=Math.max(base[1],h*rand(.70,.92))
      const tip=[base[0]+Math.cos(a)*reach,tipY,base[2]+Math.sin(a)*reach]
      const mid=base.map((x,i)=>(x+tip[i])*.5)
      const inner=arbor.trunkTop.map((x,i)=>x+(base[i]-x)*.58)
      rod(base,mid,0.05,bark,M.bark,5,0.035)
      rod(mid,tip,0.035,bark,M.bark,4,0.018)
      rod(arbor.trunkTop,inner,0.045,bark,M.bark,4,0.018)
      tips.push([tip,a,0.85],[inner,a+0.45,0.64])
    }
    const upper=arbor.tips.reduce((a,b)=>a[1]>b[1]?a:b)
    tips.push([upper,rand(0,TAU),1.0])

    // On avenue trees, keep the lateral growth below the main crown. Start
    // each bough inside the actual bole fork, not at the tree's nominal axis.
    // A separate seed preserves the upper silhouette as these boughs vary.
    if(whitewash)seeded(seed^0x17c38,()=>{
      const start=rand(0,TAU),n=Math.floor(rand(2,5)),root=arbor.trunkTop
      for(let i=0;i<n;i++){
        const a=start+i*TAU/n+rand(-.33,.33),reach=r*rand(.35,.60)
        const end=[Math.cos(a)*reach,h*rand(.56,.79),Math.sin(a)*reach]
        const elbow=[.56*end[0]+rand(-.14,.14),root[1]+.36*(end[1]-root[1]),.56*end[2]+rand(-.14,.14)]
        rod(root,elbow,.069,bark,M.bark,5,.045)
        rod(elbow,end,.045,bark,M.bark,4,.017)
        tips.push([end,a,.68],[elbow,a+rand(1.1,2.1),.45])
        // Retain Dongfeng's fine folded sprays on the lowest sunlit forks,
        // where the player sees leaf edges against the sky at arm's length.
        seeded(seed^0x615b^i,()=>{
          const clear=p=>[p[0],Math.max(2.93,p[1]),p[2]]
          const dir=vunit(vsub(end,elbow))
          leafSprays(end,elbow,dir,sp.kind,r*.38,clear)
          leafSprays(elbow,root,dir,sp.kind,r*.29,clear)
        })
      }
    })
    for(let ti=0;ti<tips.length;ti++){
      const [rootPt,baseAz,tier]=tips[ti]
      for(let sIdx=0;sIdx<3;sIdx++){
        const nLeaves=30
        const emitShoot=()=>{
          const shootAz=baseAz+sIdx*2.15+rand(-0.48,0.48)
          const shootPitch=isWillow?rand(-0.9,-0.24):isPoplar?rand(0.12,0.76):rand(-0.52,0.78)
          const fwd=vunit([Math.cos(shootAz),shootPitch,Math.sin(shootAz)])
          const shootLen=r*(tier<.5?rand(.23,.41):rand(.38,.62))
          const crosswise=vunit(cross(UP,fwd)), bend=isWillow?-.22:rand(-.16,.22),path=[rootPt]
          for(let k=1;k<=3;k++){
            const t=k/3,point=vadd(rootPt,vmul(fwd,shootLen*t))
            point[1]=Math.max(2.85,point[1]+shootLen*bend*Math.sin(Math.PI*t))
            path.push(vadd(point,vmul(crosswise,shootLen*rand(-.07,.07)*t)))
            rod(path[k-1],path[k],.018-.003*k,bark,M.bark,3,.008)
          }
          for(let j=0;j<nLeaves;j++){
            const t=0.05+0.95*(j/(nLeaves-1))
            const k=Math.min(2,Math.floor(t*3)),f=t*3-k
            const orig=path[k].map((v,i)=>v+(path[k+1][i]-v)*f)
            const la=shootAz+(j%2?-1:1)*rand(0.55,1.85)
            const dir=vunit([Math.cos(la),rand(-0.68,0.62)+(isWillow?-1.10:0.06),Math.sin(la)])
            // Avenue foliage must read as a continuous crown at street
            // distance, without adding more branches or geometry batches.
            const len=sp.size*rand(0.75,1.16)*(1.08-0.16*t)*(whitewash?1.07:1)
            const tip=vadd(orig,vmul(dir,len))
            tip[1]=Math.max(2.65,tip[1])
            const across=vunit(cross(UP,dir))
            const norm=vunit(vadd(cross(dir,across),vmul(across,rand(-1.25,1.25))))
            const half=vmul(vunit(cross(norm,dir)),len*sp.breadth)
            const fold=vmul(norm,len*0.14)
            const shade=(0.74+0.30*tier)*(0.86+0.18*t)*rand(0.86,1.12)
            const color=vary(sp.tint,shade)
            if(j%3===0)bladeLeaf(orig,tip,half,fold,color,isWillow?0.95:0.57,sp.kind)
            else{
              // Small individual diamond-shaped leaves between the folded
              // hero leaves make a dense volume without broad crown plates.
              const mid=vadd(orig,vmul(dir,len*.44))
              quad(orig,vadd(mid,half),tip,vsub(mid,half),color,M.plain,FX.leaf)
            }
          }
        }
        if(sIdx>=2)lod(1,emitShoot)
        else emitShoot()
      }
    }
  }))
}
export function emitStreetTree(lx,y,lz,seed,full,whitewash=true){
  emitOrganicTree(lx,y,lz,seed,full,{whitewash,species:'plane'})
}

export function emitUrbanStreetlife(survey,bounds,ribbons,full,nearCompounds=[],options={}){
  const {root,frame}=survey
  const {x0,x1,z0,z1,cx,cz}=bounds
  const streetNode=child(root,'streetlife',0)
  const reserved=[] // Non-overlapping furniture reservations [u, v, rad] in survey space!
  const lifeCandidates=[]
  const emittedBusStops=[]

  const tilePoint=(u,v,requireInside)=>{
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(u),toQ(v))
    if(requireInside&&(dxQ<x0||dxQ>=x1||dzQ<z0||dzQ>=z1))return null
    return {lx:fromQ(dxQ-cx),lz:fromQ(dzQ-cz)}
  }
  const ownsPt=(u,v)=>tilePoint(u,v,true)
  // Fit the zebra bars to the carriageway, including the grade across the
  // ends of each bar. A small clearance keeps the two surfaces distinct.
  const crossingBar=(u,v,tx,tz,depth,roadId)=>{
    if(!ownsPt(u,v))return
    const ends=[-depth/2,-depth/6,depth/6,depth/2]
    const rails=[]
    for(const along of ends){
      const rail=[]
      for(const across of [-.19,.19]){
        const pu=u+tx*along+tz*across,pv=v+tz*along-tx*across
        const rd=roadAt(root,pu,pv)
        if(rd.id!==roadId||rd.dist>rd.halfW-.08)return
        const {lx,lz}=tilePoint(pu,pv,false)
        const y=options.sampleSurface?.(lx,lz)??rd.roadY+ROAD_LIFT
        rail.push([lx,y+.0025,lz])
      }
      rails.push(rail)
    }
    if(!full){
      const [start,before,after,end]=rails
      // Preserve the height of the middle course when the proxy uses one
      // graded quad. The centre owns the same footprint at both LODs.
      for(let i=0;i<2;i++){
        const shift=(before[i][1]+after[i][1]-start[i][1]-end[i][1])/2
        start[i][1]+=shift
        end[i][1]+=shift
      }
      rails.splice(1,2)
    }
    for(let i=1;i<rails.length;i++){
      const [a,b]=rails[i],[d,c]=rails[i-1]
      quad(a,b,c,d,0xd4d0bb,M.paint)
    }
  }
  // The visible sampler addresses the already emitted tile-local paver tops.
  // Probe the tire's contact patch, including paver edges, not terrain below.
  const fitFeet=(o,yaw,offsets,fallback)=>{
    const sample=options.sampleSurface,c=Math.cos(yaw),s=Math.sin(yaw),heights=[]
    for(const entry of offsets){
      const [x,z]=Array.isArray(entry)?entry:[entry,0]
      if(!sample){heights.push(fallback);continue}
      const px=o.lx+c*x+s*z,pz=o.lz-s*x+c*z,found=[]
      for(const dx of [-.012,0,.012])for(const dz of [-.012,0,.012]){
        const h=sample(px+dx,pz+dz)
        if(Number.isFinite(h))found.push(h)
      }
      if(!found.length)return null
      const lo=Math.min(...found),hi=Math.max(...found)
      if(hi-lo>.025)return null
      heights.push(hi)
    }
    if(Math.max(...heights)-Math.min(...heights)>.12)return null
    return heights
  }
  const fitBike=(o,yaw,fallback)=>{
    const wheels=fitFeet(o,yaw,[-.55,.55],fallback)
    if(!wheels)return null
    const c=Math.cos(yaw),s=Math.sin(yaw)
    // A kickstand cannot rest in a mortar gap. Move only its foot to a
    // nearby supported point; the bicycle and both tire contacts stay put.
    for(const stand of [[-.23,.16],[-.23,.12],[-.23,.20],[-.28,.16],[-.18,.16],[-.28,.12],[-.18,.20]]){
      const [x,z]=stand,px=o.lx+c*x+s*z,pz=o.lz-s*x+c*z
      if(options.sampleSurface&&!Number.isFinite(options.sampleSurface(px,pz)))continue
      const foot=fitFeet(o,yaw,[stand],fallback)
      if(foot&&Math.max(...wheels,foot[0])-Math.min(...wheels,foot[0])<=.12)return {feet:[...wheels,foot[0]],stand}
    }
    return null
  }
  const shopDoors=new WeakMap()

  // Check whether a sidewalk coordinate (u, v) falls inside ANY compound entrance / landmark sightline corridor!
  const blocksSightlineIn=(u,v,list)=>{
    for(const c of list){
      if(c.kind==='infill'||c.court&&!c.court.gate)continue
      const fu=c.faceU??0, fv=c.faceV??(fu?0:1)
      const du=u-c.su,dv=v-c.sv
      const along=du*fv-dv*fu, forward=du*fu+dv*fv
      if(Math.abs(along)<5.2&&Math.abs(forward-(c.d*0.5+4.2))<6.8)return true
      // A commercial compound can contain several independently positioned
      // storefronts; its central gate corridor alone misses the outer doors.
      if(c.kind==='commerce'&&c.node&&Math.abs(along)<c.w*.5+10&&Math.abs(forward)<c.d*.5+10){
        let doors=shopDoors.get(c)
        if(!doors){
          doors=commerceShopLayouts(c,buildCompoundSpec(c)).layouts.map(({sh,sx,sz,syaw})=>{
            const {centre,door}=shopLayout({...sh,family:sh.family%5})
            return {sx,sz,cos:Math.cos(syaw),sin:Math.sin(syaw),centre,door}
          })
          shopDoors.set(c,doors)
        }
        for(const {sx,sz,cos,sin,centre,door} of doors){
          const x=cos*(along-sx)-sin*(forward-sz),z=sin*(along-sx)+cos*(forward-sz)
          if(Math.abs(x-centre)<door*.5+.46&&z>thresholdDepth&&z<thresholdDepth+8)return true
        }
      }
    }
    return false
  }

  // Test the actual horizontal footprint against each oriented pad. The
  // reservation radius below is spacing, not the physical prop size.
  const clearOfPads=(u,v,list,shape)=>{
    if(typeof shape==='number')return !list.some(c=>padContains(c,u,v,shape))
    const {tx,tz,along,across}=shape, nx=-tz,nv=tx
    const radius=Math.hypot(along,across)
    for(const c of list){
      if(!padContains(c,u,v,radius))continue
      const fu=c.faceU??0,fv=c.faceV??1, dx=u-c.su,dv=v-c.sv
      const axes=[[fv,-fu],[fu,fv],[tx,tz],[nx,nv]]
      if(axes.every(([au,av])=>{
        const distance=Math.abs(dx*au+dv*av)
        const fixture=along*Math.abs(tx*au+tz*av)+across*Math.abs(nx*au+nv*av)
        const pad=c.w*.5*Math.abs(fv*au-fu*av)+c.d*.5*Math.abs(fu*au+fv*av)
        return distance<fixture+pad
      }))return false
    }
    return true
  }

  // Reserve a non-overlapping sidewalk furniture spot strictly clear of ALL carriageways, entrances & neighboring furniture!
  const tryReserve=(u,v,rad=1.5,shape=.25)=>{
    const rd=roadAt(root,u,v)
    if(rd.kind!=='none'&&rd.dist<rd.halfW+0.75)return false
    if(blocksSightlineIn(u,v,nearCompounds))return false
    if(!clearOfPads(u,v,nearCompounds,shape))return false
    for(const [ru,rv,rr] of reserved){
      if(Math.hypot(u-ru,v-rv)<rad+rr)return false
    }
    reserved.push([u,v,rad])
    return true
  }

  // Interpolate the same stations and normals used by a rendered cross road.
  // V is monotone on these ribbons, so the global V-grid remains tile-stable.
  const crossFrame=(rib,v)=>{
    const pts=rib.pts
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i]
      if(v<Math.min(a.v,b.v)-1e-8||v>Math.max(a.v,b.v)+1e-8||Math.abs(b.v-a.v)<1e-8)continue
      const t=(v-a.v)/(b.v-a.v),du=b.u-a.u,dv=b.v-a.v
      let nx=(a.nx??1)*(1-t)+(b.nx??1)*t,nv=(a.nv??0)*(1-t)+(b.nv??0)*t
      const norm=Math.hypot(nx,nv)
      if(norm<1e-8)return null
      nx/=norm;nv/=norm
      let tx=-nv,tz=nx
      if(tx*du+tz*dv<0){tx=-tx;tz=-tz}
      const aW=a.halfW??2.8,bW=b.halfW??aW
      return {u:a.u+(b.u-a.u)*t,v,nx,nv,tx,tz,halfW:aW+(bW-aW)*t}
    }
    return null
  }
  const ewFrame=(j,u,offsetV)=>streetFrame(root,j,u,offsetV)

  for(const rib of ribbons){
    if(rib.axis==='cross'&&rib.pts.length>=2){
      const first=rib.pts[0], last=rib.pts[rib.pts.length-1]
      const lo=Math.min(first.v,last.v), hi=Math.max(first.v,last.v)
      for(let n=Math.ceil((lo+3)/22);n*22<hi-3;n++){
        const v=n*22
        // Require the same cross street on both sides of the station, so a
        // tree never occupies an intersection or the end of the road.
        const ef=crossFrame(rib,v),before=crossFrame(rib,v-6),after=crossFrame(rib,v+6)
        if(!ef||!before||!after||roadAt(root,before.u,before.v).id!==rib.id||roadAt(root,after.u,after.v).id!==rib.id)continue
        const node=child(streetNode,'crossTree',Math.round((rib.cross?.u??first.u)*1024),n)
        const side=bits(node,'side',0)%2?1:-1
        const tu=ef.u+side*ef.nx*((ef.halfW??2.8)+TREE_CURB_OFFSET)
        const tv=ef.v+side*ef.nv*((ef.halfW??2.8)+TREE_CURB_OFFSET)
        const o=ownsPt(tu,tv)
        if(!o||!tryReserve(tu,tv,1.35,{tx:ef.tx,tz:ef.tz,along:PIT_WIDTH/2,across:PIT_WIDTH/2}))continue
        const pitYaw=Math.atan2(...frame.vecToDisplay(ef.tx,ef.tz))
        const style=streetTreeStyle(streetNode,node,tu,tv,v,side,rib.id,nearCompounds)
        emitOrganicTree(o.lx,finishedHeightAt(root,tu,tv)-0.02,o.lz,node.a,full,{whitewash:true,...style,pitYaw})
      }
      if(full&&options.curbLife!==false)for(let n=Math.ceil((lo-3)/36);n*36+9<hi-6;n++){
        const station=n*36+9, ef=crossFrame(rib,station)
        if(!ef||!crossFrame(rib,station-5)||!crossFrame(rib,station+5))continue
        const node=child(streetNode,'crossCurbLife',Math.round((rib.cross?.u??first.u)*1024),n)
        lifeCandidates.push({node,station,axis:'cross',roadId:rib.id,frameAt:t=>crossFrame(rib,t)})
      }
      continue
    }
    const isEW=rib.axis==='ew', isBack=rib.axis==='back'
    if(!isEW&&!isBack)continue
    const rowJ=Number(rib.id.split('/')[isEW?2:3])
    if(!Number.isFinite(rowJ))continue
    const offsetV=isEW?SHELF_V:(rib.offsetV??BACK_V)
    const uMinRib=Math.min(rib.pts[0].u,rib.pts[rib.pts.length-1].u)
    const uMaxRib=Math.max(rib.pts[0].u,rib.pts[rib.pts.length-1].u)

    const isUrbanAt=u=>{
      // Back ribbons are emitted only for planned urban streets; their new
      // extents need not coincide with the older county core radius.
      if(isBack)return true
      const main=townPlan(root,Math.round(u/P),rowJ).streets.find(s=>s.v===SHELF_V)
      return !!main&&main.hi>main.lo&&u>=main.lo&&u<=main.hi
    }
    const nearJunc=(u,side)=>{
      if(!rib.juncs)return false
      for(const jn of rib.juncs){
        const match=isBack?(jn.backSide===0||jn.backSide===side):(jn.side===0||jn.side===side)
        if(match&&Math.abs(u-jn.u)<6.5)return true
      }
      return false
    }

    // 1. Globally deduplicated 30 m Concrete Utility Poles + Single-Owner Overhead Power Wires!
    // Deterministically shifts any pole that falls inside a compound entrance / landmark sightline corridor!
    if(isEW){
      // Include the neighboring support for spans owned by this tile.
      const p0=Math.floor((uMinRib-30)/30), p1=Math.ceil((uMaxRib+30)/30)
      const poleVs=rib.pts.map(pt=>pt.v)
      poleVs.push(streetV(root,rowJ,p0*30-28,SHELF_V),streetV(root,rowJ,p1*30+28,SHELF_V))
      // Road ribbons carry junctions from the surrounding basins, even
      // though their point geometry is clipped to the requested tile.
      const poleJuncs=rib.juncs??[]
      const nearPoleJunc=u=>poleJuncs.some(jn=>(jn.side===0||jn.side===-1)&&Math.abs(u-jn.u)<6.5)
      // Query compounds ONCE for the entire pole span (deterministically identical across adjacent tiles!)
      const poleCompounds=compoundsInBounds(root,p0*30-28,p1*30+28,Math.min(...poleVs)-48,Math.max(...poleVs)+48)
      const poles=[]
      for(let pIdx=p0;pIdx<=p1;pIdx++){
        // A junction station has no support; shifting it can consume a curb
        // scene and block the avenue trees on the approach.
        if(!isUrbanAt(pIdx*30)||nearPoleJunc(pIdx*30))continue
        let ef,pu,pv,placed=false
        for(const off of [0,5.8,-5.8,8.5,-8.5]){
          const u=pIdx*30+off
          if(!isUrbanAt(u)||nearPoleJunc(u))continue
          const f=ewFrame(rowJ,u,SHELF_V)
          const x=f.u-f.nx*(4.2+1.02),z=f.v-f.nv*(4.2+1.02)
          const rd=roadAt(root,x,z)
          if(rd.kind!=='none'&&rd.dist<rd.halfW+.75)continue
          if(blocksSightlineIn(x,z,poleCompounds)||!clearOfPads(x,z,poleCompounds,.20))continue
          ef=f;pu=x;pv=z;placed=true;break
        }
        if(!placed)continue
        const [pxQ,pzQ]=frame.pointToDisplay(toQ(pu),toQ(pv))
        const lx=fromQ(pxQ-cx), lz=fromQ(pzQ-cz)
        const py=finishedHeightAt(root,pu,pv)
        const topH=11.8
        const owned=pxQ>=x0&&pxQ<x1&&pzQ>=z0&&pzQ<z1
        const [txD,tzD]=frame.vecToDisplay(ef.tx,ef.tz)
        const yawRoad=Math.atan2(txD,tzD)
        options.onUtilityPole?.({station:pIdx,u:pu,v:pv,owned})
        reserved.push([pu,pv,1.8])
        poles.push({pIdx,lx,ly:py,lz,topH,owned,yawRoad,pu,pv})
        if(owned){
          if(full){
            const pNode=child(streetNode,'pole',rowJ,pIdx)
            local(lx,py-0.08,lz,yawRoad,()=>seeded(pNode.a,()=>pole(0,0,0,topH)))
          }else{
            // Lightweight proxy utility pole matching BOTH crossarms AND ceramic insulator sockets (0 mm wire gap across LODs!).
            local(lx,py-0.08,lz,yawRoad,()=>{
              column(0,0,0,0.16,topH,0x948d7e,M.stone,5,0.10)
              box(0,topH-0.26,0,2.16,0.12,0.14,0x4c483f,M.iron)
              box(0,topH-1.30,0,2.16,0.12,0.14,0x4c483f,M.iron)
              for(const xL of [-0.52,0.52])box(xL,topH-0.13,0,0.12,0.26,0.12,0xb1b2a3,M.plain)
              for(const xL of [-0.64,0.64])box(xL,topH-1.17,0,0.12,0.26,0.12,0xb1b2a3,M.plain)
            })
          }
        }
      }
      // Emit 4 UNIQUE conductors per pole-to-pole span (0 duplicates!), anchored directly to pole()'s EXACT
      // rotated insulator sockets: upper crossarm (xLocal=+-0.52, y=topH-0.04) & lower crossarm (xLocal=+-0.64, y=topH-1.08)!
      if(full){
        const poleSocket=(p,xL,yL)=>[
          p.lx+Math.cos(p.yawRoad)*xL,
          p.ly-0.08+yL,
          p.lz-Math.sin(p.yawRoad)*xL,
        ]
        for(let k=1;k<poles.length;k++){
          const a=poles[k-1], b=poles[k]
          if(!a.owned||b.pIdx!==a.pIdx+1)continue
          options.onUtilitySpan?.({from:[a.pu,a.pv,a.ly],to:[b.pu,b.pv,b.ly],stations:[a.pIdx,b.pIdx]})
          for(const xL of [-0.52,0.52]){
            wire(poleSocket(a,xL,a.topH-0.04),poleSocket(b,xL,b.topH-0.04),0.56,0.015)
          }
          for(const xL of [-0.64,0.64]){
            wire(poleSocket(a,xL,a.topH-1.08),poleSocket(b,xL,b.topH-1.08),0.70,0.018)
          }
        }
      }
    }

    // Reserve Main/Back street lamps, traffic lights & bus stops BEFORE branching on !full so
    // proxy and full street trees reserve the EXACT SAME spots (zero LOD tree pop-in/mismatch!).
    const tlSpots=[], lampSpots=[], busSpots=[], benchSpots=[]
    if(isEW&&rib.juncs){
      const seenSignals=new Set()
      for(const jn of rib.juncs){
        if(jn.hw!==2.8)continue
        const key=Math.round(jn.u*1024)
        if(seenSignals.has(key))continue
        seenSignals.add(key)
        for(const side of [-1,1]){
          for(const distance of [5.5,7,8.5,10,12,14]){
            const tu=jn.u+side*distance
            if(tu<uMinRib+1||tu>uMaxRib-1||!isUrbanAt(tu))continue
            const ef=ewFrame(rowJ,tu,SHELF_V)
            const tv=ef.v+side*ef.nv*(4.2+1.02), tU=ef.u+side*ef.nx*(4.2+1.02)
            // Select before tile ownership so adjacent tiles make the same choice.
            const rd=roadAt(root,tU,tv)
            if(rd.kind!=='none'&&rd.dist<rd.halfW+0.75)continue
            if(blocksSightlineIn(tU,tv,nearCompounds))continue
            const o=ownsPt(tU,tv)
            if(!tryReserve(tU,tv,1.6,{tx:ef.tx,tz:ef.tz,along:.23,across:.23}))continue
            if(o)tlSpots.push({tU,tv,o,ef,side,junctionU:jn.u})
            break
          }
        }
      }
    }
    const s0=Math.floor(uMinRib/18), s1=Math.ceil(uMaxRib/18)
    for(let sIdx=s0;sIdx<=s1;sIdx++){
      const u=sIdx*18+9
      if(u<uMinRib+1||u>uMaxRib-1||!isUrbanAt(u))continue
      const ef=ewFrame(rowJ,u,offsetV)
      const hw=isEW?4.2:2.6
      const lampSide=isEW?(Math.abs(sIdx)%2===0?1:-1):-1
      if(!nearJunc(u,lampSide)){
        const lu=ef.u+lampSide*ef.nx*(hw+0.92), lv=ef.v+lampSide*ef.nv*(hw+0.92)
        const o=ownsPt(lu,lv)
        if(o&&tryReserve(lu,lv,1.4,.20))lampSpots.push({sIdx,lu,lv,o,ef,lampSide})
      }
      const dNode=child(streetNode,'curb',rowJ,sIdx,isEW?0:Math.round(offsetV*1024))
      let busPlaced=false
      if(isEW&&!busSpots.length){
        const first=bits(dNode,'busSide',0)%2?1:-1
        outer:for(const shift of [-5,0,5])for(const side of [first,-first])for(const setback of [2.62,3.6,4.6,5.6,7,8.5,10,12]){
          const station=u+shift
          if(station<uMinRib+4||station>uMaxRib-4||!isUrbanAt(station)||nearJunc(station-4,side)||nearJunc(station+4,side))continue
          const efB=ewFrame(rowJ,station,SHELF_V)
          const bu=efB.u+side*efB.nx*(hw+setback),bv=efB.v+side*efB.nv*(hw+setback)
          const o=ownsPt(bu,bv)
          if(!o||!clearOfPads(bu,bv,nearCompounds,{tx:efB.tx,tz:efB.tz,along:3.36,across:1.04}))continue
          let safe=true,low=Infinity,high=-Infinity
          for(const x of [-3.36,-2.24,-1.12,0,1.12,2.24,3.36])for(const z of [-1.04,0,1.04]){
            const pu=bu+efB.tx*x+efB.nx*z,pv=bv+efB.tz*x+efB.nv*z
            const rd=roadAt(root,pu,pv),y=finishedHeightAt(root,pu,pv)
            if(!ownsPt(pu,pv)||blocksSightlineIn(pu,pv,nearCompounds)||rd.kind!=='none'&&rd.dist<rd.halfW+1.5){safe=false;break}
            low=Math.min(low,y);high=Math.max(high,y)
          }
          if(!safe)continue
          if(high-low>.25)continue
          // Keep an unobstructed route from the waiting area to the sidewalk.
          const access=[]
          for(let dist=1.25;dist<setback-1.04;dist+=.75){
            const pu=efB.u+side*efB.nx*(hw+dist),pv=efB.v+side*efB.nv*(hw+dist)
            if(!clearOfPads(pu,pv,nearCompounds,.26)||reserved.some(([ru,rv,rr])=>Math.hypot(pu-ru,pv-rv)<rr+.26)){safe=false;break}
            access.push([pu,pv,.26])
          }
          if(!safe||!tryReserve(bu,bv,2.2,{tx:efB.tx,tz:efB.tz,along:3.36,across:1.04}))continue
          reserved.push(...access)
          busSpots.push({dNode,bu,bv,o,efB,side});busPlaced=true;break outer
        }
      }
      if(!busPlaced&&unit(dNode,'bench',0)<0.36&&u+5<=uMaxRib-1&&!nearJunc(u+5,-1)){
        const efB=ewFrame(rowJ,u+5,offsetV)
        const bu=efB.u-efB.nx*(hw+0.95), bv=efB.v-efB.nv*(hw+0.95)
        const o=ownsPt(bu,bv)
        if(o&&tryReserve(bu,bv,1.4,{tx:efB.tx,tz:efB.tz,along:1.04,across:.32}))benchSpots.push({dNode,bu,bv,o,efB})
      }
    }

    // 4. Continuous 1990s Whitewashed-Trunk Urban Street Trees (涂白行道树) matching identically in BOTH full & proxy!
    // Sightline clearance is enforced inside tryReserve() for ALL street trees, poles, lamps, benches & bus stops!
    const treeStep=isEW?12:16
    const t0=Math.floor(uMinRib/treeStep), t1=Math.ceil(uMaxRib/treeStep)
    for(let tIdx=t0;tIdx<=t1;tIdx++){
      const u=tIdx*treeStep+4
      if(u<uMinRib+1||u>uMaxRib-1||!isUrbanAt(u))continue
      const ef=ewFrame(rowJ,u,offsetV)
      const hw=isEW?4.2:2.6
      const pitYaw=Math.atan2(...frame.vecToDisplay(ef.tx,ef.tz))
      for(const side of [-1,1]){
        if(nearJunc(u,side))continue
        const tu=ef.u+side*ef.nx*(hw+TREE_CURB_OFFSET), tv=ef.v+side*ef.nv*(hw+TREE_CURB_OFFSET)
        const o=ownsPt(tu,tv)
        if(!o||!tryReserve(tu,tv,1.35,{tx:ef.tx,tz:ef.tz,along:PIT_WIDTH/2,across:PIT_WIDTH/2}))continue
        const ty=finishedHeightAt(root,tu,tv)
        const tNode=child(streetNode,'stree',rowJ,tIdx,side>0?1:0,isEW?0:Math.round(offsetV*1024))
        // The main avenue's conductors run over the negative-side curb.
        // Prune those crowns lower than the cable while the opposite side
        // can form a taller street-edge canopy.
        const style=streetTreeStyle(streetNode,tNode,tu,tv,u,side,rib.id,nearCompounds,isEW&&side<0?7.5:9.3)
        emitOrganicTree(o.lx,ty-0.02,o.lz,tNode.a,full,{whitewash:true,...style,pitYaw})
      }
    }

    if(full&&options.curbLife!==false)for(let n=Math.ceil((uMinRib-6)/36);n*36+9<uMaxRib-3;n++){
      const station=n*36+9
      if(!isUrbanAt(station)||nearJunc(station,-1)||nearJunc(station,1))continue
      const node=child(streetNode,'curbLife',rowJ,Math.round(offsetV*1024),n)
      lifeCandidates.push({node,station,axis:isEW?'ew':'back',roadId:rib.id,frameAt:t=>ewFrame(rowJ,t,offsetV),halfW:isEW?4.2:2.6})
    }

    // Distant rear streets remain as before; main street retains a compact
    // version of the same markings and signal supports through LOD changes.
    if(!full&&!isEW)continue

    // The centre owns the entire stripe at both detail levels. Otherwise a
    // tile boundary can duplicate or drop a third of a stripe when streaming.
    const paintAt=(u,normalOffset,w,d)=>{
      const center=ewFrame(rowJ,u,offsetV)
      const origin=ownsPt(center.u+center.nx*normalOffset,center.v+center.nv*normalOffset)
      if(!origin)return
      for(const part of (full?[-1,0,1]:[0])){
        const ef=part===0?center:ewFrame(rowJ,u+part*d/3,offsetV)
        const pu=ef.u+ef.nx*normalOffset, pv=ef.v+ef.nv*normalOffset
        const rd=roadAt(root,pu,pv)
        if(rd.kind==='none'||rd.dist>rd.halfW-0.35)continue
        const o=part===0?origin:tilePoint(pu,pv,false)
        const [tx,tz]=frame.vecToDisplay(ef.tx,ef.tz)
        const y=finishedHeightAt(root,pu,pv)+0.025
        local(o.lx,y,o.lz,Math.atan2(tx,tz),()=>{
          if(full)flat(0,0,0,w,d/3+0.01,0xd4d0bb,M.paint)
          else{
            const a=ewFrame(rowJ,u+d/2,offsetV),b=ewFrame(rowJ,u-d/2,offsetV)
            const high=finishedHeightAt(root,a.u+a.nx*normalOffset,a.v+a.nv*normalOffset)+0.025-y
            const low=finishedHeightAt(root,b.u+b.nx*normalOffset,b.v+b.nv*normalOffset)+0.025-y
            // Match the full mark at its actual centre while retaining the
            // sampled end-to-end grade, even on a curved vertical profile.
            const top=(high-low)/2,bottom=-top
            quad([-w/2,top,d/2],[w/2,top,d/2],[w/2,bottom,-d/2],[-w/2,bottom,-d/2],0xd4d0bb,M.paint)
          }
        })
      }
    }
    if(isEW){
      for(let n=Math.ceil((uMinRib+2)/10);n*10<uMaxRib-2;n++){
        const u=n*10
        if(isUrbanAt(u)&&!nearJunc(u,1)&&!nearJunc(u,-1))paintAt(u,0,0.12,2.4)
      }
    }
    if(rib.juncs){
      const seenCrossings=new Set()
      const seenMouths=new Set()
      for(const jn of rib.juncs){
        if(jn.hw!==2.8)continue
        const key=Math.round(jn.u*1024)
        if(!seenCrossings.has(key)){
          seenCrossings.add(key)
          for(const approach of [-1,1]){
            const u=jn.u+approach*5.2
            if(u<uMinRib+0.5||u>uMaxRib-0.5||!isUrbanAt(u))continue
            const count=isEW?11:7, step=isEW?0.68:0.64
            const ef=ewFrame(rowJ,u,offsetV)
            for(let i=0;i<count;i++){
              const across=(i-(count-1)/2)*step
              crossingBar(ef.u+ef.nx*across,ef.v+ef.nv*across,ef.tx,ef.tz,2.35,rib.id)
            }
          }
        }
        // At each actual cross-street mouth, paint bars parallel to its
        // north-south traffic. Road identity and both ends must agree, so
        // clipped segments and absent branches never acquire stray paint.
        const side=isBack?jn.backSide:jn.side
        const center=ewFrame(rowJ,jn.u,offsetV)
        const hw=isEW?4.2:2.6
        for(const s of (side===0?[-1,1]:[side])){
          if(s!==1&&s!==-1)continue
          const mouthKey=`${key}/${s}`
          if(seenMouths.has(mouthKey))continue
          seenMouths.add(mouthKey)
          const v=center.v+s*(hw+3.15)
          let approach=null,approachRib=null,best=Infinity
          for(const crossRib of ribbons){
            if(crossRib.axis!=='cross'||crossRib.pts.length<2)continue
            if(jn.crossId&&crossRib.id!==jn.crossId&&!crossRib.id.startsWith(jn.crossId+'/'))continue
            const cf=crossFrame(crossRib,v)
            if(!cf)continue
            const dist=Math.abs(cf.u-jn.u)
            if(dist<best&&dist<5&&roadAt(root,cf.u,cf.v).id===crossRib.id){best=dist;approach=cf;approachRib=crossRib}
          }
          // A caller may supply only the main ribbon. Recover the same local
          // ribbon geometry so its tapered mouth normal also matches the paint.
          if(!approach){
            const localRibbons=roadRibbonsInBounds(root,jn.u-8,jn.u+8,v-8,v+8).ribbons
            for(const crossRib of localRibbons){
              if(crossRib.axis!=='cross'||crossRib.pts.length<2)continue
              if(jn.crossId&&crossRib.id!==jn.crossId&&!crossRib.id.startsWith(jn.crossId+'/'))continue
              const cf=crossFrame(crossRib,v)
              if(!cf)continue
              const dist=Math.abs(cf.u-jn.u)
              if(dist<best&&dist<5&&roadAt(root,cf.u,cf.v).id===crossRib.id){best=dist;approach=cf;approachRib=crossRib}
            }
          }
          // Partial synthetic plans can lack that ribbon altogether.
          if(!approach){
            let cu=jn.u,rd=roadAt(root,cu,v)
            const match=r=>r.id?.startsWith('urban/cross/')&&(!jn.crossId||r.id===jn.crossId||r.id.startsWith(jn.crossId+'/'))
            const matches=match(rd)
            if(matches&&rd.tangent){
              for(let iteration=0;iteration<3&&rd.dist>1e-5;iteration++){
                const left=roadAt(root,cu-.05,v),right=roadAt(root,cu+.05,v)
                if(!match(left)||!match(right))break
                const direction=left.dist<right.dist?-1:1
                const next=cu+direction*rd.dist/Math.max(.25,Math.abs(rd.tangent[1]))
                const sample=roadAt(root,next,v)
                if(!match(sample)||sample.dist>=rd.dist)break
                cu=next;rd=sample
              }
              let [tx,tz]=rd.tangent
              const length=Math.hypot(tx,tz)
              if(length>1e-8){
                tx/=length;tz/=length
                if(tz<0){tx=-tx;tz=-tz}
                approach={u:cu,v,nx:tz,nv:-tx,tx,tz}
                approachRib={id:rd.id}
              }
            }
          }
          if(!approach)continue
          for(let i=-4;i<=4;i++){
            const u=approach.u+approach.nx*i*.55, pv0=approach.v+approach.nv*i*.55
            if(!ownsPt(u,pv0))continue
            const a=roadAt(root,u-approach.tx*1.05,pv0-approach.tz*1.05)
            const b=roadAt(root,u+approach.tx*1.05,pv0+approach.tz*1.05)
            if(a.id!==approachRib.id||a.id!==b.id||a.dist>a.halfW-0.22||b.dist>b.halfW-0.22)continue
            crossingBar(u,pv0,approach.tx,approach.tz,2.1,approachRib.id)
          }
        }
      }
    }

    // 2. Traffic Lights (pre-reserved above!)
    for(const {tU,tv,o,ef,side,junctionU} of tlSpots){
      const ty=finishedHeightAt(root,tU,tv)
      const [txD,tzD]=frame.vecToDisplay(ef.tx,ef.tz)
      local(o.lx,ty-0.06,o.lz,Math.atan2(txD,tzD)+(side<0?Math.PI:0),()=>{
        if(full){
          v3TrafficLight()
          const name=options.streetNames===false?null:streetNameForJunction(root,rowJ,junctionU)
          if(name){
            emitStreetNamePlate(name)
            options.onStreetName?.({name,u:tU,v:tv,j:rowJ,junctionU,side,y:ty})
          }
        }else v3TrafficLightProxy()
      })
    }

    if(!full)continue

    // 3. Street Lamps, Bus Stops, Benches & Curb Tufts!
    for(const {sIdx,lu,lv,o,ef,lampSide} of lampSpots){
      const ly=finishedHeightAt(root,lu,lv)
      if(ly+5.2>=23.8)continue
      const [nxD,nzD]=frame.vecToDisplay(ef.nx,ef.nv)
      const yawOut=Math.atan2(nxD,nzD)
      const lNode=child(streetNode,'lamp',rowJ,sIdx,isEW?0:1)
      const yawLamp=lampSide>0?yawOut+Math.PI:yawOut
      local(o.lx,ly-0.06,o.lz,0,()=>seeded(lNode.a,()=>lamp(0,0,yawLamp,5.15)))
    }
    for(const {dNode,bu,bv,o,efB,side} of busSpots){
      const by=finishedHeightAt(root,bu,bv)
      const [nxD,nzD]=frame.vecToDisplay(efB.nx,efB.nv)
      local(o.lx,by-0.06,o.lz,Math.atan2(nxD,nzD),()=>{
        box(0,-0.16,0,3.8,0.36,1.5,0x858178,M.stone)
        seeded(dNode.a,()=>busStop({style:bits(dNode,'bs',0)%3}))
      })
      const stop={u:bu,v:bv,side,tx:efB.tx,tz:efB.tz,along:3.36,across:1.04}
      emittedBusStops.push(stop)
      options.onBusStop?.(stop)
    }
    for(const {dNode,bu,bv,o,efB} of benchSpots){
      const by=finishedHeightAt(root,bu,bv)
      const [nxD,nzD]=frame.vecToDisplay(efB.nx,efB.nv)
      const yaw=Math.atan2(nxD,nzD)
      if(unit(dNode,'bike',0)<0.32){
        const fit=fitBike(o,yaw,by)
        if(fit){const {feet,stand}=fit,y=(feet[0]+feet[1])/2;local(o.lx,y,o.lz,yaw,()=>curbBicycle(false,0x303934,null,(feet[1]-feet[0])/1.1,feet[2]-y,stand))}
      }else local(o.lx,by-0.04,o.lz,yaw,()=>seeded(dNode.a,()=>bench(0,0,0)))
    }
    for(let sIdx=s0;sIdx<=s1;sIdx++){
      const u=sIdx*18+9
      if(u<uMinRib+1||u>uMaxRib-1||!isUrbanAt(u))continue
      const ef=ewFrame(rowJ,u,offsetV)
      const hw=isEW?4.2:2.6
      const dNode=child(streetNode,'curb',rowJ,sIdx,isEW?0:1)
      const dSide=(sIdx&1)?1:-1
      // Curb-edge grass tufts
      if(unit(dNode,'tuft',0)<0.55&&!nearJunc(u,dSide)){
        const tu=ef.u+dSide*ef.nx*(hw+1.22), tv=ef.v+dSide*ef.nv*(hw+1.22)
        const oT=ownsPt(tu,tv)
        if(oT&&!blocksSightlineIn(tu,tv,nearCompounds)&&clearOfPads(tu,tv,nearCompounds,.42))tuft(oT.lx,finishedHeightAt(root,tu,tv)+0.01,oT.lz,0.42,dNode.a)
      }
    }
  }
  // Pick at most one compact scene per tile, after every existing reservation
  // has been made. The scenery cannot change full/proxy tree placement.
  if(full&&options.curbLife!==false){
    lifeCandidates.sort((a,b)=>bits(a.node,'curbPriority',0)-bits(b.node,'curbPriority',0))
    scene:for(const candidate of lifeCandidates){
      const {node,station,frameAt,axis,roadId}=candidate
      const type=bits(node,'scene',0)%3===0?'notice':'bikes'
      const preferred=bits(node,'side',0)%2?1:-1
      for(const side of [preferred,-preferred]){
        const base=frameAt(station)
        if(!base)continue
        const centerU=base.u+side*base.nx*((candidate.halfW??base.halfW??2.8)+.96)
        const centerV=base.v+side*base.nv*((candidate.halfW??base.halfW??2.8)+.96)
        if(!ownsPt(centerU,centerV))continue
        const positions=[]
        let clear=true
        for(const offset of (type==='bikes'?[-.95,.95]:[0])){
          const f=frameAt(station+offset)
          if(!f){clear=false;break}
          const hw=candidate.halfW??f.halfW??2.8
          const u=f.u+side*f.nx*(hw+.96),v=f.v+side*f.nv*(hw+.96)
          const along=type==='notice'?2.02:.86,across=type==='notice'?.295:.25
          const o=tilePoint(u,v,false)
          if(!clearOfPads(u,v,nearCompounds,{tx:f.tx,tz:f.tz,along,across})){clear=false;break}
          for(const d of [-along,0,along]){
            const pu=u+f.tx*d,pv=v+f.tz*d,rd=roadAt(root,pu-side*f.nx*across,pv-side*f.nv*across)
            if(rd.kind==='none'||rd.id!==roadId||rd.dist<rd.halfW+.52||blocksSightlineIn(pu,pv,nearCompounds)){clear=false;break}
          }
          if(!clear||reserved.some(([ru,rv,rr])=>Math.hypot(u-ru,v-rv)<rr+(type==='notice'?1.25:.65))){clear=false;break}
          const [tx,tz]=frame.vecToDisplay(f.tx,f.tz)
          const yaw=Math.atan2(-tz,tx)+(side>0?Math.PI:0)
          const fallback=finishedHeightAt(root,u,v)
          const fit=type==='notice'?{feet:fitFeet(o,yaw,[-1.74,1.74],fallback)}:fitBike(o,yaw,fallback)
          if(!fit?.feet){clear=false;break}
          positions.push({u,v,o,f,along,across,yaw,...fit})
        }
        if(!clear)continue
        for(let i=0;i<positions.length;i++){
          const {o,yaw,feet,stand}=positions[i],y=type==='notice'?Math.max(...feet):(feet[0]+feet[1])/2
          local(o.lx,y,o.lz,yaw,()=>{
            if(type==='notice')curbNotice(feet.map(h=>h-y))
            else curbBicycle(true,i?0x493c34:0x32504b,i?null:node.a,(feet[1]-feet[0])/1.1,feet[2]-y,stand)
          })
        }
        options.onCurbLife?.({type,axis,roadId,side,positions:positions.map(({u,v,o,along,across,yaw,feet,stand})=>({u,v,lx:o.lx,lz:o.lz,along,across,yaw,feet,stand}))})
        break scene
      }
    }
  }
  if(full)emitGutters(survey,bounds,ribbons)
  return emittedBusStops
}
