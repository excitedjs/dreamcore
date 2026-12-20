import assert from 'node:assert/strict'
import {begin,finish,FX,stride} from '../../src/world/geometry.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {createFarmland} from '../../src/world/v3/farmland.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {CELL_TICKS} from '../../src/world/v3/limits.js'
import {roadAt} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'
import {heightAt,slopeAt} from '../../src/world/v3/terrain.js'
import {valleyAxisV} from '../../src/world/v3/watershed.js'
import {compoundsInBounds,isUrbanPavedAt} from '../../src/world/v3/zoning.js'

const tileAt=(frame,u,v)=>frame.tileOfDisplay(...frame.pointToDisplay(toQ(u),toQ(v)))
const groundY=(x,z)=>3+.22*Math.sin(x/16)+.17*Math.sin(z/11)+.13*Math.cos((x+z)/6)

function tileCompounds(survey,bounds){
  const {frame,root}=survey
  const [u0,v0]=frame.pointToSurvey(bounds.x0,bounds.z0).map(fromQ)
  const [u1,v1]=frame.pointToSurvey(bounds.x1,bounds.z1).map(fromQ)
  return compoundsInBounds(root,Math.min(u0,u1)-22,Math.max(u0,u1)+22,Math.min(v0,v1)-22,Math.max(v0,v1)+22)
}

// Use a non-planar heightfield with the compiler's alternating 3 m diagonals.
// This detects overlays following scalar terrain instead of the final triangle planes.
function ground(bounds,source=groundY){
  const point=(x,z)=>[x,toQ(source(fromQ(x),fromQ(z))),z]
  const lattice=[]
  for(let z=bounds.z0;z<bounds.z1;z+=CELL_TICKS){
    for(let x=bounds.x0;x<bounds.x1;x+=CELL_TICKS){
      const a=point(x,z), b=point(x+CELL_TICKS,z), c=point(x,z+CELL_TICKS), d=point(x+CELL_TICKS,z+CELL_TICKS)
      const odd=(((x-bounds.x0)/CELL_TICKS+(z-bounds.z0)/CELL_TICKS)&1)!==0
      lattice.push(...(odd?[[a,c,d],[a,d,b]]:[[a,c,b],[b,c,d]]))
    }
  }
  return lattice
}

function onGround(tris,x,z){
  for(const [[ax,ay,az],[bx,by,bz],[cx,cy,cz]] of tris){
    const dx=x-ax, dz=z-az
    const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az)
    const s=(dx*(cz-az)-dz*(cx-ax))/det, t=((bx-ax)*dz-(bz-az)*dx)/det
    if(s>=-1e-6&&t>=-1e-6&&s+t<=1+1e-6)return fromQ(ay+(by-ay)*s+(cy-ay)*t)
  }
  throw new Error(`Point outside ground lattice: (${x},${z})`)
}

function render(farm,groundTriangles){
  begin({diagnostics:false})
  farm.emit(groundTriangles)
  const result=finish()
  for(const key of ['collision','levels','lights'])assert.equal(result[key].length,0)
  return result.meshes
}
const count=meshes=>meshes.reduce((n,m)=>n+m.index.length/3,0)

function checkGeometry(meshes,tris,bounds){
  let water=0, roots=0
  for(const {data} of meshes){
    for(let k=0;k<data.length;k+=stride){
      const [x,y,z]=data.subarray(k,k+3)
      const fx=data[k+12]
      const isRoot=fx===FX.blade&&data[k+7]===1
      if(fx===FX.blade&&!isRoot)continue
      assert.ok(Math.abs(x)<=18.00001&&Math.abs(z)<=18.00001)
      const offset=y-onGround(tris,bounds.cx+x*1024,bounds.cz+z*1024)
      if(fx===FX.pool){water++; assert.ok(Math.abs(offset-.012)<.0001)}
      else if(isRoot){roots++; assert.ok(Math.abs(offset+.014)<.0001)}
      else assert.ok(offset>=.0019&&offset<=.0921,`Bund offset ${offset}`)
    }
  }
  return {water,roots}
}

function waterSeam(meshes,bounds,axis,at){
  const seam=new Set()
  for(const {data} of meshes){
    for(let k=0;k<data.length;k+=stride){
      if(data[k+12]!==FX.pool)continue
      const x=bounds.cx+data[k]*1024, z=bounds.cz+data[k+2]*1024
      const normal=axis==='x'?x:z, tangent=axis==='x'?z:x
      if(Math.abs(normal-at)<.01)seam.add(`${Math.round(tangent)}/${toQ(data[k+1])}`)
    }
  }
  return [...seam].sort()
}

const SEEDS=[0,5,42,731,1998,2025,0xffffffff]
let peakProxy=0, peakFull=0, checkedSeams=0, totalWater=0, totalRoots=0, sampledCoverage=0
for(const seed of SEEDS){
  const root=world(seed), survey=createSurvey(seed,root), {frame}=survey
  const samples=[]
  for(const u of [402,471,543,618,704,778]){
    for(const band of [60,92,143,168,199,232])samples.push([u,valleyAxisV(root,0,u)+band])
  }
  const styles=new Set()
  const sampled=new Map()
  for(const [u,v] of samples){
    const [i,j]=tileAt(frame,u,v), key=`${i}/${j}`
    if(!sampled.has(key)){
      const bounds=frame.tileBoundsDisplay(i,j)
      const compounds=tileCompounds(survey,bounds)
      sampled.set(key,{bounds,farm:createFarmland(survey,bounds,compounds,false)})
    }
    const {farm}=sampled.get(key)
    const style=farm.styleAt(u,v)
    if(style){
      sampledCoverage++
      styles.add(style.col)
      assert.equal(farm.plantedAt(u,v),true)
      assert.equal(heightAt(root,u,v).wet,false)
      assert.ok(slopeAt(root,u,v).grad12<=.12)
      assert.equal(isUrbanPavedAt(root,u,v),false)
    }
  }
  assert.ok(styles.size>=6,`Lake-side plot variation is missing for seed ${seed}`)

  // Follow adjacent tiles along the lake approach to verify shared water edges.
  const rowTiles=[]
  const encountered=new Set()
  for(let u=402;u<=790;u+=6){
    const [i,j]=tileAt(frame,u,valleyAxisV(root,0,u)+91), key=`${i}/${j}`
    if(encountered.has(key))continue
    encountered.add(key)
    const bounds=frame.tileBoundsDisplay(i,j)
    const compounds=tileCompounds(survey,bounds)
    const farmland=createFarmland(survey,bounds,compounds,false)
    const tris=ground(bounds)
    const meshes=render(farmland,tris)
    const proxyTris=count(meshes)
    assert.ok(proxyTris<=1000,`Farm layer exceeded 1000 proxy triangles: ${proxyTris}`)
    peakProxy=Math.max(peakProxy,proxyTris)
    totalWater+=checkGeometry(meshes,tris,bounds).water
    if(rowTiles.length<3){
      const details=createFarmland(survey,bounds,compounds,true)
      const detailMeshes=render(details,[...tris].reverse())
      const repeated=render(details,tris)
      assert.equal(count(repeated),count(detailMeshes))
      if(!rowTiles.length)assert.deepEqual(render(createFarmland(survey,bounds,compounds,true),tris),repeated)
      const detail=checkGeometry(detailMeshes,tris,bounds)
      totalRoots+=detail.roots
      peakFull=Math.max(peakFull,count(detailMeshes))
    }
    rowTiles.push({i,j,bounds,meshes})
  }
  for(const a of rowTiles)for(const b of rowTiles){
    const axis=a.i+1===b.i&&a.j===b.j?'x':a.j+1===b.j&&a.i===b.i?'z':null
    if(!axis)continue
    const at=a.bounds[axis+'1']
    const edgeA=waterSeam(a.meshes,a.bounds,axis,at), edgeB=waterSeam(b.meshes,b.bounds,axis,at)
    // Ignore crossings through an intentionally masked tile boundary. Interior
    // reaches on both sides must join to the exact same coordinates.
    if(edgeA.length&&edgeB.length){assert.deepEqual(edgeA,edgeB); checkedSeams++}
  }

  const u=556, axis=valleyAxisV(root,0,u), v=axis+91
  const [i,j]=tileAt(frame,u,v), bounds=frame.tileBoundsDisplay(i,j)
  const clear=createFarmland(survey,bounds,[],false)
  const pad={su:u,sv:v,w:24,d:21,yaw:.44}
  const blocked=createFarmland(survey,bounds,[pad],false)
  assert.ok(clear.styleAt(u,v),`Expected a field for the compound exclusion test (${seed})`)
  assert.equal(blocked.styleAt(u,v),null)
  assert.equal(blocked.plantedAt(u,v),false)
  assert.equal(count(render(blocked,ground(bounds,(x,z)=>x*.6+z*.4))),0)
  for(const faceU of [-1,1]){
    const crosswise=createFarmland(survey,bounds,[{su:u,sv:v,w:28,d:5,faceU,faceV:0}],false)
    assert.ok(clear.styleAt(u,v+11)&&clear.styleAt(u+11,v))
    assert.equal(crosswise.styleAt(u,v+11),null,'Rotated frontage runs along V')
    assert.deepEqual(crosswise.styleAt(u+11,v),clear.styleAt(u+11,v),'Rotated depth runs along U')
  }
  assert.equal(clear.styleAt(u,axis),null,'River water must remain visible')
  assert.equal(clear.styleAt(u,axis+120),null,'Valley trunk must remain clear')
  assert.equal(clear.styleAt(u,v,{grad12:.3}),null,'Steep slopes cannot receive field material')
  const homeBounds=frame.tileBoundsDisplay(0,0)
  const seat=createFarmland(survey,homeBounds,[],false)
  if(isUrbanPavedAt(root,survey.home.seatU,survey.home.seatV)){
    assert.equal(seat.styleAt(survey.home.seatU,survey.home.seatV),null)
  }
}

assert.ok(checkedSeams>=15,`Only ${checkedSeams} shared ditch edges detected`)
assert.ok(totalRoots>=500,`Only ${totalRoots} grounded rice blades emitted`)
const totalSamples=SEEDS.length*36
assert.ok(sampledCoverage>=totalSamples*.75,`Sparse cultivated lake approach: ${sampledCoverage}/${totalSamples} samples`)
console.log(`v3 farmland PASS — ${sampledCoverage}/${totalSamples} field samples, ${checkedSeams} shared canal edges, ${totalWater} water vertices, ${totalRoots} rooted blades, layer peak ${peakProxy} proxy / ${peakFull} full triangles`)
