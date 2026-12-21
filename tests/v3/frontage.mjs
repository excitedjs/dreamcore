// Real town frontages: orientation, rigid courts, access and curb clearance.
import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {nextCounty,settlementRank} from '../../src/world/v3/settlements.js'
import {streetV,crossStation} from '../../src/world/v3/alignment.js'
import {roadRibbonsInBounds} from '../../src/world/v3/roads.js'
import {compoundsInBounds,padContains,padExtents} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'
import {begin,finish} from '../../src/world/geometry.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]
const point=(p,x,z)=>[p.su+p.faceV*x+p.faceU*z,p.sv-p.faceU*x+p.faceV*z]
const axes=p=>[[p.faceV,-p.faceU],[p.faceU,p.faceV]]
function overlaps(a,b){
  const A=axes(a),B=axes(b),delta=[b.su-a.su,b.sv-a.sv]
  for(const axis of [...A,...B]){
    const radius=(p,basis)=>p.w*.5*Math.abs(dot(axis,basis[0]))+p.d*.5*Math.abs(dot(axis,basis[1]))
    if(Math.abs(dot(delta,axis))>=radius(a,A)+radius(b,B)-1e-6)return false
  }
  return true
}
function courtFrame(pads){
  const first=pads[0], [x,z]=axes(first)
  let left=Infinity,right=-Infinity,rear=Infinity,front=-Infinity,area=0
  for(const p of pads){
    assert.ok(Math.hypot(p.faceU-first.faceU,p.faceV-first.faceV)<1e-9,`Court ${first.court.id} rotated non-rigidly`)
    assert.ok(Math.abs(p.padY-first.padY)<1e-7,`Court ${first.court.id} has inconsistent elevations`)
    assert.equal(p.frontage,first.frontage,`Court ${first.court.id} has inconsistent frontage`)
    const px=dot([p.su,p.sv],x),pz=dot([p.su,p.sv],z)
    left=Math.min(left,px-p.w*.5);right=Math.max(right,px+p.w*.5)
    rear=Math.min(rear,pz-p.d*.5);front=Math.max(front,pz+p.d*.5)
    area+=p.w*p.d
  }
  for(let i=0;i<pads.length;i++)for(let j=i+1;j<pads.length;j++)
    assert.ok(!overlaps(pads[i],pads[j]),`Court ${first.court.id} has overlapping slabs`)
  const w=right-left,d=front-rear
  assert.ok(Math.abs(area-w*d)<Math.max(1e-5,area*1e-8),`Court ${first.court.id} has gaps or a distorted footprint`)
  const cx=(left+right)*.5,cz=(rear+front)*.5
  return {...first,su:x[0]*cx+z[0]*cz,sv:x[1]*cx+z[1]*cz,w,d}
}
function verifyGate(c){
  const yaw=Math.atan2(c.faceU,c.faceV)
  begin({diagnostics:false})
  emitEstateCompound(0,0,c,buildCompoundSpec(c),yaw,false)
  const {collision,levels}=finish()
  // Shared courtyard emission restores the unquantized survey anchor.
  const du=c.su-fromQ(toQ(c.su)),dv=c.sv-fromQ(toQ(c.sv))
  for(const x of [-1.2,0,1.2]){
    const z=c.d*.5-.17, u=du+c.faceV*x+c.faceU*z,v=dv-c.faceU*x+c.faceV*z,y=c.padY+1
    for(const b of collision){
      const dx=u-b[0],dz=v-b[2],bx=dx*b[6]-dz*b[7],bz=dx*b[7]+dz*b[6]
      const blocked=Math.abs(bx)<b[3]+.26&&Math.abs(bz)<b[5]+.26&&y>b[1]-b[4]&&y<b[1]+b[4]
      assert.ok(!blocked,`Court gate ${c.id} is obstructed at local x=${x}`)
    }
    assert.ok(levels.some(b=>{
      const dx=u-b[0],dz=v-b[2],bx=dx*b[5]-dz*b[6],bz=dx*b[6]+dz*b[5]
      return Math.abs(bx)<=b[3]&&Math.abs(bz)<=b[4]&&Math.abs(b[1]-(c.padY+.012))<.02
    }),`Court gate ${c.id} has no walkable support`)
  }
}

const scenarios=[[0,false],[42,false],[731,false],[5435,false],[5435,true]]
const totals={ordinary:0,court:0,gate:0,campus:0,shop:0,slanted:0,matched:0,count:0}
for(const [seed,neighbour] of scenarios){
  const root=world(seed),k=neighbour?nextCounty(root,0,0,1):0,j=0
  assert.equal(settlementRank(root,k,j),'county')
  const county=countyPlan(root,k,j)
  const bounds=[county.seatU-500,county.seatU+400,county.seatV-550,county.seatV+500]
  const pads=compoundsInBounds(root,...bounds).filter(p=>p.id.startsWith(`${county.id}/`)&&p.frontage!=null)
  const {ribbons}=roadRibbonsInBounds(root,...bounds)
  const crosses=new Map(ribbons.filter(r=>r.cross).map(r=>[r.cross.id,r.cross]))
  const groups=new Map()
  for(const p of pads){
    assert.ok(Number.isFinite(p.su)&&Number.isFinite(p.sv)&&p.w>0&&p.d>0,`Invalid footprint ${p.id}`)
    assert.ok(Math.abs(Math.hypot(p.faceU,p.faceV)-1)<1e-9,`Non-unit facing ${p.id}`)
    assert.ok(Math.hypot(Math.sin(p.yaw)-p.faceU,Math.cos(p.yaw)-p.faceV)<1e-9,`Yaw/facing mismatch ${p.id}`)
    const [eu,ev]=padExtents(p)
    assert.ok(Math.abs(eu-(Math.abs(p.faceV)*p.w+Math.abs(p.faceU)*p.d)*.5)<1e-8&&
      Math.abs(ev-(Math.abs(p.faceU)*p.w+Math.abs(p.faceV)*p.d)*.5)<1e-8,`Wrong rotated extents ${p.id}`)
    // Test both local axes independently against the public footprint query.
    for(const [x,z,inside] of [[p.w*.5-.01,0,true],[p.w*.5+.01,0,false],[0,p.d*.5-.01,true],[0,p.d*.5+.01,false]]){
      const [u,v]=point(p,x,z)
      assert.equal(padContains(p,u,v),inside,`Distorted footprint ${p.id}`)
    }
    const key=p.court?.id??p.id
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(p)
  }
  const count={ordinary:0,court:0,gate:0,campus:0,shop:0,slanted:0,matched:0,total:0,
    courtMatched:0,shopMatched:0,campusMatched:0,courtSlanted:0,shopSlanted:0,campusSlanted:0}
  let checkedGate=false
  for(const members of groups.values()){
    const original=members[0],p=original.court?courtFrame(members):original
    const isCourt=!!p.court,isCampus=p.large===true&&['school','hospital','factory'].includes(p.kind)
    const isShop=['commerce','market','civicShop'].includes(p.kind)
    if(isCourt){
      count.court++
      const gates=members.filter(m=>m.court.gate)
      assert.equal(gates.length,1,`Court ${p.court.id} must have one gate`)
      assert.ok(gates[0].court.front,`Court ${p.court.id} gate must be on the front edge`)
      count.gate++
      if(!checkedGate&&Math.abs(gates[0].faceU)>1e-4&&Math.abs(gates[0].faceV)>1e-4){verifyGate(gates[0]);checkedGate=true}
    }else count.ordinary++
    if(isCampus)count.campus++
    if(isShop)count.shop++
    const cross=typeof p.frontage==='string'?crosses.get(p.frontage):null
    if(typeof p.frontage==='string')assert.ok(cross,`Missing cross-street frontage ${p.frontage}`)
    else assert.ok(Number.isFinite(p.frontage),`Invalid frontage for ${p.id}`)
    const at=cross?x=>crossStation(cross,x).u:x=>streetV(root,j,x,p.frontage)
    const center=cross?p.sv:p.su
    const slope=(at(center+p.w*.5)-at(center-p.w*.5))/p.w
    const n=Math.hypot(1,slope),tangent=cross?[slope/n,1/n]:[1/n,slope/n]
    const normal=cross?[1/n,-slope/n]:[-slope/n,1/n]
    const facing=[p.faceU,p.faceV],right=[p.faceV,-p.faceU]
    const angle=Math.asin(Math.min(1,Math.abs(dot(facing,tangent))))
    const roadDelta=cross?at(p.sv)-p.su:at(p.su)-p.sv
    const normalTowardRoad=roadDelta*(cross?normal[0]:normal[1])*dot(facing,normal)
    assert.ok(normalTowardRoad>0,`Frontage ${p.id} faces away from its street`)
    // A tight shared court may retain a small mismatch to avoid neighbouring
    // pads. Loose sites should still track their curb closely in aggregate.
    assert.ok(angle<11*Math.PI/180,`Frontage ${p.id} differs by ${(angle*180/Math.PI).toFixed(2)}°`)
    const halfRoad=cross?cross.halfW:p.frontage===120?4.2:2.6
    const setback=Math.abs(roadDelta)/n-p.d*.5*Math.abs(dot(facing,normal))-
      p.w*.5*Math.abs(dot(right,normal))-halfRoad
    assert.ok(setback>.9&&setback<15,`Frontage ${p.id} road setback ${setback.toFixed(3)} m`)
    const matched=angle<3*Math.PI/180
    const slanted=Math.abs(p.faceU)>1e-4&&Math.abs(p.faceV)>1e-4
    count.total++;count.matched+=matched;count.slanted+=slanted
    if(isCourt){count.courtMatched+=matched;count.courtSlanted+=slanted}
    if(isShop){count.shopMatched+=matched;count.shopSlanted+=slanted}
    if(isCampus){count.campusMatched+=matched;count.campusSlanted+=slanted}
  }
  assert.ok(count.ordinary>=10&&count.court>=5&&count.gate>=5&&count.campus>=1&&count.shop>=5,
    `Insufficient frontage fixtures for seed ${seed}, county ${k}: ${JSON.stringify(count)}`)
  assert.ok(count.slanted>=count.total*.5,`Seed ${seed}, county ${k} has too few actual slanted frontages`)
  assert.ok(checkedGate&&count.courtSlanted>=count.court*.5&&count.shopSlanted>=count.shop*.5&&count.campusSlanted>=1,
    `Seed ${seed}, county ${k} lacks slanted courts, a tested gate, shops or campus: ${JSON.stringify(count)}`)
  assert.ok(count.matched>=count.total*.8&&count.courtMatched>=count.court*.5&&
    count.shopMatched>=count.shop*.8&&count.campusMatched>=count.campus*.8,
    `Seed ${seed}, county ${k} has too few curb-aligned sites: ${JSON.stringify(count)}`)
  for(const key of Object.keys(totals))totals[key]+=key==='count'?count.total:count[key]??0
  console.log(`frontage seed ${seed}, county ${k},${j}: ${count.matched}/${count.total} within 3°, ${count.slanted} slanted; ${count.court} courts`)
}
console.log(`frontage passed: ${totals.count} groups, ${totals.slanted} slanted, ${totals.gate} court gates`)
