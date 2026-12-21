import assert from 'node:assert/strict'
import {farRing,blockSize} from '../../src/world/town.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {buildHorizon,horizonAnchor} from '../../src/world/v3/horizon.js'
import {world} from '../../src/world/v3/seed.js'
import {heightAt} from '../../src/world/v3/terrain.js'

const seed=731,survey=createSurvey(seed,world(seed))
const origin=buildHorizon(survey,0,0),east=buildHorizon(survey,2,0)
const back=buildHorizon(survey,0,0)
assert.deepEqual(back,origin,'revisiting an anchor must give byte-identical terrain')
assert.deepEqual(horizonAnchor(1,-1),{x:0,z:0})
assert.deepEqual(horizonAnchor(2,-2),{x:72,z:-72})
assert.deepEqual(horizonAnchor(2,0),{x:east.x,z:east.z})
assert.ok(east.positions.length/3<15000,'horizon vertex budget')
assert.ok(east.indices.length/3<29000,'horizon triangle budget')

const radii=new Set()
const heights=new Map()
for(const packet of [origin,east]){
  const {positions,indices,morph,morphRange,normals,morphNormals,channel}=packet
  const count=positions.length/3
  assert.equal(morph.length,count)
  assert.equal(morphRange.length,count)
  assert.equal(normals.length,positions.length)
  assert.equal(morphNormals.length,positions.length)
  assert.equal(channel.length,positions.length)
  const vertex=[]
  const localHeights=new Map()
  const edges=new Map()
  let reach=0,opening=Infinity,area=0,shared=0
  for(let i=0;i<count;i++){
    const [x,y,z]=positions.subarray(i*3,i*3+3)
    const d=Math.max(Math.abs(x),Math.abs(z))
    reach=Math.max(reach,d);opening=Math.min(opening,d)
    assert.ok(Number.isFinite(y)&&Number.isFinite(morph[i]))
    assert.ok(normals[i*3+1]>0&&morphNormals[i*3+1]>0)
    radii.add(morphRange[i])
    vertex.push(x+','+z)
    const local=vertex[i],absolute=(x+packet.x)+','+(z+packet.z)
    if(localHeights.has(local))assert.equal(localHeights.get(local),y,'shared ring vertex height')
    localHeights.set(local,y)
    if(packet===origin)heights.set(absolute,y)
    else if(heights.has(absolute)){
      assert.equal(heights.get(absolute),y,'shared world sample drifted after rebasing')
      shared++
    }
    if(i%113===0){
      const [uQ,vQ]=survey.frame.pointToSurvey(toQ(x+packet.x),toQ(z+packet.z))
      const sample=heightAt(survey.root,fromQ(uQ),fromQ(vQ))
      assert.equal(y,Math.fround(sample.bedY),'display to survey frame')
      const hydrology=[sample.ws.channelV,sample.ws.halfW,sample.ws.channelD].map(metres=>Math.round(metres*8))
      assert.deepEqual([...channel.subarray(i*3,i*3+3)],hydrology,'real watershed metadata')
    }
  }
  assert.ok(reach-blockSize*farRing>=1800,'outer terrain reach')
  assert.ok(opening+Math.abs(packet.x-blockSize*(packet===origin?0:2))<blockSize*farRing-30,'overlap with streamed terrain')
  if(packet===east)assert.ok(shared>count*.82,'most samples are reused across anchors')
  for(let i=0;i<indices.length;i+=3){
    const [p,q,r]=indices.subarray(i,i+3)
    assert.ok(Math.max(p,q,r)<count)
    const x=positions[p*3],z=positions[p*3+2]
    const ax=positions[q*3]-x,az=positions[q*3+2]-z
    const bx=positions[r*3]-x,bz=positions[r*3+2]-z
    const twice=az*bx-ax*bz
    assert.ok(twice>0,'triangle winding or degeneracy')
    area+=twice/2
    for(const [a,b] of [[p,q],[q,r],[r,p]]){
      const va=vertex[a],vb=vertex[b]
      const key=va<vb?va+' '+vb:vb+' '+va
      edges.set(key,(edges.get(key)??0)+1)
    }
  }
  assert.equal(area,4*(reach*reach-opening*opening),'mesh must cover the complete annulus')
  for(const [key,n] of edges){
    if(n===2)continue
    const [[ax,az],[bx,bz]]=key.split(' ').map(end=>end.split(',').map(Number))
    const isBoundary=d=>ax===bx&&Math.abs(ax)===d||az===bz&&Math.abs(az)===d
    assert.ok(n===1&&(isBoundary(reach)||isBoundary(opening)),`open LOD seam at ${key} (${n})`)
  }
}
assert.equal(radii.size,4,'three morphing rings and an outer grid')
console.log(`v3 horizon: ${origin.positions.length/3} vertices, ${origin.indices.length/3} triangles, watertight LOD seams and stable world coordinates`)
