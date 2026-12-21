import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {basketballHoop,schoolGate} from '../../src/world/districts/civic.js'
import {begin,finish} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitCivicCompound,largeCampusAdditions} from '../../src/world/v3/programs/civic.js'

const parent=child(child(world(731),'county',0),'district',0)
const render=(comp,spec,yaw,proxy)=>{
  begin({diagnostics:false})
  emitCivicCompound(0,0,comp,spec,yaw,proxy)
  return finish()
}
const triangles=x=>x.meshes.reduce((n,m)=>n+m.index.length/3,0)
const contains=(b,x,z)=>{
  const dx=x-b[0],dz=z-b[2],u=dx*b[6]-dz*b[7],v=dx*b[7]+dz*b[6]
  return Math.abs(u)<b[3]&&Math.abs(v)<b[5]&&b[1]-b[4]<1.7&&b[1]+b[4]>.2
}
// Intersect a ray with triangles of one exact tint, independent of material batching.
const rayTint=(built,origin,direction,color)=>{
  const tint=[(color>>16&255)/255,(color>>8&255)/255,(color&255)/255]
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const sub=(a,b)=>a.map((v,i)=>v-b[i])
  for(const m of built.meshes)for(let i=0;i<m.index.length;i+=3){
    const offsets=[0,1,2].map(k=>m.index[i+k]*16),d=m.data
    if(!tint.every((v,k)=>Math.abs(d[offsets[0]+8+k]-v)<1e-5))continue
    const [a,b,c]=offsets.map(k=>[d[k],d[k+1],d[k+2]])
    const e1=sub(b,a),e2=sub(c,a),h=cross(direction,e2),det=dot(e1,h)
    if(Math.abs(det)<1e-8)continue
    const t=sub(origin,a),u=dot(t,h)/det
    if(u< -1e-6||u>1+1e-6)continue
    const q=cross(t,e1),v=dot(direction,q)/det
    if(v< -1e-6||u+v>1+1e-6)continue
    if(dot(e2,q)/det>1e-5)return true
  }
  return false
}
const renderAsset=(fn,item,proxy)=>{begin({diagnostics:false});fn(item,proxy);return finish()}
const digestAsset=built=>{
  const h=createHash('sha256')
  for(const m of built.meshes){
    h.update(new Uint8Array(m.data.buffer,m.data.byteOffset,m.data.byteLength))
    h.update(new Uint8Array(m.index.buffer,m.index.byteOffset,m.index.byteLength))
  }
  h.update(JSON.stringify([built.collision,built.levels,built.lights]))
  return h.digest('hex')
}
// Frozen pre-upgrade defaults protect authored Dongfeng and the legacy generator.
const legacyHashes={
  hoop:['5d3890c390126f6a2000cbf10f5bb18bc7bf7656589ae44ab0370b54df983f62','5879ad6e94f6e69a92f6644f376c49c1cd4a46d51c61010343a966d858a98321'],
  gate:['757976c45e39b7f2b27c4bc837449db9a216538c3d57a25e30f6b7b547ab1ccc','c75236b4a94edbd2154a79a471d01e102dfd3f3116b530a8e90c88e64033166f'],
}
for(const proxy of [false,true]){
  for(const [name,asset] of [['hoop',basketballHoop],['gate',schoolGate]]){
    const original=renderAsset(asset,{},proxy),upgraded=renderAsset(asset,{v3:true},proxy)
    assert.equal(digestAsset(original),legacyHashes[name][+proxy],`${name} legacy geometry changed`)
    assert.deepEqual(upgraded.collision,original.collision,`${name} collision changed`)
    assert.deepEqual(upgraded.levels,original.levels,`${name} support changed`)
  }
  const hoop=renderAsset(basketballHoop,{v3:true},proxy),n=proxy?10:24
  assert.ok(!rayTint(hoop,[0,4,1.24],[0,-1,0],0xc9552c),'rim center must be hollow')
  const a=Math.PI/n
  assert.ok(rayTint(hoop,[.23*Math.cos(a)**2,4,1.24+.23*Math.sin(a)*Math.cos(a)],[0,-1,0],0xc9552c),'round rim is missing')
  assert.ok(!rayTint(hoop,[0,3.26,2],[0,0,-1],0xb53428),'backboard target must be open')
  assert.ok(rayTint(hoop,[0,3.47,2],[0,0,-1],0xb53428),'backboard target outline is missing')
  const gate=renderAsset(schoolGate,{v3:true},proxy),bars=proxy?5:9
  for(const side of [-1,1])for(let k=0;k<bars;k++){
    const x=side*(2.7+5.6*(k+.5)/bars)
    assert.ok(rayTint(gate,[x,1.62,1],[0,0,-1],0x414d47),`fence bar ${side}/${k} is missing`)
    if(k<bars-1){
      const gap=side*(2.7+5.6*(k+1)/bars)
      assert.ok(!rayTint(gate,[gap,1.62,1],[0,0,-1],0x414d47),`fence gap ${side}/${k} is filled`)
    }
  }
}

// Pre-upgrade proxy triangle counts; only large hospital/factory may add <=150 each.
const proxyBaseline={school:1686,hospital:750,factory:488}
// Frozen pre-detail full-school structural meshes, including every vertex,
// material and index at each cardinal yaw. New life belongs in detail LOD 1.
const schoolStructuralHashes=new Map([
  [0,'6a4bd81c635aac60664441b883488ff8b99d7e434043ad424f580defaf6a5744'],
  [Math.PI/2,'3dcb6b2466179b1c89750dc21e03423d2aceae1bc94b9b7fdcd9d17879bfa886'],
  [Math.PI,'86a8d9e385b0617d9e51788f22bea12fdf0a3acc96a7b69db47ea9c60c71fb99'],
  [-Math.PI/2,'33ebe95d3b76e4cdde43e3b2d06612ecc784d7f236ed8fd5c6c91d90b49cf599'],
])
function digestStructural(built){
  const h=createHash('sha256')
  for(const m of built.meshes.filter(m=>!m.detail)){
    h.update(new Uint8Array(m.data.buffer,m.data.byteOffset,m.data.byteLength))
    h.update(new Uint8Array(m.index.buffer,m.index.byteOffset,m.index.byteLength))
  }
  return h.digest('hex')
}
for(const kind of ['school','hospital','factory']){
  const comp={kind,large:true,w:62,d:46,padY:0,cohort:0,countyName:'东风',node:child(parent,'compound',kind,0)}
  const spec=buildCompoundSpec(comp,{collectTrace:true})
  assert.equal(spec.large,true)
  assert.ok(spec.campus.gate!==spec.campus.yard&&spec.campus.yard!==spec.campus.service)
  assert.ok(spec.trace.some(x=>x.includes('detail')),'semantic detail node must be traced')
  assert.equal(spec.entry.standZ,25.5)
  assert.deepEqual(buildCompoundSpec(comp,{collectTrace:true}),spec)
  const additions=largeCampusAdditions(kind)
  if(kind==='school')assert.equal(additions.length,0,'school sports grounds must stay untouched')
  else{
    const roles=kind==='hospital'
      ?['admission','emergency','gatehouse','pharmacy','bikeShed']
      :['repairWing','rawWarehouse','finishedWarehouse','gatehouse','dispatch','bikeShed']
    assert.deepEqual(additions.map(a=>a.role),roles,`${kind} support-building layout changed`)
    for(const a of additions){
      assert.ok(Math.abs(a.x)+a.w/2<=30&&a.z+a.d/2<=21.6&&a.z-a.d/2>=-21.6,`${kind} ${a.role} outside campus walls`)
      assert.ok(a.w>2&&a.d>2&&a.h>2,`${kind} ${a.role} has degenerate footprint`)
    }
    for(let i=0;i<additions.length;i++)for(let j=i+1;j<additions.length;j++){
      const a=additions[i],b=additions[j]
      assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2-1e-6||Math.abs(a.z-b.z)>=(a.d+b.d)/2-1e-6,
        `${kind} ${a.role} overlaps ${b.role}`)
    }
  }
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    const full=render(comp,spec,yaw,false),proxy=render(comp,spec,yaw,true)
    if(kind==='school'&&yaw===0)for(const [built,isProxy] of [[full,false],[proxy,true]]){
      assert.ok(!rayTint(built,[-12.8+1.24,4,5],[0,-1,0],0xc9552c),'campus must use hollow hoop')
      assert.ok(rayTint(built,[-12.8+1.24+.23,4,5],[0,-1,0],0xc9552c),'campus rim is missing')
      const firstBar=2.7+5.6*.5/(isProxy?5:9)
      assert.ok(rayTint(built,[firstBar,1.62,22.5],[0,0,-1],0x414d47),'campus gate must use distributed rails')
    }
    assert.ok(triangles(proxy)<1800,`${kind} proxy ${triangles(proxy)}`)
    assert.ok(triangles(proxy)<=proxyBaseline[kind]+(kind==='school'?0:150),
      `${kind} proxy ${triangles(proxy)} exceeds pre-upgrade ${proxyBaseline[kind]} + 150`)
    if(kind==='school'){
      assert.equal(triangles(proxy),proxyBaseline.school,'school proxy geometry must stay unchanged')
      assert.equal(digestStructural(full),schoolStructuralHashes.get(yaw),'school structural mesh changed')
      const detailTriangles=triangles({meshes:full.meshes.filter(m=>m.detail)})
      assert.ok(detailTriangles>=5646+50&&detailTriangles<=5646+1000,
        `school life detail is missing or excessive: ${detailTriangles} triangles`)
      if(yaw===0)assert.ok(rayTint({meshes:full.meshes.filter(m=>m.detail)},[-19.55,1,22.5],[0,0,-1],0x315451),
        'school campus gate notice must be visible on the wall')
    }
    assert.ok(triangles(full)<150000,`${kind} full ${triangles(full)}`)
    assert.equal(proxy.collision.length,0)
    assert.equal(proxy.levels.length,0)
    assert.equal(proxy.lights.length,0)
    assert.ok(full.levels.length>0&&full.collision.length>0)
    // Corners of the same structural wall appear in both LODs at every yaw.
    const hasVertex=(built,x,y,z)=>built.meshes.some(m=>{
      for(let i=0;i<m.data.length;i+=16)
        if(Math.abs(m.data[i]-x)<1e-4&&Math.abs(m.data[i+1]-y)<1e-4&&Math.abs(m.data[i+2]-z)<1e-4)return true
      return false
    })
    for(const [x,y,z] of [[30.125,0,-21.8],[30.475,2.2,21.8]]){
      const wx=Math.cos(yaw)*x+Math.sin(yaw)*z,wz=Math.cos(yaw)*z-Math.sin(yaw)*x
      assert.ok(hasVertex(full,wx,y,wz)&&hasVertex(proxy,wx,y,wz),`${kind} structural wall differs between LODs`)
    }
    const toWorld=(x,z)=>[Math.cos(yaw)*x+Math.sin(yaw)*z,Math.cos(yaw)*z-Math.sin(yaw)*x]
    for(const [x,z,blocked] of [[0,21.8,false],[15,21.8,true],[30.3,0,true],[0,-21.8,true]]){
      const [wx,wz]=toWorld(x,z)
      assert.equal(full.collision.some(b=>contains(b,wx,wz)),blocked,`${kind} wall at ${x},${z}`)
    }
    // Every new support building keeps an exact OBB collider and shared structural mass in both LODs.
    for(const a of additions){
      if(a.kind==='bikeShed')continue
      const [wx,wz]=toWorld(a.x,a.z)
      const cy=Math.cos(yaw),sy=Math.sin(yaw)
      const match=full.collision.find(b=>Math.abs(b[0]-wx)<1e-4&&Math.abs(b[2]-wz)<1e-4&&
        Math.abs(b[3]-a.w/2)<1e-4&&Math.abs(b[4]-a.h/2)<1e-4&&Math.abs(b[5]-a.d/2)<1e-4&&
        Math.abs(b[6]-cy)<1e-4&&Math.abs(b[7]-sy)<1e-4)
      assert.ok(match,`${kind} ${a.role} missing exact OBB collision at yaw ${yaw}`)
      assert.ok(contains(match,wx,wz),`${kind} ${a.role} collision does not cover its footprint`)
      for(const [lx,y,lz] of [[a.x-a.w/2,0,a.z-a.d/2],[a.x+a.w/2,a.h,a.z+a.d/2]]){
        const [vx,vz]=toWorld(lx,lz)
        assert.ok(hasVertex(full,vx,y,vz)&&hasVertex(proxy,vx,y,vz),
          `${kind} ${a.role} structural mass differs between LODs`)
      }
    }
    // Gates, central approach corridors and the factory loading yard stay walkable.
    const clear=[]
    if(kind==='hospital'){
      for(const z of [21.8,19,15,11,7,4])for(const x of [-2.5,0,2.5])clear.push([x,z,'approach'])
    }else if(kind==='factory'){
      for(const z of [21.8,19,15,11,7,4])for(const x of [-2.5,0,2.5])clear.push([x,z,'approach'])
      for(const x of [0,5,10,15])for(const z of [4,8,12,15])clear.push([x,z,'loading yard'])
      for(const x of [-27,-25])clear.push([x,3.8,'repair wing service passage'])
    }
    for(const [x,z,label] of clear){
      const [wx,wz]=toWorld(x,z)
      assert.ok(!full.collision.some(b=>contains(b,wx,wz)),`${kind} ${label} blocked at ${x},${z}`)
    }
    assert.deepEqual(render(comp,spec,yaw,true),proxy,'proxy output must be deterministic')
  }
  const small=buildCompoundSpec({...comp,large:false})
  assert.notEqual(small.entry.standZ,25.5)
  console.log(`${kind}: full ${triangles(render(comp,spec,0,false))}, proxy ${triangles(render(comp,spec,0,true))} triangles`)
}

{
  const comp={kind:'school',w:25.6,d:25,padY:0,cohort:0,countyName:'东风',node:child(parent,'compound','small-school',0)}
  const spec=buildCompoundSpec(comp)
  for(const proxy of [false,true]){
    const built=render(comp,spec,0,proxy)
    assert.ok(!rayTint(built,[-7.5+1.24,4,6.4],[0,-1,0],0xc9552c),'small school must use hollow hoop')
    assert.ok(rayTint(built,[-7.5+1.24+.23,4,6.4],[0,-1,0],0xc9552c),'small school rim is missing')
    const firstBar=2.7+5.6*.5/(proxy?5:9)
    assert.ok(rayTint(built,[firstBar,1.62,12.5],[0,0,-1],0x414d47),'small school gate must use distributed rails')
  }
}
