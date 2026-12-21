// Seasonal floodplain inlets: bounded placement, lake-to-head ordering,
// wet body with a dry tapered head, and clean hydrology far from the branch.
import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {
  floodplainStream,watershedAt,valleyAxisV,basinProfileAt,
} from '../../src/world/v3/watershed.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {siteU} from '../../src/world/v3/sites.js'
import {streetV} from '../../src/world/v3/alignment.js'
import {smooth} from '../../src/world/v3/geology.js'

const SEEDS=[0,42,731,1998,2025,5435,0xffffffff]
let branches=0, empties=0
const lengths=new Set(), mouthWidths=new Set()

for(const seed of SEEDS){
  const root=world(seed)
  for(let j=-4;j<=4;j++)for(let k=-5;k<=5;k++){
    const points=floodplainStream(root,k,j)
    if(!points){empties++;continue}
    branches++
    assert.ok(Array.isArray(points)&&points.length>=2,`Seed ${seed} (${k},${j}) malformed branch`)
    const kP=k*1152
    const {lakeU}=basinProfileAt(root,k,j,kP+585)
    const uCap=Math.min(kP+808,siteU(root,k+1,j)-370)
    let prevS=Infinity
    for(const p of points){
      assert.ok(Number.isFinite(p.u)&&Number.isFinite(p.v)&&Number.isFinite(p.halfW))
      assert.ok(p.halfW>=0)
      assert.ok(p.u>=kP+585-1e-9&&p.u<=uCap+1e-9,`Seed ${seed} (${k},${j}) outside floodplain U window`)
      assert.ok(Math.abs(p.u-lakeU)<=90+1e-9,`Seed ${seed} (${k},${j}) branch left the lake reach`)
      const s=p.v-valleyAxisV(root,j,p.u)
      assert.ok(s>=-344&&s<=0,`Seed ${seed} (${k},${j}) branch not on north bank: s=${s}`)
      assert.ok(s<=prevS+1e-9,`Seed ${seed} (${k},${j}) branch not ordered lake to head`)
      const gap=valleyAxisV(root,j,p.u)-valleyAxisV(root,j-1,p.u)
      assert.ok(-s<=gap/2-110,`Seed ${seed} (${k},${j}) branch too close to northern divide`)
      prevS=s
    }
    const mouth=points[0], head=points[points.length-1]
    assert.ok(mouth.halfW>0,`Seed ${seed} (${k},${j}) mouth has no width`)
    assert.ok(head.halfW<1e-6,`Seed ${seed} (${k},${j}) head did not taper`)
    assert.ok(heightAt(root,mouth.u,mouth.v).wet,`Seed ${seed} (${k},${j}) dry mouth`)
    const body=points[Math.floor(points.length*.55)]
    assert.ok(heightAt(root,body.u,body.v).wet,`Seed ${seed} (${k},${j}) dry branch body`)
    assert.ok(!heightAt(root,head.u,head.v).wet,`Seed ${seed} (${k},${j}) head should be dry`)
    const center=watershedAt(root,body.u,body.v)
    assert.ok(center.channelD<1e-8&&center.streamBank<0,`Seed ${seed} (${k},${j}) missing carved branch channel`)
    // The branch must not flood the valley trunk or influence the basin
    // window edges / far field with a capped channelD.
    for(const p of points)assert.ok(!heightAt(root,p.u,streetV(root,j,p.u)).wet)
    for(const u of [kP+585,kP+808]){
      const ws=watershedAt(root,u,body.v)
      assert.ok(Math.abs(ws.channelD-Math.abs(ws.channelV))<1e-9,`Seed ${seed} (${k},${j}) channelD leaked to window edge`)
    }
    const far=watershedAt(root,kP+585-150,body.v)
    assert.equal(far.streamBank,1e6,`Seed ${seed} (${k},${j}) far streamBank not bounded`)
    assert.ok(Math.abs(far.channelD-Math.abs(far.channelV))<1e-9)
    // Grading by smooth((streamBank-24)/80) must be exactly saturated on
    // both sides of the bbox cutoff (no uplift seam there).
    const farU=kP+585-113
    const nearCut=watershedAt(root,farU,body.v)
    assert.ok(nearCut.streamBank===1e6||smooth((nearCut.streamBank-24)/80)===1)
    lengths.add(Math.round(mouth.v-head.v))
    mouthWidths.add(Math.round(mouth.halfW*100))
  }
}
assert.ok(branches>0,'no floodplain branches were generated')
assert.ok(empties>branches,'floodplain branches are not sparse')
assert.ok(lengths.size>5&&mouthWidths.size>5,'floodplain branches lack variation')
console.log(`v3 floodplain streams PASS (${branches} branches across ${SEEDS.length} seeds)`)
