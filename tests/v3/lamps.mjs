import assert from 'node:assert/strict'
import {begin,finish,FX,stride} from '../../src/world/geometry.js'
import {highStreet,shopLayout} from '../../src/world/districts/highstreet.js'
import {world,child} from '../../src/world/v3/seed.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'
import {emitInfill} from '../../src/world/v3/programs/infill.js'
import {emitCommerceCompound,commerceShopLayouts} from '../../src/world/v3/programs/commerce.js'

function draw(fn){
  begin({diagnostics:false})
  fn()
  return finish()
}
const close=(a,b)=>Math.abs(a-b)<1e-4
// Each glass quad has one lower left corner, even after a plot rotation.
function panes(built){
  const out=[]
  for(const {data:d} of built.meshes)for(let i=0;i<d.length;i+=stride){
    if(d[i+12]===FX.glass&&d[i+14]<0&&d[i+15]<0)
      out.push({w:-2*d[i+14],h:-2*d[i+15],glow:d[i+13]})
  }
  return out
}
function varied(panels,lo,hi){
  const lit=panels.map(p=>p.glow).filter(x=>x>0)
  assert.ok(lit.length>lo*panels.length&&lit.length<hi*panels.length,
    `expected a mixture of lit and unlit rooms, got ${lit.length}/${panels.length}`)
  assert.ok(new Set(lit).size>3&&Math.max(...lit)<1.5)
}

const rooms=[],ends=[],balconies=[],infill=[],tubes=[],glass=[],passageKinds=new Set()
for(let seed=0;seed<16;seed++){
  const yaw=seed%2?.62:-1.22,c=Math.cos(yaw),s=Math.sin(yaw)
  const node=child(world(seed),'compound',0)
  const base={node,id:node.id,cohort:seed%6,padY:4.5+seed*.05}
  const court={...base,kind:'estate',w:26,d:20.4,livingSide:seed%2?1:-1,
    court:{id:node.id,index:2,seed,gate:true,front:true,left:true}}
  const spec=buildCompoundSpec(court)
  const estate=proxy=>draw(()=>emitEstateCompound(0,0,court,spec,yaw,proxy))
  const near=estate(false),far=estate(true)
  assert.equal(far.lights.length,0)
  assert.equal(near.lights.length,5,'two gate lamps and three passage fixtures')
  for(const [x,y,z,power,kind] of near.lights){
    const along=x*c-z*s,front=x*s+z*c
    if(front>court.d/2-1){
      // A downward cone centred on a solid gatepost cannot reach the entrance.
      assert.ok(Math.abs(along)<1.6&&y>base.padY+2.5)
    }else passageKinds.add(kind)
    assert.ok(power>.4&&power<1)
  }
  const isRoom=p=>close(p.h,1.57)||close(p.h,1.9)
  const windows=panes(near)
  rooms.push(...windows.filter(isRoom))
  ends.push(...windows.filter(p=>close(p.h,1.24)&&close(p.w,1.16)))
  balconies.push(...windows.filter(p=>close(p.h,1.24)&&!close(p.w,1.16)))
  if(seed===0){
    const units=spec.building.wings.flatMap(w=>w.floors.flatMap(f=>f.units))
    for(const u of units)u.curtain=(u.curtain+1)%9
    const redressed=estate(false)
    assert.deepEqual(panes(redressed).filter(isRoom),windows.filter(isRoom),'changing curtains must not switch lamps')
    for(const u of units)u.occupied=false
    assert.ok(panes(estate(false)).filter(p=>isRoom(p)||close(p.h,1.24)).every(p=>p.glow===0))
  }

  const shop={...base,kind:seed%2?'market':'commerce',w:24.4,d:16.4}
  const program=buildCompoundSpec(shop)
  const render=proxy=>draw(()=>emitCommerceCompound(0,0,shop,program,yaw,proxy))
  const built=render(false),{layouts}=commerceShopLayouts(shop,program)
  assert.equal(render(true).lights.length,0)
  assert.equal(built.lights.length,layouts.length)
  for(const {sh,sx,sz,syaw} of layouts){
    const {centre}=shopLayout({...sh,family:sh.family%5})
    const cs=Math.cos(syaw),sn=Math.sin(syaw)
    const lamp=built.lights.find(([x,,z])=>{
      const dx=c*x-s*z-sx,dz=s*x+c*z-sz
      return close(dx*cs-dz*sn,centre)&&close(dx*sn+dz*cs,3.027)
    })
    assert.ok(lamp&&lamp[4]===1,'fluorescent source must track the actual shop door')
    assert.ok(2.78-(lamp[1]-shop.padY)>.375,'keep the source clear of the header voxel')
    tubes.push(lamp[3])
  }
  glass.push(...panes(built).filter(p=>close(p.h,1.88)))

  for(const use of ['shop','home','shed']){
    const lot={...base,kind:'infill',w:7.5,d:5.6,floors:2,use}
    const near=draw(()=>emitInfill(0,0,lot,{},yaw,false))
    assert.equal(near.lights.length,0,'closed infill must not add street lights')
    if(use==='shed')assert.ok(panes(near).every(p=>!p.glow))
    else infill.push(...panes(near))
  }
}
varied(rooms,.23,.48)
const litRooms=rooms.filter(p=>p.glow>0)
const meanGlow=litRooms.reduce((v,p)=>v+p.glow,0)/litRooms.length
assert.ok(meanGlow>.72&&meanGlow<1.2,'lit rooms should retain the brightness of authored windows')
varied(ends,.12,.52)
varied(balconies,.10,.72)
varied(infill,.12,.55)
assert.equal(passageKinds.size,2)
assert.ok(tubes.some(x=>x<.55)&&tubes.some(x=>x>.9)&&Math.max(...tubes)<1.2)
assert.ok(glass.some(p=>p.glow>.6)&&glass.some(p=>p.glow<.2))

// The same highStreet variant is used by legacy towns without a V3 key.
const legacy=draw(()=>highStreet({width:8,levels:2,family:1,seed:42,variant:'food'}))
assert.deepEqual(legacy.lights.map(([,y,,power,kind])=>[y,power,kind]),[[2.481,1.02,1]])
assert.ok(panes(legacy).filter(p=>close(p.h,1.88)).every(p=>p.glow===.25))
console.log(`Lamps passed across ${rooms.length} courtyard panes, ${infill.length} infill panes and ${tubes.length} shop thresholds`)
