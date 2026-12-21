import assert from 'node:assert/strict'
import {begin,finish,FX,M,stride} from '../../src/world/geometry.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {emitRiverLife} from '../../src/world/v3/river-life.js'
import {roadAt} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {basinProfileAt,channelAxisV,watershedAt} from '../../src/world/v3/watershed.js'
import {compoundsInBounds,isUrbanPavedAt,padContains} from '../../src/world/v3/zoning.js'

const PALETTE=new Map([
  [M.grain,new Map([0x41443b,0x505044,0x49483b].map(c=>[c,'canopy']))],
  [M.iron,new Map([0x697171,0x79776b,0x727f7c].map(c=>[c,'pail']))],
  [M.wood,new Map([[0x75613e,'pole']])],
  [M.stone,new Map([0x898a79,0x777c6c,0x9a9582].map(c=>[c,'stone']))],
  [M.plain,new Map([0x657e47,0x768a50,0x526e46].map(c=>[c,'lily']))],
])
const emptyCounts=()=>({canopy:0,pail:0,pole:0,cloth:0,stone:0,lily:0})
const triangles=result=>result.meshes.reduce((n,m)=>n+m.index.length/3,0)

function render(s,b,full,compounds){
  begin({diagnostics:false})
  emitRiverLife(s,b,full,compounds)
  return finish()
}

function localDetails(result){
  const points=[]
  for(const {data} of result.meshes)for(let i=0;i<data.length;i+=stride){
    const color=(Math.round(data[i+8]*255)<<16)|(Math.round(data[i+9]*255)<<8)|Math.round(data[i+10]*255)
    const kind=data[i+12]===FX.cloth?'cloth':PALETTE.get(data[i+11])?.get(color)
    if(kind)points.push({kind,x:data[i],y:data[i+1],z:data[i+2]})
  }
  return points
}

function tileSites(s){
  const {root,frame}=s, plan=townPlan(root,0,0)
  const tiles=new Map()
  const add=(u,v,lake)=>{
    const [i,j]=frame.tileOfDisplay(...frame.pointToDisplay(toQ(u),toQ(v)))
    tiles.set(`${i}/${j}`,{i,j,lake})
  }
  for(const street of plan.streets){
    if(street.v!==plan.bank&&street.v!==plan.opposite)continue
    for(let u=street.lo-9;u<street.hi+9;u+=8){
      const axis=channelAxisV(root,0,u), {halfW}=watershedAt(root,u,axis)
      for(const offset of [halfW-2,halfW+7])add(u,axis+Math.sign(street.v)*offset,false)
    }
  }
  const {lakeU}=basinProfileAt(root,0,0,0)
  for(let u=lakeU-49;u<=lakeU+49;u+=8){
    const axis=channelAxisV(root,0,u), {halfW}=watershedAt(root,u,axis)
    for(const side of [-1,1])for(const offset of [halfW-2,halfW+2])add(u,axis+side*offset,true)
  }
  return tiles.values()
}

const totals=emptyCounts()
let dryGround=0, floatingPads=0, peak=0, unadornedDocks=0, decoratedTiles=0, lakeSeeds=0
for(const seed of [0,5,42,731,1998,2025,0xffffffff]){
  const s=createSurvey(seed,world(seed)),{root,frame}=s
  let verifiedLine=false,verifiedLake=false,recreated=false
  for(const {i,j,lake} of tileSites(s)){
    const b=frame.tileBoundsDisplay(i,j)
    const a=frame.pointToSurvey(b.x0,b.z0).map(fromQ),d=frame.pointToSurvey(b.x1,b.z1).map(fromQ)
    const compounds=compoundsInBounds(root,Math.min(a[0],d[0])-22,Math.max(a[0],d[0])+22,
      Math.min(a[1],d[1])-22,Math.max(a[1],d[1])+22)
    const full=render(s,b,true,compounds), proxy=render(s,b,false,compounds)
    const details=localDetails(full), kinds=new Set(details.map(p=>p.kind))
    assert.equal(localDetails(proxy).length,0)
    assert.ok(triangles(proxy)<=400&&triangles(full)<=3000)
    assert.equal(full.collision.length,full.levels.reduce((n,[,,,,d])=>n+6+Math.ceil((d-.60)/.45),0))
    assert.equal(full.lights.length,0)
    peak=Math.max(peak,triangles(full))
    if(full.levels.length&&!kinds.has('canopy')&&!kinds.has('pail')&&!kinds.has('cloth'))unadornedDocks++
    if(!details.length)continue
    decoratedTiles++
    if(!recreated){
      assert.deepEqual(render(s,b,true,compounds),full)
      recreated=true
    }
    for(const p of details){
      const {kind,x,y,z}=p
      totals[kind]++
      assert.ok(Math.abs(x)<18&&Math.abs(z)<18)
      const [u,v]=frame.pointToSurvey(b.cx+toQ(x),b.cz+toQ(z)).map(fromQ)
      const rd=roadAt(root,u,v)
      assert.ok(rd.kind==='none'||rd.dist>rd.halfW+1.1,`${kind} obstructs a road`)
      assert.ok(!isUrbanPavedAt(root,u,v),`${kind} obstructs a paved path`)
      assert.ok(!compounds.some(c=>padContains(c,u,v,.9)),`${kind} obstructs a pad`)
      const ws=watershedAt(root,u,v)
      if(kind==='lily')assert.ok(Math.abs(y-ws.stageY-.014)<.004)
      if(kind==='canopy'||kind==='pail'){
        assert.ok(y>ws.stageY+.18&&ws.channelD<ws.halfW)
        assert.ok(full.levels.some(([dx,,dz,w,d,c,si])=>{
          const localX=(x-dx)*c-(z-dz)*si,localZ=(x-dx)*si+(z-dz)*c
          return Math.abs(localX)>w+.2&&Math.abs(localZ-d)<.90
        }),`${kind} must sit in the boat beside its dock`)
      }
    }
    if((!verifiedLine&&kinds.has('pole'))||(!verifiedLake&&lake&&kinds.has('lily'))){
      const layer=compileV3Tile(s,i,j,true)
      const ground=createSupportSampler(layer.tile.support)
      for(const {kind,x,y,z} of details){
        if(kind==='pole'&&Math.abs(y-ground(x,z))<.047)dryGround++
        if(kind==='lily'){
          assert.equal(ground(x,z),-Infinity,'A lily pad must float over water')
          floatingPads++
        }
      }
      if(kinds.has('pole'))verifiedLine=true
      if(lake&&kinds.has('lily'))verifiedLake=true
    }
    if(lake)assert.ok(!full.levels.length&&!kinds.has('cloth')&&!kinds.has('canopy'))
  }
  if(verifiedLake)lakeSeeds++
}

assert.ok(Object.values(totals).every(n=>n>0),JSON.stringify(totals))
assert.ok(dryGround>=12&&floatingPads>=40&&unadornedDocks>=5&&lakeSeeds>=3)
console.log('v3 riverside detail PASS', {decoratedTiles,lakeSeeds,dryGround,floatingPads,unadornedDocks,peak,...totals})
