import assert from 'node:assert/strict'
import {FX,M,stride} from '../../src/world/geometry.js'
import {streetFrame} from '../../src/world/v3/alignment.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {world} from '../../src/world/v3/seed.js'
import {streetSurface} from '../../src/world/v3/street-surface.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'

const survey=createSurvey(731,world(731)), {root,frame}=survey
const market=compoundsInBounds(root,28,36,-205,-198).find(c=>c.kind==='market'&&c.frontage===120)
assert.ok(market,'the photographed market must exist')
const marketTile=frame.tileOfDisplay(...frame.pointToDisplay(toQ(market.su),toQ(market.sv)))

function readSurfaces(tile,full){
  const road=streetSurface(), walk=streetSurface(), join=streetSurface(), pad=streetSurface(), base=streetSurface()
  for(const {data,index} of tile.meshes){
    for(let i=0;i<index.length;i+=3){
      const a=index[i]*stride,mat=data[a+11],fx=data[a+12]
      if(data[a+4]<.1||data[a+1]>5.1)continue
      const col=[8,9,10].reduce((value,n)=>value*256+Math.round(data[a+n]*255),0)
      const surface=mat===M.asphalt?road:mat===M.paving?(fx===FX.wet?join:base):
        fx===FX.paver||fx===FX.earth||[0x928e84,0x827f77,0x8c8980].includes(col)?walk:
        [0x736f65,0x858279,0x8d897e,0x837f75].includes(col)?pad:null
      if(!surface)continue
      const positions=[0,1,2].map(k=>data.subarray(index[i+k]*stride,index[i+k]*stride+3))
      surface.add(...positions)
    }
  }
  return {road,walk,join,pad,base,support:full?createSupportSampler(tile.support):null}
}

function probe(u,d,load){
  const f=streetFrame(root,0,u)
  const [x,z]=frame.pointToDisplay(toQ(u-d*f.nx),toQ(f.v-d*f.nv))
  const [i,j]=frame.tileOfDisplay(x,z)
  const [lx,lz]=frame.toTileLocalM(x,z,i,j)
  const {road,walk,join,base,support}=load(i,j)
  // The market emits its whole pad in its owner tile, across the same seam.
  const pad=load(...marketTile).pad.sample(...frame.toTileLocalM(x,z,...marketTile))
  return {road:road.sample(lx,lz),base:base.sample(lx,lz),walk:walk.sample(lx,lz),join:join.sample(lx,lz),
    pad,support:support?.(lx,lz),tile:`${i},${j}`}
}

// The photographed trench runs along the negative-V walk of trunk/ew/0,
// outside the market facing 怀仁堂. The samples cross a 36 m tile seam.
for(const full of [true,false]){
  const tiles=new Map(),sampled=new Set()
  let contacts=0,checked=0
  const load=(i,j)=>{
    const id=`${i},${j}`
    if(!tiles.has(id))tiles.set(id,readSurfaces(compileV3Tile(survey,i,j,full).tile,full))
    return tiles.get(id)
  }
  const mode=full?'full':'proxy'
  for(const u of [28,30,33,34.4,35.5,35.8,36.2,36.45]){
    const asphalt=probe(u,3.9,load),inner=probe(u,4.28,load),outer=probe(u,5.40,load),pad=probe(u,5.88,load)
    assert.ok(asphalt.road!==null&&inner.walk!==null&&outer.walk!==null&&pad.pad!==null,
      `${mode} U=${u} missing a photographed surface`)
    for(const d of [5.49,5.54,5.62,5.69,5.75]){
      const p=probe(u,d,load),top=Math.max(p.join??-Infinity,p.pad??-Infinity)
      assert.ok(top>=Math.min(outer.walk,pad.pad)-.012,
        `${mode} U=${u} d=${d} ditch: top ${top}, walk ${outer.walk}, pad ${pad.pad}`)
      assert.ok(top<=Math.max(outer.walk,pad.pad)+.003,`${mode} U=${u} d=${d} join overtops its edges`)
      if(p.join!==null){
        sampled.add(p.tile)
        contacts++
        if(full)assert.ok(Math.abs(p.support-top)<.012,`join mesh and Walker support disagree at U=${u}, d=${d}`)
      }
      checked++
    }
    assert.ok(Number.isFinite(asphalt.base)&&asphalt.road-asphalt.base>.02,`Missing roadbed below asphalt U=${u}`)
    assert.equal(asphalt.join,null,`${mode} U=${u} join intrudes onto asphalt`)
    for(const d of [4.28,4.55,4.90,5.18,5.40]){
      const p=probe(u,d,load)
      assert.equal(p.join,null,`${mode} U=${u} d=${d} join intrudes into sidewalk bedding`)
    }
  }
  assert.ok(contacts>=20&&sampled.size===2,`${mode} failed to cover the paved slot on both tiles`)
  console.log(`walk joins ${mode} PASS — ${checked} cross-section samples, ${contacts} on grading across ${sampled.size} tiles`)
}
