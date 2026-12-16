import assert from 'node:assert/strict'
import * as T from 'three'
import {GeometryPages} from '../src/render/geometry-pages.js'

function mesh(x=0, count=32) {
  const data=new Float32Array(count*3*16), index=new Uint16Array(count*3)
  for(let i=0;i<count;i++) for(let k=0;k<3;k++) {
    const v=i*3+k, p=v*16
    data[p]=x+(i%8)*1.2+(k===1?.3:0)
    data[p+1]=Math.floor(i/8)*1.2+(k===2?.3:0)
    data[p+2]=0; data[p+5]=1; data[p+11]=-1
    index[v]=v
  }
  return {data,index,detail:1}
}
const scene=new T.Scene(), pages=new GeometryPages(scene,new T.MeshBasicMaterial())
const a=mesh(), b=mesh(1000)
pages.add(a,new Uint8Array(a.data.length/16).fill(173))
pages.add(b,new Uint8Array(b.data.length/16).fill(255))
pages.build()
const camera=new T.PerspectiveCamera(60,1,0.1,2000)
function view(x,z) { camera.position.set(x,2,z); camera.lookAt(x,2,0); camera.updateMatrixWorld(); camera.updateProjectionMatrix() }
view(4,80)
pages.update(camera,720,0)
assert.ok(pages.stats.uploads<=2)
assert.equal(pages.stats.visible,1, 'distant visible root has a coarse proxy')
assert.equal(pages.stats.requested,1,'frustum rejects distant offscreen root')
assert.equal(scene.children[0].geometry.getAttribute('aVisibility').getX(0),173/255)
const original=scene.children[0]
pages.update(camera,720,0)
assert.equal(pages.stats.uploads,0,'resident page is reused')
assert.equal(scene.children[0],original)
view(4,8)
let refined=false
for(let i=0;i<30;i++) {
  pages.update(camera,720,0)
  assert.ok(pages.stats.uploads<=2)
  assert.ok(pages.stats.visible>=1,'coarse fallback remains visible while loading')
  refined ||= pages.stats.visible>1
}
assert.ok(refined,'projected error selects finer pages')
view(1004,80)
pages.update(camera,720,0)
assert.ok(pages.stats.visible>=1)
assert.ok(!original.visible,'old pages are hidden outside frustum')
pages.reset()
assert.equal(scene.children.length,0)
assert.equal(pages.stats.bytes,0)
pages.update(camera,720,0)
assert.ok(pages.stats.uploads>0,'pages restore lazily after reset')
pages.dispose()
assert.equal(scene.children.length,0)
// Fill the mobile page budget, move to a disjoint set, and exercise LRU eviction.
const crowdedScene=new T.Scene(), crowded=new GeometryPages(crowdedScene,new T.MeshBasicMaterial())
for (const x of [0,1000]) for(let i=0;i<45;i++) {
  const m=mesh(x,1)
  crowded.add(m,new Uint8Array(3).fill(255))
}
crowded.build()
view(0,30)
for(let i=0;i<25;i++) crowded.update(camera,720,0)
assert.equal(crowded.stats.pages,45)
view(1000,30)
let evicted=0
for(let i=0;i<25;i++) {
  crowded.update(camera,720,0)
  evicted+=crowded.stats.evictions
  assert.ok(crowded.stats.pages<=80)
  assert.ok(crowded.stats.bytes<=12*1024*1024)
}
assert.ok(evicted>0,'unneeded pages are evicted under pressure')
assert.equal(crowded.stats.visible,45)
crowded.dispose()
console.log('geometry pages checks passed')

// More visible roots than the mobile budget: settle without repeated allocations,
// then drop quality from a larger working set and enforce caps immediately.
const pressure=new GeometryPages(new T.Scene(),new T.MeshBasicMaterial())
for(let i=0;i<130;i++) {
  const m=mesh(0,1)
  pressure.add(m,new Uint8Array(3).fill(255))
}
pressure.build(); view(0,30)
for(let i=0;i<80;i++) pressure.update(camera,720,3)
assert.ok(pressure.stats.pages>80,'high quality may use a larger working set')
pressure.update(camera,720,0)
assert.ok(pressure.stats.pages<=80 && pressure.stats.bytes<=12*1024*1024,'quality drop enforces both caps immediately')
for(let i=0;i<15;i++) pressure.update(camera,720,0)
assert.equal(pressure.stats.uploads,0,'saturated view does not recreate rejected pages')
assert.equal(pressure.stats.evictions,0,'saturated view stabilizes')
pressure.dispose()

// Exercise the actual authored world without reading or writing bake assets.
const {makeWorld}=await import('../src/world/create-world.js')
const {landmarks}=await import('../src/world/neighborhood.js')
const worldStart=performance.now(), world=makeWorld(), worldMs=performance.now()-worldStart
const real=new GeometryPages(new T.Scene(),new T.MeshBasicMaterial())
for(const m of world.meshes) if(m.detail) real.add(m,new Uint8Array(m.data.length/16).fill(255))
const buildStart=performance.now(); real.build(); const buildMs=performance.now()-buildStart
let maxPages=0, maxBytes=0, maxVisible=0
const walk=new T.PerspectiveCamera(65,1.6,.1,300)
for(const [,eye,target] of landmarks) {
  walk.position.fromArray(eye); walk.lookAt(...target); walk.updateMatrixWorld()
  for(let frame=0;frame<100;frame++) {
    real.update(walk,720,0)
    assert.ok(real.stats.uploads<=2 && real.stats.pages<=80 && real.stats.bytes<=12*1024*1024)
    maxPages=Math.max(maxPages,real.stats.pages); maxBytes=Math.max(maxBytes,real.stats.bytes)
    maxVisible=Math.max(maxVisible,real.stats.visible)
  }
  assert.ok(real.stats.visible>0,'landmark retains visible detail')
  assert.equal(real.stats.uploads,0,'landmark working set settles')
  assert.equal(real.stats.evictions,0,'landmark working set does not churn')
}
// Inspect an object from very close range as well as the authored viewpoints.
walk.position.set(3.1,1.5,21.4); walk.lookAt(3.24,1.5,21.75); walk.updateMatrixWorld()
for(let frame=0;frame<100;frame++) real.update(walk,720,0)
assert.ok(real.stats.pages<=80 && real.stats.bytes<=12*1024*1024)
console.log(`world ${(worldMs/1000).toFixed(2)}s, page hierarchy ${(buildMs/1000).toFixed(2)}s; landmark peaks ${maxPages} pages, ${maxVisible} visible, ${(maxBytes/1048576).toFixed(2)} MiB`)
// Verify every authored landmark with alternating TAA offsets and both desktop
// budgets. Compare page identities as well as upload/eviction counters.
const jitter=[[1,-3],[-3,1],[3,5],[-5,-5],[-1,7],[7,-1],[-7,3],[5,-7]]
walk.aspect=1440/810; walk.updateProjectionMatrix()
for(const quality of [1,2]) for(const [name,eye,target] of landmarks) {
  walk.position.fromArray(eye); walk.lookAt(...target); walk.updateMatrixWorld()
  walk.updateProjectionMatrix()
  assert.ok(real.settle(walk,810,quality),`${name} q${quality} settles within 128 updates`)
  const resident=new Set(real.resident), shown=new Set([...real.resident].filter(node=>node.object.visible))
  for(let frame=0;frame<32;frame++) {
    walk.projectionMatrix.elements[8]=jitter[frame%8][0]/(8*1440)
    walk.projectionMatrix.elements[9]=jitter[frame%8][1]/(8*810)
    real.update(walk,810,quality)
    assert.equal(real.stats.uploads,0,`${name} q${quality} jitter frame ${frame}: uploads`)
    assert.equal(real.stats.evictions,0,`${name} q${quality} jitter frame ${frame}: evictions`)
    assert.deepEqual(real.resident,resident,`${name} q${quality} jitter changed resident pages`)
    assert.deepEqual(new Set([...real.resident].filter(node=>node.object.visible)),shown,`${name} q${quality} jitter changed visible pages`)
  }
}
// Changing budgets is allowed to change the cut but must settle again.
walk.position.fromArray(landmarks[0][1]); walk.lookAt(...landmarks[0][2]); walk.updateMatrixWorld(); walk.updateProjectionMatrix()
for(const quality of [2,0,1,2,1]) {
  assert.ok(real.settle(walk,810,quality),`quality ${quality} transition settles`)
  const limits=[12,24,48,80]
  assert.ok(real.stats.bytes<=limits[quality]*1024*1024)
  for(let frame=0;frame<24;frame++) {
    walk.projectionMatrix.elements[8]=jitter[frame%8][0]/(8*1440)
    walk.projectionMatrix.elements[9]=jitter[frame%8][1]/(8*810)
    real.update(walk,810,quality)
    assert.equal(real.stats.uploads,0,'quality transition does not churn')
    assert.equal(real.stats.evictions,0,'quality transition does not evict repeatedly')
  }
}
const shownBeforeHide=[...real.resident].filter(node=>node.object.visible)
real.hide()
assert.equal(real.stats.visible,0)
assert.ok([...real.resident].every(node=>!node.object.visible),'hide removes all detail from a pass')
real.update(walk,810,1)
assert.deepEqual([...real.resident].filter(node=>node.object.visible),shownBeforeHide,'update restores visibility after hide')
real.dispose()

// Both old and new nonzero-kind bladeLeaf formats remain complete fast-path blocks.
for(const vertexCount of [5,7,9]) {
  const leaves=40, data=new Float32Array(leaves*vertexCount*16), indices=[]
  for(let leaf=0;leaf<leaves;leaf++) {
    const base=leaf*vertexCount
    for(let v=0;v<vertexCount;v++) {
      const p=(base+v)*16; data[p]=leaf*.2+v*.01; data[p+1]=v*.03
      data[p+12]=21; data[p+14]=vertexCount===9?0:1
    }
    const outer=(vertexCount-3)/2
    for(let side=0;side<2;side++) {
      let prev=base
      for(let j=0;j<outer;j++) { const next=base+3+side*outer+j; indices.push(prev,base+1,next); prev=next }
      indices.push(prev,base+1,base+2)
    }
  }
  const manager=new GeometryPages(new T.Scene(),new T.MeshBasicMaterial())
  manager.add({data,index:Uint16Array.from(indices),detail:1},new Uint8Array(leaves*vertexCount).fill(255))
  manager.build()
  assert.equal(manager.roots[0].items.length,2,`${vertexCount}-vertex leaves use whole-leaf blocks`)
  assert.equal(manager.roots[0].items.reduce((n,item)=>n+item.end-item.start,0),indices.length)
  manager.dispose()
}

// A page exactly on the unjittered screen edge would otherwise enter and leave
// the selection on alternating TAA samples.
const edgeScene=new T.Scene(), edgePages=new GeometryPages(edgeScene,new T.MeshBasicMaterial())
const edgeData=new Float32Array(3*16), edgeX=10*Math.tan(Math.PI/6)*(1440/810)
for(let i=0;i<3;i++) { edgeData[i*16]=edgeX; edgeData[i*16+1]=(i-1)*.1; edgeData[i*16+2]=0 }
edgePages.add({data:edgeData,index:new Uint16Array([0,1,2]),detail:1},new Uint8Array(3).fill(255))
edgePages.build()
const edgeCamera=new T.PerspectiveCamera(60,1440/810,.1,100)
edgeCamera.position.set(0,0,10); edgeCamera.lookAt(0,0,0); edgeCamera.updateMatrixWorld()
assert.ok(edgePages.settle(edgeCamera,810,1))
const edgeVisible=edgePages.stats.visible, edgeResident=new Set(edgePages.resident), rawFrusta=new Set()
for(let i=0;i<32;i++) {
  edgeCamera.projectionMatrix.elements[8]=jitter[i%8][0]/(8*1440)
  edgeCamera.projectionMatrix.elements[9]=jitter[i%8][1]/(8*810)
  const matrix=new T.Matrix4().multiplyMatrices(edgeCamera.projectionMatrix,edgeCamera.matrixWorldInverse)
  rawFrusta.add(new T.Frustum().setFromProjectionMatrix(matrix).intersectsBox(edgePages.roots[0].box))
  edgePages.update(edgeCamera,810,1)
  assert.equal(edgePages.stats.visible,edgeVisible)
  assert.deepEqual(edgePages.resident,edgeResident)
  assert.equal(edgePages.stats.uploads+edgePages.stats.evictions,0)
}
assert.equal(rawFrusta.size,2,'test geometry straddles the jittered screen edge')
edgePages.dispose()
console.log('jitter, quality transition, settle and hide checks passed')
