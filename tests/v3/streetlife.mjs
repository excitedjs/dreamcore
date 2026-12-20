import assert from 'node:assert/strict'
import {begin,finish,M,FX} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {compoundsInBounds} from '../../src/world/v3/zoning.js'
import {roadRibbonsInBounds,roadAt,finishedHeightAt} from '../../src/world/v3/roads.js'
import {valleyAxisV} from '../../src/world/v3/watershed.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {emitUrbanStreetlife} from '../../src/world/v3/streetlife.js'

function fixture(seed){
  const root=world(seed),survey=createSurvey(seed,root),plan=townPlan(root,0,0)
  const main=plan.streets.find(s=>s.v===120)
  const cross=plan.crossings.find(c=>(c.from===120||c.to===120)&&c.u===survey.home.seatU)
  assert.ok(cross,`seed ${seed} needs an interior junction`)
  const u=cross.u,v=valleyAxisV(root,0,u)+120
  const rib=roadRibbonsInBounds(root,u-25,u+25,v-20,v+20).ribbons.find(r=>r.id==='trunk/ew/0')
  assert.ok(rib)
  rib.juncs=rib.juncs.filter(j=>Math.abs(j.u-u)<.01)
  assert.ok(rib.juncs.length)
  const bounds={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
  const emit=(compounds=[],duplicate=false,box=bounds)=>{
    begin();emitUrbanStreetlife(survey,box,[{...rib,juncs:duplicate?[...rib.juncs,...rib.juncs]:rib.juncs}],true,compounds);return finish()
  }
  const surveyPos=(x,z)=>survey.frame.pointToSurvey(toQ(x),toQ(z)).map(fromQ)
  return {root,survey,main,cross,u,v,emit,surveyPos}
}
function signals(built){return built.lights.filter(l=>l[3]===.42&&l[4]===1)}
function paintTriangles(built,f){
  const result=[]
  for(const m of built.meshes)for(let t=0;t<m.index.length;t+=3){
    const a=m.index[t]*16,b=m.index[t+1]*16,c=m.index[t+2]*16,d=m.data
    if(d[a+11]!==M.paint||Math.abs(d[a+8]-212/255)>1e-5||Math.abs(d[a+9]-208/255)>1e-5)continue
    const [u,v]=f.surveyPos((d[a]+d[b]+d[c])/3,(d[a+2]+d[b+2]+d[c+2])/3)
    result.push([u,v])
  }
  return result
}
for(const seed of [42,731,2025]){
  const f=fixture(seed), built=f.emit(), lights=signals(built)
  assert.equal(lights.length,4,`seed ${seed}: two two-sided signals`)
  assert.equal(signals(f.emit([],true)).length,4,`seed ${seed}: duplicate junctions created extra signals`)
  const nearby=compoundsInBounds(f.root,f.u-70,f.u+70,f.v-70,f.v+70)
  assert.equal(signals(f.emit(nearby)).length,4,`seed ${seed}: real junction must retain both signals`)
  const trees=built.collision.filter(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5&&Math.abs(c[5]-.21)<1e-5)
  assert.ok(trees.length>=2,`seed ${seed}: main street has no trees`)
  for(const tree of trees){
    const [u,v]=f.surveyPos(tree[0],tree[2]), rd=roadAt(f.root,u,v)
    assert.ok(u>=f.main.lo-.5&&u<=f.main.hi+.5,`seed ${seed}: tree outside planned main street`)
    assert.ok(rd.dist>=rd.halfW+.74,`seed ${seed}: tree on a carriageway`)
  }
  const tiles=new Map()
  for(const [idx,side] of [[0,-1],[2,1]]){
    const a=lights[idx],b=lights[idx+1]
    for(const light of [a,b]){
      const lens=built.meshes.some(m=>{
        const d=m.data
        for(let p=0;p<d.length;p+=16){
          if(d[p+12]===FX.lamp&&d[p+13]>3&&Math.hypot(d[p]-light[0],d[p+1]-light[1],d[p+2]-light[2])<.4)return true
        }
        return false
      })
      assert.ok(lens,`seed ${seed}: light has no visible green lens`)
    }
    const [u,v]=f.surveyPos((a[0]+b[0])/2,(a[2]+b[2])/2)
    assert.ok(side*(u-f.u)>3,`seed ${seed}: missing opposite approach`)
    const [du,dv]=f.survey.frame.vecToSurvey(a[0]-b[0],a[2]-b[2])
    assert.ok(Math.abs(du)>.62&&Math.abs(dv)<.1,`seed ${seed}: signal faces are not oriented along traffic`)
    const post=built.collision.find(c=>Math.abs(c[3]-.22)<1e-5&&Math.abs(c[4]-1.5)<1e-5&&Math.hypot(c[0]-(a[0]+b[0])/2,c[2]-(a[2]+b[2])/2)<3)
    assert.ok(post,`seed ${seed}: signal must have a supported post`)
    const [ti,tj]=f.survey.frame.tileOfDisplay(toQ(post[0]),toQ(post[2]))
    tiles.set(`${ti},${tj}`,[ti,tj])
    const [pu,pv]=f.surveyPos(post[0],post[2])
    assert.ok(roadAt(f.root,pu,pv).dist>=roadAt(f.root,pu,pv).halfW+.74,`seed ${seed}: post on carriageway`)
    assert.ok(Math.abs((post[1]-1.5)-(finishedHeightAt(f.root,pu,pv)-.06))<.03,`seed ${seed}: floating post`)
    const grounded=built.meshes.some(m=>{
      const d=m.data,ground=finishedHeightAt(f.root,pu,pv)
      for(let p=0;p<d.length;p+=16){
        if(d[p+11]===M.stone&&Math.hypot(d[p]-post[0],d[p+2]-post[2])<.4&&d[p+1]<ground+.3)return true
      }
      return false
    })
    assert.ok(grounded,`seed ${seed}: missing signal plinth`)
  }
  const coords=arr=>arr.map(a=>[a[0],a[1],a[2]].map(x=>Math.round(x*1000)).join(',')).sort()
  const streamed=[]
  for(const [i,j] of tiles.values()){
    const box=f.survey.frame.tileBoundsDisplay(i,j)
    for(const l of signals(f.emit([],false,box)))streamed.push([l[0]+fromQ(box.cx),l[1],l[2]+fromQ(box.cz)])
  }
  assert.deepEqual(coords(streamed),coords(lights),`seed ${seed}: signal placement changed across tiles`)
  const paint=paintTriangles(built,f)
  for(const side of [-1,1])assert.ok(paint.filter(([u,v])=>Math.abs(u-(f.u+side*5.5))<1.8&&Math.abs(v-f.v)<4.2).length>=40,`seed ${seed}: missing main crossing`)
  const nsSide=f.cross.from===120?1:-1
  assert.ok(paint.filter(([u,v])=>Math.abs(u-f.u)<2.8&&Math.abs(v-(f.v+nsSide*7.35))<1.4).length>=20,`seed ${seed}: missing cross-street stripes`)
  // A court slab without a gate must not reserve a fictitious entrance.
  const [signalU,signalV]=f.surveyPos(built.collision.find(c=>Math.abs(c[3]-.22)<1e-5&&Math.abs(c[4]-1.5)<1e-5)[0],built.collision.find(c=>Math.abs(c[3]-.22)<1e-5&&Math.abs(c[4]-1.5)<1e-5)[2])
  for(const [faceU,faceV] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const gate={su:signalU-faceU*14.2,sv:signalV-faceV*14.2,w:20,d:20,faceU,faceV,court:{gate:false}}
    assert.deepEqual(signals(f.emit([gate])),lights,`seed ${seed}: fictitious court gate blocked a signal`)
    const actual=signals(f.emit([{...gate,court:{gate:true}}]))
    assert.notDeepEqual(actual,lights,`seed ${seed}: facing ${faceU},${faceV} gate did not reserve its approach`)
  }
}
console.log('v3 streetlife signals, gates and crossings PASS')
