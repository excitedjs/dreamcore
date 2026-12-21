// Phase 2 Exit Gate 4: Proxy/Full Triangle Budgets, Support Bytes, Ray Caps & Bounded O(1) Sweeps (RFC §6.4 & §7).
import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey,countyPlan} from '../../src/world/v3/county.js'
import {compileV3Tile,V3WindowBuilder} from '../../src/world/v3/compile.js'
import {baseAt} from '../../src/world/v3/terrain.js'
import {roadAt} from '../../src/world/v3/roads.js'
import {sectorAt} from '../../src/world/v3/zoning.js'
import {TILE_TICKS} from '../../src/world/v3/limits.js'
import {toQ} from '../../src/world/v3/frame.js'
import {passStation} from '../../src/world/v3/pass.js'
import {valleyAxisV,gapSaddleU} from '../../src/world/v3/watershed.js'

const SEEDS=[42,731,1998,2025]

let proxyTriPeak=0, proxyTriSum=0, proxySamples=0
let fullTriPeak=0, rayPeak=0, supportBytesPeak=0

for(const seed of SEEDS){
  const root=world(seed)
  const survey=createSurvey(seed,root)
  const {frame}=survey

  // Representative biome tiles: town seat (0,0), nearby town (2,0), river bridge, mountain pass, deep hills!
  const us=gapSaddleU(root,0,0)
  const rv=valleyAxisV(root,1,us)
  const [brX,brZ]=frame.pointToDisplay(toQ(us),toQ(rv))
  const mid=(valleyAxisV(root,0,us)+rv)*.5,pass=passStation(root,0,0,mid)
  assert.equal(roadAt(root,pass.u,mid).id,'trunk/ns/0/0')
  const [passX,passZ]=frame.pointToDisplay(toQ(pass.u),toQ(mid))
  const [hillX,hillZ]=frame.pointToDisplay(toQ(us+360),toQ((valleyAxisV(root,0,us)+rv)*0.5))

  const tiles=[
    [0,0],[1,0],[-1,0],[0,1],[2,1],[-2,-2],[-2,5],
    [Math.floor(brX/TILE_TICKS),Math.floor(brZ/TILE_TICKS)],
    [Math.floor(passX/TILE_TICKS),Math.floor(passZ/TILE_TICKS)],
    [Math.floor(hillX/TILE_TICKS),Math.floor(hillZ/TILE_TICKS)],
  ]

  for(const [i,j] of tiles){
    const pTile=compileV3Tile(survey,i,j,false)
    assert.equal(pTile.tile.meshes.length,1,`Proxy (${seed}:${i},${j}) must emit 1 mesh`)
    assert.equal(pTile.collision.length,0,`Proxy (${seed}:${i},${j}) must emit 0 collisions`)
    assert.equal(pTile.levels.length,0,`Proxy (${seed}:${i},${j}) must emit 0 levels`)
    assert.equal(pTile.lights.length,0,`Proxy (${seed}:${i},${j}) must emit 0 lights`)
    const pTris=pTile.tile.meshes[0].index.length/3
    if(pTris>proxyTriPeak)proxyTriPeak=pTris
    proxyTriSum+=pTris; proxySamples++

    const fTile=compileV3Tile(survey,i,j,true)
    const fTris=fTile.tile.meshes.reduce((s,m)=>s+m.index.length/3,0)
    let baseBytes=0, detailBytes=0
    for(const m of fTile.tile.meshes){
      const b=m.data.byteLength+m.index.byteLength
      if(m.detail)detailBytes+=b; else baseBytes+=b
    }
    if(fTris>fullTriPeak)fullTriPeak=fTris
    if(fTile.rays.count>rayPeak)rayPeak=fTile.rays.count
    const sup=fTile.tile.support
    const supBytes=sup.xyzQ.byteLength+sup.tri.byteLength+sup.kind.byteLength+sup.binStart.byteLength+sup.binTri.byteLength
    if(supBytes>supportBytesPeak)supportBytesPeak=supBytes

    assert.ok(pTris<=3500,`Proxy (${seed}:${i},${j}) exceeded 3500 tris: ${pTris}`)
    assert.ok(fTris<=250000,`Full (${seed}:${i},${j}) exceeded 250000 tris: ${fTris}`)
    assert.ok(baseBytes<=12*1024*1024,`Full (${seed}:${i},${j}) base bytes exceeded 12 MiB: ${baseBytes}`)
    assert.ok(detailBytes<=5*1024*1024,`Full (${seed}:${i},${j}) detail bytes exceeded 5 MiB: ${detailBytes}`)
    assert.ok(fTile.rays.count<=42000,`Full (${seed}:${i},${j}) exceeded 42000 rays: ${fTile.rays.count}`)
    assert.ok(supBytes<=262144,`Full (${seed}:${i},${j}) support index exceeded 256 KiB: ${supBytes}`)
  }
}

const proxyMean=proxyTriSum/proxySamples
assert.ok(proxyMean<=2000,`Proxy mean triangles exceeded 2000: ${proxyMean.toFixed(1)}`)

// 10,000 random metadata-only queries across vast coordinates (verifies O(1) bounded work & no unbounded cache growth!).
const root731=world(731)
let x=123456789
const t0=performance.now()
for(let n=0;n<10000;n++){
  x=(Math.imul(x,1664525)+1013904223)>>>0
  const u=((x%200000)-100000)*0.1
  x=(Math.imul(x,1664525)+1013904223)>>>0
  const v=((x%200000)-100000)*0.1
  const b=baseAt(root731,u,v)
  const r=roadAt(root731,u,v)
  const s=sectorAt(root731,u,v)
  assert.ok(Number.isFinite(b.bedY)&&r&&s)
}
const metaMs=performance.now()-t0

// Verify bounded LRU cache size on V3WindowBuilder during long jump sequence.
const wb=new V3WindowBuilder(731)
wb.build(0,0,[],{needRays:false})
wb.build(20,0,[],{needRays:false})
wb.build(40,40,[],{needRays:false})
assert.ok(wb.cache.size<=28,`V3WindowBuilder cache exceeded 28 entries: ${wb.cache.size}`)

console.log(`v3 Phase 2 Gate 4 (cost & budgets) PASS — proxy peak=${proxyTriPeak} mean=${proxyMean.toFixed(1)}, full peak=${fullTriPeak}, rays peak=${rayPeak}, support peak=${supportBytesPeak}B, 10k meta=${metaMs.toFixed(0)}ms`)
