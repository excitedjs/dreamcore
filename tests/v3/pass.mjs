// Rural pass alignment, streamed asphalt and Walker traversal across real bends.
import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {M} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {BASIN_PITCH,TILE_SIZE} from '../../src/world/v3/limits.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {departureU,gapSaddleU,valleyAxisV,watershedAt} from '../../src/world/v3/watershed.js'
import {passStation,PASS_REACH} from '../../src/world/v3/pass.js'
import {roadAt,bridgesInBounds,roadRibbonsInBounds,underBridgeClearY,urbanRoads,ROAD_LIFT,SHELF_V} from '../../src/world/v3/roads.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSupportSampler,transferListOf} from '../../src/world/v3/support.js'
import {passOpen,settlementRank} from '../../src/world/v3/settlements.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {crossStation,streetV} from '../../src/world/v3/alignment.js'

// Bound the change of heading per travelled metre, independently of which
// way the pass turns. The second bound rejects an immediate flip between
// opposite maximum-curvature turns, even if each individual turn is legal.
const MAX_CURVATURE=1/46
const MAX_CURVATURE_CHANGE=1/46
const SHORT_STEERING_DISTANCE=100
const MAX_SHORT_REVERSAL=8*Math.PI/180

function shortSteeringExcursion(samples){
  let worst=0
  for(let end=1;end<samples.length;end++){
    const b=samples[end]
    let low=b.angle, high=b.angle
    for(let i=end-1;i>=0&&b.s-samples[i].s<=SHORT_STEERING_DISTANCE;i--){
      const a=samples[i].angle
      worst=Math.max(worst,high-Math.max(a,b.angle),Math.min(a,b.angle)-low)
      low=Math.min(low,a)
      high=Math.max(high,a)
    }
  }
  return worst
}

// A broad S-curve is allowed; a sharp outward-and-return steering input in
// 100 m is not. These examples also guard the reversal detector itself.
const steeringProbe=(angles,step)=>shortSteeringExcursion(angles.map((angle,i)=>({s:i*step,angle:angle*Math.PI/180})))
assert.ok(steeringProbe([0,10,20],30)<MAX_SHORT_REVERSAL)
assert.ok(steeringProbe([0,10,0],51)<MAX_SHORT_REVERSAL)
assert.ok(steeringProbe([0,10,0,-10,0],60)<MAX_SHORT_REVERSAL)
assert.ok(steeringProbe([0,10,0],30)>=MAX_SHORT_REVERSAL)
assert.ok(steeringProbe([0,-10,0],30)>=MAX_SHORT_REVERSAL)

const setbackCoverage={lowerWard:0,upperWard:0,lowerVillage:0,upperVillage:0}

function wardEdges(root,k,row){
  const plan=townPlan(root,k,row)
  assert.notEqual(plan.rank,'village')
  assert.ok(plan.bands.length>0,'developed settlement must have wards')
  const roads=urbanRoads(root,k,row,plan)
  return plan.bands.map(band=>{
    const boundary=band.links.at(-1)
    const road=roads.crossings.find(c=>c.id===boundary.id)
    assert.ok(road,`missing ward boundary ${boundary.id}`)
    return road
  })
}

function checkVillageApproach(root,k,j,side,axis,u){
  const row=side==='lower'?j:j+1
  const plan=townPlan(root,k,row)
  assert.equal(plan.rank,'village')
  assert.equal(plan.bands.length,0)
  assert.equal(plan.crossings.length,0)
  setbackCoverage[`${side}Village`]++
  // The cottage frontage is around the 120 m shelf. Cover its full band,
  // and on the upper bank the whole approach from 62 m before the river.
  const from=side==='lower'?axis+154:axis-62
  const to=side==='lower'?axis+SHELF_V-34:axis+SHELF_V+34
  const steps=Math.ceil(Math.abs(to-from)/2)
  for(let i=0;i<=steps;i++){
    const v=from+(to-from)*i/steps, p=passStation(root,k,j,v)
    assert.ok(Math.abs(p.u-u)<1e-8&&Math.abs(p.du)<1e-8,
      `${side} village cottage band leaves the straight approach at ${p.u}, ${v}`)
  }
}

function checkAlignment(root,k,j){
  const u0=departureU(root,k,j), u1=gapSaddleU(root,k,j)
  const low=valleyAxisV(root,j,u0), river=valleyAxisV(root,j+1,u1)
  const leftEdge=Math.min(u0,u1), rightEdge=Math.max(u0,u1)
  const lowerVillage=settlementRank(root,k,j)==='village'
  const upperVillage=settlementRank(root,k,j+1)==='village'
  const lowerWards=lowerVillage?[]:wardEdges(root,k,j)
  const upperWards=upperVillage?[]:wardEdges(root,k,j+1)
  if(lowerVillage)checkVillageApproach(root,k,j,'lower',low,u0)
  if(upperVillage)checkVillageApproach(root,k,j,'upper',river,u1)
  for(const v of [low-100,low+SHELF_V])assert.deepEqual(passStation(root,k,j,v),{u:u0,du:0})
  for(const v of [river,river+SHELF_V,river+250])assert.deepEqual(passStation(root,k,j,v),{u:u1,du:0})

  let apex,previous,previousRoad,previousCurvature,travel=0
  const headings=[]
  for(let v=low+SHELF_V;v<=river;v+=2){
    const p=passStation(root,k,j,v)
    assert.ok(p.u>=leftEdge-PASS_REACH&&p.u<=rightEdge+PASS_REACH)
    assert.ok(Math.abs(p.u-k*BASIN_PITCH)<=570,`pass leaves its regional column at ${p.u}, ${v}`)
    assert.ok(Math.abs(p.du-(passStation(root,k,j,v+.01).u-passStation(root,k,j,v-.01).u)/.02)<0.0001)
    for(const [side,wards] of [['lower',lowerWards],['upper',upperWards]])for(const ward of wards){
      // The boundary road and sidewalk guard the edge of the actual ward.
      // Eight metres extend the interval past both mouths for the pass width
      // and junction geometry. The road's station follows its real slant.
      if(v<ward.vLo-8||v>ward.vHi+8)continue
      setbackCoverage[`${side}Ward`]++
      const edge=crossStation(ward,v).u+ward.halfW+1.25
      assert.ok(p.u-4>edge,`pass cuts through ${side} ward ${ward.id} at ${p.u}, ${v} (edge ${edge})`)
    }
    const angle=Math.atan(p.du)
    if(previous){
      const ds=Math.hypot(p.u-previous.u,v-previous.v)
      const curvature=(angle-previous.angle)/ds
      assert.ok(Math.abs(curvature)<=MAX_CURVATURE+1e-6,`pass curvature exceeds 1/46 at ${p.u}, ${v}: ${curvature}`)
      if(previousCurvature!==undefined)assert.ok(Math.abs(curvature-previousCurvature)<=MAX_CURVATURE_CHANGE+1e-6,
        `pass curvature changes abruptly at ${p.u}, ${v}`)
      previousCurvature=curvature
      travel+=ds
    }
    headings.push({s:travel,angle})
    previous={u:p.u,v,angle}

    // The full alignment above includes the two junction approaches. Probe
    // the pass road itself between them, where it is the unambiguous owner.
    if(v<low+175||v>river-60)continue
    if(!apex||Math.abs(p.u-u0)>Math.abs(apex.u-u0))apex={u:p.u,v}
    const road=roadAt(root,p.u,v)
    assert.equal(road.id,`trunk/ns/${k}/${j}`)
    assert.equal(road.blendT,1)
    assert.ok(road.dist<0.001)
    if(previousRoad)assert.ok(Math.abs(road.roadY-previousRoad.y)/Math.hypot(p.u-previousRoad.u,v-previousRoad.v)<=0.02)
    previousRoad={u:p.u,v,y:road.roadY}
    const inv=1/Math.hypot(1,p.du)
    for(const side of [-1,1]){
      const lane=roadAt(root,p.u+side*3.1*inv,v-side*3.1*p.du*inv)
      assert.equal(lane.id,road.id)
      assert.ok(lane.dist<=lane.halfW)
      assert.equal(lane.blendT,1)
      assert.ok(Math.abs(lane.roadY-road.roadY)<0.002)
    }
  }
  assert.ok(headings.length>100,'pass must have a substantial sampled alignment')
  const reversal=shortSteeringExcursion(headings)
  assert.ok(reversal<MAX_SHORT_REVERSAL,`pass has a short steering reversal of ${(reversal*180/Math.PI).toFixed(2)}°`)

  // Compile independent windows at the largest excursion and across the
  // interior: a multi-bend detour can have more than one important segment.
  const id=`trunk/ns/${k}/${j}/north`
  const wide=roadRibbonsInBounds(root,leftEdge-PASS_REACH-12,rightEdge+PASS_REACH+12,low,river).ribbons.find(r=>r.id===id)
  assert.ok(wide)
  const probes=[apex,...[.25,.5,.75].map(t=>{
    const v=low+230+t*(river-100-(low+230))
    return {u:passStation(root,k,j,v).u,v}
  })]
  for(const {u,v} of probes){
    const bounds=roadRibbonsInBounds(root,u-6,u+6,v-16,v+16)
    const narrow=bounds.ribbons.find(r=>r.id===id)
    assert.ok(narrow&&narrow.pts.length>=2,`missing streamed pass at ${u}, ${v}`)
    assert.ok(bounds.junctions.length===0)
    assert.deepEqual(narrow.pts,narrow.pts.map(p=>wide.pts.find(q=>q.v===p.v)))
  }
  return {start:low+230,end:river-43}
}

function verifyMesh(mesh,seed,i,j){
  const {data,index}=mesh
  let asphalt=0
  for(let n=0;n<index.length;n+=3){
    const a=index[n]*16, b=index[n+1]*16, c=index[n+2]*16
    if(data[a+11]!==M.asphalt)continue
    asphalt++
    const x1=data[b]-data[a], y1=data[b+1]-data[a+1], z1=data[b+2]-data[a+2]
    const x2=data[c]-data[a], y2=data[c+1]-data[a+1], z2=data[c+2]-data[a+2]
    const gradient=Math.hypot(y1*z2-z1*y2,x1*y2-y1*x2)/Math.abs(z1*x2-x1*z2)
    assert.ok(gradient<=0.02,`seed ${seed} tile ${i},${j} asphalt grade ${gradient}`)
  }
  return asphalt
}

function walkPass(survey,{start,end}){
  const {root,frame,seed}=survey
  const surfaces=[], collision=[], levels=[], tiles=new Set(), route=[]
  const steps=Math.ceil((end-start)/.05)
  for(let n=0;n<=steps;n++){
    const v=start+(end-start)*n/steps
    const u=passStation(root,0,0,v).u
    const [xQ,zQ]=frame.pointToDisplay(toQ(u),toQ(v))
    const [i,j]=frame.tileOfDisplay(xQ,zQ)
    route.push({x:fromQ(xQ),z:fromQ(zQ),u,v})
    const key=`${i},${j}`
    if(tiles.has(key))continue
    const full=compileV3Tile(survey,i,j,true)
    const proxy=compileV3Tile(survey,i,j,false)
    for(const tile of [full.tile,proxy.tile]){
      let asphalt=0
      for(const mesh of tile.meshes)if(!mesh.detail)asphalt+=verifyMesh(mesh,seed,i,j)
      assert.ok(asphalt>0,`seed ${seed} tile ${i},${j} lost the pass`)
    }
    const ox=(i+.5)*TILE_SIZE, oz=(j+.5)*TILE_SIZE
    const support=structuredClone(full.tile.support,{transfer:transferListOf(full.tile.support)})
    surfaces.push(createSupportSampler(support,ox,oz))
    for(const [x,y,z,...tail] of full.collision)collision.push([x+ox,y,z+oz,...tail])
    for(const [x,y,z,...tail] of full.levels)levels.push([x+ox,y,z+oz,...tail])
    tiles.add(key)
  }
  assert.ok(tiles.size>=12)
  const walker=new Walker({surfaces,collision,levels,landmarks:[],travelLimit:2000})
  for(const order of [route,[...route].reverse()]){
    let feet=walker.floor(order[0].x,order[0].z,Infinity)
    for(const {x,z,u,v} of order){
      const [rx,y,rz]=walker.resolve(x,z,feet)
      assert.ok(Math.hypot(x-rx,z-rz)<0.01,`pass blocked at ${u},${v}`)
      assert.ok(Math.abs(y-feet)<0.025,`pass floor gap at ${u},${v}`)
      assert.ok(Math.abs(y-roadAt(root,u,v).roadY-ROAD_LIFT)<0.025,`pass off asphalt at ${u},${v}`)
      feet=y
    }
  }
}

// A rail cuts across the corner shared by four display tiles. A single
// tick along the 18-tick edge formerly turned a gentle ramp into a 5.56%
// sliver. Compare independently emitted tiles, in both detail levels.
{
  const survey=createSurvey(0,world(0))
  const heights=new Set(), hits=new Set()
  for(const i of [47,48])for(const j of [-24,-23])for(const full of [false,true]){
    const {tile}=compileV3Tile(survey,i,j,full)
    const ox=(i+.5-48)*TILE_SIZE, oz=(j+.5+23)*TILE_SIZE
    for(const mesh of tile.meshes){
      if(mesh.detail)continue
      verifyMesh(mesh,0,i,j)
      const {data,index}=mesh
      for(const n of index){
        const p=n*16
        if(data[p+11]!==M.asphalt)continue
        const x=toQ(ox+data[p]), z=toQ(oz+data[p+2])
        if(Math.hypot(x,z)>24)continue
        hits.add([i,j,full,x,z].join('/'))
        heights.add(toQ(data[p+1]))
      }
    }
  }
  assert.equal(heights.size,1,'different pass heights on the clipped corner')
  for(const full of [false,true]){
    for(const i of [47,48])for(const j of [-24,-23])
      assert.ok(hits.has([i,j,full,0,0].join('/')),'missing shared corner')
    for(const j of [-24,-23])assert.ok(hits.has([47,j,full,-18,0].join('/')),'missing short edge')
  }
}

const orientations=new Set()
for(const seed of [42,731,1998,2025]){
  const root=world(seed)
  const survey=createSurvey(seed,root)
  const stretch=checkAlignment(root,0,0)
  for(let k=-2;k<=1;k++){
    if(passOpen(root,k,2)){
      checkAlignment(root,k,2)
    }else{
      const u=gapSaddleU(root,k,2), river=valleyAxisV(root,3,u)
      const bridge=bridgesInBounds(root,u-6,u+6,river-2,river+2)
      assert.ok(!bridge.some(br=>br.id===`bridge/${k}/2`))
      assert.equal(underBridgeClearY(root,u,river,10,watershedAt(root,u,river)),10)
      const from=departureU(root,k,2), junctionV=streetV(root,2,from)
      const ew=roadRibbonsInBounds(root,from-6,from+6,junctionV-14,junctionV+14).ribbons.find(r=>r.id==='trunk/ew/2')
      assert.ok(ew&&!ew.juncs.some(jn=>jn.u===from&&jn.side===1))
      const v=(valleyAxisV(root,2,u)+river)/2, p=passStation(root,k,2,v)
      assert.notEqual(roadAt(root,p.u,v).id,`trunk/ns/${k}/2`)
      assert.ok(!roadRibbonsInBounds(root,p.u-12,p.u+12,v-12,v+12).ribbons.some(r=>r.id.startsWith(`trunk/ns/${k}/2/`)))
    }
  }
  if(orientations.size<2&&!orientations.has(survey.frame.turn)){
    orientations.add(survey.frame.turn)
    walkPass(survey,stretch)
  }
}
assert.equal(orientations.size,2)
for(const [type,count] of Object.entries(setbackCoverage))assert.ok(count>0,`no ${type} clearance coverage`)
console.log(`v3 rural passes (smooth curvature, full/proxy asphalt grades, streamed stations and Walker traversal) PASS; `+
  `ward probes ${setbackCoverage.lowerWard}/${setbackCoverage.upperWard}, `+
  `village approaches ${setbackCoverage.lowerVillage}/${setbackCoverage.upperVillage}`)
