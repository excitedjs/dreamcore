// Infill assets must fit their allocated pad at both LODs and every yaw.
import assert from 'node:assert/strict'
import {begin,finish,M,FX} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {nextCounty} from '../../src/world/v3/settlements.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitInfill} from '../../src/world/v3/programs/infill.js'

const root=world(5435)
const render=(comp,yaw,proxy,lx=7.3,lz=-12.8)=>{
  begin({diagnostics:false})
  emitInfill(lx,lz,comp,{},yaw,proxy)
  return finish()
}
const tris=b=>b.meshes.reduce((n,m)=>n+m.index.length/3,0)
const localPoint=(x,z,lx,lz,yaw)=>{
  const c=Math.cos(yaw),s=Math.sin(yaw),dx=x-lx,dz=z-lz
  return [c*dx-s*dz,s*dx+c*dz]
}
const contains=(b,x,y,z,r=0)=>{
  const dx=x-b[0],dz=z-b[2],u=dx*b[6]-dz*b[7],v=dx*b[7]+dz*b[6]
  return Math.abs(u)<b[3]+r&&Math.abs(v)<b[5]+r&&Math.abs(y-b[1])<b[4]
}
const supports=(b,x,y,z)=>{
  const dx=x-b[0],dz=z-b[2],u=dx*b[5]-dz*b[6],v=dx*b[6]+dz*b[5]
  return Math.abs(u)<=b[3]+1e-5&&Math.abs(v)<=b[4]+1e-5&&Math.abs(b[1]-y)<1e-5
}
const worldPoint=(x,z,lx,lz,yaw)=>[lx+Math.cos(yaw)*x+Math.sin(yaw)*z,lz+Math.cos(yaw)*z-Math.sin(yaw)*x]
let fullPeak=0,proxyPeak=0,cases=0,printed=0
for(const use of ['shop','home','shed'])for(const w of [4.4,8.2,17])for(const d of [3.6,6.1,10.5])
  for(const floors of [1,2,3])for(const yaw of [0,Math.PI/2,Math.PI,-.73])for(let seed=0;seed<4;seed++){
    const node=child(root,'compound',use,seed),buildingNode=child(node,'building',0)
    const comp={kind:'infill',use,w,d,floors,node,buildingNode,padY:4.7}
    const lx=7.3,lz=-12.8,full=render(comp,yaw,false,lx,lz),far=render(comp,yaw,true,lx,lz)
    cases++
    assert.equal(full.collision.length,1,`${use} closed building collider`)
    assert.equal(far.collision.length,0,`${use} proxy must not add collider`)
    assert.equal(far.levels.length,0,`${use} proxy must not add ground`)
    assert.equal(far.lights.length,0,`${use} proxy must not add lights`)
    const body=full.collision[0],bw=w-.20,bd=d-.58,bz=-.21,h=3+(floors-1)*2.8
    assert.ok(Math.abs(body[3]*2-bw)<1e-8&&Math.abs(body[4]*2-h)<1e-8&&Math.abs(body[5]*2-bd)<1e-8,`${use} collider dimensions`)
    const [bx,bzActual]=localPoint(body[0],body[2],lx,lz,yaw)
    assert.ok(Math.abs(bx)<1e-8&&Math.abs(bzActual-bz)<1e-8&&Math.abs(body[1]-(comp.padY+h*.5))<1e-8,`${use} collider transform`)
    const inside=worldPoint(0,bz,lx,lz,yaw)
    assert.ok(contains(body,inside[0],comp.padY+1,inside[1]),`${use} interior not closed`)
    const front=d*.5-.5,stand=worldPoint(0,d*.5-.08,lx,lz,yaw)
    assert.ok(!contains(body,stand[0],comp.padY+1,stand[1],.26),`${use} front stand blocked`)
    assert.ok(full.levels.some(b=>supports(b,stand[0],comp.padY,stand[1])),`${use} front lacks support`)
    let nearSigns=0,farSigns=0
    for(const [built,isProxy] of [[full,false],[far,true]]){
      let roof=0,foundationBottom=0
      const laneFaces=new Set()
      for(const mesh of built.meshes){
        const data=mesh.data
        for(let i=0;i<data.length;i+=16){
          const [x,z]=localPoint(data[i],data[i+2],lx,lz,yaw)
          assert.ok(Math.abs(x)<=w*.5+2e-5&&Math.abs(z)<=d*.5+2e-5,`${use} geometry outside ${w}x${d} pad at ${x},${z}`)
          if(Math.round(data[i+11])===M.plain){
            if(z<bz-bd*.5-.02)laneFaces.add('rear')
            if(Math.abs(x)>bw*.5+.02)laneFaces.add(Math.sign(x))
          }
          if(Math.round(data[i+11])===M.roof&&data[i+1]>=comp.padY+h-.001)roof++
          if(Math.round(data[i+11])===M.stone&&Math.abs(data[i+1]-(comp.padY-1.2))<1e-5)foundationBottom++
          if(Math.round(data[i+11])===M.print&&Math.abs(z-(front+.018))<1e-4&&data[i+1]>comp.padY+2.3&&data[i+1]<comp.padY+3){
            if(isProxy)farSigns++;else nearSigns++
          }
        }
      }
      assert.ok(roof>0,`${use} missing roof in ${isProxy?'proxy':'full'}`)
      assert.equal(laneFaces.size,3,`${use} missing rear or side opening`)
      assert.ok(foundationBottom>=4,`${use} foundation does not reach 1.2 m below pad`)
      for(const x of [-bw*.5,bw*.5])for(const z of [bz-bd*.5,bz+bd*.5])for(const y of [0,h]){
        const has=built.meshes.some(m=>{for(let i=0;i<m.data.length;i+=16){
          const [vx,vz]=localPoint(m.data[i],m.data[i+2],lx,lz,yaw)
          if(Math.abs(vx-x)<1e-4&&Math.abs(vz-z)<1e-4&&Math.abs(m.data[i+1]-(comp.padY+y))<1e-4&&Math.round(m.data[i+12])===FX.wall)return true
        }return false})
        assert.ok(has,`${use} ${isProxy?'proxy':'full'} body corner missing`)
      }
      const t=tris(built)
      if(isProxy){proxyPeak=Math.max(proxyPeak,t);assert.ok(t<=42,`${use} proxy ${t} triangles`)}
      else{fullPeak=Math.max(fullPeak,t);assert.ok(t<5000,`${use} full ${t} triangles`)}
    }
    if(use==='shop'){assert.ok(nearSigns>=4&&farSigns>=4,'shop must keep its sign in both LODs');printed++}
  }
// Seeded details remain stable and show real diversity, including if the
// building-level node is unavailable and its parent compound supplies the seed.
for(const use of ['shop','home','shed']){
  const signatures=new Set()
  for(let seed=0;seed<16;seed++){
    const node=child(world(seed),'compound',use,0),comp={kind:'infill',use,w:7.2,d:5.4,floors:2,node,padY:0}
    const a=render(comp,0,false),b=render(comp,0,false)
    assert.deepEqual(a,b,`${use} infill not deterministic`)
    let wall='',roof=-Infinity,sign=''
    for(const m of a.meshes)for(let i=0;i<m.data.length;i+=16){
      if(!wall&&Math.round(m.data[i+12])===FX.wall)wall=[m.data[i+8],m.data[i+9],m.data[i+10],m.data[i+11]].join(',')
      if(Math.round(m.data[i+11])===M.roof)roof=Math.max(roof,m.data[i+1])
      if(!sign&&Math.round(m.data[i+11])===M.print)sign=[m.data[i+6],m.data[i+7]].join(',')
    }
    signatures.add(`${wall}/${roof}/${sign}`)
  }
  assert.ok(signatures.size>=5,`${use} seeded façades lack variety`)
}
assert.ok(printed>0)
console.log(`infill passed ${cases} rotated cases; full peak ${fullPeak}, proxy peak ${proxyPeak} triangles`)

// Exercise every actual placed infill in four home towns and a neighbouring
// county; the generator's floats, seeds, use and yaw are the test inputs.
const placedUses=new Set(),placedFloors=new Set()
let placed=0,placedSlanted=0,placedProxyPeak=0,placedFullPeak=0
for(const [seed,neighbour] of [[0,false],[42,false],[731,false],[5435,false],[5435,true]]){
  const r=world(seed),k=neighbour?nextCounty(r,0,0,1):0,c=countyPlan(r,k,0)
  const lots=compoundsInBounds(r,c.seatU-500,c.seatU+400,c.seatV-550,c.seatV+500)
    .filter(p=>p.kind==='infill'&&p.id.startsWith(`${c.id}/`))
  assert.ok(lots.length>=10,`Seed ${seed}, county ${k} lacks placed infill`)
  for(const p of lots){
    const spec=buildCompoundSpec(p),yaw=Math.atan2(p.faceU,p.faceV)
    begin({diagnostics:false});emitInfill(0,0,p,spec,yaw,false);const full=finish()
    begin({diagnostics:false});emitInfill(0,0,p,spec,yaw,true);const far=finish()
    const nearTris=tris(full),farTris=tris(far)
    placed++;placedUses.add(p.use);placedFloors.add(p.floors)
    if(Math.abs(p.faceU)>1e-4&&Math.abs(p.faceV)>1e-4)placedSlanted++
    placedProxyPeak=Math.max(placedProxyPeak,farTris);placedFullPeak=Math.max(placedFullPeak,nearTris)
    assert.ok(farTris<=42,`Placed ${p.id} proxy exceeded budget: ${farTris}`)
    assert.equal(far.collision.length,0);assert.equal(far.levels.length,0)
    assert.equal(full.collision.length,1,`Placed ${p.id} needs one closed collider`)
    const [x,z]=worldPoint(spec.entry.standX,spec.entry.standZ,0,0,yaw)
    assert.ok(!contains(full.collision[0],x,p.padY+1,z,.26),`Placed ${p.id} stand blocked`)
    assert.ok(full.levels.some(b=>supports(b,x,p.padY,z)),`Placed ${p.id} stand lacks pad support`)
    for(const mesh of [...full.meshes,...far.meshes])for(let i=0;i<mesh.data.length;i+=16){
      const [u,v]=localPoint(mesh.data[i],mesh.data[i+2],0,0,yaw)
      assert.ok(Math.abs(u)<=p.w*.5+2e-5&&Math.abs(v)<=p.d*.5+2e-5,`Placed ${p.id} geometry crosses pad`)
    }
  }
}
assert.deepEqual([...placedUses].sort(),['home','shed','shop'])
assert.deepEqual([...placedFloors].sort(),[1,2,3])
assert.ok(placedSlanted>0,'Expected non-cardinal real infill placements')
console.log(`placed infill passed ${placed} lots (${placedSlanted} slanted); full peak ${placedFullPeak}, proxy peak ${placedProxyPeak} triangles`)
