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
  ['Main lane', [0,27,0],[0,-69,0]],
  ['South gate',[0,25,0],[0,63,0]],
  ['West underpass',[0,23,0],[-25,23,0],[-38,23,0]],
  ['East underpass',[0,23,0],[28,23,0]],
  ['Grocery',[0,13.15,0],[6.2,13.15,0],[7.92,13.15,0]],
  ['School upper floor',[-43.48,-53,0],[-43.48,-60.75,.51],[-20.06,-60.75,.51],[-20.06,-64.99,2.19],[-17.04,-64.99,2.19],[-17.04,-60.77,3.87],[-30.13,-60.77,3.87],[-30.13,-63.3,3.882]],
  ['School lower classroom',[-43.48,-57,0],[-43.48,-60.96,.51],[-49.49,-60.96,.51],[-49.49,-63.45,.522]],
  ['Pool ladder',[45,-59.715,.12],[45,-54.014,2.472]],
  ['Pool west gate',[16,-41,0],[31,-41,.12]],
  ['Pool south gate',[44,-3,0],[44,-25,.12]],
  ['Sky stair',[51.39,77.736,0],[51.39,40,13.6]],
  ['Photo studio',[-5.065,66,.16],[-5.065,71,.21]],
  ['Video store',[9.80,66,.16],[9.80,71.05,.21]],
  ['Barber',[21.108,66,.16],[21.108,71.08,.21]],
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
  trial(name,[x,z,walker.floorY],[x,z,walker.floorY])
}
for(const [name,...path] of tests){
  trial(name,...path)
  trial(name+' return',...path.reverse())
}
console.log(landmarks.length,'map arrivals,',tests.length*2,'walks')
if(failures.length){
  for(const name of failures)console.log('FAIL:',name)
  process.exitCode=1
}else console.log('Walk tests passed')
