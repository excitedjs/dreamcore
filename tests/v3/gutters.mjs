import assert from 'node:assert/strict'
import {begin,finish,M,stride} from '../../src/world/geometry.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {emitGutters,gutterPlacements} from '../../src/world/v3/gutters.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {roadAt,roadRibbonsInBounds} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'
import {streetV} from '../../src/world/v3/alignment.js'

function window(survey,i,j,pad=8){
  const {frame,root}=survey, bounds=frame.tileBoundsDisplay(i,j)
  const [a,b]=frame.pointToSurvey(bounds.x0,bounds.z0)
  const [c,d]=frame.pointToSurvey(bounds.x1,bounds.z1)
  const {ribbons}=roadRibbonsInBounds(root,fromQ(Math.min(a,c))-pad,fromQ(Math.max(a,c))+pad,
    fromQ(Math.min(b,d))-pad,fromQ(Math.max(b,d))+pad)
  return {bounds,ribbons}
}

function geometry(survey,bounds,ribbons){
  begin()
  emitGutters(survey,bounds,ribbons)
  return finish()
}

function triangles(meshes,material,color){
  const result=[]
  for(const {data,index} of meshes){
    for(let k=0;k<index.length;k+=3){
      const a=index[k]*stride,b=index[k+1]*stride,c=index[k+2]*stride
      if(material!==undefined&&data[a+11]!==material)continue
      if(color&&(Math.round(data[a+8]*255)!==(color>>16)||Math.round(data[a+9]*255)!==(color>>8&255)||
        Math.round(data[a+10]*255)!==(color&255)))continue
      result.push([a,b,c].map(n=>Array.from(data.subarray(n,n+3))))
    }
  }
  return result
}

function asphaltY(road,x,z){
  let y=-Infinity
  for(const [a,b,c] of road){
    const ax=a[0]-x,az=a[2]-z,bx=b[0]-x,bz=b[2]-z,cx=c[0]-x,cz=c[2]-z
    const den=(bx-ax)*(cz-az)-(bz-az)*(cx-ax)
    if(den===0)continue
    const u=(bx*cz-bz*cx)/den, v=(cx*az-cz*ax)/den, w=1-u-v
    if(Math.min(u,v,w)>=-1e-7)y=Math.max(y,u*a[1]+v*b[1]+w*c[1])
  }
  return y
}

let widest=0, minLift=Infinity, maxLift=0, counts={drain:0,cover:0,marking:0}
const axes=new Set(), turns=new Set()
let crossDrains=0,crossCovers=0,diagonalFixtures=0,paintChecked=0,steepProbes=0
const bridgeStops=new Set()
for(const seed of [0,1,2,5,42,2025,0xffffffff]){
  const survey=createSurvey(seed,world(seed)), {frame,root}=survey
  turns.add(frame.turn)
  const plan=townPlan(root,0,0)
  const addresses=new Map()
  const probe=(u,v)=>{
    const ij=frame.tileOfDisplay(...frame.pointToDisplay(toQ(u),toQ(v)))
    addresses.set(ij.join('/'),ij)
  }
  for(const offset of [120,plan.streets.find(s=>s.v<0).v,plan.streets.at(-1).v]){
    const street=plan.streets.find(s=>s.v===offset), u=(street.lo+street.hi)/2
    probe(u,streetV(root,0,u,offset))
    probe(u+36,streetV(root,0,u+36,offset))
  }
  const bridge=plan.crossings.find(c=>c.bridge)
  const arms=plan.crossings.filter(c=>!c.bridge)
  const diagonal=arms.slice().sort((a,b)=>Math.abs(b.endU-b.u)-Math.abs(a.endU-a.u))[0]
  const otherBank=arms.find(c=>c.to===bridge.from&&c.endU===bridge.u)
  for(const c of [bridge,diagonal,otherBank]){
    const a=streetV(root,0,c.u,c.from), b=streetV(root,0,c.endU,c.to)
    for(const t of [.1,.42,.72,.93])probe(c.u+(c.endU-c.u)*t,a+(b-a)*t)
  }

  const owners=new Set()
  for(const [i,j] of addresses.values()){
    const {bounds,ribbons}=window(survey,i,j)
    const placements=gutterPlacements(survey,bounds,ribbons)
    const expanded=gutterPlacements(survey,bounds,window(survey,i,j,30).ribbons)
    const signature=({kind,u,v,marking})=>`${kind}/${u.toFixed(6)}/${v.toFixed(6)}/${marking}`
    assert.deepEqual(placements.map(signature).sort(),expanded.map(signature).sort(),
      `unstable ribbon stations for seed ${seed}, tile ${i},${j}`)
    const crosses=ribbons.filter(r=>r.axis==='cross')
    for(const rib of crosses){
      const section=rib.cross.sections.find(s=>s.id===rib.id)
      if(rib.cross.span){
        bridgeStops.add(`${seed}/${rib.id}`)
        const stop=rib.id.endsWith('/south')?section.a:section.b
        assert.ok(placements.every(p=>p.ribbon!==rib||Math.abs(p.v-stop)>4),`drain at bridge stop ${rib.id}`)
      }
      const du=rib.cross.span?0:(rib.cross.endU-rib.cross.u)/(rib.cross.vHi-rib.cross.vLo)
      const grade=Math.abs(section.yb-section.ya)/((section.b-section.a)*Math.hypot(1,du))
      if(grade>.03001){
        assert.ok(placements.every(p=>p.ribbon!==rib),`detail placed on steep cross arm ${rib.id}`)
      }
    }
    const ordinary=placements.find(p=>p.ribbon.axis==='cross'&&!p.ribbon.cross.span)?.ribbon
    if(ordinary){
      // Steepen a real, occupied arm to exercise the slope rejection even
      // when the generated approaches happen to be mild in these seeds.
      const v0=ordinary.pts[0].v
      const steep={...ordinary,pts:ordinary.pts.map(p=>({...p,y:p.y+.065*(p.v-v0)}))}
      assert.equal(gutterPlacements(survey,bounds,[steep]).length,0,'detail placed on a steep ribbon')
      steepProbes++
    }
    for(const p of placements){
      assert.ok(!owners.has(signature(p)),`duplicate utility placement at seed ${seed}, tile ${i},${j}`)
      owners.add(signature(p))
      const rd=roadAt(root,p.u,p.v)
      assert.equal(rd.id,p.ribbon.id)
      assert.ok(!rd.isBridge&&rd.dist+p.halfWidth<rd.halfW)
      assert.ok((p.ribbon.juncs??[]).every(mouth=>Math.abs(mouth.u-p.u)>(mouth.swHw??mouth.hw)+1.5))
      if(p.kind==='drain')assert.ok(Math.abs(rd.halfW-rd.dist-.46)<.09,'drain wandered from curb')
      else assert.ok(Math.abs(rd.dist-1.46)<.06,'manhole left its travel lane')
      axes.add(p.ribbon.axis)
      if(p.ribbon.axis==='cross'){
        const c=p.ribbon.cross
        assert.ok(p.v>c.vLo+4.6&&p.v<c.vHi-4.6,'fixture close to a painted mouth')
        if(p.kind==='drain')crossDrains++
        else crossCovers++
        if(c.endU!==c.u)diagonalFixtures++
      }
      counts[p.kind]++
      if(p.marking)counts.marking++
    }
    const result=geometry(survey,bounds,ribbons)
    assert.deepEqual(result,geometry(survey,bounds,ribbons),'non-repeatable gutter mesh')
    assert.equal(result.collision.length+result.levels.length,0,'utility covers modified collision/support')
    const detail=triangles(result.meshes)
    assert.equal(detail.length,placements.reduce((sum,p)=>sum+(p.kind==='drain'?20:86+(p.marking?4:0)),0))
    assert.equal(triangles(result.meshes,M.print).length,2*placements.filter(p=>p.kind==='drain').length)
    widest=Math.max(widest,detail.length)
    assert.ok(detail.length<=1500,'utility detail exceeded the triangle budget')
    for(const {data,detail:lod} of result.meshes){
      assert.equal(lod,1)
      for(let n=0;n<data.length;n+=stride){
        assert.ok(Math.abs(data[n])<18&&Math.abs(data[n+2])<18,'tile seam split a fixture')
        assert.ok(data[n+4]>.97,'detail normal does not face up along its road')
      }
    }
    if(!detail.length)continue
    const full=compileV3Tile(survey,i,j,true).tile
    const road=triangles(full.meshes.filter(m=>!m.detail),M.asphalt)
    const installed=new Set(triangles(full.meshes.filter(m=>m.detail===1)).map(t=>JSON.stringify(t)))
    const paint=triangles(full.meshes,M.paint,0xd4d0bb)
    if(paint.length&&crosses.length){
      const armDetail=triangles(geometry(survey,bounds,crosses).meshes)
      if(armDetail.length)paintChecked++
      for(const t of armDetail){
        const center=t[0].map((_,i)=>(t[0][i]+t[1][i]+t[2][i])/3)
        for(const [x,y,z] of [...t,center])assert.ok(asphaltY(paint,x,z)<y-.025,'cross-arm utility overlaps road paint')
      }
    }
    for(const t of detail){
      assert.ok(installed.has(JSON.stringify(t)),'full compiler dropped a gutter triangle')
      const center=t[0].map((_,i)=>(t[0][i]+t[1][i]+t[2][i])/3)
      for(const [x,y,z] of [...t,center]){
        const gap=y-asphaltY(road,x,z)
        assert.ok(gap>.002&&gap<.035,`detail lift ${gap} at seed ${seed}, tile ${i},${j}`)
        minLift=Math.min(minLift,gap)
        maxLift=Math.max(maxLift,gap)
      }
    }
    if(seed===42){
      const proxy=compileV3Tile(survey,i,j,false).tile
      const far=new Set(triangles(proxy.meshes).map(t=>JSON.stringify(t)))
      assert.ok(detail.every(t=>!far.has(JSON.stringify(t))),'utility detail leaked into the proxy')
    }
  }
}
assert.deepEqual([...axes].sort(),['back','cross','ew'])
assert.equal(turns.size,4,'fixtures must cover the four display rotations')
assert.ok(counts.drain>100&&counts.cover>30&&counts.marking>10,`weak sample coverage: ${JSON.stringify(counts)}`)
assert.ok(crossDrains>=60&&crossCovers>=5&&diagonalFixtures>=20&&paintChecked>=10&&bridgeStops.size>=12&&steepProbes>=10,
  `weak cross-arm sample: ${crossDrains} grates, ${crossCovers} covers, ${diagonalFixtures} diagonal, ${paintChecked} painted tiles, ${bridgeStops.size} bridge stops, ${steepProbes} steep probes`)
console.log(`gutters ok: ${counts.drain} grates and ${counts.cover} covers (${crossDrains} and ${crossCovers} on cross arms), ${counts.marking} markings, ${widest} max triangles/tile; ${(minLift*1000).toFixed(1)}–${(maxLift*1000).toFixed(1)} mm above compiled asphalt`)
