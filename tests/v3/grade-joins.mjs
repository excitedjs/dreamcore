import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
import {Walker} from '../../src/simulation/navigation.js'
import {FX,M,stride} from '../../src/world/geometry.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {TILE_SIZE} from '../../src/world/v3/limits.js'
import {world} from '../../src/world/v3/seed.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'

const dot=([x,z],[u,v])=>x*u+z*v
const minus=([x,z],[u,v])=>[x-u,z-v]
const step=([x,z],[u,v],d)=>[x+u*d,z+v*d]

function edge(p,side){
  const horizontal=side==='left'||side==='right'
  const right=[p.faceV,-p.faceU],front=[p.faceU,p.faceV]
  const normal=(horizontal?right:front).map(n=>side==='left'||side==='rear'?-n:n)
  const tangent=horizontal?front:right
  const mid=step([p.su,p.sv],normal,(horizontal?p.w:p.d)/2)
  const half=(horizontal?p.d:p.w)/2
  return {mid,normal,tangent,corners:[step(mid,tangent,-half),step(mid,tangent,half)]}
}

// Cross the two actual pad edges perpendicularly to the first one. This
// accounts for the changing seam width where the curb rotates only one pad.
function transects(a,b){
  const alignment=dot(a.normal,b.normal)
  assert.ok(alignment<-.96,'Fixture no longer has opposing pad edges')
  const project=p=>dot(minus(p,a.mid),a.tangent)
  const extents=b.corners.map(project)
  const lo=Math.max(project(a.corners[0]),Math.min(...extents))
  const hi=Math.min(project(a.corners[1]),Math.max(...extents))
  assert.ok(hi-lo>7,'Fixture no longer has a substantial shared edge')
  return {lo,hi,across(s){
    const start=step(a.mid,a.tangent,s)
    const width=dot(minus(b.mid,start),b.normal)/alignment
    return {start,width}
  }}
}

// Downward ray through the walking layer of the emitted mesh. Exclude roofs,
// foliage and fixtures above the layer with the pad grades as the ceiling.
function meshHeight(meshes,x,z,ceiling,accept){
  let highest=-Infinity
  for(const {data,index} of meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride,b=index[i+1]*stride,c=index[i+2]*stride
    if(accept&&!accept(data,a))continue
    const ax=data[a],az=data[a+2],bx=data[b],bz=data[b+2],cx=data[c],cz=data[c+2]
    if(x<Math.min(ax,bx,cx)||x>Math.max(ax,bx,cx)||z<Math.min(az,bz,cz)||z>Math.max(az,bz,cz))continue
    const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az)
    if(det>=-1e-8)continue
    const s=((x-ax)*(cz-az)-(cx-ax)*(z-az))/det
    const t=((bx-ax)*(z-az)-(x-ax)*(bz-az))/det
    if(s< -1e-6||t< -1e-6||s+t>1+1e-6)continue
    const y=data[a+1]+(data[b+1]-data[a+1])*s+(data[c+1]-data[a+1])*t
    if(y<ceiling)highest=Math.max(highest,y)
  }
  return highest
}

function retainingFace(meshes,x,z,y,dx,dz,reach){
  const ray=new Ray(new Vector3(x,y,z),new Vector3(dx,0,dz))
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3()
  let closest=Infinity
  for(const {data,index} of meshes)for(let i=0;i<index.length;i+=3){
    const p=index[i]*stride,q=index[i+1]*stride,r=index[i+2]*stride
    if(data[p+11]!==M.stone||Math.abs(data[p+4])>.05)continue
    a.fromArray(data,p);b.fromArray(data,q);c.fromArray(data,r)
    if(ray.intersectTriangle(a,b,c,false,hit)){
      const distance=hit.distanceTo(ray.origin)
      if(distance<reach)closest=Math.min(closest,distance)
    }
  }
  return closest
}

const townPaving=(data,a)=>data[a+11]===M.paving&&data[a+12]===FX.wet&&
  Math.round(data[a+8]*255)===0x83&&Math.round(data[a+9]*255)===0x80&&Math.round(data[a+10]*255)===0x77

// Two adjoining paving triangles can agree on their planar edge and still
// leave a vertical step when one side interpolates past a missing vertex.
// Here one edge is inside a tile and the other passes through a streamed seam.
let worstPavingStep=0
for(const [seed,edgeX,edgeZ,dx,dz] of [[731,-36.96792,-21,0,.002],[124,-36,-34.72052,.002,0]]){
  const survey=createSurvey(seed,world(seed)),tiles=new Map()
  const heights=[-1,1].map(side=>{
    const x=edgeX+side*dx,z=edgeZ+side*dz
    const i=Math.floor(x/TILE_SIZE),j=Math.floor(z/TILE_SIZE),key=`${i}/${j}`
    if(!tiles.has(key)){
      const {tile}=compileV3Tile(survey,i,j,true)
      tiles.set(key,{meshes:tile.meshes,sample:createSupportSampler(tile.support)})
    }
    const {meshes,sample}=tiles.get(key)
    const lx=x-(i+.5)*TILE_SIZE,lz=z-(j+.5)*TILE_SIZE
    const mesh=meshHeight(meshes,lx,lz,Infinity,townPaving),support=sample(lx,lz)
    assert.ok(Math.abs(mesh-support)<.004,`seed ${seed} paving at (${x}, ${z}): mesh Y=${mesh}, support Y=${support}`)
    return mesh
  })
  const drop=Math.abs(heights[0]-heights[1])
  worstPavingStep=Math.max(worstPavingStep,drop)
  assert.ok(drop<.004,`seed ${seed} paving edge at (${edgeX}, ${edgeZ}): ${(drop*1000).toFixed(2)} mm step`)
}

// A third lower lot used to drag a whole 3 m edge down into the path
// between two higher pads. Trace the narrow approaches past the hospital
// and the rear shop corner, including the one beside the x=-36 tile seam.
for(const [seed,x,z,dx,dz,lo,hi] of [
  [0,22.57748,-20.6502,0,-1,4.902,4.948],
  [2025,-36.44195,-21.45637,-.05531,.99847,5.396,5.501],
]){
  const survey=createSurvey(seed,world(seed))
  const i=Math.floor(x/TILE_SIZE),j=Math.floor(z/TILE_SIZE)
  for(const full of [true,false]){
    const {tile}=compileV3Tile(survey,i,j,full)
    const sample=full?createSupportSampler(tile.support):null
    for(let n=1;n<=37;n++){
      const u=x+dx*n*.02-(i+.5)*TILE_SIZE,v=z+dz*n*.02-(j+.5)*TILE_SIZE
      const y=meshHeight(tile.meshes,u,v,hi+.075)
      assert.ok(y>=lo-.06&&y<=hi+.012,`seed ${seed} corner cut through approach, n=${n}, Y=${y}`)
      if(full)assert.ok(Math.abs(sample(u,v)-y)<.004,`seed ${seed} corner support differs at ${n}`)
    }
  }
}

// Non-home counties. A low walled courtyard meets the open end of
// two higher frontages. Check the rear corner as well as the main aisle.
for(const [seed,x,z,dx,dz,width,lower,upper] of [
  [1553192438,36654.367,95550.20205,0,1,.57929,4.53516,4.69336],
  [1553192438,36654.86699,95550.20205,0,1,.57929,4.53516,4.69336],
  [1531618964,-295966.3498,136687.77171,1,0,2.41878,4.9043,4.9083],
]){
  const survey=createSurvey(seed,world(seed))
  const i=Math.floor(x/TILE_SIZE),j=Math.floor(z/TILE_SIZE)
  const ox=(i+.5)*TILE_SIZE,oz=(j+.5)*TILE_SIZE
  const {tile}=compileV3Tile(survey,i,j,true)
  const sample=createSupportSampler(tile.support)
  const count=Math.ceil(width/.02)
  for(let n=1;n<count;n++){
    const u=x-ox+dx*width*n/count,v=z-oz+dz*width*n/count
    const y=meshHeight(tile.meshes,u,v,upper+.075)
    assert.ok(y>=lower-.06&&y<=upper+.01,`seed ${seed} court wall distorted adjoining passage at ${n}: ${y}`)
    assert.ok(Math.abs(sample(u,v)-y)<.004,`seed ${seed} passage support differs at ${n}`)
  }
}

// Here snapping the junction collapses one rail to a point. Projecting
// against that edge used to invalidate the whole adjacent shop approach.
{
  const survey=createSurvey(787876,world(787876))
  for(const full of [true,false]){
    const {tile}=compileV3Tile(survey,-1,0,full)
    for(const {data} of tile.meshes)assert.ok(data.every(Number.isFinite),'non-finite junction geometry')
    // Halfway between the sidewalk edge (4.050) and the plinth (4.100).
    const x=18-6.22021,z=4.075-18
    const top=meshHeight(tile.meshes,x,z,5.1)
    assert.ok(top>4.7&&top<5.0,'junction approach lost its paving')
    if(full)assert.ok(Math.abs(createSupportSampler(tile.support)(x,z)-top)<.004)
  }
}

// The old base terrain ran above this low shop pad near a corner. The
// backup support can sit below the floor, but it must never lift the walker.
{
  const survey=createSurvey(100,world(100))
  const {tile,levels,collision}=compileV3Tile(survey,0,0,true)
  const x=20.3502-TILE_SIZE/2,z=5.99839-TILE_SIZE/2
  const sample=createSupportSampler(tile.support)
  const floor=meshHeight(tile.meshes,x,z,Infinity,(data,a)=>data[a+11]===M.stone&&data[a+12]===FX.wet)
  const backup=sample(x,z)
  assert.ok(Number.isFinite(floor)&&Number.isFinite(backup)&&backup<=floor+.003,
    `seed 100 low shop pad: support Y=${backup}, visible floor Y=${floor}`)
  const walker=new Walker({collision,levels,surfaces:[sample],landmarks:[]})
  assert.ok(Math.abs(walker.floor(x,z,Infinity)-floor)<.006,'Walker lifted above the low shop floor')
}

const fixtures=[
  // Photo in bf7afc3: park wall at left, print-and-copy sign on the shop right.
  {seed:731,photo:true,sector:'newTown',district:'i1,i0,',
    left:['park','rowi0,i0,','right'],right:['commerce','crossRowi0,','rear']},
  // Cross-facing shops with a level difference close to the grading limit.
  {seed:731,sector:'newTown',district:'i1,i0,',
    left:['commerce','crossRowi0,','right'],right:['commerce','crossRowi1,','left']},
  {seed:731,sector:'oldStreet',district:'i0,i0,',
    left:['commerce','rowi0,i1,','right'],right:['commerce','rowi0,i2,','left']},
  {seed:42,sector:'oldStreet',district:'i0,i-101,',
    left:['commerce','crossRowi1,','rear'],right:['commerce','rowi0,i2,','right']},
  // The angled courtyard edge crosses the x=36 display tile boundary.
  {seed:42,seamX:36,sector:'newTown',district:'i1,i-101,',
    left:['commerce','crossRowi1,','rear'],right:['estate','estateSlabi2,','right']},
  {seed:0,sector:'oldStreet',district:'i0,i-91,',
    left:['commerce','crossRowi0,','rear'],right:['estate','estateSlabi2,','left']},
  {seed:5435,sector:'oldStreet',district:'i0,i-101,',
    left:['commerce','crossRowi0,','rear'],right:['estate','estateSlabi0,','left']},
  {seed:731,sector:'newTown',district:'i1,i0,',
    left:['commerce','rowi0,i1,','left'],right:['commerce','rowi0,i2,','right']},
  {seed:731,sector:'oldStreet',district:'i0,i0,',
    left:['commerce','crossRowi0,','rear'],right:['estate','estateSlabi1,','right']},
  {seed:42,sector:'oldStreet',district:'i0,i0,',
    left:['commerce','crossRowi0,','rear'],right:['estate','estateSlabi3,','right']},
  {seed:0,sector:'oldStreet',district:'i0,i0,',
    left:['commerce','rowi0,i1,','right'],right:['commerce','rowi0,i2,','left']},
  {seed:0,sector:'oldStreet',district:'i0,i0,',
    left:['commerce','crossRowi0,','rear'],right:['estate','estateSlabi1,','right']},
]

let linearProbes=0,retainingProbes=0,worstGrade=0,worstSupport=0
const tileCount=new Set(),retainingKinds=new Set()
for(const {seed,photo,seamX,sector,district,left,right} of fixtures){
  const root=world(seed),survey=createSurvey(seed,root),{frame,home:{seatU:u,seatV:v}}=survey
  const pads=compoundsInBounds(root,u-160,u+160,v-140,v+140)
  const find=([kind,key])=>pads.find(p=>p.kind===kind&&p.id.includes(`:${sector}/s8:district${district}/`)&&p.id.endsWith(`:${key}`))
  const a=find(left),b=find(right)
  const label=`seed ${seed} ${sector}/${district} ${left[1]}→${right[1]}`
  assert.ok(a&&b,`Missing ${label}`)
  const from=edge(a,left[2]),into=edge(b,right[2])
  const {lo,hi,across}=transects(from,into)
  let stations=[.25,.49,.73].map(f=>lo+(hi-lo)*f)
  if(photo||seamX){
    // Sample the photographed foreground at x=8, or straddle the tile seam.
    const [x]=frame.pointToDisplay(...from.mid.map(toQ)).map(fromQ)
    const [dx]=frame.vecToDisplay(...from.tangent)
    const s=((seamX??8)-x)/dx
    assert.ok(s>lo+.04&&s<hi-.04,'Fixed transect left its pad join')
    stations=photo?[s,...stations]:[s-.03,s+.03]
  }
  const cache=new Map()
  const displayPoint=point=>frame.pointToDisplay(...point.map(toQ)).map(fromQ)
  function load(point,full){
    const [i,j]=point.map(n=>Math.floor(n/TILE_SIZE))
    const key=`${full}/${i}/${j}`
    if(!cache.has(key)){
      const {tile}=compileV3Tile(survey,i,j,full)
      assert.equal(Boolean(tile.support),full,'Proxy support ownership changed')
      cache.set(key,{tile,i,j,x:(i+.5)*TILE_SIZE,z:(j+.5)*TILE_SIZE,
        sample:full?createSupportSampler(tile.support):null})
      tileCount.add(`${seed}/${key}`)
    }
    return cache.get(key)
  }
  for(const full of photo||seamX?[true,false]:[true]){
    const seamHeights=[],seamColumns=new Set()
    for(const s of stations){
      const {start,width}=across(s)
      const rise=b.padY-a.padY
      assert.ok(width>=.1&&width<=1.6,`Fixture left the grade-join width envelope: ${label}`)
      if(photo&&s===stations[0])assert.ok(width>.75&&width<.82,'Lost the original photographed gap')
      const steep=!photo&&Math.abs(rise)/width>.15
      const forward=rise>0,low=Math.min(a.padY,b.padY),high=Math.max(a.padY,b.padY)
      const behindWall=Boolean(forward?a.court?.[left[2]]:b.court?.[right[2]])
      const maxGrade=behindWall ? .29 : .16
      if(steep){
        const upper=forward?b:a,owner=load(displayPoint([upper.su,upper.sv]),full)
        const run=Math.min(.26,width*.65)
        const [x,z]=displayPoint(step(start,from.normal,forward?width-run:run))
        const sign=forward?1:-1
        const [dx,dz]=frame.vecToDisplay(from.normal[0]*sign,from.normal[1]*sign)
        const face=retainingFace(owner.tile.meshes,x-owner.x,z-owner.z,high-.007,dx,dz,run+.06)
        assert.ok(Number.isFinite(face),`${label}: missing upward retaining face at (${x}, ${z})`)
        if(high-low-maxGrade*width>.012){
          const point=step([x,z],[dx,dz],face-.018)
          const cell=load(point,full)
          const approach=meshHeight(cell.tile.meshes,point[0]-cell.x,point[1]-cell.z,high+.10)
          assert.ok(approach>=low-.012&&approach<high-.006,
            `${label}: expected visible retaining step from approach Y=${approach} to upper pad Y=${high}`)
        }
        retainingKinds.add(behindWall?'behind wall':'exposed')
      }
      const transect=[]
      for(const fraction of [.28,.4,.52,.64,.76]){
        const point=step(start,from.normal,width*fraction)
        const display=displayPoint(point)
        const cell=load(display,full)
        const [x,z]=[display[0]-cell.x,display[1]-cell.z]
        const {tile,sample}=cell
        const height=meshHeight(tile.meshes,x,z,high+.10)
        if(seamX){
          seamColumns.add(cell.i)
          transect.push(height)
        }
        const where=`${label} ${full?'full':'proxy'} at (${display.join(', ')})`
        if(steep){
          const run=(forward?fraction:1-fraction)*width
          assert.ok(height>=low-.012,`${where}: trench below lower pad (Y=${height}, lower pad Y=${low})`)
          // A 15 cm foundation rim may already be above the graded strip.
          if(width-run>.16)assert.ok(height<=low+run*maxGrade+.015,`${where}: ground buries the retaining face`)
          retainingProbes++
        }else{
          const expected=a.padY+fraction*rise
          const gradeError=Math.abs(height-expected)
          assert.ok(gradeError<.012,`${where}: mesh Y=${height}, expected graded Y=${expected}`)
          worstGrade=Math.max(worstGrade,gradeError)
          linearProbes++
        }
        if(full){
          const support=sample(x,z)
          const supportError=Math.abs(support-height)
          assert.ok(supportError<.004,`${where}: exact support Y=${support}, mesh Y=${height}`)
          worstSupport=Math.max(worstSupport,supportError)
        }
      }
      if(seamX)seamHeights.push(transect)
    }
    if(seamX){
      assert.deepEqual([...seamColumns].sort((a,b)=>a-b),[seamX/TILE_SIZE-1,seamX/TILE_SIZE])
      for(const [i,height] of seamHeights[0].entries()){
        assert.ok(Math.abs(height-seamHeights[1][i])<.004,
          `${label}: visible grade breaks at x=${seamX}`)
      }
    }
  }
}
assert.ok(linearProbes>=135,`Only ${linearProbes} mild grade probes`)
assert.equal(retainingKinds.size,2,'Expected both exposed and behind-wall retaining steps')
console.log(`Grade joins PASS — ${linearProbes} mild and ${retainingProbes} retaining probes in ${tileCount.size} full/proxy seed tiles, `+
  `${(worstGrade*1000).toFixed(1)} mm grade error, ${(worstSupport*1000).toFixed(1)} mm support error, `+
  `${(worstPavingStep*1000).toFixed(1)} mm paving edge step`)
