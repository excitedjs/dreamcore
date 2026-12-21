import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {shopLayout,thresholdDepth} from '../../src/world/districts/highstreet.js'
import {FX,M,stride} from '../../src/world/geometry.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {Q,TILE_SIZE} from '../../src/world/v3/limits.js'
import {commerceShopLayouts} from '../../src/world/v3/programs/commerce.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {blocksSidewalk,roadRibbonsInBounds,SIDEWALK_W} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'

const seed=731,root=world(seed),survey=createSurvey(seed,root),{frame,home}=survey
const pads=compoundsInBounds(root,home.seatU-160,home.seatU+160,home.seatV-260,home.seatV+110)
const {ribbons}=roadRibbonsInBounds(root,home.seatU-160,home.seatU+160,home.seatV-260,home.seatV+110)
const infill=pads.find(p=>p.kind==='infill'&&p.use==='shop'&&p.id.endsWith('returni-20432,i-1,'))
const civic=pads.find(p=>p.kind==='civicShop'&&p.frontage===-121)
assert.ok(infill&&civic,'Missing the small and civic shops')
const find=id=>pads.find(p=>p.kind==='commerce'&&p.id.endsWith(id)&&p.id.includes('/s6:sectors7:newTown/'))
const corner=find('/s8:districti1,i0,/s8:compounds8:crossRowi0,')
const neighbour=find('/s8:districti1,i0,/s8:compounds8:crossRowi1,')
const slanted=find('/s8:districti1,i0,/s8:compounds3:rowi0,i1,')
const market=pads.find(p=>p.kind==='market'&&
  p.id.endsWith('/s6:sectors9:oldStreet/s8:districti0,i0,/s8:compounds3:rowi0,i0,'))
assert.ok(corner?.corner&&slanted&&!slanted.corner&&market,'Missing the seed 731 storefronts')
assert.ok(Math.abs(slanted.faceU)>.005&&Math.abs(slanted.faceV)>.005,'The trunk fixture must be angled')

const cross=([u,v],[x,z])=>u*z-v*x
const minus=([u,v],[x,z])=>[u-x,v-z]
const along=([u,v],[x,z],d)=>[u+x*d,v+z*d]
const failures=[]
const checks=new Map()
const count=(name,ok)=>{
  if(!checks.has(name))checks.set(name,{total:0,good:0})
  const item=checks.get(name)
  item.total++
  item.good+=Number(ok)
}
const toDisplay=point=>frame.pointToDisplay(...point.map(toQ)).map(fromQ)
const localToSurvey=(p,x,z)=>[p.su+x*p.faceV+z*p.faceU,p.sv-x*p.faceU+z*p.faceV]

// Intersect the actual door rays with each road rail. This follows the
// geometry of a turned storefront and the varying setback along a bend.
function roadEdge(rib,point,normal,widen){
  let nearest=Infinity
  for(let i=1;i<rib.pts.length;i++)for(const side of [-1,1]){
    const a=rib.pts[i-1],b=rib.pts[i]
    if(!(a.isUrban||b.isUrban)||side*(a.nx*normal[0]+a.nv*normal[1])>=-.35||blocksSidewalk(rib,a,b,side))continue
    const edge=p=>[p.u+side*p.nx*(p.halfW+widen),p.v+side*p.nv*(p.halfW+widen)]
    const start=edge(a),segment=minus(edge(b),start),delta=minus(start,point)
    const den=cross(normal,segment)
    if(Math.abs(den)<1e-8)continue
    const run=cross(delta,segment)/den,t=cross(delta,normal)/den
    if(run>0&&t>=0&&t<=1)nearest=Math.min(nearest,run)
  }
  return nearest
}

function lanes(comp,wing){
  if(wing==='gap'){
    // A cadastral boundary between two adjacent shopfronts cannot be
    // seen as a bare stripe through otherwise continuous courses.
    const rib=ribbons.find(r=>r.id===comp.frontage)
    const normal=[comp.faceU,comp.faceV]
    const a=localToSurvey(comp,comp.w/2,comp.d/2-1.5)
    const b=localToSurvey(neighbour,-neighbour.w/2,neighbour.d/2-1.5)
    const gap=Math.hypot(...minus(b,a))
    assert.ok(gap>.5&&gap<SIDEWALK_W&&neighbour.frontage===comp.frontage)
    return Array.from({length:13},(_,i)=>{
      const point=along(a,minus(b,a),(i+1)/14)
      const curb=roadEdge(rib,point,normal,0),outer=roadEdge(rib,point,normal,SIDEWALK_W)
      assert.ok(curb>outer&&outer>1.5)
      return {point,normal,curb,outer,rim:1.5}
    })
  }
  // The two closed shop types have their own raised stone sills.
  // Start on the public side, clear of the step on the narrow shop.
  if(comp===infill||comp===civic){
    const small=comp===infill,normal=[comp.faceU,comp.faceV]
    const rib=ribbons.find(r=>small?r.cross?.id===comp.frontage:r.offsetV===comp.frontage)
    assert.ok(rib)
    const z=small?comp.d/2-.5:4.8-1.2+1.22
    return Array.from({length:13},(_,i)=>{
      const point=localToSurvey(comp,small?(i/12-.15)*comp.w*.32:(i/12-.5)*2,z)
      const curb=roadEdge(rib,point,normal,0),outer=roadEdge(rib,point,normal,SIDEWALK_W)
      const rim=comp.d/2-z
      assert.ok(curb>outer&&outer>=rim)
      return {point,normal,curb,outer,rim}
    })
  }
  const {layouts}=commerceShopLayouts(comp,buildCompoundSpec(comp))
  const shops=layouts.filter(l=>Boolean(l.cornerWing)===wing&&l.sh.variant!=='shutter')
  const layout=shops[Math.floor(shops.length/2)]
  assert.ok(layout,'Fixture must have an open shop')
  const {sx,sz,syaw,sh,frontage}=layout,co=Math.cos(syaw),si=Math.sin(syaw)
  const {centre,door}=shopLayout({...sh,family:sh.family%5})
  const front=[co*comp.faceU+si*comp.faceV,co*comp.faceV-si*comp.faceU]
  const street=frontage??comp.frontage
  const rib=ribbons.find(r=>r.id===(street===120?'trunk/ew/0':street))
  assert.ok(rib,'The shop must face a real sidewalk')
  return Array.from({length:13},(_,i)=>{
    const fraction=i/12-.5,left=centre+fraction*door*.88
    const x=sx+co*left+si*thresholdDepth,z=sz-si*left+co*thresholdDepth
    // Fan out from the market's central shop into the public aisle. Sample
    // the open arch at z=7.6 across its width between the posts at x=±2.35.
    const spread=comp===market?(fraction*3.9-x)/(7.6-z):0
    const normal=along(front,[comp.faceV,-comp.faceU],spread)
    const point=localToSurvey(comp,x,z)
    const curb=roadEdge(rib,point,normal,0),outer=roadEdge(rib,point,normal,SIDEWALK_W)
    const rim=wing?(Math.sign(si)*comp.w/2-x)/si:(comp.d/2-z)/co
    assert.ok(curb>outer&&outer>0&&rim>.2&&curb<15,'Fixture lacks a curb-to-threshold approach')
    return {point,normal,curb,outer,rim}
  })
}

// Ground-facing rays use actual projected triangles, with scope limited to
// the walking layer. Ignore glass, weather overlays, and shop stock.
function walkingFaces({tile},X,Z,minY,maxY,full){
  const out=[]
  for(const {data,index} of tile.meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride,b=index[i+1]*stride,c=index[i+2]*stride
    const fx=data[a+12],mat=data[a+11],height=data[a+1]
    if(!full)assert.notEqual(fx,FX.paver,'Individual footway stones must be full-only')
    if(height<minY||height>maxY||data[b+1]>maxY||data[c+1]>maxY)continue
    const col=[8,9,10].reduce((value,k)=>value*256+Math.round(data[a+k]*255),0)
    const paver=fx===FX.paver,bed=mat===M.paving&&fx===FX.wet,mortar=fx===FX.earth
    const architectural=mat===M.paving||mat===M.stone||mat===M.floor||col===0x736f65
    if(!paver&&!bed&&!mortar&&!architectural)continue
    const t=[data[a]+X,data[a+2]+Z],u=[data[b]-data[a],data[b+2]-data[a+2]]
    const v=[data[c]-data[a],data[c+2]-data[a+2]],det=cross(u,v)
    if(det>=-1e-8)continue
    out.push({t,u,v,det,height,dy:data[b+1]-height,ey:data[c+1]-height,paver,bed,mortar})
  }
  return out
}

function hitsAt(faces,point){
  const hits=[]
  for(const face of faces){
    const d=minus(point,face.t),b=cross(d,face.v)/face.det,c=cross(face.u,d)/face.det
    if(b<0||c<0||b+c>1)continue
    hits.push({...face,y:face.height+b*face.dy+c*face.ey,interior:Math.min(b,c,1-b-c)>1e-5})
  }
  return hits.sort((a,b)=>b.y-a.y)
}

const fixtures=[
  ['straight cross street',corner,false],['L return',corner,true],
  ['angled trunk',slanted,false],['market aisle',market,false],
  ['infill front',infill,false],['civic shop',civic,false],['shop boundary',corner,'gap'],
]
for(const [label,comp,wing] of fixtures){
  const paths=lanes(comp,wing)
  const owner=frame.tileOfDisplay(...frame.pointToDisplay(toQ(comp.su),toQ(comp.sv)))
  const requested=new Map()
  for(const {point,normal,curb} of paths)for(const run of [0,curb/3,curb*2/3,curb]){
    const ij=frame.tileOfDisplay(...frame.pointToDisplay(...along(point,normal,run).map(toQ)))
    requested.set(ij.join(),ij)
  }
  requested.set(owner.join(),owner)
  for(const full of [true,false]){
    const faces=[],surfaces=[],levels=[],collision=[]
    for(const [i,j] of requested.values()){
      const x=(i+.5)*TILE_SIZE,z=(j+.5)*TILE_SIZE
      const built=compileV3Tile(survey,i,j,full)
      faces.push(...walkingFaces(built,x,z,comp.padY-.40,comp.padY+.16,full))
      if(full){
        const shift=([a,y,b,...r])=>[x+a,y,z+b,...r]
        levels.push(...built.levels.map(shift))
        collision.push(...built.collision.map(shift))
        surfaces.push(createSupportSampler(built.tile.support,x,z))
      }
    }
    const walker=full?new Walker({levels,collision,surfaces,landmarks:[]}):null
    for(const {point,normal,curb,outer,rim} of paths){
      const regions=[['kerb side',curb-.54,curb-.19],['old sidewalk',outer+.08,curb-.54],
        ['old rim',rim-.08,rim+.12],['door approach',.035,.26]]
      if(outer-rim>.035)regions.push(['old join',rim+.005,outer-.005])
      if(comp===market){
        const arch=rim-(comp.d/2-7.6)
        regions.push(['market arch',arch-.13,arch+.13])
      }
      if(rim>.34){
        const spans=Math.ceil((rim-.34)/.45)
        for(let i=0;i<spans;i++)regions.push([`frontage band ${i+1}`,
          .26+(rim-.34)*i/spans,.26+(rim-.34)*(i+1)/spans])
      }
      for(const [band,lo,hi] of regions){
        for(let n=0;n<7;n++){
          const p=toDisplay(along(point,normal,lo+(hi-lo)*(n+.5)/7))
          const hits=hitsAt(faces,p),top=hits[0]
          const mode=full?'full':'proxy',name=`${label} ${mode} ${band}`
          count(name,full?Boolean(top?.paver):Boolean(top?.bed))
          if(!top||!(top.paver||top.bed||top.mortar))
            failures.push(`${name} at ${p}: ${top?'exposed non-public top':'no public finish'}`)
          if(top&&hits.filter(h=>h.interior&&h.paver===top.paver&&(top.paver||Math.abs(h.y-top.y)<1/Q)).length>1)
            failures.push(`${name} at ${p}: duplicate exposed paving top`)
          if(full&&top){
            const support=walker.floor(...p,Infinity)
            if(!Number.isFinite(support)||Math.abs(support-top.y)>.01)
              failures.push(`${name} at ${p}: rendered top ${top.y.toFixed(4)}, walking floor ${support}`)
          }
        }
      }
    }
  }
}
assert.ok([...checks.keys()].some(k=>k.includes('old join')),'The test must sample the old gap')
const proportions=[...checks].filter(([name,{good,total}])=>good/total<(name.includes(' full ')? .55:1))
  .map(([name,{good,total}])=>`${name}: only ${good}/${total} samples on the public ${name.includes(' full ')?'pavers':'bed'}`)
assert.equal(proportions.length+failures.length,0,
  `Footway coverage and support:\n${[...proportions,...failures.slice(0,15)].join('\n')}`)
console.log(`Footway PASS — ${checks.size} longitudinal bands across straight, angled, L-return, market, infill and civic fronts`)
