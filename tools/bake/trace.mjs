import {makeWorld} from '../../src/world/create-world.js'
import {stride,FX,M} from '../../src/world/geometry.js'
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
for(const mesh of w.meshes){
  const p=mesh.data
  if(!p.every(Number.isFinite))throw Error('nonfinite mesh')
  const ix=mesh.index
  for(let i=0;i<ix.length;i+=3){
    const a=ix[i]*stride,b=ix[i+1]*stride,c=ix[i+2]*stride,f=p[a+12],m=p[a+11]
    if(f===FX.rainwater||f===FX.weed||f===FX.blade||f===FX.cloth||f===FX.fabric||f===FX.lamp||f===FX.neon||m===M.print&&f!==FX.glass)continue
    // Partial transmission through a canopy. Sample the actual folded area.
    const leaf=f===FX.foliage
    if(leaf&&random()>.61)continue
    const x=p[a],y=p[a+1],z=p[a+2]
    if((x>115&&p[b]>115&&p[c]>115)||(x< -115&&p[b]< -115&&p[c]< -115)||(z>115&&p[c+2]>115&&p[b+2]>115)||(z< -115&&p[c+2]< -115&&p[b+2]< -115))continue
    const ax=p[b]-x,ay=p[b+1]-y,az=p[b+2]-z,bx=p[c]-x,by=p[c+1]-y,bz=p[c+2]-z
    const area=(ay*bz-az*by)**2+(az*bx-ax*bz)**2+(ax*by-ay*bx)**2
    if(area<(leaf?.00000001:.00042))continue
    for(const k of [a,b,c])for(let l=0;l<3;l++)buffer[id++]=p[k+l]
    for(let l=0;l<3;l++)buffer[id++]=p[a+8+l]*(leaf?.74:1)
  }
}
console.log('Triangles for static ray tracing',id/12)
fs.writeFileSync('work/triangles.bin',Buffer.from(buffer.buffer,0,id*4))
if(process.argv[2]!=='--export'){
  const python=process.env.TRACE_PYTHON||(process.platform==='win32'?'work/.venv/Scripts/python.exe':'work/.venv/bin/python')
  const runStep=(label,args)=>{
    const res=spawnSync(python,args,{stdio:'inherit'})
    if(res.error)throw res.error
    if(res.status!==0)throw Error(`${label} failed (${res.signal||res.status})`)
  }
  runStep('Indirect bake',['tools/bake/trace.py',...process.argv.slice(2)])
  runStep('Near-field bake',['tools/bake/contact.py'])
  await sharp(fs.readFileSync('work/contact.bin'),{raw:{width:2048,height:2048,channels:1}}).webp({quality:91}).toFile('assets/contact.webp')
  runStep('Time-varying bounced sunlight bake',['tools/bake/transport.py','512'])
}
