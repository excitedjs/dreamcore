import assert from 'node:assert/strict'
import {begin,finish,seeded,M,FX,stride} from '../src/world/geometry.js'
import {repair,bed} from '../src/world/districts/outside.js'
import {makeWorld} from '../src/world/create-world.js'
import {neighborhood} from '../src/world/neighborhood.js'

// A repaired yard used to switch from earth to a polygon of pale stone
// with an unrelated wetness model. Check actual surface attributes at the
// joints as well as the relation between visible depressions and footsteps.
for(const seed of [0,731,980716,0xffffffff])for(const market of [false,true]){
  const wear={market,holes:[],free:()=>1}
  begin()
  seeded(seed,()=>{
    repair(-5,0,0,4,0,false,wear)
    repair(0,5,0,4,0,false,wear)
  })
  const samples=new Map()
  let area=0,deepest=0,peak=0
  for(const {data:d,index} of finish().meshes)for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride,b=index[i+1]*stride,c=index[i+2]*stride
    for(const k of [a,b,c]){
      const x=d[k],y=d[k+1],z=d[k+2],weight=d[k+14]
      assert.equal(d[k+11],M.soil)
      assert.equal(d[k+12],FX.earth)
      assert.equal(d[k+13],0)
      assert(weight>=0&&weight<=1)
      if(x===0||Math.abs(x)===5||z===0||z===4)assert.equal(weight,0)
      const key=[x,z].join(),value=[y,...d.subarray(k+6,k+11),weight]
      if(samples.has(key))assert.deepEqual(value,samples.get(key),'Discontinuous wear along a shared edge')
      else samples.set(key,value)
      deepest=Math.min(deepest,y)
      peak=Math.max(peak,weight)
    }
    const sum=k=>(d[a+k]+d[b+k]+d[c+k])/3
    const projected=((d[b+2]-d[a+2])*(d[c]-d[a])-(d[b]-d[a])*(d[c+2]-d[a+2]))/2
    assert(projected>0)
    area+=projected
    assert(Math.abs(bed(wear.holes,sum(0),sum(2),0)-sum(1))<.00001)
  }
  assert(Math.abs(area-40)<.0001&&peak>.6)
  assert(market?deepest<-.03:deepest===0)
}

const outside=neighborhood.find(p=>p.type==='outside')
const {meshes,surfaces:[height]}=makeWorld([outside],neighborhood)
// Project the rendered approach onto an 8 cm grid. Keep the top of each
// layer so a buried brick does not count as paving, or vice versa.
const step=.08,nx=144,nz=77,x0=-5.72,z0=38.11
const bricks=new Float32Array(nx*nz).fill(-Infinity)
const earth=new Float32Array(nx*nz).fill(-Infinity)
let oldPlane=0
for(const {data:d,index} of meshes)for(let i=0;i<index.length;i+=3){
  const a=index[i]*stride,fx=d[a+12]
  if(fx!==FX.paver&&fx!==FX.earth)continue
  const b=index[i+1]*stride,c=index[i+2]*stride
  const x=d[a],z=d[a+2],bx=d[b]-x,bz=d[b+2]-z,cx=d[c]-x,cz=d[c+2]-z
  const area=bz*cx-bx*cz
  if(area<=0)continue // Skirts share vertices with the upper face.
  const left=Math.max(0,Math.ceil((Math.min(x,d[b],d[c])-x0)/step))
  const right=Math.min(nx-1,Math.floor((Math.max(x,d[b],d[c])-x0)/step))
  const back=Math.max(0,Math.ceil((Math.min(z,d[b+2],d[c+2])-z0)/step))
  const front=Math.min(nz-1,Math.floor((Math.max(z,d[b+2],d[c+2])-z0)/step))
  if(right<left||front<back)continue
  const layer=fx===FX.paver?bricks:earth
  const flat=fx===FX.earth&&d[a+1]===0&&d[b+1]===0&&d[c+1]===0
  for(let j=back;j<=front;j++)for(let k=left;k<=right;k++){
    const dx=x0+k*step-x,dz=z0+j*step-z
    const u=(dz*cx-dx*cz)/area,v=(dx*bz-dz*bx)/area
    if(u<0||v<0||u+v>1)continue
    const h=d[a+1]*(1-u-v)+d[b+1]*u+d[c+1]*v
    const at=j*nx+k
    layer[at]=Math.max(layer[at],h)
    if(flat)oldPlane++
  }
}

const paved=[0,0,0],feet=new Float32Array(nx*nz)
let bare=0,low=0
for(let j=0;j<nz;j++)for(let k=0;k<nx;k++){
  const x=x0+k*step,z=z0+j*step,i=j*nx+k,y=height(x,z)
  const top=Math.max(bricks[i],earth[i])
  assert(Number.isFinite(y)&&y>=-.078&&y<=.02,'Invalid gate walking height')
  // A foot can bridge a chipped corner or a narrow joint above the bedding.
  assert(Math.abs(y-top)<.045,'Gate walking height diverges from the visible surface')
  if(k)assert(Math.abs(y-feet[i-1])<.065,'Abrupt step across the gate')
  if(j)assert(Math.abs(y-feet[i-nx])<.065,'Abrupt step along the gate approach')
  feet[i]=y
  if(bricks[i]>earth[i])paved[Math.floor(k*3/nx)]++
  else bare++
  if(Math.hypot(x+.3,z-42.85)<.8)low=Math.min(low,Math.max(y,top))
}
const coverage=paved.map(n=>3*n/(nx*nz))
console.log('Visible gate brick fractions, west to east',coverage.map(p=>p.toFixed(3)))
const [west,middle,east]=coverage
assert(coverage.every(f=>f>.58)&&middle>.73,'Too little visible brickwork across the gate approach')
assert(middle>Math.max(west,east)+.035,'Foot traffic should expose more bricks in the centre than on either verge')
assert(bare>nx*nz*.1,'Gate paving has too little exposed soil')
assert(oldPlane<nx*nz*.1,'Original flat yard still overlaps the gate approach')
assert(low<-.035,'Missing shallow depression at the gate')
console.log('Continuous yard repairs, south gate paving and walking heights passed')
