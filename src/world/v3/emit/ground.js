// Sole synchronous v3 geometry emitter bridging solved tile plans to geometry.js (RFC §4.4).
// Consumes the EXACT clipped structural triangles, vertical walls, unique caps, and padded barriers.
// Proxy LOD merges all detail-0 geometry into EXACTLY ONE mesh with zero physics/levels/lights!
import {begin,finish,triangle,quad,box,solid,local,stride,M,FX} from '../../geometry.js'
import {Q} from '../limits.js'
import {packSupport} from '../support.js'

const ROLE_STYLE={
  road:{col:0x52534f,mat:M.asphalt,fx:FX.wet},
  sidewalk:{col:0x8a8780,mat:M.stone,fx:FX.wet},
  terrace:{col:0x86837a,mat:M.stone,fx:0},
  yard:{col:0x8b8679,mat:M.stone,fx:0},
  stairTread:{col:0x8c8779,mat:M.stone,fx:0},
  stairLanding:{col:0x868276,mat:M.stone,fx:0},
  natural:{col:0x62773e,mat:M.moss,fx:0},
  water:{col:0x4e6b62,mat:M.plain,fx:FX.pool},
  retaining:{col:0x6d695e,mat:M.stone,fx:0},
  riser:{col:0x777367,mat:M.stone,fx:0},
  cheek:{col:0x747064,mat:M.stone,fx:0},
}

// Merge multiple geometry.js detail-0 batches into ONE single proxy mesh (RFC §4.4 & §6.4).
function mergeMeshesToOne(meshes){
  if(meshes.length<=1)return meshes
  let totalFloats=0, totalIdx=0
  for(const m of meshes){totalFloats+=m.data.length;totalIdx+=m.index.length}
  const data=new Float32Array(totalFloats)
  const verts=totalFloats/stride
  const index=verts>65535?new Uint32Array(totalIdx):new Uint16Array(totalIdx)
  let fOff=0, iOff=0, vBase=0
  for(const m of meshes){
    data.set(m.data,fOff)
    for(let k=0;k<m.index.length;k++)index[iOff+k]=m.index[k]+vBase
    vBase+=m.data.length/stride
    fOff+=m.data.length
    iOff+=m.index.length
  }
  return [{data,index,detail:0}]
}

// Emit one clipped v3 tile in either full (proxy=false) or proxy (proxy=true) LOD.
export function emitGroundTile(tilePlan,proxy=false){
  const {cxQ,czQ,tris,walls,caps=[],barriers=[]}=tilePlan
  const toLocal=(xQ,yQ,zQ)=>[(xQ-cxQ)/Q,yQ/Q,(zQ-czQ)/Q]

  begin({diagnostics:false})
  const supportTris=[]

  // 1. Structural ground/road/stair faces (identical boundary vertices in BOTH full and proxy!).
  for(const ft of tris){
    const st=ROLE_STYLE[ft.role]??ROLE_STYLE.terrace
    const a=toLocal(...ft.tri[0]), b=toLocal(...ft.tri[1]), c=toLocal(...ft.tri[2])
    const uv=[a[0]/4,a[2]/4,b[0]/4,b[2]/4,c[0]/4,c[2]/4]
    triangle(a,b,c,ft.col??st.col,st.mat,st.fx,0,uv)
    if(!proxy){
      supportTris.push({
        tri:ft.tri.map(([xQ,yQ,zQ])=>[xQ-cxQ,yQ,zQ-czQ]),
        passable:ft.passable!==false,
        isStair:ft.role==='stairTread'||ft.role==='stairLanding',
      })
    }
  }

  // 2. Vertical retaining, riser, and cheek closure faces (strict half-open ownership!).
  for(const w of walls){
    const st=ROLE_STYLE[w.role]??ROLE_STYLE.retaining
    const ax=(w.a[0]-cxQ)/Q, az=(w.a[1]-czQ)/Q
    const bx=(w.b[0]-cxQ)/Q, bz=(w.b[1]-czQ)/Q
    const loA=w.yLoA/Q, hiA=w.yHiA/Q, loB=w.yLoB/Q, hiB=w.yHiB/Q
    const dA=hiA-loA, dB=hiB-loB
    if(dA<=1e-5&&dB<=1e-5)continue
    if(dA<=1e-5){
      triangle([ax,loA,az],[bx,loB,bz],[bx,hiB,bz],st.col,st.mat)
    }else if(dB<=1e-5){
      triangle([ax,loA,az],[bx,loB,bz],[ax,hiA,az],st.col,st.mat)
    }else{
      quad([ax,loA,az],[bx,loB,bz],[bx,hiB,bz],[ax,hiA,az],st.col,st.mat)
    }
  }

  // 3. Uniquely owned visible parapet/cheek caps (strict half-open clip — ZERO coplanar duplicates across seams!).
  for(const cap of caps){
    const ax=(cap.a[0]-cxQ)/Q, az=(cap.a[1]-czQ)/Q
    const bx=(cap.b[0]-cxQ)/Q, bz=(cap.b[1]-czQ)/Q
    const dx=bx-ax, dz=bz-az, len=Math.hypot(dx,dz)
    if(len<1e-4)continue
    const mx=(ax+bx)*0.5, mz=(az+bz)*0.5
    const yaw=Math.atan2(dx,dz)
    const thick=cap.thickQ/Q
    const yTop=cap.visibleCapTopQ/Q, yBot=cap.visibleCapBotQ/Q
    const ch=yTop-yBot, cy=(yTop+yBot)*0.5
    local(mx,cy,mz,yaw,()=>box(0,0,0,thick,ch,len,0x8a8579,M.stone))
  }

  // 4. Padded continuous safety collision barriers (full detail ONLY — never emitted in proxy!).
  if(!proxy){
    for(const bar of barriers){
      const ax=(bar.a[0]-cxQ)/Q, az=(bar.a[1]-czQ)/Q
      const bx=(bar.b[0]-cxQ)/Q, bz=(bar.b[1]-czQ)/Q
      const dx=bx-ax, dz=bz-az, len=Math.hypot(dx,dz)
      if(len<1e-4)continue
      const mx=(ax+bx)*0.5, mz=(az+bz)*0.5
      const yaw=Math.atan2(dx,dz)
      const thick=bar.thickQ/Q
      const yLo=bar.yLoQ/Q, yHi=bar.yHiQ/Q
      const h=yHi-yLo, cy=(yLo+yHi)*0.5
      local(mx,cy,mz,yaw,()=>solid(0,0,0,thick,h,len+0.08,false))
    }
  }

  const built=finish()
  const meshes=proxy?mergeMeshesToOne(built.meshes):built.meshes
  const support=proxy?null:packSupport(supportTris)
  return {
    meshes,
    collision:proxy?[]:built.collision,
    levels:proxy?[]:built.levels,
    lights:proxy?[]:built.lights,
    contacts:proxy?[]:built.contacts,
    clocks:proxy?[]:built.clocks,
    support,
  }
}
