// Geographic, spec-derived comparison of older open mixed-use blocks and
// gated residential courts. Physical floor areas use emitted section layouts;
// zoning tags or nominal pad area alone cannot establish density or an L wing.
import assert from 'node:assert/strict'
import {loadSurvey,componentShapes} from '../../tools/town-survey.mjs'
import {openBlockLayouts} from '../../src/world/v3/programs/open-block.js'

const api=await loadSurvey(), seeds=[0,1,2,3,42,731,1998,2025,5435,12345]
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
const polygonArea=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0]},0))/2
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
function clip(subject,clipper){
  let p=subject
  for(let k=0;k<clipper.length&&p.length;k++){
    const a=clipper[k],b=clipper[(k+1)%clipper.length],out=[]
    for(let i=0;i<p.length;i++){
      const x=p[i],y=p[(i+1)%p.length],dx=cross(a,b,x),dy=cross(a,b,y)
      if(dx>=-1e-9)out.push(x)
      if((dx<0&&dy>0)||(dx>0&&dy<0)){const t=dx/(dx-dy);out.push([x[0]+t*(y[0]-x[0]),x[1]+t*(y[1]-x[1])])}
    }
    p=out
  }
  return p
}
// Exact union for the small number of convex shop sections in one pad.
function unionArea(polys){
  assert.ok(polys.length<=12,'unexpected section count for exact inclusion/exclusion')
  let sum=0
  for(let mask=1;mask<(1<<polys.length);mask++){
    let p=null,bits=0
    for(let i=0;i<polys.length;i++)if(mask&(1<<i)){p=p?clip(p,polys[i]):polys[i];bits++;if(p.length<3)break}
    if(p?.length>=3)sum+=(bits%2?1:-1)*polygonArea(p)
  }
  return sum
}
function localRect(c,x,z,w,d,yaw=0){
  const cs=Math.cos(yaw),sn=Math.sin(yaw),fu=c.faceU??0,fv=c.faceV??1
  return [[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([a,b])=>{
    const px=x+cs*a+sn*b,pz=z-sn*a+cs*b
    return [c.su+fv*px+fu*pz,c.sv-fu*px+fv*pz]
  })
}
function distancePointSegment(p,a,b){
  const x=b[0]-a[0],y=b[1]-a[1],den=x*x+y*y,t=den?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/den)):0
  return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y)
}
function polygonDistance(a,b){
  if(polygonArea(clip(a,b))>1e-8)return 0
  let best=Infinity
  for(const [p,q] of [[a,b],[b,a]])for(const v of p)for(let j=0;j<q.length;j++)best=Math.min(best,distancePointSegment(v,q[j],q[(j+1)%q.length]))
  return best
}
function nearestSpacing(members){
  if(members.length<2)return null
  return mean(members.map((a,i)=>{
    let best=Infinity
    for(let j=0;j<members.length;j++)if(j!==i)for(const p of a)for(const q of members[j])best=Math.min(best,polygonDistance(p,q))
    return best
  }))
}
// Cross-check our geometric primitives: an overlap, an edge and a gap.
const a=localRect({su:0,sv:0},0,0,2,2),b=localRect({su:0,sv:0},1,0,2,2),c=localRect({su:0,sv:0},4,0,2,2)
assert.ok(Math.abs(unionArea([a,b])-6)<1e-8)
assert.ok(Math.abs(polygonDistance(a,c)-2)<1e-8)

let openLand=0,openFloor=0,courtLand=0,courtFloor=0,openBlocks=0,courts=0,corners=0
let south=0,estateCount=0
const openSpacings=[],courtSpacings=[],seedMetrics=[]
for(const seed of seeds){
  const root=api.seed.world(seed),home=api.county.countyPlan(root,0,0)
  const compounds=api.zoning.compoundsInBounds(root,home.seatU-400,home.seatU+400,home.seatV-400,home.seatV+400).filter(x=>x.id.startsWith(home.id+'/'))
  const groups=new Map(),courtGroups=new Map()
  for(const p of compounds){
    if(p.kind==='estate'){
      assert.ok(!p.openBlock&&!p.corner,`residential-only estate tagged for retail: ${p.id}`)
      estateCount++
      if(p.faceV*(p.livingSide??1)>=Math.SQRT1_2)south++
      if(p.court){const g=courtGroups.get(p.court.id)??[];g.push(p);courtGroups.set(p.court.id,g)}
    }
    if(p.openBlock){
      assert.equal(p.kind,'commerce',`open mixed-use building is not commerce: ${p.id}`)
      assert.ok(!p.court&&Number.isInteger(p.openBlock.floors)&&p.openBlock.floors>=4&&p.openBlock.floors<=6)
      const g=groups.get(p.openBlock.id)??[];g.push(p);groups.set(p.openBlock.id,g)
    }else assert.ok(!p.corner,`corner without an open block: ${p.id}`)
  }
  let seedCorners=0
  for(const group of groups.values()){
    assert.ok(group.length>=2,'open block does not form a group')
    assert.equal(new Set(group.map(p=>p.openBlock.floors)).size,1,'inconsistent block heights')
    const members=[];openBlocks++
    for(const p of group){
      const spec=api.spec.buildCompoundSpec(p),layouts=api.commerce.commerceShopLayouts(p,spec).layouts
      const uppers=openBlockLayouts(p,spec,layouts),ground=componentShapes(api,p).map(s=>s.points)
      assert.ok(layouts.length>0&&uppers.length===layouts.length,'upper section missing from real storefront layout')
      assert.ok(layouts.every(x=>x.sh.levels===1),'ground shops must not independently add upper floors')
      assert.ok(uppers.every(x=>x.floors===p.openBlock.floors&&x.upperFloors===x.floors-1),'upper floor metadata mismatch')
      if(p.corner){
        corners++;seedCorners++
        assert.ok([1,-1].includes(p.corner.side))
        const wing=layouts.filter(l=>l.cornerWing),main=layouts.filter(l=>!l.cornerWing)
        assert.equal(wing.length,1,'corner has no unique physical perpendicular return')
        assert.ok(main.length>0&&Math.abs(Math.abs(wing[0].syaw-main[0].syaw)-Math.PI/2)<1e-8,'corner wing is not perpendicular')
        assert.equal(ground.length,layouts.length+1,'corner must have exactly one rear stockroom')
        const rear=api.commerce.rearBuildings(p),annex=ground.at(-1)
        const expected=localRect(p,rear.x,-5.2,rear.width,4.6,Math.PI)
        const pad=localRect(p,0,0,p.w,p.d),area=polygonArea(expected)
        assert.ok(area>0&&Math.abs(polygonArea(annex)-area)<1e-5&&
          Math.abs(polygonArea(clip(annex,expected))-area)<1e-5,'corner stockroom footprint differs from actual layout')
        assert.ok(Math.abs(polygonArea(clip(annex,pad))-area)<1e-5,'corner stockroom extends beyond pad')
        for(const shop of ground.slice(0,-1))
          assert.ok(polygonArea(clip(annex,shop))<.01,'corner stockroom overlaps its L-shaped shops')
      }
      const upperPolys=uppers.map(x=>localRect(p,x.sx+Math.sin(x.syaw)*x.cz,x.sz+Math.cos(x.syaw)*x.cz,x.w,x.d,x.syaw))
      openLand+=p.w*p.d
      openFloor+=unionArea(ground)+unionArea(upperPolys)*(p.openBlock.floors-1)
      members.push(ground)
    }
    const d=nearestSpacing(members);if(d!==null)openSpacings.push(d)
  }
  for(const group of courtGroups.values()){
    if(group.length<2)continue
    courts++;assert.equal(group.filter(p=>p.court.gate).length,1,'court must have one shared gate')
    const members=[]
    for(const p of group){
      const spec=api.spec.buildCompoundSpec(p),shapes=componentShapes(api,p).map(s=>s.points),slab=shapes[0]
      courtLand+=p.w*p.d;courtFloor+=polygonArea(slab)*spec.building.levels+unionArea(shapes.slice(1))
      members.push([slab])
    }
    const d=nearestSpacing(members);if(d!==null)courtSpacings.push(d)
  }
  seedMetrics.push({seed,openGroups:groups.size,courtGroups:courtGroups.size,corners:seedCorners})
}
assert.ok(openBlocks>=seeds.length&&courts>=seeds.length,'missing open or gated multi-building districts')
assert.ok(corners>=seeds.length,'too few actual L-shaped buildings across corpus')
const openFAR=openFloor/openLand,courtFAR=courtFloor/courtLand,openGap=mean(openSpacings),courtGap=mean(courtSpacings)
console.log(JSON.stringify({seeds:seedMetrics,openBlocks,courts,corners,south,estateCount,openFAR,courtFAR,openGap,courtGap}))
assert.ok(estateCount>0&&south/estateCount>=.8,`south-facing residential facades ${south}/${estateCount}`)
assert.ok(openFAR>courtFAR,`open FAR ${openFAR.toFixed(2)} must exceed gated FAR ${courtFAR.toFixed(2)}`)
assert.ok(openGap<courtGap,`open spacing ${openGap.toFixed(2)}m must be tighter than gated ${courtGap.toFixed(2)}m`)
console.log(`v3 residential blocks PASS — open FAR ${openFAR.toFixed(2)} vs gated ${courtFAR.toFixed(2)}, nearest gaps ${openGap.toFixed(2)}m vs ${courtGap.toFixed(2)}m`)
