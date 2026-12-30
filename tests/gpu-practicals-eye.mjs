import assert from 'node:assert/strict'
import * as T from 'three'
import {Practicals} from '../src/render/lighting/practicals.js'
const camera=new T.PerspectiveCamera()
camera.position.set(0,1.6,0)
const view={camera,quality:3,tick:1,static:[],r:{capabilities:{maxTextureSize:4096}},u:{uShadow:{value:{}}}}
const p=new Practicals(view,{lights:[[0,3,0,1,0],[100,3,0,1,0]]})
p.ensureAtlas=()=>({depthTexture:{}})
p.draw=()=>{}
p.update({lamps:1})
assert.equal(p.slots.find(s=>s.light)?.light.x,0,'desktop selection uses the camera by default')
p.update({lamps:1},new T.Vector3(100,1.6,0))
assert.equal(p.slots.find(s=>s.light)?.light.x,100,'tracked viewer position drives XR selection')
assert.equal(camera.position.x,0,'tracked selection leaves the desktop camera unchanged')
p.dispose()
console.log('practical light viewer selection passed')
