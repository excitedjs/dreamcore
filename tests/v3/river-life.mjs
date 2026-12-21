import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {begin,finish,FX,M,stride} from '../../src/world/geometry.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {BASIN_PITCH as P} from '../../src/world/v3/limits.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {emitRiverLife} from '../../src/world/v3/river-life.js'
import {roadAt} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'
import {settlementRank} from '../../src/world/v3/settlements.js'
import {siteU} from '../../src/world/v3/sites.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {valleyAxisV,watershedAt} from '../../src/world/v3/watershed.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'

const seeds=[0,5,42,731,1998,2025,0xffffffff]
const timberHull=new Set([0x775039,0x535d4c,0x686151,0x76634e])
const triCount=m=>m.meshes.reduce((sum,b)=>sum+b.index.length/3,0)

function emit(s,b,full,compounds){
  begin({diagnostics:false})
  emitRiverLife(s,b,full,compounds)
  return finish()
}

function compoundsFor(s,b){
  const a=s.frame.pointToSurvey(b.x0,b.z0).map(fromQ), c=s.frame.pointToSurvey(b.x1,b.z1).map(fromQ)
  return compoundsInBounds(s.root,Math.min(a[0],c[0])-22,Math.max(a[0],c[0])+22,
    Math.min(a[1],c[1])-22,Math.max(a[1],c[1])+22)
}

function inspectGeometry(s,b,result){
  let above=0, below=0, reedRoots=0
  for(const {data} of result.meshes)for(let o=0;o<data.length;o+=stride){
    const x=data[o], y=data[o+1], z=data[o+2]
    assert.ok(Math.abs(x)<18&&Math.abs(z)<18,'Geometry must fit its owner tile')
    const reed=data[o+12]===FX.blade&&data[o+7]===1
    const r=Math.round(data[o+8]*255), g=Math.round(data[o+9]*255), blue=Math.round(data[o+10]*255)
    const hull=data[o+11]===M.wood&&timberHull.has((r<<16)|(g<<8)|blue)
    if(!reed&&!hull)continue
    const [u,v]=s.frame.pointToSurvey(b.cx+toQ(x),b.cz+toQ(z)).map(fromQ)
    const road=roadAt(s.root,u,v)
    assert.ok(road.kind==='none'||road.dist>road.halfW+.9,'Reed or boat obstructs a road')
    const h=heightAt(s.root,u,v)
    if(reed){
      reedRoots++
      // Analytic heights differ slightly from the rendered 3 m triangles on a bank.
      assert.ok(Math.abs(y-h.bedY)<.22,'Reed roots must be buried at the shore')
    }else{
      assert.ok(y>h.bedY-.055,'Hull intersects the channel bed')
      if(y<h.stageY-.03)below++
      if(y>h.stageY+.11)above++
    }
  }
  assert.equal(above>0,below>0,'Hull must both displace water and show freeboard')
  return {boat:above>0,reedRoots}
}

function testWalking(s,i,j,dock){
  const tile=compileV3Tile(s,i,j,true)
  const terrain=createSupportSampler(tile.tile.support)
  const [x,y,z,w,d,c,si,rise]=dock
  assert.ok(tile.levels.some(ground=>ground.every((value,i)=>value===dock[i])),'Compiler dropped the dock level')
  const point=(xx,zz)=>[x+xx*c+zz*si,z-xx*si+zz*c]
  const start=point(0,-d-.22), end=point(0,d-.14)
  const walker=new Walker({collision:tile.collision,levels:tile.levels,surfaces:[terrain],travelLimit:18})
  let h=walker.floor(...start,Infinity)
  assert.ok(Number.isFinite(h),'Dock approach lacks dry terrain support')
  assert.ok(y-rise/2-h<=.26,'The bank entry step is too high')
  assert.equal(terrain(...end),-Infinity,'Dock end should be over water')
  const steps=Math.ceil(2*d/.085)
  for(let i=1;i<=steps;i++){
    const t=i/steps, a=start[0]+(end[0]-start[0])*t, b=start[1]+(end[1]-start[1])*t
    const [px,py,pz]=walker.resolve(a,b,h)
    assert.ok(Math.hypot(px-a,pz-b)<.001,'A collision blocks the clear dock centerline')
    assert.ok(Number.isFinite(py)&&Math.abs(py-h)<=.26,'Dry to dock transition failed')
    h=py
  }
  assert.ok(Math.abs(h-(y+(d-.14)*rise/(2*d)))<.002)
  const [railX,railZ]=point(-w+.11,-d+1.13)
  const [rx,,rz]=walker.resolve(railX,railZ,walker.floor(railX,railZ,Infinity))
  assert.ok(Math.hypot(rx-railX,rz-railZ)>.10,'Walker must hit the visible railing')
}

function checkRotatedReedClearance(s,b,compounds,detail){
  const roots=function*(result){
    for(const {data} of result.meshes)for(let o=0;o<data.length;o+=stride){
      if(data[o+12]===FX.blade&&data[o+7]===1)yield [data[o],data[o+2]]
    }
  }
  const point=roots(detail).next().value
  if(!point)return false
  const [x,z]=point
  const [u,v]=s.frame.pointToSurvey(b.cx+toQ(x),b.cz+toQ(z)).map(fromQ)
  const faceU=Math.sin(.57), faceV=Math.cos(.57)
  const pad={su:u-7*faceV,sv:v+7*faceU,w:16,d:1.4,faceU,faceV}
  const blocked=emit(s,b,true,[...compounds,pad])
  for(const [x2,z2] of roots(blocked)){
    assert.ok(Math.hypot(x2-x,z2-z)>.002,'A reed grew through a diagonal pad')
  }
  return true
}

function checkRegionalBanks(s){
  const {root,frame}=s
  let docks=0, reeds=0, shiftedU=0, shiftedV=0, walked=false
  const addresses=[[-1,1],[1,-1],[1,1],[-1,-1],[0,1],[0,-1],[-2,0],[2,0],[-2,1],[2,-1],[-1,2],[1,-2],[-3,-1],[3,1]]
  const candidates=addresses.flatMap(([k,row])=>{
    if(settlementRank(root,k,row)==='village')return []
    const town=siteU(root,k,row), axis=valleyAxisV(root,row,town)
    if(Math.abs(town-k*P)<=80&&Math.abs(axis-row*P)<=100)return []
    const plan=townPlan(root,k,row)
    const quays=plan.streets.filter(street=>street.v===plan.bank||street.v===plan.opposite)
    return quays.length?[{k,row,quays}]:[]
  })
  for(const {k,row,quays} of candidates.slice(0,2)){
    const from=Math.min(...quays.map(street=>street.lo)), to=Math.max(...quays.map(street=>street.hi))
    const addresses=new Set()
    for(let u=from+2;u<=to;u+=12){
      const axis=valleyAxisV(root,row,u), {halfW}=watershedAt(root,u,axis)
      for(const side of [-1,1])for(const distance of [halfW-2,halfW+7]){
        const v=axis+side*distance
        const [i,j]=frame.tileOfDisplay(...frame.pointToDisplay(toQ(u),toQ(v))), key=`${i}/${j}`
        if(addresses.has(key))continue
        addresses.add(key)
        const b=frame.tileBoundsDisplay(i,j)
        const [u0,v0]=frame.pointToSurvey(b.x0,b.z0).map(fromQ), [u1,v1]=frame.pointToSurvey(b.x1,b.z1).map(fromQ)
        const oldU=Math.min(u0,u1)>k*P+213||Math.max(u0,u1)<k*P-366
        const oldV=Math.min(v0,v1)>row*P+79||Math.max(v0,v1)<row*P-79
        if(!oldU&&!oldV)continue
        const compounds=compoundsFor(s,b), detail=emit(s,b,true,compounds), proxy=emit(s,b,false,compounds)
        const count=triCount(detail)
        assert.ok(count<=12000&&triCount(proxy)<=400)
        if(count&&oldU)shiftedU++
        if(count&&oldV)shiftedV++
        reeds+=inspectGeometry(s,b,detail).reedRoots
        docks+=detail.levels.length
        if(!walked&&detail.levels.length){
          testWalking(s,i,j,detail.levels[0])
          walked=true
        }
      }
    }
  }
  return {docks,reeds,shiftedU,shiftedV,walked}
}

function checkVillageBanks(s){
  const {root,frame}=s
  let villages=0
  for(const [k,row] of [[-2,0],[-1,0],[1,0],[2,0],[-1,1],[0,1],[1,1],[-1,-1],[0,-1],[1,-1]]){
    if(settlementRank(root,k,row)!=='village')continue
    const town=siteU(root,k,row)
    const plan=townPlan(root,k,row)
    assert.ok(!plan.streets.some(street=>street.v!==120||street.hi>street.lo)&&!plan.crossings.length,
      'Villages have no urban quays or bridges')
    const addresses=new Set()
    for(const u of [town-42,town,town+42])for(const side of [-1,1]){
      const axis=valleyAxisV(root,row,u)
      const v=axis+side*(watershedAt(root,u,axis).halfW+2)
      const [i,j]=frame.tileOfDisplay(...frame.pointToDisplay(toQ(u),toQ(v))), key=`${i}/${j}`
      if(addresses.has(key))continue
      addresses.add(key)
      const b=frame.tileBoundsDisplay(i,j), compounds=compoundsFor(s,b)
      for(const full of [false,true]){
        const result=emit(s,b,full,compounds)
        assert.ok(!result.meshes.length&&!result.collision.length&&!result.levels.length,'An unplanned quay emitted urban river props')
      }
    }
    if(++villages===2)break
  }
  return villages
}

let totalDocks=0,totalBoats=0,totalReeds=0,peakProxy=0,peakFull=0,probes=0
let regionalDocks=0,regionalReeds=0,regionalU=0,regionalV=0,regionalWalks=0
let ruralBanks=0
for(const seed of seeds){
  const root=world(seed), s=createSurvey(seed,root), {frame}=s, plan=townPlan(root,0,0)
  const addresses=new Map()
  for(let u=-360;u<=210;u+=10)for(const dv of [-26,-9,9,26]){
    const [i,j]=frame.tileOfDisplay(...frame.pointToDisplay(toQ(u),toQ(valleyAxisV(root,0,u)+dv)))
    addresses.set(`${i}/${j}`,[i,j])
  }
  let docks=0,boats=0,central=false,walked=false,rotated=false
  const banks=new Set()
  for(const [i,j] of addresses.values()){
    const b=frame.tileBoundsDisplay(i,j), compounds=compoundsFor(s,b)
    const proxy=emit(s,b,false,compounds), detail=emit(s,b,true,compounds)
    const proxyTris=triCount(proxy), fullTris=triCount(detail)
    assert.ok(proxyTris<=400&&fullTris<=12000,`Budget exceeded at seed ${seed} tile ${i},${j}`)
    assert.ok(!proxy.collision.length&&!proxy.levels.length&&!proxy.lights.length)
    peakProxy=Math.max(peakProxy,proxyTris);peakFull=Math.max(peakFull,fullTris)
    const usable=inspectGeometry(s,b,detail)
    if(!rotated&&usable.reedRoots)rotated=checkRotatedReedClearance(s,b,compounds,detail)
    boats+=Number(usable.boat);totalReeds+=usable.reedRoots
    for(const dock of detail.levels){
      docks++
      const [x,,z]=dock
      const [u,v]=frame.pointToSurvey(b.cx+toQ(x),b.cz+toQ(z)).map(fromQ)
      assert.ok(Math.abs(u-plan.bridgeU)>11.9,'A dock crowds the bridge abutment')
      banks.add(Math.sign(v-valleyAxisV(root,0,u)))
      if(Math.abs(u-plan.bridgeU)<34)central=true
      if(!walked){
        testWalking(s,i,j,dock)
        assert.deepEqual(emit(s,b,true,compounds),detail,'A tile has to regenerate bit-identically')
        walked=true;probes++
      }
    }
  }
  assert.ok(docks>=5&&boats>=4&&central,`Sparse riverfront for seed ${seed} (${docks} docks, ${boats} moored-boat tiles, central ${central})`)
  assert.equal(banks.size,2,`Both banks need access on seed ${seed}`)
  assert.ok(rotated,'Missing diagonal reed exclusion case')
  totalDocks+=docks;totalBoats+=boats
  const regional=checkRegionalBanks(s)
  regionalDocks+=regional.docks; regionalReeds+=regional.reeds; regionalU+=regional.shiftedU; regionalV+=regional.shiftedV
  regionalWalks+=Number(regional.walked)
  ruralBanks+=checkVillageBanks(s)
}
assert.ok(regionalU>=3&&regionalV>=10&&regionalDocks>=8&&regionalReeds>=90&&regionalWalks>=3,
  `Regional coverage: ${regionalU} U tiles, ${regionalV} V tiles, ${regionalDocks} docks, ${regionalReeds} reeds, ${regionalWalks} walks`)
assert.ok(ruralBanks>=7,`Only ${ruralBanks} village sites checked`)
console.log(`v3 river life PASS — ${totalDocks} docks, ${totalBoats} moored-boat tiles, ${totalReeds} reed roots, ${probes} Walker traversals, layer peak ${peakProxy} proxy / ${peakFull} full triangles`)
console.log(`v3 regional river life PASS — ${regionalDocks} docks, ${regionalReeds} reed roots, ${regionalWalks} Walker traversals and ${regionalU} U / ${regionalV} V shifted tiles beyond the old town bounds`)
console.log(`v3 village river banks PASS — ${ruralBanks} sites without urban quays`)
