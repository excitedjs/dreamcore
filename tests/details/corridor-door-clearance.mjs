import assert from 'node:assert/strict'
import * as g from '../../src/world/geometry.js'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
const baseline=JSON.parse(fs.readFileSync(new URL('./corridor-original-metadata.json',import.meta.url))).cases
import {house} from '../../src/world/districts/houses.js'

const EPS=2e-5
const near=(a,b)=>Math.abs(a-b)<EPS
function emit(geom,fn,depth,yaw,family,mutate){
  geom.begin({diagnostics:false})
  let after
  geom.seeded(55123,()=>{fn(0,0,yaw,3,4,7,false,depth,family);after=geom.rand()})
  if(mutate)geom.local(0,0,0,yaw,()=>{
    const {side,color}=mutate
    if(color===0xaca997)geom.box(side*1.665,1.48,0,.16,.12,depth,color,7)
    else geom.box(side*1.735,1.427,0,.095,.089,depth+.1,color,10)
  })
  return {out:geom.finish(),after}
}
function capTriangles(out,yaw,color,side){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const rgb=[(color>>16)/255,(color>>8&255)/255,(color&255)/255]
  const result=[]
  for(const m of out.meshes)for(let k=0;k<m.index.length;k+=3){
    const vertices=[0,1,2].map(j=>{
      const n=m.index[k+j]*g.stride,d=m.data
      return {x:c*d[n]-s*d[n+2],y:d[n+1],z:s*d[n]+c*d[n+2],rgb:[d[n+8],d[n+9],d[n+10]]}
    })
    if(vertices.every(v=>v.rgb.every((q,j)=>near(q,rgb[j])))&&
       vertices.every(v=>Math.abs(v.x-side*1.7)<.25)&&
       vertices.every(v=>v.y>1.37&&v.y<1.56))result.push(vertices)
  }
  return result
}
function overlaps(part,lo,hi){
  const zs=part.map(v=>v.z)
  return Math.min(...zs)<hi-EPS&&Math.max(...zs)>lo+EPS
}
function cleanCaps(out,yaw){
  for(const color of [0xaca997,0x475046])for(const side of [-1,1]){
    const faces=capTriangles(out,yaw,color,side)
    assert.ok(faces.length,'missing cap')
    for(const centre of [-2.61,2.61])
      if(faces.some(t=>overlaps(t,centre-.64,centre+.64)))return false
    if(side===1&&faces.some(t=>overlaps(t,-.728,.728)))return false
    if(side===-1)assert.ok(faces.some(t=>overlaps(t,-.01,.01)),'notice side should keep centre cap')
    for(const z of [-1.3,1.3])assert.ok(faces.some(t=>overlaps(t,z-.01,z+.01)),'side cap missing')
  }
  return true
}
function has(out,yaw,x,y,z,color){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  const rgb=color===undefined?null:[(color>>16)/255,(color>>8&255)/255,(color&255)/255]
  for(const m of out.meshes)for(let i=0;i<m.data.length;i+=g.stride){
    const d=m.data,xx=c*d[i]-s*d[i+2],zz=s*d[i]+c*d[i+2]
    if(near(xx,x)&&near(d[i+1],y)&&near(zz,z)&&
       (!rgb||rgb.every((q,j)=>near(d[i+8+j],q))))return true
  }
  return false
}
function noticeAttached(out,yaw){
  for(const y of [1.566,2.234])for(const z of [-.441,.441])
    if(!has(out,yaw,-1.775,y,z,0x9a9889))return false
  return true
}
function detachNotice(out,yaw){
  const color=[0x9a/255,0x98/255,0x89/255],c=Math.cos(yaw),s=Math.sin(yaw)
  for(const m of out.meshes)for(let i=0;i<m.data.length;i+=g.stride){
    const d=m.data
    if(color.every((q,j)=>near(d[i+8+j],q))){d[i]+=.08*c;d[i+2]-=.08*s}
  }
}
function noticeFrontSeparated(out,yaw){
  if(!has(out,yaw,-1.636,1.566,-.441,0x9a9889))return false
  for(const y of [1.591,2.209])for(const z of [-.416,.416])
    if(!has(out,yaw,-1.634,y,z))return false
  return true
}
function flattenNotice(out,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw)
  for(const m of out.meshes)for(let i=0;i<m.data.length;i+=g.stride){
    const d=m.data,xx=c*d[i]-s*d[i+2],zz=s*d[i]+c*d[i+2]
    if(near(xx,-1.634)&&[1.591,2.209].some(y=>near(d[i+1],y))&&[-.416,.416].some(z=>near(zz,z))){
      d[i]-=.002*c;d[i+2]+=.002*s
    }
  }
}
function mailFrontSeparated(out,yaw){
  for(const j of [-2,-1,0,1,2])for(const p of [0,1,2])
    for(const z of [j*.294-.1025,j*.294+.1025])
      if(!has(out,yaw,1.524,1.406+p*.233-.011,z,0x222826))return false
  return true
}
function flattenMail(out,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw),rgb=[0x22/255,0x28/255,0x26/255]
  for(const m of out.meshes)for(let i=0;i<m.data.length;i+=g.stride){
    const d=m.data,xx=c*d[i]-s*d[i+2]
    if(near(xx,1.524)&&rgb.every((q,j)=>near(d[i+8+j],q))){d[i]+=.002*c;d[i+2]-=.002*s}
  }
}
let cases=0
for(const depth of [8,9.4,9.6,10.2,12])for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2])
for(const family of [undefined,{family:0,seed:733,livingSide:1}]){
  const after=emit(g,house,depth,yaw,family)
  const metadata={after:after.after}
  for(const key of ['collision','levels','lights','clocks','contacts'])metadata[key]=after.out[key]
  const digest=createHash('sha256').update(JSON.stringify(metadata)).digest('hex')
  assert.equal(digest,baseline[`${depth}/${yaw}/${family?'family':'authored'}`],
    'random stream, collision, levels, lights or contacts changed')
  assert.ok(cleanCaps(after.out,yaw),'cap crosses full door or mailbox width')
  for(const side of [-1,1])for(const color of [0xaca997,0x475046]){
    const mutant=emit(g,house,depth,yaw,family,{side,color})
    assert.ok(!cleanCaps(mutant.out,yaw),'unsplit-cap negative control escaped')
  }
  for(const side of [-1,1]){
    // Both structural walls, both door-frame backs and both unit-label backs
    // use the same measured passage-wall plane x=±1.775.
    assert.ok(has(after.out,yaw,side*1.775,3.04,depth*.5),'wall plane absent')
    for(const door of [-2.61,2.61]){
      for(const z of [door-.64,door+.64])
        assert.ok(has(after.out,yaw,side*1.775,2.215,z,0x453e37),'door frame not touching wall')
      for(const z of [door-.245,door+.245])
        assert.ok(has(after.out,yaw,side*1.775,2.281,z,0x78817b),'unit label backing not touching wall')
      for(const z of [door-.1695,door+.1695]){
        assert.ok(has(after.out,yaw,side*1.576,1.3585,z),'fortune panel front')
      }
      for(const z of [door-.4815,door+.4815])
        assert.ok(has(after.out,yaw,side*1.5775,1.52,z,0x365a54),'fortune nearby raised door panel')
    }
    const h=(x,y,z)=>has(after.out,yaw,side*x,y,side*(depth*.5+z))
    for(const x of [-.524,.524])for(const y of [3.177,3.573])
      assert.ok(h(x,y,1.614),'exterior entry plate')
    for(const x of [-.56,.56])for(const y of [3.09,3.61])
      assert.ok(h(x,y,1.49),'exterior entry backing')
    for(const x of [1.97,2.37])for(const y of [1.731,1.989])
      assert.ok(h(x,y,.491),'exterior number plate missing')
    for(const x of [-1.97,-2.37])for(const y of [1.709,2.011])
      assert.ok(h(x,y,.491),'exterior notice plate missing')
    assert.ok(h(1.935,3.04,.45),'exterior pier support missing')
  }
  assert.ok(noticeAttached(after.out,yaw),'notice backing does not reach wall')
  for(const j of [-2,-1,0,1,2])for(const p of [0,1,2]){
    // Mailbox colors vary; verify the two lower rear corners of every box.
    for(const z of [j*.294-.14,j*.294+.14])
      assert.ok(has(after.out,yaw,1.775,1.36+p*.233-.106,z),'mailbox rear off wall')
  }
  // Notice back touches the wall, while its printed face is 2 mm beyond
  // the actual forward backing face. Mailbox slots use the same separation.
  for(const y of [1.566,2.234])for(const z of [-.441,.441])
    assert.ok(has(after.out,yaw,-1.636,y,z,0x9a9889),'notice front backing')
  assert.ok(noticeFrontSeparated(after.out,yaw),'notice printed face spacing')
  const flattened=emit(g,house,depth,yaw,family).out
  flattenNotice(flattened,yaw)
  assert.ok(!noticeFrontSeparated(flattened,yaw),'coplanar notice negative control escaped')
  for(const j of [-2,-1,0,1,2])for(const p of [0,1,2]){
    for(const z of [j*.294-.14,j*.294+.14])
      assert.ok(has(after.out,yaw,1.526,1.36+p*.233-.106,z),'mail front')
    for(const z of [j*.294-.1025,j*.294+.1025])
      assert.ok(has(after.out,yaw,1.524,1.406+p*.233-.011,z,0x222826),'mail slot face')
  }
  assert.ok(mailFrontSeparated(after.out,yaw),'mail slot spacing')
  const flatMail=emit(g,house,depth,yaw,family).out
  flattenMail(flatMail,yaw)
  assert.ok(!mailFrontSeparated(flatMail,yaw),'coplanar mail negative control escaped')
  const detached=emit(g,house,depth,yaw,family).out
  detachNotice(detached,yaw)
  assert.ok(!noticeAttached(detached,yaw),'detached notice negative control escaped')
  cases++
}
console.log(`corridor real-mesh controls PASS: ${cases} depth/orientation/family cases; both strips and full door/mailbox widths, wall contact, 160 single-strip and 40 detached-notice and 80 coplanar notice/mail mutations; RNG, physics and lights preserved`)
