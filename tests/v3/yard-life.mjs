import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Walker} from '../../src/simulation/navigation.js'
import {begin,finish,FX,stride} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'

const root=world(731), padY=4.2
function emit(comp,spec,yaw,proxy){
  begin({diagnostics:false})
  emitEstateCompound(0,0,comp,spec,yaw,proxy)
  return finish()
}
function coordinates(scene,yaw,accept,origin=[0,padY,0]){
  const points=[]
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const {data,detail} of scene.meshes)for(let i=0;i<data.length;i+=stride){
    const color=(Math.round(data[i+8]*255)<<16)|(Math.round(data[i+9]*255)<<8)|Math.round(data[i+10]*255)
    const x=data[i]-origin[0],z=data[i+2]-origin[2]
    const point=[x*c-z*s,data[i+1]-origin[1],x*s+z*c]
    if(!accept(color,data[i+12],point))continue
    assert.equal(detail,1,'Yard dressing belongs in the detail mesh')
    points.push(point)
  }
  return points
}
const painted=(scene,yaw,color)=>coordinates(scene,yaw,c=>c===color)
const fabric=(scene,yaw)=>coordinates(scene,yaw,(_,fx)=>fx===FX.canvas)
function digest(scene){
  const hash=createHash('sha256')
  for(const {data,index} of scene.meshes)
    hash.update(new Uint8Array(data.buffer)).update(new Uint8Array(index.buffer))
  return hash.digest('hex')
}
function crossGate(walker,yaw,front){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const lane of [-.9,0,.9])for(const direction of [1,-1]){
    let feet
    for(let i=0;i<=48;i++){
      const dist=direction>0?-2.72+i*.08:1.12-i*.08
      const z=front+dist, x=lane*c+z*s, zz=z*c-lane*s
      const floor=walker.floor(x,zz,Infinity)
      const [rx,ry,rz]=walker.resolve(x,zz,feet??floor)
      assert.ok(Math.abs(ry-floor)<.045&&Math.hypot(rx-x,rz-zz)<.03,'Blocked gate or lost apron support')
      feet=ry
    }
  }
  // The lane running along the inner wall stays clear on either side of the gate.
  for(const lane of [-4,-3,-2,0,2,3,4]){
    const z=front-1.62,x=lane*c+z*s,zz=z*c-lane*s
    const [rx,y,rz]=walker.resolve(x,zz,padY+.012)
    assert.ok(Math.abs(y-padY-.012)<.03&&Math.hypot(rx-x,rz-zz)<.03,'Blocked transverse lane')
  }
}
function crossPassage(walker,yaw,slabX,slabZ,depth){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const lane of [-1.2,0,1.2])for(let z=slabZ-depth/2+.41;z<slabZ+depth/2-.41;z+=.22){
    const x=slabX+lane, px=x*c+z*s, pz=z*c-x*s
    const [rx,y,rz]=walker.resolve(px,pz,padY+.012)
    assert.ok(Math.abs(y-padY-.012)<.03&&Math.hypot(rx-px,rz-pz)<.03,'Blocked stair passage')
  }
}
const doorFinishes=new Set()
let dressedBalconies=0, plantedBalconies=0
for(const [i,w,d,yaw,gate] of [
  [0,19.8,17.6,-.64,true],
  [1,39,24,1.86,true],
  [2,25.6,21.1,2.49,false],
]){
  const node=child(root,'compound','yardLife',i)
  const court={id:node.id,seed:247+i,index:gate?i:3,gate,left:true,right:true,rear:true,front:gate}
  const livingSide=i%2?-1:1
  const comp={id:node.id,node,kind:'estate',cohort:i,padY,w,d,court,livingSide,
    faceU:Math.sin(yaw),faceV:Math.cos(yaw)}
  const spec=buildCompoundSpec(comp)
  spec.layout='workUnitCourt'
  spec.props.shed=null
  spec.props.hasLaundry=false

  const full=emit(comp,spec,yaw,false),proxy=emit(comp,spec,yaw,true)
  assert.equal(digest(full),digest(emit(comp,spec,yaw,false)),'Yard details re-rolled')
  assert.equal(proxy.collision.length+proxy.levels.length,0)
  for(const color of [0x686c60,0xd4cab2,0xd9c7a6,0xa5845e,0x222826,0x9b6452])
    assert.equal(painted(proxy,yaw,color).length,0)
  assert.equal(fabric(proxy,yaw).length,0)

  const {building}=spec
  const slabZ=building.setback+(building.depth-d)/2
  const walker=new Walker({...full,travelLimit:70,landmarks:[]})
  crossPassage(walker,yaw,building.offset,slabZ,building.depth)
  const letters=painted(full,yaw,0x222826)
  assert.equal(letters.length,building.levels>=5?48:32,'Missing residential letterbox slots')
  assert.ok(letters.every(([x,y,z])=>Math.abs(Math.abs(x-building.offset)-1.646)<.002&&
    y>1.24&&y<1.87&&Math.abs(z-slabZ)<.57),'Letterboxes left the stair passage wall')
  for(const color of [0x3c554d,0x475e57,0x5e5044]){
    const frames=painted(full,yaw,color)
    if(frames.length)doorFinishes.add(color)
    assert.ok(frames.every(([x,y,z])=>Math.abs(Math.abs(x-building.offset)-1.701)<.002&&
      y>.22&&y<1.07&&Math.abs(Math.abs(z-slabZ)-2.19)<.42),'Door panels left their entry')
  }
  const troughs=painted(full,yaw,0x9b6452)
  const offset=z=>livingSide*(z-slabZ)-building.depth/2
  const projection=livingSide>0?1:Math.min(1,(building.setback-.12)/1.56)
  assert.ok(troughs.every(([,y,z])=>y>3.9&&offset(z)>projection&&Math.abs(z)<d/2),
    'Planter left the living balcony or courtyard')
  plantedBalconies+=troughs.length
  const balconyClothes=coordinates(full,yaw,(_,fx,[,y,z])=>
    fx===FX.cloth&&y>3.1&&offset(z)>.96*projection&&offset(z)<1.20*projection)
  dressedBalconies+=balconyClothes.length

  const junction=painted(full,yaw,0x686c60)
  assert.equal(junction.length,gate?24:0,'Utility junction box must belong to the gate owner')
  for(const [x,y,z] of junction)assert.ok(Math.abs(Math.abs(x)-(w/2-.65))<.121&&
    y>2.45&&y<2.84&&Math.abs(z-spec.props.workZ-.08)<.061,'Junction box left its pole')
  assert.ok(painted(full,yaw,0xd4cab2).every(([,y])=>Math.abs(y-.492)<.009),'Paper left the bench seat')
  assert.ok(painted(full,yaw,0xd4cab2).length>0,'Missing folded newspaper')

  const shade=fabric(full,yaw), posters=painted(full,yaw,0xd9c7a6)
  if(gate){
    const slabFront=spec.building.setback+spec.building.depth-d/2
    assert.ok(shade.length>0&&shade.every(([x,y,z])=>Math.abs(x)>2.2&&y>2.2&&
      z>=slabFront-.01&&z<=slabFront+.63),'Awning intrudes into the passage or leaves the facade')
    assert.ok(posters.length>0&&posters.every(([x,,z])=>Math.abs(x)>2.8&&
      Math.abs(z-(d/2-.039))<.001),'Gate flyers left their street-facing wall')
    crossGate(walker,yaw,d/2)
  }else{
    const washboard=painted(full,yaw,0xa5845e)
    assert.ok(washboard.length>0&&washboard.every(([,y,z])=>y>.84&&y<.97&&
      Math.abs(z-spec.props.workZ)<.31),'Washboard left the basin')
    assert.equal(shade.length+posters.length,0,'Gate dressing appeared on an interior pad')
  }
}
assert.ok(dressedBalconies>0&&plantedBalconies>0,'The occupied living balconies lack household details')
assert.ok(doorFinishes.size>=2,'Stair entry finishes repeat across every slab')
// Confirm the real seed compiler reaches the shared-court emitter for both LODs.
const survey=createSurvey(731,root), {seatU,seatV}=survey.home
const gate=compoundsInBounds(root,seatU-220,seatU+220,seatV-150,seatV+165)
  .find(c=>c.court?.gate&&Math.abs(c.faceU)>.001&&Math.abs(c.faceV)>.001)
assert.ok(gate,'Missing real angled shared-court gate')
const f=survey.frame
const [xQ,zQ]=f.pointToDisplay(toQ(gate.su),toQ(gate.sv))
const [i,j]=[xQ,zQ].map(q=>Math.floor(fromQ(q)/36))
const [dx,dz]=f.vecToDisplay(gate.su-fromQ(toQ(gate.su)),gate.sv-fromQ(toQ(gate.sv)))
const origin=[fromQ(xQ)+dx-i*36-18,gate.padY,fromQ(zQ)+dz-j*36-18]
const yaw=Math.atan2(...f.vecToDisplay(gate.faceU,gate.faceV))
const {building}=buildCompoundSpec(gate)
const windowX=building.offset+(gate.court.seed&1?1:-1)*building.width/building.slots
const slabFront=building.setback+building.depth-gate.d/2
const slabZ=slabFront-building.depth/2
for(const full of [true,false]){
  const {tile}=compileV3Tile(survey,i,j,full)
  const shade=coordinates(tile,yaw,(_,fx,[x,y,z])=>fx===FX.canvas&&Math.abs(x-windowX)<.46&&
    y>2.2&&y<2.71&&z>slabFront-.01&&z<slabFront+.65,origin)
  assert.equal(shade.length>0,full,'Seeded shared-court awning is missing or leaks into proxy')
  const mailbox=coordinates(tile,yaw,(color,_,[x,y,z])=>color===0x222826&&
    Math.abs(Math.abs(x-building.offset)-1.646)<.002&&y>1.24&&y<1.87&&Math.abs(z-slabZ)<.57,origin)
  assert.equal(mailbox.length>0,full,'Seeded shared-court letterboxes are missing or leak into proxy')
}
console.log('Yard life PASS — rotated gates, walkable lanes, deterministic full-only household and utility details')
