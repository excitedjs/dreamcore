import assert from 'node:assert/strict'
import {M,stride} from '../../src/world/geometry.js'
import {streetV} from '../../src/world/v3/alignment.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {MAX_PROXY_TRIS,TILE_SIZE} from '../../src/world/v3/limits.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {roadRibbonsInBounds,SHELF_V} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'

const color=[212,208,187]
const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])
function faces({meshes},x,z,asphalt,paint){
  for(const {data,index} of meshes)for(let i=0;i<index.length;i+=3){
    const offsets=[index[i]*stride,index[i+1]*stride,index[i+2]*stride],p=offsets[0]
    const road=data[p+11]===M.asphalt
    if(!road&&(data[p+11]!==M.paint||color.some((c,k)=>Math.abs(data[p+8+k]-c/255)>1e-5)))continue
    const [a,b,c]=offsets.map(j=>[data[j]+x,data[j+1],data[j+2]+z])
    const det=cross(a,b,c)
    if(det>=-1e-8)continue
    const output=road?asphalt:paint
    output.push({a,b,c,det})
  }
}

function asphaltY(faces,p){
  let result=-Infinity
  for(const {a,b,c,det} of faces){
    const u=cross(a,p,c)/det,v=cross(a,b,p)/det
    if(Math.min(u,v,1-u-v)>=-1e-6)result=Math.max(result,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]))
  }
  return result
}

const turns=new Set(),failures=[]
let minGap=Infinity,maxGap=-Infinity,checked=0
for(const seed of [42,1998,5,2025]){
  const root=world(seed),survey=createSurvey(seed,root),{frame,home}=survey
  turns.add(frame.turn)
  const {seatU}=home,seatV=streetV(root,0,seatU,SHELF_V)
  const plan=townPlan(root,0,0)
  const crossings=[]
  const streetArms=(name,u,offsetV,local=false)=>{
    const v=streetV(root,0,u,offsetV)
    for(const dir of [-1,1])crossings.push({name:`${name} along ${dir}`,u:u+dir*5.2,v,halfU:1.43,halfV:local?2.38:3.85,local})
  }
  streetArms('spawn trunk',seatU,SHELF_V)
  for(const dir of [-1,1])crossings.push({name:`spawn cross ${dir}`,u:seatU,v:seatV+dir*7.35,halfU:2.5,halfV:1.22})

  if(seed===42){
    const diagonal=plan.crossings.find(c=>c.to===SHELF_V&&Math.abs(c.endU-c.u)>3&&Math.abs(c.endU-seatU)<120)
    assert.ok(diagonal,'Seed 42 must have an oblique trunk mouth')
    const u=diagonal.endU,v=streetV(root,0,u,SHELF_V)-7.35
    const ribbon=roadRibbonsInBounds(root,u-16,u+16,v-16,v+16).ribbons.find(r=>r.id===diagonal.id)
    const i=ribbon?.pts.findIndex(p=>p.v>=v)??-1
    assert.ok(i>0,'The diagonal mouth must have actual road stations')
    const [a,b]=ribbon.pts.slice(i-1,i+1)
    crossings.push({name:'diagonal cross',u:a.u+(b.u-a.u)*(v-a.v)/(b.v-a.v),v,halfU:2.8,halfV:1.6})
    const bank=plan.crossings.find(c=>c.to===SHELF_V&&c.endU===seatU)
    assert.ok(bank,'Seed 42 must have a rear road junction')
    streetArms('back road',bank.u,bank.from,true)
  }

  const display=(u,v)=>frame.pointToDisplay(toQ(u),toQ(v)).map(fromQ)
  const tiles=new Map()
  for(const {u,v} of crossings){
    const [x,z]=display(u,v)
    // Include both the tile that owns the bar and neighbours carrying its asphalt.
    for(const ax of [x-6,x+6])for(const az of [z-6,z+6]){
      const i=Math.floor(ax/TILE_SIZE),j=Math.floor(az/TILE_SIZE)
      tiles.set(`${i}/${j}`,[i,j])
    }
  }
  for(const full of [true,false]){
    const asphalt=[],paint=[]
    for(const [i,j] of tiles.values()){
      const {tile}=compileV3Tile(survey,i,j,full)
      if(!full)assert.ok(tile.meshes.reduce((n,m)=>n+m.index.length/3,0)<=MAX_PROXY_TRIS,`Seed ${seed} proxy at ${i}/${j} exceeds the triangle budget`)
      faces(tile,(i+.5)*TILE_SIZE,(j+.5)*TILE_SIZE,asphalt,paint)
    }
    for(const arm of crossings){
      if(arm.local&&!full)continue
      const name=`Seed ${seed} ${full?'full':'proxy'} ${arm.name}`
      const bars=paint.filter(({a,b,c})=>{
        const [u,v]=frame.pointToSurvey(toQ((a[0]+b[0]+c[0])/3),toQ((a[2]+b[2]+c[2])/3)).map(fromQ)
        return Math.abs(arm.u-u)<arm.halfU&&Math.abs(arm.v-v)<arm.halfV
      })
      assert.ok(bars.length>=(full?30:12),`${name} lost crossing paint (${bars.length} triangles)`)
      const unique=new Set()
      let low=Infinity,high=-Infinity,missing=0
      for(const {a,b,c} of bars){
        const key=[a,b,c].map(p=>p.map(toQ).join()).sort().join('/')
        assert.ok(!unique.has(key),`${name} duplicated paint across tiles`)
        unique.add(key)
        for(const [u,v] of [[0,0],[1,0],[0,1],[.5,0],[0,.5],[.5,.5],[1/3,1/3]]){
          const p=a.map((value,k)=>value+u*(b[k]-value)+v*(c[k]-value))
          const y=asphaltY(asphalt,p)
          if(!Number.isFinite(y)){missing++;continue}
          const gap=p[1]-y
          low=Math.min(low,gap)
          high=Math.max(high,gap)
          checked++
        }
      }
      if(missing||low<.0005||high>.007)failures.push(`${name}: ${(low*1000).toFixed(2)}–${(high*1000).toFixed(2)} mm above surface, ${missing} probes off asphalt`)
      minGap=Math.min(minGap,low)
      maxGap=Math.max(maxGap,high)
    }
  }
}
assert.equal(turns.size,4,'Sample all display rotations')
assert.deepEqual(failures,[],`Crosswalk paint must follow actual asphalt:\n${failures.join('\n')}`)
console.log(`Crosspaint PASS — ${checked} probes, ${(minGap*1000).toFixed(2)}–${(maxGap*1000).toFixed(2)} mm above asphalt`)
