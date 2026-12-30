import assert from 'node:assert/strict'
import * as T from 'three'
import {Practicals} from '../src/render/lighting/practicals.js'

const scene=new T.Scene()
function object(x,y,z,visible){
  const obj=new T.Object3D()
  obj.visible=visible
  obj.userData.baseBounds=new T.Box3(new T.Vector3(x-.1,y-.1,z-.1),new T.Vector3(x+.1,y+.1,z+.1))
  scene.add(obj)
  return obj
}
const inside=object(0,1,0,false),outside=object(100,1,0,true),decoration=object(0,1,0,true)
const staticObjects=[inside,outside],before=scene.children.map(o=>o.visible)
let fail=false,seen
const oldTarget={name:'previous'}
const renderer={
  capabilities:{maxTextureSize:4096},autoClear:true,
  getRenderTarget:()=>oldTarget,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget(){},clear(){},
  render(){
    seen=scene.children.map(o=>o.visible)
    if(fail)throw Error('injected render failure')
  }
}
const view={scene,static:staticObjects,camera:new T.PerspectiveCamera(),r:renderer,
  occluder:{},u:{uShadow:{value:{}}},
  cullBases(camera){
    const f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const o of this.static)o.visible=f.intersectsBox(o.userData.baseBounds)
  }}
const p=new Practicals(view,{lights:[[0,5,0,1,0]]})
p.ensureAtlas=()=>({viewport:new T.Vector4(),scissor:new T.Vector4()})
const light=p.lights[0],slot=p.slots[0]
p.draw(slot,light)
assert.deepEqual(seen,[true,false,false],'light camera culls off-frustum bases and excludes non-static objects')
assert.deepEqual(scene.children.map(o=>o.visible),before,'draw restores every prior visibility')
assert.equal(scene.overrideMaterial,null)
assert.equal(renderer.autoClear,true)
fail=true
assert.throws(()=>p.draw(slot,light),/injected render failure/)
assert.deepEqual(scene.children.map(o=>o.visible),before,'exception restores every prior visibility')
assert.equal(scene.overrideMaterial,null)
assert.equal(renderer.autoClear,true)
console.log('practical per-light frustum and visibility restoration passed')
