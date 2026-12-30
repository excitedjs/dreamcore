import assert from 'node:assert/strict'
import {V3WindowBuilder} from '../src/world/v3/compile.js'

// A moving window can reuse only apron samples produced by finishedHeightAt;
// full-tile samples come from the support mesh and must never be substituted.
for(const seed of [42,731]){
  const builder=new V3WindowBuilder(seed)
  let resident=[]
  for(const [a,b] of [[0,0],[1,0],[2,1],[1,0]]){
    const fast=builder.build(a,b,resident,{needRays:false}).message
    resident=fast.blocks.map(block=>block.key)
    builder.groundApron=null
    const fresh=builder.build(a,b,resident,{needRays:false}).message
    for(const name of Object.keys(fast.fields))
      assert.deepEqual(fast.fields[name],fresh.fields[name],`seed ${seed}, ${a},${b}, ${name}`)
    for(const name of ['collision','levels','lights','landmarks','roads','mapItems','trees'])
      assert.deepEqual(fast[name],fresh[name],`seed ${seed}, ${a},${b}, ${name}`)
  }
  // A speculative move may be discarded. The currently displayed window's
  // resident metadata must survive, while no obsolete cache accumulates.
  const anchor=builder.build(1,0,resident,{needRays:false}).message
  builder.build(2,1,resident,{needRays:false})
  const restored=builder.build(1,0,resident,{needRays:false}).message
  assert(restored.blocks.every(block=>block.tile===null),'Resident tiles should not need retransmission')
  assert.deepEqual(restored.fields.irr,anchor.fields.irr)
  assert.deepEqual(restored.collision,anchor.collision)
  assert([...builder.cache.keys()].every(key=>resident.includes(key)),'Discarded window retained stale cache')
}
console.log('Moving-window lighting and metadata match fresh sampling')
