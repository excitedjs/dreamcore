// Infill street life: authored shop/home/shed dressing stays inside the pad,
// remains deterministic and full-only, and shows real seeded variety.
import assert from 'node:assert/strict'
import {begin,finish,M,FX} from '../../src/world/geometry.js'
import {world,child,bits} from '../../src/world/v3/seed.js'
import {emitInfill} from '../../src/world/v3/programs/infill.js'

const render=(comp,yaw,proxy)=>{
  begin({diagnostics:false})
  emitInfill(7.3,-12.8,comp,{},yaw,proxy)
  return finish()
}
const tris=b=>b.meshes.reduce((n,m)=>n+m.index.length/3,0)
const bytes=b=>b.meshes.reduce((n,m)=>n+m.data.length*4,0)
const localPoint=(x,z,lx,lz,yaw)=>{
  const c=Math.cos(yaw),s=Math.sin(yaw),dx=x-lx,dz=z-lz
  return [c*dx-s*dz,s*dx+c*dz]
}
const fxCounts=b=>{
  const c=new Map()
  for(const m of b.meshes)for(let i=0;i<m.data.length;i+=16){
    const fx=Math.round(m.data[i+12]);c.set(fx,(c.get(fx)||0)+1)
  }
  return c
}
const compFor=(use,seed,w=8.2,d=6.1,floors=2)=>{
  const node=child(world(seed),'compound',use,0)
  return {kind:'infill',use,w,d,floors,node,padY:4.7}
}

// Shop dressing: enamel frame, cloth valance, flyers and trade goods.
for(const seed of [0,1,2,3]){
  const comp=compFor('shop',seed),full=render(comp,0,false),far=render(comp,0,true)
  assert.equal(full.collision.length,1)
  assert.equal(full.levels.length,2)
  assert.equal(full.lights.length,0)
  assert.equal(far.collision.length,0)
  assert.equal(far.levels.length,0)
  assert.ok(tris(far)<=42,`shop proxy ${tris(far)} triangles`)
  assert.ok(tris(full)<3000,`shop full ${tris(full)} triangles`)
  assert.ok(bytes(full)<190000,`shop full ${bytes(full)} bytes`)
  const fx=fxCounts(full)
  assert.ok((fx.get(FX.canvas)||0)>=12,'shop awning needs valance/ribs')
  assert.ok((fx.get(FX.paper)||0)>=4,'shop needs pasted bills and goods')
  // Blade sign on two-storey shops, plus the framed shop name.
  assert.ok((fx.get(FX.neon)||0)>0,'upper shop needs a blade sign')
  // Different seeds expose different trades and silhouettes.
}
const tradeSeeds=new Map()
for(let seed=0;seed<32;seed++){
  const node=child(world(seed),'compound','shop',0)
  const trade=bits(node,'infillTrade',0)%8
  if(!tradeSeeds.has(trade))tradeSeeds.set(trade,seed)
}
assert.ok(tradeSeeds.size>=6,`shop trades lack variety: ${tradeSeeds.size}`)
for(const [trade,seed] of tradeSeeds){
  const full=render(compFor('shop',seed),0,false),fx=fxCounts(full)
  assert.ok(tris(full)<3000,`shop trade ${trade} triangles`)
  assert.ok((fx.get(FX.paper)||0)>0,`shop trade ${trade} lacks goods/flyers`)
}

// Home dressing: potted foliage, doormat, house number, laundry/AC upstairs.
for(const seed of [0,1,2,3]){
  const comp=compFor('home',seed),full=render(comp,0,false),far=render(comp,0,true)
  assert.equal(full.collision.length,1)
  assert.equal(full.levels.length,2)
  assert.equal(full.lights.length,0)
  assert.equal(far.collision.length,0)
  assert.ok(tris(far)<=42)
  assert.ok(tris(full)<3000,`home full ${tris(full)} triangles`)
  assert.ok(bytes(full)<180000,`home full ${bytes(full)} bytes`)
  const fx=fxCounts(full)
  assert.ok((fx.get(FX.foliage)||0)>0,'home needs potted plants')
  assert.ok((fx.get(FX.fabric)||0)>0,'home needs a door mat')
  assert.ok((fx.get(FX.cloth)||0)>0||(fx.get(FX.iron)||0)>0,'home needs laundry or AC')
  assert.ok((fx.get(FX.paper)||0)>0,'home needs flyers')
}
// Laundry appears across some upper floors while other seeds stay on AC/curtains.
let laundry=0
for(let seed=0;seed<8;seed++){
  const fx=fxCounts(render(compFor('home',seed),0,false))
  if((fx.get(FX.cloth)||0)>0)laundry++
}
assert.ok(laundry>0&&laundry<8)

// Shed dressing: plank straps, crates/tyres/broom, pasted bills.
for(const seed of [0,1,2,3]){
  const comp=compFor('shed',seed),full=render(comp,0,false),far=render(comp,0,true)
  assert.equal(full.collision.length,1)
  assert.equal(full.levels.length,2)
  assert.equal(far.collision.length,0)
  assert.ok(tris(far)<=42)
  assert.ok(tris(full)<3000,`shed full ${tris(full)} triangles`)
  assert.ok(bytes(full)<160000,`shed full ${bytes(full)} bytes`)
  const fx=fxCounts(full)
  assert.ok((fx.get(FX.paper)||0)>0,'shed needs pasted bills')
  assert.ok(tris(full)>450,`shed ${tris(full)} lacks yard clutter`)
}

// Determinism and pad containment across dimensions, floors and yaws.
for(const use of ['shop','home','shed']){
  for(const seed of [0,5,11]){
    for(const [w,d,floors] of [[4.4,3.6,1],[8.2,6.1,2],[17,10.5,3]]){
      for(const yaw of [0,-.73,Math.PI]){
        const comp=compFor(use,seed,w,d,floors),lx=7.3,lz=-12.8
        const a=render(comp,yaw,false),b=render(comp,yaw,false)
        assert.deepEqual(a,b,`${use} dressing not deterministic`)
        for(const mesh of a.meshes)for(let i=0;i<mesh.data.length;i+=16){
          const [x,z]=localPoint(mesh.data[i],mesh.data[i+2],lx,lz,yaw)
          assert.ok(Math.abs(x)<=w*.5+2e-5&&Math.abs(z)<=d*.5+2e-5,
            `${use} dressing crosses pad at ${x},${z}`)
        }
      }
    }
  }
}
// Facade dressing varies with the seed for every use.
for(const use of ['shop','home','shed']){
  const signatures=new Set()
  for(let seed=0;seed<16;seed++){
    const full=render(compFor(use,seed),0,false)
    const sig=[]
    for(const mesh of full.meshes)for(let i=0;i<mesh.data.length;i+=16){
      const fx=Math.round(mesh.data[i+12])
      if(fx===FX.foliage||fx===FX.cloth||fx===FX.canvas||fx===FX.neon||fx===FX.paper)
        sig.push(fx,Math.round(mesh.data[i]*10),Math.round(mesh.data[i+2]*10))
    }
    signatures.add(sig.slice(0,48).join(','))
  }
  assert.ok(signatures.size>=5,`${use} dressing lacks seeded variety: ${signatures.size}`)
}
console.log('infill-life passed')
