import assert from 'node:assert/strict'
import {begin,finish} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {emitCivicCompound} from '../../src/world/v3/programs/civic.js'

const parent=child(child(world(731),'county',0),'district',0)
const render=(comp,spec,yaw,proxy)=>{
  begin({diagnostics:false})
  emitCivicCompound(0,0,comp,spec,yaw,proxy)
  return finish()
}
const triangles=x=>x.meshes.reduce((n,m)=>n+m.index.length/3,0)
const contains=(b,x,z)=>{
  const dx=x-b[0],dz=z-b[2],u=dx*b[6]-dz*b[7],v=dx*b[7]+dz*b[6]
  return Math.abs(u)<b[3]&&Math.abs(v)<b[5]&&b[1]-b[4]<1.7&&b[1]+b[4]>.2
}
for(const kind of ['school','hospital','factory']){
  const comp={kind,large:true,w:62,d:46,padY:0,cohort:0,countyName:'东风',node:child(parent,'compound',kind,0)}
  const spec=buildCompoundSpec(comp,{collectTrace:true})
  assert.equal(spec.large,true)
  assert.ok(spec.campus.gate!==spec.campus.yard&&spec.campus.yard!==spec.campus.service)
  assert.ok(spec.trace.some(x=>x.includes('detail')),'semantic detail node must be traced')
  assert.equal(spec.entry.standZ,25.5)
  assert.deepEqual(buildCompoundSpec(comp,{collectTrace:true}),spec)
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    const full=render(comp,spec,yaw,false),proxy=render(comp,spec,yaw,true)
    assert.ok(triangles(proxy)<1800,`${kind} proxy ${triangles(proxy)}`)
    assert.ok(triangles(full)<150000,`${kind} full ${triangles(full)}`)
    assert.equal(proxy.collision.length,0)
    assert.equal(proxy.levels.length,0)
    assert.equal(proxy.lights.length,0)
    assert.ok(full.levels.length>0&&full.collision.length>0)
    // Corners of the same structural wall appear in both LODs at every yaw.
    const hasVertex=(built,x,y,z)=>built.meshes.some(m=>{
      for(let i=0;i<m.data.length;i+=16)
        if(Math.abs(m.data[i]-x)<1e-4&&Math.abs(m.data[i+1]-y)<1e-4&&Math.abs(m.data[i+2]-z)<1e-4)return true
      return false
    })
    for(const [x,y,z] of [[30.125,0,-21.8],[30.475,2.2,21.8]]){
      const wx=Math.cos(yaw)*x+Math.sin(yaw)*z,wz=Math.cos(yaw)*z-Math.sin(yaw)*x
      assert.ok(hasVertex(full,wx,y,wz)&&hasVertex(proxy,wx,y,wz),`${kind} structural wall differs between LODs`)
    }
    const toWorld=(x,z)=>[Math.cos(yaw)*x+Math.sin(yaw)*z,Math.cos(yaw)*z-Math.sin(yaw)*x]
    for(const [x,z,blocked] of [[0,21.8,false],[15,21.8,true],[30.3,0,true],[0,-21.8,true]]){
      const [wx,wz]=toWorld(x,z)
      assert.equal(full.collision.some(b=>contains(b,wx,wz)),blocked,`${kind} wall at ${x},${z}`)
    }
    assert.deepEqual(render(comp,spec,yaw,true),proxy,'proxy output must be deterministic')
  }
  const small=buildCompoundSpec({...comp,large:false})
  assert.notEqual(small.entry.standZ,25.5)
  console.log(`${kind}: full ${triangles(render(comp,spec,0,false))}, proxy ${triangles(render(comp,spec,0,true))} triangles`)
}
