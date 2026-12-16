// Verify attachment without relying on leaves to hide seams.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {makeWorld} from '../src/world/create-world.js'
import {stride as S,FX,begin,finish,seeded,rand} from '../src/world/geometry.js'
import {leafSprays} from '../src/world/vegetation/leafdetail.js'
const world=makeWorld()
const trees=world.stand, walkable=trees.filter(t=>!t.coarse)
const species=['plane','poplar','pagoda','camphor','willow']
const stats=Object.fromEntries(species.map((name,i)=>[name,walkable.filter(t=>t.kind===i).length]))
assert(Object.values(stats).every(n=>n>1))
assert.equal(new Set(trees.map(t=>t.seed)).size,trees.length,'Reused tree seed')
assert.equal(new Set(trees.map(t=>[t.curve,t.limbs,t.first,t.last,...t.lean].join())).size,trees.length)
assert.equal(walkable.reduce((n,t)=>n+t.shoots,0),world.budSites.length)
const widths=walkable.map(t=>t.limbs)
assert(Math.max(...widths)-Math.min(...widths)>=4)
assert.equal(world.budSites.filter(b=>!species[b[2]]).length,0)
const digest=w=>{
  const hash=createHash('sha256')
  for(const m of w.meshes)hash.update(m.data).update(m.index)
  return hash.update(JSON.stringify([w.stand,w.budSites,w.lights,w.collision,w.levels])).digest('hex')
}
const fingerprint=digest(world)
assert.equal(fingerprint,digest(makeWorld()),'The scene changes on reload')
console.log({trees:trees.length,walkable:walkable.length,stats,fingerprint})
const roots=world.collision.filter(([,y,,,h])=>y===1.2&&h===1.3)
let shells=0,facets=0,unmatched=0,extra=0,thin=0
for(const {data:a,index,detail} of world.meshes){
  if(a[12]!==FX.bark)continue
  const N=a.length/S
  const isShell=i=>a[i*S]===a[i*S+6]&&a[i*S+1]===-a[i*S+7]&&a[i*S+13]>.01
  if(detail){
    thin+=index.length/3
    continue
  }
  const edges=new Map()
  const parent=new Int32Array(N).fill(-1)
  function root(a){
    let t=a
    while(parent[t]!==t)t=parent[t]
    while(a!==t){let b=parent[a];parent[a]=t;a=b}
    return t
  }
  function connect(a,b){
    const id=Math.min(a,b)*N+Math.max(a,b)
    edges.set(id,(edges.get(id)||0)+1)
    if(parent[a]===-1)parent[a]=a
    if(parent[b]===-1)parent[b]=b
    const r=root(a),s=root(b)
    if(r!==s)parent[s]=r
  }
  for(let i=0;i<index.length;i+=3){
    const x=index[i],y=index[i+1],z=index[i+2]
    if(!(isShell(x)&&isShell(y)&&isShell(z)))continue
    facets++
    connect(x,y);connect(y,z);connect(z,x)
  }
  const spans=new Map()
  for(let i=0;i<N;i++)if(parent[i]!==-1){
    const id=root(i), height=a[i*S+1]
    if(!spans.has(id))spans.set(id,[1e4,0])
    const p=spans.get(id)
    p[0]=Math.min(p[0],height)
    p[1]=Math.max(p[1],height)
  }
  for(const [,s] of spans){
    assert(s[0]<0&&s[1]>1.2,'Detached wood '+s)
    shells++
  }
  for(const v of edges.values()){if(v%2)unmatched++;if(v>2)extra++}
}
console.log({shells,facets,openEdges:unmatched,ambiguousEdges:extra,thin,shoots:world.budSites.length})
assert.equal(walkable.length,roots.length)
assert.equal(shells,roots.length)
assert.equal(unmatched,0)
assert.equal(extra,0)
assert(world.budSites.length>1000)

// Follow the same world-space trunk axes used for meshing and reflections.
// The first joint with two outgoing branches is the actual fork after clearance.
const wood=world.rayWood, joints=new Map(), feet=[]
for(let i=0;i<wood.length;i+=10){
  const a=wood.slice(i,i+3), b=wood.slice(i+3,i+6), key=a.join()
  if(!joints.has(key))joints.set(key,[])
  joints.get(key).push({end:b,radius:wood[i+6]})
  if(a[1]<0&&b[1]>0)feet.push(a)
}
assert.equal(feet.length,walkable.length,'Expected a rooted trunk for every tree')
let maxOffset=0,maxSlope=0
const leaning=[]
for(const foot of feet){
  const [x,,z]=foot
  let a=foot,offset,slope
  while(offset===undefined||slope===undefined){
    const next=joints.get(a.join())
    assert(next?.length,`Broken trunk above ${x},${z}`)
    if(next.length>1&&slope===undefined)slope=Math.hypot(a[0]-x,a[2]-z)/a[1]
    // A few trees fork below eye level. Follow the thickest continuation.
    const b=next.reduce((p,q)=>p.radius>=q.radius?p:q).end
    assert(b[1]>a[1],`Non-rising trunk above ${x},${z}`)
    if(offset===undefined&&b[1]>=1.5){
      const t=(1.5-a[1])/(b[1]-a[1])
      offset=Math.hypot(a[0]+t*(b[0]-a[0])-x,a[2]+t*(b[2]-a[2])-z)
    }
    a=b
  }
  maxOffset=Math.max(maxOffset,offset)
  maxSlope=Math.max(maxSlope,slope)
  if(offset>.20||slope>.10)leaning.push({x,z,offsetAt1_5m:offset,forkSlope:slope})
}
console.log({trunks:feet.length,maxOffsetAt1_5m:maxOffset,maxForkSlope:maxSlope})
assert.deepEqual(leaning,[],'Trunks leaning too far from their planting sites')

// Every recorded shoot root must reach the rendered woody skeleton. Bucket
// bark vertices spatially so this remains inexpensive for a whole scene.
const cell=.1, bucket=(x,y,z)=>`${x},${y},${z}`, bark=new Map()
for(const {data:a} of world.meshes){
  if(a[12]!==FX.bark)continue
  for(let i=0;i<a.length;i+=S){
    const p=[a[i],a[i+1],a[i+2]], k=bucket(...p.map(v=>Math.floor(v/cell)))
    if(!bark.has(k))bark.set(k,[])
    bark.get(k).push(p)
  }
}
let maxBudGap=0
for(const [p] of world.budSites){
  const c=p.map(v=>Math.floor(v/cell))
  let nearest=Infinity
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
    for(const q of bark.get(bucket(c[0]+x,c[1]+y,c[2]+z))||[]){
      nearest=Math.min(nearest,Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]))
    }
  }
  maxBudGap=Math.max(maxBudGap,nearest)
  assert(nearest<.015,'Shoot root detached from tree wood')
}
console.log({maxBudGapMm:maxBudGap*1000})

// Check actual folded leaves against the physical axes of an isolated spray.
// Rods are triangular prisms without caps, with alternating endpoint vertices.
const position=(a,i)=>[a[i*S],a[i*S+1],a[i*S+2]]
const minus=(a,b)=>a.map((x,i)=>x-b[i])
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0)
const length=a=>Math.sqrt(dot(a,a))
function distanceToSegment(p,a,b){
  const d=minus(b,a), t=Math.max(0,Math.min(1,dot(minus(p,a),d)/dot(d,d)))
  return length(minus(minus(p,a),d.map(x=>x*t)))
}
function spray(kind,seed){
  begin()
  seeded(seed,()=>leafSprays([4,4,4],[4,0,4],[1,0,0],kind,1))
  const next=rand(),w=finish()
  return {w,next}
}
let leafCount=0,maxAttachment=0,minFold=Infinity
for(let kind=0;kind<species.length;kind++){
  const {w,next}=spray(kind,1234)
  const same=spray(kind,1234), other=spray(kind,1235)
  assert.equal(digest(w),digest(same.w),'Spray seed must reproduce geometry')
  assert.notEqual(digest(w),digest(other.w),'Different seeds must change geometry')
  begin();assert.equal(next,rand(),'Seeded spray must not advance global RNG');finish()
  const segments=[]
  for(const {data:a,index} of w.meshes){
    if(a[12]===FX.foliage)continue
    assert.equal(a.length/S%8,0,'Unexpected stem vertex layout')
    for(let i=0;i<a.length/S;i+=8){
      const endpoint=offset=>[0,1,2].map(axis=>(a[(i+offset)*S+axis]+a[(i+offset+2)*S+axis]+a[(i+offset+4)*S+axis])/3)
      segments.push([endpoint(0),endpoint(1)])
    }
    assert(index.length>0)
  }
  assert.equal(segments.length,12,'Each spray has four three-segment stems')
  for(let i=0;i<segments.length;i+=3){
    assert(length(minus(segments[i][0],[4,4,4]))<.00002,'Stem detached from shoot')
    for(let j=0;j<2;j++)assert(length(minus(segments[i+j][1],segments[i+j+1][0]))<.00002,'Broken stem')
  }
  for(const {data:a,index} of w.meshes){
    if(a[12]!==FX.foliage)continue
    const vertices=kind===0?9:7, triangles=kind===0?8:6
    assert.equal(a.length/S%vertices,0,'Incomplete leaf')
    assert.equal(index.length/3,a.length/S/vertices*triangles,'Missing leaf facets')
    for(let i=0;i<a.length/S;i+=vertices){
      const base=position(a,i), ridge=position(a,i+1), tip=position(a,i+2)
      const d=Math.min(...segments.map(([p,q])=>distanceToSegment(base,p,q)))
      maxAttachment=Math.max(maxAttachment,d)
      assert(d<.00003,'Leaf detached from stem')
      assert.equal(a[i*S+7],1,'Leaf root UV')
      assert.equal(a[(i+2)*S+7],0,'Leaf tip UV')
      assert.equal(a[i*S+14],kind,'Leaf species')
      const bend=distanceToSegment(ridge,base,tip)
      minFold=Math.min(minFold,bend)
      assert(bend>.0001,'Leaf midrib should be folded')
      leafCount++
    }
    for(let i=0;i<index.length;i+=3){
      const [p,q,r]=[index[i],index[i+1],index[i+2]]
      assert(Math.floor(p/vertices)===Math.floor(q/vertices)&&Math.floor(p/vertices)===Math.floor(r/vertices),'Leaf topology crosses leaf boundaries')
      const u=minus(position(a,q),position(a,p)),v=minus(position(a,r),position(a,p))
      assert(length([u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]])>1e-8,'Degenerate leaf triangle')
    }
  }
}
assert(leafCount>200)
console.log({foldedLeaves:leafCount,maxAttachmentErrorMm:maxAttachment*1000,minFoldMm:minFold*1000})
