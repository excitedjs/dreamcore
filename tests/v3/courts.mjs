import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Walker} from '../../src/simulation/navigation.js'
import {begin,finish,M,FX} from '../../src/world/geometry.js'
import {plateUV} from '../../src/world/plates.js'
import {world,child} from '../../src/world/v3/seed.js'
import {toQ,fromQ,createFrame} from '../../src/world/v3/frame.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitEstateCompound} from '../../src/world/v3/programs/estate.js'
import {V3WindowBuilder} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {addresses,blockSize,farRing,nearRing} from '../../src/world/town.js'

const padY=4.2
const surveyU=1535.8732, surveyV=-205.7637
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
function orient(comp,yaw){
  const [u,v]=point(comp.x,comp.z,yaw)
  return {...comp,su:surveyU+u,sv:surveyV+v,faceU:Math.sin(yaw),faceV:Math.cos(yaw)}
}
const frameFor=turn=>createFrame(toQ(surveyU),toQ(surveyV),turn)
function displayPoint(x,z,yaw,frame){
  const [u,v]=point(x,z,yaw)
  return frame.vecToDisplay(u+surveyU-fromQ(frame.u0Q),v+surveyV-fromQ(frame.v0Q))
}
function build(group,proxy=false,frame=frameFor(0),originX=0,originZ=0){
  begin({diagnostics:false})
  for(const {comp,spec} of group){
    const [xQ,zQ]=frame.pointToDisplay(toQ(comp.su),toQ(comp.sv))
    const yaw=Math.atan2(...frame.vecToDisplay(comp.faceU,comp.faceV))
    emitEstateCompound(fromQ(xQ)-originX,fromQ(zQ)-originZ,comp,spec,yaw,proxy)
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
function hasFoundation(built,px,pz,yaw,side){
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
function surfaceBetween(scene,start,axis,end,filter=()=>true){
  const u=(axis+1)%3,v=(axis+2)%3
  const lo=Math.min(start[axis],end),hi=Math.max(start[axis],end)
  for(const {data,index} of scene.meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*16,b=index[i+1]*16,c=index[i+2]*16
    if(!filter(data[a+11],data[a+12]))continue
    const du=data[b+u]-data[a+u],dv=data[b+v]-data[a+v]
    const eu=data[c+u]-data[a+u],ev=data[c+v]-data[a+v]
    const det=du*ev-dv*eu
    if(Math.abs(det)<1e-8)continue
    const pu=start[u]-data[a+u],pv=start[v]-data[a+v]
    const bWeight=(pu*ev-pv*eu)/det,cWeight=(du*pv-dv*pu)/det
    if(bWeight<0||cWeight<0||bWeight+cWeight>1)continue
    const p=data[a+axis]+bWeight*(data[b+axis]-data[a+axis])+cWeight*(data[c+axis]-data[a+axis])
    if(p>lo&&p<hi)return true
  }
  return false
}
function assertUnitPlateVisible(scene,plate){
  const [u,v,U,V]=plateUV[plate], margin=.000001
  let triangles=0
  for(const {data,index} of scene.meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*16,b=index[i+1]*16,c=index[i+2]*16
    if(data[a+11]!==M.print||[a,b,c].some(j=>
      data[j+6]<u-margin||data[j+6]>U+margin||data[j+7]<v-margin||data[j+7]>V+margin))continue
    const axis=Math.abs(data[a+3])>.99?0:2, outward=data[a+axis+3]
    for(const [p,q,r] of [[.62,.19,.19],[.19,.62,.19],[.19,.19,.62]]){
      const start=[0,1,2].map(k=>p*data[a+k]+q*data[b+k]+r*data[c+k])
      start[axis]+=.001*outward
      assert.ok(!surfaceBetween(scene,start,axis,start[axis]+.42*outward),`Obstructed ${plate} address plate`)
    }
    triangles++
  }
  assert.equal(triangles,8,`Expected four ${plate} address plates`)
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

  for(const [heading,turn] of [[0,0],[0,1],[0,2],[0,3],[.009,2],[.183,0],[-.637,1],[Math.PI-.47,3]]){
    const frame=frameFor(turn), yaw=heading+turn*Math.PI/2
    const at=(x,z)=>displayPoint(x,z,heading,frame)
    const oriented=group.map(({comp,spec})=>({comp:orient(comp,heading),spec}))
    const full=build(oriented,false,frame), proxy=build(oriented,true,frame)
    const walker=new Walker(full)
    const clear=(x,z)=>{
      const [px,pz]=at(x,z)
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
    const padLevels=full.levels.filter(p=>p[1]===padY+.012)
    assert.equal(padLevels.length,group.length)
    for(let i=0;i<group.length;i++){
      const {x,z}=group[i].comp, [px,pz]=at(x,z)
      assert.ok(Math.hypot(padLevels[i][0]-px,padLevels[i][2]-pz)<1e-10,'Pad support is displaced from its survey centre')
    }
    for(const [z,step] of [[d+.2,-.134],[d+.83,-.28]]){
      const [x,pz]=at(-w/2,z)
      const fy=walker.floor(x,pz,Infinity)
      assert.equal(fy,padY+step,'Gate step detached from the rotated entrance')
      const [rx,,rz]=walker.resolve(x,pz,fy)
      assert.ok(Math.hypot(rx-x,rz-pz)<1e-6,'Rotated gate threshold is obstructed')
    }
    for(const offset of [-2.17,2.17]){
      const [x,z]=at(-w/2+offset,d-.17)
      const [rx,,rz]=walker.resolve(x,z,padY+.012)
      assert.ok(Math.hypot(rx-x,rz-z)>.25,'Rotated gate pier is missing its collider')
    }
    for(const offset of [-1.56,1.56]){
      const [x,z]=at(-w/2+offset,d-.17)
      const [rx,,rz]=walker.resolve(x,z,padY+.012)
      assert.ok(Math.hypot(rx-x,rz-z)>.02,'Walker clipped the wider stone pier foot')
    }
    for(const [x,z] of [[-.00006,-1.39],[.00006,-1.39],[-w/2+.07,-.00006],[-w/2+.07,.00006]]){
      assert.equal(floorTriangleCount(full,...at(x,z)),1,'Paving overlap or gap at pad seam')
      assert.equal(floorTriangleCount(proxy,...at(x,z)),1,'Proxy paving overlap or gap at pad seam')
    }
    for(const scene of [full,proxy]){
      // The retaining faces reach beneath the maximum relief allowed for a court.
      for(let z=-d+.14;z<d;z+=1.31){
        for(const side of [-1,1])assert.ok(hasFoundation(scene,...at(side*w,z),yaw,true))
        assert.ok(!hasFoundation(scene,...at(0,z),yaw,true),'An internal x edge has a foundation skirt')
      }
      for(let x=-w+.14;x<w;x+=1.31){
        for(const side of [-1,1])assert.ok(hasFoundation(scene,...at(x,side*d),yaw,false))
        assert.ok(!hasFoundation(scene,...at(x,0),yaw,false),'An internal z edge has a foundation skirt')
      }
    }
    assert.equal(namedGateVertices(full,first.spec.plateId),4)
    assert.equal(namedGateVertices(proxy,first.spec.plateId),4)
    assert.equal(proxy.collision.length+proxy.levels.length+proxy.lights.length,0)
    if(yaw===0)for(const {spec} of group)for(const scene of [full,proxy]){
      assertUnitPlateVisible(scene,`unit${spec.building.unitNum}`)
    }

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

{
  // Compile each pad at its own streaming origin. Use different widths and
  // mix proxy and full geometry on both sides of the shared paving edges.
  const heading=.376, frame=frameFor(1)
  const group=makeCourt(5435,19.917,20.387,4).map(comp=>{
    const w=comp.x<0?comp.w:29.407
    const placed=orient({...comp,w,x:Math.sign(comp.x)*w/2},heading)
    return {comp:placed,spec:buildCompoundSpec(placed)}
  })
  const owners=new Set()
  const pieces=group.map((item,i)=>{
    const {su,sv}=item.comp
    const [xQ,zQ]=frame.pointToDisplay(toQ(su),toQ(sv))
    const [ti,tj]=frame.tileOfDisplay(xQ,zQ)
    owners.add(`${ti},${tj}`)
    const {cx,cz}=frame.tileBoundsDisplay(ti,tj)
    const x=fromQ(cx), z=fromQ(cz)
    const full=build([item],false,frame,x,z)
    const halo=build([item],false,frame,fromQ(xQ),fromQ(zQ))
    // The halo extracts around the snapped centre, then adds it back when
    // inserting physics into the active walking window.
    for(const kind of ['levels','collision']){
      assert.equal(full[kind].length,halo[kind].length)
      for(let j=0;j<full[kind].length;j++){
        const [fx,fy,fz,...rest]=full[kind][j]
        const [hx,hy,hz,...haloRest]=halo[kind][j]
        assert.ok(Math.hypot(fx+x-hx-fromQ(xQ),fz+z-hz-fromQ(zQ))<1e-10,
          'Halo physics does not align with its visible tile')
        assert.equal(fy,hy)
        assert.deepEqual(rest,haloRest)
      }
    }
    return {x,z,scene:i%2===0?full:build([item],true,frame,x,z)}
  })
  assert.ok(owners.size>1,'Rotated test pads must span streaming tiles')
  for(const [x,z] of [[-.00006,-1.39],[.00006,-1.39],[2.37,-.00006],[2.37,.00006]]){
    const [px,pz]=displayPoint(x,z,heading,frame)
    const layers=pieces.reduce((sum,p)=>sum+floorTriangleCount(p.scene,px-p.x,pz-p.z),0)
    assert.equal(layers,1,'Mixed LOD tiles leave a gap or overlap along a rotated shared edge')
  }
}

{
  const comp=makeCourt(42,19.8,17.6,2)[0], spec=buildCompoundSpec(comp)
  const [originX,originZ]=displayPoint(comp.x,comp.z,0,frameFor(0)), floor=padY+.012
  const shedX=-comp.w*.25, workZ=spec.props.workZ
  spec.props.hasLaundry=true
  for(const kind of ['stores','bikes']){
    spec.props.shed={kind,x:shedX,z:workZ+.02,yaw:0,width:5.12,depth:1.76}
    const full=build([{comp,spec}]), proxy=build([{comp,spec}],true)
    // Check that structural material reaches the roof at the front and back supports.
    for(const scene of [full,proxy]){
      for(const z of kind==='stores'?[-.76,.43]:[-.75,.66]){
        const y=2.15+(.90-z)*.33/1.76-.004
        const x=originX+shedX
        assert.ok(surfaceBetween(scene,[x+2.6,floor+y,originZ+workZ+z],0,x+2.29,
          mat=>mat===(kind==='stores'?M.brick:M.iron)),`${kind} roof has an unsupported edge at ${z}`)
      }
    }
    const walker=new Walker(full), laundryX=originX+comp.w*.25, z=originZ+workZ
    for(const offset of [-.711,.869]){
      const x=laundryX+offset
      const [,fy,rz]=walker.resolve(x,z-.1,floor)
      assert.equal(fy,floor)
      assert.ok(rz<z-.29,'Walker clipped through hanging clothes')
      assert.equal(walker.resolve(x,z-.42,floor)[2],z-.42,'Laundry blocked the nearby passage')
      assert.ok(surfaceBetween(proxy,[x,floor+1.25,z-.2],2,z+.2,mat=>mat===M.plain||mat===M.print),
        'Proxy omitted a collision-bearing garment')
    }
    assert.equal(proxy.collision.length,0)
  }

  const mount=spec.building.wings[0].floors[1].units.at(-1)
  mount.fixtures=[{role:'rack',present:true,details:[{v:.5},{v:.5}]}]
  const full=build([{comp,spec}])
  const x=originX+spec.building.offset, facade=originZ+spec.building.setback+spec.building.depth-comp.d/2
  const railY=floor+3.05+1.48+.35
  for(const side of [-1,1]){
    const midpoint=x+side*(1.38/2+.17+.51)*.5
    assert.ok(surfaceBetween(full,[midpoint,railY+.03,facade+.185],1,railY-.03,mat=>mat===M.iron),
      'Drying rack is missing a wall bracket')
  }
  assert.ok(surfaceBetween(full,[x,railY-.41,facade+.3],2,facade+.5,(mat,fx)=>fx===FX.cloth),
    'Rack support changed the seeded garment placement')
}

function findStreamedGate(){
  for(const seed of [16,42,731,5435,4]){
    const builder=new V3WindowBuilder(seed)
    const {root,home,frame}=builder.survey, {seatU:u,seatV:v}=home
    for(const comp of compoundsInBounds(root,u-190,u+190,v-115,v+140)){
      const {court,d,su,sv,faceU,faceV}=comp
      if(!court?.gate||Math.min(Math.abs(faceU),Math.abs(faceV))<.001)continue
      const [xQ,zQ]=frame.pointToDisplay(toQ(su),toQ(sv))
      const [ti,tj]=frame.tileOfDisplay(xQ,zQ), [fx,fz]=frame.vecToDisplay(faceU,faceV)
      const [du,dv]=frame.vecToDisplay(su-fromQ(toQ(su)),sv-fromQ(toQ(sv)))
      const x=fromQ(xQ)+du, z=fromQ(zQ)+dv
      const at=(across,along)=>[x+fz*across+fx*(d/2+along),z-fx*across+fz*(d/2+along)]
      for(let a=ti-nearRing;a<=ti+nearRing;a++)for(let b=tj-nearRing;b<=tj+nearRing;b++){
        const ownerIsFull=ti>=a-nearRing&&ti<a+nearRing&&tj>=b-nearRing&&tj<b+nearRing
        if(ownerIsFull)continue
        // The gate may overhang into the active window even when its pad
        // centre belongs to a proxy tile beyond the player's travel clamp.
        const inside=[-.9,.9].every(lane=>[-2.8,3].every(dist=>{
          const [gx,gz]=at(lane,dist)
          return Math.max(Math.abs(gx-a*blockSize),Math.abs(gz-b*blockSize))<nearRing*blockSize-2.5
        }))
        if(inside)return {builder,comp,at,ti,tj,a,b}
      }
    }
  }
  assert.fail('Expected a real angled estate gate with a walkable proxy overhang')
}

{
  const {builder,comp,at,ti,tj,a,b}=findStreamedGate()
  for(const [wi,wj,proxy] of [[ti,tj,false],[a,b,true]]){
    const key=`${proxy?'far':'near'}/${ti}/${tj}`
    const resident=[...addresses(wi,wj,farRing)].filter(tile=>!tile.full&&tile.key!==key).map(tile=>tile.key)
    const {message}=builder.build(wi,wj,resident,{needRays:false})
    const owner=message.blocks.find(block=>block.key===key)
    assert.ok(owner?.tile?.meshes.some(mesh=>mesh.index.length>0),'Gate owner did not stream its mesh')
    assert.equal(Boolean(owner.tile.support),!proxy)
    if(proxy)assert.ok(builder.proxyPhysicsCache.has(comp.id),'Rotated proxy omitted its walking physics')
    const surfaces=message.blocks.filter(block=>block.tile?.support).map(block=>
      createSupportSampler(block.tile.support,block.x,block.z))
    const walker=new Walker({...message,surfaces})
    const feetAt=(lane,dist)=>{
      const [x,z]=at(lane,dist)
      return [x-wi*blockSize,z-wj*blockSize]
    }
    for(const lane of [-.9,0,.9])for(const direction of [-1,1]){
      let feet
      for(let i=0;i<=72;i++){
        const dist=direction<0?3-i*.08:-2.76+i*.08
        const [x,z]=feetAt(lane,dist)
        const floor=walker.floor(x,z,Infinity)
        const [rx,ry,rz]=walker.resolve(x,z,feet??floor)
        assert.ok(Number.isFinite(ry)&&Math.abs(ry-floor)<.045,'Lost gate approach support')
        assert.ok(Math.hypot(rx-x,rz-z)<.03,'Rotated gate approach blocked')
        if(dist<-.04)assert.ok(Math.abs(ry-comp.padY-.012)<.05,'Walker dropped through the court gate')
        feet=ry
      }
    }
    const [x,z]=feetAt(1.56,-.17)
    const [rx,,rz]=walker.resolve(x,z,comp.padY+.012)
    assert.ok(Math.hypot(rx-x,rz-z)>.02,'Streamed gate plinth is missing its collider')
  }
}

assert.ok(maxFull<110000,`Four court pads use ${maxFull} triangles`)
assert.ok(maxProxy<2800,`Four court proxies use ${maxProxy} triangles`)
assert.ok(maxBase<7*1048576,`Four court pads use ${maxBase} base bytes`)
assert.ok(maxDetail<3*1048576,`Four court pads use ${maxDetail} detail bytes`)
console.log(`Courts PASS — four-pad maxima: ${maxFull} full triangles, ${maxProxy} proxy triangles, ${maxBase} base bytes, ${maxDetail} detail bytes`)
