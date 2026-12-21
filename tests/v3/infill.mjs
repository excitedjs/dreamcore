// Remote county anchor reservation and narrow-block infill safety.
import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {countyPlan,createSurvey} from '../../src/world/v3/county.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {toQ} from '../../src/world/v3/frame.js'
import {nextCounty,settlementRank} from '../../src/world/v3/settlements.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {roadAt} from '../../src/world/v3/roads.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitCivicCompound} from '../../src/world/v3/programs/civic.js'
import {begin,finish} from '../../src/world/geometry.js'

const axes=p=>[[p.faceV,-p.faceU],[p.faceU,p.faceV]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]
const point=(p,x,z)=>[p.su+p.faceV*x+p.faceU*z,p.sv-p.faceU*x+p.faceV*z]
function overlaps(a,b){
  const A=axes(a),B=axes(b),delta=[b.su-a.su,b.sv-a.sv]
  for(const axis of [...A,...B]){
    const radius=(p,basis)=>p.w*.5*Math.abs(dot(axis,basis[0]))+p.d*.5*Math.abs(dot(axis,basis[1]))
    if(Math.abs(dot(delta,axis))>=radius(a,A)+radius(b,B)-1e-6)return false
  }
  return true
}
function countyPads(root,k,j){
  const c=countyPlan(root,k,j)
  return {county:c,pads:compoundsInBounds(root,c.seatU-650,c.seatU+650,c.seatV-650,c.seatV+650)
    .filter(p=>p.id.startsWith(c.id+'/'))}
}
function checkRoadMargin(root,p,margin){
  let min=Infinity
  const check=(x,z)=>{
    const [u,v]=point(p,x,z),rd=roadAt(root,u,v)
    if(rd.kind==='none')return
    min=Math.min(min,rd.dist-rd.halfW)
    assert.ok(rd.dist>=rd.halfW+margin-1e-6,
      `${p.id} perimeter overlaps road/sidewalk ${rd.id} at ${u},${v}: ${rd.dist-rd.halfW}`)
  }
  // Half-metre spacing includes corners and catches crossing and curved roads.
  for(let i=0;i<=Math.ceil(p.w*2);i++){
    const x=-p.w/2+p.w*i/Math.ceil(p.w*2)
    check(x,-p.d/2);check(x,p.d/2)
  }
  for(let i=0;i<=Math.ceil(p.d*2);i++){
    const z=-p.d/2+p.d*i/Math.ceil(p.d*2)
    check(-p.w/2,z);check(p.w/2,z)
  }
  return min
}
function render(p,proxy){
  begin({diagnostics:false})
  emitCivicCompound(0,0,p,buildCompoundSpec(p),Math.atan2(p.faceU,p.faceV),proxy)
  return finish()
}
function collidesAt(b,x,y,z){
  const dx=x-b[0],dz=z-b[2],lx=dx*b[6]-dz*b[7],lz=dx*b[7]+dz*b[6]
  return Math.abs(lx)<b[3]+.26&&Math.abs(lz)<b[5]+.26&&y>b[1]-b[4]&&y<b[1]+b[4]
}
function checkCampus(root,p){
  assert.equal(p.w,62);assert.equal(p.d,46)
  assert.ok(Math.abs(Math.hypot(p.faceU,p.faceV)-1)<1e-9)
  let min=Infinity,max=-Infinity
  for(const x of [-31,0,31])for(const z of [-23,0,23]){
    const [u,v]=point(p,x,z),h=heightAt(root,u,v)
    assert.ok(!h.wet&&h.bedY>=h.floodY+.48,`${p.id} has an unsafe foundation`)
    min=Math.min(min,h.bedY);max=Math.max(max,h.bedY)
  }
  assert.ok(max-min<=1.3+1e-8,`${p.id} foundation exceeds levelling contract`)
  checkRoadMargin(root,p,1.25)
  // Entry apron must connect without entering a road carriageway.
  for(const x of [-2.6,0,2.6])for(const z of [23,23.6,24.14]){
    const [u,v]=point(p,x,z),rd=roadAt(root,u,v)
    assert.ok(rd.kind==='none'||rd.dist>=rd.halfW,`${p.id} apron enters ${rd.id}`)
  }
  const full=render(p,false),proxy=render(p,true)
  assert.ok(full.levels.length>0&&full.collision.length>0)
  assert.equal(proxy.levels.length,0);assert.equal(proxy.collision.length,0)
  const tris=r=>r.meshes.reduce((n,m)=>n+m.index.length/3,0)
  assert.ok(tris(full)<150000&&tris(proxy)<1800,`${p.id} exceeds campus geometry budget`)
  // Rendered campus gate faces +Z, with walkable space between its piers.
  for(const x of [-1,0,1]){
    const yaw=Math.atan2(p.faceU,p.faceV),s=Math.sin(yaw),c=Math.cos(yaw),z=21.8
    const wx=c*x+s*z,wz=c*z-s*x
    assert.ok(!full.collision.some(b=>collidesAt(b,wx,p.padY+1.5,wz)),`${p.id} gate is blocked`)
  }
}

const seed=1998,root=world(seed)
// Geography changes may change a fixed site's settlement rank. Keep one
// genuinely remote county on each side of the home column in row 1.
for(const [k,j] of [[nextCounty(root,0,1,-1),1],[nextCounty(root,0,1,1),1],[0,0]]){
  assert.equal(settlementRank(root,k,j),'county')
  const {county,pads}=countyPads(root,k,j)
  const core=pads.filter(p=>Math.abs(p.su-county.seatU)<=54&&Math.abs(p.sv-county.seatV)<=54)
  assert.ok(core.length>=10,`seed ${seed} county (${k},${j}) lost dense core: ${core.length}`)
  assert.ok(core.some(p=>p.kind==='commerce')&&core.some(p=>p.kind==='estate'),
    `seed ${seed} county (${k},${j}) lost its mixed residential and commercial core`)
  const campuses=pads.filter(p=>p.large&&['school','hospital','factory'].includes(p.kind))
  assert.deepEqual(campuses.map(p=>p.kind).sort(),['factory','hospital','school'],
    `seed ${seed} county (${k},${j}) must reserve all three large anchors`)
  for(const p of campuses){
    checkCampus(root,p)
    const neighbours=compoundsInBounds(root,p.su-100,p.su+100,p.sv-100,p.sv+100)
    for(const q of neighbours)if(q.id!==p.id)
      assert.ok(!overlaps(p,q),`Campus ${p.id} overlaps ${q.id}`)
    if(k!==0||j!==0){
      const survey=createSurvey(seed,root)
      const [x,z]=survey.frame.pointToDisplay(toQ(p.su),toQ(p.sv))
      const ti=Math.floor(x/(36*1024)),tj=Math.floor(z/(36*1024))
      const full=compileV3Tile(survey,ti,tj,true),proxy=compileV3Tile(survey,ti,tj,false)
      const tris=t=>t.tile.meshes.reduce((n,m)=>n+m.index.length/3,0)
      assert.ok(tris(proxy)<=3500,`${p.id} proxy tile exceeds budget: ${tris(proxy)}`)
      assert.ok(tris(full)<=250000,`${p.id} full tile exceeds budget: ${tris(full)}`)
      assert.ok(full.rays.count<=42000,`${p.id} full tile exceeds ray budget`)
      assert.ok(full.tile.support&&proxy.tile.support===null,`${p.id} streaming support contract`)
    }
  }
  for(let i=0;i<pads.length;i++)for(let j=i+1;j<pads.length;j++)
    assert.ok(!overlaps(pads[i],pads[j]),`Overlapping pads: ${pads[i].id} and ${pads[j].id}`)
  console.log(`seed ${seed} county (${k},${j}): ${pads.length} pads, 3 safe large campuses`)
}

// A real block too narrow for a normal urban lot now gets a bounded cottage.
{
  const root=world(22),{pads}=countyPads(root,-1,1)
  const slivers=pads.filter(p=>p.id.includes('sliverCottage'))
  assert.ok(slivers.length>0,'Expected a real narrow-block cottage fixture')
  for(const p of slivers){
    assert.equal(p.kind,'hamlet');assert.equal(p.w,14.8);assert.equal(p.d,12.8)
    checkRoadMargin(root,p,1.25)
    for(const q of pads)if(q!==p)assert.ok(!overlaps(p,q),`Sliver cottage overlaps ${q.id}`)
    const full=render(p,false),proxy=render(p,true)
    assert.ok(full.levels.length>0&&full.collision.length>0&&proxy.meshes.length>0)
    assert.equal(proxy.collision.length,0);assert.equal(proxy.levels.length,0)
    const a=buildCompoundSpec(p),b=buildCompoundSpec(p)
    assert.deepEqual(a,b,'Sliver cottage seed is not deterministic')
  }
  console.log(`seed 22 county (-1,1): ${slivers.length} safe narrow-block cottage(s)`)
}
