// Verify attachment without relying on leaves to hide seams.
import assert from 'node:assert/strict'
import {makeWorld} from '../src/world.js'
import {stride as S,FX} from '../src/geometry.js'
import {fineLeaves} from '../src/leafdetail.js'
const world=makeWorld()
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
