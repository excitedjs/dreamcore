// Phase 2 Exit Gate 1: Continuous L0 Terrain, Watershed Monotonicity & Ecology Distribution (RFC §7).
import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {Q,BASIN_PITCH,REGION_PITCH} from '../../src/world/v3/limits.js'
import {valleyAxisV,channelAxisV,alluvialShelf,basinProfileAt,watershedAt,gapSaddleU} from '../../src/world/v3/watershed.js'
import {streetV} from '../../src/world/v3/alignment.js'
import {passStation} from '../../src/world/v3/pass.js'
import {baseAt,heightAt} from '../../src/world/v3/terrain.js'
import {countyPlan} from '../../src/world/v3/county.js'
import {siteU} from '../../src/world/v3/sites.js'
import {passOpen} from '../../src/world/v3/settlements.js'

const SEEDS=[0,42,731,1998,2025,0xffffffff]
const TICK=1/Q

for(const seed of SEEDS){
  const root=world(seed)

  // Follow the wet channel itself through the floodplain, including reaches
  // whose centres no longer coincide with the valley or the road bench.
  let displaced=0
  for(const j of [-1,0,1]){
    for(let u=-2500;u<=2500;u+=32){
      const v=channelAxisV(root,j,u), water=heightAt(root,u,v)
      assert.ok(water.wet&&water.ws.channelD<1e-8,`Seed ${seed} lost channel at ${u},${v}`)
      assert.ok(!heightAt(root,u,streetV(root,j,u)).wet,`Seed ${seed} flooded trunk at ${u}, row ${j}`)
      if(Math.abs(v-water.ws.axisV)>30)displaced++
    }
    for(let k=-2;k<=2;k++){
      const bridge=gapSaddleU(root,k,j-1), u=k*BASIN_PITCH
      assert.equal(channelAxisV(root,j,bridge),valleyAxisV(root,j,bridge))
      assert.ok(Math.abs(channelAxisV(root,j,u-TICK)-channelAxisV(root,j,u+TICK))<.01)
      assert.ok(Math.abs(alluvialShelf(root,u-TICK,j)-alluvialShelf(root,u+TICK,j))<.001)
    }
  }
  assert.ok(displaced>0,`Seed ${seed} has no independent river meander`)

  // 1. Watershed monotonicity: every active valley reach strictly descends to its level lake!
  for(const [k,j] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){
    const p0=basinProfileAt(root,k,j,k*BASIN_PITCH+1)
    const lakeU=p0.lakeU
    let prev=Infinity
    for(let step=0;step<=40;step++){
      const u=k*BASIN_PITCH+(lakeU-k*BASIN_PITCH)*(step/40)
      const prof=basinProfileAt(root,k,j,u)
      assert.ok(prof.stageY<=prev+1e-9,`Seed ${seed} basin (${k},${j}) west reach rose at u=${u}: ${prev} -> ${prof.stageY}`)
      prev=prof.stageY
    }
    prev=Infinity
    for(let step=0;step<=40;step++){
      const u=(k+1)*BASIN_PITCH-((k+1)*BASIN_PITCH-lakeU)*(step/40)
      const prof=basinProfileAt(root,k,j,u)
      assert.ok(prof.stageY<=prev+1e-9,`Seed ${seed} basin (${k},${j}) east reach rose at u=${u}: ${prev} -> ${prof.stageY}`)
      prev=prof.stageY
    }
    // Named level lake flatness across r <= 90 m.
    const lakeC=basinProfileAt(root,k,j,lakeU)
    for(const du of [-89,-45,0,45,89]){
      const p=basinProfileAt(root,k,j,lakeU+du)
      assert.equal(p.isLake,true)
      assert.ok(Math.abs(p.stageY-lakeC.lakeStage)<1e-12,`Lake stage not level at du=${du}`)
    }
  }

  // 2. +/-1 tick continuity across geology knots (4608 m), basin divides (1152 m), valley midpoints & lakeshores!
  let saddleV=BASIN_PITCH/2
  for(let i=0;i<12;i++){
    const {u}=passStation(root,0,0,saddleV)
    saddleV=(valleyAxisV(root,0,u)+valleyAxisV(root,1,u))*0.5
  }
  const saddleU=passStation(root,0,0,saddleV).u
  const seamTests=[
    // Geology knot crossings
    [REGION_PITCH,500,'u'],
    [1200,REGION_PITCH,'v'],
    // Basin divide crossings
    [BASIN_PITCH,240,'u'],
    [0,240,'u'],
    // Valley midpoint (actual row gap between j=0 and j=1)
    [400,(valleyAxisV(root,0,400)+valleyAxisV(root,1,400))*0.5,'v'],
    [saddleU,saddleV,'v'],
    // Riverbank & channel edges
    [180,valleyAxisV(root,0,180)+watershedAt(root,180,valleyAxisV(root,0,180)).halfW,'v'],
    [180,valleyAxisV(root,0,180)+watershedAt(root,180,valleyAxisV(root,0,180)).halfW+24,'v'],
  ]
  for(const [u,v,axis] of seamTests){
    const a=baseAt(root,axis==='u'?u-TICK:u,axis==='v'?v-TICK:v)
    const b=baseAt(root,axis==='u'?u+TICK:u,axis==='v'?v+TICK:v)
    const jump=Math.abs(b.bedY-a.bedY)
    assert.ok(jump<0.01,`Seed ${seed} discontinuity at (${u},${v}) axis=${axis}: jump=${jump} m`)
  }
  // The natural saddle may now have a cross-slope. Check the actual
  // pass and both rails for dry ground at the top of the divide.
  for(const du of [-3.4,0,3.4]){
    const u=saddleU+du, floor=baseAt(root,u,saddleV)
    assert.ok(!floor.wet&&floor.bedY>floor.floodY&&floor.bedY<14,
      `Seed ${seed} natural pass elevation ${floor.bedY}`)
  }

  // 3. Long perpendicular mountain transect: real relief, exposed rock patches, zero 1-sample spikes!
  let minY=Infinity, maxY=-Infinity, maxGrad=0, rockCount=0, wetCount=0, total=0
  const uTran=gapSaddleU(root,0,0)+360 // Away from saddle -> full mountain range!
  let prevY=null, prevSlope=null
  for(let v=-200;v<=1200;v+=12){
    const s=baseAt(root,uTran,v)
    if(s.bedY<minY)minY=s.bedY
    if(s.bedY>maxY)maxY=s.bedY
    if(s.grad12>maxGrad)maxGrad=s.grad12
    if(s.exposure>0.45)rockCount++
    if(s.wet)wetCount++
    total++
    if(prevY!==null){
      const slope=(s.bedY-prevY)/12
      if(prevSlope!==null){
        assert.ok(Math.abs(slope-prevSlope)<0.65,`Seed ${seed} isolated terrain spike at v=${v}: dSlope=${Math.abs(slope-prevSlope)}`)
      }
      prevSlope=slope
    }
    prevY=s.bedY
    // No unsupported inland water outside channel halfW+0.5!
    const ws=watershedAt(root,uTran,v)
    if(s.wet)assert.ok(ws.channelD<=ws.halfW+0.6,`Seed ${seed} unsupported inland water at d=${ws.channelD} > halfW=${ws.halfW}`)
  }
  assert.ok(maxY-minY>14,`Seed ${seed} terrain too flat: relief=${maxY-minY}`)
  assert.ok(maxGrad>0.12,`Seed ${seed} missing hills: maxGrad=${maxGrad}`)
  assert.ok(wetCount>0,`Seed ${seed} missing river channel`)

  // 4. County seat guaranteed dry low-gradient shelf on every seed!
  const home=countyPlan(root,0,0)
  const seatS=baseAt(root,home.seatU,home.seatV)
  assert.equal(seatS.wet,false,`Seed ${seed} county seat is wet!`)
  assert.ok(seatS.bedY>=seatS.floodY+0.55,`Seed ${seed} county seat too close to flood stage`)
  assert.ok(seatS.grad12<=0.10,`Seed ${seed} county seat too steep: grad12=${seatS.grad12}`)
}

// Both sides of a compressed regional gap have reached the same mountain
// field before watershedAt switches the nearest row.
let shortest
for(let seed=0;seed<64;seed++){
  const root=world(seed)
  for(const [k,j] of [[2,2],[-1,-2],[-1,-1]]){
    const u=siteU(root,k,j)+50
    const low=valleyAxisV(root,j,u), high=valleyAxisV(root,j+1,u)
    const gap=high-low
    if(!shortest||gap<shortest.gap)shortest={root,u,mid:(high+low)/2,gap}
  }
}
assert.ok(shortest.gap<850,'test must exercise a compressed valley gap')
for(const v of [shortest.mid-6,shortest.mid+6])assert.equal(heightAt(shortest.root,shortest.u,v).tRange,1)
assert.ok(Math.abs(heightAt(shortest.root,shortest.u,shortest.mid-TICK).bedY-
  heightAt(shortest.root,shortest.u,shortest.mid+TICK).bedY)<.01)

// Switching the nearest saddle from open to closed must not show a seam or
// a crest-offset jump in the mountain field between those saddles.
const seamRoot=world(42)
const seamK=[0,1,2,3,4].find(k=>passOpen(seamRoot,k,0)!==passOpen(seamRoot,k+1,0))
assert.notEqual(seamK,undefined)
const uSeam=(gapSaddleU(seamRoot,seamK,0)+gapSaddleU(seamRoot,seamK+1,0))/2
const vSeam=(valleyAxisV(seamRoot,0,uSeam)+valleyAxisV(seamRoot,1,uSeam))/2
assert.ok(Math.abs(heightAt(seamRoot,uSeam-TICK,vSeam).bedY-heightAt(seamRoot,uSeam+TICK,vSeam).bedY)<.01)
const uPassSeam=(seamK+.5)*BASIN_PITCH+247
const vPassSeam=(valleyAxisV(seamRoot,0,uPassSeam)+valleyAxisV(seamRoot,1,uPassSeam))/2
assert.ok(Math.abs(heightAt(seamRoot,uPassSeam-TICK,vPassSeam).bedY-
  heightAt(seamRoot,uPassSeam+TICK,vPassSeam).bedY)<.01)

console.log('v3 Phase 2 Gate 1 (terrain & watershed) PASS')
