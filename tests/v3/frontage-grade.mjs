import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {FX,M,stride} from '../../src/world/geometry.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {countyPlan,createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {roadRibbonsInBounds,ROAD_LIFT} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'
import {streetSurface} from '../../src/world/v3/street-surface.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'

// Resolve the curb geometrically in the road frame. The mesh check below
// samples a few centimetres inside the same surveyed outer edge.
function kerb(p,ribbons,k,j){
  const {faceU:a,faceV:b}=p
  const u=p.su+a*p.d/2,v=p.sv+b*p.d/2
  const id=typeof p.frontage==='string'?p.frontage:p.frontage===120?`trunk/ew/${j}`:`urban/back/${k}/${j}/${p.frontage}`
  let best=null
  for(const r of ribbons){
    if(r.id!==id&&r.cross?.id!==id)continue
    for(let i=1;i<r.pts.length;i++){
      const A=r.pts[i-1], B=r.pts[i]
      if((!A.isUrban&&!B.isUrban)||A.noSidewalk||B.noSidewalk)continue
      for(const side of [-1,1]){
        if(side*(a*A.nx+b*A.nv)>-.35)continue
        if(r.juncs?.some(mouth=>{
          const branch=r.axis==='back'?mouth.backSide:mouth.side
          const width=mouth.swHw??mouth.hw
          return (branch===side||branch===0)&&mouth.u+width>A.u&&mouth.u-width<B.u
        }))continue
        const x=A.u+side*(A.halfW+1.25)*A.nx,z=A.v+side*(A.halfW+1.25)*A.nv
        const du=B.u+side*(B.halfW+1.25)*B.nx-x,dv=B.v+side*(B.halfW+1.25)*B.nv-z
        const det=a*dv-b*du
        if(Math.abs(det)<1e-7)continue
        const t=((x-u)*b-(z-v)*a)/det, run=((x-u)*dv-(z-v)*du)/det
        if(t<0||t>1||run<0||run>5.5||(best&&run>best.run))continue
        const scale=t*fromQ(toQ(B.y)-toQ(A.y))
        best={run,u:u+run*a+.035*a,v:v+run*b+.035*b,y:fromQ(toQ(A.y)+toQ(ROAD_LIFT+.06))+scale}
      }
    }
  }
  return best
}

function sidewalkMesh(tile){
  const sample=streetSurface()
  for(const {data,index} of tile.meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride
    if(data[a+4]<.9)continue
    const col=[8,9,10].reduce((v,j)=>v*256+Math.round(data[a+j]*255),0)
    // Survey the structural walk, including the exposed mortar joints.
    // The sand bed is recessed 6 mm beneath its actual bearing surface.
    const soil=data[a+12]===FX.earth
    if(!soil&&(data[a+11]!==M.stone||col!==0x8c8980))continue
    sample.add(...[0,1,2].map(k=>{
      const n=index[i+k]*stride
      return [data[n],data[n+1]+(soil?.006:0),data[n+2]]
    }))
  }
  return sample
}

const reportOnly=process.argv.includes('--report')
const mm=n=>Math.round(n*1000)
const quantile=(arr,t)=>arr.slice().sort((a,b)=>a-b)[Math.floor((arr.length-1)*t)]
// Pristine 5cf215d fails the old raw-JSON fingerprint 0xc43a9233 on
// Node 22.16/macOS (0x4365d89b) and Chrome 159 (0xe2e8b23f). Transcendental
// results in the six top-level position/direction/size fields differ by at
// most 5.69e-14 in these fixtures. Canonicalize only those fields to 1e-9,
// over 970,000 times finer than a 1/1024 m survey tick. IDs, ordering,
// discrete values and every nested court/open-block field remain exact.
// Each county digest was independently derived from pristine 5cf215d and
// matched across those Node and Chrome runs. Grade thresholds below are not
// normalized or relaxed.
const releasedLayouts=[
  '44514dc6ccbd5d407abbc94d0aa7197eecd91bd689f6974ec1f36aa9c5321feb',
  '78acb44308352863af8d2ac18f1f07d4db1462bea59a0c9d1ab9ea9524b034f8',
  '55afc1b36d9070df03f1985c4484380bba825aa67c01ff6c237542b59ffb326d',
  '213f3078fd363a257b330187ea64a62cca86cdd6ea820377e1aa0f410fc5e542',
  '7359ee6b1ff904f2c0e463aa19700773cea6afd53c4cbc5b29773372a30626a8',
]
const layoutRow=p=>[p.id,p.kind,p.su,p.sv,p.faceU,p.faceV,p.w,p.d,p.frontage,p.floors,p.court,p.openBlock]
const canonicalRow=row=>row.map((value,i)=>i>=2&&i<=7&&!Number.isInteger(value)?Math.round(value*1e9)/1e9:value)
const layoutDigest=rows=>createHash('sha256').update(JSON.stringify(rows.map(canonicalRow))).digest('hex')
let count=0,meshCount=0,layout=2166136261
const surveyed=[],measured=[]
const layoutChecks=[]
for(const [seed,k,j] of [[0,0,0],[42,0,0],[731,0,0],[2025,0,0],[5435,3,0]]){
  const survey=createSurvey(seed,world(seed)),{root,frame}=survey
  const c=countyPlan(root,k,j),bound=[c.seatU-380,c.seatU+300,c.seatV-440,c.seatV+350]
  const pads=compoundsInBounds(root,...bound).filter(p=>p.id.startsWith(`${c.id}/`)&&p.sector!=='village')
  const rows=pads.map(layoutRow)
  layoutChecks.push({seed,k,j,rows,digest:layoutDigest(rows)})
  count+=pads.length
  for(const p of pads){
    for(const char of JSON.stringify(layoutRow(p))){
      layout=Math.imul(layout^char.charCodeAt(0),16777619)>>>0
    }
  }
  const {ribbons}=roadRibbonsInBounds(root,...bound)
  const candidates={main:[],back:[],cross:[],court:[],open:[]}
  const courts=new Map(), tiles=new Map()
  for(const p of pads){
    if(p.court){
      if(courts.has(p.court.id))assert.equal(p.padY,courts.get(p.court.id),'shared court lost its single datum')
      else courts.set(p.court.id,p.padY)
    }
    if(p.frontage==null||p.court&&!p.court.gate)continue
    const landing=kerb(p,ribbons,k,j)
    if(!landing)continue
    const error=Math.abs(p.padY-landing.y-.02)
    surveyed.push(error)
    const type=p.court?'court':p.openBlock?'open':typeof p.frontage==='string'?'cross':p.frontage===120?'main':'back'
    candidates[type].push({p,landing,error})
  }
  for(const group of Object.values(candidates)){
    group.sort((a,b)=>a.p.su-b.p.su||a.p.sv-b.p.sv)
    const hits=[]
    for(const n of [.15,.36,.56,.75,.91]){
      const fixture=group[Math.floor(group.length*n)]
      if(!fixture)continue
      const {p,landing:l}=fixture,[x,z]=frame.pointToDisplay(toQ(l.u),toQ(l.v))
      const [i,j]=frame.tileOfDisplay(x,z), tile=`${i}/${j}`
      if(!tiles.has(tile))tiles.set(tile,sidewalkMesh(compileV3Tile(survey,i,j,true).tile))
      const y=tiles.get(tile).sample(...frame.toTileLocalM(x,z,i,j))
      if(y===null)continue
      assert.ok(Math.abs(y-l.y)<.007,`seed ${seed} measured sidewalk ${y} vs surveyed ${l.y} at ${p.id}`)
      assert.ok(p.padY>=heightAt(root,p.su,p.sv).floodY+.47,`seed ${seed} raised water onto ${p.id}`)
      hits.push(Math.abs(p.padY-y-.02))
    }
    meshCount+=hits.length
    measured.push(...hits)
  }
  console.log(`frontage grade ${seed} county ${k},${j} — ${pads.length} pads, ${courts.size} level courts, ${Object.values(candidates).map(a=>a.length).join('/')} entrances`)
}
assert.ok(surveyed.length>900&&meshCount>100)
const [median,p80,p90]=[.5,.8,.9].map(t=>mm(quantile(surveyed,t)))
const [meshMedian,mesh80]=[.5,.8].map(t=>mm(quantile(measured,t)))
console.log(`frontage grade — ${count} pad layouts (${layout.toString(16)}), ${surveyed.length} surveyed offsets median/p80/p90 ${median}/${p80}/${p90} mm, ${meshCount} mesh offsets median/p80 ${meshMedian}/${mesh80} mm`)
if(!reportOnly){
  assert.ok(median<=9&&p80<=28&&p90<=85,'too many frontage pads missed the surveyed sidewalk grade')
  assert.ok(meshMedian<=12&&mesh80<=35,'finished sidewalk and pad levels diverged in streamed meshes')
  for(const [i,{seed,k,j,digest}] of layoutChecks.entries())
    assert.equal(digest,releasedLayouts[i],`released lot/court layout changed: seed ${seed}, county ${k},${j}`)
  // Guard against inadvertently normalizing away a meaningful layout edit.
  const sample=layoutChecks[0].rows[0],original=layoutDigest([sample])
  for(const [index,change] of [[0,v=>v+'/changed'],[2,v=>v+1/1024],[4,v=>v+1/1024],[9,v=>v+1]]){
    const mutated=sample.slice();mutated[index]=change(mutated[index])
    assert.notEqual(layoutDigest([mutated]),original,`layout mutation at field ${index} escaped snapshot`)
  }
}
