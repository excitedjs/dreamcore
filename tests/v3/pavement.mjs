// A real crossing, its approach and two adjacent stretches of sloping walk.
// Weather records describe the visible soil, never a second walkable lid.
import assert from 'node:assert/strict'
import {Walker} from '../../src/simulation/navigation.js'
import {FX,M,stride} from '../../src/world/geometry.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {world} from '../../src/world/v3/seed.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {streetSurface} from '../../src/world/v3/street-surface.js'
import {TILE_SIZE} from '../../src/world/v3/limits.js'

const survey=createSurvey(731,world(731))
const collision=[],levels=[],surfaces=[]
const compiled=new Map()
function load(i,j){
  const X=(i+.5)*TILE_SIZE,Z=(j+.5)*TILE_SIZE
  const {tile,collision:solids,levels:floors}=compileV3Tile(survey,i,j,true)
  const sample=createSupportSampler(tile.support,X,Z)
  const shift=([x,y,z,...rest])=>[x+X,y,z+Z,...rest]
  surfaces.push(sample)
  collision.push(...solids.map(shift))
  levels.push(...floors.map(shift))
  compiled.set(i+','+j,{tile,X,Z,sample})
}
load(1,0)
load(0,0)
load(-2,-2)
const walker=new Walker({surfaces,collision,levels,landmarks:[],travelLimit:700})
let stones=0,beds=0,sheets=0,contacts=0,low=Infinity
for(const {tile,X,Z,sample} of compiled.values()){
  const visible=streetSurface(),stubs=[]
  for(const {data,index} of tile.meshes){
    for(let i=0;i<index.length;i+=3){
      const base=index[i]*stride,fx=data[base+12],mat=data[base+11]
      if(mat===M.asphalt||fx===FX.paver){
        visible.add(...[0,1,2].map(k=>data.subarray(index[i+k]*stride,index[i+k]*stride+3)))
      }
    }
    for(let n=0;n<data.length;n+=stride){
      const x=data[n],y=data[n+1],z=data[n+2],effect=data[n+12]
      if(effect===FX.paver)stones++
      if(effect===FX.rainwater)sheets++
      if(effect===FX.stub)stubs.push([x,y,z])
      if(effect!==FX.earth)continue
      const support=sample(x+X,z+Z)
      if(!Number.isFinite(support))continue
      if(Math.abs(support-y-.006)<.00001)beds++
      low=Math.min(low,y-data[n+13])
    }
  }
  if(stubs.length){
    // Zero-height vertices on each of the 19 cross sections of the actual
    // cigarette filter, independent of the candidate placement sampler.
    while(stubs.length){
      const [x0,,z0]=stubs[0],group=[]
      for(let i=stubs.length-1;i>=0;i--){
        const [x,,z]=stubs[i]
        if(Math.hypot(x-x0,z-z0)<.04)group.push(...stubs.splice(i,1))
      }
      const min=Math.min(...group.map(p=>p[1])),bottom=group.filter(p=>p[1]===min)
      assert.ok(bottom.length>=19)
      for(const [x,y,z] of bottom){
        const h=visible.sample(x,z)
        assert.ok(Number.isFinite(h)&&h>=y&&h-y<.0027,`unsupported filter at ${X+x},${Z+z}: ${y-h}`)
      }
      contacts++
    }
  }
}
assert.ok(contacts>=1&&stones>1000&&beds>100&&sheets>0&&low<-.035)
const proxy=compileV3Tile(survey,1,0,false).tile
for(const {data} of proxy.meshes)for(let n=12;n<data.length;n+=stride){
  assert.ok(![FX.paver,FX.earth,FX.rainwater,FX.stub].includes(data[n]))
}
const reload=compileV3Tile(survey,1,0,true).tile
assert.deepEqual(reload.support,compiled.get('1,0').tile.support)
for(const {tile,X,Z,sample} of compiled.values()){
  const rebased=createSupportSampler(tile.support,X-36,Z+36)
  for(let x=-17.9;x<18;x+=.13){
    const a=rebased(X+x-36,Z+21.5),b=sample(X+x,Z-14.5)
    assert.ok(a===b||Math.abs(a-b)<1e-10)
  }
}
let drop=0
for(const sign of [1,-1]){
  // The same heel path crosses the seam at x=36 and runs through the
  // actual hollow photographed east of the seed 731 spawn.
  for(const [mid,width] of [[36,.68],[63.40625,1.18]]){
    let prev=null,min=Infinity,max=-Infinity
    for(let n=-40;n<=40;n++){
      const x=mid+sign*width*n/40,z=3.47
      const [rx,y,rz]=walker.resolve(x,z,prev??walker.floor(x,z,Infinity))
      assert.ok(Number.isFinite(y)&&Math.hypot(rx-x,rz-z)<.002,`blocked at ${x},${z}`)
      if(prev!==null)assert.ok(Math.abs(y-prev)<.012,`walk discontinuity at ${x}`)
      prev=y
      min=Math.min(min,y)
      max=Math.max(max,y)
    }
    if(mid>60)drop=max-min
  }
}
assert.ok(drop>.03&&drop<.08)
console.log(`v3 pavement PASS — ${stones} stone vertices, ${beds} supported soil vertices, ${contacts} grounded filters, ${(drop*1000).toFixed(1)} mm dip`)
