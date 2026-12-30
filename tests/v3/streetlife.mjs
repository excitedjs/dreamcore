import assert from 'node:assert/strict'
import {begin,finish,M,FX} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {compoundsInBounds,padContains} from '../../src/world/v3/zoning.js'
import {roadRibbonsInBounds,roadAt,finishedHeightAt} from '../../src/world/v3/roads.js'
import {streetV,streetFrame} from '../../src/world/v3/alignment.js'
import {toQ,fromQ} from '../../src/world/v3/frame.js'
import {emitUrbanStreetlife} from '../../src/world/v3/streetlife.js'
import {buildCompoundSpec} from '../../src/world/v3/programs/spec.js'
import {commerceShopLayouts} from '../../src/world/v3/programs/commerce.js'
import {shopLayout,thresholdDepth} from '../../src/world/districts/highstreet.js'
import {ecologyInBounds} from '../../src/world/v3/ecology.js'
import {settlementRank} from '../../src/world/v3/settlements.js'
import {siteU} from '../../src/world/v3/sites.js'

function fixture(seed,seat=true){
  const root=world(seed),survey=createSurvey(seed,root),plan=townPlan(root,0,0)
  const main=plan.streets.find(s=>s.v===120)
  const cross=plan.crossings.find(c=>(c.from===120||c.to===120)&&(seat?c.u===survey.home.seatU:c.u>main.lo+25&&c.u<main.hi-25&&c.u!==survey.home.seatU))
  assert.ok(cross,`seed ${seed} needs an interior junction`)
  const crossId=`urban/cross/0/0/${cross.from}/${cross.u}`
  const baseV=streetV(root,0,cross.u,120)
  const rib=roadRibbonsInBounds(root,cross.u-35,cross.u+35,baseV-25,baseV+25).ribbons.find(r=>r.id==='trunk/ew/0')
  assert.ok(rib)
  const mouth=rib.juncs.find(j=>j.crossId===crossId)??rib.juncs.find(j=>Math.abs(j.u-cross.u)<.01)
  assert.ok(mouth,`seed ${seed}: missing planned crossing mouth`)
  const u=mouth.u,v=streetV(root,0,u,120)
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
  assert.equal(lights.length,8,`seed ${seed}: two four-sided signals`)
  assert.equal(signals(f.emit([],true)).length,8,`seed ${seed}: duplicate junctions created extra signals`)
  const nearby=compoundsInBounds(f.root,f.u-70,f.u+70,f.v-70,f.v+70)
  assert.equal(signals(f.emit(nearby)).length,8,`seed ${seed}: real junction must retain both signals`)
  const trees=built.collision.filter(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5&&Math.abs(c[5]-.21)<1e-5)
  assert.ok(trees.length>=2,`seed ${seed}: main street has no trees`)
  for(const tree of trees){
    const [u,v]=f.surveyPos(tree[0],tree[2]), rd=roadAt(f.root,u,v)
    assert.ok(u>=f.main.lo-.5&&u<=f.main.hi+.5,`seed ${seed}: tree outside planned main street`)
    assert.ok(rd.dist>=rd.halfW+.74,`seed ${seed}: tree on a carriageway`)
  }
  const tiles=new Map(), postChecks=[]
  for(const [idx,side] of [[0,-1],[4,1]]){
    const a=lights[idx],b=lights[idx+1],crossA=lights[idx+2],crossB=lights[idx+3]
    for(const [light,color] of [[a,[70,224,120]],[b,[70,224,120]],[crossA,[224,68,49]],[crossB,[224,68,49]]]){
      const lens=built.meshes.some(m=>{
        const d=m.data
        for(let p=0;p<d.length;p+=16){
          if(d[p+12]===FX.lamp&&d[p+13]>3&&color.every((c,i)=>Math.abs(d[p+8+i]-c/255)<1e-5)&&Math.hypot(d[p]-light[0],d[p+1]-light[1],d[p+2]-light[2])<.4)return true
        }
        return false
      })
      assert.ok(lens,`seed ${seed}: approach has no correctly colored illuminated lens`)
    }
    const [u,v]=f.surveyPos((a[0]+b[0])/2,(a[2]+b[2])/2)
    assert.ok(side*(u-f.u)>3,`seed ${seed}: missing opposite approach`)
    const [du,dv]=f.survey.frame.vecToSurvey(a[0]-b[0],a[2]-b[2])
    const t=streetFrame(f.root,0,u,120)
    assert.ok(Math.abs(du*t.tx+dv*t.tz)>.62&&Math.abs(du*t.tz-dv*t.tx)<.02,`seed ${seed}: signal faces are not oriented along traffic`)
    const [cu,cv]=f.survey.frame.vecToSurvey(crossA[0]-crossB[0],crossA[2]-crossB[2])
    assert.ok(Math.abs(cu*t.nx+cv*t.nv)>.62&&Math.abs(cu*t.tx+cv*t.tz)<.02,`seed ${seed}: cross-street approaches cannot see signal faces`)
    assert.ok(crossA[1]>a[1]+.6,`seed ${seed}: cross-street red phase is not above main-street green`)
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
    // The full/proxy signal arm was raised 0.30 m together to clear both sign faces.
    assert.ok(signalVertices.some(p=>near(p,tipX,base+5.12,tipZ,.2)),`seed ${seed}: proxy arm does not reach full signal`)
  }
  assert.ok(farRects.length>=30,`seed ${seed}: missing proxy crossings or centerline`)
  assert.ok(farRects.some(([u,v])=>Math.abs(u-f.u)>8&&Math.abs(v-streetV(f.root,0,u,120))<.2),`seed ${seed}: missing proxy centerline`)
  for(const r of farRects)assert.ok(nearRects.some(n=>Math.hypot(n[0]-r[0],n[1]-r[1])<.008&&Math.abs(n[2]-r[2])<.003),`seed ${seed}: proxy paint ${r} is not aligned; nearest ${nearRects.map(n=>[Math.hypot(n[0]-r[0],n[1]-r[1]),Math.abs(n[2]-r[2]),...n]).sort((a,b)=>a[0]-b[0]).slice(0,2)}`)
  let paintVertices=0
  for(const m of proxy.meshes){
    const d=m.data
    for(let p=0;p<d.length;p+=16){
      if(d[p+11]!==M.paint||Math.abs(d[p+8]-212/255)>1e-5||Math.abs(d[p+9]-208/255)>1e-5||Math.abs(d[p+10]-187/255)>1e-5)continue
      const [u,v]=f.surveyPos(d[p],d[p+2])
      assert.ok(Math.abs(d[p+1]-finishedHeightAt(f.root,u,v)-.025)<.03,`seed ${seed}: proxy paint detached from road station`)
      paintVertices++
    }
  }
  assert.ok(paintVertices>100,`seed ${seed}: no proxy paint vertices checked`)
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
  const diagonal=Math.SQRT1_2
  for(const [faceU,faceV] of [[1,0],[-1,0],[0,1],[0,-1],[diagonal,diagonal],[-diagonal,diagonal]]){
    const gate={su:signalU-faceU*5.2,sv:signalV-faceV*5.2,w:2,d:2,faceU,faceV,court:{gate:false}}
    assert.deepEqual(signals(f.emit([gate])),lights,`seed ${seed}: fictitious court gate blocked a signal`)
    const actual=signals(f.emit([{...gate,court:{gate:true}}]))
    assert.notDeepEqual(actual,lights,`seed ${seed}: facing ${faceU},${faceV} gate did not reserve its approach`)
    assert.deepEqual(signals(f.emit([{...gate,kind:'infill',court:undefined}])),lights,`seed ${seed}: infill created a fictitious signal gate`)
  }
}
// Find the actual four-way nearest the county seat, including its real
// commerce pads, so zoning can move the junction without a seed fixture.
for(const seed of [42,2025,5435,731,1,10]){
  const root=world(seed),survey=createSurvey(seed,root),plan=townPlan(root,0,0)
  const lower=plan.crossings.filter(c=>c.to===120),upper=plan.crossings.filter(c=>c.from===120)
  const junctions=lower.flatMap(a=>upper.filter(b=>Math.abs(a.endU-b.u)<.01).map(b=>({u:(a.endU+b.u)/2,a,b})))
    .sort((a,b)=>Math.abs(a.u-survey.home.seatU)-Math.abs(b.u-survey.home.seatU))
  assert.ok(junctions.length,`seed ${seed}: no planned four-way`)
  const {u}=junctions[0],v=streetV(root,0,u,120)
  const ribbons=roadRibbonsInBounds(root,u-45,u+45,v-45,v+45).ribbons
  const main=ribbons.find(r=>r.id==='trunk/ew/0')
  assert.ok(main,`seed ${seed}: missing principal main road`)
  const juncs=main.juncs.filter(j=>Math.abs(j.u-u)<.05)
  assert.ok(juncs.some(j=>j.side<0)&&juncs.some(j=>j.side>0),`seed ${seed}: incomplete four-way mouths`)
  const nearby=compoundsInBounds(root,u-70,u+70,v-70,v+70)
  const shops=nearby.filter(c=>(c.kind==='commerce'||c.kind==='market')&&Math.hypot(c.su-u,c.sv-v)<65)
  assert.ok(shops.length,`seed ${seed}: no corner commerce fixture`)
  const bounds={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
  const crossRoads=ribbons.filter(r=>r.axis==='cross'&&[junctions[0].a.id,junctions[0].b.id].some(id=>r.id===id||r.id.startsWith(id+'/')))
  assert.ok(crossRoads.length>=2,`seed ${seed}: missing intersection approaches`)
  begin();emitUrbanStreetlife(survey,bounds,[{...main,juncs},...crossRoads],true,nearby);const built=finish()
  assert.equal(signals(built).length,8,`seed ${seed}: principal four-way lost a signal head`)
  const fixtures=built.collision.filter(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5||Math.abs(c[3]-.22)<1e-5&&Math.abs(c[4]-1.5)<1e-5)
  assert.ok(fixtures.length>2,`seed ${seed}: no tree and signal fixtures`)
  const corners=[]
  for(const cross of [junctions[0].a,junctions[0].b])for(const side of [-1,1]){
    const c=shops.filter(c=>c.frontage===cross.id&&side*(c.su-u)>0).sort((a,b)=>Math.hypot(a.su-u,a.sv-v)-Math.hypot(b.su-u,b.sv-v))[0]
    assert.ok(c,`seed ${seed}: no commerce on a central cross-street corner`)
    assert.ok(-side*c.faceU>.9,`seed ${seed}: corner storefront faces away from its cross street`)
    corners.push(c)
  }
  for(const fixture of fixtures){
    const [fu,fv]=survey.frame.pointToSurvey(toQ(fixture[0]),toQ(fixture[2])).map(fromQ)
    for(const c of shops){
      const du=fu-c.su,dv=fv-c.sv,along=du*c.faceV-dv*c.faceU,forward=du*c.faceU+dv*c.faceV
      assert.ok(!(Math.abs(along)<5.2&&Math.abs(forward-(c.d*.5+4.2))<6.8),`seed ${seed}: tree or signal blocks a shop entrance`)
    }
    for(const c of corners){
      const du=fu-c.su,dv=fv-c.sv,X=du*c.faceV-dv*c.faceU,Z=du*c.faceU+dv*c.faceV
      const layouts=commerceShopLayouts(c,buildCompoundSpec(c)).layouts
      assert.ok(layouts.some(x=>!x.cornerWing)&&layouts.every(({sh,syaw,cornerWing})=>sh.sign&&(cornerWing?Math.abs(Math.abs(syaw)-Math.PI/2)<.01:Math.abs(syaw)<.3)),`seed ${seed}: missing or misdirected corner shop signs`)
      for(const {sh,sx,sz,syaw} of layouts){
        const {centre,door}=shopLayout({...sh,family:sh.family%5})
        const dx=X-sx,dz=Z-sz,x=Math.cos(syaw)*dx-Math.sin(syaw)*dz,z=Math.sin(syaw)*dx+Math.cos(syaw)*dz
        assert.ok(!(Math.abs(x-centre)<door/2+.46&&z>thresholdDepth&&z<thresholdDepth+8),`seed ${seed}: tree or signal obstructs the ${sh.sign} doorway`)
      }
    }
  }
  for(const c of corners){
    const wings=commerceShopLayouts(c,buildCompoundSpec(c)).layouts.filter(x=>x.cornerWing)
    assert.ok(wings.length,`seed ${seed}: missing perpendicular corner wing`)
    for(const {sh,sx,sz,syaw} of wings){
      const {centre}=shopLayout({...sh,family:sh.family%5}),cs=Math.cos(syaw),sn=Math.sin(syaw)
      const x=sx+cs*centre+sn*thresholdDepth,z=sz-sn*centre+cs*thresholdDepth
      const u0=c.su+c.faceV*x+c.faceU*z,v0=c.sv-c.faceU*x+c.faceV*z
      const ou=c.faceV*sn+c.faceU*cs,ov=-c.faceU*sn+c.faceV*cs
      let reached=false
      for(let d=.2;d<=12;d+=.25){
        const pu=u0+ou*d,pv=v0+ov*d
        assert.ok(nearby.every(other=>other===c||!padContains(other,pu,pv,.26)),`seed ${seed}: corner-wing doorway leads into another pad`)
        const [dx,dz]=survey.frame.pointToDisplay(toQ(pu),toQ(pv)).map(fromQ)
        for(const obstacle of built.collision){
          const a=dx-obstacle[0],b=dz-obstacle[2],lx=a*obstacle[6]-b*obstacle[7],lz=a*obstacle[7]+b*obstacle[6]
          assert.ok(!(Math.abs(lx)<obstacle[3]+.26&&Math.abs(lz)<obstacle[5]+.26),`seed ${seed}: corner-wing doorway obstructed by street furniture`)
        }
        const rd=roadAt(root,pu,pv)
        if(rd.kind!=='none'&&rd.dist>=rd.halfW+.52&&rd.dist<=rd.halfW+1.25){reached=true;break}
      }
      assert.ok(reached,`seed ${seed}: corner-wing doorway has no sidewalk approach`)
    }
  }
}
{
  const f=fixture(731), street=townPlan(f.root,0,0).streets.find(s=>s.v!==120)
  const v=streetV(f.root,0,f.u,street.v)
  const rib=roadRibbonsInBounds(f.root,f.u-25,f.u+25,v-20,v+20).ribbons.find(r=>r.axis==='back'&&r.id.startsWith('urban/back/0/0/'))
  assert.ok(rib,'rear street fixture missing')
  const box={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
  begin();emitUrbanStreetlife(f.survey,box,[rib],false,[]);const built=finish()
  assert.equal(paintRects(built,f).length,0,'rear street unexpectedly gained proxy paint')
  assert.equal(proxySignalTriangles(built),0,'rear street unexpectedly gained proxy signals')
}
// A rotated pad may touch a tree pit without containing its trunk centre.
// Exercise the real emitted pit and verify the same decision at both LODs.
{
  const f=fixture(731),baseline=f.emit()
  const tree=baseline.collision.find(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5&&Math.abs(c[5]-.21)<1e-5)
  assert.ok(tree,'missing tree for rotated-pad fixture')
  const support=baseline.levels.find(l=>Math.abs(l[3]-.46)<.001&&Math.hypot(l[0]-tree[0],l[2]-tree[2])<.01)
  assert.ok(support)
  const [u,v]=f.surveyPos(tree[0],tree[2]),[tx,tz]=f.survey.frame.vecToSurvey(support[5],-support[6])
  const faceU=Math.SQRT1_2,faceV=Math.SQRT1_2
  const gate={su:u-faceU*5.2,sv:v-faceV*5.2,w:2,d:2,faceU,faceV}
  const hasTree=b=>b.collision.some(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5&&Math.hypot(c[0]-tree[0],c[2]-tree[2])<.01)
  const hasProxyTree=b=>b.meshes.some(m=>{
    const d=m.data
    for(let p=0;p<d.length;p+=16)if(d[p+11]===M.paint&&Math.abs(d[p+8]-212/255)<1e-5&&Math.abs(d[p+9]-208/255)<1e-5&&Math.abs(d[p+10]-196/255)<1e-5&&Math.hypot(d[p]-tree[0],d[p+2]-tree[2])<.25&&Math.abs(d[p+1]-(tree[1]-1.2+.05))<.03)return true
    return false
  })
  assert.ok(hasTree(f.emit([{...gate,kind:'infill'}])),'infill reserved a fictitious tree gate')
  assert.ok(hasProxyTree(f.emit([{...gate,kind:'infill'}],false,undefined,false)),'infill removed the proxy tree')
  assert.ok(!hasTree(f.emit([{...gate,kind:'commerce'}])),'real building gate did not reserve its tree approach')
  const pad={su:u+tx*.58,sv:v+tz*.58,w:.3,d:.3,faceU,faceV,kind:'infill'}
  const dx=u-pad.su,dv=v-pad.sv
  assert.ok(Math.abs(dx*faceV-dv*faceU)>pad.w/2||Math.abs(dx*faceU+dv*faceV)>pad.d/2,'fixture must leave trunk outside pad')
  const near=f.emit([pad])
  assert.ok(!near.collision.some(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5&&Math.hypot(c[0]-tree[0],c[2]-tree[2])<.01),'rotated pad intersects a near tree pit')
  assert.ok(near.collision.some(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5),'all trees disappeared')
  const far=f.emit([pad],false,undefined,false)
  assert.ok(!hasProxyTree(far),'rotated pad intersects a proxy tree')
}
// Infill gates are not reserved, but their physical pads still clear the
// full footprints of signal posts and other sidewalk furniture.
{
  for(const [name,halfWidth,halfHeight,halfDepth] of [['signal',.22,1.5,.22],['lamp',.12,1.5,.12],['bench',1,.45,.265]]){
    const matches=c=>Math.abs(c[3]-halfWidth)<1e-5&&Math.abs(c[4]-halfHeight)<1e-5&&Math.abs(c[5]-halfDepth)<1e-5
    let f,prop
    for(const seed of [42,2025,731,5435,1,10]){
      const candidate=fixture(seed),found=candidate.emit().collision.find(matches)
      if(found){f=candidate;prop=found;break}
    }
    assert.ok(prop,`missing ${name} fixture`)
    const [u,v]=f.surveyPos(prop[0],prop[2]),diagonal=Math.SQRT1_2
    const infill={kind:'infill',su:u,sv:v,w:1,d:1,faceU:diagonal,faceV:diagonal}
    const near=f.emit([infill])
    assert.ok(!near.collision.some(c=>Math.abs(c[3]-halfWidth)<1e-5&&Math.abs(c[4]-halfHeight)<1e-5&&Math.hypot(c[0]-prop[0],c[2]-prop[2])<.01),`${name} overlaps infill pad`)
    if(name==='signal'){
      const far=f.emit([infill],false,undefined,false),vertices=proxySignalVertices(far)
      assert.ok(!vertices.some(p=>Math.hypot(p[0]-prop[0],p[2]-prop[2])<.12&&Math.abs(p[1]-(prop[1]-1.5-.06))<.1),'proxy signal overlaps infill pad')
      assert.equal(signals(near).length,8,'remaining signal approaches disappeared around infill')
    }
  }
}
// Exercise real planned infill, rather than only synthetic pad geometry.
{
  const f=fixture(2025),all=compoundsInBounds(f.root,f.u-145,f.u+145,f.v-85,f.v+85)
  const infill=all.filter(c=>c.kind==='infill')
  assert.ok(infill.length>=2,'missing planned infill fixture')
  const ribbons=roadRibbonsInBounds(f.root,f.u-120,f.u+120,f.v-60,f.v+60).ribbons.filter(r=>r.axis==='ew'||r.axis==='back')
  const bounds={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
  begin();emitUrbanStreetlife(f.survey,bounds,ribbons,true,all);const built=finish()
  const trees=built.collision.filter(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5)
  assert.ok(trees.length>=2,'infill removed street trees')
  assert.ok(signals(built).length>=8,'infill removed intersection signals')
  let adjacent=0
  for(const tree of trees){
    const [u,v]=f.surveyPos(tree[0],tree[2])
    if(infill.some(c=>Math.hypot(u-c.su,v-c.sv)<20))adjacent++
    assert.ok(infill.every(c=>!padContains(c,u,v,.46)),'street tree pit overlaps planned infill')
  }
  assert.ok(adjacent>0,'no street tree near planned infill')
}
// Ecology exclusions use the pad's local axes, for trees, stones and shrubs.
{
  const root=world(42),baseline=ecologyInBounds(root,0,240,300,540,[])
  for(const kind of ['trees','rocks','shrubs']){
    const point=baseline[kind][0]
    assert.ok(point,`missing ${kind} ecology fixture`)
    const faceU=Math.SQRT1_2,faceV=Math.SQRT1_2
    const query=c=>ecologyInBounds(root,point.u-.01,point.u+.01,point.v-.01,point.v+.01,[c])[kind].some(x=>x.id===point.id)
    const pad=x=>({su:point.u-faceV*x,sv:point.v+faceU*x,w:40,d:6,faceU,faceV})
    assert.ok(!query(pad(14)),`${kind} trespassed inside a rotated pad`)
    assert.ok(query(pad(25)),`${kind} incorrectly excluded beyond a rotated pad`)
    const gate={su:point.u-faceU*10,sv:point.v-faceV*10,w:4,d:6,faceU,faceV,court:{gate:true}}
    assert.ok(!query(gate),`${kind} obstructed a rotated gate`)
    assert.ok(query({...gate,court:{gate:false}}),`${kind} was excluded by a fictitious court gate`)
  }
}
// A rural village has a zero-length planned main, not an urban streetscape.
{
  const seed=42,root=world(seed),survey=createSurvey(seed,root)
  const k=Array.from({length:12},(_,i)=>i-6).find(i=>i!==0&&settlementRank(root,i,0)==='village')
  assert.notEqual(k,undefined,'missing regional village fixture')
  const u=siteU(root,k,0),v=streetV(root,0,u,120)
  const main=townPlan(root,k,0).streets.find(s=>s.v===120)
  assert.equal(main.lo,main.hi,'village should have no urban main span')
  const ribbons=roadRibbonsInBounds(root,u-40,u+40,v-25,v+25).ribbons.filter(r=>r.id==='trunk/ew/0')
  assert.ok(ribbons.length,'missing village road fixture')
  const bounds={x0:-100000000,x1:100000000,z0:-100000000,z1:100000000,cx:0,cz:0}
  begin();emitUrbanStreetlife(survey,bounds,ribbons,true,[]);const built=finish()
  assert.equal(built.collision.filter(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5).length,0,'village gained urban street trees')
  assert.equal(signals(built).length,0,'village gained urban traffic signals')
}
// Street-tree pits must follow the actual curb, independently of crown yaw.
{
  const failures=[],covered=new Set(),turns=new Set()
  const crossAt=(rib,v)=>{
    for(let i=1;i<rib.pts.length;i++){
      const a=rib.pts[i-1],b=rib.pts[i]
      if(v<Math.min(a.v,b.v)||v>Math.max(a.v,b.v)||a.v===b.v)continue
      const t=(v-a.v)/(b.v-a.v),nx=a.nx+(b.nx-a.nx)*t,nv=a.nv+(b.nv-a.nv)*t,len=Math.hypot(nx,nv)
      return {u:a.u+(b.u-a.u)*t,v,nx:nx/len,nv:nv/len,hw:a.halfW+(b.halfW-a.halfW)*t}
    }
    return null
  }
  const isAligned=(x,z,tx,tz)=>{
    const len=Math.hypot(x,z)
    return len>1e-6&&Math.min(Math.abs(x*tz-z*tx),Math.abs(x*tx+z*tz))/len<.002
  }
  let hasShopTree=false,hasDiagonalCross=false,hasCurvedStreet=false
  for(const seed of [42,2025,1998,5,5435]){
    const root=world(seed),survey=createSurvey(seed,root),frame=survey.frame
    turns.add(frame.turn)
    const bounds={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
    const ribbons=roadRibbonsInBounds(root,-55,55,-200,375).ribbons
    // These rows bend substantially between the two ends of the fixture.
    const slope=u=>{const f=streetFrame(root,0,u,120);return f.tz/f.tx}
    const slopes=[-55,0,55].map(slope)
    if(Math.max(...slopes)-Math.min(...slopes)>.005)hasCurvedStreet=true
    let shop=null
    if(seed===5435){
      const mainV=streetV(root,0,survey.home.seatU,120)
      shop=compoundsInBounds(root,survey.home.seatU-160,survey.home.seatU+160,mainV-60,mainV+60)
        .filter(c=>c.kind==='commerce'&&Math.abs(c.faceV)>.7&&Math.abs(c.sv-streetV(root,0,c.su,120))<24&&buildCompoundSpec(c).shops.some(s=>s.sign==='electric'||s.sign==='radio'))
        .sort((a,b)=>Number(buildCompoundSpec(b).shops.some(s=>s.sign==='electric'))-Number(buildCompoundSpec(a).shops.some(s=>s.sign==='electric'))||Math.abs(a.su-survey.home.seatU)-Math.abs(b.su-survey.home.seatU))[0]
      assert.ok(shop,'seed 5435: no planned electronics frontage near the seat')
    }
    for(const axis of ['ew','back','cross']){
      const candidates=ribbons.filter(r=>r.axis===axis&&(axis==='ew'?r.id==='trunk/ew/0':r.id.startsWith(`urban/${axis}/0/0/`)))
      if(axis==='cross')candidates.sort((a,b)=>Math.abs((b.cross?.endU??0)-(b.cross?.u??0))-Math.abs((a.cross?.endU??0)-(a.cross?.u??0)))
      let sampled=0
      for(const rib of candidates){
        begin();emitUrbanStreetlife(survey,bounds,[rib],true,[]);const built=finish()
        const trees=built.collision.filter(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5&&Math.abs(c[5]-.21)<1e-5)
        if(trees.length<2)continue
        if(axis==='cross'&&Math.abs((rib.cross?.endU??0)-(rib.cross?.u??0))>3)hasDiagonalCross=true
        sampled+=trees.length
        for(const tree of trees){
          const [u,v]=frame.pointToSurvey(toQ(tree[0]),toQ(tree[2])).map(fromQ)
          if(shop&&axis==='ew'&&Math.abs(u-shop.su)<shop.w*.5+8&&Math.sign(v-streetV(root,0,u,120))===-Math.sign(shop.faceV))hasShopTree=true
          let tangent=[0,1]
          if(axis!=='cross'){
            const offset=axis==='ew'?120:rib.offsetV, hw=axis==='ew'?4.2:2.6
            let station=u
            for(let n=0;n<3;n++){
              const f=streetFrame(root,0,station,offset)
              const side=Math.sign((u-f.u)*f.nx+(v-f.v)*f.nv)||1
              station=u-side*f.nx*(hw+.76)
            }
            const f=streetFrame(root,0,station,offset)
            const clearance=Math.abs((u-f.u)*f.nx+(v-f.v)*f.nv)-hw
            assert.ok(Math.abs(clearance-.76)<.015,`seed ${seed} ${axis}: tree is ${clearance.toFixed(3)} m from curb`)
            tangent=[f.tx,f.tz]
          }else{
            let station=v,cf
            for(let n=0;n<5;n++){
              cf=crossAt(rib,station)
              assert.ok(cf,`seed ${seed}: missing cross-road station`)
              const side=Math.sign((u-cf.u)*cf.nx+(v-cf.v)*cf.nv)||1
              station=v-side*cf.nv*(cf.hw+.76)
            }
            cf=crossAt(rib,station)
            const clearance=Math.abs((u-cf.u)*cf.nx+(v-cf.v)*cf.nv)-cf.hw
            assert.ok(Math.abs(clearance-.76)<.015,`seed ${seed} ${axis}: tree is ${clearance.toFixed(3)} m from curb`)
            tangent=[-cf.nv,cf.nx]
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
        if(axis==='cross'&&Math.abs((rib.cross?.endU??0)-(rib.cross?.u??0))>3){
          for(const tree of trees){
            const [i,j]=frame.tileOfDisplay(toQ(tree[0]),toQ(tree[2])),box=frame.tileBoundsDisplay(i,j)
            const corners=[[box.x0,box.z0],[box.x0,box.z1],[box.x1,box.z0],[box.x1,box.z1]].map(([x,z])=>frame.pointToSurvey(x,z).map(fromQ))
            const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1])
            const streamed=roadRibbonsInBounds(root,Math.min(...us)-8,Math.max(...us)+8,Math.min(...vs)-8,Math.max(...vs)+8).ribbons.find(r=>r.id===rib.id)
            assert.ok(streamed,`seed ${seed}: missing streamed diagonal road`)
            begin();emitUrbanStreetlife(survey,box,[streamed],true,[]);const near=finish()
            const nearTree=near.collision.find(c=>Math.abs(c[3]-.21)<1e-5&&Math.abs(c[4]-1.2)<1e-5&&Math.hypot(c[0]+fromQ(box.cx)-tree[0],c[2]+fromQ(box.cz)-tree[2])<.005)
            assert.ok(nearTree,`seed ${seed}: diagonal tree shifted or disappeared at tile seam`)
            begin();emitUrbanStreetlife(survey,box,[streamed],false,[]);const far=finish()
            const proxyTrunk=far.meshes.some(m=>{
              const d=m.data
              for(let p=0;p<d.length;p+=16)if(d[p+11]===M.paint&&Math.abs(d[p+8]-212/255)<1e-5&&Math.abs(d[p+9]-208/255)<1e-5&&Math.abs(d[p+10]-196/255)<1e-5&&Math.hypot(d[p]+fromQ(box.cx)-tree[0],d[p+2]+fromQ(box.cz)-tree[2])<.25&&Math.abs(d[p+1]-(tree[1]-1.2+.05))<.03)return true
              return false
            })
            assert.ok(proxyTrunk,`seed ${seed}: diagonal tree proxy shifted or disappeared at ${tree.slice(0,3)}; far meshes=${far.meshes.length}`)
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
  assert.ok(hasDiagonalCross,'missing a diagonal cross-street tree fixture')
  assert.ok(hasCurvedStreet,'missing a curved main-street tree fixture')
  assert.equal(turns.size,4,'fixtures must cover all rotated display frames')
  assert.deepEqual([...new Set(failures)],[],`tree-pit edges do not follow their curb: ${[...new Set(failures)].join(', ')}`)
}
// Exercise an actual diagonal crossing and its independently positioned
// mouth, with and without its cross ribbon in the streamed input.
for(const seed of [42,2025]){
  const root=world(seed),survey=createSurvey(seed,root),plan=townPlan(root,0,0)
  const main=plan.streets.find(s=>s.v===120)
  const cross=plan.crossings.find(c=>(c.from===120||c.to===120)&&Math.abs(c.endU-c.u)>3&&
    (c.from===120?c.u:c.endU)>main.lo+20&&(c.from===120?c.u:c.endU)<main.hi-20)
  assert.ok(cross,`seed ${seed}: missing diagonal main-street crossing`)
  const u=cross.from===120?cross.u:cross.endU,side=cross.from===120?1:-1
  const v=streetV(root,0,u,120),all=roadRibbonsInBounds(root,u-25,u+25,v-25,v+25).ribbons
  const ew=all.find(r=>r.id==='trunk/ew/0'),child=all.find(r=>r.axis==='cross'&&(r.id===cross.id||r.id.startsWith(cross.id+'/')))
  assert.ok(ew&&child,`seed ${seed}: diagonal crossing ribbon missing`)
  const juncs=ew.juncs.filter(j=>j.crossId===cross.id)
  assert.equal(juncs.length,1,`seed ${seed}: incorrect crossing mouth identity`)
  const bounds={x0:-1024000,x1:1024000,z0:-1024000,z1:1024000,cx:0,cz:0}
  const emit=(full,withCross)=>{
    begin();emitUrbanStreetlife(survey,bounds,[{...ew,juncs},...(withCross?[child]:[])],full,[]);return finish()
  }
  const f={surveyPos:(x,z)=>survey.frame.pointToSurvey(toQ(x),toQ(z)).map(fromQ)}
  const region=([x,z])=>Math.abs(x-u)<3.1&&Math.abs(z-(v+side*7.35))<1.8
  const full=emit(true,true),near=paintRects(full,f).filter(region)
  const far=paintRects(emit(false,true),f).filter(region)
  const fallback=paintRects(emit(false,false),f).filter(region)
  assert.ok(near.length>=12&&far.length>=4&&fallback.length>=4,`seed ${seed}: missing diagonal-mouth stripes`)
  for(const r of far)assert.ok(near.some(n=>Math.hypot(n[0]-r[0],n[1]-r[1])<.01),`seed ${seed}: diagonal proxy stripe moved`)
  for(const r of fallback)assert.ok(far.some(n=>Math.hypot(n[0]-r[0],n[1]-r[1])<.15),`seed ${seed}: partial-ribbon stripe ${r} moved; closest ${Math.min(...far.map(n=>Math.hypot(n[0]-r[0],n[1]-r[1])))}`)
  let vertices=0
  for(const mesh of full.meshes)for(let k=0;k<mesh.index.length;k+=3){
    const d=mesh.data,ids=[mesh.index[k],mesh.index[k+1],mesh.index[k+2]],p=ids[0]*16
    if(d[p+11]!==M.paint||Math.abs(d[p+8]-212/255)>1e-5||Math.abs(d[p+9]-208/255)>1e-5||Math.abs(d[p+10]-187/255)>1e-5)continue
    const avg=axis=>ids.reduce((sum,id)=>sum+d[id*16+axis],0)/3
    if(!region(f.surveyPos(avg(0),avg(2))))continue
    for(const id of ids){
      const q=id*16,[su,sv]=f.surveyPos(d[q],d[q+2]),rd=roadAt(root,su,sv)
      assert.ok(rd.id===child.id&&rd.dist<=rd.halfW+.04,`seed ${seed}: crosswalk spills off its approach`)
      assert.ok(Math.abs(d[q+1]-finishedHeightAt(root,su,sv))<.09,`seed ${seed}: floating crosswalk`)
      vertices++
    }
  }
  assert.ok(vertices>=24,`seed ${seed}: no diagonal crosswalk vertices checked`)
}
console.log(`v3 streetlife signals, gates and crossings PASS — proxy additions: intersection peak=${peakIntersection}, ordinary peak=${peakOrdinary}`)
