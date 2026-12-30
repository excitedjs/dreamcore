import * as T from 'three'

const STRIDE = 16
const ATTRIBUTES = [['position',3,0],['normal',3,3],['uv',2,6],['tint',3,8],['params',3,11],['corner',2,14]]
// Limits include fallback pages awaiting refinement.
const LIMITS = [
  {bytes:12*1024*1024, pages:80, uploads:2, error:80},
  {bytes:24*1024*1024, pages:120, uploads:3, error:60},
  {bytes:48*1024*1024, pages:160, uploads:4, error:42},
  {bytes:80*1024*1024, pages:200, uploads:6, error:30}
]

// Foliage batches are emitted as complete, contiguous bladeLeaf primitives.
// Group leaves in modest blocks; never split an individual folded leaf.
function foliageFeatures(mesh) {
  const {data,index}=mesh, result=[]
  let at=0
  while (at<index.length) {
    const start=at, box=new T.Box3()
    for (let leaf=0;leaf<32 && at<index.length;leaf++) {
      const first=index[at], p=first*STRIDE
      if (data[p+12]!==21) return null
      // A new leaf starts when the first vertex of a triangle has not
      // appeared in the preceding leaf. Supports both folded-leaf layouts.
      let end=at+3, max=Math.max(index[at],index[at+1],index[at+2])
      while(end<index.length && index[end]<=max) {
        max=Math.max(max,index[end],index[end+1],index[end+2]); end+=3
      }
      const vertices=max-first+1, triangles=(end-at)/3, kind=data[p+14]
      if (!(kind===0 ? vertices===9 && triangles===8 :
        (vertices===5 && triangles===4 || vertices===7 && triangles===6))) return null
      for(let i=at;i<end;i++) if(index[i]<first || index[i]>max) return null
      for(let v=first;v<=max;v++) {
        const o=v*STRIDE
        box.expandByPoint(new T.Vector3(data[o],data[o+1],data[o+2]))
      }
      at=end
    }
    result.push({start,end:at,box,center:box.getCenter(new T.Vector3())})
  }
  return result
}

// Weld exact positions with a numeric hash, then join indexed triangles. This
// keeps separately indexed box faces together without allocating vertex strings.
function features(mesh) {
  const {data,index}=mesh, count=data.length/STRIDE
  if (count && data[12]===21) {
    const fast=foliageFeatures(mesh)
    if (fast) return fast
  }
  const parent=Int32Array.from({length:count},(_,i)=>i), used=new Uint8Array(count)
  const next=new Int32Array(count).fill(-1), buckets=new Map()
  const bits=new Uint32Array(data.buffer,data.byteOffset,data.length)
  const root=i=>{ while(parent[i]!==i) { parent[i]=parent[parent[i]]; i=parent[i] } return i }
  const join=(a,b)=>{ a=root(a); b=root(b); if(a!==b) parent[a]=b }
  for (let t=0;t<index.length;t+=3) {
    for(let k=0;k<3;k++) {
      const v=index[t+k]
      if (used[v]) continue
      used[v]=1
      const p=v*STRIDE, x=data[p], y=data[p+1], z=data[p+2]
      // Normalize signed zero, which compares equal as a position.
      const bx=x===0?0:bits[p], by=y===0?0:bits[p+1], bz=z===0?0:bits[p+2]
      const hash=(Math.imul(bx,73856093)^Math.imul(by,19349663)^Math.imul(bz,83492791))>>>0
      let other=buckets.get(hash) ?? -1
      while(other!==-1) {
        const q=other*STRIDE
        if(data[q]===x && data[q+1]===y && data[q+2]===z) { join(v,other); break }
        other=next[other]
      }
      next[v]=buckets.get(hash) ?? -1; buckets.set(hash,v)
    }
    join(index[t],index[t+1]); join(index[t],index[t+2])
  }
  const groups=new Map()
  for(let t=0;t<index.length;t+=3) {
    const id=root(index[t])
    let item=groups.get(id)
    if(!item) { item={triangles:[],box:new T.Box3()}; groups.set(id,item) }
    item.triangles.push(t)
    for(let k=0;k<3;k++) {
      const p=index[t+k]*STRIDE
      item.box.expandByPoint(new T.Vector3(data[p],data[p+1],data[p+2]))
    }
  }
  return [...groups.values()].map(item=>({...item,center:item.box.getCenter(new T.Vector3())}))
}

function eachIndex(items, index, fn) {
  for(const item of items) {
    if(item.triangles) for(const t of item.triangles) { fn(index[t]); fn(index[t+1]); fn(index[t+2]) }
    else for(let i=item.start;i<item.end;i++) fn(index[i])
  }
}

function makeNode(mesh, visibility, items, marks, depth=0) {
  const box=new T.Box3()
  for (const item of items) box.union(item.box)
  const size=box.getSize(new T.Vector3()), center=box.getCenter(new T.Vector3())
  const node={mesh,visibility,items,box,center,depth,error:Math.max(size.x,size.y,size.z)*0.18,children:null,object:null,bytes:0,last:0}
  // Group by the longest spatial axis, keeping each complete feature together.
  if (items.length>8 && depth<5 && Math.max(size.x,size.y,size.z)>3) {
    const axis=size.x>=size.y && size.x>=size.z?'x':size.y>=size.z?'y':'z'
    items.sort((a,b)=>a.center[axis]-b.center[axis])
    const middle=items.length>>1
    node.children=[makeNode(mesh,visibility,items.slice(0,middle),marks,depth+1),makeNode(mesh,visibility,items.slice(middle),marks,depth+1)]
  }
  const selected=node.children ? items.filter((_,i)=>i%2===0) : items
  let vertices=0, indices=0
  const generation=++marks.generation
  eachIndex(selected,mesh.index,v=>{ indices++; if(marks.values[v]!==generation) { marks.values[v]=generation; vertices++ } })
  node.vertexCount=vertices; node.indexCount=indices
  node.estimatedBytes=vertices*65+indices*(vertices>65535?4:2)
  return node
}

// Prepare the expensive connected-feature hierarchy in the town worker.
// Only serialize bounds and contiguous index runs. Thousands of temporary
// vectors, triangle lists and Three.js objects can die in the worker.
export function prepareBlockMesh(mesh,transfers){
  if(!mesh.detail){
    const box=new T.Box3(),v=new T.Vector3()
    for(let k=0;k<mesh.data.length;k+=STRIDE)box.expandByPoint(v.fromArray(mesh.data,k))
    const sphere=box.getBoundingSphere(new T.Sphere())
    mesh.sphere=[...sphere.center.toArray(),sphere.radius]
    return
  }
  const items=features(mesh)
  if(!items.length)return
  const root=makeNode(mesh,null,items,{values:new Uint32Array(mesh.data.length/STRIDE),generation:0})
  const size=node=>node.indexCount+(node.children?size(node.children[0])+size(node.children[1]):0)
  const runs=mesh.runs=new mesh.index.constructor(size(root))
  transfers.push(runs.buffer)
  let next=0
  function pack(node){
    const {box,children,items,vertexCount}=node,start=next
    const selected=children?items.filter((_,i)=>i%2===0):items
    eachIndex(selected,mesh.index,v=>{runs[next++]=v})
    return {lo:box.min.toArray(),hi:box.max.toArray(),start,end:next,vertexCount,
      children:children?children.map(pack):null}
  }
  mesh.tree=pack(root)
}

function unpackTree(mesh,visibility,{lo,hi,start,end,vertexCount,children}){
  const box=new T.Box3(new T.Vector3(...lo),new T.Vector3(...hi)),indexCount=end-start
  const error=Math.max(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])*.18
  return {mesh,visibility,box,center:box.getCenter(new T.Vector3()),error,vertexCount,indexCount,
    run:[{start,end}],children:children?.map(c=>unpackTree(mesh,visibility,c)),
    estimatedBytes:vertexCount*65+indexCount*(vertexCount>65535?4:2),object:null,bytes:0,last:0}
}

function createPage(node, material) {
  // Internal nodes are coarse, complete-feature proxies; leaves contain all features.
  // Evenly sample sorted features, so the proxy is distributed through the region.
  const items=node.run??(node.children ? node.items.filter((_,i)=>i%2===0) : node.items)
  const {data,index}=node.mesh, map=new Map()
  const v=new Float32Array(node.vertexCount*STRIDE), ao=new Uint8Array(node.vertexCount)
  if(!node.visibility)ao.fill(255)
  const ix=node.vertexCount>65535?new Uint32Array(node.indexCount):new Uint16Array(node.indexCount)
  let offset=0
  eachIndex(items,node.mesh.runs??index,source=>{
    let target=map.get(source)
    if (target===undefined) {
      target=map.size; map.set(source,target)
      v.set(data.subarray(source*STRIDE,(source+1)*STRIDE),target*STRIDE)
      if(node.visibility)ao[target]=node.visibility[source]
    }
    ix[offset++]=target
  })
  const geometry=new T.BufferGeometry(), buffer=new T.InterleavedBuffer(v,STRIDE)
  for (const [name,size,offset] of ATTRIBUTES) geometry.setAttribute(name,new T.InterleavedBufferAttribute(buffer,size,offset))
  geometry.setAttribute('aVisibility',new T.BufferAttribute(ao,1,true))
  geometry.setIndex(new T.BufferAttribute(ix,1))
  geometry.boundingBox=node.box.clone()
  if(node.mesh.offset)geometry.boundingBox.translate(new T.Vector3().fromArray(node.mesh.offset).negate())
  geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new T.Sphere())
  const object=new T.Mesh(geometry,material)
  object.matrixAutoUpdate=false
  if(node.mesh.offset){
    object.matrix.makeTranslation(...node.mesh.offset)
    object.matrixWorldNeedsUpdate=true
  }
  object.visible=false
  return {object,bytes:v.byteLength+ix.byteLength+ao.byteLength}
}

export class GeometryPages {
  constructor(scene, material) {
    this.scene=scene; this.material=material; this.sources=[]; this.roots=[]; this.resident=new Set()
    this.stats={pages:0,visible:0,bytes:0,uploads:0,evictions:0,requested:0}
    this.frame=0; this.built=false; this.shadowCameras=[]; this.selectionCamera=null
  }
  add(mesh, visibility) {
    if (this.built) throw Error('Cannot add geometry after build')
    if (!mesh.detail || !(mesh.data instanceof Float32Array) || mesh.data.length%STRIDE || mesh.index.length%3) throw Error('Expected indexed detail geometry')
    const count=mesh.data.length/STRIDE
    if (!(visibility instanceof Uint8Array) || visibility.length!==count) throw Error('Expected one visibility byte per vertex')
    for (const i of mesh.index) if (i>=count) throw Error('Index outside geometry')
    this.sources.push({mesh,visibility})
  }
  build() {
    if (this.built) throw Error('Geometry pages already built')
    for (const {mesh,visibility} of this.sources) {
      const items=features(mesh)
      if (items.length) this.roots.push(makeNode(mesh,visibility,items,{values:new Uint32Array(mesh.data.length/STRIDE),generation:0}))
    }
    this.built=true
  }
  // Retained blocks keep their resident GPU pages. Bounds belong to the
  // selection camera's frame, while vertex buffers stay in local metres.
  moveBlocks(offsets){
    const delta=new T.Vector3()
    const move=node=>{
      node.box.translate(delta)
      node.center.add(delta)
      if(node.object){
        node.object.matrix.makeTranslation(...node.mesh.offset)
        node.object.matrixWorldNeedsUpdate=true
      }
      if(node.children)node.children.forEach(move)
    }
    const keep=mesh=>offsets.has(mesh)
    for(const node of this.resident)if(!keep(node.mesh))this.evict(node)
    this.roots=this.roots.filter(({mesh})=>keep(mesh))
    for(const mesh of offsets.keys()){
      if(!mesh.offset&&mesh.tree){
        this.roots.push(unpackTree(mesh,null,mesh.tree))
        delete mesh.tree
        mesh.offset=[0,0,0]
      }
    }
    for(const root of this.roots){
      const mesh=root.mesh,next=offsets.get(mesh)
      delta.fromArray(next).sub(new T.Vector3().fromArray(mesh.offset))
      mesh.offset=next
      move(root)
    }
  }
  // Include shadow-camera frusta so offscreen casters can stay resident.
  setShadowCameras(cameras=[]) { this.shadowCameras=cameras }
  evict(node) {
    if (!node.object) return
    this.scene.remove(node.object); node.object.geometry.dispose(); node.object=null
    this.resident.delete(node); this.stats.bytes-=node.bytes; node.bytes=0; this.stats.evictions++
  }
  // Drops all GPU pages. CPU data remains available for lazy context restoration.
  reset() { for (const node of [...this.resident]) this.evict(node); this.stats.pages=0; this.stats.visible=0 }
  dispose() { this.reset(); this.roots=[]; this.sources=[]; this.built=false }
  // Offline warm-up only: an update with no uploads means no further page can
  // currently be admitted. Returns false if the 128-update limit is reached.
  settle(camera, viewportHeight, quality=1) {
    for(let i=0;i<128;i++) {
      this.update(camera,viewportHeight,quality)
      if(this.stats.uploads===0) return true
    }
    return false
  }
  // Temporarily omit detail for a base-only pass; update restores visibility.
  hide() {
    for(const node of this.resident) node.object.visible=false
    this.stats.visible=0
  }
  update(camera, viewportHeight, quality=1) {
    if (!this.built) throw Error('Call build before update')
    const limits=LIMITS[Math.max(0,Math.min(3,Math.floor(quality)))], stats=this.stats
    this.frame++; stats.uploads=0; stats.evictions=0; stats.requested=0; stats.visible=0
    for (const node of this.resident) node.object.visible=false
    // Reconstruct the camera's standard optical projection without per-frame
    // TAA offsets. Preserve genuinely custom projections instead of replacing them.
    let projection=camera.projectionMatrix
    if(camera.isPerspectiveCamera) {
      if(!this.selectionCamera) this.selectionCamera=camera.clone(false)
      this.selectionCamera.copy(camera,false)
      this.selectionCamera.updateProjectionMatrix()
      const base=this.selectionCamera.projectionMatrix, a=projection.elements, b=base.elements
      if(Math.abs(a[8]-b[8])<0.002 && Math.abs(a[9]-b[9])<0.002 &&
        a.every((value,i)=>i===8 || i===9 || Math.abs(value-b[i])<1e-10)) projection=base
    }
    const matrix=new T.Matrix4().multiplyMatrices(projection,camera.matrixWorldInverse)
    const frusta=[new T.Frustum().setFromProjectionMatrix(matrix), ...this.shadowCameras.map(c =>
      new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)))]
    const intersects=box=>frusta.some(frustum=>frustum.intersectsBox(box))
    const position=new T.Vector3().setFromMatrixPosition(camera.matrixWorld)
    const scale=viewportHeight*Math.abs(camera.projectionMatrix.elements[5])*0.5
    // Reserve room for temporary parents and child uploads during refinement.
    // A cut is chosen before any geometry is allocated, with nearby roots and
    // refinements taking priority. Full-budget single pages remain admissible.
    const pageBudget=Math.max(1,Math.floor(limits.pages*0.75)), byteBudget=Math.floor(limits.bytes*0.75)
    // Bounds and camera position are fixed for this update; the same nodes are
    // compared many times as the cut is refined and when pages are evicted.
    const distances=new Map()
    const distance=node=>{
      let value=distances.get(node)
      if(value===undefined) { value=node.box.distanceToPoint(position); distances.set(node,value) }
      return value
    }
    const projected=node=>camera.isOrthographicCamera?node.error*scale:node.error*scale/Math.max(0.1,distance(node))
    const roots=this.roots.filter(node=>intersects(node.box)).sort((a,b)=>distance(a)-distance(b))
    const selected=new Set(), branches=new Map()
    let planBytes=0
    for(const root of roots) {
      if(selected.size>=Math.floor(limits.pages*0.5) || planBytes+root.estimatedBytes>limits.bytes*0.5) continue
      selected.add(root); planBytes+=root.estimatedBytes
    }
    // One best refinement at a time: far roots cannot consume all page slots
    // before nearby visible detail has a chance to subdivide.
    while(true) {
      let best=null, bestChildren=null, bestBytes=0, bestDistance=Infinity, bestProjected=-Infinity
      for(const node of selected) {
        if(!node.children) continue
        const projection=projected(node)
        if(!(projection>limits.error)) continue
        const d=distance(node)
        if(d>bestDistance || d===bestDistance && projection<=bestProjected) continue
        const children=node.children.filter(child=>intersects(child.box))
        const bytes=children.reduce((sum,child)=>sum+child.estimatedBytes,0)
        if(!children.length || selected.size-1+children.length>pageBudget || planBytes-node.estimatedBytes+bytes>byteBudget) continue
        best=node; bestChildren=children; bestBytes=bytes; bestDistance=d; bestProjected=projection
      }
      if(!best) break
      selected.delete(best); for(const child of bestChildren) selected.add(child)
      planBytes+=bestBytes-best.estimatedBytes; branches.set(best,bestChildren)
    }
    // Use any space left after nearby refinement for additional distant roots.
    for(const root of roots) {
      if(selected.has(root)||branches.has(root)) continue
      if(selected.size>=pageBudget || planBytes+root.estimatedBytes>byteBudget) continue
      selected.add(root); planBytes+=root.estimatedBytes
    }
    // A very large single page may use the full budget, if it fits at all.
    if(!selected.size) {
      const root=roots.find(node=>node.estimatedBytes<=limits.bytes)
      if(root) selected.add(root)
    }
    const activeRoots=roots.filter(root=>selected.has(root)||branches.has(root))
    const covered=node=>{
      const children=branches.get(node)
      return !!node.object || !!children && children.every(covered)
    }
    const requests=[], visible=new Set()
    const resolve=node=>{
      const children=branches.get(node)
      if(children && children.every(covered)) {
        for(const child of children) resolve(child)
      } else if(node.object) {
        visible.add(node)
        if(children) for(const child of children) if(!covered(child)) requests.push(child)
      } else requests.push(node)
    }
    for(const root of activeRoots) resolve(root)
    stats.requested=requests.length
    const protectedPages=new Set()
    const protect=node=>{
      const children=branches.get(node)
      if(node.object && !(children && children.every(covered))) protectedPages.add(node)
      if(children) for(const child of children) protect(child)
    }
    for(const root of activeRoots) protect(root)
    // First enforce a quality drop, including visible pages if necessary.
    // Other unselected or superseded pages are cheapest to evict.
    const priority=node=>visible.has(node)?3:protectedPages.has(node)?2:selected.has(node)||branches.has(node)?1:0
    const victims=()=>[...this.resident].sort((a,b)=>priority(a)-priority(b) || distance(b)-distance(a) || a.last-b.last)
    if(stats.bytes>limits.bytes || this.resident.size>limits.pages) {
      const candidates=victims()
      while((stats.bytes>limits.bytes || this.resident.size>limits.pages) && candidates.length) this.evict(candidates.shift())
    }
    for(const node of requests) {
      if(node.object || stats.uploads>=limits.uploads || node.estimatedBytes>limits.bytes) continue
      // Never construct a page until it has room. Protect displayed fallbacks.
      if(stats.bytes+node.estimatedBytes>limits.bytes || this.resident.size>=limits.pages) {
        const candidates=victims().filter(n=>!protectedPages.has(n))
        while((stats.bytes+node.estimatedBytes>limits.bytes || this.resident.size>=limits.pages) && candidates.length) this.evict(candidates.shift())
      }
      if(stats.bytes+node.estimatedBytes>limits.bytes || this.resident.size>=limits.pages) continue
      const page=createPage(node,this.material)
      node.object=page.object; node.bytes=page.bytes; node.last=this.frame
      this.scene.add(node.object); this.resident.add(node); protectedPages.add(node); stats.bytes+=node.bytes; stats.uploads++
    }
    // Re-evaluate after uploads, so completed child groups replace their parent atomically.
    visible.clear()
    for(const root of activeRoots) resolve(root)
    for(const node of visible) if(node.object) { node.object.visible=true; node.last=this.frame; stats.visible++ }

    stats.pages=this.resident.size
  }
}
