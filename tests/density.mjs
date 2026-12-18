import {estateIdentity} from '../src/world/architecture.js'
import assert from 'node:assert/strict'
import {blockPlan} from '../src/world/block.js'
import {blockSize} from '../src/world/town.js'
import {survey} from '../src/world/region.js'

// Nominal plan footprints in m², including storage and covered bike bays.
// Use the building envelope once, regardless of storeys. The rounded hotel
// is approximated by its bounding rectangle. Exclude movable stalls and props.
function footprint(p){
  switch(p.type){
    case 'highStreet':return (p.width-.16)*7
    case 'oldLaneHouse':return (p.width-.4)*5.5
    case 'house':return p.slots*3.6*p.depth
    case 'arcadeCorner':return (p.width-.32)*13.3
    case 'textileMill':return 56*20
    case 'hospital':return p.large?46*13.5:21*11
    case 'cinema':return 21.6*19
    case 'school':return p.large?42*11.2:22*10.4
    case 'civicShop':return 21.6*9.6
    case 'pointTower':return 14.4*14.4
    case 'brickStores':return 8.62*4.2
    case 'bikeShed':return 7.6*2.73
    default:return 0
  }
}

const seeds=[0,731,199807,0xffffffff,...Array.from({length:28},(_,k)=>(Math.imul(k,72451451)+621)>>>0)]
const designs=new Set()
const districts=new Set(),kinds=new Set(),styles=new Set(),levels=new Set(),layouts=new Set()
const parcels=[],under=[],over=[]
let cells=0,streets=0,total=0,urban=0,spanning=0,multi=0,estates=0,parks=0,factories=0,civics=0,mills=0,largeHosp=0,largeSchool=0
for(const seed of seeds)for(let j=-12;j<=12;j++)for(let i=-12;i<=12;i++){
  const s=survey(seed,i,j),district=[seed,s.left,s.top].join('/')
  kinds.add(s.kind)
  if(districts.has(district))continue
  districts.add(district)
  const groups=new Map(),owners=new Map(),neighbors=[]
  for(let z=s.top;z<s.bottom;z++)for(let x=s.left;x<s.right;x++){
    const {plan,roads,lots:[lot]}=blockPlan(seed,x,z)
    kinds.add(lot.kind)
    if(plan[0].type!=='townGround')continue
    const label=`seed ${seed} cell ${x},${z}`
    const net=(36-lot.west)*(36-lot.north)
    const traffic=roads.reduce((sum,r)=>sum+r.width*r.length,0)
    assert(Math.abs(net+traffic-blockSize**2)<1e-6,label+' overlapping road reservations')
    assert.deepEqual(lot.district,[s.left,s.top,s.right,s.bottom],label+' district bounds')
    assert(Number.isInteger(lot.parcel),label+' missing parcel identity')
    let group=groups.get(lot.parcel)
    if(!group)groups.set(lot.parcel,group={seed,id:lot.parcel,family:lot.family,kind:lot.kind,parts:[],items:[],area:0,built:0,estate:!!lot.estate})
    assert.equal(lot.family,group.family,label+' changed family')
    assert.equal(!!lot.estate,group.estate,label+' changed estate')
    group.parts.push({x,z,lot})
    group.area+=(lot.b-lot.a)*(lot.front-lot.back)
    group.built+=plan.reduce((sum,p)=>sum+footprint(p),0)
    cells++;streets+=traffic
    for(const p of plan.slice(1)){
      assert.equal(p.family,lot.family,label+' item family')
      assert(p.x>=-18&&p.x<18&&p.z>=-18&&p.z<18,label+' asset pivot belongs to another cell')
      assert(!owners.has(p.seed),label+' duplicate owner for '+p.seed)
      owners.set(p.seed,{p,x,z})
      group.items.push({p,x,z})
      if(p.type==='highStreet'){styles.add(p.style);levels.add(p.levels)}
      if(p.type==='textileMill')mills++
      if(p.type==='hospital'&&p.large)largeHosp++
      if(p.type==='school'&&p.large)largeSchool++
    }
    for(const p of plan[0].neighbors)neighbors.push({p,x,z})
  }
  for(const {p,x,z} of neighbors){
    const owner=owners.get(p.seed)
    assert(owner,`seed ${seed} cell ${x},${z} neighbor has no owner: ${p.seed}`)
    assert.equal(owner.p.type,p.type)
    assert(Math.abs(owner.p.x+owner.x*36-p.x-x*36)<1e-6&&
      Math.abs(owner.p.z+owner.z*36-p.z-z*36)<1e-6,'Neighbor translation mismatch')
  }
  for(const group of groups.values()){
    const {parts,items,estate,area,built}=group,coverage=built/area
    const xs=parts.map(p=>p.x),zs=parts.map(p=>p.z)
    assert.equal(parts.length,(Math.max(...xs)-Math.min(...xs)+1)*(Math.max(...zs)-Math.min(...zs)+1),'Nonrectangular parcel')
    if(parts.length>1)multi++
    if(estate){
      estates++
      assert(Math.max(...xs)>Math.min(...xs)&&Math.max(...zs)>Math.min(...zs),'Estate must span both axes')
      const style=estateIdentity(group.family)
      designs.add(style.type)
      const houses=items.filter(({p})=>p.type==='house').map(({p})=>p)
      assert(houses.every(p=>Math.abs(p.levels-style.storeys)<=1&&p.levels>=3&&p.levels<=6),'Storeys drifted too far within a compound')
      assert(houses.some(p=>p.levels===style.storeys),'Estate missing primary storey programme')
      assert.deepEqual(houses.map(p=>p.num).sort((a,b)=>a-b),houses.map((_,i)=>i),'House numbering has gaps or duplicates')
      assert(houses.length>=4,'Too few residential buildings')
      const gates=items.filter(({p})=>p.type==='estateGate')
      assert.equal(gates.length,1,`seed ${seed} parcel ${group.id} estate gates`)
      const [{p:gate,x:gx,z:gz}]=gates
      assert.equal(gate.variant,style.gate,'Gate does not use the construction programme')
      layouts.add(parts[0].lot.layout)
      for(const {x,z,lot} of parts){
        assert.equal(lot.layout,parts[0].lot.layout,'Estate layout changed across cells')
        assert(lot.gate&&Math.abs(lot.gate[0]+36*x-gate.x-36*gx)<1e-6&&
          Math.abs(lot.gate[1]+36*z-gate.z-36*gz)<1e-6,'Estate gate metadata mismatch')
      }
    }
    const streetParts=parts.filter(({lot})=>lot.street!==undefined)
    if(streetParts.length)for(const {lot} of streetParts){
      assert.equal(lot.street,streetParts[0].lot.street,'Parcel street identity changed')
      assert.equal(lot.program,streetParts[0].lot.program,'Parcel street program changed')
    }
    for(const {p,x,z} of items){
      if(p.type!=='house'&&p.type!=='highStreet'&&p.type!=='oldLaneHouse')continue
      const half=p.type==='house'?p.slots*1.8:p.width/2
      const depth=p.type==='house'?p.depth/2:p.type==='highStreet'?3.5:2.75
      const c=Math.abs(Math.cos(p.yaw)),t=Math.abs(Math.sin(p.yaw))
      if(Math.abs(p.x)+c*half+t*depth<=18&&Math.abs(p.z)+t*half+c*depth<=18)continue
      const ex=c*half+t*depth,ez=t*half+c*depth
      for(const [dx,dz,crosses] of [[1,0,p.x+ex>18],[-1,0,p.x-ex< -18],
        [0,1,p.z+ez>18],[0,-1,p.z-ez< -18]]){
        if(!crosses||!parts.some(part=>part.x===x+dx&&part.z===z+dz))continue
        assert(neighbors.some(n=>n.x===x+dx&&n.z===z+dz&&n.p.seed===p.seed),
          `seed ${seed} cell ${x},${z} cross-cell building missing from neighbor ${x+dx},${z+dz}`)
      }
      spanning++
    }
    if(group.kind==='park'){parks++;continue}
    if(['hospital','cinema','school','civicShop'].includes(group.kind)){
      civics++
      assert(coverage>=.14&&coverage<=.58,`Civic parcel ${group.kind} coverage ${coverage}`)
      continue
    }
    if(group.kind==='factory'){
      factories++
      assert(coverage>=.32&&coverage<=.60,`Factory parcel coverage ${coverage}`)
      continue
    }
    total+=built;urban+=area;parcels.push(coverage)
    if(coverage<=.37)under.push({seed,parcel:group.id,estate,kind:group.kind,coverage,first:[xs[0],zs[0]]})
    if(coverage>=.60)over.push({seed,parcel:group.id,estate,kind:group.kind,coverage,first:[xs[0],zs[0]]})
  }
}
for(const kind of ['shops','market','flats','cottages','corner','park','factory','hospital','cinema','school','civicShop','fields','village','river','lake'])assert(kinds.has(kind),kind)
assert.equal(designs.size,6,'Missing construction programmes')
assert(styles.size>=4&&levels.size>=3&&layouts.size>=4,'Insufficient architectural variation')
assert(multi>=100&&estates>=30&&spanning>=100&&parks>=10&&factories>=10&&civics>=40,'Missing multi-cell parcels, spanning buildings, parks, factories or civics')
assert(mills>=30&&largeHosp>=20&&largeSchool>=20,`Missing real 2x1 compounds: mills=${mills} largeHosp=${largeHosp} largeSchool=${largeSchool}`)
assert(streets/(cells*blockSize**2)<.1,'Excess road reservations')
parcels.sort((a,b)=>a-b)
const stats={cells,parcels:parcels.length,multi,estates,parks,factories,mills,largeHosp,largeSchool,civics,spanning,urbanFootprint:total/urban,
  median:parcels[Math.floor(parcels.length/2)],belowMinimum:under.length,aboveMaximum:over.length,
  roads:streets/(cells*blockSize**2)}
console.log(stats)
// Preserve the former practical-density bounds; report complete parcels
// rather than blaming the streaming cell that owns a building's pivot.
assert(!under.length&&!over.length,`Parcel coverage outside .37..60: ${JSON.stringify({under:under.slice(0,5),over:over.slice(0,5)})}`)
assert(total/urban>.44&&total/urban<.55,'Aggregate urban building coverage '+total/urban)
