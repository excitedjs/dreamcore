import assert from 'node:assert/strict'
import {begin,finish,FX,M,stride} from '../../src/world/geometry.js'
import {emitBridgeLife} from '../../src/world/v3/bridge-life.js'
import {compileV3Tile} from '../../src/world/v3/compile.js'
import {createSurvey} from '../../src/world/v3/county.js'
import {fromQ,toQ} from '../../src/world/v3/frame.js'
import {townPlan} from '../../src/world/v3/plan.js'
import {bridgesInBounds,ROAD_LIFT} from '../../src/world/v3/roads.js'
import {world} from '../../src/world/v3/seed.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {gapSaddleU,valleyAxisV} from '../../src/world/v3/watershed.js'

function triangles(meshes){
  const result=[]
  for(const {data,index,detail} of meshes){
    for(let i=0;i<index.length;i+=3){
      const points=Array.from(index.subarray(i,i+3),v=>Array.from(data.subarray(v*stride,v*stride+8)))
      result.push({points,mat:data[index[i]*stride+11],fx:data[index[i]*stride+12],detail})
    }
  }
  return result
}

function emit(survey,bounds,bridges){
  begin()
  emitBridgeLife(survey,bounds,bridges)
  const result=finish()
  assert.equal(result.collision.length+result.levels.length+result.stand.length,0,'bridge decorations added physics')
  return result.meshes
}

function enumerate(survey,bounds,extra=6){
  const {frame,root}=survey
  const [u0,v0]=frame.pointToSurvey(bounds.x0,bounds.z0).map(fromQ)
  const [u1,v1]=frame.pointToSurvey(bounds.x1,bounds.z1).map(fromQ)
  return bridgesInBounds(root,Math.min(u0,u1)-extra,Math.max(u0,u1)+extra,Math.min(v0,v1)-extra,Math.max(v0,v1)+extra)
}

function vertexKey([x,y,z],bounds){
  return `${bounds.cx+toQ(x)}/${toQ(y)}/${bounds.cz+toQ(z)}`
}

function signature({points,mat,fx}){
  return `${mat}/${fx}/${JSON.stringify(points.map(p=>p.slice(0,3)))}`
}

const turns=new Set(), kinds=new Set()
let tileCount=0,maxTriangles=0,wetFaces=0,railFaces=0,jointFaces=0,sharedEdges=0
for(const seed of [0,2,5,24,42]){
  const survey=createSurvey(seed,world(seed)), {frame,root}=survey
  turns.add(frame.turn)
  const address=(u,v)=>frame.tileOfDisplay(...frame.pointToDisplay(toQ(u),toQ(v)))
  const urban=townPlan(root,0,0).crossings.find(c=>c.bridge)
  for(const [id,u] of [['bridge/urban/0/0',urban.u],['bridge/0/-1',gapSaddleU(root,0,-1)]]){
    const v=valleyAxisV(root,0,u)
    const br=bridgesInBounds(root,u-1,u+1,v-1,v+1).find(b=>b.id===id)
    assert.ok(br,`missing ${id} at seed ${seed}`)
    const y=fromQ(toQ(br.deckY)+toQ(ROAD_LIFT))
    const addresses=new Map()
    for(const du of [-4,0,4])for(let dv=-36;dv<=36;dv+=3){
      const ij=address(br.us+du,br.axisV+dv)
      addresses.set(ij.join('/'),ij)
    }
    const unique=new Set(), edges=new Map()
    for(const [i,j] of addresses.values()){
      const bounds=frame.tileBoundsDisplay(i,j), label=`${seed} ${id} tile ${i},${j}`
      const bridges=enumerate(survey,bounds).filter(b=>b.id===id)
      const meshes=emit(survey,bounds,bridges)
      assert.deepEqual(meshes,emit(survey,bounds,enumerate(survey,bounds,28).filter(b=>b.id===id)),
        `${label} varied with streaming halo`)
      const detail=triangles(meshes)
      if(!detail.length)continue
      tileCount++
      maxTriangles=Math.max(maxTriangles,detail.length)
      assert.ok(detail.length<=1600,`${label} too many triangles (${detail.length})`)
      const seam=new Set()
      for(const t of detail){
        const {points,mat,fx}=t
        assert.equal(t.detail,1)
        assert.ok(points.flat().every(Number.isFinite),`${label} non-finite mesh data`)
        const keys=points.map(p=>vertexKey(p,bounds))
        const triangleKey=keys.slice().sort().join('|')
        assert.ok(!unique.has(triangleKey),`${label} duplicated a bridge face on a tile seam`)
        unique.add(triangleKey)
        assert.ok(Math.hypot(...points[0].slice(3,6))>.99,`${label} degenerate face`)
        for(const [x,h,z] of points){
          assert.ok(Math.abs(x)<=18&&Math.abs(z)<=18,`${label} unbounded decoration`)
          const [U,V]=frame.pointToSurvey(bounds.cx+toQ(x),bounds.cz+toQ(z)).map(fromQ)
          assert.ok(V>=br.bridgeV0&&V<=br.bridgeV1&&Math.abs(U-br.us)<br.halfW+.27,`${label} detail out of span`)
          if(mat===M.asphalt){
            assert.ok(Math.abs(h-y-.007)<.001,`${label} misplaced expansion seam`)
            assert.ok(Math.abs(U-br.us)<br.halfW-.1,`${label} expansion seam extended past asphalt`)
          }else if(h>y-.001){
            assert.ok(Math.abs(U-br.us)>br.halfW-.021,`${label} obstruction inside the bridge lane`)
            assert.ok(h<y+1.04,`${label} decoration exceeded the parapet`)
          }
          if(mat===M.moss)assert.ok(h<=br.stageY+.5&&h>=br.stageY-.35,`${label} no actual water to stain the pier`)
        }
        if(mat===M.moss&&fx===FX.wet)wetFaces++
        if(mat===M.iron&&points.every(p=>p[1]>y+.88))railFaces++
        if(mat===M.asphalt)jointFaces++
        kinds.add(mat)
        for(let k=0;k<3;k++){
          const m=(k+1)%3, a=points[k],b=points[m]
          if(a[1]>y+.65&&((Math.abs(a[0])===18&&a[0]===b[0])||(Math.abs(a[2])===18&&a[2]===b[2]))){
            seam.add([keys[k],keys[m]].sort().join('|'))
          }
        }
      }
      for(const key of seam){
        if(edges.has(key))sharedEdges++
        edges.set(key,true)
      }
      if(seed===42){
        const full=compileV3Tile(survey,i,j,true).tile
        const proxy=compileV3Tile(survey,i,j,false).tile
        const placed=new Set(triangles(full.meshes.filter(m=>m.detail===1)).map(signature))
        const distant=new Set(triangles(proxy.meshes).map(signature))
        const floor=createSupportSampler(full.support)
        for(const t of detail){
          assert.ok(placed.has(signature(t)),`${label} detail absent in full compiler`)
          assert.ok(!distant.has(signature(t)),`${label} detail leaked into proxy`)
          if(t.mat===M.asphalt){
            const [x,h,z]=t.points[0].slice(0,3).map((_,axis)=>(t.points[0][axis]+t.points[1][axis]+t.points[2][axis])/3)
            const base=floor(x,z)
            assert.ok(Math.abs(base-y)<1e-9,`${label} expansion joint altered the certified deck`)
            assert.ok(h-base>.005&&h-base<.009,`${label} expansion joint not flush to the deck`)
          }
        }
      }
    }
  }
}
assert.equal(turns.size,4)
assert.deepEqual([...kinds].sort((a,b)=>a-b),[M.asphalt,M.stone,M.iron,M.moss].sort((a,b)=>a-b))
assert.ok(tileCount>=24&&wetFaces>=16&&railFaces>=100&&jointFaces>=30&&sharedEdges>=15,
  `weak bridge coverage (${tileCount} tiles, ${wetFaces} damp, ${railFaces} rail, ${jointFaces} joint faces, ${sharedEdges} seam edges)`)
console.log(`bridge-life ok: ${tileCount} tiles, ${maxTriangles} peak detail triangles, ${wetFaces} damp faces, ${sharedEdges} shared seam edges`)
