import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {FX,M,stride} from '../../src/world/geometry.js'
import {commercialCenter} from '../../src/world/v3/commercial.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {Q,TILE_SIZE,TILE_TICKS} from '../../src/world/v3/limits.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {roadRibbonsInBounds,urbanRoads} from '../../src/world/v3/roads.js'
import {sidewalkTurns,turnPanels} from '../../src/world/v3/sidewalk-turns.js'
import {world} from '../../src/world/v3/seed.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {countyCompounds} from '../../src/world/v3/zoning.js'

const sub=([x,z],[u,v])=>[x-u,z-v]
const cross=([x,z],[u,v])=>x*v-z*u
const add=([x,z],[u,v],t=1)=>[x+t*u,z+t*v]
const mix=(a,b,t)=>add(a,sub(b,a),t)
const orient=(a,b,p)=>cross(sub(b,a),sub(p,a))
const uv=({u,v})=>[u,v]

function surfaces(tile,x,z,centre,includeFloor=false){
  const faces=[]
  for(const [mesh,{data,index}] of tile.meshes.entries())for(let k=0;k<index.length;k+=3){
    const a=index[k]*stride,b=index[k+1]*stride,c=index[k+2]*stride
    const mat=data[a+11],fx=data[a+12]
    const road=mat===M.asphalt&&fx===FX.wet,paver=fx===FX.paver
    const curb=mat===M.stone&&fx===FX.wet
    const bed=mat===M.paving&&fx===FX.wet,earth=fx===FX.earth
    if(!road&&!paver&&!curb&&!bed&&!earth&&!(includeFloor&&(mat===M.stone||mat===M.floor)))continue
    const poly=[a,b,c].map(i=>[x+data[i],z+data[i+2]])
    const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1])
    const x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs)
    if(x0>centre[0]+11||x1<centre[0]-11||z0>centre[1]+11||z1<centre[1]-11)continue
    const det=orient(...poly)
    if(det>=-1e-8)continue
    faces.push({poly,det,ys:[data[a+1],data[b+1],data[c+1]],x0,x1,z0,z1,mesh,road,paver,curb,bed,earth,
      structural:includeFloor&&mat===M.stone&&!road&&!paver&&!curb&&!bed&&!earth})
  }
  return faces
}

function topAt(faces,[x,z],structuralCap=Infinity){
  let top=null
  for(const f of faces){
    if(x<f.x0||x>f.x1||z<f.z0||z>f.z1)continue
    const [a,b,c]=f.poly,p=[x,z]
    const w=[orient(b,c,p)/f.det,orient(c,a,p)/f.det,orient(a,b,p)/f.det]
    if(w.some(t=>t< -1e-8))continue
    const y=w.reduce((sum,t,i)=>sum+t*f.ys[i],0)
    if(f.structural&&y>structuralCap)continue
    if(!top||y>top.y)top={...f,y}
  }
  return top
}

// Find actual downward-facing stone undersides independently from the walk
// faces. An overhead slab is only excluded from the visible-walk comparison
// when its underside clears the same 1.723 m envelope Walker.resolve uses.
function stoneUndersides(tile,x,z){
  const faces=[]
  for(const [mesh,{data,index}] of tile.meshes.entries())for(let k=0;k<index.length;k+=3){
    const a=index[k]*stride,b=index[k+1]*stride,c=index[k+2]*stride
    if(data[a+11]!==M.stone||data[a+12]===FX.wet)continue
    const poly=[a,b,c].map(i=>[x+data[i],z+data[i+2]])
    const det=orient(...poly)
    if(det<=1e-8)continue
    const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1])
    faces.push({poly,det,ys:[data[a+1],data[b+1],data[c+1]],x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs),mesh})
  }
  return faces
}
function faceY(f,[x,z]){
  if(x<f.x0||x>f.x1||z<f.z0||z>f.z1)return null
  const [a,b,c]=f.poly,p=[x,z]
  const w=[orient(b,c,p)/f.det,orient(c,a,p)/f.det,orient(a,b,p)/f.det]
  return w.some(t=>t< -1e-8)?null:w.reduce((sum,t,i)=>sum+t*f.ys[i],0)
}
function undersideAt(faces,point,upper,upperY){
  let lowest=Infinity
  for(const f of faces){
    // Slab top and underside should share projected bounds and batch. This is
    // not object identity after batching, so select the lowest matching face.
    if(f.mesh!==upper.mesh||['x0','x1','z0','z1'].some(k=>Math.abs(f[k]-upper[k])>1e-5))continue
    const y=faceY(f,point)
    // The 0.5 m bound is conservative: unusually thick overheads fail
    // rather than being silently ignored. If faces overlap, use the lowest.
    if(y!==null&&y<=upperY&&upperY-y<=.5&&y<lowest)lowest=y
  }
  return lowest
}
function walkSurface(faces,undersides,point,walk){
  const headroom=1.723 // Walker.resolve vertical envelope
  const top=topAt(faces,point,walk+headroom)
  let overhead=false,clearance=Infinity,clear=true
  for(const f of faces){
    if(!f.structural)continue
    const y=faceY(f,point)
    if(y===null||y<=walk+headroom)continue
    overhead=true
    const underside=undersideAt(undersides,point,f,y)
    if(underside===Infinity){clear=false;clearance=-Infinity;continue}
    clearance=Math.min(clearance,underside-walk)
    if(underside-walk<headroom)clear=false
  }
  return {top,overhead,clearance,clear}
}

// Controls: a 66 mm real surface step stays visible, a low underside fails
// clearance, and a high slab with a measured underside is not mistaken for
// the walk. Coordinates intentionally share the same projected triangle.
{
  const poly=[[0,0],[0,2],[2,0]],det=orient(...poly),face=(y,structural=false)=>({poly,det,ys:[y,y,y],x0:0,x1:2,z0:0,z1:2,structural})
  const downPoly=[poly[0],poly[2],poly[1]],down={poly:downPoly,det:orient(...downPoly),ys:[1.6,1.6,1.6],x0:0,x1:2,z0:0,z1:2}
  const point=[.25,.25],floor=face(0),slab=face(2,true)
  assert.ok(Math.abs(walkSurface([floor,face(.066,true)],[],point,0).top.y)>.01,'66 mm structural step must fail the existing tolerance')
  assert.equal(walkSurface([floor,slab],[down],point,0).clear,false,'low overhead must fail clearance')
  const high={...down,ys:[1.9,1.9,1.9]},result=walkSurface([floor,slab],[high],point,0)
  assert.equal(result.top.y,0);assert.equal(result.overhead,true);assert.equal(result.clear,true)
  assert.ok(walkSurface([floor,face(.4,true),slab],[high],point,0).top.y>.01,'0.4 m step under a high balcony must remain visible')
  assert.equal(walkSurface([floor,slab],[{...high,x1:3}],point,0).clear,false,'unrelated underside must not certify an overhead slab')
  assert.equal(walkSurface([floor,slab],[high,down],point,0).clear,false,'higher coincident underside must not hide a low overhang')
}

// Intersect projected triangles, insetting the clip triangle by two
// coordinate ticks to ignore independent rounding.
function triangleOverlap(paver,road){
  if(paver.x1<=road.x0||paver.x0>=road.x1||paver.z1<=road.z0||paver.z0>=road.z1)return false
  let poly=paver.poly
  for(let i=0;i<3&&poly.length>=3;i++){
    const a=road.poly[i],b=road.poly[(i+1)%3]
    const margin=2/Q*Math.hypot(...sub(b,a))
    const inside=[]
    let p=poly.at(-1),d=-orient(a,b,p)-margin
    for(const q of poly){
      const e=-orient(a,b,q)-margin
      if(d*e<0)inside.push(mix(p,q,d/(d-e)))
      if(e>=0)inside.push(q)
      p=q;d=e
    }
    poly=inside
  }
  let area=0
  for(let i=2;i<poly.length;i++)area+=orient(poly[0],poly[i-1],poly[i])
  return Math.abs(area)>2/(Q*Q)
}

const failures=[]
let cornerProbes=0,curbProbes=0,crowns=0
for(const seed of [42,9]){
  const root=world(seed),survey=createSurvey(seed,root),{home,frame}=survey
  const plan=townPlan(root,0,0),centre=commercialCenter(root,home,plan)
  assert.ok(centre,'Fixture requires a genuine four-way town centre')
  const crossRoad=urbanRoads(root,0,0,plan).crossings.find(c=>c.id===centre.upper.id)
  const mouth=crossRoad.lowerMouth
  const first=uv(mouth.rail[0]),last=uv(mouth.rail.at(-1))
  if(seed===9)assert.ok(Math.abs((last[1]-first[1])/(last[0]-first[0]))>.06,
    'The rotated fixture requires an oblique trunk')
  const toDisplay=p=>frame.pointToDisplay(...p.map(toQ)).map(fromQ)
  const displayCentre=toDisplay([centre.u,centre.v]),[cx,cz]=displayCentre
  const faces=[]
  for(let i=Math.floor((cx-11)/TILE_SIZE);i<=Math.floor((cx+11)/TILE_SIZE);i++)
    for(let j=Math.floor((cz-11)/TILE_SIZE);j<=Math.floor((cz+11)/TILE_SIZE);j++){
      const {tile}=compileV3Tile(survey,i,j,true)
      faces.push(...surfaces(tile,(i+.5)*TILE_SIZE,(j+.5)*TILE_SIZE,displayCentre))
    }
  const roads=faces.filter(f=>f.road),pavers=faces.filter(f=>f.paver)
  assert.ok(roads.length&&pavers.length,'Fixture must contain paved sidewalks and asphalt')
  const overlap=pavers.find(p=>roads.some(r=>triangleOverlap(p,r)))
  if(overlap)failures.push(`Seed ${seed} has a paver on asphalt near ${overlap.poly[0].join(',')}`)
  crowns+=pavers.length

  const lots=countyCompounds(root,0,0).filter(c=>
    Math.hypot(c.su-centre.u,c.sv-centre.v)<30+Math.hypot(c.w,c.d)/2)
  const outsideLots=([u,v])=>lots.every(c=>{
    const du=u-c.su,dv=v-c.sv
    return Math.abs(du*c.faceV-dv*c.faceU)>=c.w/2+.01||Math.abs(du*c.faceU+dv*c.faceV)>=c.d/2+.01
  })
  for(const side of [-1,1]){
    // Seed 42's reported corner is on the upper arm at the last rail
    // vertex, display (+X,-Z). The other side has the same public function.
    const anchor=side<0?first:last,stop=uv(side<0?mouth.stopL:mouth.stopR)
    const tag=`Seed ${seed} corner at ${toDisplay(anchor).join(',')}`
    const point=(t,inset)=>add(mix(anchor,stop,t),[side,0],inset)

    // The other kerb turns onto the trunk. Locate that edge from the
    // compiled asphalt, so the test also follows a curved trunk rail.
    function trunkEdge(distance){
      const u=anchor[0]+side*distance
      let lo=anchor[1]-.45,hi=anchor[1]+.45
      const onRoad=v=>Boolean(topAt(roads,toDisplay([u,v])))
      assert.ok(onRoad(lo)&&!onRoad(hi),`${tag} could not bracket the trunk kerb`)
      for(let i=0;i<13;i++){
        const mid=(lo+hi)/2
        if(onRoad(mid))lo=mid
        else hi=mid
      }
      return [u,(lo+hi)/2]
    }
    const trunkPoint=(edge,inset)=>add(edge,[0,1],inset)
    function pavingBand(label,across,from,to){
      let paved=0,total=0
      for(let i=0;i<9;i++){
        const lane=across(from+(to-from)*(i+.5)/9)
        for(let j=0;j<11;j++){
          const p=lane(.22+.91*(j+.5)/11)
          assert.ok(outsideLots(p),`${tag} probe fell inside a lot`)
          if(topAt(faces,toDisplay(p))?.paver)paved++
          total++
        }
      }
      cornerProbes+=total
      if(paved/total<.55)failures.push(`${tag} ${label}: only ${paved}/${total} visible pavers`)
    }
    const crossLane=t=>inset=>point(t,inset)
    const trunkLane=t=>{
      const edge=trunkEdge(t)
      return inset=>trunkPoint(edge,inset)
    }
    pavingBand('mouth at turn',crossLane,.12,.38)
    pavingBand('middle of mouth',crossLane,.38,.64)
    pavingBand('mouth at cross-street sidewalk',crossLane,.64,.91)
    pavingBand('trunk sidewalk near turn',trunkLane,.25,1.15)
    pavingBand('trunk sidewalk toward existing pavers',trunkLane,1.15,2.15)

    // The 160 mm kerb carries the turn. Compare its top against the
    // adjacent carriageway at the same station along both legs.
    function curbLine(label,across,stations){
      let missing=0
      for(const t of stations){
        const lane=across(t),road=topAt(roads,toDisplay(lane(-.09)))
        assert.ok(road,`${tag} lost the asphalt next to the curb`)
        for(const inset of [.045,.095,.14]){
          const curb=topAt(faces,toDisplay(lane(inset)))
          if(!curb?.curb||curb.y-road.y<.025||curb.y-road.y>.11)missing++
          curbProbes++
        }
      }
      if(missing)failures.push(`${tag} ${label}: ${missing}/${stations.length*3} samples missing a raised curb next to the asphalt`)
    }
    curbLine('mouth',crossLane,[.16,.30,.45,.60,.74,.88])
    curbLine('trunk',trunkLane,[.30,.62,.94,1.26,1.58,1.90])
  }
}

assert.equal(failures.length,0,`Footway corners:\n${failures.join('\n')}`)
console.log(`Footway corners PASS — ${cornerProbes} public paving probes, ${curbProbes} curb probes, and ${crowns} paver triangles checked against asphalt`)

// Seed 42's two L entrances had a 66 mm step at |Z|=4.25. Sample from the
// old sidewalk through the new graded bed and onto the flat counter apron.
{
  const seed=42,root=world(seed),survey=createSurvey(seed,root),{frame}=survey
  const corners=countyCompounds(root,0,0).filter(c=>c.corner).map(c=>{
    const [x,z]=frame.pointToDisplay(toQ(c.su),toQ(c.sv)).map(fromQ)
    return {x,z,y:c.padY}
  })
  const gradeFailures=[]
  let probes=0,largestStep=0
  for(const side of [-1,1]){
    const apron=corners.find(c=>c.x>0&&c.x<30&&Math.sign(c.z)===side&&Math.abs(c.z)<25)
    assert.ok(apron,'Expected a real L storefront beside each side of the seed 42 junction')
    const j=side<0?-1:0,ox=TILE_SIZE/2,oz=(j+.5)*TILE_SIZE
    const {tile,levels,collision}=compileV3Tile(survey,0,j,true)
    const shift=([x,y,z,...rest])=>[x+ox,y,z+oz,...rest]
    const sample=createSupportSampler(tile.support,ox,oz)
    const walker=new Walker({levels:levels.map(shift),collision:collision.map(shift),surfaces:[sample],landmarks:[]})
    const faces=surfaces(tile,ox,oz,[10,0],true)
    const undersides=stoneUndersides(tile,ox,oz)
    // Reconstruct the structural bed before comparing overlapping bedding
    // triangles. Worn soil is rendered 6 mm below its support datum.
    const beds=faces.filter(f=>f.bed||f.earth).map(f=>
      f.earth?{...f,ys:f.ys.map(y=>y+.006)}:f)
    for(const x of [8.1,10,12]){
      let previous
      for(let mm=4020;mm<=5610;mm+=5){
        const z=side*mm/1000,point=[x,z]
        const raw=sample(x,z),walk=walker.floor(x,z,Infinity)
        const {top,overhead,clear,clearance}=walkSurface(faces,undersides,point,walk)
        const bed=topAt(beds,point)
        const tag=`Seed 42 forecourt at (${x}, ${z.toFixed(3)})`
        probes++
        if(!top||!bed||!Number.isFinite(raw)||!Number.isFinite(walk)){
          gradeFailures.push(`${tag}: missing pavement or support`)
          continue
        }
        const bedY=bed.y
        if(!clear)gradeFailures.push(`${tag}: overhead stone underside has insufficient or missing clearance (${clearance} m, overhead=${overhead})`)
        if(Math.abs(raw-bedY)>1/Q||Math.abs(walk-raw)>1/Q||Math.abs(top.y-walk)>.01)
          gradeFailures.push(`${tag}: visible ${top.y}, bed ${bedY}, raw support ${raw}, Walker floor ${walk}`)
        if(previous){
          const step=Math.max(Math.abs(bedY-previous.bedY),Math.abs(raw-previous.raw),Math.abs(walk-previous.walk))
          largestStep=Math.max(largestStep,step)
          // Allow a 20% rise over 5 mm plus three ticks at a rounded edge.
          if(step>.001+3/Q||Math.abs(top.y-previous.top)>.01)
            gradeFailures.push(`${tag}: discontinuity of ${(step*1000).toFixed(1)} mm in the bed or ${(Math.abs(top.y-previous.top)*1000).toFixed(1)} mm at the visible surface`)
        }
        if(mm>=5560&&(!bed.bed||Math.abs(bedY-apron.y)>1/Q))
          gradeFailures.push(`${tag}: counter apron must be flat at pad height ${apron.y}, found ${bedY}`)
        previous={bedY,raw,walk,top:top.y}
      }
    }
  }
  assert.equal(gradeFailures.length,0,`Forecourt grades:\n${gradeFailures.slice(0,14).join('\n')}`)
  console.log(`Forecourt grades PASS — ${probes} probes, largest 5 mm bed rise ${(largestStep*1000).toFixed(2)} mm`)
}

// Survey an entire town, including oblique back streets well away from
// spawn. A fixed trim folded the outer walk over itself at these mouths.
{
  let mouths=0
  for(const seed of [0,7,31,42,731,1998]){
    const root=world(seed),{home,frame}=createSurvey(seed,root)
    const {ribbons}=roadRibbonsInBounds(root,home.seatU-490,home.seatU+490,home.seatV-460,home.seatV+460)
    const display=(u,v)=>frame.pointToDisplay(toQ(u),toQ(v)).map(q=>{
      const edge=Math.round(q/TILE_TICKS)*TILE_TICKS
      return Math.abs(q-edge)<=36?edge:q
    })
    const xz=p=>[fromQ(p[0]),fromQ(p[2])]
    for(const parent of ribbons)for(const jn of parent.juncs??[]){
      if(!jn.crossId?.startsWith('urban/cross/0/0/'))continue
      const tag=`Seed ${seed}, ${jn.crossId} from ${parent.id}`
      const legs=[{...parent,juncs:[jn]},...ribbons.filter(r=>r.cross?.id===jn.crossId)]
      const tops=[]
      let count=0
      sidewalkTurns(legs,display,(rib,side,rails,rows)=>{
        count++
        const winding=Math.sign(orient(...[rails[0],rails[1],rails[3]].map(xz)))
        for(let i=1;i<rows.length;i++){
          const [a,b,c]=rows[i-1],[d,e,f]=rows[i]
          for(const [j,strip] of [[a,c,f,d],[a,b,e,d],[b,c,f,e]].entries()){
            for(const panel of turnPanels(...strip)){
              const pts=panel.map(xz)
              for(let n=0;n<pts.length;n++){
                const area=orient(pts[n],pts[(n+1)%pts.length],pts[(n+2)%pts.length])
                assert.ok(area*winding>0,`${tag} folded or degenerate turn`)
              }
              if(j===0)continue // proxy checked for convexity above
              for(let n=2;n<pts.length;n++){
                const poly=[pts[0],pts[n-1],pts[n]]
                if(winding>0)poly.reverse()
                const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1])
                const tri={poly,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)}
                assert.ok(!tops.some(t=>triangleOverlap(t,tri)),`${tag} overlapping walk tops`)
                tops.push(tri)
              }
            }
          }
        }
      })
      assert.equal(count,4,`${tag} requires two legs on each side`)
      mouths++
    }
  }
  assert.ok(mouths>200)
  console.log(`Turn geometry PASS — ${mouths} mouths including acute approaches`)
}
