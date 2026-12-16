import {makeWorld} from '../../src/world/create-world.js'
import {stride, M, FX} from '../../src/world/geometry.js'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'

// A single snapshot supplies both the ray scene and the ordered output vertices.
const start=performance.now(), world=makeWorld()
fs.mkdirSync('work',{recursive:true})
const vertices=fs.openSync('work/vertexao-vertices.bin','w')
const triangles=fs.openSync('work/vertexao-triangles.bin','w')
let vertexCount=0, triangleCount=0, receivers=0
for(const mesh of world.meshes){
  const p=mesh.data, ix=mesh.index, count=p.length/stride
  if(!Number.isInteger(count)||ix.length%3||!p.every(Number.isFinite))throw Error('Invalid mesh')
  // Position, normal, interior offset direction, receiver flag.
  const v=new Float32Array(count*10), sums=new Float32Array(count*3), hits=new Uint32Array(count)
  for(let i=0;i<count;i++){
    const a=i*stride,b=i*10
    v.set(p.subarray(a,a+6),b)
  }
  const t=new Float32Array(ix.length*3); let n=0
  for(let i=0;i<ix.length;i+=3){
    const ids=[ix[i],ix[i+1],ix[i+2]]
    if(ids.some(k=>k>=count))throw Error('Index outside mesh')
    const [a,b,c]=ids.map(k=>k*stride), m=p[a+11], fx=p[a+12]
    const u=[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]], w=[p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]]
    const cross=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]]
    const area=Math.hypot(...cross)*.5
    // Alpha cutouts, transparent/emissive surfaces and huge backdrop planes are not solid.
    if(m===M.print||[FX.rainwater,FX.glass,FX.leaf,FX.foliage,FX.weed,FX.blade,FX.cloth,FX.lamp,FX.neon].includes(fx)||area<1e-8||area>10000)continue
    for(const k of [a,b,c])for(let j=0;j<3;j++)t[n++]=p[k+j]
    triangleCount++
    // Avoid assigning coarse AO to vertices of enormous, sparsely tessellated surfaces.
    if(area>25)continue
    const center=[0,1,2].map(j=>(p[a+j]+p[b+j]+p[c+j])/3)
    for(const id of ids){
      hits[id]++
      for(let j=0;j<3;j++)sums[id*3+j]+=center[j]-p[id*stride+j]
    }
  }
  for(let i=0;i<count;i++)if(hits[i]){
    const b=i*10, s=i*3
    for(let j=0;j<3;j++)v[b+6+j]=sums[s+j]/hits[i]
    v[b+9]=1;receivers++
  }
  fs.writeSync(vertices,Buffer.from(v.buffer));fs.writeSync(triangles,Buffer.from(t.buffer,0,n*4))
  vertexCount+=count
}
fs.closeSync(vertices);fs.closeSync(triangles)
console.log(`World: ${world.meshes.length} meshes, ${vertexCount} vertices, ${receivers} receivers, ${triangleCount} occluder triangles; ${((performance.now()-start)/1000).toFixed(1)} s`)
const python=process.env.TRACE_PYTHON||(process.platform==='win32'?'work/.venv/Scripts/python.exe':'work/.venv/bin/python')
const run=spawnSync(python,['tools/bake/vertexao.py',...process.argv.slice(2)],{stdio:'inherit'})
if(run.error)throw run.error
if(run.status!==0)throw Error(`Vertex AO failed (${run.status})`)
console.log(`Total ${((performance.now()-start)/1000).toFixed(1)} s`)
