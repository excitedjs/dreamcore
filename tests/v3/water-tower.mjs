import assert from 'node:assert/strict'
import {begin,finish,local,seeded,stride} from '../../src/world/geometry.js'
import {waterTower} from '../../src/world/districts/water-tower.js'
import {world} from '../../src/world/v3/seed.js'
import {waterTowersInBounds,emitWaterTower,WATER_TOWER_CLEARANCE} from '../../src/world/v3/water-tower.js'
import {compoundsInBounds,padContains} from '../../src/world/v3/zoning.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {roadAt} from '../../src/world/v3/roads.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {settlementRank} from '../../src/world/v3/settlements.js'
import {compileV3Tile,V3WindowBuilder} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'

const size=2*WATER_TOWER_CLEARANCE
assert.equal(size,12)
const geometry=(tower,proxy,x=0,z=0,yaw=0)=>{
  begin();emitWaterTower(tower,x,z,yaw,proxy);return finish()
}
let seen=0
for(const seed of [0,42,731,1998,2025]){
  const root=world(seed), all=waterTowersInBounds(root,-550,550,-550,550)
  const tower=all.find(t=>t.k===0&&t.j===0)
  assert.ok(tower,`seed ${seed}: home county has no tower`)
  assert.equal(settlementRank(root,tower.k,tower.j),'county')
  assert.deepEqual(waterTowersInBounds(world(seed),tower.u,tower.u,tower.v,tower.v).find(t=>t.id===tower.id),tower)
  assert.equal(waterTowersInBounds(root,tower.u+1,tower.u+10,tower.v+1,tower.v+10).some(t=>t.id===tower.id),false)
  const pads=compoundsInBounds(root,tower.u-65,tower.u+65,tower.v-65,tower.v+65)
  const vicinity=compoundsInBounds(root,tower.u-220,tower.u+220,tower.v-220,tower.v+220)
  assert.ok(vicinity.some(p=>p.kind==='factory'&&p.large&&Math.hypot(p.su-tower.u,p.sv-tower.v)<=181))
  for(const du of [-6,-3,0,3,6])for(const dv of [-6,-3,0,3,6]){
    const u=tower.u+du,v=tower.v+dv
    assert.ok(pads.every(p=>!padContains(p,u,v)),`seed ${seed}: overlaps a compound`)
    const rd=roadAt(root,u,v)
    assert.ok(rd.kind==='none'||rd.dist>=rd.halfW+1.8,`seed ${seed}: road or sidewalk overlaps the tower lot`)
    const h=heightAt(root,u,v)
    assert.ok(!h.wet&&h.bedY>=h.floodY+.55,`seed ${seed}: wet tower lot`)
    if(Math.abs(du)<=3&&Math.abs(dv)<=3)assert.ok(Math.abs(h.bedY-tower.y)<.4,`seed ${seed}: ungrounded tower`)
  }
  // One half-open display tile owns the exact same surveyed tower.
  const frame=createSurvey(seed,root).frame
  const [x,z]=frame.pointToDisplay(toQ(tower.u),toQ(tower.v))
  const [i,j]=frame.tileOfDisplay(x,z),b=frame.tileBoundsDisplay(i,j)
  assert.ok(x>=b.x0&&x<b.x1&&z>=b.z0&&z<b.z1)
  const [lx,lz]=frame.toTileLocalM(x,z,i,j)
  const yaw=tower.yaw+frame.turn*Math.PI/2
  const full=geometry(tower,false,lx,lz,yaw)
  begin();seeded(tower.seed,()=>local(lx,tower.y,lz,yaw,()=>waterTower({seed:tower.seed},false)));const authored=finish()
  assert.deepEqual(full.meshes,authored.meshes,'full geometry must remain the authored asset')
  assert.deepEqual(full.collision,authored.collision)
  assert.equal(full.collision.length,4)
  const proxy=geometry(tower,true,lx,lz,yaw)
  assert.equal(proxy.collision.length,0)
  assert.ok(proxy.meshes.reduce((n,m)=>n+m.index.length/3,0)<=160)
  assert.ok(full.meshes.reduce((n,m)=>n+m.index.length/3,0)<2500)
  for(const built of [full,proxy]){
    let low=Infinity,high=-Infinity,radius=0
    for(const mesh of built.meshes)for(let n=0;n<mesh.data.length;n+=stride){
      const x=mesh.data[n]-lx,y=mesh.data[n+1]-tower.y,z=mesh.data[n+2]-lz
      low=Math.min(low,y);high=Math.max(high,y);radius=Math.max(radius,Math.hypot(x,z))
    }
    assert.ok(low>=-.01&&high>=23.6&&high<=23.8,`seed ${seed}: bad vertical silhouette`)
    assert.ok(radius<4,`seed ${seed}: tower escapes its reservation`)
  }
  assert.equal(fromQ(x),fromQ(frame.fromTileLocalM(lx,lz,i,j)[0]))
  if(seed===0||seed===731){
    const survey=createSurvey(seed,root)
    const compiled=compileV3Tile(survey,i,j,true), distant=compileV3Tile(survey,i,j,false)
    assert.equal(distant.collision.length,0,'proxy tile must have no collisions')
    assert.ok(distant.tile.meshes.reduce((n,m)=>n+m.index.length/3,0)<=3500,'proxy tile triangle budget')
    assert.ok(compiled.tile.meshes.reduce((n,m)=>n+m.index.length/3,0)<=250000,'full tile triangle budget')
    const support=createSupportSampler(compiled.tile.support)
    for(const pier of full.collision){
      const ground=support(pier[0],pier[2])
      assert.ok(Number.isFinite(ground)&&ground-tower.y>=-.15&&ground-tower.y<.40,`seed ${seed}: pier is floating or buried`)
      const match=compiled.collision.filter(c=>c.length===pier.length&&c.every((v,n)=>Math.abs(v-pier[n])<1e-6))
      assert.equal(match.length,1,`seed ${seed}: authored pier missing or duplicated in tile`)
    }
  }
  seen++
}
// The owner is just outside the full ring, but its pier footprint reaches
// into it. Proxy geometry has no solids; the window must inject exact solids.
{
  const root=world(0),survey=createSurvey(0,root)
  const tower=waterTowersInBounds(root,-550,550,-550,550).find(t=>t.k===0&&t.j===0)
  const [x,z]=survey.frame.pointToDisplay(toQ(tower.u),toQ(tower.v))
  const [i,j]=survey.frame.tileOfDisplay(x,z),a=i,b=j+3
  const wx=fromQ(x)-a*36,wz=fromQ(z)-b*36
  assert.ok(Math.abs(wz)>72&&Math.abs(wz)<72+tower.radius,'fixture needs a proxy-owned overhang')
  const expected=geometry(tower,false,wx,wz,tower.yaw+survey.frame.turn*Math.PI/2).collision
  const message=new V3WindowBuilder(0).build(a,b,[],{needRays:false}).message
  for(const pier of expected){
    const matches=message.collision.filter(c=>c.length===pier.length&&c.every((v,n)=>Math.abs(v-pier[n])<1e-6))
    assert.equal(matches.length,1,'proxy-owned tower pier must be present exactly once in the full-ring halo')
  }
}
console.log(`water tower: ${seen} seeds; deterministic industrial sites, road/pad/ground clearance, tile ownership and proxy halo passed`)
