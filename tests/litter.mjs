import assert from 'node:assert/strict'
import {begin,finish,seeded,stride,FX,M} from '../src/world/geometry.js'
import {makeWorld} from '../src/world/create-world.js'
import {neighborhood} from '../src/world/neighborhood.js'
import {generateTown} from '../src/world/town.js'
import {cigaretteEnd} from '../src/world/details/litter.js'
import {discardedBottle} from '../src/world/details/discarded-bottle.js'
import {discardedPacket} from '../src/world/details/discarded-packet.js'

for(const [draw,length,width] of [[cigaretteEnd,.056,.034],[discardedBottle,.236,.076],[discardedPacket,.20,.136]]){
  function render(seed){
    begin()
    seeded(seed,draw)
    return finish()
  }
  assert.deepEqual(render(42),render(42))
  for(let seed=0;seed<32;seed++){
    const model=render(Math.imul(seed,19349663))
    assert(!model.lights.length&&!model.collision.length)
    let bottom=Infinity,top=0,lo=Infinity,hi=-Infinity
    for(const {data:d} of model.meshes){
      assert(d.every(Number.isFinite))
      for(let i=0;i<d.length;i+=stride){
        assert(Math.abs(d[i])<=length/2&&Math.abs(d[i+2])<=width/2)
        if(draw===cigaretteEnd&&d[i+12]===FX.stub){
          top=Math.max(top,d[i+1])
          lo=Math.min(lo,d[i+2]);hi=Math.max(hi,d[i+2])
        }
        bottom=Math.min(bottom,d[i+1])
      }
    }
    assert(Math.abs(bottom)<1e-7,draw.name+' does not rest on the ground')
    if(draw===cigaretteEnd)assert(top>.0055&&top<.0075&&hi-lo>.011,'Expected a dented filter with a rounded end')
  }
}

// Sample actual triangles along the contact line, independent of the walker's
// height function. Seeds 7 and 42 previously exposed missing corners.
function check(plan){
  const ground=plan.filter(p=>['outside','townGround','lane'].includes(p.type))
  const {meshes,contacts}=makeWorld(ground,plan)
  const sites=contacts.map(([x,y,z,r,dx,dz])=>({x,y,z,r,dx,dz,top:-Infinity}))
  assert(new Set(sites.map(p=>p.r)).size>=3,'Missing a kind of litter')
  for(const {data:d,index} of meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride,fx=d[a+12]
    // A school cinder track (seed 7) is bare soil without the paving FX.
    const bareSoil=fx===0&&d[a+11]===M.soil
    if(fx!==FX.paver&&fx!==FX.earth&&fx!==FX.wet&&!bareSoil)continue
    const b=index[i+1]*stride,c=index[i+2]*stride
    const x=d[a],z=d[a+2],bx=d[b]-x,bz=d[b+2]-z,cx=d[c]-x,cz=d[c+2]-z
    const det=bx*cz-bz*cx
    if(det>=-1e-9)continue
    const w=Math.max(Math.abs(bx),Math.abs(cx))+.13,h=Math.max(Math.abs(bz),Math.abs(cz))+.13
    for(const p of sites){
      if(Math.abs(p.x-x)>w||Math.abs(p.z-z)>h)continue
      for(let j=0;j<=12;j++){
        const X=p.x-x+p.dx*j/12,Z=p.z-z+p.dz*j/12
        const u=(X*cz-Z*cx)/det,v=(bx*Z-bz*X)/det
        if(u>=0&&v>=0&&u+v<=1)p.top=Math.max(p.top,d[a+1]*(1-u-v)+d[b+1]*u+d[c+1]*v)
      }
    }
  }
  for(const p of sites){
    assert(Math.abs(p.top-p.y)<.003,'Unsupported object at '+p.x+','+p.z)
    if(plan!==neighborhood)assert(p.y<=p.top+.00001,'Floating litter at '+p.x+','+p.z)
  }
  return contacts
}
assert.deepEqual(check(neighborhood),check(neighborhood))
for(const seed of [7,42])check(generateTown(seed).plan)
console.log('Ground litter geometry, seeded placement and triangle support passed')
