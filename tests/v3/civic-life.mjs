// Compare civic life with the frozen pre-detail v3 emitter. The snapshots
// below were generated from /tmp/freevalley/pre-detail at seed 731. Proxy,
// physics, byte and non-tree structural baselines are frozen there. Tree
// meshes are subtracted from the three tree-bearing structural comparisons,
// so ongoing foliage work does not require updating a building snapshot.
// Domestic washing is intentionally raised from below ground in full LOD.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {begin,finish,FX} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitCivicCompound} from '../../src/world/v3/programs/civic.js'
import {emitOrganicTree} from '../../src/world/v3/streetlife.js'

// name, kind, w, d, large, full bytes, proxy hash, physics hash, base hash
const cases=[
  ['schoolLarge','school',62,46,true,2069184,'05e0f9ba0e5389d0904b9a01a51c5a0c9b56e9ea7a65e13054f6981b5133c2cc','e080061f0084cf6f1b4818de9eb3f8a02c704a1a7a7a779e01851d0cd61ab0b3','6a4bd81c635aac60664441b883488ff8b99d7e434043ad424f580defaf6a5744'],
  ['schoolSmall','school',25.6,25,false,3573848,'97c0f3a53e6793169284d1fbb5773d35b0ba01f563c120674b161176a66a2cd5','bbf7b2091357e4e9e87f917109cc1194e58bd91b0048dffa4ec39970228efa8b','578550380ad57e2347975cadaf5d07c386ced122b1d9cebb19c26cecf1ec40cd'],
  ['hospitalLarge','hospital',62,46,true,3111856,'bfdc50e7c1943b2b2b89154fa36ece54507b797e7bb5bb69ff5eb030635e9dab','213e7f594513490981b0ae9990f3af0a825f63da4f54a2981ba76d4b094e5642','2ddde104f397d161fd5cecb505ffcfb052a41e20f8a594333d254c883c3921d0'],
  ['clinic','hospital',23.4,17.2,false,2103800,'a446736d7ca9ea05ab319f358e7c1a9898892f1e8162ebabafd25064fcb99368','c0512e371e4a08eb8365de78bf1d0f61ff53c462417bfcf0fd9ec70f93c3f5ce','81410aa983b80c154a45c826dce6735caad29529f4532c23f724685e24c5ee2e'],
  ['factoryLarge','factory',62,46,true,1789108,'9df04a5ef86860d1e500b1640d6ba34ac0307a6839d99a3ad3b7163533a241f6','a65cb824f5b787b46499d089c49d60547fde78127a315378295a104aac1a13c9','820e479e3a78e0bdc9f10a7e77b1b90d13fc189e5d1d7414dbab31b160f5f507'],
  ['factorySmall','factory',23.6,18.8,false,1620632,'43841c448ac42239d1bdd804ea0ca8c8bb92b47a48170659221513601b8fe165','39e4bd065f0250434e39fdc847ca92884544cb96171192f0482db29f2e06efee','946b1c718635981a9008438f41d237bf1ad46791cf8fba39c327e6035c5908a2'],
  ['cinema','cinema',24,22.4,false,2609744,'3c51cbef0758af6bf50f17255555a89cc0508a4243e921984f10d6a6b81c2811','5aee3ca61c0e452dc9e97457aea80f0c302a203830602f49a86e06991b3a5ce0','e25eb0d221e21bd94d8b0db5f117b5a7d5cb29af4793a29f23e5d431a45d1684'],
  ['oldLane','hamlet',19.8,13.4,false,1734408,'0fc0e6410dbfa84eb9cb14a5e34635582c076b889af4ecdbabd46883d1ad3774','b39c90ceb783e95ab9655dabdc6a3f0067a2d034e72c77fe6bf7e19f7bba5687',null],
  ['village','hamlet',14.8,12.8,false,1433512,'bfb1b382ef3a2930faa495670205a63025e480f2f9f5f9303d641e6ea1e8be1d','54a002539b77adb2c00af9ef69b6da8db7b3f1a8d8c517b95e4852d85560283b',null],
]
// The original whole-proxy hashes above were verified against the archived
// 5cf215d checkout before subtracting each tree's exact triangle multiset.
// These independently frozen non-tree hashes protect every remaining proxy
// vertex/index attribute; new whole hashes separately freeze the new trees.
const proxyTrees={
  schoolSmall:['145e797e8eb9713d990e3289375b839a61f84a82e5fa4954c312c658f2e993cc','13598bc6ef6f027504461db214ae69ccb964952b37968384c462f6ecd1d96d29',96,984],
  hospitalLarge:['229eea7a53b0ca2ad8f6571b855b8ceeedd8d343155ff7339dff8e9a506878ee','bd5193222224746129431be9e6895da1a88e16af11f746677557d1da28f07134',96,666],
  clinic:['9083eaa79d85ac9f3882765752f703d8d95cd6f06133955d834a1e4d162ee6c0','cc59d7696a20f86e0e18ec483db69066ff37993acf026c0808eafeace764429a',48,300],
  oldLane:['c5e429f931fe73f9b7b29f2680b65c08c9bdbf8f0bab1b92412315abe1b033f0','9893a6113544da51db9ec96abf60300e3a390ee52b12837621d8c29cacab8816',48,86],
  village:['1154fb63b06155f9991e7047ace9acc2c9972ccbc4c58f75b17eeb04d7df935b','bafb065aa85aa6ab52d682a6a97b070ca8c66d617bf3e4da9ec85adb870fe99e',48,56],
}
const parent=child(child(world(731),'county',0),'district',0)
const render=(comp,spec,yaw,proxy)=>{begin({diagnostics:false});emitCivicCompound(0,0,comp,spec,yaw,proxy);return finish()}
const meshHash=meshes=>{
  const h=createHash('sha256')
  for(const m of meshes){
    h.update(new Uint8Array(m.data.buffer,m.data.byteOffset,m.data.byteLength))
    h.update(new Uint8Array(m.index.buffer,m.index.byteOffset,m.index.byteLength))
  }
  return h.digest('hex')
}
// Batches mix tree and building triangles, so filtering by mesh or material
// would also discard architecture. Remove the actual tree triangles as a
// multiset, including every vertex attribute, then hash the remaining faces.
// This also verifies that each expected tree really occurs at its site.
function structuralWithoutTrees(name,spec,meshes,proxy=false){
  begin({diagnostics:false})
  if(name==='schoolSmall'){
    emitOrganicTree(-10.4,0,1.8,spec.yardSeed^0x81,!proxy,{species:'plane',height:8.2})
    emitOrganicTree(10.4,0,1.8,spec.yardSeed^0x82,!proxy,{species:'camphor',height:7.8})
  }else if(name==='hospitalLarge'){
    for(const x of [-14.5,14.5])emitOrganicTree(x,0,11,spec.campus.yard^(x+20),!proxy,{species:'camphor',height:6.5})
  }else if(name==='clinic'){
    emitOrganicTree(8.6,0,5.2,spec.seed^0x88,!proxy,{species:'camphor',height:7.4})
  }else if(proxy&&(name==='oldLane'||name==='village')){
    emitOrganicTree(name==='oldLane'?7.6:-5.4,0,name==='oldLane'?3.8:3.6,spec.yardSeed^0x88,false,{species:'willow',height:7.4})
  }else return null
  const trees=finish().meshes
  const faces=source=>{
    const result=[]
    for(const m of source.filter(m=>!m.detail))for(let i=0;i<m.index.length;i+=3){
      const face=Buffer.allocUnsafe(192)
      for(let k=0;k<3;k++){
        const offset=m.index[i+k]*16*4
        face.set(new Uint8Array(m.data.buffer,m.data.byteOffset+offset,64),k*64)
      }
      result.push(face.toString('base64'))
    }
    return result
  }
  const treeFaces=faces(trees),counts=new Map()
  assert.ok(treeFaces.length>0,`${name} tree subtraction is empty`)
  for(const face of treeFaces)counts.set(face,(counts.get(face)||0)+1)
  const remaining=[]
  for(const face of faces(meshes)){
    const n=counts.get(face)||0
    if(n===1)counts.delete(face)
    else if(n>1)counts.set(face,n-1)
    else remaining.push(face)
  }
  assert.equal(counts.size,0,`${name} tree geometry missing from compound`)
  assert.ok(remaining.length>(proxy?0:1000),`${name} non-tree structure is empty`)
  const h=createHash('sha256')
  for(const face of remaining.sort())h.update(face)
  return {hash:h.digest('hex'),treeTriangles:treeFaces.length,structuralTriangles:remaining.length}
}
const physicsHash=b=>createHash('sha256').update(JSON.stringify([b.collision,b.levels,b.lights])).digest('hex')
const bytes=b=>b.meshes.reduce((n,m)=>n+m.data.byteLength+m.index.byteLength,0)
const rotate=([x,y,z],a)=>[Math.cos(a)*x+Math.sin(a)*z,y,Math.cos(a)*z-Math.sin(a)*x]

// Triangle ray cast, restricted to the named tint so the wall itself cannot
// accidentally satisfy a notice or film-poster probe.
function rayTint(meshes,origin,dir,color){
  const tint=[(color>>16&255)/255,(color>>8&255)/255,(color&255)/255]
  const sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  for(const m of meshes)for(let i=0;i<m.index.length;i+=3){
    const offsets=[0,1,2].map(k=>m.index[i+k]*16),d=m.data
    if(!tint.every((v,k)=>Math.abs(d[offsets[0]+8+k]-v)<1e-5))continue
    const [a,b,c]=offsets.map(k=>[d[k],d[k+1],d[k+2]]),e1=sub(b,a),e2=sub(c,a),h=cross(dir,e2),det=dot(e1,h)
    if(Math.abs(det)<1e-8)continue
    const t=sub(origin,a),u=dot(t,h)/det
    if(u< -1e-6||u>1+1e-6)continue
    const q=cross(t,e1),v=dot(dir,q)/det
    if(v< -1e-6||u+v>1+1e-6)continue
    if(dot(e2,q)/det>1e-5)return true
  }
  return false
}
const notice={
  schoolLarge:[[-19.55,1,22.5],[0,0,-1]],schoolSmall:[[-6.55,1,12.4],[0,0,-1]],
  hospitalLarge:[[14.95,1,22.5],[0,0,-1]],clinic:[[-7.35,1,4.3],[0,0,-1]],
  factoryLarge:[[14.95,1,22.5],[0,0,-1]],factorySmall:[[-7.35,1,4.8],[0,0,-1]],
}
let peakExtra=0
for(const [name,kind,w,d,large,oldBytes,proxyHash,oldPhysics,oldBase] of cases){
  const comp={kind,w,d,large,padY:0,cohort:0,countyName:'东风',node:child(parent,'compound',name,0)}
  const spec=buildCompoundSpec(comp)
  const full=render(comp,spec,0,false),proxy=render(comp,spec,0,true)
  if(proxyTrees[name]){
    const [oldStructure,newWhole,treeTriangles,structuralTriangles]=proxyTrees[name]
    const split=structuralWithoutTrees(name,spec,proxy.meshes,true)
    assert.deepEqual(split,{hash:oldStructure,treeTriangles,structuralTriangles},`${name} proxy tree positions/count or non-tree structure changed`)
    assert.equal(meshHash(proxy.meshes),newWhole,`${name} proxy including trees changed`)
  }else assert.equal(meshHash(proxy.meshes),proxyHash,`${name} proxy changed`)
  assert.equal(physicsHash(full),oldPhysics,`${name} collision, support or lights changed`)
  if(oldBase){
    const structural=structuralWithoutTrees(name,spec,full.meshes)?.hash??meshHash(full.meshes.filter(m=>!m.detail))
    assert.equal(structural,oldBase,`${name} non-tree structural mesh changed`)
  }
  assert.deepEqual(render(comp,spec,0,false),full,`${name} is not deterministic`)
  const extra=bytes(full)-oldBytes
  assert.ok(extra>0&&extra<.24*1024*1024,`${name} full detail uses ${extra} extra bytes`)
  peakExtra=Math.max(peakExtra,extra)
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    const built=yaw===0?full:render(comp,spec,yaw,false)
    if(notice[name]){
      const [origin,dir]=notice[name]
      assert.ok(rayTint(built.meshes.filter(m=>m.detail),rotate(origin,yaw),rotate(dir,yaw),0x315451),
        `${name} notice missing or not facing the approach at yaw ${yaw}`)
    }else if(name==='cinema'){
      assert.ok(rayTint(built.meshes.filter(m=>m.detail),rotate([-11.5,1.2,1.2],yaw),rotate([1,0,0],yaw),0x69342b),
        `cinema street-side poster missing at yaw ${yaw}`)
    }else{
      // Actual authored cloth lies between two grounded posts, above the
      // yard, and stays outside the central gateway for every orientation.
      const [x0,x1,z0,z1]=name==='oldLane'?[-6,-2.4,2.5,3.5]:[-5.2,-2.0,2.3,3.3]
      let cloth=0,minY=Infinity
      for(const m of built.meshes)for(let i=0;i<m.data.length;i+=16){
        const d=m.data
        if(d[i+12]!==FX.cloth)continue
        const [x,y,z]=rotate([d[i],d[i+1],d[i+2]],-yaw)
        if(x>=x0&&x<=x1&&z>=z0&&z<=z1){cloth++;minY=Math.min(minY,y)}
      }
      assert.ok(cloth>30&&minY>.1,`${name} washing is missing or below ground at yaw ${yaw}`)
    }
    if(name==='factoryLarge')assert.ok(rayTint(built.meshes.filter(m=>m.detail),rotate([17.7,2,20.75],yaw),rotate([0,-1,0],yaw),0xc3b8a0),
      `textile bales missing from wall-side loading area at yaw ${yaw}`)
  }
  console.log(`${name}: ${extra} added full-detail bytes; proxy structure and physics verified`)
}
console.log(`v3 civic life PASS: grounded notices, film bills, textile bales and washing; peak ${peakExtra} bytes per owner`)
