import assert from 'node:assert/strict'
import * as T from 'three'
import {GeometryPages} from '../src/render/geometry-pages.js'
const data=new Float32Array(3*16)
for(const [i,p] of [[0,[4,0,-5]],[1,[4.08,0,-5]],[2,[4,.08,-5]]]){
  data.set(p,i*16);data[i*16+5]=1;data[i*16+11]=-1
}
const scene=new T.Scene(),pages=new GeometryPages(scene,new T.MeshBasicMaterial())
pages.add({data,index:new Uint16Array([0,1,2]),detail:1},new Uint8Array(3).fill(255));pages.build()
function eye(offset){
  const c=new T.PerspectiveCamera(60,1,.1,100)
  c.projectionMatrix.elements[8]=offset;c.projectionMatrixInverse.copy(c.projectionMatrix).invert();c.updateMatrixWorld();return c
}
const left=eye(-.5),right=eye(.5)
const frustum=c=>new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
const box=new T.Box3().setFromPoints([new T.Vector3(4,0,-5),new T.Vector3(4.08,.08,-5)])
assert.equal(frustum(left).intersectsBox(box),false);assert.equal(frustum(right).intersectsBox(box),true)
pages.update(left,720,1);assert.equal(pages.stats.visible,0)
pages.setShadowCameras([right]);pages.update(left,720,1)
assert.equal(pages.stats.visible,1,'right-only asymmetric-frustum page is selected in stereo union')
pages.dispose()
console.log('Stereo page selection includes right-eye-only geometry')
