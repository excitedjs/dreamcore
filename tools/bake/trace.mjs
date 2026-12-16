import {makeWorld} from '../../src/world/create-world.js'
import {stride} from '../../src/world/geometry.js'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import sharp from 'sharp'
console.time('generate')
const w=makeWorld()
console.timeEnd('generate')
const tris=w.meshes.reduce((n,m)=>n+m.index.length/3,0)
console.log({tris,meshes:w.meshes.length,lights:w.lights.length,solids:w.collision.length,levels:w.levels.length})
fs.mkdirSync('work',{recursive:true})
fs.writeFileSync('work/map.json',JSON.stringify({lights:w.lights,collision:w.collision,levels:w.levels,clocks:w.clocks}))
const buffer=new Float32Array(tris*12)
let id=0,seed=165341
const random=()=>(seed=Math.imul(48271,seed)>>>0)/4294967296
const leaves=await Promise.all(['canopy','crown1','crown2','crown3','crown4'].map(name=>
  sharp('assets/'+name+'.webp').resize(64,64).ensureAlpha().raw().toBuffer()))
// Estimate the actual coverage of each curved face in UV space. The thin
// canopy is partially transmitting; willow fronds shadow less than plane leaves.
function coverage(map,p,a,b,c){
  let weight=0
  for(let j=0;j<12;j++){
    const r=Math.sqrt(random()),v=random()*r,u=1-r
    const x=Math.min(63,(64*(u*p[a+6]+v*p[b+6]+(r-v)*p[c+6]))|0)
    const y=Math.min(63,(64*(u*p[a+7]+v*p[b+7]+(r-v)*p[c+7]))|0)
    weight+=map[(y*64+x)*4+3]
  }
  return weight*(.391/(12*255))
}
for(const mesh of w.meshes){
  const p=mesh.data
  if(!p.every(Number.isFinite))throw Error('nonfinite mesh')
  const ix=mesh.index
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i]*stride,b=ix[i+1]*stride,c=ix[i+2]*stride,f=p[a+12],m=p[a+11]
    if(f===5||f===15||f===16||f===8||f===3||f===12||m===-2&&f!==1)continue
    if(m===-3&&random()>coverage(leaves[p[a+13]],p,a,b,c))continue
    const x=p[a],y=p[a+1],z=p[a+2]
    if((x>115&&p[b]>115&&p[c]>115)||(x< -115&&p[b]< -115&&p[c]< -115)||(z>115&&p[c+2]>115&&p[b+2]>115)||(z< -115&&p[c+2]< -115&&p[b+2]< -115))continue
    const ax=p[b]-x,ay=p[b+1]-y,az=p[b+2]-z,bx=p[c]-x,by=p[c+1]-y,bz=p[c+2]-z
    const area=(ay*bz-az*by)**2+(az*bx-ax*bz)**2+(ax*by-ay*bx)**2
    if(area<.00042)continue
    for(const k of [a,b,c])for(let l=0;l<3;l++)buffer[id++]=p[k+l]
    for(let l=0;l<3;l++)buffer[id++]=p[a+8+l]*(m===-3?.42:1)
  }
}
console.log('Triangles for static ray tracing',id/12)
fs.writeFileSync('work/triangles.bin',Buffer.from(buffer.buffer,0,id*4))
if(process.argv[2]!=='--export'){
  const python=process.env.TRACE_PYTHON||(process.platform==='win32'?'work/.venv/Scripts/python.exe':'work/.venv/bin/python')
  const proc=spawnSync(python,['tools/bake/trace.py',...process.argv.slice(2)],{stdio:'inherit'})
  if(proc.error)throw proc.error
  if(proc.status)throw Error('Indirect bake failed')
  const contact=spawnSync(python,['tools/bake/contact.py'],{stdio:'inherit'})
  if(contact.status)throw Error('Near-field bake failed')
  await sharp(fs.readFileSync('work/contact.bin'),{raw:{width:2048,height:2048,channels:1}}).webp({quality:91}).toFile('assets/contact.webp')
  const transport=spawnSync(python,['tools/bake/transport.py','512'],{stdio:'inherit'})
  if(transport.error)throw transport.error
  if(transport.status)throw Error('Time-varying bounced sunlight bake failed')
}
