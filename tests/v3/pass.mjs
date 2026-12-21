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
import {roadAt,bridgesInBounds,roadRibbonsInBounds,underBridgeClearY,ROAD_LIFT,SHELF_V} from '../../src/world/v3/roads.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSupportSampler,transferListOf} from '../../src/world/v3/support.js'
import {siteU} from '../../src/world/v3/sites.js'
import {passOpen} from '../../src/world/v3/settlements.js'
import {streetV} from '../../src/world/v3/alignment.js'

function checkAlignment(root,k,j){
  const u0=departureU(root,k,j), u1=gapSaddleU(root,k,j)
  const low=valleyAxisV(root,j,u0), river=valleyAxisV(root,j+1,u1)
  const leftEdge=Math.min(u0,u1), rightEdge=Math.max(u0,u1)
  const lowerTown=Math.min(siteU(root,k,j)+198,k*BASIN_PITCH+408)
  const upperTown=Math.min(siteU(root,k,j+1)+198,k*BASIN_PITCH+408)
  for(const v of [low-100,low+SHELF_V,low+175])assert.deepEqual(passStation(root,k,j,v),{u:u0,du:0})
  for(const v of [river-70,river,river+SHELF_V,river+250])assert.deepEqual(passStation(root,k,j,v),{u:u1,du:0})

  let left=0,right=0,apex,previous,bends=0,lastSide=0
  for(let v=low+175;v<=river-60;v+=2){
    const p=passStation(root,k,j,v)
    assert.ok(p.u>=leftEdge-PASS_REACH&&p.u<=rightEdge+PASS_REACH)
    assert.ok(Math.abs(p.du-(passStation(root,k,j,v+.01).u-passStation(root,k,j,v-.01).u)/.02)<0.0001)
    left=Math.min(left,p.u-u0)
    right=Math.max(right,p.u-u0)
    const side=p.u<leftEdge-1?-1:p.u>rightEdge+1?1:0
    if(side&&side!==lastSide){bends++;lastSide=side}
    if(Math.abs(u1-u0)>55)assert.ok(p.du*(u1-u0)>=0,'diagonal must keep a through heading')
    if(!apex||Math.abs(p.u-u0)>Math.abs(apex.u-u0))apex={u:p.u,v}
    if(v<valleyAxisV(root,j,p.u)+346)assert.ok(p.u-4>lowerTown,`pass cuts through the lower town edge at ${p.u}, ${v}`)
    if(v>valleyAxisV(root,j+1,p.u)-220)assert.ok(p.u-4>upperTown,`pass cuts through the upper town edge at ${p.u}, ${v}`)
    const road=roadAt(root,p.u,v)
    assert.equal(road.id,`trunk/ns/${k}/${j}`)
    assert.equal(road.blendT,1)
    assert.ok(road.dist<0.001)
    if(previous)assert.ok(Math.abs(road.roadY-previous.y)/Math.hypot(p.u-previous.u,2)<=0.02)
    previous={u:p.u,y:road.roadY}
    const inv=1/Math.hypot(1,p.du)
    for(const side of [-1,1]){
      const lane=roadAt(root,p.u+side*3.1*inv,v-side*3.1*p.du*inv)
      assert.equal(lane.id,road.id)
      assert.ok(lane.dist<=lane.halfW)
      assert.equal(lane.blendT,1)
      assert.ok(Math.abs(lane.roadY-road.roadY)<0.002)
    }
  }
  assert.ok(bends<=1,'pass should make at most one broad traverse')

  // Compile the bend's stations from bounds which contain neither original saddle U nor the bridge.
  const bounds=roadRibbonsInBounds(root,apex.u-6,apex.u+6,apex.v-16,apex.v+16)
  const id=`trunk/ns/${k}/${j}/north`
  const narrow=bounds.ribbons.find(r=>r.id===id)
  const wide=roadRibbonsInBounds(root,leftEdge-PASS_REACH-12,rightEdge+PASS_REACH+12,low,river).ribbons.find(r=>r.id===id)
  assert.ok(narrow&&wide)
  assert.ok(bounds.junctions.length===0)
  assert.deepEqual(narrow.pts,narrow.pts.map(p=>wide.pts.find(q=>q.v===p.v)))
  return {start:low+230,end:river-43,depth:Math.max(right,-left),diagonal:Math.abs(u1-u0)>55}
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

const orientations=new Set()
const depths=[]
let diagonals=0
for(const seed of [42,731,1998,2025]){
  const root=world(seed)
  const survey=createSurvey(seed,root)
  const stretch=checkAlignment(root,0,0)
  depths.push(stretch.depth)
  diagonals+=Number(stretch.diagonal)
  for(let k=-2;k<=1;k++){
    if(passOpen(root,k,2)){
      depths.push(checkAlignment(root,k,2).depth)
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
assert.ok(diagonals>=2&&depths.some(d=>d>=35),'regional endpoints must exercise substantial diagonals')
console.log('v3 rural passes (bounded bends, full/proxy asphalt grades, streamed stations and Walker traversal) PASS')
