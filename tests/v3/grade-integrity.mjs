import assert from 'node:assert/strict'
import {FX,M,stride} from '../../src/world/geometry.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {countyPlan,createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {Q,TILE_SIZE,WALKER_STEP_UP} from '../../src/world/v3/limits.js'
import {world} from '../../src/world/v3/seed.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'

const HALF=TILE_SIZE/2
const EDGE_BAND=.5 // Sample only the half-metre strip outside a nominal lot.
const STEP_UP=WALKER_STEP_UP
const failures=[]

function nearLotEdge(lots,u,v){
  let nearest=Infinity
  for(const p of lots){
    const x=u-p.su,z=v-p.sv
    const dx=Math.abs(x*p.faceV-z*p.faceU)-p.w/2
    const dz=Math.abs(x*p.faceU+z*p.faceV)-p.d/2
    if(dx<0&&dz<0)return false
    nearest=Math.min(nearest,Math.hypot(Math.max(0,dx),Math.max(0,dz)))
  }
  return nearest<=EDGE_BAND
}

// Index the upward walking layer of the render mesh, independently of the
// packed support index. The exact tint/effect pair selects urban ground fill.
function pavingSurface(meshes,maximumY,townOnly=false){
  const bins=new Map(),paving=[],usedEdges=new Map()
  const bin=(i,j)=>i*TILE_SIZE+j
  for(const {data,index} of meshes)for(let n=0;n<index.length;n+=3){
    const a=index[n]*stride,b=index[n+1]*stride,c=index[n+2]*stride
    const ax=data[a],az=data[a+2],bx=data[b],bz=data[b+2],cx=data[c],cz=data[c+2]
    const ux=bx-ax,uz=bz-az,vx=cx-ax,vz=cz-az
    const det=ux*vz-vx*uz
    if(det>=0||Math.min(data[a+1],data[b+1],data[c+1])>maximumY)continue
    const y=data[a+1],dy=data[b+1]-y,ey=data[c+1]-y
    const town=data[a+11]===M.paving&&data[a+12]===FX.wet&&
      Math.round(data[a+8]*255)===0x83&&Math.round(data[a+9]*255)===0x80&&Math.round(data[a+10]*255)===0x77
    if(townOnly&&!town)continue
    const face={ax,az,ux,uz,vx,vz,y,dy,ey,det,town}
    const loX=Math.max(0,Math.floor(Math.min(ax,bx,cx)+HALF))
    const hiX=Math.min(TILE_SIZE-1,Math.floor(Math.max(ax,bx,cx)+HALF))
    const loZ=Math.max(0,Math.floor(Math.min(az,bz,cz)+HALF))
    const hiZ=Math.min(TILE_SIZE-1,Math.floor(Math.max(az,bz,cz)+HALF))
    for(let i=loX;i<=hiX;i++)for(let j=loZ;j<=hiZ;j++){
      const key=bin(i,j)
      if(!bins.has(key))bins.set(key,[])
      bins.get(key).push(face)
    }
    if(town){
      const vertices=[a,b,c].map(i=>`${data[i]},${data[i+1]},${data[i+2]}`)
      face.edges=vertices.map((v,i)=>[v,vertices[(i+1)%3]].sort().join('/'))
      for(const edge of face.edges)usedEdges.set(edge,(usedEdges.get(edge)??0)+1)
      paving.push(face)
    }
  }
  // Shared XYZ endpoints certify a continuous patch without assuming a slope.
  const continuous=f=>f.town&&f.edges.every(edge=>usedEdges.get(edge)>1)
  const ground=paving.filter(continuous)
  function top(x,z,limit){
    let hit=null
    for(const face of bins.get(bin(Math.floor(x+HALF),Math.floor(z+HALF)))??[]){
      const {ax,az,ux,uz,vx,vz,det,y,dy,ey}=face
      const dx=x-ax,dz=z-az
      const s=(dx*vz-vx*dz)/det,t=(ux*dz-dx*uz)/det
      if(s<0||t<0||s+t>1)continue
      const height=y+s*dy+t*ey
      if(height<=limit&&(!hit||height>hit.height))hit={face,height}
    }
    return hit
  }
  return {ground,top,continuous}
}

function checkTile(survey,i,j,known){
  const {frame,root}=survey
  const origin=[(i+.5)*TILE_SIZE,(j+.5)*TILE_SIZE]
  const corners=[-1,1].flatMap(x=>[-1,1].map(z=>frame.pointToSurvey(
    toQ(origin[0]+x*(HALF+EDGE_BAND)),toQ(origin[1]+z*(HALF+EDGE_BAND))).map(fromQ)))
  const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1])
  const lots=compoundsInBounds(root,Math.min(...us),Math.max(...us),Math.min(...vs),Math.max(...vs))
    .filter(p=>p.sector!=='village')
  assert.ok(lots.length,`Missing town lots in ${root.id} tile ${i},${j}`)
  const {tile}=compileV3Tile(survey,i,j,true)
  const sample=createSupportSampler(tile.support)
  const ceiling=Math.max(...lots.map(p=>p.padY))+STEP_UP
  const {ground,top,continuous}=pavingSurface(tile.meshes,ceiling)
  const [u0,v0]=frame.pointToSurvey(...origin.map(toQ)).map(fromQ)
  const besideLot=(x,z)=>{
    const [du,dv]=frame.vecToSurvey(x,z)
    return nearLotEdge(lots,u0+du,v0+dv)
  }
  const verify=(x,z,height)=>{
    const floor=sample(x,z)
    if(!Number.isFinite(floor)||Math.abs(floor-height)>1/Q)
      failures.push(`${root.id} tile ${i},${j} at (${(origin[0]+x).toFixed(5)}, ${(origin[1]+z).toFixed(5)}): `+
        `visible paving Y=${height.toFixed(6)}, support Y=${floor}`)
  }
  if(known){
    const x=known[0]-origin[0],z=known[1]-origin[1]
    const hit=top(x,z,ceiling)
    assert.ok(hit&&continuous(hit.face)&&besideLot(x,z),`${root.id} repro no longer samples continuous town paving`)
    verify(x,z,hit.height)
  }
  let probes=0
  for(const face of ground){
    const x=face.ax+(face.ux+face.vx)/3,z=face.az+(face.uz+face.vz)/3
    const height=face.y+(face.dy+face.ey)/3
    if(!besideLot(x,z)||top(x,z,height+STEP_UP)?.face!==face)continue
    verify(x,z,height)
    probes++
  }
  assert.ok(probes>0,`Missing paving centre probes in ${root.id} tile ${i},${j}`)
  return probes
}

// Cross the snapped forecourt edge in sub-tick increments. The surrounding
// paving cuts the edge at terrain stations, so independent rounding can
// leave a crack narrower than a single coordinate tick.
function checkObliqueFrontages(){
  const seed=12345,root=world(seed),survey=createSurvey(seed,root),{frame}=survey
  const sites=[
    ['market',35.82517,6.49746], // Exact repro on the old market edge.
    ['commerce',59.32736,6.97782],
    ['commerce',89.51247,-3.80727],
  ]
  const tiles=new Map()
  let count=0
  for(const [kind,x,z] of sites){
    const [u,v]=frame.pointToSurvey(toQ(x),toQ(z)).map(fromQ)
    const fronts=compoundsInBounds(root,u-20,u+20,v-20,v+20).filter(c=>c.kind===kind)
    const edge=fronts.map(c=>{
      const [cx,cz]=frame.pointToDisplay(toQ(c.su),toQ(c.sv))
      const [fx,fz]=frame.vecToDisplay(c.faceU,c.faceV)
      const corner=t=>[fromQ(cx+toQ(t*fz+c.d/2*fx)),fromQ(cz+toQ(c.d/2*fz-t*fx))]
      const [ax,az]=corner(-c.w/2),[bx,bz]=corner(c.w/2)
      const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),tx=dx/length,tz=dz/length
      const along=(x-ax)*tx+(z-az)*tz
      return {ax,az,tx,tz,along,length,y:c.padY,gap:Math.abs((x-ax)*tz-(z-az)*tx)}
    }).find(e=>e.gap<.02&&e.along>1&&e.along<e.length-1&&Math.abs(e.tx*e.tz)>.01)
    assert.ok(edge,`Missing oblique ${kind} frontage near ${x}, ${z}`)
    const {ax,az,tx,tz,along,y}=edge
    const locations=kind==='market'?[[x,z]]:[]
    for(const station of [-.62,-.31,0,.31,.62])for(let n=-8;n<=8;n++){
      const d=n/(8*Q)
      locations.push([ax+(along+station)*tx-d*tz,az+(along+station)*tz+d*tx])
    }
    for(const [px,pz] of locations){
      const i=Math.floor(px/TILE_SIZE),j=Math.floor(pz/TILE_SIZE),key=`${i},${j}`
      if(!tiles.has(key)){
        const {tile}=compileV3Tile(survey,i,j,true)
        tiles.set(key,{sample:createSupportSampler(tile.support),...pavingSurface(tile.meshes,Infinity,true)})
      }
      const lx=px-(i+.5)*TILE_SIZE,lz=pz-(j+.5)*TILE_SIZE
      const {sample,top}=tiles.get(key)
      const visible=top(lx,lz,y+STEP_UP)?.height
      const raw=sample(lx,lz)
      // Grade fill sits two ticks below the pad, and the support sampler
      // can include the higher face within its edge epsilon.
      if(!Number.isFinite(visible)||!Number.isFinite(raw)||Math.abs(raw-visible)>3/Q)
        failures.push(`${seed} oblique ${kind} at (${px.toFixed(7)}, ${pz.toFixed(7)}): visible paving Y=${visible}, support Y=${raw}`)
      count++
    }
  }
  return count
}

let probes=0
// These exact positions were inside visible slivers in the first graded mesh.
for(const [seed,x,z] of [[0,23.15847,21.49824],[124,-45.01844,-31.43066]]){
  probes+=checkTile(createSurvey(seed,world(seed)),Math.floor(x/TILE_SIZE),Math.floor(z/TILE_SIZE),[x,z])
}
// Signed non-home counties from seeds outside the original sliver survey.
for(const [seed,k,j] of [[47,-1,-1],[1492,1,-1],[1968,-1,1],[371,1,1],[4242,-1,-1]]){
  const root=world(seed),survey=createSurvey(seed,root)
  const {seatU,seatV}=countyPlan(root,k,j)
  const point=survey.frame.pointToDisplay(toQ(seatU),toQ(seatV))
  probes+=checkTile(survey,...survey.frame.tileOfDisplay(...point))
}
const obliqueProbes=checkObliqueFrontages()
assert.equal(failures.length,0,`Town paving support gaps:\n${failures.slice(0,16).join('\n')}`)
// The bedding and kerb have different station spacing. Probe their
// shared seam at a skewed market corner in a distant, rotated county.
{
  const seed=850798288,x=-6763.4922114,z=-514.3085961
  const i=Math.floor(x/TILE_SIZE),j=Math.floor(z/TILE_SIZE)
  const {tile}=compileV3Tile(createSurvey(seed,world(seed)),i,j,true)
  const sample=createSupportSampler(tile.support)
  const {top}=pavingSurface(tile.meshes,5)
  for(let n=-15;n<=15;n++){
    const u=x-(i+.5)*TILE_SIZE,v=z-(j+.5)*TILE_SIZE+n*.0001
    const hit=top(u,v,5)
    assert.ok(hit&&Math.abs(hit.height-sample(u,v))<.008,`missing kerb or bed at ${n}`)
  }
}
console.log(`Grade integrity PASS — two historical slivers, ${probes} pavement centres, a remote kerb seam and ${obliqueProbes} oblique frontage probes`)
