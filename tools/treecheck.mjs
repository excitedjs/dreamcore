// Verify attachment without relying on leaves to hide seams.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {makeWorld} from '../src/world/create-world.js'
import {stride as S,FX} from '../src/world/geometry.js'
import {fineLeaves} from '../src/world/vegetation/leafdetail.js'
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
assert(world.budSites.length>7000)
const key=p=>p.map(f=>Math.floor(f*10)).join()
const buds=new Map()
for(const [b] of world.budSites){
  const k=key(b)
  if(!buds.has(k))buds.set(k,[])
  buds.get(k).push(b)
}
let count=0,worst=0,missing=0
for(const geo of fineLeaves(world)){
  const a=geo.attributes.position
  for(let i=0;i<a.count;i+=78){
    const p=[0,0,0]
    for(let j=0;j<3;j++){
      p[0]+=a.getX(i+j*2)/3;p[1]+=a.getY(i+j*2)/3;p[2]+=a.getZ(i+j*2)/3
    }
    const near=buds.get(key(p))||world.budSites.map(k=>k[0])
    const d=Math.min(...near.map(q=>Math.hypot(...q.map((v,k)=>v-p[k]))))
    if(d>.00002)missing++
    worst=Math.max(d,worst);count++
  }
  geo.dispose()
}
console.log({leafSprays:count,missing,maxJunctionErrorMm:worst*1000})
assert.equal(missing,0)
assert(count>0)
// Every near leaf fan starts at the middle of its first row. Check the
// geometric attachment even when its alpha-tested tip is seen edge-on.
let fans=0
for(const {data:a} of world.meshes){
  if(a[11]!==-3||a[12]!==FX.leaf)continue
  for(let i=0;i<a.length;i+=S){
    const u=a[i+6],v=a[i+7],species=a[i+13]
    if(v<.989||Math.abs(u-.5)>.02)continue
    const p=[a[i],a[i+1],a[i+2]]
    const near=buds.get(key(p))
    const matches=q=>Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2])<.00002
    if(!near?.some(matches)&&!world.budSites.some(([q,,kind])=>kind===species&&matches(q)))throw Error('Floating foliage at '+p)
    fans++
  }
}
assert.equal(fans,world.budSites.length*3)
console.log({anchoredFans:fans})
