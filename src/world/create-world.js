import {lakeshore} from './districts/lakeshore.js'
import {waterTower} from './districts/water-tower.js'
import {countryGround} from './districts/countryside.js'
import {riverBelt} from './districts/river-belt.js'
import {PI,Q,begin,finish,at,local,seeded,rand,pick,vary,quad,box,block,column,flat,solid,loop,M,FX} from './geometry.js'
import {tuft,bush,bench,bicycle,notice,lamp,laundry,pot,powerLines,pole} from './props.js'
import {plant,treeSeed} from './vegetation/stand.js'
import {house,shop} from './districts/houses.js'
import {bikeShed,washStand,brickStores} from './districts/outbuildings.js'
import {iceCart} from './details/streetlife.js'
import {skyline} from './districts/skyline.js'
import {footpath,footingMask} from './footpath.js'
import {scatterLitter} from './details/litter.js'
import {roadScatter} from './details/roadscatter.js'
import {neighborhood,edge,estateEdge} from './neighborhood.js'
import {estateGate,yardScene} from './districts/estate-life.js'
import {marketArch,streetUtilities} from './districts/street-utilities.js'
import {highStreet} from './districts/highstreet.js'
import {oldLaneHouse,patchedWall} from './districts/oldlane.js'
import {busStop,marketStall,marketTent,deliveryTrike} from './districts/street-furniture.js'
import {arcadeCorner} from './districts/corner.js'
import {textileMill} from './districts/mill.js'
import {parkPavilion,pingPongTable,flowerBed,parkWall,parkPatch} from './districts/park.js'
import {hospital,cinema,school,flagPole,basketballHoop,schoolGate,civicShop,trafficLight,pointTower} from './districts/civic.js'
import {canal} from './districts/canal.js'
import {townGround} from './districts/town-ground.js'
import {outside} from './districts/outside.js'

// The joint between curb and sidewalk is at the back of the curb.
const paving={inner:2.27,width:3.1,rise:.072,kerbWidth:.127}
const kerbFront=paving.inner-paving.kerbWidth/2,kerbBack=paving.inner+paving.kerbWidth/2
const pavementRuns=s=>s<0?[[-25,-1.5],[1.6,37]]:[[-24,5.7],[8.2,37]]
const onWalk=(x,z)=>Math.abs(x)>=kerbFront&&Math.abs(x)<=paving.inner+paving.width&&
  pavementRuns(x).some(([a,b])=>z>=a&&z<=b)
const groundProps=new Set(['planters','bench','pot','bush','grass','bicycle','iceCart'])
// The same runs define both the rendered paving and the supporting surface.
// Test in road-local space so a moved or rotated lane carries its kerbs with it.
function surfaceHeight(x,z,context){
  let height=0
  for(const road of context){
    if(road.type!=='lane'&&road.type!=='footpath')continue
    const c=Math.cos(road.yaw??0),s=Math.sin(road.yaw??0)
    const u=(x-road.x)*c-(z-road.z)*s, v=(z-road.z)*c+(x-road.x)*s
    if(road.type==='footpath'){
      if(Math.abs(u)<=(road.width??3)/2&&Math.abs(v)<=(road.length??10)/2)height=road.y??0
      continue
    }
    const raised=onWalk(u,v)
    height=Math.max(height,(road.y??0)+(raised?paving.rise:0))
  }
  return height
}

function lane({utility,pathSeed=199807},context){
  const drains=[],paths=[],borders=new Map()
  const anchors=context.slice()
  for(const s of [-1,1])for(const [a,b] of pavementRuns(s)){
    const n=Math.ceil((b-a)/1.26)
    for(let j=3;j<n;j+=6)drains.push([s*2.015,a+(j+.5)*(b-a)/n])
  }
  for(const [u,v] of [...drains,...[29,9,-11].map(z=>[-1.46,z])]){
    const [x,,z]=at(u,0,v)
    anchors.push({type:'drain',x,z})
  }
  const footing=footingMask(anchors)
  flat(0,-2.05,0,810,810,0x746958,M.soil)
  flat(0,-.094,0,2*estateEdge+.5,2*estateEdge+.5,0x746958,M.soil)
  // Each section has a stable seed of its own. Leave the through-passages flush.
  function strip(x,y,a,b,width,tag,surface,grass,kerbSide=0){
    const z=(a+b)*.5
    local(x,y,z,0,()=>{
      const sample=footpath({borders,width,length:b-a,seed:(pathSeed^Math.imul(tag,73856093))>>>0,surface,grass,kerbSide},footing)
      paths.push((u,v,exact)=>sample(u-x,v-z,exact))
    })
  }
  const end=estateEdge+.25,outer=paving.inner+paving.width
  strip(0,0,-end,end,2*paving.inner,0,'brick',.78)
  for(const s of [-1,1]){
    strip(s*(outer+end)*.5,0,-end,end,end-outer,s*9,'stone',.45)
    const runs=pavementRuns(s)
    let from=-end,tag=0
    for(const [a,b] of [...runs,[end,end]]){
      strip(s*(paving.inner+paving.width/2),0,from,a,paving.width,s*(++tag),'stone',.67)
      from=b
      if(a===b)break
      const x=s*paving.inner, length=b-a, n=Math.ceil(length/1.26)
      strip(s*(kerbBack+outer)/2,paving.rise,a,b,outer-kerbBack,s*(++tag),'square',1.08,-s)
      for(let j=0;j<n;j++){
        const z=a+(j+.5)*length/n
        const height=rand(.078,.094)
        box(x,paving.rise-height/2,z,paving.kerbWidth,height,length/n-.012,vary(0xb1a898),M.stone)
        if(j%6===3){
          flat(s*2.015,.007,z,.33,.62,0x747774,'drain')
          for(let k=-4;k<=4;k++)box(s*2.015,.011,z+k*.065,.303,.01,.016,0x5a5d54,M.iron)
        }
      }
    }
  }
  for(const z of [29,9,-11]){
    column(-1.46,.003,z,.316,.012,0x454a49,M.iron,24)
    loop(-1.46,.016,z,.269,.009,0x7d7b6a)
    for(let i=-3;i<=3;i++)box(-1.46,.018,z+i*.062,.38-Math.abs(i)*.055,.009,.014,0x727565)
  }
  // Run between poles, clear of balcony overhangs and tree crowns.
  if(utility)powerLines(utility.x,utility.stations,utility.height)
  return {drains,paths,borders}
}

function surroundings(){
  for(let i=0;i<4;i++)local(0,0,0,i*Q,()=>{
    const z=edge+.81
    // The estate walls give way to shop backs, shed roofs and narrow courts.
    // Keep the sky visible through the two ends of the commercial road.
    for(let j=0;j<15;j++){
      const x=(j-7)*9.78
      if((i===1||i===3)&&Math.abs(x*(i===1?-1:1)-51.6)<10)continue
      local(x,0,z+rand(-.116,.26),rand(-.023,.023),()=>patchedWall({width:9.66,style:(i+3*j)%4}))
    }
    for(const x of [-60,-30,0,30,60]){
      if((i===1||i===3)&&x*(i===1?-1:1)===60)continue
      house(x+rand(-.89,.89),rand(82.8,88),PI+rand(-.049,.049),0,Math.floor(rand(3,7)),pick([5,7,7]),true,9.4)
    }
  })
  for(const s of [-1,1]){
    for(const [xx,z,w,h,style] of [[80,62.77,11,3,0],[91.6,62.42,10.9,2,5],[80.52,40.91,9.3,2,4],[90.04,40.86,8.84,4,1]])
      local(s*xx,0,z,z>50?PI:0,()=>highStreet({width:w,levels:h,style}))
  }
  skyline()
}

function washing(){
  for(const s of [-1,1]){
    column(3.1*s,0,0,.036,2.34,0x767564,M.iron)
    solid(3.1*s,1,0,.12,2,.12)
  }
  solid(0,1.68,0,5.88,1.18,.18)
  laundry(0,2.31,0,6.2)
}

function streetTree({x,z,height=8,width=1,species,seed,verge},context){
  if(context.some(p=>p.type==='lakeshore'||p.type==='riverBelt'||p.type==='countryGround')){
    for(let i=0;i<14;i++)tuft(x+rand(-.53,.53),-.01,z+rand(-.53,.53),rand(.18,.51))
    plant(x,z,height,width,seed,species,context)
    return
  }
  if(verge)box(x,-.031,z,1.39,.081,1.39,0x766963,M.stone)
  const soil=Math.max(.056,surfaceHeight(x,z,context)+.015)
  flat(x,soil,z,1.31,1.32,0x76684a,M.soil)
  for(const s of [-1,1]){
    box(x+s*.656,soil,z,.081,.114,1.37,0xa2957b,M.stone)
    box(x,soil,z+s*.656,1.26,.111,.083,0xaa9c82,M.stone)
  }
  for(let i=0;i<18;i++)tuft(x+rand(-.61,.61),soil-.004,z+rand(-.61,.61),rand(.13,.39))
  for(const s of [-1,1])bush(x+rand(.23,.45),soil-.002,z+s*.39,rand(.54,.82))
  solid(x,.67,z,1.28,1.34,1.28)
  plant(x,z,height,width,seed,species,context)
}

// Tags and transform data are enough to place an asset. Passive models are
// authored about the origin facing +Z. Trees grow in world space from (x,z).
function planters(){
  for(let i=-2;i<=2;i++){
    const s=rand(.276,.46)
    pot(i*.408,0,rand(-.126,.126),s)
    if(i%2)tuft(i*.42,0,.27,rand(.22,.41))
  }
  solid(0,.21,0,1.97,.42,.41)
}
function streetLine({before=true,after=true,slope=0}){
  const top=12.44
  for(const z of [-5,13])local(0,z*slope,0,0,()=>pole(0,z,z>0?1:0,top))
  for(const x of [-.97,-.52,.52,.97,-.64,.64]){
    const low=Math.abs(x)===.64,h=top-(low?1.04:0),sag=low?.84:.58
    // Parallel cross sections leave a clean butt joint at the cut plane,
    // even where the tangent of the cable is steep.
    const span=(a,b,y,Y,dip)=>{
      const r=low?.021:.016,n=Math.ceil((b-a)*.73)
      let previous
      for(let i=0;i<=n;i++){
        const t=i/n,z0=a+(b-a)*t,H=y+(Y-y)*t-4*dip*t*(1-t)
        const z=Math.max(-17.9999,Math.min(17.9999,z0))
        const ring=[[x+r,H,z],[x,H+r,z],[x-r,H,z],[x,H-r,z]]
        if(i)for(let k=0;k<4;k++)quad(previous[k],previous[(k+1)%4],ring[(k+1)%4],ring[k],0x292926)
        previous=ring
      }
    }
    const yA=h-5*slope, yB=h+13*slope
    const yW=h-18*slope-4*sag*5*13/(18*18), yE=h+18*slope-4*sag*5*13/(18*18)
    if(before)span(-18,-5,yW,yA,sag*(13/18)**2)
    span(-5,13,yA,yB,rand(.44,.91))
    if(after)span(13,18,yB,yE,sag*(5/18)**2)
  }
}
const groundModels={townGround,outside,riverBelt:item=>riverBelt(item),countryGround:item=>countryGround(item),
  lakeshore:item=>lakeshore(item)}
const models={estateGate,yardScene,marketArch,waterTower:item=>waterTower(item),streetLine,streetUtilities,highStreet,oldLaneHouse,patchedWall,busStop,marketStall,marketTent,
  deliveryTrike,arcadeCorner,textileMill,
  parkPavilion:item=>parkPavilion(item),pingPongTable:item=>pingPongTable(item),flowerBed:item=>flowerBed(item),
  parkWall:item=>parkWall(item),parkPatch:item=>parkPatch(item),
  hospital:item=>hospital(item),cinema:item=>cinema(item),school:item=>school(item),
  flagPole:item=>flagPole(item),basketballHoop:item=>basketballHoop(item),schoolGate:item=>schoolGate(item),
  civicShop:item=>civicShop(item),trafficLight:item=>trafficLight(item),pointTower:item=>pointTower(item),
  canal,planters,surroundings,bikeShed,washStand,brickStores,washing,iceCart,
  // Only the shopfront goods stand on the paving. The building keeps its
  // own floor, and the bicycle can sit on the lower side of the kerb.
  shop:(_,context)=>shop((x,z)=>{
    const [u,y,v]=at(x,0,z)
    return Math.max(0,surfaceHeight(u,v,context)-y)
  }),
  lamp:()=>lamp(0,0,0,4.37),notice:()=>notice(0,0),bench:()=>bench(0,0,0,.005),
  bicycle:item=>bicycle(0,0,0,pick([0x32504b,0x493531,0x355561]),item.seed===undefined?null:item.seed),
  pot:({size})=>pot(0,0,0,size),bush:({size})=>bush(0,0,0,size),
  grass:({size})=>tuft(0,0,0,size)}
function sampledHeight(x,z,context,surfaces){
  const h=surfaceHeight(x,z,context)
  if(h!==0||context.some(p=>p.type==='lane'||p.type==='footpath'))return h
  for(const surface of surfaces){
    const y=surface(x,z)
    if(y!=null)return y
  }
  return context.find(p=>p.type==='townGround')?.y??0
}
export function placeAsset(item,context=[],surfaces=[]){
  const {type,x,z,y=groundProps.has(type)?sampledHeight(x,z,context,surfaces):0,yaw=0,seed=treeSeed(x,z)}=item
  if(![x,y,z,yaw,seed].every(Number.isFinite))throw Error('Invalid asset transform: '+type)
  seeded(seed,()=>{
    if(type==='tree'){
      const base=context.find(p=>p.type==='townGround'&&p.neighbors?.length)
      if(base){
        const c=Math.cos(base.yaw),s=Math.sin(base.yaw)
        context=context.concat(base.neighbors.map(p=>({...p,x:base.x+c*p.x+s*p.z,
          z:base.z+c*p.z-s*p.x,yaw:p.yaw+base.yaw})))
      }
      return y?local(0,y,0,0,()=>streetTree({...item,seed},context)):streetTree({...item,seed},context)
    }
    if(type==='house')return y?local(0,y,0,0,()=>house(x,z,yaw,item.num??0,item.levels??4,item.slots??7,false,item.depth??9.4,item.family==null?undefined:{family:item.family,seed})):house(x,z,yaw,item.num??0,item.levels??4,item.slots??7,false,item.depth??9.4,item.family==null?undefined:{family:item.family,seed})
    if(Object.hasOwn(groundModels,type)){
      const c=Math.cos(yaw),s=Math.sin(yaw)
      local(x,y,z,yaw,()=>{
        // A roof or a bicycle can overhang this block without being drawn here.
        // Transform footprint-only neighbours by the same frame as the ground.
        const supports=item.neighbors?.length?context.concat(item.neighbors.map(p=>{
          const [X,,Z]=at(p.x,0,p.z)
          return {...p,x:X,z:Z,yaw:p.yaw+yaw}
        })):context
        const sample=groundModels[type]({...item,seed},supports)
        surfaces.push((a,b)=>{
          const h=sample(c*(a-x)-s*(b-z),s*(a-x)+c*(b-z))
          return h==null?null:y+h
        })
      })
      return
    }
    if(type==='footpath'){
      const c=Math.cos(yaw),s=Math.sin(yaw)
      return local(x,y,z,yaw,()=>{
        const sample=footpath({...item,seed},footingMask(context))
        surfaces.push((a,b)=>sample(c*(a-x)-s*(b-z),s*(a-x)+c*(b-z)))
      })
    }
    if(type==='lane'){
      let result
      local(x,y,z,yaw,()=>{result=lane(item,context)})
      const c=Math.cos(yaw),s=Math.sin(yaw)
      const sample=(a,b,exact=false)=>{
        const u=c*(a-x)-s*(b-z),v=s*(a-x)+c*(b-z)
        // The projected curb footprint also covers a sliver of the road.
        if(Math.abs(u)<=kerbBack&&onWalk(u,v))return y+paving.rise
        for(const path of result.paths){
          const h=path(u,v,exact)
          if(h!=null)return h
        }
        return null
      }
      surfaces.push(sample)
      const occupied=roadScatter(item,context,(a,b)=>sample(a,b)??y,result.drains)
      scatterLitter({seed,context,height:sample,yard:true,occupied})
      result.borders.clear()
      return
    }
    if(!Object.hasOwn(models,type))throw Error('Unknown asset: '+type)
    local(x,y,z,yaw,()=>models[type](item,context))
  })
}
export function makeWorld(plan=neighborhood,context=plan,options){
  begin(options)
  const surfaces=[]
  // A multi-block diagnostic snapshot must use the same neighbours as the
  // isolated runtime worker when growing trees and supporting street props.
  const cells=new Map()
  for(const item of plan){
    if(item.cell&&!cells.has(item.cell))cells.set(item.cell,context.filter(p=>p.cell===item.cell))
    placeAsset(item,cells.get(item.cell)??context,surfaces)
  }
  return {...finish(),surfaces}
}
