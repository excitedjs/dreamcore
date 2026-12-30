import assert from 'node:assert/strict'
import {begin,finish,rod,M} from '../../src/world/geometry.js'
import {v3TrafficLight,v3TrafficLightProxy} from '../../src/world/v3/streetlife.js'
import {emitStreetNamePlate,STREET_NAMES} from '../../src/world/v3/street-names.js'
// Original, intersecting crossarm is a negative control for both sign faces.
const originalIntersectingArm=()=>rod([0,4.82,0],[2.85,4.82,0],.068,0x484e4a,M.iron,6,.056)
const emit=fn=>{begin();fn();return finish()}
const tris=w=>w.meshes.reduce((n,m)=>n+m.index.length/3,0)
function eachTriangle(w,fn){for(const m of w.meshes)for(let i=0;i<m.index.length;i+=3){
  const v=[0,1,2].map(k=>Array.from(m.data.subarray(m.index[i+k]*16,m.index[i+k]*16+16)))
  fn(v)
}}
const normalTriangle=([a,b,c])=>{
 const cross=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);return Math.abs(cross)>1e-10
}
// Clip each metal triangle to the half-space in front of the glyph face.
function clipFront(v,side,zFace){
 const out=[]
 for(let i=0;i<v.length;i++){
  const a=v[i],b=v[(i+1)%v.length],da=side*a[2]-zFace,db=side*b[2]-zFace
  if(da>=0)out.push(a)
  if((da>=0)!==(db>=0)){
   const t=da/(da-db);out.push(a.map((x,k)=>x+t*(b[k]-x)))
  }
 }
 return out
}
// The separating-axis test is exact for the convex clipped polygons here.
function overlaps2D(a,b){
 for(const poly of [a,b])for(let i=0;i<poly.length;i++){
  const p=poly[i],q=poly[(i+1)%poly.length],nx=-(q[1]-p[1]),ny=q[0]-p[0]
  if(nx*nx+ny*ny<1e-16)continue
  const ap=a.map(v=>v[0]*nx+v[1]*ny),bp=b.map(v=>v[0]*nx+v[1]*ny)
  if(Math.max(...ap)<Math.min(...bp)-1e-9||Math.max(...bp)<Math.min(...ap)-1e-9)return false
 }
 return true
}
function metal(w){
 const result=[]
 eachTriangle(w,v=>{
   const p=v[0],isPost=Math.abs(p[8]-0x48/255)<1e-5&&Math.abs(p[9]-0x4e/255)<1e-5&&Math.abs(p[10]-0x4a/255)<1e-5
   if(isPost&&normalTriangle(v))result.push(v)
 });return result
}
function blocked(w,name){
 const plate=emit(()=>emitStreetNamePlate(name)),objects=metal(w),result={front:0,back:0,samples:0}
 eachTriangle(plate,v=>{
   const p=v[0],white=Math.abs(p[8]-0xe7/255)<1e-5&&Math.abs(p[9]-0xe3/255)<1e-5&&Math.abs(p[10]-0xd2/255)<1e-5
   if(!white||!normalTriangle(v))return
   const side=Math.sign(p[2]);result.samples++
   if(objects.some(t=>{const poly=clipFront(t,side,side*p[2]+1e-4);return poly.length>=3&&normalTriangle(poly)&&overlaps2D(poly,v)}))result[side>0?'front':'back']++
 })
 return result
}
const originalArm=emit(originalIntersectingArm),full=emit(v3TrafficLight)
assert.deepEqual(full.collision,[[0,1.5,0,.22,1.5,.22,1,0]])
assert.deepEqual(full.levels,[]);assert.deepEqual(full.clocks,[])
assert.deepEqual(full.lights,[[2.55,4.06,-.32,.42,1],[2.55,4.06,.32,.42,1],[2.23,4.7,0,.42,1],[2.8699999999999997,4.7,0,.42,1]])
assert.equal(tris(full),1644,'full signal triangle budget')
const proxy=emit(v3TrafficLightProxy)
assert.equal(tris(proxy),12,'proxy geometry budget');assert.deepEqual(proxy.collision,[]);assert.deepEqual(proxy.lights,[])
for(const [which,model] of [['full',full],['proxy',proxy]]){
 const tip=[]
 for(const m of model.meshes)for(let i=0;i<m.data.length;i+=16)
   if(Math.abs(m.data[i]-2.85)<.001&&Math.abs(m.data[i+2])<.08&&Math.abs(m.data[i+1]-5.12)<.08)tip.push(m.data[i+1])
 assert.ok(tip.length>=3,`${which} arm tip must match y=5.12`)
 assert.ok(Math.min(...tip)<5.12&&Math.max(...tip)>5.12,`${which} tip must surround arm axis`)
}
// The generic unpaged/unnamed blade uses an actual two-headed arrow, with
// both outward-facing sides fully covered by every named plate's blue backing.
const arrows=[]
eachTriangle(full,t=>{
 if(t.every(v=>Math.abs(v[8]-0xe6/255)<1e-5&&Math.abs(v[9]-0xe1/255)<1e-5&&
   Math.abs(v[10]-0xd3/255)<1e-5&&v[0]>.80&&v[0]<1.56&&
   v[1]>4.75&&v[1]<4.89&&Math.abs(Math.abs(v[2])-.028)<1e-5))arrows.push(t)
})
assert.equal(arrows.length,8,'four arrow triangles per face')
for(const side of [-1,1]){
 const face=arrows.filter(t=>Math.sign(t[0][2])===side)
 assert.equal(face.length,4)
 assert.ok(face.every(t=>t.every(v=>v[5]*side>.999)),'outward winding')
 const xs=face.flat().map(v=>v[0])
 assert.ok(Math.abs(Math.min(...xs)-.81)<1e-5&&Math.abs(Math.max(...xs)-1.55)<1e-5,'opposing symmetric arrow points')
 for(const name of STREET_NAMES){
  const blue=[]
  eachTriangle(emit(()=>emitStreetNamePlate(name)),t=>{
   if(t.every(v=>Math.sign(v[2])===side&&Math.abs(v[8]-0x27/255)<1e-5&&
     Math.abs(v[9]-0x4d/255)<1e-5&&Math.abs(v[10]-0x84/255)<1e-5))blue.push(t)
  })
  assert.equal(blue.length,2,`${name} blue backing`)
  const vertices=blue.flat(),minX=Math.min(...vertices.map(v=>v[0])),maxX=Math.max(...vertices.map(v=>v[0]))
  const minY=Math.min(...vertices.map(v=>v[1])),maxY=Math.max(...vertices.map(v=>v[1]))
  const depth=Math.abs(vertices[0][2])-Math.abs(face[0][0][2])
  assert.ok(depth>.005&&depth<.007,`${name} backing depth separation`)
  // Cover the complete projected arrow for either horizontal or vertical
  // viewing angle through 80 degrees from the plate normal.
  const shift=depth*Math.tan(80*Math.PI/180)
  for(const v of face.flat())assert.ok(v[0]-shift>minX&&v[0]+shift<maxX&&
    v[1]-shift>minY&&v[1]+shift<maxY,`${name} oblique cover`)
 }
}
// Intersect the *emitted* beam triangles with x=hangerX, then with z=0.
// This checks the actual four-sided tapered cross-section, not its bounds.
const beam=[]
for(const t of metal(full)){
 const xs=t.map(v=>v[0]),ys=t.map(v=>v[1])
 if(Math.min(...xs)<.001&&Math.max(...xs)>2.84&&Math.min(...ys)>5.04)beam.push(t)
}
function beamVerticalSection(x){
 const result=[]
 for(const t of beam){
  const points=[]
  for(let i=0;i<3;i++){
   const a=t[i],q=t[(i+1)%3],dx=q[0]-a[0]
   if(Math.abs(dx)<1e-9)continue
   const k=(x-a[0])/dx
   if(k>=0&&k<=1)points.push(a.map((v,j)=>v+k*(q[j]-v)))
  }
  if(points.length<2)continue
  const [a,q]=points,dz=q[2]-a[2]
  if(Math.abs(dz)<1e-9){if(Math.abs(a[2])<1e-8)result.push(a[1],q[1]);continue}
  const k=-a[2]/dz
  if(k>=-1e-6&&k<=1.000001)result.push(a[1]+k*(q[1]-a[1]))
 }
 assert.ok(result.length>=2,`beam section missing at x=${x}`)
 return [Math.min(...result),Math.max(...result)]
}
const vertices=[]
for(const m of full.meshes)for(let p=0;p<m.data.length;p+=16)vertices.push(Array.from(m.data.subarray(p,p+16)))
// Extract the generated blue blade, rather than assuming its top height.
const bladeVertices=vertices.filter(v=>
  Math.abs(v[8]-0x27/255)<1e-5&&Math.abs(v[9]-0x4d/255)<1e-5&&
  Math.abs(v[10]-0x84/255)<1e-5&&Math.abs(v[11]-M.paint)<1e-5&&
  v[0]>.59&&v[0]<1.77&&Math.abs(v[2])<.021)
assert.ok(bladeVertices.length>=8,'generated sign blade missing')
const bladeTop=Math.max(...bladeVertices.map(v=>v[1]))
for(const x of [.82,1.54]){
 const [beamBottom,beamTop]=beamVerticalSection(x)
 const hanger=vertices.filter(v=>
   Math.abs(Math.abs(v[0]-x)-.024)<.001&&Math.abs(v[2])<.001&&
   v[1]>4.97&&v[1]<5.09&&Math.abs(v[8]-0x48/255)<1e-5&&
   Math.abs(v[9]-0x4e/255)<1e-5&&Math.abs(v[10]-0x4a/255)<1e-5)
 assert.ok(hanger.length>=4,`hanger at ${x} missing`)
 const hangerBottom=Math.min(...hanger.map(v=>v[1])),hangerTop=Math.max(...hanger.map(v=>v[1]))
 assert.ok(hangerBottom<bladeTop&&hangerTop>bladeTop,'hanger must cross generated blade top')
 assert.ok(hangerTop>beamBottom&&hangerBottom<beamTop,'hanger must enter actual beam section')
}
const [beamBottom,beamTop]=beamVerticalSection(.001)
assert.ok(beamBottom<5.11&&beamTop>5.11,'beam section must overlap post cap at y=5.11')
assert.ok(vertices.some(v=>Math.abs(v[0]-2.55)<.05&&Math.abs(v[1]-4.93)<.001&&Math.abs(v[2])<.05),'drop strap must enter housing below its y=4.94 top')
let oldBlocked=0
for(const name of STREET_NAMES){
 const before=blocked(originalArm,name),after=blocked(full,name);oldBlocked+=before.front+before.back
 assert.ok(before.front>0&&before.back>0,`${name}: negative control must block both faces`)
 assert.ok(before.samples>0&&after.samples===before.samples)
 assert.equal(after.front,0,`${name} front occluded`);assert.equal(after.back,0,`${name} back occluded`)
 console.log(name,`old ${before.front}/${before.back}; new ${after.front}/${after.back}; glyph samples ${after.samples}`)
}
assert.ok(oldBlocked>0,'regression check must detect the original arm')
console.log(`Signal: full ${tris(full)} triangles, proxy ${tris(proxy)}; all eight plates clear front/back; attachments and metadata verified`)
