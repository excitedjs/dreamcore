import assert from 'node:assert/strict'
import {begin,finish,FX,stride} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {countyPlan,createSurvey} from '../../src/world/v3/county.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'

const counts={shared:{south:0,north:0,eastWest:0},single:{south:0,north:0,eastWest:0},
  sharedGate:{south:0,north:0,eastWest:0},otherHomeEntrances:{south:0,north:0,eastWest:0}}
const turns=new Set()
const side=(east,south)=>south>Math.abs(east)?'south':south<-Math.abs(east)?'north':'eastWest'
const found=new Set()
for(const seed of [0,1,2,3,42,731,1998,2025,5435,12345]){
  const root=world(seed),{frame}=createSurvey(seed,root)
  const sun=frame.vecToDisplay(0,1)
  turns.add(frame.turn)
  for(const [k,j] of [[0,0],[-1,1],[1,-1],[-1,-1],[1,1]]){
    const county=countyPlan(root,k,j),{seatU:u,seatV:v}=county
    for(const p of compoundsInBounds(root,u-450,u+450,v-425,v+425)){
      if(!p.id.startsWith(county.id+'/'))continue
      if(p.kind==='hamlet'||p.kind==='infill'&&p.use==='home')
        counts.otherHomeEntrances[side(p.faceU,p.faceV)]++
      if(p.kind!=='estate')continue
      assert.ok(!p.openBlock&&!p.corner,'Commercial zoning entered a residential estate')
      const gateSide=side(p.faceU,p.faceV)
      assert.ok(p.livingSide===1||p.livingSide===-1,'Missing estate living elevation')
      const [a,b]=frame.vecToDisplay(p.faceU*p.livingSide,p.faceV*p.livingSide)
      const solarDot=a*sun[0]+b*sun[1]
      assert.ok(solarDot>=-1e-10,'Living elevation turned away from the survey sun')
      counts[p.court?'shared':'single'][side(p.faceU*p.livingSide,solarDot)]++
      if(p.court?.gate&&!found.has(p.court.id)){
        found.add(p.court.id)
        counts.sharedGate[gateSide]++
      }
    }
  }
}
assert.equal(turns.size,4)
for(const k of ['shared','single']){
  const {south,north,eastWest}=counts[k]
  assert.equal(north,0,'North-facing living elevation')
  assert.ok(south>.85*(south+eastWest),'Too many east/west living elevations')
}

function fixture(i,shared,livingSide){
  const node=child(world(731),'compound','orientation',i)
  const court=shared?{id:node.id,seed:53,index:0,gate:true,left:true,right:true,front:true,rear:true}:undefined
  const comp={node,w:28,d:20.4,padY:4.25,cohort:i%6,kind:'estate',court,livingSide}
  const spec=buildCompoundSpec(comp)
  return {comp,spec}
}
function emit(comp,spec,proxy){
  begin({diagnostics:false})
  emitEstateCompound(0,0,comp,spec,0,proxy)
  return finish()
}
function vertices(scene,accept){
  const vs=[]
  for(const {data} of scene.meshes)for(let i=0;i<data.length;i+=stride){
    const color=[data[i+8],data[i+9],data[i+10]].reduce((n,v)=>n*256+Math.round(v*255),0)
    if(accept(color,data[i+12]))vs.push([data[i],data[i+1],data[i+2]])
  }
  return vs
}
for(const sign of [-1,1]){
  const {comp,spec}=fixture(22,true,sign),{building}=spec
  const slabZ=building.setback+(building.depth-comp.d)*.5
  for(const proxy of [true,false]){
    const scene=emit(comp,spec,proxy)
    const balconies=vertices(scene,c=>c===0xa5a294)
    assert.ok(balconies.length>0)
    assert.ok(balconies.every(([,y,z])=>sign*(z-slabZ)>=building.depth/2-.08&&y>comp.padY+3),
      'Balcony on the wrong elevation or at ground level')
    assert.ok(balconies.every(([, ,z])=>Math.abs(z)<comp.d/2),'Balcony leaves the estate pad')
    assert.equal(vertices(scene,(_,fx)=>fx===FX.shop).length,0,'Commercial facade inside a court')
  }
}
const cooled={}
for(const shared of [true,false]){
  let withCooling=0
  for(let i=0;i<48;i++){
    const {comp,spec}=fixture(i,shared,i%2===0?-1:1)
    const scene=emit(comp,spec,false)
    const units=vertices(scene,color=>color===(shared?0x414740:0x343c3a))
    assert.ok(units.length%4===0&&units.length<=8,'More than two households with AC')
    if(units.length)withCooling++
    assert.ok(units.every(([,y])=>y>comp.padY+2.9),'Ground-floor AC')
    if(!shared&&units.length){
      const other=emit({...comp,livingSide:-comp.livingSide},spec,false)
      const slabX=spec.layout==='staggeredYard'?1.4:spec.layout==='workUnitCourt'?-1.2:0
      const bays=(points,side)=>{
        assert.ok(points.every(([, ,z])=>side*(z+3.2)>spec.building.depth/2))
        return points.filter((_,j)=>j%4===0).map(([x,y])=>
          `${Math.floor((y-comp.padY)/3.05)},${Math.round((x-slabX)/3.6)}`).sort()
      }
      assert.deepEqual(bays(units,comp.livingSide),bays(vertices(other,c=>c===0x343c3a),-comp.livingSide),
        'Mirrored individual estate AC changed its physical household bay')
    }
  }
  assert.ok(withCooling>=2&&withCooling<=16,(shared?'Shared courts':'Individual estates')+
    ' had '+withCooling+' of 48 buildings with AC')
  cooled[shared?'shared':'single']=withCooling
}
for(const livingSide of [-1,1]){
  const {comp,spec}=fixture(17,false,livingSide)
  for(const wing of spec.building.wings)for(const floor of wing.floors)for(const unit of floor.units)unit.occupied=true
  spec.building.wings[0].floors[1].units[0].occupied=false
  const curtain=vertices(emit(comp,spec,false),c=>c===0x3c4340)
  const slabX=spec.layout==='staggeredYard'?1.4:spec.layout==='workUnitCourt'?-1.2:0
  assert.equal(curtain.length,4)
  for(const [x,y,z] of curtain){
    assert.ok(Math.abs(x-(slabX-7.2))<.22&&Math.abs(y-comp.padY-4.60)<.29)
    assert.ok(Math.abs(z+3.2-livingSide*(spec.building.depth/2+.055))<.001,
      'Inherited household detail left its physical bay or living elevation')
  }
}
console.log('Residential orientation PASS — '+JSON.stringify({...counts,cooled}))
