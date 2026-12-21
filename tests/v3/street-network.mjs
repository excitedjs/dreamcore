// Planned county streets through survey queries, independently streamed geometry and the real Walker.
import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {M} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {BASIN_PITCH,TILE_SIZE,LANE_MAX_GRADE} from '../../src/world/v3/limits.js'
import {siteU} from '../../src/world/v3/sites.js'
import {settlementRank,passOpen} from '../../src/world/v3/settlements.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {valleyAxisV,departureU} from '../../src/world/v3/watershed.js'
import {streetV,crossStation} from '../../src/world/v3/alignment.js'
import {roadAt,roadRibbonsInBounds,bridgesInBounds,saddlePassY,finishedGroundAt,ROAD_LIFT,SHELF_V} from '../../src/world/v3/roads.js'
import {createSupportSampler,transferListOf} from '../../src/world/v3/support.js'

// Check both diagonal directions: the reported derivative must follow the
// path, and the centerline must meet both planned endpoints.
for(const endU of [-18,18]){
  const cross={u:0,endU,vLo:20,vHi:80}
  let previous=crossStation(cross,cross.vLo).u
  for(let i=0;i<=120;i++){
    const v=cross.vLo+(cross.vHi-cross.vLo)*i/120
    const st=crossStation(cross,v)
    assert.ok(Number.isFinite(st.u)&&Number.isFinite(st.du))
    assert.ok((st.u-previous)*Math.sign(endU)>=-1e-9,'diagonal reversed direction')
    if(i>0&&i<120){
      const eps=1e-4, derivative=(crossStation(cross,v+eps).u-crossStation(cross,v-eps).u)/(2*eps)
      assert.ok(Math.abs(derivative-st.du)<1e-6,`incorrect crossing derivative at V=${v}`)
    }
    previous=st.u
  }
  const start=crossStation(cross,cross.vLo),end=crossStation(cross,cross.vHi)
  assert.ok(Math.abs(start.u)<1e-9&&Number.isFinite(start.du))
  assert.ok(Math.abs(end.u-endU)<1e-9&&Number.isFinite(end.du))
}

function railPoint(st,side){
  return {u:st.u+side*st.nx*st.halfW,v:st.v+side*st.nv*st.halfW,y:st.y}
}

let variedStreetStations=0
function roadNetwork(survey,k,j){
  const {root}=survey
  const plan=townPlan(root,k,j)
  const uMin=Math.min(...plan.streets.map(s=>s.lo))-8
  const uMax=Math.max(...plan.streets.map(s=>s.hi))+8
  const streetExtents=plan.streets.flatMap(s=>{
    const values=[streetV(root,j,s.lo,s.v),streetV(root,j,s.hi,s.v)]
    for(let u=s.lo+6;u<s.hi;u+=6)values.push(streetV(root,j,u,s.v))
    return values
  })
  const {ribbons,junctions}=roadRibbonsInBounds(root,uMin,uMax,Math.min(...streetExtents)-30,Math.max(...streetExtents)+30)
  const parents=new Map(ribbons.filter(r=>r.id===`trunk/ew/${j}`||r.id.startsWith(`urban/back/${k}/${j}/`))
    .map(r=>[r.offsetV??SHELF_V,r]))

  for(const street of plan.streets){
    const {v,lo,hi,halfW}=street
    const ribbon=parents.get(v)
    assert.ok(ribbon,`missing street at offset ${v}`)
    for(let i=1;i<ribbon.pts.length;i++){
      const a=ribbon.pts[i-1], b=ribbon.pts[i]
      const grade=fromQ(Math.abs(toQ(a.y)-toQ(b.y)))/Math.hypot(a.u-b.u,a.v-b.v)
      assert.ok(grade<=0.02,`quantized asphalt grade ${grade} on ${ribbon.id} at U=${a.u}`)
    }
    for(const u of [lo,(lo+hi)/2,hi]){
      if(Math.abs(streetV(root,j,u,v)-(valleyAxisV(root,j,u)+v))>0.05)variedStreetStations++
      const rd=roadAt(root,u,streetV(root,j,u,v))
      assert.equal(rd.id,ribbon.id)
      assert.equal(rd.halfW,halfW)
      assert.equal(rd.blendT,1)
      assert.equal(rd.isUrban,true)
    }
    if(v!==SHELF_V){
      assert.equal(ribbon.axis,'back')
      for(const st of [ribbon.pts[0],ribbon.pts.at(-1)]){
        assert.ok(roadAt(root,st.u,st.v).dist<=halfW)
      }
      assert.notEqual(roadAt(root,hi+18,streetV(root,j,hi+18,v)).id,ribbon.id)
    }
  }

  const crossStreets=ribbons.filter(r=>r.axis==='cross')
  assert.equal(crossStreets.length,plan.crossings.length+plan.crossings.filter(c=>c.bridge).length)
  for(const crossing of plan.crossings){
    const {u,endU,from,to,halfW,bridge}=crossing
    assert.ok(Number.isFinite(endU),'crossing must declare its upper endpoint')
    if(bridge)assert.equal(endU,u,'river bridges must remain straight')
    const fromV=streetV(root,j,u,from),toV=streetV(root,j,endU,to)
    const matching=crossStreets.filter(r=>r.cross?.id===crossing.id)
    assert.equal(matching.length,bridge?2:1,`wrong ribbon count for crossing ${crossing.id}`)
    const cross=matching[0].cross
    assert.equal(cross.u,u)
    assert.equal(cross.endU,endU)
    assert.ok(cross.vLo>=fromV-10&&cross.vLo<=fromV+15&&cross.vHi>=toV-15&&cross.vHi<=toV+10,
      `crossing endpoints do not meet the planned streets: ${crossing.id}`)
    const centerV=valleyAxisV(root,j,u)
    const middleV=bridge?centerV:(cross.vLo+cross.vHi)/2
    let lower,upper,span
    if(bridge){
      span=bridgesInBounds(root,u-5,u+5,centerV-1,centerV+1).find(b=>b.us===u)
      assert.ok(span,`missing independently streamed bridge at U=${u}`)
      assert.equal(span.halfW,halfW)
      lower=matching.find(r=>r.pts.at(-1).v===span.v0)
      upper=matching.find(r=>r.pts[0].v===span.v1)
      assert.ok(lower&&upper,`missing bridge approach at U=${u}`)
      assert.equal(lower.pts.at(-1).y,saddlePassY(root,j,u,span.v0).y)
      assert.equal(upper.pts[0].y,saddlePassY(root,j,u,span.v1).y)
      for(const approach of [lower,upper]){
        const a=approach.pts[0], b=approach.pts.at(-1)
        assert.ok(b.v>a.v,`missing land approach on ${approach.id}`)
        assert.ok(Math.abs(b.y-a.y)/(b.v-a.v)<=0.02,`steep land approach on ${approach.id}`)
      }
      assert.equal(finishedGroundAt(root,u,centerV).role,'bridge')
      assert.equal(finishedGroundAt(root,u+halfW+1,centerV).role,'water')
    }else{
      lower=upper=matching[0]
      assert.ok(lower.pts[0].v<middleV&&lower.pts.at(-1).v>middleV,
        `missing crossing at U=${u} → ${endU}, offsets ${from}–${to}`)
    }
    const mid=crossStation(cross,middleV),normal=Math.hypot(1,mid.du)
    assert.ok(Number.isFinite(mid.u)&&Number.isFinite(mid.du))
    for(const [v,x] of [[cross.vLo,u],[cross.vHi,endU]]){
      const st=crossStation(cross,v)
      assert.ok(Math.abs(st.u-x)<1e-8,
        `crossing must meet its parent street at ${x},${v}`)
    }
    if(endU!==u){
      const stations=[cross.vLo,.25*cross.vHi+.75*cross.vLo,middleV,
        .75*cross.vHi+.25*cross.vLo,cross.vHi].map(v=>crossStation(cross,v).u)
      for(let i=1;i<stations.length;i++)
        assert.ok((stations[i]-stations[i-1])*Math.sign(endU-u)>=-1e-8,
          `crossing reverses along its planned route: ${crossing.id}`)
    }
    for(const lateral of [-halfW+0.1,0,halfW-0.1]){
      const rd=roadAt(root,mid.u+lateral/normal,middleV-lateral*mid.du/normal)
      assert.equal(rd.id,span?.id??lower.id)
      assert.equal(rd.halfW,halfW)
      assert.equal(rd.blendT,1)
    }

    for(const [offset,end,side,mouthU] of [[from,lower.pts[0],1,u],[to,upper.pts.at(-1),-1,endU]]){
      const a=railPoint(end,-1), b=railPoint(end,1)
      const mouth=junctions.find(jn=>jn.kind==='lane'&&jn.stopL.u===a.u&&jn.stopL.v===a.v)
      assert.ok(mouth,`missing junction at ${mouthU}, offset ${offset}`)
      assert.deepEqual(mouth.stopL,a)
      assert.deepEqual(mouth.stopR,b)
      const parent=parents.get(offset)
      const parentRail=parent.pts.map(st=>railPoint(st,side))
      const first=parentRail.findIndex(p=>p.u===mouth.rail[0].u)
      assert.ok(first>=0)
      assert.deepEqual(mouth.rail,parentRail.slice(first,first+mouth.rail.length))
      const nearby=roadRibbonsInBounds(root,a.u-5,a.u+5,a.v-5,a.v+5)
      assert.ok(nearby.junctions.some(jn=>jn.stopL.u===a.u&&jn.stopL.v===a.v))
      const streamedParent=nearby.ribbons.find(r=>r.id===parent.id)
      assert.ok(streamedParent)
      for(const point of mouth.rail){
        assert.ok(streamedParent.pts.map(st=>railPoint(st,side))
          .some(p=>p.u===point.u&&p.v===point.v&&p.y===point.y))
      }
      const junc=parent.juncs.find(jn=>jn.crossId===crossing.id&&jn.u===mouthU&&(parent.axis==='ew'?jn.side:jn.backSide)===side)
      assert.ok(junc,`missing junction descriptor at ${mouthU}`)
      assert.ok(junc.swHw>junc.hw+1.25)
      for(const trimU of [mouthU-junc.swHw,mouthU+junc.swHw]){
        assert.ok(parent.pts.some(st=>st.u===trimU),`missing sidewalk trim at U=${trimU}`)
      }
    }

    const vStart=streetV(root,j,u,from),vEnd=streetV(root,j,endU,to)
    const station=v=>v<=cross.vLo?u:v>=cross.vHi?endU:crossStation(cross,v).u
    let prevU=u,y0=roadAt(root,u,vStart).roadY,prevV=vStart
    for(let v=vStart+0.5;v<vEnd;v+=0.5){
      const cu=station(v),rd=roadAt(root,cu,v)
      assert.ok(rd.dist<=rd.halfW,`carriageway gap on ${lower.id} at ${cu},${v}, seed ${survey.seed}; nearest ${rd.id} dist=${rd.dist} halfW=${rd.halfW}`)
      assert.ok(Math.abs(rd.roadY-y0)/Math.hypot(cu-prevU,v-prevV)<=LANE_MAX_GRADE,
        `grade spike on ${lower.id} at ${cu},${v}, seed ${survey.seed}`)
      prevU=cu;prevV=v;y0=rd.roadY
    }
  }
  return plan
}

function asphaltHits(mesh,x,z){
  const {data,index}=mesh
  let count=0
  for(let i=0;i<index.length;i+=3){
    const a=index[i]*16, b=index[i+1]*16, c=index[i+2]*16
    if(data[a+11]!==M.asphalt)continue
    const bx=data[b]-data[a], bz=data[b+2]-data[a+2]
    const cx=data[c]-data[a], cz=data[c+2]-data[a+2]
    const den=bx*cz-bz*cx
    if(Math.abs(den)<1e-8)continue
    const dx=x-data[a], dz=z-data[a+2]
    const s=(dx*cz-dz*cx)/den, t=(bx*dz-bz*dx)/den
    if(s>=0&&t>=0&&s+t<=1)count++
  }
  return count
}

function walkRoute(survey,route,bridge,{checkSidewalk=true}={}){
  const {frame,root}=survey
  const toGlobal=(u,v)=>frame.pointToDisplay(toQ(u),toQ(v)).map(fromQ)
  const [startX,startZ]=toGlobal(...route[0])
  const originX=Math.floor(startX/TILE_SIZE)*TILE_SIZE,originZ=Math.floor(startZ/TILE_SIZE)*TILE_SIZE
  const toDisplay=(u,v)=>{const [x,z]=toGlobal(u,v);return [x-originX,z-originZ]}
  const tileAt=(x,z)=>[Math.floor((x+originX)/TILE_SIZE),Math.floor((z+originZ)/TILE_SIZE)]
  const tiles=new Map(), surfaces=[], collision=[], levels=[]
  const loadTileAt=(x,z)=>{
    const [i,j]=tileAt(x,z)
    const key=`${i},${j}`
    if(tiles.has(key))return
    const full=compileV3Tile(survey,i,j,true)
    const proxy=compileV3Tile(survey,i,j,false)
    const support=structuredClone(full.tile.support,{transfer:transferListOf(full.tile.support)})
    const ox=(i+0.5)*TILE_SIZE-originX, oz=(j+0.5)*TILE_SIZE-originZ
    const sample=createSupportSampler(support,ox,oz)
    surfaces.push(sample)
    for(const [a,y,b,...tail] of full.collision)collision.push([ox+a,y,oz+b,...tail])
    for(const [a,y,b,...tail] of full.levels)levels.push([ox+a,y,oz+b,...tail])
    tiles.set(key,{ox,oz,proxy,sample})
  }
  const samples=[]
  for(let s=1;s<route.length;s++){
    const [u0,v0]=route[s-1], [u1,v1,cross]=route[s]
    const steps=Math.ceil(Math.hypot(u1-u0,v1-v0)*(cross?1.5:1)/0.09)
    for(let n=s===1?0:1;n<=steps;n++){
      const v=v0+(v1-v0)*n/steps
      const u=cross?(v<=cross.vLo?cross.u:v>=cross.vHi?cross.endU:crossStation(cross,v).u):u0+(u1-u0)*n/steps
      const [x,z]=toDisplay(u,v)
      samples.push({x,z,u,v})
      loadTileAt(x,z)
    }
  }

  const barrierProbes=bridge?[bridge.bridgeV0+0.8,bridge.axisV,bridge.bridgeV1-0.8]:[]
  for(const v of barrierProbes){
    for(const side of [-1,1])loadTileAt(...toDisplay(bridge.us+side*(bridge.halfW+1),v))
  }
  assert.ok(tiles.size>1,'route must cross a streaming seam')
  const walker=new Walker({surfaces,collision,levels,landmarks:[],travelLimit:700})
  for(const direction of [samples,[...samples].reverse()]){
    let feet=walker.floor(direction[0].x,direction[0].z,Infinity)
    assert.ok(Number.isFinite(feet))
    for(const {x,z,u,v} of direction){
      const [rx,y,rz]=walker.resolve(x,z,feet)
      assert.ok(Math.hypot(rx-x,rz-z)<0.002,`Walker blocked at ${u}, ${v} (seed ${survey.seed})`)
      assert.ok(Math.abs(y-feet)<0.035,`Walker floor gap at ${u}, ${v} (seed ${survey.seed})`)
      const road=roadAt(root,u,v)
      assert.ok(Math.abs(y-road.roadY-ROAD_LIFT)<0.025,`Walker is off asphalt at ${u}, ${v}`)
      feet=y
    }
  }

  for(let s=3;s<samples.length;s+=37){
    const {x,z}=samples[s]
    // Offset the probe off triangle edges first, then select its owning tile;
    // an offset can cross a tile seam even when the route point did not.
    const qx=x+0.0031,qz=z+0.0023
    loadTileAt(qx,qz)
    const key=tileAt(qx,qz).join(',')
    const {ox,oz,proxy}=tiles.get(key)
    const mesh=proxy.tile.meshes[0]
    assert.equal(asphaltHits(mesh,qx-ox,qz-oz),1,`proxy asphalt gap/overlap at ${qx}, ${qz}`)
  }

  for(const v of barrierProbes){
    for(const side of [-1,1]){
      const [x0,z0]=toDisplay(bridge.us,v)
      let feet=walker.floor(x0,z0,Infinity), blocked=false
      for(let offset=0.05;offset<bridge.halfW+1;offset+=0.05){
        const [x,z]=toDisplay(bridge.us+side*offset,v)
        const [rx,y,rz]=walker.resolve(x,z,feet)
        assert.ok(y>bridge.deckY-0.02,`Walker dropped beside ${bridge.id} at V=${v}`)
        if(Math.hypot(x-rx,z-rz)>0.02){blocked=true;break}
        feet=y
      }
      assert.ok(blocked,`Walker passed ${bridge.id} parapet at V=${v}, side ${side}`)
    }
  }

  if(checkSidewalk)for(const [u,v] of [route[0],route.at(-1)]){
    const rd=roadAt(root,u,v)
    const [tu,tv]=rd.tangent
    for(const side of [-1,1]){
      const lateral=side*(rd.halfW+0.65)
      const [x,z]=toDisplay(u-tv*lateral,v+tu*lateral)
      loadTileAt(x,z)
      const expected=rd.roadY+ROAD_LIFT+0.06
      const {sample}=tiles.get(tileAt(x,z).join(','))
      assert.ok(Math.abs(sample(x,z)-expected)<0.012,
        `missing sidewalk support for ${rd.id} at ${u}, ${v} side ${side}`)
    }
  }
}

// Build the walking path from the actual streamed crossing description, so the
// Walker follows the actual centerline between its planned endpoints.
function walkPlannedCrossing(survey,plan,crossing,bridge=null,row=survey.home.j){
  const {root}=survey,{u,endU,from,to}=crossing
  const fromV=streetV(root,row,u,from),toV=streetV(root,row,endU,to)
  const bounds=[Math.min(u,endU)-12,Math.max(u,endU)+12,fromV-12,toV+12]
  const {ribbons}=roadRibbonsInBounds(root,...bounds)
  const matching=ribbons.filter(r=>r.axis==='cross'&&r.cross?.id===crossing.id)
  assert.ok(matching.length,`missing streamed crossing ${u} → ${endU}`)
  const cross=matching[0].cross
  const lower=plan.streets.find(s=>s.v===from),upper=plan.streets.find(s=>s.v===to)
  assert.ok(lower&&upper)
  const arm=(street,x)=>x+(street.hi-x>=x-street.lo?12:-12)
  const lowerArm=arm(lower,u),upperArm=arm(upper,endU)
  const streetSamples=(a,b,offset)=>{
    const points=[],steps=Math.ceil(Math.abs(b-a))
    for(let i=0;i<=steps;i++){
      const x=a+(b-a)*i/steps
      points.push([x,streetV(root,row,x,offset)])
    }
    return points
  }
  walkRoute(survey,[...streetSamples(lowerArm,u,from),[endU,toV,cross],
    ...streetSamples(endU,upperArm,to).slice(1)],bridge)
}

// Choose actual nonuniform sites for both urban settlement types. Villages
// deliberately have no local network and are excluded from these probes.
function regionalSite(root,rank){
  for(let radius=1;radius<=5;radius++)for(let j=-radius;j<=radius;j++)for(let k=-radius;k<=radius;k++){
    if(Math.max(Math.abs(k),Math.abs(j))!==radius)continue
    if(settlementRank(root,k,j)!==rank||siteU(root,k,j)===k*BASIN_PITCH)continue
    return {k,j}
  }
  throw Error(`No irregular ${rank} site found`)
}
// Survey long inter-town reaches instead of requiring a particular angle at a
// selected location. Exercise regional V culling at the most displaced river
// and at the largest actual road offset, and protect open saddle shoulders.
function checkRegionalAlignment(){
  let bestOffset=null,bestAxis=null,maxTurn=0,shoulders=0
  for(const seed of [1,2,5,6,42,731]){
    const root=world(seed),survey=createSurvey(seed,root)
    for(const k of [-2,-1,0,1,2])for(const j of [-2,-1,0,1,2]){
      const pass=passOpen(root,k,j)||passOpen(root,k,j-1)
      const departure=departureU(root,k,j)
      if(pass)for(const d of [-8,0,8]){
        const u=departure+d
        assert.ok(Math.abs(streetV(root,j,u)-(valleyAxisV(root,j,u)+SHELF_V))<1e-7,
          `EW approach moved onto pass shoulder at seed=${seed}, (${k},${j}), U=${u}`)
        shoulders++
      }
      const left=siteU(root,k,j),right=siteU(root,k+1,j)
      if(right-left<800)continue
      // Probe the open inter-town reach, away from junctions and town edges;
      // rural sites may be bypassed without a return to a fixed local offset.
      for(let u=Math.ceil((left+350)/6)*6;u<right-350;u+=12){
        if(pass&&Math.abs(u-departure)<60)continue
        const v=streetV(root,j,u),axis=valleyAxisV(root,j,u)
        const offset=Math.abs(v-axis-SHELF_V),axisShift=Math.abs(axis-j*BASIN_PITCH)
        const turn=Math.abs(streetV(root,j,u+6)-2*v+streetV(root,j,u-6))/6
        maxTurn=Math.max(maxTurn,turn)
        const candidate={seed,survey,root,k,j,u,v,offset,axisShift}
        if(!bestOffset||offset>bestOffset.offset)bestOffset=candidate
        if(!bestAxis||axisShift>bestAxis.axisShift)bestAxis=candidate
      }
    }
  }
  assert.ok(shoulders>0,'expected open pass shoulder probes')
  assert.ok(bestOffset&&bestOffset.offset>8,'inter-town road never takes a significant long-run offset')
  assert.ok(bestAxis&&bestAxis.axisShift>40,'expected a river beyond the old regional V envelope')
  // Bound abrupt six-metre heading changes without imposing a particular
  // local bend, bearing or oscillation on any one road.
  assert.ok(maxTurn<.08,`abrupt inter-town heading change ${maxTurn}`)
  for(const c of [bestOffset,bestAxis]){
    const rd=roadAt(c.root,c.u,c.v)
    assert.ok(rd.dist<.05&&rd.blendT>.99,`regional EW query misses its centerline at ${c.u},${c.v}`)
    const {ribbons}=roadRibbonsInBounds(c.root,c.u-4,c.u+4,c.v-4,c.v+4)
    const rib=ribbons.find(r=>r.id===`trunk/ew/${c.j}`)
    assert.ok(rib,`regional EW ribbon culled at ${c.u},${c.v}, row=${c.j}`)
    const i=rib.pts.findIndex((p,n)=>n>0&&rib.pts[n-1].u<=c.u&&p.u>=c.u)
    assert.ok(i>0,`regional EW stations do not bracket U=${c.u}`)
    const a=rib.pts[i-1],b=rib.pts[i],t=(c.u-a.u)/(b.u-a.u)
    assert.ok(Math.abs(a.v+(b.v-a.v)*t-c.v)<.1,'streamed EW centerline differs from alignment')
  }
  const c=bestOffset,route=[]
  // Walk farther than one tile, independent of the actual bend position.
  for(let u=c.u-TILE_SIZE;u<=c.u+TILE_SIZE;u+=1)route.push([u,streetV(c.root,c.j,u)])
  walkRoute(c.survey,route,null,{checkSidewalk:false})
}

const orientations=new Set(),regionalRanks=new Set()
let diagonalWalks=0,walkedRegional=false
for(let seed=1;orientations.size<4&&seed<=64;seed++){
  const survey=createSurvey(seed,world(seed))
  const {root,frame,home}=survey
  if(orientations.has(frame.turn))continue
  orientations.add(frame.turn)
  const plan=roadNetwork(survey,0,0)
  for(const rank of ['county','market']){
    const {k,j}=regionalSite(root,rank)
    const regionalPlan=roadNetwork(survey,k,j)
    regionalRanks.add(rank)
    if(!walkedRegional){
      const regional=regionalPlan.crossings.find(c=>!c.bridge&&c.u!==c.endU)
        ??regionalPlan.crossings.find(c=>!c.bridge)
      assert.ok(regional,`missing ${rank} crossing at (${k},${j})`)
      walkPlannedCrossing(survey,regionalPlan,regional,null,j)
      walkedRegional=true
    }
  }

  // Walk a far-end crossing and both junction turns, then reverse.
  const upper=plan.streets.at(-1)
  const crossing=plan.crossings.find(c=>c.to===upper.v&&(c.u===home.seatU||c.endU===home.seatU))
    ??plan.crossings.find(c=>c.to===upper.v&&!c.bridge)
  assert.ok(crossing&&crossing.from>=SHELF_V)
  walkPlannedCrossing(survey,plan,crossing)
  if(crossing.endU!==crossing.u)diagonalWalks++

  // Exercise an actual diagonal (in addition to the far-end route).
  const diagonal=plan.crossings.find(c=>!c.bridge&&c.endU!==c.u)
  assert.ok(diagonal,`orientation ${frame.turn} must exercise a real diagonal crossing`)
  if(diagonal!==crossing){walkPlannedCrossing(survey,plan,diagonal);diagonalWalks++}

  const crossingOfRiver=plan.crossings.find(c=>c.bridge)
  assert.ok(crossingOfRiver)
  const bridgeU=crossingOfRiver.u, riverV=valleyAxisV(root,0,bridgeU)
  const bridge=bridgesInBounds(root,bridgeU-4,bridgeU+4,riverV-1,riverV+1).find(b=>b.us===bridgeU)
  assert.ok(bridge)
  walkPlannedCrossing(survey,plan,crossingOfRiver,bridge)

  // A window centred on the rear of the opposite bank excludes Main Street.
  const opposite=plan.crossings.find(c=>!c.bridge&&c.to===crossingOfRiver.from&&c.endU===bridgeU)
  assert.ok(opposite)
  const outerStreet=plan.streets.find(s=>s.v===opposite.from)
  const outerArmU=opposite.u+(outerStreet.hi-opposite.u>=opposite.u-outerStreet.lo?12:-12)
  const outerArmV=streetV(root,0,outerArmU,opposite.from)
  const near=roadRibbonsInBounds(root,outerArmU-18,outerArmU+18,outerArmV-18,outerArmV+18)
  assert.ok(near.ribbons.some(r=>r.offsetV===opposite.from))
  // Broad-phase streaming may return a remote trunk descriptor. Check its
  // actual segments and width against the window, not descriptor presence.
  const intersectsWindow=r=>r.pts.slice(1).some((b,i)=>{
    const a=r.pts[i],w=Math.max(a.halfW,b.halfW)
    return Math.max(a.u,b.u)+w>=outerArmU-18&&Math.min(a.u,b.u)-w<=outerArmU+18&&
      Math.max(a.v,b.v)+w>=outerArmV-18&&Math.min(a.v,b.v)-w<=outerArmV+18
  })
  assert.ok(near.ribbons.filter(r=>r.axis==='ew').every(r=>!intersectsWindow(r)),
    'opposite-bank probe window intersects the main trunk')
  walkPlannedCrossing(survey,plan,opposite)
  if(opposite.endU!==opposite.u)diagonalWalks++
}
assert.equal(orientations.size,4)
assert.deepEqual([...regionalRanks].sort(),['county','market'])
assert.ok(walkedRegional,'at least one irregular regional town must be walked')
assert.ok(diagonalWalks>0,'at least one real diagonal must be walked')
assert.ok(variedStreetStations>0,'planned streets must include non-river-following alignments')
roadNetwork(createSurvey(106,world(106)),0,0) // Opposite mouths place knots 2.7 mm apart on a back street.
checkRegionalAlignment()
console.log('v3 planned street network (all orientations, both banks, diagonal crossings, exact junctions, proxy asphalt, bridge parapets and bidirectional Walker) PASS')
