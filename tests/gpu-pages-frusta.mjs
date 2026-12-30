import assert from 'node:assert/strict'
import * as T from 'three'
import {GeometryPages} from '../src/render/geometry-pages.js'

function triangle(x,z) {
  const data=new Float32Array(3*16)
  for(let i=0;i<3;i++){data[i*16]=x+(i===1?.05:0);data[i*16+1]=i===2?.05:0;data[i*16+2]=z}
  return {data,index:new Uint16Array([0,1,2]),detail:1}
}
function manager(mesh) {
  const pages=new GeometryPages(new T.Scene(),new T.MeshBasicMaterial())
  pages.add(mesh,new Uint8Array(3).fill(255));pages.build();return pages
}
const camera=new T.PerspectiveCamera(60,1,.1,100)
camera.updateMatrixWorld()
const base=camera.projectionMatrix.clone()
// Asymmetric XR projections must be used as supplied, not replaced by an
// unjittered symmetric projection. Choose a point in only the shifted frustum.
camera.projectionMatrix.elements[8]=.5
const shifted=new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix)
const symmetric=new T.Frustum().setFromProjectionMatrix(base)
let mesh
for(let x=-10;x<=10;x+=.1){
  const p=new T.Vector3(x,0,-10)
  if(shifted.containsPoint(p)&&!symmetric.containsPoint(p)){mesh=triangle(x,-10);break}
}
assert.ok(mesh,'test point lies only in the asymmetric frustum')
const custom=manager(mesh)
assert.ok(custom.settle(camera,810,1))
assert.equal(custom.stats.visible,1,'asymmetric camera retains geometry visible to that eye')
custom.dispose()

// A caster outside the viewer remains resident when its shadow camera sees it.
const offscreen=manager(triangle(0,10))
const shadow=new T.OrthographicCamera(-2,2,2,-2,.1,30)
shadow.position.set(0,0,20);shadow.lookAt(0,0,0);shadow.updateMatrixWorld()
camera.projectionMatrix.copy(base)
offscreen.setShadowCameras([shadow]);assert.ok(offscreen.settle(camera,810,1))
assert.equal(offscreen.stats.visible,1,'shadow frustum selects an offscreen caster')
offscreen.setShadowCameras([]);offscreen.update(camera,810,1)
assert.equal(offscreen.stats.visible,0,'caster is no longer selected without a matching frustum')
offscreen.dispose()

// Orthographic error and culling remain valid without a perspective projection.
const ortho=manager(triangle(0,-10))
const orthographic=new T.OrthographicCamera(-2,2,2,-2,.1,30)
orthographic.updateMatrixWorld()
assert.ok(ortho.settle(orthographic,810,1))
assert.equal(ortho.stats.visible,1)
ortho.dispose()
console.log('paging asymmetric, shadow and orthographic frusta passed')
