import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {shopLayout,thresholdDepth} from '../../src/world/districts/highstreet.js'
import {FX,M,stride} from '../../src/world/geometry.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {TILE_SIZE} from '../../src/world/v3/limits.js'
import {commerceShopLayouts} from '../../src/world/v3/programs/commerce.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {blocksSidewalk,roadRibbonsInBounds,SIDEWALK_W} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {countyCompounds} from '../../src/world/v3/zoning.js'

// Frontage identity is stable. Sills, road stations and tile addresses come from current geometry.
const fixtures=[
  [0,'commerce','oldStreet',0,-192,2,2],
  [7,'commerce','newTown',1,0,2,0],
  [4294967295,'market','newTown',1,82,2,0],
]
const cross=([x,z],[u,v])=>x*v-z*u
const sub=([x,z],[u,v])=>[x-u,z-v]
const offset=([x,z],[u,v],d)=>[x+d*u,z+d*v]
const blend=(a,b,t)=>offset(a,sub(b,a),t)
const uv=({u,v})=>[u,v]

function projectedRail(ribbon,point,normal){
  let nearest
  for(let i=1;i<ribbon.pts.length;i++)for(const side of [-1,1]){
    const a=ribbon.pts[i-1],b=ribbon.pts[i]
    if(!(a.isUrban||b.isUrban)||side*(a.nx*normal[0]+a.nv*normal[1])>=-.35)continue
    const rail=p=>offset(uv(p),[p.nx,p.nv],side*(p.halfW+SIDEWALK_W))
    const start=rail(a),segment=sub(rail(b),start),delta=sub(start,point)
    const det=cross(normal,segment)
    if(Math.abs(det)<1e-8)continue
    const distance=cross(delta,segment)/det, station=cross(delta,normal)/det
    if(distance<=0||station<0||station>1||distance>=(nearest?.distance??Infinity))continue
    nearest={distance,blocked:blocksSidewalk(ribbon,a,b,side)}
  }
  return nearest
}

function roadAndPaving(tile,x,z){
  const faces=[]
  for(const {data,index} of tile.meshes)for(let k=0;k<index.length;k+=3){
    const a=index[k]*stride,b=index[k+1]*stride,c=index[k+2]*stride
    const mat=data[a+11],fx=data[a+12]
    const paver=fx===FX.paver,bed=mat===M.paving&&fx===FX.wet,asphalt=mat===M.asphalt
    if(!paver&&!bed&&!asphalt)continue
    const p=[data[a]+x,data[a+2]+z]
    const u=[data[b]-data[a],data[b+2]-data[a+2]],v=[data[c]-data[a],data[c+2]-data[a+2]]
    const det=cross(u,v)
    if(det>=-1e-8)continue
    faces.push({p,u,v,det,y:data[a+1],dy:data[b+1]-data[a+1],ey:data[c+1]-data[a+1],paver,bed,asphalt})
  }
  return faces
}

function surfacesAt(faces,point){
  const hits=[]
  for(const f of faces){
    const q=sub(point,f.p),b=cross(q,f.v)/f.det,c=cross(f.u,q)/f.det
    if(Math.min(b,c,1-b-c)<-1e-7)continue
    hits.push({...f,y:f.y+b*f.dy+c*f.ey})
  }
  return hits.sort((a,b)=>b.y-a.y)
}

const failures=[]
let approachChecks=0,mouthChecks=0
for(const [seed,kind,sector,band,block,lot,shop] of fixtures){
  const root=world(seed),survey=createSurvey(seed,root),{frame}=survey
  const suffix=`/s6:sectors${sector.length}:${sector}/s8:districti${band},i${block},/s8:compounds3:rowi0,i${lot},`
  const comp=countyCompounds(root,0,0).find(p=>p.kind===kind&&p.id.endsWith(suffix))
  assert.ok(comp,`Seed ${seed} is missing the ${kind} mouth fixture`)
  const {sh,sx,sz,syaw}=commerceShopLayouts(comp,buildCompoundSpec(comp)).layouts[shop]
  assert.notEqual(sh.variant,'shutter',`Seed ${seed} fixture must have a real open entrance`)
  const {centre,door,opening}=shopLayout({...sh,family:sh.family%5})
  const co=Math.cos(syaw),si=Math.sin(syaw)
  const {su,sv,faceU,faceV}=comp
  const normal=[co*faceU+si*faceV,co*faceV-si*faceU]
  const sill=x=>{
    const a=sx+co*x+si*thresholdDepth,b=sz-si*x+co*thresholdDepth
    return [su+a*faceV+b*faceU,sv-a*faceU+b*faceV]
  }
  const {ribbons,junctions}=roadRibbonsInBounds(root,su-25,su+25,sv-25,sv+25)
  const ribbon=ribbons.find(r=>r.id===(comp.frontage===120?'trunk/ew/0':comp.frontage))
  assert.ok(ribbon,`Seed ${seed} is missing the frontage ribbon`)
  // A mouth may suppress just one end of the sill. Derive the blocked slice
  // from rays across the true opening as well as probes at the door itself.
  const blocked=Array.from({length:41},(_,i)=>sill((i/40-.5)*opening*.98)).flatMap(point=>{
    const rail=projectedRail(ribbon,point,normal)
    return rail?.blocked?[{point,distance:rail.distance}]:[]
  })
  assert.ok(blocked.length>=2,`Seed ${seed} must still project through a suppressed sidewalk`)
  const projected=offset(blocked[0].point,normal,blocked[0].distance)
  const distance=p=>Math.hypot(...sub(p,projected))
  const mouth=junctions.filter(j=>j.rail.length>=2).sort((a,b)=>{
    const d=j=>distance(blend(uv(j.rail[0]),uv(j.rail.at(-1)),.5))
    return d(a)-d(b)
  })[0]
  assert.ok(mouth&&distance(uv(mouth.rail[0]))<12,`Seed ${seed} must have an emitted junction mouth`)

  const nearDistances=[.055,.11,.19,.27,.36,.46,.58,.69]
  const nearSill=blocked.flatMap(({point})=>nearDistances.map(d=>offset(point,normal,d)))
  const nearDoor=Array.from({length:9},(_,i)=>sill(centre+(i/8-.5)*door*.85))
    .flatMap(point=>nearDistances.map(d=>offset(point,normal,d)))
  const atMouth=[]
  for(const across of [.15,.3,.5,.7,.85]){
    const start=blend(uv(mouth.rail[0]),uv(mouth.rail.at(-1)),across)
    const end=blend(uv(mouth.stopL),uv(mouth.stopR),across)
    for(const t of [.18,.33,.46,.6,.74,.86])atMouth.push(blend(start,end,t))
  }

  const locate=point=>frame.pointToDisplay(...point.map(toQ))
  const probes=[...nearSill,...nearDoor,...atMouth]
  const tiles=new Map(probes.map(point=>{
    const ij=frame.tileOfDisplay(...locate(point))
    return [ij.join(),ij]
  }))
  const faces=[],walkSurfaces=[],levels=[]
  for(const [i,j] of tiles.values()){
    const x=(i+.5)*TILE_SIZE,z=(j+.5)*TILE_SIZE
    const built=compileV3Tile(survey,i,j,true)
    faces.push(...roadAndPaving(built.tile,x,z))
    walkSurfaces.push(createSupportSampler(built.tile.support,x,z))
    levels.push(...built.levels.map(([a,y,b,...rest])=>[a+x,y,b+z,...rest]))
  }
  const walker=new Walker({levels,collision:[],surfaces:walkSurfaces,landmarks:[]})
  for(const [label,points] of [['blocked sill',nearSill],['door',nearDoor]]){
    let paved=0
    const inaccurate=[]
    for(const point of points){
      const xz=locate(point).map(fromQ),top=surfacesAt(faces,xz)[0]
      if(top?.paver)paved++
      const floor=walker.floor(...xz,comp.padY+.14)
      if((!top?.paver&&!top?.bed)||!Number.isFinite(floor)||Math.abs(floor-top.y)>.01)inaccurate.push(xz.join(','))
    }
    approachChecks+=points.length
    if(paved/points.length<.55||inaccurate.length){
      failures.push(`Seed ${seed} ${kind} ${label} (${comp.id}, shop ${shop}): ${paved}/${points.length} on pavers, ${inaccurate.length} with missing public bed or mismatched walking floor${inaccurate.length?` at ${inaccurate[0]}`:''}`)
    }
  }
  for(const point of atMouth){
    const xz=locate(point).map(fromQ),hits=surfacesAt(faces,xz),asphalt=hits.find(f=>f.asphalt)
    mouthChecks++
    if(!asphalt||hits.some(f=>f.paver&&f.y>=asphalt.y-.002))failures.push(`Seed ${seed} asphalt at mouth ${xz.join(',')} is missing or overlapped by a paver`)
  }
}

assert.equal(failures.length,0,`Footway mouths:\n${failures.slice(0,16).join('\n')}`)
console.log(`Footway mouths PASS — ${approachChecks} sill and door probes, ${mouthChecks} asphalt probes across ${fixtures.length} seeds`)
