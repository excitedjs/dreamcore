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

function fixture(seed,seat=true){
  const root=world(seed),survey=createSurvey(seed,root),plan=townPlan(root,0,0)
  const main=plan.streets.find(s=>s.v===120)
  const cross=plan.crossings.find(c=>(c.from===120||c.to===120)&&(seat?c.u===survey.home.seatU:c.u>main.lo+25&&c.u<main.hi-25&&c.u!==survey.home.seatU))
  assert.ok(cross,`seed ${seed} needs an interior junction`)
  const u=cross.u,v=valleyAxisV(root,0,u)+120
  const rib=roadRibbonsInBounds(root,u-25,u+25,v-20,v+20).ribbons.find(r=>r.id==='trunk/ew/0')
  assert.ok(rib)
  rib.juncs=rib.juncs.filter(j=>Math.abs(j.u-u)<.01)
  assert.ok(rib.juncs.length)
  const bounds={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
  const emit=(compounds=[],duplicate=false,box=bounds,full=true)=>{
    begin();emitUrbanStreetlife(survey,box,[{...rib,juncs:duplicate?[...rib.juncs,...rib.juncs]:rib.juncs}],full,compounds);return finish()
  }
  const surveyPos=(x,z)=>survey.frame.pointToSurvey(toQ(x),toQ(z)).map(fromQ)
  return {root,survey,main,cross,u,v,emit,surveyPos}
}
function paintRects(built,f,box={cx:0,cz:0}){
  const rects=[]
  for(const m of built.meshes)for(let t=0;t+5<m.index.length;t+=3){
    const ids=Array.from(m.index.slice(t,t+6)), d=m.data, unique=[...new Set(ids)]
    if(unique.length!==4||ids.some(id=>{
      const p=id*16
      return d[p+11]!==M.paint||Math.abs(d[p+8]-212/255)>1e-5||Math.abs(d[p+9]-208/255)>1e-5||Math.abs(d[p+10]-187/255)>1e-5
    }))continue
    const avg=axis=>unique.reduce((n,id)=>n+d[id*16+axis],0)/4
    const [u,v]=f.surveyPos(avg(0)+fromQ(box.cx),avg(2)+fromQ(box.cz))
    rects.push([u,v,avg(1)])
    t+=3
  }
  return rects
}
function proxySignalTriangles(built){
  let count=0
  for(const m of built.meshes)for(let t=0;t<m.index.length;t+=3){
    const p=m.index[t]*16,d=m.data
    if(d[p+11]===M.iron&&Math.abs(d[p+8]-72/255)<1e-5&&Math.abs(d[p+9]-78/255)<1e-5&&Math.abs(d[p+10]-74/255)<1e-5)count++
  }
  return count
}
function proxySignalVertices(built){
  const points=[]
  for(const m of built.meshes){
    const d=m.data
    for(let p=0;p<d.length;p+=16){
      if(d[p+11]===M.iron&&Math.abs(d[p+8]-72/255)<1e-5&&Math.abs(d[p+9]-78/255)<1e-5&&Math.abs(d[p+10]-74/255)<1e-5)points.push([d[p],d[p+1],d[p+2]])
    }
  }
  return points
}
function signals(built){return built.lights.filter(l=>l[3]===.42&&l[4]===1)}
function paintTriangles(built,f){
  const result=[]
  for(const m of built.meshes)for(let t=0;t<m.index.length;t+=3){
    const a=m.index[t]*16,b=m.index[t+1]*16,c=m.index[t+2]*16,d=m.data
    if(d[a+11]!==M.paint||Math.abs(d[a+8]-212/255)>1e-5||Math.abs(d[a+9]-208/255)>1e-5||Math.abs(d[a+10]-187/255)>1e-5)continue
    const [u,v]=f.surveyPos((d[a]+d[b]+d[c])/3,(d[a+2]+d[b+2]+d[c+2])/3)
    result.push([u,v])
  }
  return result
}
let peakIntersection=0,peakOrdinary=0
for(const [seed,seat] of [[42,true],[731,true],[2025,true],[42,false]]){
  const f=fixture(seed,seat), built=f.emit(), lights=signals(built)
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
  const tiles=new Map(), postChecks=[]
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
    postChecks.push({post,a,b})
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
  const proxy=f.emit([],false,undefined,false), nearRects=paintRects(built,f), farRects=paintRects(proxy,f)
  assert.equal(proxy.collision.length,0,`seed ${seed}: proxy signal added collision`)
  assert.equal(proxy.lights.length,0,`seed ${seed}: proxy signal added lights`)
  assert.equal(proxySignalTriangles(proxy),24,`seed ${seed}: missing signal post or arm silhouette`)
  const signalVertices=proxySignalVertices(proxy)
  for(const {post,a,b} of postChecks){
    const base=post[1]-1.5, near=(p,x,y,z,r)=>Math.hypot(p[0]-x,p[1]-y,p[2]-z)<r
    assert.ok(signalVertices.some(p=>near(p,post[0],base-.06,post[2],.2)),`seed ${seed}: proxy pole not grounded at full signal`)
    assert.ok(signalVertices.some(p=>near(p,post[0],base+5.11,post[2],.2)),`seed ${seed}: proxy pole does not reach full height`)
    const lx=(a[0]+b[0])/2,lz=(a[2]+b[2])/2
    const tipX=post[0]+(lx-post[0])*2.85/2.55,tipZ=post[2]+(lz-post[2])*2.85/2.55
    assert.ok(signalVertices.some(p=>near(p,tipX,base+4.82,tipZ,.2)),`seed ${seed}: proxy arm does not reach full signal`)
  }
  assert.ok(farRects.length>=30,`seed ${seed}: missing proxy crossings or centerline`)
  assert.ok(farRects.some(([u,v])=>Math.abs(u-f.u)>8&&Math.abs(v-(valleyAxisV(f.root,0,u)+120))<.2),`seed ${seed}: missing proxy centerline`)
  for(const r of farRects)assert.ok(nearRects.some(n=>Math.hypot(n[0]-r[0],n[1]-r[1])<.008&&Math.abs(n[2]-r[2])<.003),`seed ${seed}: proxy paint ${r} is not aligned; nearest ${nearRects.map(n=>[Math.hypot(n[0]-r[0],n[1]-r[1]),Math.abs(n[2]-r[2]),...n]).sort((a,b)=>a[0]-b[0]).slice(0,2)}`)
  let intersectionTiles=0,ordinaryTiles=0
  const [crossX,crossZ]=f.survey.frame.pointToDisplay(toQ(f.u),toQ(f.v))
  // Deliberately bisect both a pedestrian stripe and a longitudinal stripe.
  // Each far quad must own its three near pieces on the same side of the cut.
  for(const [u,v] of [farRects.find(([u])=>Math.abs(u-f.u)<2.8),farRects.find(([u])=>Math.abs(u-f.u)>8)]){
    const [x,z]=f.survey.frame.pointToDisplay(toQ(u),toQ(v))
    const box={x0:x-100000,x1:x+64,z0:z-100000,z1:z+64,cx:0,cz:0}
    const near=paintRects(f.emit([],false,box,true),f),far=paintRects(f.emit([],false,box,false),f)
    assert.ok(far.length>0)
    assert.equal(near.length,far.length*3,'split stripe at mixed-detail seam')
  }
  const [tileI,tileJ]=f.survey.frame.tileOfDisplay(crossX,crossZ)
  for(let i=tileI-2;i<=tileI+2;i++)for(let j=tileJ-2;j<=tileJ+2;j++){
    const box=f.survey.frame.tileBoundsDisplay(i,j), tile=f.emit([],false,box,false)
    const rects=paintRects(tile,f,box), arms=proxySignalTriangles(tile), added=rects.length*2+arms
    const intersection=arms>0||rects.some(([u,v])=>Math.abs(u-f.u)<9&&Math.abs(v-f.v)<10)
    if(intersection){intersectionTiles++;peakIntersection=Math.max(peakIntersection,added);assert.ok(added<=130,`seed ${seed}: ${added} proxy triangles at intersection tile ${i},${j}`)}
    else if(added){ordinaryTiles++;peakOrdinary=Math.max(peakOrdinary,added);assert.ok(added<=12,`seed ${seed}: ${added} proxy triangles at ordinary tile ${i},${j}`)}
  }
  assert.ok(intersectionTiles>0&&ordinaryTiles>0,`seed ${seed}: proxy budget fixtures were empty`)
  // A court slab without a gate must not reserve a fictitious entrance.
  const [signalU,signalV]=f.surveyPos(built.collision.find(c=>Math.abs(c[3]-.22)<1e-5&&Math.abs(c[4]-1.5)<1e-5)[0],built.collision.find(c=>Math.abs(c[3]-.22)<1e-5&&Math.abs(c[4]-1.5)<1e-5)[2])
  for(const [faceU,faceV] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const gate={su:signalU-faceU*14.2,sv:signalV-faceV*14.2,w:20,d:20,faceU,faceV,court:{gate:false}}
    assert.deepEqual(signals(f.emit([gate])),lights,`seed ${seed}: fictitious court gate blocked a signal`)
    const actual=signals(f.emit([{...gate,court:{gate:true}}]))
    assert.notDeepEqual(actual,lights,`seed ${seed}: facing ${faceU},${faceV} gate did not reserve its approach`)
  }
}
{
  const f=fixture(731), street=townPlan(f.root,0,0).streets.find(s=>s.v!==120)
  const v=valleyAxisV(f.root,0,f.u)+street.v
  const rib=roadRibbonsInBounds(f.root,f.u-25,f.u+25,v-20,v+20).ribbons.find(r=>r.axis==='back'&&r.id.startsWith('urban/back/0/0/'))
  assert.ok(rib,'rear street fixture missing')
  const box={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
  begin();emitUrbanStreetlife(f.survey,box,[rib],false,[]);const built=finish()
  assert.equal(paintRects(built,f).length,0,'rear street unexpectedly gained proxy paint')
  assert.equal(proxySignalTriangles(built),0,'rear street unexpectedly gained proxy signals')
}
// Street-tree pits must follow the actual curb, independently of crown yaw.
{
  const failures=[],covered=new Set(),turns=new Set()
  const isAligned=(x,z,tx,tz)=>{
    const len=Math.hypot(x,z)
    return len>1e-6&&Math.min(Math.abs(x*tz-z*tx),Math.abs(x*tx+z*tz))/len<.002
  }
  let hasShopTree=false
  for(const seed of [42,2025,1998,5,5435]){
    const root=world(seed),survey=createSurvey(seed,root),frame=survey.frame
    turns.add(frame.turn)
    const bounds={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
    const ribbons=roadRibbonsInBounds(root,-55,55,-200,375).ribbons
    // These rows bend substantially between the two ends of the fixture.
    const slope=u=>(valleyAxisV(root,0,u+6)-valleyAxisV(root,0,u-6))/12
    const slopes=[-55,0,55].map(slope)
    assert.ok(Math.max(...slopes)-Math.min(...slopes)>.005,`seed ${seed}: fixture is not curved`)
    for(const axis of ['ew','back','cross']){
      const candidates=ribbons.filter(r=>r.axis===axis&&(axis==='ew'?r.id==='trunk/ew/0':r.id.startsWith(`urban/${axis}/0/0/`)))
      let sampled=0
      for(const rib of candidates){
        begin();emitUrbanStreetlife(survey,bounds,[rib],true,[]);const built=finish()
        const trees=built.collision.filter(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5&&Math.abs(c[5]-.21)<1e-5)
        if(!trees.length)continue
        sampled+=trees.length
        for(const tree of trees){
          const [u,v]=frame.pointToSurvey(toQ(tree[0]),toQ(tree[2])).map(fromQ)
          if(seed===5435&&axis==='ew'&&Math.hypot(tree[0]-28.04,tree[2]-4.86)<.05)hasShopTree=true
          let tangent=[0,1]
          if(axis!=='cross'){
            const offset=axis==='ew'?120:rib.offsetV, hw=axis==='ew'?4.2:2.6
            let station=u
            for(let n=0;n<3;n++){
              const s=slope(station),nx=-s/Math.hypot(1,s)
              const side=Math.sign(v-valleyAxisV(root,0,station)-offset)||1
              station=u-side*nx*(hw+.76)
            }
            const s=slope(station), inv=1/Math.hypot(1,s)
            const clearance=Math.abs((u-station)*(-s*inv)+(v-valleyAxisV(root,0,station)-offset)*inv)-hw
            assert.ok(Math.abs(clearance-.76)<.015,`seed ${seed} ${axis}: tree is ${clearance.toFixed(3)} m from curb`)
            tangent=[1,s]
          }else{
            const clearance=Math.abs(u-rib.pts[0].u)-rib.pts[0].halfW
            assert.ok(Math.abs(clearance-.76)<.015,`seed ${seed} ${axis}: tree is ${clearance.toFixed(3)} m from curb`)
          }
          let [tx,tz]=frame.vecToDisplay(...tangent), len=Math.hypot(tx,tz)
          tx/=len;tz/=len
          const support=built.levels.filter(l=>Math.abs(l[3]-.46)<.001&&Math.abs(l[4]-.46)<.001&&Math.hypot(l[0]-tree[0],l[2]-tree[2])<.01)
          assert.equal(support.length,1,`seed ${seed} ${axis}: missing tree-pit ground support`)
          if(!isAligned(support[0][5],-support[0][6],tx,tz))failures.push(`${seed} ${axis} support`)
          for(const [name,material,color,y] of [['box',M.stone,[132,129,120],.15],['soil',M.soil,[76,70,57],.155]]){
            const points=[]
            for(const m of built.meshes){
              const d=m.data
              for(let p=0;p<d.length;p+=16){
                if(d[p+11]!==material||color.some((c,i)=>Math.abs(d[p+8+i]-c/255)>1e-5)||Math.abs(d[p+1]-(tree[1]-1.2+y))>.002||Math.hypot(d[p]-tree[0],d[p+2]-tree[2])>1.1)continue
                if(!points.some(q=>Math.hypot(q[0]-d[p],q[1]-d[p+2])<.001))points.push([d[p],d[p+2]])
              }
            }
            assert.equal(points.length,4,`seed ${seed} ${axis}: expected four ${name} corners`)
            const edges=[]
            for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)edges.push([points[b][0]-points[a][0],points[b][1]-points[a][1]])
            const edgeLength=Math.min(...edges.map(([x,z])=>Math.hypot(x,z)))
            const edge=edges.find(([x,z])=>Math.hypot(x,z)<edgeLength+.001)
            const expected=name==='box'?.92:.74
            assert.ok(Math.abs(edgeLength-expected)<.003,`seed ${seed} ${axis}: ${name} edge is ${edgeLength.toFixed(3)} m, expected ${expected}`)
            if(!isAligned(...edge,tx,tz))failures.push(`${seed} ${axis} ${name}`)
            if(name==='box'){
              const reach=Math.max(...points.map(([x,z])=>Math.abs((x-tree[0])*(-tz)+(z-tree[2])*tx)))
              assert.ok(.76+reach<=1.25+.003,`seed ${seed} ${axis}: tree pit spills beyond the 1.25 m walkway`)
              assert.ok(.76-reach>=.25-.003,`seed ${seed} ${axis}: tree pit spills onto the road`)
            }
          }
        }
        break
      }
      assert.ok(sampled>=2,`seed ${seed}: no nonvacuous ${axis} tree fixtures`)
      covered.add(axis)
    }
  }
  assert.equal(covered.size,3)
  assert.ok(hasShopTree,'missing the tree beside the TV shop on seed 5435')
  assert.equal(turns.size,4,'fixtures must cover all rotated display frames')
  assert.deepEqual([...new Set(failures)],[],`tree-pit edges do not follow their curb: ${[...new Set(failures)].join(', ')}`)
}
console.log(`v3 streetlife signals, gates and crossings PASS — proxy additions: intersection peak=${peakIntersection}, ordinary peak=${peakOrdinary}`)
