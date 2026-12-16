import assert from 'node:assert/strict'
import {makeWorld} from '../src/world/create-world.js'
import {FX,M,stride} from '../src/world/geometry.js'

// Inspect upward wet masonry, excluding the quays and the water. A slab may
// cross several navigation stations, but no individual triangle may do so.
const bank=3.52
for(const seed of [731,1998,0xffffffff]){
  const {meshes,levels}=makeWorld([{type:'canal',x:58,z:0,seed}])
  for(const [centre,half] of [[-28,1.478],[6.4,2.035]]){
    const stations=levels.filter(p=>p[2]===centre)
    const rotations=new Set(),coping=new Set()
    let area=0
    for(const {data:d,index} of meshes)for(let i=0;i<index.length;i+=3){
      const a=index[i]*stride
      if(d[a+11]!==M.stone||d[a+12]!==FX.wet||d[a+4]<.91)continue
      const points=[a,index[i+1]*stride,index[i+2]*stride]
      const mid=k=>points.reduce((sum,p)=>sum+d[p+k],0)/3
      const x=mid(0),z=mid(2)
      if(Math.abs(x-58)>=bank||Math.abs(z-centre)>half)continue
      const curb=Math.abs(z-centre)>half-.217
      const section=stations.find(p=>Math.abs(x-p[0])<=p[4]+.000003)
      assert(section,'No walkable surface below a bridge triangle')
      const [cx,y,,,radius,,,rise]=section
      for(const p of points){
        assert(Math.abs(d[p]-cx)<=radius+.00001,'Triangle crosses a change of slope')
        const height=y+rise*(d[p]-cx)/(2*radius)+(curb?.102:0)
        assert(Math.abs(d[p+1]-height)<.00001,'Bridge surface diverges from walking height')
      }
      if(curb){
        coping.add([d[a+6],d[a+7]].join())
        continue
      }
      const [,b,c]=points
      const dx=d[b]-d[a],dz=d[b+2]-d[a+2]
      area+=(dz*(d[c]-d[a])-dx*(d[c+2]-d[a+2]))/2
      // Compare the grain direction relative to world space, independent
      // of triangulation or texture translation.
      const angle=Math.atan2(d[b+7]-d[a+7],d[b+6]-d[a+6])-Math.atan2(dz,dx)
      rotations.add(Math.round(Math.cos(angle)*100)+','+Math.round(Math.sin(angle)*100))
    }
    const coverage=area/(4*bank*(half-.217))
    assert(coverage>.93&&coverage<.993,'Expected narrow open joints between slabs')
    assert(rotations.size>24&&coping.size>24,'Stone texture repeats across the deck or coping')
  }
}
console.log('Both decks match their walking slopes and have varied paving and coping')
