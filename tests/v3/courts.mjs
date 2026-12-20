import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Walker} from '../../src/simulation/navigation.js'
import {begin,finish,M} from '../../src/world/geometry.js'
import {plateUV} from '../../src/world/plates.js'
import {world,child} from '../../src/world/v3/seed.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'

const padY=4.2
const surveyU=1535.8732, surveyV=-205.7637
const snapped=(n,base)=>fromQ(toQ(n+base)-toQ(base))
const root=world(42)
const district=child(root,'district',0)
function makeCourt(seed,w,d,family){
  return Array.from({length:4},(_,index)=>{
    const node=child(district,'compound',seed,index)
    const col=index%2,row=Math.floor(index/2)
    return {
      node,kind:'estate',cohort:family,padY,w,d,
      x:w*(col-.5),z:d*(row-.5),
      su:surveyU+w*(col-.5),sv:surveyV+d*(row-.5),faceU:0,faceV:1,
      court:{id:'residential-block',seed,index,gate:index===2,left:col===0,right:col===1,rear:row===0,front:row===1},
    }
  })
}
function point(x,z,yaw){
  return [Math.cos(yaw)*x+Math.sin(yaw)*z,Math.cos(yaw)*z-Math.sin(yaw)*x]
}
function build(group,proxy=false,yaw=0){
  begin({diagnostics:false})
  for(const {comp,spec} of group){
    const [x,z]=point(snapped(comp.x,surveyU),snapped(comp.z,surveyV),yaw)
    emitEstateCompound(x,z,comp,spec,yaw,proxy)
  }
  return finish()
}
function floorTriangleCount(built,x,z){
  let hits=0
  for(const {data,index} of built.meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*16,b=index[i+1]*16,c=index[i+2]*16
    if(Math.abs(data[a+1]-(padY+.012))>.0001||data[a+4]<.99)continue
    if(Math.abs(data[b+1]-data[a+1])>.0001||Math.abs(data[c+1]-data[a+1])>.0001)continue
    const dx=data[b]-data[a], dz=data[b+2]-data[a+2], ex=data[c]-data[a], ez=data[c+2]-data[a+2]
    const det=dx*ez-dz*ex
    if(Math.abs(det)<1e-8)continue
    const u=((x-data[a])*ez-(z-data[a+2])*ex)/det
    const v=(dx*(z-data[a+2])-dz*(x-data[a]))/det
    if(u>0&&v>0&&u+v<1)hits++
  }
  return hits
}
function hasFoundation(built,x,z,yaw,side){
  const [px,pz]=point(x,z,yaw)
  const [tx,tz]=point(side?0:1,side?1:0,yaw)
  const probeY=padY-2.0194
  for(const {data,index} of built.meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*16,b=index[i+1]*16,c=index[i+2]*16
    if(data[a+11]!==M.stone)continue
    let coplanar=true
    for(const j of [a,b,c])if(Math.abs((data[j]-px)*tz-(data[j+2]-pz)*tx)>.00002)coplanar=false
    if(!coplanar)continue
    const tangent=j=>(data[j]-px)*tx+(data[j+2]-pz)*tz
    const ua=tangent(a), va=data[a+1]-probeY
    const dx=tangent(b)-ua, ex=tangent(c)-ua, dy=data[b+1]-data[a+1], ey=data[c+1]-data[a+1]
    const det=dx*ey-dy*ex
    if(Math.abs(det)<1e-8)continue
    const u=(-ua*ey+va*ex)/det,v=(dy*ua-dx*va)/det
    if(u>=0&&v>=0&&u+v<=1)return true
  }
  return false
}
function namedGateVertices(built,plate){
  const [u,v,U,V]=plateUV[plate]
  let count=0
  for(const {data} of built.meshes)for(let i=0;i<data.length;i+=16){
    if(data[i+11]!==M.print||Math.abs(data[i+1]-padY-3.46)>.41)continue
    if((Math.abs(data[i+6]-u)<1e-6||Math.abs(data[i+6]-U)<1e-6)&&
      (Math.abs(data[i+7]-v)<1e-6||Math.abs(data[i+7]-V)<1e-6))count++
  }
  return count
}
function byteCost(built,detail){
  return built.meshes.filter(mesh=>Boolean(mesh.detail)===detail).reduce((sum,mesh)=>
    sum+65*mesh.data.length/16+mesh.index.byteLength,0)
}
function tris(built){
  return built.meshes.reduce((sum,m)=>sum+m.index.length/3,0)
}
function digest(built){
  const hash=createHash('sha256')
  for(const mesh of built.meshes){
    hash.update(new Uint8Array(mesh.data.buffer))
    hash.update(new Uint8Array(mesh.index.buffer))
  }
  return hash.digest('hex')
}

let maxFull=0,maxProxy=0,maxDetail=0,maxBase=0
for(const [seed,w,d,family,slots] of [[242,19.8,17.6,2,5],[9027,28.2,20.4,3,7],[0xffffffff,35,24,5,9],[503,39,21.4,4,9]]){
  const group=makeCourt(seed,w,d,family).map(comp=>({comp,spec:buildCompoundSpec(comp,{collectTrace:true})}))
  const [first]=group
  for(const {comp,spec} of group){
    assert.equal(spec.institutionId,first.spec.institutionId)
    assert.equal(spec.plateId,first.spec.plateId)
    assert.equal(spec.props.gate.seed,seed)
    assert.equal(spec.layout,first.spec.layout)
    assert.equal(spec.building.unitNum,comp.court.index)
    assert.equal(spec.building.slots,slots)
    assert.ok(w-spec.building.width>=2&&w-spec.building.width<=2.5)
    assert.ok(spec.building.depth>=10.3&&spec.building.depth<=17.2)
    if(d===24)assert.ok(spec.building.depth>17)
    assert.ok(d-spec.building.depth-spec.building.setback>=5.4)
    assert.ok(spec.building.width*spec.building.depth/(w*d)>.52)
    assert.equal(spec.trace.length,new Set(spec.trace).size)
    for(let floor=0;floor<spec.building.levels;floor++){
      assert.equal(spec.building.wings.reduce((n,wing)=>n+wing.floors[floor].units.length,0),slots)
    }
  }
  assert.equal(new Set(group.map(({spec})=>spec.building.levels)).size,3)

  for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
    const full=build(group,false,yaw), proxy=build(group,true,yaw)
    const walker=new Walker(full)
    const clear=(x,z)=>{
      const [px,pz]=point(x,z,yaw)
      const fy=walker.floor(px,pz,Infinity)
      assert.ok(Math.abs(fy-padY-.012)<1e-8,`Lost pad support at ${x}, ${z}`)
      const [rx,,rz]=walker.resolve(px,pz,fy)
      assert.ok(Math.hypot(rx-px,rz-pz)<1e-6,`Lane or passage obstructed at ${x}, ${z}`)
    }
    // The two household work areas sit outside the straight pedestrian and cycle routes.
    for(let x=-w+.58;x<=w-.58;x+=.31){
      clear(x,-1.33)
      clear(x,d-1.33)
      clear(x,-d+.61)
    }
    for(let z=-d+.58;z<d;z+=.31)clear(-w/2,z)
    for(let z=-d+.58;z<d-.58;z+=.31)clear(0,z)
    for(const [x,z] of [[-.00006,-1.39],[.00006,-1.39],[-w/2+.07,-.00006],[-w/2+.07,.00006]]){
      assert.equal(floorTriangleCount(full,...point(x,z,yaw)),1,'Paving overlap or gap at pad seam')
      assert.equal(floorTriangleCount(proxy,...point(x,z,yaw)),1,'Proxy paving overlap or gap at pad seam')
    }
    for(const scene of [full,proxy]){
      // The retaining faces reach beneath the maximum relief allowed for a court.
      for(let z=-d+.14;z<d;z+=1.31){
        for(const side of [-1,1])assert.ok(hasFoundation(scene,snapped(side*w,surveyU),z,yaw,true))
        assert.ok(!hasFoundation(scene,0,z,yaw,true),'An internal x edge has a foundation skirt')
      }
      for(let x=-w+.14;x<w;x+=1.31){
        for(const side of [-1,1])assert.ok(hasFoundation(scene,x,snapped(side*d,surveyV),yaw,false))
        assert.ok(!hasFoundation(scene,x,0,yaw,false),'An internal z edge has a foundation skirt')
      }
    }
    assert.equal(namedGateVertices(full,first.spec.plateId),4)
    assert.equal(namedGateVertices(proxy,first.spec.plateId),4)
    assert.equal(proxy.collision.length+proxy.levels.length+proxy.lights.length,0)

    maxFull=Math.max(maxFull,tris(full))
    maxProxy=Math.max(maxProxy,tris(proxy))
    maxDetail=Math.max(maxDetail,byteCost(full,true))
    maxBase=Math.max(maxBase,byteCost(full,false))
  }

  const identical=build([first])
  assert.equal(digest(identical),digest(build([first])))
  const changed=structuredClone(first)
  const member=changed.spec.building.wings[1].floors[1].units.at(-1)
  member.curtain=(member.curtain+1)%9
  member.occupied=!member.occupied
  assert.notEqual(digest(identical),digest(build([changed])))
  assert.equal(digest(build([first],true)),digest(build([changed],true)))
}

assert.ok(maxFull<110000,`Four court pads use ${maxFull} triangles`)
assert.ok(maxProxy<2800,`Four court proxies use ${maxProxy} triangles`)
assert.ok(maxBase<7*1048576,`Four court pads use ${maxBase} base bytes`)
assert.ok(maxDetail<3*1048576,`Four court pads use ${maxDetail} detail bytes`)
console.log(`Courts PASS — four-pad maxima: ${maxFull} full triangles, ${maxProxy} proxy triangles, ${maxBase} base bytes, ${maxDetail} detail bytes`)
