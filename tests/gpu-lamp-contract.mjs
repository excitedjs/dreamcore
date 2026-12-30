import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {Practicals} from '../src/render/lighting/practicals.js'

// The GL fragment shader, JS light atlas, and camera-only unrolling all share
// this capacity. Exercise the actual runtime object rather than parsing its JS.
const view={camera:new T.PerspectiveCamera(),quality:3,tick:1,static:[],r:{capabilities:{maxTextureSize:4096}},u:{uShadow:{value:{}}}}
const lights=new Practicals(view,{lights:[]})
const capacity=lights.slots.length
assert.equal(capacity,6)
for(const name of ['uPracticalSources','uPracticalOptics','uPracticalTiles'])assert.equal(view.u[name].value.length,capacity*4,name)
lights.dispose()
const glsl=readFileSync(new URL('../src/render/lighting/practicals.glsl',import.meta.url),'utf8')
const renderer=readFileSync(new URL('../src/render/renderer.js',import.meta.url),'utf8')
// Ignore comments and formatting while retaining all tokens needed for the
// ordering, per-slot guards, fallback loop, and camera-only selector contract.
const compact=s=>s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'').replace(/\s+/g,'')
function check(glslSource,viewSource){
  const g=compact(glslSource),v=compact(viewSource)
  const declared=Number(g.match(/constintpracticalCapacity=(\d+);/)?.[1]);assert.equal(declared,capacity,'GLSL capacity matches actual atlas slots')
  assert.equal((g.match(/voidcameraLampMediumOne\(/g)||[]).length,1,'one implementation of each light')
  const branch=g.match(/#ifdefCAMERA_SCATTERING([\s\S]*?)#else([\s\S]*?)#endif/);assert.ok(branch,'camera-only selector and fallback')
  const calls=[...branch[1].matchAll(/if\(uPracticalCount>(\d+)\)cameraLampMediumOne\((\d+),p,viewDir,sum\);/g)].map(m=>[Number(m[1]),Number(m[2])])
  assert.deepEqual(calls,Array.from({length:capacity},(_,i)=>[i,i]),'guarded slots are present once and ordered')
  assert.match(branch[2],/for\(inti=0;i<practicalCapacity;i\+\+\)\{if\(i>=uPracticalCount\)break;cameraLampMediumOne\(i,p,viewDir,sum\);\}/,'non-camera loop preserved')
  assert.equal((v.match(/#defineCAMERA_SCATTERING/g)||[]).length,1,'one camera macro definition')
  assert.ok(v.includes("this.atmosphere=shader('#defineCAMERA_SCATTERING\\n'+airLibrary+airShader,'Scattering')"),'only Scattering defines macro')
}
check(glsl,renderer)
// These failures ensure the checks detect the specific ways the CPU and
// shaders could silently diverge, or camera unrolling could lose a light.
assert.throws(()=>check(glsl.replace('practicalCapacity=6','practicalCapacity=7'),renderer))
assert.throws(()=>check(glsl.replace('cameraLampMediumOne(0,p,viewDir,sum);','cameraLampMediumOne(1,p,viewDir,sum);'),renderer))
assert.throws(()=>check(glsl.replace('uPracticalCount>0','uPracticalCount>1'),renderer))
assert.throws(()=>check(glsl,renderer.replace('#define CAMERA_SCATTERING','')))
assert.throws(()=>check(glsl,renderer.replace('#define CAMERA_SCATTERING','#define CAMERA_SCATTERING\\n#define CAMERA_SCATTERING')))
console.log('actual light slots, shader capacity, ordered guarded calls, camera macro and negative controls passed')
