import {makeWorld} from '../src/world/create-world.js'
import {Walker,landmarks} from '../src/simulation/navigation.js'
import assert from 'node:assert/strict'
import {stride} from '../src/world/geometry.js'

const world=makeWorld()
let tris=0,bad=0
for(const {index,data} of world.meshes){
  assert(data.every(Number.isFinite))
  assert(index.every(i=>i*stride<data.length))
  tris+=index.length/3
  for(let i=0;i<index.length;i+=3){
    let a=index[i]*stride,b=index[i+1]*stride,c=index[i+2]*stride
    const s=[0,1,2].map(k=>data[b+k]-data[a+k]),t=[0,1,2].map(k=>data[c+k]-data[a+k])
    if(Math.hypot(s[1]*t[2]-s[2]*t[1],s[2]*t[0]-s[0]*t[2],s[0]*t[1]-s[1]*t[0])<1e-10)bad++
  }
}
console.log({tris,degenerate:bad,lamps:world.lights.length,solids:world.collision.length,steps:world.levels.length})
assert.equal(bad,0)
const tests=[
  ['South gate and crossing',[0,27,0],[0,51.6,-.072],[0,57.3,0]],
  ['Textile Road',[-73,51.6,-.072],[73,51.6,-.072]],
  ['Market approach',[-52,51.6,-.072],[-52,-20,0],[-52.45,-36,0],[-52.45,-48,0]],
  ['Mill entrance',[-50,-48,0],[0,-48,0],[0,-58,.04]],
  ['East quay',[49,51.6,-.072],[49,-48,0],[0,-48,0]],
  ['Stone bridge',[49,6.4,0],[58,6.4,.14],[65,6.4,0]],
  ['Arch bridge',[49,-28,0],[58,-28,.32],[65,-28,0]],
  ['Canal loop',[65,-28,0],[62.56,-28,0],[62.56,6.4,0],[65,6.4,0]],
  ['East shortcut',[19,6.4,0],[19,2.63,0],[22.68,2.63,0],[23.3,2.04,0],[37.92,2.04,0],[38.8,3.02,0],[39.72,3.49,0],[49,4.61,0]],
  ['Market shortcut',[-19,0,0],[-19,-.8,0],[-47,-.8,0],[-52,-1.95,0]],
  ['Back lane to factory',[19,-23,0],[19,-48,0]],
  ['Main avenue', [0,27,0],[0,-24,0]],
  ['West crossing', [0,0,0],[-19,0,0]],
  ['East crossing', [0,6.4,0],[19,6.4,0]],
  ['West lane', [-19,13,0],[-19,-22,0]],
  ['East lane', [19,-24,0],[19,30,0]],
  ['West passage', [0,18,0],[-18,18,0]],
  ['North west passage', [0,-14,0],[-19,-14,0]],
  ['East passage', [0,-7,0],[19,-7,0]],
  ['Shop entry', [0,13.15,0],[4.5,13.15,0]],
]
const walker=new Walker(world)
const failures=[]
function trial(name,...points){
  let [x,z,y]=points[0]
  for(const [tx,tz,ty] of points.slice(1)){
    const len=Math.hypot(tx-x,tz-z),n=Math.max(1,Math.ceil(len/.05))
    const dx=(tx-x)/n,dz=(tz-z)/n
    for(let i=0;i<n;i++){
      const [a,b,c]=walker.resolve(x+dx,z+dz,y)
      if(b>=y-.44){x=a;y=b;z=c}
    }
    if(Math.hypot(x-tx,y-ty,z-tz)>.19){
      const msg=name+' expected '+[tx,tz,ty]+' got '+[x,z,y].map(v=>+v.toFixed(3))
      failures.push(msg);return
    }
  }
}
for(const [i,[name,[x,y,z]]] of landmarks.entries()){
  walker.go(i)
  const [a,,b]=walker.resolve(x,z,walker.floorY)
  if(Math.hypot(a-x,b-z)>.065)failures.push(name+' arrival intersects an obstacle')
}
// The passage ceiling suppresses rain and muffles outdoor ambience.
walker.x=-9.35;walker.z=18;walker.y=1.58
assert(walker.indoor>.8,'passage should be sheltered')
walker.x=0;walker.z=18
assert.equal(walker.indoor,0,'avenue should be outdoors')
for(const [name,...path] of tests){
  trial(name,...path)
  trial(name+' return',...path.reverse())
}
console.log(landmarks.length,'map arrivals,',tests.length*2,'walks')
if(failures.length){
  for(const name of failures)console.log('FAIL:',name)
  process.exitCode=1
}else console.log('Walk tests passed')
