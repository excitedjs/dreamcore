import {survey} from './region.js'
import {urbanTileElev} from './terrain.js'
import {blockPlan} from './block.js'

function bilinear(c,x,z){
  if(!c)return 0
  const u=Math.max(0,Math.min(1,(x+18)/36)), v=Math.max(0,Math.min(1,(z+18)/36))
  return (1-u)*(1-v)*c[0]+u*(1-v)*c[1]+(1-u)*v*c[2]+u*v*c[3]
}

// The tree pits sit on the near side of the kerb, clear of stall canopies
// and lamp arms. A pole run belongs to a whole street, including its dips
// at the boundary where two independently generated spans meet.
function verges({plan,lots:[lot]},worldSeed,u,v){
  if(plan[0].type!=='townGround')return
  const {a,back,north,west,corners}=lot
  const elev=lot.elev??0
  const roadH=(x,z)=>corners?bilinear(corners,x,z):elev
  const salt=plan[0].seed
  const pick=(n)=>(Math.imul(salt^n,0x9e3779b1)>>>0)/4294967296
  function tree(tag,x,z){
    for(const p of [...plan,...plan[0].neighbors]){
      if(p.type==='brickStores'||p.type==='bikeShed'){
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw),u=x-p.x,v=z-p.z
        if(Math.abs(c*u-s*v)<7.8&&Math.abs(s*u+c*v)<5.5)return
      }
      const radius=({tree:8.35,marketArch:7.4,lamp:5.6,trafficLight:5.2,marketStall:4.7,marketTent:5,busStop:5.7,notice:3.65})[p.type]
      if(radius&&Math.hypot(x-p.x,z-p.z)<radius)return
    }
    const seed=Math.imul(tag^salt,0x85ebca6b)>>>0
    const ty=Math.round(roadH(x,z)*100)/100
    plan.push({type:'tree',x,y:ty,z,yaw:0,seed,verge:true,
      species:['plane','pagoda','camphor'][seed%3],height:6.5+pick(tag+713)*1.36,width:.67+pick(tag+347)*.166})
  }
  if(north>=3.9&&pick(971)<.75)tree(103,2+pick(125)*3,back-.8)
  if(west>=3.9&&pick(937)<.8)tree(771,a-.8,-4.48+pick(941)*3.28)
  if(west>=3.9&&pick(13)<.64)tree(212,a-.8,7.1+pick(23)*4.51)
  if(north>=4.5){
    const linked=i=>!['river','lake','fields','village'].includes(survey(worldSeed,i,v).kind)
    const yMid=roadH(0,back-.79)
    const slope=corners?(roadH(18,back-.79)-roadH(-18,back-.79))/36:0
    const lineItem={type:'streetLine',x:0,z:back-.79,y:yMid,yaw:Math.PI/2,seed:(salt^0x5b92)>>>0,
      before:linked(u-1),after:linked(u+1)}
    if(Math.abs(slope)>1e-5)lineItem.slope=slope
    plan.push(lineItem)
  }
}

// Integer addresses are independent of the order in which a player visits
// them. Only the small difference from the current origin ever goes to WebGL.
export const townEdge=73.5,blockSize=36,nearRing=2,farRing=6,townVersion=5
export function parseTownSeed(hash){
  const value=new URLSearchParams(hash.replace(/^#/, '')).get('seed')
  return /^\d{1,10}$/.test(value)&&Number(value)<=0xffffffff?Number(value):null
}
// Phase 4 Cutover (Schema 5): any valid #seed=<N> defaults to 'v3'; #seed=<N>&gen=legacy selects explicit rollback;
// unseeded authored Dongfeng (# or #dongfeng) returns null.
export function parseTownGen(hash){
  if(parseTownSeed(hash)===null)return null
  return new URLSearchParams(hash.replace(/^#/, '')).get('gen')==='legacy'?'legacy':'v3'
}

export function orientation(seed){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw RangeError('Expected an unsigned 32-bit town seed')
  return Math.imul(seed^seed>>>16,0x9e3779b1)>>>30
}
const cos=[1,0,-1,0],sin=[0,1,0,-1]
export function townBlock(seed,i,j){
  const n=orientation(seed),c=cos[n],s=sin[n],angle=n*Math.PI/2
  // Invert the rotation around the intersection (not a block centre).
  const u=c*i-s*j+(c-s-1)/2,v=s*i+c*j+(s+c-1)/2
  const block=blockPlan(seed,u,v)
  verges(block,seed,u,v)
  const {plan,roads,lots,name}=block
  const rotate=({x,z})=>({x:c*x+s*z,z:c*z-s*x})
  for(const item of plan){
    Object.assign(item,rotate(item))
    item.yaw=(item.yaw??0)+angle
  }
  const streets=roads.map(r=>({...rotate(r),width:s?r.length:r.width,length:s?r.width:r.length}))
  return {plan,roads:streets,lots,name}
}

// A half-open window around a street junction. A block owns the entire
// north and west road including the crossing, so no coplanar road quads.
export function* addresses(a,b,ring=nearRing){
  for(let j=-ring;j<ring;j++)for(let i=-ring;i<ring;i++){
    const full=i>=-nearRing&&i<nearRing&&j>=-nearRing&&j<nearRing
    yield {i:a+i,j:b+j,x:(i+.5)*blockSize,z:(j+.5)*blockSize,full,
      key:(full?'near/':'far/')+(a+i)+'/'+(b+j)}
  }
}

// The travel map and the renderer use the same orthonormal frame. Rotate
// lattice points about a junction, not around the centre of a 36 m tile.
export function compass(seed){
  const turn=orientation(seed),c=cos[turn],s=sin[turn]
  return {
    toWorld:(u,v)=>[c*u+s*v,c*v-s*u],
    fromWorld:(x,z)=>[c*x-s*z,c*z+s*x]
  }
}

// Build sorted nearby landmarks from a set of {lot, name, x, z} block entries.
// Shared by generateTown() and the streaming WindowBuilder so the main thread
// never duplicates block planning on rebase.
export function buildLandmarks(entries,seed,a=0,b=0){
  const n=orientation(seed),c=cos[n],s=sin[n],stops=[]
  for(const {lot,name:blockName,x,z} of entries){
    const {west,north,kind}=lot
    const rural=kind==='fields'||kind==='village'
    if((kind==='lake'||lot.parcel!==undefined)&&!lot.stop)continue
    // If this block owns the central crossing (0,0), always emit '十字街' right at
    // the intersection even when the SE corner parcel itself is a civic/park landmark.
    const cu=-18+(west?west/2:kind==='river'?1.25:rural?.8:0)
    const cv=-18+(north?north/2:rural?.8:0)
    const cX=x+c*cu+s*cv,cZ=z+c*cv-s*cu
    const cdx=Math.round(cX/blockSize),cdz=Math.round(cZ/blockSize)
    const isCrossing=!(a+cdx||b+cdz)&&Math.hypot(cX+a*36,cZ+b*36)<5.4
    const elev=lot.elev??0
    const stopElev=(uu,vv)=>{
      if(lot.corners&&((north&&vv<-18+north)||(west&&uu<-18+west)))return bilinear(lot.corners,uu,vv)
      return elev
    }
    if(isCrossing){
      const dirs=[[18,4.2],[-16,7.5],[6.5,-17],[-14,-13],[16,-9],[-4,18]]
      const pick=((Math.imul(seed^0x517cc1b7,0x9e3779b1)>>>0)%dirs.length)
      const [lookX,lookZ]=dirs[pick]
      const cy=stopElev(cu,cv)
      stops.push({name:'十字街',d:-1,eye:[cX,cy+1.58,cZ],
        target:[cX+lookX*c+lookZ*s,cy+2.32,cZ+lookZ*c-lookX*s]})
      if(!lot.stop)continue
    }
    const u=lot.stop?.[0]??cu
    const v=lot.stop?.[1]??cv
    const X=x+c*u+s*v,Z=z+c*v-s*u
    if(Math.max(Math.abs(X),Math.abs(Z))>(kind==='lake'?69:51))continue
    const dx=Math.round(X/blockSize),dz=Math.round(Z/blockSize)
    const ey=stopElev(u,v)
    let target
    if(lot.look){
      const [lu,lv]=lot.look
      target=[x+c*lu+s*lv,elev+(lot.lookY??2.6),z+c*lv-s*lu]
    }else{
      const lookX=north?18:west?3.6:12, lookZ=north?3.6:west?18:9
      target=[X+lookX*c+lookZ*s,ey+2.32,Z+lookZ*c-lookX*s]
    }
    stops.push({name:blockName,d:dx*dx+dz*dz+(isCrossing?.05:0),eye:[X,ey+1.58,Z],target})
  }
  const labels=new Map()
  return stops.sort((p,q)=>p.d-q.d).slice(0,9).map(({name,eye,target})=>{
    const number=(labels.get(name)??0)+1
    labels.set(name,number)
    return [number>1?name+'·'+number:name,eye,target]
  })
}

const mapTypes=new Set(['countryGround','riverBelt','lakeshore','waterTower','tree','estateGate',
  'marketArch','yardScene','shop','bikeShed','brickStores','marketStall','marketTent','busStop',
  'textileMill','parkPavilion','pingPongTable','flowerBed','parkWall','hospital','cinema','school','civicShop','schoolGate','pointTower',
  'arcadeCorner','house','highStreet','oldLaneHouse','patchedWall'])

export function mapDescriptor(p){
  if(!mapTypes.has(p.type))return null
  const out={type:p.type,x:p.x,z:p.z}
  if(p.yaw)out.yaw=p.yaw
  if(p.slots!==undefined)out.slots=p.slots
  if(p.depth!==undefined)out.depth=p.depth
  if(p.width!==undefined)out.width=p.width
  if(p.large!==undefined)out.large=p.large
  if(p.type==='countryGround'||p.type==='riverBelt'||p.type==='lakeshore'){
    out.seed=p.seed
    if(p.row!==undefined)out.row=p.row
    if(p.col!==undefined)out.col=p.col
    if(p.village!==undefined)out.village=p.village
  }
  return out
}

// Entries are addressed from each lot's north-west corner. Inside an
// estate its service passage remains walkable without an asphalt road.
export function generateTown(seed,a=0,b=0){
  const n=orientation(seed)
  if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b))throw RangeError('Invalid town coordinates')
  const plan=[],roads=[],lots=[],entries=[]
  for(const {i,j,x,z,key} of addresses(a,b)){
    const block=townBlock(seed,i,j)
    for(const p of block.plan)plan.push({...p,x:p.x+x,z:p.z+z,cell:key})
    for(const r of block.roads)roads.push({...r,x:r.x+x,z:r.z+z})
    const lot=block.lots[0]
    lots.push({...lot,x,z,angle:n*Math.PI/2})
    entries.push({lot,name:block.name,x,z})
  }
  const landmarks=buildLandmarks(entries,seed,a,b)
  return {version:townVersion,seed,plan,roads,lots,landmarks}
}
