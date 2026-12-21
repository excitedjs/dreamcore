import assert from 'node:assert/strict'
import {begin,finish,FX} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {roadAt,roadRibbonsInBounds,finishedHeightAt} from '../../src/world/v3/roads.js'
import {compoundsInBounds,padContains} from '../../src/world/v3/zoning.js'
import {emitUrbanStreetlife,emitOrganicTree} from '../../src/world/v3/streetlife.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts} from '../../src/world/v3/programs/commerce.js'
import {shopLayout,thresholdDepth} from '../../src/world/districts/highstreet.js'

const bytes=b=>b.meshes.reduce((n,m)=>n+m.data.byteLength+m.index.byteLength,0)
const axes=new Set(),types=new Set()
let peak=0,scenes=0
const grounded=new Set()
for(const seed of [42,2025]){
  const root=world(seed),survey=createSurvey(seed,root)
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
    const bounds=survey.frame.tileBoundsDisplay(i,j)
    const corners=[[bounds.x0,bounds.z0],[bounds.x0,bounds.z1],[bounds.x1,bounds.z0],[bounds.x1,bounds.z1]]
      .map(p=>survey.frame.pointToSurvey(...p).map(fromQ))
    const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1])
    const u0=Math.min(...us),u1=Math.max(...us),v0=Math.min(...vs),v1=Math.max(...vs)
    const ribbons=roadRibbonsInBounds(root,u0-8,u1+8,v0-8,v1+8).ribbons
    const compounds=compoundsInBounds(root,u0-22,u1+22,v0-22,v1+22)
    const build=(full,enabled,found=[],sampleSurface)=>{
      begin();emitUrbanStreetlife(survey,bounds,ribbons,full,compounds,{curbLife:enabled,sampleSurface,onCurbLife:x=>found.push(x)});return finish()
    }
    const found=[],withLife=build(true,true,found)
    if(!found.length)continue
    assert.equal(found.length,1,'more than one new scene in a tile')
    const scene=found[0],without=build(true,false)
    axes.add(scene.axis);types.add(scene.type);scenes++
    assert.deepEqual(withLife.collision,without.collision,'curb life added or moved collision')
    assert.deepEqual(withLife.levels,without.levels,'curb life altered ground support')
    assert.deepEqual(withLife.lights,without.lights,'curb life altered lighting')
    const extra=bytes(withLife)-bytes(without)
    peak=Math.max(peak,extra)
    assert.ok(extra>0&&extra<=.35*1024*1024,`curb life adds ${extra} bytes`)
    const again=[],repeat=build(true,true,again)
    assert.deepEqual(again,found,'curb life placement is not deterministic')
    assert.equal(bytes(repeat),bytes(withLife),'curb life geometry is not deterministic')
    const proxyScenes=[],proxy=build(false,true,proxyScenes),proxyBase=build(false,false)
    assert.deepEqual(proxyScenes,[],'curb life emitted in proxy')
    assert.equal(bytes(proxy),bytes(proxyBase),'curb life added proxy geometry')
    assert.equal(scene.positions.length,scene.type==='bikes'?2:1)
    if(!grounded.has(scene.type)){
      const planted=[],slope=(x,z)=>10+.02*x+.01*z,mesh=build(true,true,planted,slope)
      const item=planted.find(x=>x.type===scene.type)
      assert.ok(item,`missing sampled ${scene.type} fixture`)
      for(const p of item.positions){
        const offsets=item.type==='bikes'?[-.55,.55]:[-1.74,1.74],c=Math.cos(p.yaw),s=Math.sin(p.yaw)
        for(let n=0;n<2;n++){
          const x=p.lx+c*offsets[n],z=p.lz-s*offsets[n]
          assert.ok(Math.abs(p.feet[n]-slope(x,z))<.001,`${item.type} sampled the wrong surface`)
          if(item.type==='bikes'){
            let bottom=Infinity
            for(const m of mesh.meshes)for(let q=0;q<m.data.length;q+=16){
              const d=m.data
              if(Math.abs(d[q+8]-41/255)>1e-5||Math.abs(d[q+9]-44/255)>1e-5||Math.abs(d[q+10]-41/255)>1e-5)continue
              if(Math.hypot(d[q]-x,d[q+2]-z)<.08)bottom=Math.min(bottom,d[q+1])
            }
            assert.ok(Math.abs(bottom-p.feet[n])<.012,`tire is not touching the sampled paver: ${bottom-p.feet[n]}`)
          }
        }
      }
      const missing=[];build(true,true,missing,()=>null)
      assert.equal(missing.length,0,'unsupported curb life was emitted')
      grounded.add(scene.type)
    }
    for(const p of scene.positions){
      const rd=roadAt(root,p.u,p.v)
      assert.equal(rd.id,scene.roadId,'curb scene left its street')
      assert.ok(rd.dist>=rd.halfW+.9,'curb scene entered carriageway')
      assert.ok(compounds.every(c=>!padContains(c,p.u,p.v,.25)),'curb scene overlaps a compound')
      for(const c of compounds){
        if(c.kind==='infill'||c.court&&!c.court.gate)continue
        const du=p.u-c.su,dv=p.v-c.sv,along=du*c.faceV-dv*c.faceU,forward=du*c.faceU+dv*c.faceV
        assert.ok(!(Math.abs(along)<5.2&&Math.abs(forward-(c.d*.5+4.2))<6.8),'curb scene obstructs a gate')
      }
    }
  }
}
assert.ok(scenes>=4,'curb-life fixtures are vacuous')
for(const axis of ['ew','back','cross'])assert.ok(axes.has(axis),`no ${axis} curb scene`)
for(const type of ['bikes','notice'])assert.ok(types.has(type),`no ${type} scene`)
for(const type of ['bikes','notice'])assert.ok(grounded.has(type),`no sampled ${type} scene`)
// The full-size authored shelter must really occur, stand clear of entrances
// and remain wholly owned by one streamed tile, including collision.
for(const seed of [42,2025,731]){
  const root=world(seed),survey=createSurvey(seed,root)
  let checked=0
  for(let i=-8;i<=8&&!checked;i++)for(let j=-8;j<=8&&!checked;j++){
    const b=survey.frame.tileBoundsDisplay(i,j)
    const corners=[[b.x0,b.z0],[b.x0,b.z1],[b.x1,b.z0],[b.x1,b.z1]].map(p=>survey.frame.pointToSurvey(...p).map(fromQ))
    const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1])
    const u0=Math.min(...us),u1=Math.max(...us),v0=Math.min(...vs),v1=Math.max(...vs)
    const ribbons=roadRibbonsInBounds(root,u0-8,u1+8,v0-8,v1+8).ribbons
    if(!ribbons.some(r=>r.axis==='ew'))continue
    const compounds=compoundsInBounds(root,u0-22,u1+22,v0-22,v1+22)
    begin();const stops=emitUrbanStreetlife(survey,b,ribbons,true,compounds,{curbLife:false});const built=finish()
    for(const stop of stops){
      checked++
      const nx=-stop.tz,nv=stop.tx
      let min=Infinity,max=-Infinity
      for(const x of [-stop.along,-2.24,-1.12,0,1.12,2.24,stop.along])for(const z of [-stop.across,0,stop.across]){
        const u=stop.u+stop.tx*x+nx*z,v=stop.v+stop.tz*x+nv*z
        const [dx,dz]=survey.frame.pointToDisplay(toQ(u),toQ(v)),rd=roadAt(root,u,v),h=finishedHeightAt(root,u,v)
        assert.ok(dx>=b.x0&&dx<b.x1&&dz>=b.z0&&dz<b.z1,'bus stop spans streamed tiles')
        assert.ok(rd.kind==='none'||rd.dist>=rd.halfW+1.5,'bus stop blocks road or sidewalk')
        assert.ok(compounds.every(c=>!padContains(c,u,v)),'bus stop enters compound')
        for(const c of compounds){
          if(c.kind==='infill'||c.court&&!c.court.gate)continue
          const du=u-c.su,dv=v-c.sv,along=du*c.faceV-dv*c.faceU,forward=du*c.faceU+dv*c.faceV
          assert.ok(!(Math.abs(along)<5.2&&Math.abs(forward-(c.d*.5+4.2))<6.8),'bus stop blocks a gate')
          if(c.kind==='commerce'&&c.node){
            for(const {sh,sx,sz,syaw} of commerceShopLayouts(c,buildCompoundSpec(c)).layouts){
              const {centre,door}=shopLayout({...sh,family:sh.family%5}),dx=along-sx,dz=forward-sz
              const x=Math.cos(syaw)*dx-Math.sin(syaw)*dz,z=Math.sin(syaw)*dx+Math.cos(syaw)*dz
              assert.ok(!(Math.abs(x-centre)<door/2+.46&&z>thresholdDepth&&z<thresholdDepth+8),'bus stop blocks a shop doorway')
            }
          }
        }
        min=Math.min(min,h);max=Math.max(max,h)
      }
      assert.ok(max-min<=.25,'bus stop is not grounded')
      const [dx,dz]=survey.frame.pointToDisplay(toQ(stop.u),toQ(stop.v))
      const canopy=built.collision.find(c=>Math.abs(c[3]-3.32)<.001&&Math.abs(c[4]-.07)<.001&&Math.hypot(c[0]-fromQ(dx-b.cx),c[2]-fromQ(dz-b.cz))<.01)
      assert.ok(canopy,'bus shelter lacks its authored collision')
      for(const x of [-canopy[3],canopy[3]])for(const z of [-canopy[5],canopy[5]]){
        const qx=toQ(canopy[0]+canopy[6]*x+canopy[7]*z)+b.cx,qz=toQ(canopy[2]-canopy[7]*x+canopy[6]*z)+b.cz
        assert.ok(qx>=b.x0&&qx<b.x1&&qz>=b.z0&&qz<b.z1,'bus collision spans streamed tiles')
      }
    }
  }
  assert.ok(checked,`seed ${seed}: no bus stop in town`)
}
// Both the city and yard paths use seeded authored wood with compact, genuine
// three-dimensional leaves; only the near tree receives the new scaffold.
{
  const make=(seed,full,urban)=>{
    begin();emitOrganicTree(0,0,0,seed,full,{whitewash:urban,species:'plane',urban});return finish()
  }
  const city=make(111,true,true),other=make(222,true,true),yard=make(111,true,false),proxy=make(111,false,true)
  assert.ok(city.rayWood.length&&yard.rayWood.length,'authored trunk missing in city or yard')
  assert.notDeepEqual(city.rayWood,other.rayWood,'authored trunks do not vary by seed')
  assert.equal(proxy.rayWood.length,0,'proxy tree unexpectedly gained authored wood')
  assert.equal(city.collision.length,1,'city trunk collision changed')
  let leaves=0,leafFaces=0,maxLength=0
  for(const m of city.meshes){
    const d=m.data
    for(let p=0;p<d.length;p+=16)if(d[p+12]===FX.leaf)leafFaces++
    if(d[12]!==FX.foliage)continue
    for(let p=0;p+9*16<=d.length;p+=9*16){
      const length=Math.hypot(d[p+32]-d[p],d[p+33]-d[p+1],d[p+34]-d[p+2])
      maxLength=Math.max(maxLength,length);leaves++
      assert.ok(d[p+1]>=2.6&&d[p+33]>=2.6,'tree leaves obstruct pedestrian headroom')
    }
  }
  assert.ok(leaves>=300&&leafFaces>=2000,'near tree crown is too sparse')
  assert.ok(maxLength<.5,`tree leaves are oversized: ${maxLength}`)
}
console.log(`v3 curb life PASS — ${scenes} scenes, extra peak ${Math.ceil(peak/1024)} KiB`)
