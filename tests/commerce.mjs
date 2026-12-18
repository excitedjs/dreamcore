import assert from 'node:assert/strict'
import atlas from '../assets/atlas.json' with {type:'json'}
import {plateUV} from '../src/world/plates.js'
import {streetProgram,tenancy} from '../src/world/commerce.js'
const allSigns={...atlas,...plateUV}
import {highStreet,shopLayout} from '../src/world/districts/highstreet.js'
import {begin,finish,seeded,stride,FX,M} from '../src/world/geometry.js'
import {Walker} from '../src/simulation/navigation.js'

const programs=new Set(),variants=new Set(),signs=new Set(),heights=new Set()
for(const seed of [0,1,2,3,4,42,1998,0xffffffff]){
  const program=streetProgram(seed)
  assert.match(program.name,/[\u4e00-\u9fff]/)
  assert.deepEqual(program,streetProgram(seed));programs.add(program.id)
  let previous
  for(let index=-36;index<36;index++){
    const t=tenancy(seed,index)
    assert.deepEqual(t,tenancy(seed,index))
    assert(t.sign in allSigns);assert(t.style>=0&&t.style<6)
    assert(t.levels>=1&&t.levels<=5)
    if(previous)assert.notEqual(t.sign,previous.sign,'Adjacent businesses repeat at cycle boundary')
    previous=t;variants.add(t.variant);signs.add(t.sign);heights.add(t.levels)
  }
  assert.notDeepEqual(Array.from({length:12},(_,i)=>tenancy(seed,i).sign),
    Array.from({length:12},(_,i)=>tenancy(seed,i+12).sign),'Repeated fixed shop cycle')
}
assert(programs.size>=3&&variants.size>=10&&signs.size>=15)
assert.deepEqual([...heights].sort(),[1,2,3,4,5])
assert.throws(()=>tenancy(1,.5))

function draw(item){begin();seeded(837,()=>highStreet(item));return finish()}
for(const seed of [0,1,2,42])for(let index=0;index<12;index++)for(const width of [5,8,11]){
  const item={...tenancy(seed,index),width,family:7,seed}
  const world=draw(item),layout=shopLayout(item)
  const stats={printed:0,uvArea:0},[u,v,U,V]=allSigns[item.sign]
  for(const {data,index:triangles} of world.meshes){
    assert(data.every(Number.isFinite)&&triangles.every(i=>i<data.length/stride))
    for(let i=0;i<data.length;i+=stride){
      assert(Math.abs(data[i])<=width/2+.051,`${item.variant}: width`)
      assert(data[i+2]>=-3.701&&data[i+2]<=5.501,`${item.variant}: depth`)
      assert(data[i+1]>=-.031,`${item.variant}: ground`)
    }
    for(let i=0;i<triangles.length;i+=3){
      const a=triangles[i]*stride,b=triangles[i+1]*stride,c=triangles[i+2]*stride
      if(data[a+11]!==M.print||data[a+12]===FX.canvas||data[a+5]<.9)continue
      const x=(data[a+6]+data[b+6]+data[c+6])/3,y=(data[a+7]+data[b+7]+data[c+7])/3
      if(x>u&&x<U&&y>v&&y<V){
        stats.printed++
        stats.uvArea+=Math.abs((data[b+6]-data[a+6])*(data[c+7]-data[a+7])-(data[b+7]-data[a+7])*(data[c+6]-data[a+6]))/2
      }
    }
  }
  assert(Math.abs(stats.uvArea/((U-u)*(V-v))-1)<.001,`Expected one front sign for ${item.sign}`)
  assert.deepEqual(shopLayout(item),layout,'Layout must be stable for full and proxy')
  if(item.variant!=='shutter'){
    const walker=new Walker({collision:world.collision,levels:[],surfaces:[],travelLimit:100})
    let x=layout.centre,z=5.2,y=0
    for(let k=0;k<20;k++)[x,y,z]=walker.resolve(x,z-.1,y)
    assert(z<3.4,`Entrance obstructed for ${item.variant} at width ${width}`)
  }
}
const base={width:9,levels:3,style:1,sign:'food',family:7,seed:42}
assert.notDeepEqual(draw({...base,variant:'food'}).meshes,draw({...base,variant:'repair'}).meshes)
assert.deepEqual(draw({...base}),draw({...base,variant:undefined}))
console.log('Seeded street programs, tenancy variation, bounds, signs and entrances passed')
