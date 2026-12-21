import assert from 'node:assert/strict'
import {M} from '../../src/world/geometry.js'
import {world} from '../../src/world/v3/seed.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {toQ} from '../../src/world/v3/frame.js'
import {passOpen} from '../../src/world/v3/settlements.js'
import {passStation} from '../../src/world/v3/pass.js'
import {heightAt} from '../../src/world/v3/terrain.js'
import {departureU,gapSaddleU,valleyAxisV} from '../../src/world/v3/watershed.js'
import {finishedHeightAt,roadAt,SHELF_V} from '../../src/world/v3/roads.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'

function normal(survey,k,j,v,side){
  const {u,du}=passStation(survey.root,k,j,v)
  const inv=side/Math.hypot(1,du)
  return dist=>[u+dist*inv,v-dist*du*inv]
}

function meshHeight(survey,full){
  const {frame}=survey, tiles=new Map()
  return (u,v)=>{
    const [xQ,zQ]=frame.pointToDisplay(toQ(u),toQ(v))
    const [i,j]=frame.tileOfDisplay(xQ,zQ), key=`${i}/${j}`
    if(!tiles.has(key))tiles.set(key,compileV3Tile(survey,i,j,full).tile)
    const [x,z]=frame.toTileLocalM(xQ,zQ,i,j)
    let ground=-Infinity, asphalt=-Infinity
    for(const {data,index,detail} of tiles.get(key).meshes){
      if(detail)continue
      for(let t=0;t<index.length;t+=3){
        const a=index[t]*16,b=index[t+1]*16,c=index[t+2]*16, mat=data[a+11]
        if(mat!==M.asphalt&&mat!==M.soil&&mat!==M.moss&&mat!==M.paving)continue
        // Ground triangles use survey-space UVs, unlike rock props which
        // share the soil material and can sit high above the ground mesh.
        if([a,b,c].some(n=>data[n+6]!==data[n]/4||data[n+7]!==data[n+2]/4))continue
        const ax=data[a]-x,az=data[a+2]-z,bx=data[b]-x,bz=data[b+2]-z,cx=data[c]-x,cz=data[c+2]-z
        const den=(bx-ax)*(cz-az)-(bz-az)*(cx-ax)
        if(!den)continue
        const wa=(bx*cz-bz*cx)/den,wb=(cx*az-cz*ax)/den,wc=1-wa-wb
        if(Math.min(wa,wb,wc)<-1e-5)continue
        const y=wa*data[a+1]+wb*data[b+1]+wc*data[c+1]
        if(mat===M.asphalt)asphalt=Math.max(asphalt,y)
        else ground=Math.max(ground,y)
      }
    }
    return {ground,asphalt}
  }
}

function shoulderSamples(){
  const cuts=[], rockFaces=[], fills=[]
  for(const seed of [0xffffffff,2025,842561,8931,42,140,731]){
    const root=world(seed),survey=createSurvey(seed,root)
    for(let k=-3;k<=4;k++)for(let j=-3;j<=3;j++){
      if(!passOpen(root,k,j))continue
      const start=valleyAxisV(root,j,departureU(root,k,j))+SHELF_V
      const end=valleyAxisV(root,j+1,gapSaddleU(root,k,j))
      for(let v=start+92;v<end-90;v+=18){
        const road=roadAt(root,passStation(root,k,j,v).u,v)
        if(road.id!==`trunk/ns/${k}/${j}`)continue
        for(const side of [-1,1]){
          const at=normal(survey,k,j,v,side)
          const inner=heightAt(root,...at(8))
          // Sample mountain shoulders clear of any settlement or riverbank.
          if(inner.ws.v>=-260&&inner.ws.v<=385)continue
          const depth=inner.bedY-road.roadY+.015
          const sample={survey,k,j,v,side,at,depth}
          if(depth>2.5&&Math.abs(heightAt(root,...at(20)).bedY-inner.bedY)<6){
            cuts.push(sample)
          }else if(depth>.6&&depth<2.2){
            const outer=heightAt(root,...at(26)).bedY, wall=heightAt(root,...at(40)).bedY-outer
            if(wall>9)rockFaces.push({...sample,wall})
          }else if(depth<-.35&&depth>-.8){
            fills.push(sample)
          }
        }
      }
    }
  }
  return {cuts,rockFaces,fills}
}

// Choose steep cuts from different seeds, and a distant natural cliff
// beside a shallow road cut. Their actual coordinates follow the survey.
const {cuts,rockFaces,fills}=shoulderSamples()
const fixtures=cuts.sort((a,b)=>b.depth-a.depth).filter((sample,i,all)=>
  all.findIndex(other=>other.survey.seed===sample.survey.seed)===i).slice(0,3)
assert.equal(fixtures.length,3,'missing deep cut fixtures')
assert.ok(rockFaces.length>0,'missing detached rock face fixture')
fixtures.push(...rockFaces.sort((a,b)=>b.wall-a.wall).slice(0,2))
let maxGrade=0,maxMeshGrade=0
for(const {survey,k,j,v,at,wall} of fixtures){
  const {seed,root}=survey
  const label=`seed ${seed} pass ${k},${j} at V=${v}`
  const original=dist=>heightAt(root,...at(dist)).bedY
  const finished=dist=>finishedHeightAt(root,...at(dist))
  for(const d of [43,46])assert.equal(finished(d),original(d),`${label} graded beyond its shoulder`)
  if(wall){
    for(let d=33;d<=42;d+=.5)assert.equal(finished(d),original(d),`${label} started a second cut at ${d} m`)
  }else{
    assert.ok(original(11.5)-finished(11.5)>.30,`${label} ended its cut prematurely`)
  }

  const check=(surface,limit,excess)=>{
    let peak=0
    for(let d=7.17;d<=42;d+=.5){
      const grade=Math.abs(surface(d+3)-surface(d))/3
      const existing=Math.abs(original(d+3)-original(d))/3
      assert.ok(Number.isFinite(grade)&&grade<=Math.max(limit,existing+excess),
        `${label} artificial ${grade.toFixed(3)} grade at ${d.toFixed(2)} m (natural ${existing.toFixed(3)})`)
      peak=Math.max(peak,grade)
    }
    return peak
  }
  maxGrade=Math.max(maxGrade,check(finished,.90,.47))
  for(const full of [false,true]){
    const hit=meshHeight(survey,full)
    for(const d of [-3.19,.13,3.19]){
      const {asphalt,ground}=hit(...at(d))
      assert.ok(Number.isFinite(ground)&&asphalt>ground+.02,`${label} terrain touches asphalt at ${d}`)
    }
    maxMeshGrade=Math.max(maxMeshGrade,check(d=>hit(...at(d)).ground,1.02,.70))
  }
}

// A modest downhill fill needs less width than the adjacent cut to a
// natural rock face.
{
  assert.ok(fills.length>0,'missing natural fill fixture')
  const {survey:{root},at}=fills[0]
  const fill=d=>finishedHeightAt(root,...at(d))-heightAt(root,...at(d)).bedY
  assert.ok(fill(9)>.03,'missing graded fill next to the pass')
  assert.equal(fill(16),0,'small fill extended into the natural valley shelf')
}

// The shaded approach to this bridge used to switch back to a short
// bank apron while the pass was still several metres below natural ground.
{
  const seed=124,root=world(seed),survey=createSurvey(seed,root)
  const river=valleyAxisV(root,1,gapSaddleU(root,0,0))
  const toe=normal(survey,0,0,river-138,-1)
  const bed=d=>heightAt(root,...toe(d)).bedY
  const done=d=>finishedHeightAt(root,...toe(d))
  assert.ok(bed(8)-done(8)>2.5,'missing deep cut on the bridge approach fixture')
  assert.ok(Math.abs(done(11)-done(8))<=2.1,'bridge approach has a steep shoulder toe')
  assert.equal(done(44),bed(44),'bridge approach graded beyond the shoulder')
  for(const full of [false,true]){
    const hit=meshHeight(survey,full)
    const {asphalt,ground}=hit(...toe(3.19))
    assert.ok(Number.isFinite(ground)&&asphalt>ground+.02,'bridge approach terrain touches asphalt')
  }

  const deep=normal(survey,0,0,river-176,-1)
  for(let d=11;d<=39;d++){
    const [u,v]=deep(d), [u2,v2]=deep(d+3)
    const rise=Math.abs(finishedHeightAt(root,u2,v2)-finishedHeightAt(root,u,v))
    const natural=Math.abs(heightAt(root,u2,v2).bedY-heightAt(root,u,v).bedY)
    assert.ok(rise<=Math.max(3,natural+1.35),`deep bridge cut concentrates its grade at ${d} m`)
  }
}

console.log(`v3 NS road shoulders PASS (${fixtures.length} sections, peak sampled grades ${maxGrade.toFixed(3)} logical / ${maxMeshGrade.toFixed(3)} mesh)`)
