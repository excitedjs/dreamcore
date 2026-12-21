import assert from 'node:assert/strict'
import {begin,finish,FX,stride} from '../../src/world/geometry.js'
import {streetV} from '../../src/world/v3/alignment.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {createFarmland} from '../../src/world/v3/farmland.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {BASIN_PITCH,CELL_TICKS} from '../../src/world/v3/limits.js'
import {roadAt,roadRibbonsInBounds} from '../../src/world/v3/roads.js'
import {passStation} from '../../src/world/v3/pass.js'
import {world} from '../../src/world/v3/seed.js'
import {nextCounty,passOpen,settlementRank} from '../../src/world/v3/settlements.js'
import {AXIS_REACH,siteU} from '../../src/world/v3/sites.js'
import {heightAt,slopeAt} from '../../src/world/v3/terrain.js'
import {channelAxisV,departureU,floodplainStream,gapSaddleU,valleyAxisV,watershedAt} from '../../src/world/v3/watershed.js'
import {compoundsInBounds,isUrbanPavedAt} from '../../src/world/v3/zoning.js'

const tileAt=(frame,u,v)=>frame.tileOfDisplay(...frame.pointToDisplay(toQ(u),toQ(v)))
const groundY=(x,z)=>3+.22*Math.sin(x/16)+.17*Math.sin(z/11)+.13*Math.cos((x+z)/6)

function tileCompounds(survey,bounds){
  const {frame,root}=survey
  const [u0,v0]=frame.pointToSurvey(bounds.x0,bounds.z0).map(fromQ)
  const [u1,v1]=frame.pointToSurvey(bounds.x1,bounds.z1).map(fromQ)
  return compoundsInBounds(root,Math.min(u0,u1)-22,Math.max(u0,u1)+22,Math.min(v0,v1)-22,Math.max(v0,v1)+22)
}

// Use a non-planar heightfield with the compiler's alternating 3 m diagonals.
// This detects overlays following scalar terrain instead of the final triangle planes.
function ground(bounds,source=groundY){
  const point=(x,z)=>[x,toQ(source(fromQ(x),fromQ(z))),z]
  const lattice=[]
  for(let z=bounds.z0;z<bounds.z1;z+=CELL_TICKS){
    for(let x=bounds.x0;x<bounds.x1;x+=CELL_TICKS){
      const a=point(x,z), b=point(x+CELL_TICKS,z), c=point(x,z+CELL_TICKS), d=point(x+CELL_TICKS,z+CELL_TICKS)
      const odd=(((x-bounds.x0)/CELL_TICKS+(z-bounds.z0)/CELL_TICKS)&1)!==0
      lattice.push(...(odd?[[a,c,d],[a,d,b]]:[[a,c,b],[b,c,d]]))
    }
  }
  return lattice
}

function onGround(tris,x,z){
  for(const [[ax,ay,az],[bx,by,bz],[cx,cy,cz]] of tris){
    const dx=x-ax, dz=z-az
    const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az)
    const s=(dx*(cz-az)-dz*(cx-ax))/det, t=((bx-ax)*dz-(bz-az)*dx)/det
    if(s>=-1e-6&&t>=-1e-6&&s+t<=1+1e-6)return fromQ(ay+(by-ay)*s+(cy-ay)*t)
  }
  throw new Error(`Point outside ground lattice: (${x},${z})`)
}

function render(farm,groundTriangles){
  begin({diagnostics:false})
  farm.emit(groundTriangles)
  const result=finish()
  for(const key of ['collision','levels','lights'])assert.equal(result[key].length,0)
  return result.meshes
}
const count=meshes=>meshes.reduce((n,m)=>n+m.index.length/3,0)

function checkGeometry(meshes,tris,bounds){
  let water=0, roots=0
  for(const {data} of meshes){
    for(let k=0;k<data.length;k+=stride){
      const [x,y,z]=data.subarray(k,k+3)
      const fx=data[k+12]
      const isRoot=fx===FX.blade&&data[k+7]===1
      if(fx===FX.blade&&!isRoot)continue
      assert.ok(Math.abs(x)<=18.00001&&Math.abs(z)<=18.00001)
      const offset=y-onGround(tris,bounds.cx+x*1024,bounds.cz+z*1024)
      if(fx===FX.pool){water++; assert.ok(Math.abs(offset-.012)<.0001)}
      else if(isRoot){roots++; assert.ok(Math.abs(offset+.014)<.0001)}
      else assert.ok(offset>=.0019&&offset<=.0921,`Bund offset ${offset}`)
    }
  }
  return {water,roots}
}

function waterSeam(meshes,bounds,axis,at,color){
  const seam=new Set()
  for(const {data} of meshes){
    for(let k=0;k<data.length;k+=stride){
      if(data[k+12]!==FX.pool)continue
      if(color!==undefined){
        const rgb=(Math.round(data[k+8]*255)<<16)|(Math.round(data[k+9]*255)<<8)|Math.round(data[k+10]*255)
        if(rgb!==color)continue
      }
      const x=bounds.cx+data[k]*1024, z=bounds.cz+data[k+2]*1024
      const normal=axis==='x'?x:z, tangent=axis==='x'?z:x
      if(Math.abs(normal-at)<.01)seam.add(`${Math.round(tangent)}/${toQ(data[k+1])}`)
    }
  }
  return [...seam].sort()
}

function onShoulder(road){
  return road.kind!=='none'&&road.dist<=Math.max(road.shoulderW,road.halfW+1.6)
}

function checkRoadCorridors(survey){
  const {root,frame}=survey
  const {ribbons}=roadRibbonsInBounds(root,-60,830,-AXIS_REACH-270,AXIS_REACH+295)
  const checked=new Map()
  let probes=0, curvedEW=0, curvedNS=0
  for(const ribbon of ribbons){
    const ew=ribbon.id==='trunk/ew/0'
    const ns=ribbon.axis==='ns'&&ribbon.id.startsWith('trunk/ns/0/')
    if(!ew&&!ns)continue
    const gap=ns?Number(ribbon.id.split('/')[3]):0
    const fromU=ns?departureU(root,0,gap):0, toU=ns?gapSaddleU(root,0,gap):0
    const fromV=ns?streetV(root,gap,fromU):0, toV=ns?valleyAxisV(root,gap+1,toU):0
    const stations=ribbon.pts.filter(p=>{
      const offset=p.v-valleyAxisV(root,0,p.u)
      return ew?p.u>=400&&p.u<=800:offset<=-90&&offset>=-213||offset>=195&&offset<=252
    })
    for(const p of stations.filter((_,i)=>i%4===0||i===stations.length-1)){
      const axis=roadAt(root,p.u,p.v)
      const id=ew?ribbon.id:ribbon.id.split('/').slice(0,4).join('/')
      assert.equal(axis.id,id,`roadAt misses the streamed centerline at (${p.u}, ${p.v})`)
      assert.ok(axis.dist<.08)
      if(ew&&Math.abs(p.v-valleyAxisV(root,0,p.u)-120)>2)curvedEW++
      if(ns){
        const t=Math.max(0,Math.min(1,(p.v-fromV)/(toV-fromV)))
        if(Math.abs(p.u-(fromU+(toU-fromU)*t))>.5)curvedNS++
      }
      for(const d of [0,axis.shoulderW-.55,-axis.shoulderW+.55]){
        const u=p.u+p.nx*d, v=p.v+p.nv*d
        assert.ok(onShoulder(roadAt(root,u,v)),`Road shoulder query missed ${id} near (${u}, ${v})`)
        const [i,j]=tileAt(frame,u,v), key=`${i}/${j}`
        if(!checked.has(key)){
          const bounds=frame.tileBoundsDisplay(i,j), compounds=tileCompounds(survey,bounds)
          checked.set(key,{bounds,compounds,farm:createFarmland(survey,bounds,compounds,false)})
        }
        const {farm}=checked.get(key)
        assert.equal(farm.styleAt(u,v),null)
        assert.equal(farm.plantedAt(u,v),false)
        probes++
      }
    }
  }

  let geometry=0, plantedTiles=0
  for(const {bounds,compounds,farm} of checked.values()){
    const tris=ground(bounds), proxy=render(farm,tris)
    assert.ok(count(proxy)<=1000)
    // Sample crop tips as well as the thinner water and earth strips nearest the roads.
    const meshes=count(proxy)>30&&plantedTiles<2?render(createFarmland(survey,bounds,compounds,true),tris):proxy
    if(meshes!==proxy)plantedTiles++
    const points=new Set()
    const clear=(x,z)=>{
      const key=`${x}/${z}`
      if(points.has(key))return
      points.add(key)
      const [u,v]=frame.pointToSurvey(x,z).map(fromQ)
      assert.ok(!onShoulder(roadAt(root,u,v)),`Farmland geometry crossed the road shoulder at (${u}, ${v})`)
      geometry++
    }
    for(const {data,index} of meshes){
      for(let k=0;k<data.length;k+=stride)clear(bounds.cx+toQ(data[k]),bounds.cz+toQ(data[k+2]))
      for(let k=0;k<index.length;k+=3){
        const a=index[k]*stride, b=index[k+1]*stride, c=index[k+2]*stride
        clear(bounds.cx+toQ((data[a]+data[b]+data[c])/3),bounds.cz+toQ((data[a+2]+data[b+2]+data[c+2])/3))
      }
    }
  }
  return {probes,curvedEW,curvedNS,geometry}
}

function checkRegionalPlots(survey){
  const {root,frame}=survey, reached=new Set()
  let plots=0, water=0
  for(const [k,row] of [[-1,1],[1,-1],[1,1],[-1,-1],[0,1],[0,-1]]){
    const town=siteU(root,k,row), nominal=row*BASIN_PITCH
    for(const du of [-440,270,406,570,712])for(const d of [-208,-175,182,204,226,248,266]){
      const u=town+du, v=valleyAxisV(root,row,u)+d
      const [i,j]=tileAt(frame,u,v), key=`${i}/${j}`
      if(reached.has(key))continue
      const bounds=frame.tileBoundsDisplay(i,j)
      const v0=fromQ(frame.pointToSurvey(bounds.x0,bounds.z0)[1])
      const v1=fromQ(frame.pointToSurvey(bounds.x1,bounds.z1)[1])
      if(Math.min(v0,v1)<=nominal+350&&Math.max(v0,v1)>=nominal-280)continue
      const farm=createFarmland(survey,bounds,tileCompounds(survey,bounds),false)
      if(!farm.styleAt(u,v))continue
      assert.equal(farm.plantedAt(u,v),true)
      assert.equal(heightAt(root,u,v).ws.j,row)
      assert.ok(!onShoulder(roadAt(root,u,v)))
      plots++
      reached.add(key)
      if(water<40){
        const tris=ground(bounds)
        water+=checkGeometry(render(farm,tris),tris,bounds).water
      }
    }
  }
  return {plots,water}
}

function checkDisplacedPlots(survey){
  const {root,frame}=survey, reached=new Set()
  for(let k=-10;k<=7;k++)for(let row=-5;row<=5;row++){
    const town=siteU(root,k,row)
    for(const du of [-120,46,138,244]){
      const u=town+du, axis=valleyAxisV(root,row,u), delta=axis-row*BASIN_PITCH
      if(Math.abs(delta)<300)continue
      for(const d of [220,235,249,261,274]){
        const v=axis+Math.sign(delta)*d
        if(Math.round(v/BASIN_PITCH)===row)continue
        const [i,j]=tileAt(frame,u,v), key=`${i}/${j}`
        if(reached.has(key))continue
        const b=frame.tileBoundsDisplay(i,j)
        const farm=createFarmland(survey,b,tileCompounds(survey,b),false)
        if(!farm.styleAt(u,v))continue
        assert.equal(heightAt(root,u,v).ws.j,row)
        assert.equal(farm.plantedAt(u,v),true)
        reached.add(key)
        if(reached.size===3)return reached.size
      }
    }
  }
  return reached.size
}

function checkVillagePlots(survey){
  const {root,frame}=survey
  const villages=[]
  for(const dir of [-1,1]){
    const endpoint=nextCounty(root,0,0,dir)
    for(let k=dir;k!==endpoint;k+=dir){
      if(settlementRank(root,k,0)==='village')villages.push([k,0])
    }
  }
  for(const row of [-1,1])for(const k of [-2,-1,0,1,2]){
    if(settlementRank(root,k,row)==='village')villages.push([k,row])
  }
  const tiles=new Map(), areas=new Set()
  let samples=0, plots=0, water=0
  for(const [k,row] of villages.slice(0,5)){
    const town=siteU(root,k,row)
    for(const du of [-112,-47,13,72,126])for(const d of [56,90,148,170,200]){
      const u=town+du, v=valleyAxisV(root,row,u)+d
      const [i,j]=tileAt(frame,u,v), key=`${i}/${j}`
      if(!tiles.has(key)){
        const bounds=frame.tileBoundsDisplay(i,j)
        tiles.set(key,{bounds,farm:createFarmland(survey,bounds,tileCompounds(survey,bounds),false),sampled:false})
      }
      const tile=tiles.get(key)
      samples++
      if(!tile.farm.styleAt(u,v))continue
      assert.equal(tile.farm.plantedAt(u,v),true)
      assert.ok(!isUrbanPavedAt(root,u,v)&&!onShoulder(roadAt(root,u,v)))
      plots++
      areas.add(`${k}/${row}`)
      if(!tile.sampled&&water<80){
        const tris=ground(tile.bounds)
        water+=checkGeometry(render(tile.farm,tris),tris,tile.bounds).water
        tile.sampled=true
      }
    }
  }
  return {samples,plots,areas:areas.size,water}
}

function checkClosedPasses(root){
  let checks=0
  for(const k of [-2,-1,1,2])for(const row of [-1,0,1]){
    if(passOpen(root,k,row))continue
    const leave=departureU(root,k,row), arrive=gapSaddleU(root,k,row)
    const approach=[streetV(root,row,leave)+60,valleyAxisV(root,row+1,arrive)-155]
    const id=`trunk/ns/${k}/${row}`
    for(const v of approach){
      const {u}=passStation(root,k,row,v)
      assert.notEqual(roadAt(root,u,v).id,id,'A closed pass must not affect the farm shoulder mask')
      const {ribbons}=roadRibbonsInBounds(root,u-12,u+12,v-12,v+12)
      assert.ok(!ribbons.some(r=>r.id===id||r.id.startsWith(id+'/')),'A closed pass must not emit a road ribbon')
    }
    if(++checks===2)return checks
  }
  return checks
}

function checkStreamSetbacks(survey){
  const {root,frame}=survey
  const stream=[[0,0],[-1,-1],[0,1],[0,-1],[2,-1],[1,2]]
    .map(([k,row])=>floodplainStream(root,k,row)).find(Boolean)
  if(!stream)return {excluded:0,retained:0,probes:0,seams:0,blades:0}
  const tiles=new Map()
  let excluded=0, retained=0, probes=0, seams=0, blades=0
  for(let segment=1;segment<stream.length-2;segment++){
    const a=stream[segment],b=stream[segment+1],span=Math.hypot(b.u-a.u,b.v-a.v)
    const nx=-(b.v-a.v)/span, nz=(b.u-a.u)/span
    const u=(a.u+b.u)*.5, v=(a.v+b.v)*.5, halfW=(a.halfW+b.halfW)*.5
    for(const d of [0,halfW+2,-halfW-2,29,-29,42,-42]){
      const x=u+nx*d,z=v+nz*d
      const [i,j]=tileAt(frame,x,z), key=`${i}/${j}`
      if(!tiles.has(key)){
        const bounds=frame.tileBoundsDisplay(i,j), compounds=tileCompounds(survey,bounds)
        tiles.set(key,{i,j,bounds,compounds,farm:createFarmland(survey,bounds,compounds,false),proxy:[]})
      }
      const {farm}=tiles.get(key)
      if(watershedAt(root,x,z).streamBank<=2.95){
        assert.equal(farm.styleAt(x,z),null,'Crop paint enters the seasonal stream setback')
        assert.equal(farm.plantedAt(x,z),false,'A crop root enters the seasonal stream setback')
        excluded++
      }else if(farm.styleAt(x,z))retained++
    }
  }

  let full=false
  for(const tile of tiles.values()){
    const {bounds,compounds,farm}=tile, tris=ground(bounds)
    const proxy=render(farm,tris)
    tile.proxy=proxy
    const mesh=!full&&count(proxy)>30?render(createFarmland(survey,bounds,compounds,true),tris):proxy
    full||=mesh!==proxy
    const clear=(x,z)=>{
      const [u,v]=frame.pointToSurvey(bounds.cx+toQ(x),bounds.cz+toQ(z)).map(fromQ)
      assert.ok(watershedAt(root,u,v).streamBank>=3-.01,`Farm geometry enters a seasonal stream at (${u},${v})`)
      probes++
    }
    for(const {data,index} of mesh){
      for(let k=0;k<data.length;k+=stride){
        clear(data[k],data[k+2])
        if(data[k+12]===FX.blade)blades++
      }
      for(let k=0;k<index.length;k+=3){
        const a=index[k]*stride,b=index[k+1]*stride,c=index[k+2]*stride
        clear((data[a]+data[b]+data[c])/3,(data[a+2]+data[b+2]+data[c+2])/3)
      }
    }
  }
  for(const a of tiles.values())for(const [di,dj,axis] of [[1,0,'x'],[0,1,'z']]){
    const b=tiles.get(`${a.i+di}/${a.j+dj}`)
    if(!b)continue
    const at=a.bounds[axis+'1']
    const lo=waterSeam(a.proxy,a.bounds,axis,at),hi=waterSeam(b.proxy,b.bounds,axis,at)
    if(lo.length&&hi.length){assert.deepEqual(lo,hi);seams++}
  }
  return {excluded,retained,probes,seams,blades}
}

function checkTributaryFringe(survey){
  // The level shoulder west of this stream head exposes a canal crossing the
  // original cultivated fringe. Both independently compiled tiles must reach it.
  const {root,frame}=survey
  const stream=floodplainStream(root,0,-1)
  assert.ok(stream)
  const [a,b]=stream.slice(-2)
  const u=(a.u+b.u)*.5, v=(a.v+b.v)*.5
  const left=tileAt(frame,u-32,v), right=tileAt(frame,u-12,v)
  assert.equal(Math.abs(left[0]-right[0])+Math.abs(left[1]-right[1]),1)
  const axis=left[0]===right[0]?'z':'x'
  const [lo,hi]=[left,right].sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const at=frame.tileBoundsDisplay(...lo)[axis+'1']
  const edges=[lo,hi].map(([i,j])=>{
    const {tile:{meshes}}=compileV3Tile(survey,i,j,false)
    return waterSeam(meshes,frame.tileBoundsDisplay(i,j),axis,at,0x526b60)
  })
  assert.ok(edges[0].length>=2,'Canal should reach the shared fringe edge')
  assert.deepEqual(edges[0],edges[1],'Canal must meet the same fringe on both tiles')
}

const SEEDS=[0,5,42,731,1998,2025,0xffffffff]
let peakProxy=0, peakFull=0, checkedSeams=0, totalWater=0, totalRoots=0, sampledCoverage=0
let roadProbes=0, curvedEW=0, curvedNS=0, geometryRoadProbes=0
let regionalPlots=0, regionalWater=0,displacedPlots=0
let ruralSamples=0,ruralPlots=0,ruralAreas=0,ruralWater=0,closedPasses=0
let streamExcluded=0,streamRetained=0,streamProbes=0,streamSeams=0,streamBlades=0
for(const seed of SEEDS){
  const root=world(seed), survey=createSurvey(seed,root), {frame}=survey
  const samples=[]
  for(const u of [402,471,543,618,704,778]){
    for(const band of [60,92,143,168,199,232])samples.push([u,valleyAxisV(root,0,u)+band])
  }
  const styles=new Set()
  const sampled=new Map()
  for(const [u,v] of samples){
    const [i,j]=tileAt(frame,u,v), key=`${i}/${j}`
    if(!sampled.has(key)){
      const bounds=frame.tileBoundsDisplay(i,j)
      const compounds=tileCompounds(survey,bounds)
      sampled.set(key,{bounds,farm:createFarmland(survey,bounds,compounds,false)})
    }
    const {farm}=sampled.get(key)
    const style=farm.styleAt(u,v)
    if(style){
      sampledCoverage++
      styles.add(style.col)
      assert.equal(farm.plantedAt(u,v),true)
      assert.equal(heightAt(root,u,v).wet,false)
      assert.ok(slopeAt(root,u,v).grad12<=.12)
      assert.equal(isUrbanPavedAt(root,u,v),false)
    }
  }
  assert.ok(styles.size>=6,`Lake-side plot variation is missing for seed ${seed}`)

  // Follow adjacent tiles along the lake approach to verify shared water edges.
  const rowTiles=[]
  const encountered=new Set()
  for(let u=402;u<=790;u+=6){
    const [i,j]=tileAt(frame,u,valleyAxisV(root,0,u)+91), key=`${i}/${j}`
    if(encountered.has(key))continue
    encountered.add(key)
    const bounds=frame.tileBoundsDisplay(i,j)
    const compounds=tileCompounds(survey,bounds)
    const farmland=createFarmland(survey,bounds,compounds,false)
    const tris=ground(bounds)
    const meshes=render(farmland,tris)
    const proxyTris=count(meshes)
    assert.ok(proxyTris<=1000,`Farm layer exceeded 1000 proxy triangles: ${proxyTris}`)
    peakProxy=Math.max(peakProxy,proxyTris)
    totalWater+=checkGeometry(meshes,tris,bounds).water
    if(rowTiles.length<3){
      const details=createFarmland(survey,bounds,compounds,true)
      const detailMeshes=render(details,[...tris].reverse())
      const repeated=render(details,tris)
      assert.equal(count(repeated),count(detailMeshes))
      if(!rowTiles.length)assert.deepEqual(render(createFarmland(survey,bounds,compounds,true),tris),repeated)
      const detail=checkGeometry(detailMeshes,tris,bounds)
      totalRoots+=detail.roots
      peakFull=Math.max(peakFull,count(detailMeshes))
    }
    rowTiles.push({i,j,bounds,meshes})
  }
  for(const a of rowTiles)for(const b of rowTiles){
    const axis=a.i+1===b.i&&a.j===b.j?'x':a.j+1===b.j&&a.i===b.i?'z':null
    if(!axis)continue
    const at=a.bounds[axis+'1']
    const edgeA=waterSeam(a.meshes,a.bounds,axis,at), edgeB=waterSeam(b.meshes,b.bounds,axis,at)
    // Ignore crossings through an intentionally masked tile boundary. Interior
    // reaches on both sides must join to the exact same coordinates.
    if(edgeA.length&&edgeB.length){assert.deepEqual(edgeA,edgeB); checkedSeams++}
  }

  // Pick a clear parcel independent of where the meandering trunk crosses it.
  const yaw=.57, faceU=Math.sin(yaw), faceV=Math.cos(yaw)
  const padSite=[[556,91],[556,166],[596,91],[666,196],[546,204]].map(([u,offset])=>{
    const axis=valleyAxisV(root,0,u), v=axis+offset
    const bounds=frame.tileBoundsDisplay(...tileAt(frame,u,v))
    return {u,v,bounds,clear:createFarmland(survey,bounds,[],false)}
  }).find(({u,v,clear})=>clear.styleAt(u,v)&&clear.styleAt(u,v+11)&&clear.styleAt(u+11,v)
    &&clear.styleAt(u+12*faceV,v-12*faceU)&&clear.styleAt(u+8*faceU,v+8*faceV))
  assert.ok(padSite,`Expected a clear field for the compound exclusion test (${seed})`)
  const {u,v,bounds,clear}=padSite
  const pad={su:u,sv:v,w:24,d:21,faceU,faceV}
  const blocked=createFarmland(survey,bounds,[pad],false)
  assert.ok(clear.styleAt(u,v),`Expected a field for the compound exclusion test (${seed})`)
  assert.equal(blocked.styleAt(u,v),null)
  assert.equal(blocked.plantedAt(u,v),false)
  assert.equal(count(render(blocked,ground(bounds,(x,z)=>x*.6+z*.4))),0)
  for(const faceU of [-1,1]){
    const crosswise=createFarmland(survey,bounds,[{su:u,sv:v,w:28,d:5,faceU,faceV:0}],false)
    assert.ok(clear.styleAt(u,v+11)&&clear.styleAt(u+11,v))
    assert.equal(crosswise.styleAt(u,v+11),null,'Rotated frontage runs along V')
    assert.deepEqual(crosswise.styleAt(u+11,v),clear.styleAt(u+11,v),'Rotated depth runs along U')
  }
  const diagonal=createFarmland(survey,bounds,[{su:u,sv:v,w:28,d:5,faceU,faceV}],false)
  assert.equal(diagonal.styleAt(u+12*faceV,v-12*faceU),null,'Diagonal frontage needs a rotated exclusion')
  assert.deepEqual(diagonal.styleAt(u+8*faceU,v+8*faceV),clear.styleAt(u+8*faceU,v+8*faceV),'Outside the diagonal depth')
  const channel=channelAxisV(root,0,u)
  const riverBounds=frame.tileBoundsDisplay(...tileAt(frame,u,channel))
  assert.ok(heightAt(root,u,channel).wet)
  assert.equal(createFarmland(survey,riverBounds,[],false).styleAt(u,channel),null,'River water must remain visible')
  assert.equal(clear.styleAt(u,v,{grad12:.3}),null,'Steep slopes cannot receive field material')
  const homeBounds=frame.tileBoundsDisplay(0,0)
  const seat=createFarmland(survey,homeBounds,[],false)
  if(isUrbanPavedAt(root,survey.home.seatU,survey.home.seatV)){
    assert.equal(seat.styleAt(survey.home.seatU,survey.home.seatV),null)
  }
  const roads=checkRoadCorridors(survey)
  roadProbes+=roads.probes; curvedEW+=roads.curvedEW; curvedNS+=roads.curvedNS; geometryRoadProbes+=roads.geometry
  const regional=checkRegionalPlots(survey)
  regionalPlots+=regional.plots; regionalWater+=regional.water; displacedPlots+=checkDisplacedPlots(survey)
  const rural=checkVillagePlots(survey)
  ruralSamples+=rural.samples; ruralPlots+=rural.plots; ruralAreas+=rural.areas; ruralWater+=rural.water
  closedPasses+=checkClosedPasses(root)
  const stream=checkStreamSetbacks(survey)
  streamExcluded+=stream.excluded; streamRetained+=stream.retained; streamProbes+=stream.probes
  streamSeams+=stream.seams; streamBlades+=stream.blades
  if(seed===2025)checkTributaryFringe(survey)
}

assert.ok(checkedSeams>=15,`Only ${checkedSeams} shared ditch edges detected`)
assert.ok(totalRoots>=500,`Only ${totalRoots} grounded rice blades emitted`)
const totalSamples=SEEDS.length*36
assert.ok(sampledCoverage>=totalSamples*.75,`Sparse cultivated lake approach: ${sampledCoverage}/${totalSamples} samples`)
assert.ok(curvedEW>=7&&curvedNS>=7,`Missing shifted trunk stations (${curvedEW} EW, ${curvedNS} NS)`)
assert.ok(roadProbes>200&&geometryRoadProbes>500,'Missing exercised road/shoulder samples')
assert.ok(regionalPlots>=12&&regionalWater>=40,`Only ${regionalPlots} regional plots and ${regionalWater} water vertices beyond the old valley cutoff`)
assert.ok(displacedPlots>=3,`Only ${displacedPlots} field tiles beyond their nominal row`)
assert.ok(ruralAreas>=10&&ruralPlots>=ruralSamples*.65&&ruralWater>=100,`Village coverage: ${ruralPlots}/${ruralSamples} plots, ${ruralAreas} villages, ${ruralWater} canal vertices`)
assert.ok(closedPasses>=7,`Only ${closedPasses} closed pass sites checked`)
assert.ok(streamExcluded>=20&&streamRetained>=10&&streamProbes>=500&&streamSeams>=1&&streamBlades>0,
  `Seasonal stream coverage: ${streamExcluded} excluded, ${streamRetained} retained, ${streamProbes} mesh probes, ${streamSeams} seams, ${streamBlades} blade vertices`)
console.log(`v3 farmland PASS — ${sampledCoverage}/${totalSamples} field samples, ${checkedSeams} shared canal edges, ${totalWater} water vertices, ${totalRoots} rooted blades, layer peak ${peakProxy} proxy / ${peakFull} full triangles`)
console.log(`v3 farmland road clearance PASS — ${roadProbes} roadway/shoulder probes, ${geometryRoadProbes} mesh probes, ${curvedEW} shifted EW and ${curvedNS} shifted NS stations`)
console.log(`v3 regional farmland PASS — ${regionalPlots} field tiles and ${regionalWater} canal vertices beyond the old valley cutoff, ${displacedPlots} tiles beyond their nominal row`)
console.log(`v3 village farmland PASS — ${ruralPlots}/${ruralSamples} samples across ${ruralAreas} villages, ${ruralWater} canal vertices, ${closedPasses} closed pass sites`)
console.log(`v3 seasonal stream setback PASS — ${streamExcluded} protected sites, ${streamRetained} adjacent field samples, ${streamProbes} mesh probes, ${streamSeams} canal seams`)
