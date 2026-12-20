// Planned county streets through survey queries, independently streamed geometry and the real Walker.
import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {M} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {BASIN_PITCH,TILE_SIZE,LANE_MAX_GRADE} from '../../src/world/v3/limits.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {valleyAxisV} from '../../src/world/v3/watershed.js'
import {roadAt,roadRibbonsInBounds,bridgesInBounds,saddlePassY,finishedGroundAt,ROAD_LIFT,SHELF_V} from '../../src/world/v3/roads.js'
import {createSupportSampler,transferListOf} from '../../src/world/v3/support.js'

function railPoint(st,side){
  return {u:st.u+side*st.nx*st.halfW,v:st.v+side*st.nv*st.halfW,y:st.y}
}

function roadNetwork(survey,k,j){
  const {root}=survey
  const plan=townPlan(root,k,j)
  const uMin=Math.min(...plan.streets.map(s=>s.lo))-8
  const uMax=Math.max(...plan.streets.map(s=>s.hi))+8
  const {ribbons,junctions}=roadRibbonsInBounds(root,uMin,uMax,j*BASIN_PITCH-246,j*BASIN_PITCH+375)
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
      const rd=roadAt(root,u,valleyAxisV(root,j,u)+v)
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
      assert.notEqual(roadAt(root,hi+18,valleyAxisV(root,j,hi+18)+v).id,ribbon.id)
    }
  }

  const crossStreets=ribbons.filter(r=>r.axis==='cross')
  assert.equal(crossStreets.length,plan.crossings.length+plan.crossings.filter(c=>c.bridge).length)
  for(const {u,from,to,halfW,bridge} of plan.crossings){
    const centerV=valleyAxisV(root,j,u)
    const middleV=centerV+(from+to)/2
    let lower,upper,span
    if(bridge){
      span=bridgesInBounds(root,u-5,u+5,centerV-1,centerV+1).find(b=>b.us===u)
      assert.ok(span,`missing independently streamed bridge at U=${u}`)
      assert.equal(span.halfW,halfW)
      lower=crossStreets.find(r=>r.pts[0].u===u&&r.pts.at(-1).v===span.v0)
      upper=crossStreets.find(r=>r.pts[0].u===u&&r.pts[0].v===span.v1)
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
      lower=upper=crossStreets.find(r=>r.pts[0].u===u&&r.pts[0].v<middleV&&r.pts.at(-1).v>middleV)
      assert.ok(lower,`missing crossing at U=${u}, offsets ${from}–${to}`)
    }
    for(const lateral of [-halfW+0.1,0,halfW-0.1]){
      const rd=roadAt(root,u+lateral,middleV)
      assert.equal(rd.id,span?.id??lower.id)
      assert.equal(rd.halfW,halfW)
      assert.equal(rd.blendT,1)
    }

    for(const [streetV,end,side] of [[from,lower.pts[0],1],[to,upper.pts.at(-1),-1]]){
      const a=railPoint(end,-1), b=railPoint(end,1)
      const mouth=junctions.find(jn=>jn.kind==='lane'&&jn.stopL.u===a.u&&jn.stopL.v===a.v)
      assert.ok(mouth,`missing junction at ${u}, offset ${streetV}`)
      assert.deepEqual(mouth.stopL,a)
      assert.deepEqual(mouth.stopR,b)
      const parent=parents.get(streetV)
      const parentRail=parent.pts.map(st=>railPoint(st,side))
      const first=parentRail.findIndex(p=>p.u===mouth.rail[0].u)
      assert.ok(first>=0)
      assert.deepEqual(mouth.rail,parentRail.slice(first,first+mouth.rail.length))
      const nearby=roadRibbonsInBounds(root,u-5,u+5,a.v-5,a.v+5)
      assert.ok(nearby.junctions.some(jn=>jn.stopL.u===a.u&&jn.stopL.v===a.v))
      const streamedParent=nearby.ribbons.find(r=>r.id===parent.id)
      assert.ok(streamedParent)
      for(const point of mouth.rail){
        assert.ok(streamedParent.pts.map(st=>railPoint(st,side))
          .some(p=>p.u===point.u&&p.v===point.v&&p.y===point.y))
      }
      const junc=parent.juncs.find(jn=>jn.u===u&&(parent.axis==='ew'?jn.side:jn.backSide)===side)
      assert.ok(junc)
      assert.ok(junc.swHw>junc.hw+1.25)
      for(const trimU of [u-junc.swHw,u+junc.swHw]){
        assert.ok(parent.pts.some(st=>st.u===trimU),`missing sidewalk trim at U=${trimU}`)
      }
    }

    let y0=roadAt(root,u,centerV+from).roadY
    for(let v=centerV+from+0.5;v<centerV+to;v+=0.5){
      const rd=roadAt(root,u,v)
      assert.ok(rd.dist<=rd.halfW,`carriageway gap on ${lower.id} at V=${v}`)
      assert.ok(Math.abs(rd.roadY-y0)/0.5<=LANE_MAX_GRADE,`grade spike on ${lower.id} at V=${v}`)
      y0=rd.roadY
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

function walkRoute(survey,route,bridge){
  const {frame,root}=survey
  const toDisplay=(u,v)=>frame.pointToDisplay(toQ(u),toQ(v)).map(fromQ)
  const tiles=new Map(), surfaces=[], collision=[], levels=[]
  const loadTileAt=(x,z)=>{
    const i=Math.floor(x/TILE_SIZE), j=Math.floor(z/TILE_SIZE)
    const key=`${i},${j}`
    if(tiles.has(key))return
    const full=compileV3Tile(survey,i,j,true)
    const proxy=compileV3Tile(survey,i,j,false)
    const support=structuredClone(full.tile.support,{transfer:transferListOf(full.tile.support)})
    const ox=(i+0.5)*TILE_SIZE, oz=(j+0.5)*TILE_SIZE
    const sample=createSupportSampler(support,ox,oz)
    surfaces.push(sample)
    for(const [a,y,b,...tail] of full.collision)collision.push([ox+a,y,oz+b,...tail])
    for(const [a,y,b,...tail] of full.levels)levels.push([ox+a,y,oz+b,...tail])
    tiles.set(key,{ox,oz,proxy,sample})
  }
  const samples=[]
  for(let s=1;s<route.length;s++){
    const [u0,v0]=route[s-1], [u1,v1]=route[s]
    const steps=Math.ceil(Math.hypot(u1-u0,v1-v0)/0.09)
    for(let n=s===1?0:1;n<=steps;n++){
      const u=u0+(u1-u0)*n/steps, v=v0+(v1-v0)*n/steps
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
    const key=`${Math.floor(x/TILE_SIZE)},${Math.floor(z/TILE_SIZE)}`
    const {ox,oz,proxy}=tiles.get(key)
    const mesh=proxy.tile.meshes[0]
    assert.equal(asphaltHits(mesh,x-ox+0.0031,z-oz+0.0023),1,`proxy asphalt gap/overlap at ${x}, ${z}`)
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

  for(const [u,v] of [route[0],route.at(-1)]){
    const rd=roadAt(root,u,v)
    const [tu,tv]=rd.tangent
    for(const side of [-1,1]){
      const lateral=side*(rd.halfW+0.65)
      const [x,z]=toDisplay(u-tv*lateral,v+tu*lateral)
      loadTileAt(x,z)
      const expected=rd.roadY+ROAD_LIFT+0.06
      const {sample}=tiles.get(`${Math.floor(x/TILE_SIZE)},${Math.floor(z/TILE_SIZE)}`)
      assert.ok(Math.abs(sample(x,z)-expected)<0.012,
        `missing sidewalk support for ${rd.id} at ${u}, ${v} side ${side}`)
    }
  }
}

const orientations=new Set()
for(let seed=1;orientations.size<4&&seed<=64;seed++){
  const survey=createSurvey(seed,world(seed))
  const {root,frame,home}=survey
  if(orientations.has(frame.turn))continue
  orientations.add(frame.turn)
  const plan=roadNetwork(survey,0,0)
  roadNetwork(survey,-2,3)

  // Walk a crossing at the far end of town, turn 90° at each junction, then reverse.
  const upper=plan.streets.at(-1)
  const crossing=plan.crossings.find(c=>c.to===upper.v&&c.u===home.seatU)
  assert.ok(crossing&&crossing.from>=SHELF_V)
  const {u,from,to}=crossing
  const towardInterior=upper.hi-u>=u-upper.lo?1:-1
  const center=valleyAxisV(root,0,u)
  const armU=u+towardInterior*12
  const arm=valleyAxisV(root,0,armU)
  walkRoute(survey,[[armU,arm+from],[u,center+from],[u,center+to],[armU,arm+to]])

  const crossingOfRiver=plan.crossings.find(c=>c.bridge)
  assert.ok(crossingOfRiver)
  const bridgeU=crossingOfRiver.u, riverV=valleyAxisV(root,0,bridgeU)
  const bridge=bridgesInBounds(root,bridgeU-4,bridgeU+4,riverV-1,riverV+1).find(b=>b.us===bridgeU)
  assert.ok(bridge)
  const fromStreet=plan.streets.find(s=>s.v===crossingOfRiver.from)
  const bankArmU=bridgeU+(fromStreet.hi-bridgeU>=bridgeU-fromStreet.lo?12:-12)
  const bankArmV=valleyAxisV(root,0,bankArmU)
  walkRoute(survey,[[bankArmU,bankArmV+crossingOfRiver.from],[bridgeU,riverV+crossingOfRiver.from],
    [bridgeU,riverV+crossingOfRiver.to],[bankArmU,bankArmV+crossingOfRiver.to]],bridge)

  // A window centred on the rear of the opposite bank does not contain the river or Main Street.
  const opposite=plan.crossings.find(c=>!c.bridge&&c.to===crossingOfRiver.from&&c.u===bridgeU)
  assert.ok(opposite)
  const outerStreet=plan.streets.find(s=>s.v===opposite.from)
  const outerArmU=bridgeU+(outerStreet.hi-bridgeU>=bridgeU-outerStreet.lo?12:-12)
  const outerArmV=valleyAxisV(root,0,outerArmU)
  const near=roadRibbonsInBounds(root,outerArmU-18,outerArmU+18,outerArmV+opposite.from-18,outerArmV+opposite.from+18)
  assert.ok(near.ribbons.some(r=>r.offsetV===opposite.from))
  assert.ok(near.ribbons.every(r=>r.axis!=='ew'))
  walkRoute(survey,[[outerArmU,outerArmV+opposite.from],[bridgeU,riverV+opposite.from],
    [bridgeU,riverV+opposite.to],[bankArmU,bankArmV+opposite.to]])
}
assert.equal(orientations.size,4)
roadNetwork(createSurvey(106,world(106)),0,0) // Opposite mouths place knots 2.7 mm apart on a back street.
console.log('v3 planned street network (all orientations, both banks, exact junctions, proxy asphalt, bridge parapets and bidirectional Walker) PASS')
