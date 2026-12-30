// Added trade fittings must meet their existing authored supports.
import assert from 'node:assert/strict'
import {begin,finish,seeded,lod} from '../../src/world/geometry.js'
import {shopLayout,highStreet} from '../../src/world/districts/highstreet.js'
import {emitStoreLifeDetails} from '../../src/world/v3/programs/commerce.js'

function vertices(build){return build.meshes.flatMap(({data})=>{
  const out=[];for(let i=0;i<data.length;i+=16)out.push([data[i],data[i+1],data[i+2]])
  return out
})}
function has(points,x,y,z){return points.some(p=>Math.abs(p[0]-x)<1e-4&&Math.abs(p[1]-y)<1e-4&&Math.abs(p[2]-z)<1e-4)}
function fixture(variant,sign,seed){
  const sh={width:8,levels:1,style:0,sign,variant,family:0,seed}
  const {centre}=shopLayout(sh),display=(centre>0?-1:1)*(sh.width/2-1.25)
  begin({diagnostics:false});seeded(seed,()=>highStreet({...sh,lightingSeed:seed}));const base=vertices(finish())
  begin({diagnostics:false});lod(1,()=>emitStoreLifeDetails({kind:'commerce',w:19.8,d:16.4},{kind:'commerce',shops:[sh]}));const extra=vertices(finish()).map(([x,y,z])=>[x,y,z-2.2])
  return {display,base,extra}
}
for(const seed of [0,42,731,1998]){
  for(const variant of ['electronics','photo']){
    const {display:x,base,extra}=fixture(variant,variant==='photo'?'photo':'electric',seed)
    // Original counter top and both case bottoms; each new foot spans the
    // 1 cm gap while remaining inside the counter and case depth.
    assert.ok(has(base,x-.71,1.06,4.35),'missing authored counter top')
    for(const i of [-.5,.5])for(const side of [-1,1]){
      const X=x+i*.64,footX=X+side*.19-.0325
      assert.ok(has(base,X-.285,1.07,4.235),'missing authored case bottom')
      assert.ok(has(extra,footX,1.06,4.21),'foot does not meet counter')
      assert.ok(has(extra,footX,1.07,4.21),'foot does not meet case')
    }
    assert.ok(has(extra,x-.525,.17,4.352),'cabinet face is not on counter front')
  }
  const {display:x,base,extra}=fixture('repair','workshop',seed)
  // The locksmith board rests on the original worktop and remains within it.
  assert.ok(has(base,x-.68,.99,4.35),'missing authored repair worktop')
  assert.ok(has(extra,x-.595,.99,4.325),'key board is not resting on worktop')
}
console.log('facade-contact passed')
