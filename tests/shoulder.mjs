import assert from 'node:assert/strict'
import {begin,finish,M,FX,stride} from '../src/world/geometry.js'
import {mudShoulder} from '../src/world/districts/shoulder.js'

// Check the actual rendered triangles on both banks. A reversed winding,
// a missing strip or a walking plane that bridges the pits fails this test.
for(const side of [-1,1])for(const seed of [0,731,1998]){
  const level=-.072,width=2.21,a=-37,b=37,curb=side*4.8
  begin()
  const height=mudShoulder({a,b,side,level,width,seed,curb,openings:[[0,2]],
    fixed:[[14,curb-side*.4,.62,.65]]})
  let area=0,sediment=0,min=0,max=-Infinity
  for(const {data:d,index} of finish().meshes){
    for(let i=0;i<index.length;i+=3){
      const u=index[i]*stride,v=index[i+1]*stride,w=index[i+2]*stride
      if(d[u+12]!==FX.wet)continue
      assert.equal(d[u+11],M.asphalt)
      const top=((d[v+2]-d[u+2])*(d[w]-d[u])-(d[v]-d[u])*(d[w+2]-d[u+2]))/2
      assert(top>0)
      area+=top
      sediment+=top*(d[u+14]+d[v+14]+d[w+14])/3
      const mid=k=>(d[u+k]+d[v+k]+d[w+k])/3
      const y=height(mid(0),mid(2))
      assert(y!==null&&Math.abs(y-mid(1))<.0001,'Height must match shoulder triangle')
      min=Math.min(min,y);max=Math.max(max,y)
    }
  }
  assert(Math.abs(area-width*(b-a))<.001)
  assert(sediment>area*.025&&sediment<area*.16)
  assert(min<level-.012&&max>level+.012)
  for(const x of [0,14])assert(Math.abs(height(x,curb-side*.4)-level)<.00001)
  assert.equal(height(b+1,curb),null)
}
console.log('Asphalt coverage, sediment, heights, access and support passed')
