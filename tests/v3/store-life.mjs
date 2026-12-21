// Full-only storefront stock and notices: real shop variants, safe placement,
// deterministic geometry and a separate per-owner detail budget.
import assert from 'node:assert/strict'
import atlas from '../../assets/atlas.json' with {type:'json'}
import {begin,finish,local,lod,M,FX} from '../../src/world/geometry.js'
import {world,child} from '../../src/world/v3/seed.js'
import {countyPlan,createSurvey} from '../../src/world/v3/county.js'
import {nextCounty} from '../../src/world/v3/settlements.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {shopLayout,highStreet} from '../../src/world/districts/highstreet.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts,emitCommerceCompound,emitStoreLifeDetails} from '../../src/world/v3/programs/commerce.js'

function details(comp,spec,yaw=0){
  begin({diagnostics:false})
  local(0,0,0,yaw,()=>lod(1,()=>emitStoreLifeDetails(comp,spec)))
  return finish()
}
function fingerprint(built){
  let h=2166136261
  for(const mesh of built.meshes)for(const array of [mesh.data,mesh.index]){
    const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength)
    for(const byte of bytes)h=Math.imul(h^byte,16777619)
  }
  return h>>>0
}
const trades=new Set(),civics=new Set(),pictures=new Set(),graphics=new Set()
let peakBytes=0,fixtures=0
for(const kind of ['commerce','market','civicShop'])for(const seed of Array.from({length:24},(_,i)=>i)){
  for(const w of kind==='civicShop'?[23.2]:[19.8,22,27]){
    const node=child(world(seed),'compound',kind,0)
    const comp={node,id:node.id,kind,cohort:seed%6,countyName:'东风',w,d:kind==='civicShop'?14.8:16.4,padY:0}
    const spec=buildCompoundSpec(comp)
    if(kind==='civicShop')civics.add(spec.variant)
    else for(const sh of spec.shops)trades.add(sh.variant)
    const yaw=seed%2?.71:-1.17, built=details(comp,spec,yaw)
    assert.equal(fingerprint(built),fingerprint(details(comp,spec,yaw)),`nondeterministic ${kind} ${seed}`)
    assert.equal(built.collision.length,0)
    assert.equal(built.levels.length,0)
    assert.equal(built.lights.length,0)
    const bytes=built.meshes.reduce((sum,m)=>sum+m.data.length/16*65+m.index.byteLength,0)
    peakBytes=Math.max(peakBytes,bytes)
    assert.ok(bytes<.20*1024*1024,`${kind} extra detail ${bytes} bytes`)
    assert.ok(built.meshes.length&&built.meshes.every(m=>m.detail===1),`${kind} detail not isolated`)
    const cos=Math.cos(yaw),sin=Math.sin(yaw),vertices=[]
    for(const {data} of built.meshes)for(let i=0;i<data.length;i+=16){
      const x=cos*data[i]-sin*data[i+2],z=sin*data[i]+cos*data[i+2]
      assert.ok(Math.abs(x)<=w/2+1e-4&&Math.abs(z)<=comp.d/2+1e-4,
        `${kind} detail outside pad: ${x},${z}`)
      assert.ok(data[i+1]>=-.001,`${kind} buried detail`)
      if(data[i+11]===M.print){
        pictures.add(`${data[i+6]},${data[i+7]}`)
        for(const name of ['shelf',...['offer','ad','flyer'].flatMap(prefix=>Array.from({length:6},(_,i)=>prefix+i))]){
          const [u,v,U,V]=atlas[name]
          if(Math.min(Math.abs(data[i+6]-u),Math.abs(data[i+6]-U))<1e-5&&
             Math.min(Math.abs(data[i+7]-v),Math.abs(data[i+7]-V))<1e-5)graphics.add(name)
        }
      }
      vertices.push([x,data[i+1],z,data[i+12]])
    }
    assert.ok(vertices.some(v=>v[3]===FX.paper),`${kind} has no visible paper or stock`)
    if(kind==='civicShop'){
      assert.ok(vertices.every(([x,y,z])=>Math.abs(x)>2.4||z<3.5||y>2.8),'civic entrance obstructed')
    }else for(const {sh,sx,sz,syaw} of commerceShopLayouts(comp,spec).layouts){
      const {centre,door}=shopLayout({...sh,family:sh.family%5})
      const c=Math.cos(syaw),s=Math.sin(syaw)
      for(const [x,y,z] of vertices){
        const dx=x-sx,dz=z-sz,localX=c*dx-s*dz,localZ=s*dx+c*dz
        assert.ok(!(Math.abs(localX-centre)<door/2+.12&&localZ>2.75&&localZ<5.4&&y<2.5),
          `${kind} ${sh.variant} detail in entrance corridor`)
      }
    }
    fixtures++
  }
}
assert.ok(trades.size>=9,`insufficient trade variety: ${[...trades]}`)
assert.equal(civics.size,3,'post, coop and bookshop variants')
assert.ok(pictures.size>=12,'advertisements should vary between shops')
assert.ok(graphics.has('shelf')&&[...graphics].some(x=>x.startsWith('offer'))&&
  [...graphics].some(x=>x.startsWith('ad'))&&[...graphics].some(x=>x.startsWith('flyer')),
  'authored shelves, offers, advertisements and flyers must be visible')
// The full emitter actually includes the separately budgeted material; proxy
// calls remain collision-free and do not include any of its detail meshes.
for(const kind of ['commerce','market','civicShop']){
  const node=child(world(11),'compound',kind,0)
  const comp={node,id:node.id,kind,cohort:1,countyName:'东风',w:kind==='civicShop'?23.2:24.4,d:kind==='civicShop'?14.8:16.4,padY:0}
  const spec=buildCompoundSpec(comp)
  for(const proxy of [false,true]){
    begin({diagnostics:false});emitCommerceCompound(0,0,comp,spec,0,proxy)
    const out=finish()
    if(proxy)assert.equal(out.collision.length,0)
    else assert.ok(out.meshes.some(m=>m.detail===1&&m.data.some((n,i)=>i%16===12&&n===FX.paper)),`${kind} missing full detail`)
  }
}
// Arch posts come from the compiler's physics-prop extraction. Verify the
// actual merged far tile, including both corners at ground and arch height,
// so a freestanding proxy emitter cannot mask a streaming regression.
{
  const root=world(1),survey=createSurvey(1,root),k=nextCounty(root,0,0,-1),c=countyPlan(root,k,0)
  const market=compoundsInBounds(root,c.seatU-500,c.seatU+400,c.seatV-500,c.seatV+500)
    .find(p=>p.kind==='market'&&p.id.startsWith(c.id+'/'))
  assert.ok(market,'missing real market for proxy arch')
  const [xq,zq]=survey.frame.pointToDisplay(toQ(market.su),toQ(market.sv))
  const x=fromQ(xq),z=fromQ(zq),i=Math.floor(x/36),j=Math.floor(z/36)
  const [a,b]=survey.frame.vecToDisplay(market.faceU,market.faceV)
  const proxy=compileV3Tile(survey,i,j,false),data=proxy.tile.meshes[0].data
  for(const side of [-1,1]){
    // The underside is flush against the public bed and is culled. Check
    // each corner of all four upright faces and the cap independently.
    const base=Array(4).fill(0),top=Array(4).fill(0)
    for(let n=0;n<data.length;n+=16){
      const dx=data[n]-(x-i*36-18),dz=data[n+2]-(z-j*36-18)
      const lx=b*dx-a*dz,lz=a*dx+b*dz,y=data[n+1]
      if(Math.abs(Math.abs(lx-side*2.35)-.19)<.012&&Math.abs(Math.abs(lz-7.6)-.19)<.012&&
        Math.min(Math.abs(y-market.padY),Math.abs(y-market.padY-3.6))<.012){
        const corners=y<market.padY+1?base:top
        corners[(lx>side*2.35?2:0)+(lz>7.6?1:0)]++
      }
    }
    assert.deepEqual(base,[2,2,2,2],`market proxy support ${side} missing or duplicated at ground`)
    assert.deepEqual(top,[3,3,3,3],`market proxy support ${side} missing or duplicated at arch`)
  }
}
// Inspect real condenser grille geometry, not the random choice itself. The
// optional V3 flag includes seed zero; without it the authored per-bay
// behavior continues to produce multiple units on some buildings.
{
  function condensers(seed,v3){
    begin({diagnostics:false})
    highStreet({width:7.5,levels:4,style:1,sign:'noodle',variant:'food',
      family:seed%5,seed,...(v3?{lightingSeed:seed}:{})})
    const built=finish()
    let vertices=0
    for(const {data} of built.meshes)for(let i=0;i<data.length;i+=16)
      if(data[i+11]===M.iron&&data[i+1]>4.22&&data[i+5]>.99&&
        Math.abs(data[i+8]-64/255)<1e-6&&Math.abs(data[i+9]-72/255)<1e-6&&
        Math.abs(data[i+10]-66/255)<1e-6)vertices++
    assert.equal(vertices%4,0,'condenser grille must have four vertices')
    return vertices/4
  }
  let withAir=0,legacyMultiple=0
  for(let seed=0;seed<128;seed++){
    const units=condensers(seed,true)
    assert.ok(units<=1,`V3 shop ${seed} has ${units} AC units`)
    withAir+=+(units>0)
    legacyMultiple+=+(condensers(seed,false)>1)
  }
  assert.ok(withAir>=5&&withAir<128*.3,`V3 AC rarity: ${withAir}/128`)
  assert.ok(legacyMultiple>0,'authored no-flag AC distribution unexpectedly capped')
  assert.equal(condensers(0,true),condensers(0,true),'V3 seed zero must be deterministic')
}
console.log(`store life PASS — ${fixtures} fixtures, ${trades.size} trades, ${civics.size} civic variants, max ${(peakBytes/1024).toFixed(1)} KiB`)
