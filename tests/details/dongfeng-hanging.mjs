import assert from 'node:assert/strict'
import {begin,finish} from '../../src/world/geometry.js'
import {emitShopPacketStrips,emitCornerHatchHood} from '../../src/world/details/dongfeng-hanging.js'

for(const layout of [
  {centre:0,door:1.65,opening:5.5,seed:1},
  {centre:-.3,door:1.1,opening:2.4,seed:9},
  {centre:.3,door:1.1,opening:2.4,seed:9},
]){
  const emit=()=>{begin();emitShopPacketStrips(layout);return finish()}
  const data=emit()
  assert.deepEqual(data,emit())
  assert.equal(data.collision.length,0)
  assert.equal(data.lights.length,0)
  let triangles=0
  for(const mesh of data.meshes){
    assert.equal(mesh.detail,1)
    triangles+=mesh.index.length/3
    for(let p=0;p<mesh.data.length;p+=16){
      const [x,y,z]=mesh.data.subarray(p,p+3)
      assert.ok(Math.abs(x-layout.centre)>layout.door*.5+.12-1e-5)
      assert.ok(Math.abs(x)<layout.opening*.5)
      assert.ok(y>=1 && z>=3.35 && z<=3.55)
    }
  }
  assert.ok(triangles>0 && triangles<=140)
}
console.log('shop packet strips: deterministic, bounded, no doorway or navigation obstruction')

for(const seed of [0,4,8,0xffffffff]){
  begin();emitCornerHatchHood(seed);const data=finish()
  assert.equal(data.collision.length,0);assert.equal(data.lights.length,0)
  let triangles=0
  for(const mesh of data.meshes){
    assert.equal(mesh.detail,1);triangles+=mesh.index.length/3
    for(let p=0;p<mesh.data.length;p+=16){
      const [x,y,z]=mesh.data.subarray(p,p+3)
      assert.ok(x>=-.20 && x<=1.44 && y>=2.45 && y<2.85 && z>=.015 && z<.43)
    }
  }
  assert.ok(triangles>0 && triangles<100)
}
console.log('corner hood: bounded, overhead, no navigation or light changes')
