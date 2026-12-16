import * as T from 'three'
import {stride, M, FX} from '../geometry.js'

// Each spray is attached to a woody shoot. The cap bounds both generation
// cost and GPU work; cells are small enough for distance culling by the caller.
const CELL=12, MAX_SPRAYS=3250
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
function hash(n){n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return (n^(n>>>16))>>>0}
function random(seed){return ()=>{seed=hash(seed+0x9e3779b9);return seed/4294967296}}
function basis(n){const a=Math.abs(n.y)<.9?V(0,1,0):V(1,0,0);return a.cross(n).normalize()}

/** Generate optional high-quality, unbaked foliage in world coordinates.
 * Pass the result of makeWorld(); input meshes are read but never modified.
 * The caller owns and disposes the returned geometries.
 */
export function fineLeaves(world){
  const candidates=[]
  for(const [[x,y,z],axis,kind] of world.budSites){
    const n=V(...axis).normalize()
    const key=hash((Math.round(x*1000)*73856093)^(Math.round(y*1000)*19349663)^(Math.round(z*1000)*83492791))
    const r=random(key), alley=Math.abs(x)<=13&&z>=-60&&z<=46
    candidates.push({x,y,z,n,key,kind,rank:-Math.log(Math.max(r(),1e-9))/(alley?5:1)})
  }
  candidates.sort((a,b)=>a.rank-b.rank||a.key-b.key)
  const chunks=new Map()
  function chunk(x,z){
    const key=Math.floor(x/CELL)+','+Math.floor(z/CELL)
    if(!chunks.has(key))chunks.set(key,{v:[],ix:[]})
    return chunks.get(key)
  }
  function vertex(ch,p,n,u,v,col,fx,wind=1){
    ch.v.push(p.x,p.y,p.z,n.x,n.y,n.z,u,v,...col,M.plain,fx,wind,0,0)
  }
  function twig(ch,a,b,r,col,startW=0,endW=.73){
    const axis=b.clone().sub(a).normalize(),u=basis(axis),v=axis.clone().cross(u).normalize(),start=ch.v.length/stride
    for(let i=0;i<3;i++){
      const ang=i*Math.PI*2/3, norm=u.clone().multiplyScalar(Math.cos(ang)).addScaledVector(v,Math.sin(ang))
      vertex(ch,a.clone().addScaledVector(norm,r),norm,0,0,col,FX.leaf,startW)
      vertex(ch,b.clone().addScaledVector(norm,r*.35),norm,1,1,col,FX.leaf,endW)
    }
    for(let i=0;i<3;i++){const p=start+i*2,q=start+((i+1)%3)*2;ch.ix.push(p,q,p+1,q,q+1,p+1)}
  }
  function leaf(ch,base,dir,norm,len,width,col,wind){
    const side=norm.clone().cross(dir).normalize(),mid=base.clone().addScaledVector(dir,len*.52).addScaledVector(norm,len*.045)
    const p=[base,base.clone().addScaledVector(dir,len*.45).addScaledVector(side,width),base.clone().addScaledVector(dir,len),base.clone().addScaledVector(dir,len*.45).addScaledVector(side,-width),mid]
    const k=ch.v.length/stride
    for(let i=0;i<5;i++)vertex(ch,p[i],norm,i===1?0:i===3?1:.5,i===0?0:i===2?1: .5,col,FX.leaf,wind)
    ch.ix.push(k,k+1,k+4,k+1,k+2,k+4,k+2,k+3,k+4,k+3,k,k+4)
  }
  for(const c of candidates.slice(0,MAX_SPRAYS)){
    const r=random(c.key^0xa281fb39), n=c.n, tangent=basis(n), bit=n.clone().cross(tangent).normalize()
    const angle=r()*Math.PI*2, direction=tangent.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bit,Math.sin(angle)).addScaledVector(n,.18).normalize()
    const side=n.clone().cross(direction).normalize(), start=V(c.x,c.y,c.z)
    const len=.22+r()*.19, end=start.clone().addScaledVector(direction,len)
    const ch=chunk(c.x,c.z), wood=[.32,.30,.20]
    twig(ch,start,end,.006,wood)
    for(const sign of [-1,1]){
      const f=.47+r()*.16, fork=start.clone().lerp(end,f), dir=direction.clone().multiplyScalar(.72).addScaledVector(side,sign*(.65+r()*.25)).normalize(), tip=fork.clone().addScaledVector(dir,len*.55)
      twig(ch,fork,tip,.0038,wood,f*.73,1.)
      for(let j=0;j<6;j++){
        const s=(j+.6)/6, base=fork.clone().lerp(tip,s), orient=dir.clone().multiplyScalar(.48).addScaledVector(side,(j%2?1:-1)*(.7+r()*.3)).addScaledVector(n,(r()-.5)*.3).normalize()
        const normal=n.clone().addScaledVector(side,(r()-.5)*.5).addScaledVector(dir,(r()-.5)*.3).normalize()
        const shade=.88+r()*.24
        const palette=[[.40,.61,.32],[.56,.697,.417],[.43,.586,.284],[.304,.50,.266],[.538,.691,.274]][c.kind]
        const col=palette.map(t=>t*shade)
        const len=(.065+r()*.065)*[1,.94,.63,.903,1.43][c.kind]
        const width=len*(.216+r()*.133)*[1,1.16,.765,.82,.25][c.kind]
        if(c.kind===4)orient.addScaledVector(V(0,-1,0),1.37).normalize()
        leaf(ch,base,orient,normal,len,width,col,f*.73*(1-s)+s)
      }
    }
  }
  return [...chunks.values()].map(({v,ix})=>{
    const g=new T.BufferGeometry(), buf=new T.InterleavedBuffer(new Float32Array(v),stride)
    for(const [name,size,offset] of [['position',3,0],['normal',3,3],['uv',2,6],['tint',3,8],['params',3,11],['corner',2,14]])g.setAttribute(name,new T.InterleavedBufferAttribute(buf,size,offset))
    g.setAttribute('aVisibility',new T.BufferAttribute(new Uint8Array(v.length/stride).fill(255),1,true))
    g.setIndex(new T.BufferAttribute((v.length/stride>65535?Uint32Array:Uint16Array).from(ix),1))
    g.computeBoundingSphere()
    // Account for the maximum shader wind displacement when frustum culling.
    g.boundingSphere.radius+=.2
    return g
  })
}
