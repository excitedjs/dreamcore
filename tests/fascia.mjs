import assert from 'node:assert/strict'
import atlas from '../assets/atlas.json' with {type:'json'}
import {makeWorld} from '../src/world/create-world.js'
import {FX,M,stride} from '../src/world/geometry.js'
import {streetPlan} from '../src/world/streets.js'

// Inspect every printed layer, including unlit lettering behind a lightbox.
// Work in the shop's forward direction so perpendicular blade signs are valid.
function check(shop){
  const name=shop.sign??'street'+(shop.style??0),[u,v,U,V]=atlas[name]
  const s=Math.sin(shop.yaw??0),c=Math.cos(shop.yaw??0),front=[]
  for(const {data:d,index} of makeWorld([shop]).meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride
    if(d[a+11]!==M.print||d[a+12]===FX.canvas||d[a+3]*s+d[a+5]*c<.9)continue
    const b=index[i+1]*stride,k=index[i+2]*stride
    const x=(d[a+6]+d[b+6]+d[k+6])/3,y=(d[a+7]+d[b+7]+d[k+7])/3
    const area=Math.abs((d[b+6]-d[a+6])*(d[k+7]-d[a+7])-(d[b+7]-d[a+7])*(d[k+6]-d[a+6]))/2
    front.push({main:x>u&&x<U&&y>v&&y<V,area,depth:d[a]*s+d[a+2]*c,
      low:Math.min(d[a+1],d[b+1],d[k+1]),high:Math.max(d[a+1],d[b+1],d[k+1])})
  }
  const main=front.filter(t=>t.main),label=`${name} at (${shop.x},${shop.z}), seed ${shop.seed??'default'}`
  // A complete atlas rectangle, independent of how the face is triangulated.
  const copies=main.reduce((sum,t)=>sum+t.area,0)/((U-u)*(V-v))
  assert(Math.abs(copies-1)<.001,`Expected one full shop name on ${label}, got ${copies}`)
  const low=Math.min(...main.map(t=>t.low)),high=Math.max(...main.map(t=>t.high))
  assert(!front.some(t=>!t.main&&t.high>low&&t.low<high&&Math.abs(t.depth-main[0].depth)<.4),
    'Additional lettering on the same fascia as '+label)
}

const shops=streetPlan.filter(p=>p.type==='highStreet')
for(const shop of shops)check(shop)
check({type:'highStreet',x:0,z:0})
for(const seed of [0,42,199807,0xffffffff]){
  check({type:'highStreet',x:0,z:0,width:11,style:5,sign:'book',seed})
}
console.log('Single front-facing shop name on authored and seeded fascias passed')
