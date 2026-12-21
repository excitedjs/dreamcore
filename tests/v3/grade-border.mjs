// A real urban paving / natural-ground border in seed 731. Probe the emitted
// 3D mesh on both sides, in both LODs; material labels or heightAt() alone do
// not establish that adjacent rendered surfaces meet.
import assert from 'node:assert/strict'
import {M,stride} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'

const seed=731, i=-3, j=-3, borderX=-93, z=-89.28515625, epsilon=.006
const survey=createSurvey(seed,world(seed)),failures=[]
// Cast a downward ray through all upward-facing triangles in the actual
// walking layer, taking the highest surface regardless of its material.
// The cap is above both original surfaces and below unrelated upper geometry.
function top(meshes,x,z){
  let best=null
  for(const {data,index} of meshes)for(let k=0;k<index.length;k+=3){
    const a=index[k]*stride,b=index[k+1]*stride,c=index[k+2]*stride
    const ax=data[a],az=data[a+2],bx=data[b],bz=data[b+2],cx=data[c],cz=data[c+2]
    const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az)
    if(det>=-1e-8)continue
    const u=((x-ax)*(cz-az)-(cx-ax)*(z-az))/det
    const v=((bx-ax)*(z-az)-(x-ax)*(bz-az))/det
    if(u< -1e-8||v< -1e-8||u+v>1+1e-8)continue
    const y=data[a+1]+(data[b+1]-data[a+1])*u+(data[c+1]-data[a+1])*v
    if(y>3&&y<4.5&&(!best||y>best.y))best={y,material:data[a+11]}
  }
  return best
}
const samples=[]
for(const full of [true,false]){
  const {tile}=compileV3Tile(survey,i,j,full),sample=full?createSupportSampler(tile.support):null
  const pair=[-1,1].map(side=>{
    const x=borderX+side*epsilon-(i+.5)*36,zz=z-(j+.5)*36
    const mesh=top(tile.meshes,x,zz)
    if(!mesh){failures.push(`${full?'full':'proxy'} has no walking-layer mesh at ${x},${zz}`);return null}
    if(full){const y=sample(x,zz);if(!Number.isFinite(y)||Math.abs(y-mesh.y)>.004)failures.push(`full support ${y} does not match top mesh ${mesh.y}`)}
    return mesh
  })
  if(pair.every(Boolean)){
    const [left,right]=pair,step=Math.abs(left.y-right.y)
    if(left.material!==M.moss||right.material!==M.paving)failures.push(`${full?'full':'proxy'} no longer probes the moss/paving border: ${left.material}/${right.material}`)
    if(step>.012)failures.push(`${full?'full':'proxy'} moss/paving border step ${(step*1000).toFixed(1)}mm`)
    samples.push({lod:full?'full':'proxy',left,right,step})
  }
}
console.log(JSON.stringify({seed,tile:[i,j],displayBorder:[borderX,z],epsilon,samples}))
assert.equal(failures.length,0,failures.join('\n'))
console.log('v3 urban grade border PASS — full and proxy top meshes meet across moss/paving')
