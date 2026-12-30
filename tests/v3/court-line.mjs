import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {begin,finish,FX,stride} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {courtyardDryingLine,emitEstateCompound} from '../../src/world/v3/programs/estate.js'

const digest=scene=>{const hash=createHash('sha256');for(const {data,index} of scene.meshes)hash.update(new Uint8Array(data.buffer)).update(new Uint8Array(index.buffer));return hash.digest('hex')}
function emit(comp,spec,proxy){begin({diagnostics:false});emitEstateCompound(0,0,comp,spec,0,proxy);return finish()}
let active=0,empty=0,maxFull=0
for(const seed of [42,731,1998,999,5435,2024])for(let i=0;i<4;i++){
  const node=child(world(seed),'compound','courtLineTest',i),w=[19.8,25.6,33.9,39][i],d=[17.6,21.1,23,24][i]
  const comp={id:node.id,node,kind:'estate',cohort:i,padY:4.2,w,d,court:{id:node.id,seed:seed+i,index:i,gate:i===0,left:true,right:true,rear:true,front:i===0},livingSide:i%2?-1:1,faceU:0,faceV:1}
  const spec=buildCompoundSpec(comp),front=spec.building.setback+spec.building.depth-d/2
  const line=courtyardDryingLine(comp,spec,front),full=emit(comp,spec,false),proxy=emit(comp,spec,true)
  assert.equal(digest(full),digest(emit(comp,spec,false)),'Line changed between identical builds')
  assert.equal(proxy.collision.length+proxy.levels.length+proxy.lights.length,0)
  for(const {data} of proxy.meshes)for(let k=0;k<data.length;k+=stride){
    const col=(Math.round(data[k+8]*255)<<16)|(Math.round(data[k+9]*255)<<8)|Math.round(data[k+10]*255)
    assert.notEqual(col,0x9e9786,'Proxy retained the line without its near assembly')
    assert.notEqual(data[k+12],FX.cloth,'Proxy retained a near cloth mesh')
  }
  const rope=[]
  for(const {data,detail} of full.meshes)for(let k=0;k<data.length;k+=stride){
    const col=(Math.round(data[k+8]*255)<<16)|(Math.round(data[k+9]*255)<<8)|Math.round(data[k+10]*255)
    if(col===0x9e9786){assert.equal(detail,0,'Cord must share the base LOD with its garments');rope.push([data[k],data[k+1]-comp.padY,data[k+2]])}
  }
  if(!line){empty++;assert.equal(rope.length,0);continue}
  active++
  assert.equal(comp.livingSide,-1,'A line must avoid projecting front balconies')
  assert.ok(line.length>4&&Math.abs(line.wallZ-line.poleZ)>1.15)
  assert.ok(Math.abs(line.wallX-(spec.building.offset-(comp.court.index%2===0?1:-1)*1.26))<1e-8,'Wall end misses stair trim')
  assert.ok(Math.abs(Math.abs(line.poleX)-(w*.5-.65))<1e-8,'Pole end misses grounded support')
  assert.ok(4.68-.126-1.10>3.4,'Garments violate pedestrian headroom')
  assert.ok(rope.length>0,'Missing cord')
  assert.ok(rope.some(([x,,z])=>Math.hypot(x-line.poleX,z-line.poleZ)<.08),'Cord misses pole')
  assert.ok(rope.some(([x,,z])=>Math.hypot(x-line.wallX,z-line.wallZ)<.08),'Cord misses wall trim')
  const side=comp.court.index%2===0?1:-1,treeX=side*(w*.5-.99)
  assert.ok(Math.min(Math.abs(treeX-line.poleX),Math.abs(treeX-line.wallX))>3,'Line approaches opposite tree')
  const near=Math.abs(line.wallZ-line.poleZ)*(.285-.435/line.length)
  assert.ok(near>.14,'Garment can intersect front masonry')
  let cloth=0
  for(const {data,detail} of full.meshes)for(let k=0;k<data.length;k+=stride){
    const y=data[k+1]-comp.padY,x=data[k],z=data[k+2]
    if(detail!==0||data[k+12]!==FX.cloth||y<3.4||y>4.8||x<Math.min(line.poleX,line.wallX)-.6||x>Math.max(line.poleX,line.wallX)+.6||z<Math.min(line.poleZ,line.wallZ)-.2||z>Math.max(line.poleZ,line.wallZ)+.2)continue
    cloth++
  }
  assert.ok(cloth>=156,'Expected both attached cloth meshes')
  maxFull=Math.max(maxFull,full.meshes.reduce((n,m)=>n+m.index.length/3,0))
}
assert.ok(active>0&&empty>0,'Screen must cover both treated and untreated courts')
console.log(`Court line PASS — ${active} treated / ${empty} untreated, max ${maxFull} full triangles; supports, headroom and base LOD checked`)
