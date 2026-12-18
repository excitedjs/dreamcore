import {estateIdentity} from '../architecture.js'
import {key,stream} from '../world-seed.js'
import {M,FX,PI,Q,at,flat,local,seeded,rand,vary,quad,triangle,pavingBlock} from '../geometry.js'
import {footingMask,footpath} from '../footpath.js'
import {scatterLitter} from '../details/litter.js'
import {grassFan} from '../vegetation/understory.js'

const roadLevel=-.071,edge=18

// The same asphalt crosses every tile boundary. Thirteen texture repeats
// per block keep UVs in phase even when the origin is moved. The silt
// fades out at the crossings and along the outermost seam.
function roadStrip(start,end,curb,outer,horizontal,from,to,verge){
  const n=Math.ceil((end-start)/.73),direction=Math.sign(outer-curb)
  const arterial=Math.abs(curb-outer)>=5.4
  const roadCol=arterial?0x464744:0x838077
  // Snap four existing stations to the ends of the splays. Neither the
  // number of road segments nor any neighbouring random draws change.
  const pins=new Map()
  if(verge)for(const t of verge.ends)pins.set(Math.round((t-start)*n/(end-start)),t)
  const emit=(a,b,c)=>{
    const pts=direction===(horizontal?-1:1)?[a,b,c]:[a,c,b]
    const scale=13/(2*edge)
    triangle(...pts,roadCol,M.asphalt,FX.wet,roadLevel,
      pts.flatMap(([x,,z])=>[x*scale,z*scale]),pts.map(p=>p[3]))
  }
  let last
  for(let i=0;i<=n;i++){
    const x=pins.get(i)??start+(end-start)*i/n
    const inner=curb-(verge?.reach(x)??0)
    const wash=Math.max(0,Math.min(1,x-from,to-x))*rand(.32,.97)
    const point=(d,f)=>horizontal?[x,roadLevel,d,f]:[d,roadLevel,x,f]
    const reach=Math.min(Math.abs(outer-inner)*.55,rand(.29,1.06))
    const row=[point(inner,wash),point(inner+direction*reach,0),point(outer,0)]
    if(last)for(let j=0;j<2;j++){
      emit(last[j],row[j],row[j+1])
      emit(row[j+1],last[j+1],last[j])
    }
    last=row
  }
}

// Clear 3-tier road markings:
// - Tier 1 Arterial (motor carriageway >= 4.2 m): yellow center divider, white edge lines, stop line & zebra crossing.
// - Tier 2 Secondary Side Street (< 4.2 m): pale concrete slab expansion seams, NO yellow lane lines or crosswalks.
function roadMarkings(start,end,curb,outer,horizontal,verge,hasCross){
  const totalW=Math.abs(curb-outer)
  const roadW=totalW-(verge?1.66:0)
  const dir=Math.sign(outer-curb)
  const mid=outer-dir*(roadW*.5), y=roadLevel+.004
  if(totalW<5.4){
    // Secondary concrete/cement side street: subtle transverse slab joints every 4.6 m.
    for(let t=start+2.2;t<end-1.4;t+=4.6){
      if(horizontal)flat(t,y,mid,.06,Math.max(.5,roadW-.4),0x626059,M.stone)
      else flat(mid,y,t,Math.max(.5,roadW-.4),.06,0x626059,M.stone)
    }
    return
  }
  // Tier 1 Main Arterial: yellow center line (solid near intersection, dashed mid-block) + white outer edge lines.
  const dash=2.5, gap=3.1, pitch=dash+gap
  const lo=start+(hasCross?6.2:1.2), hi=end-1.0
  // White carriageway edge lines separating motor lanes from shoulders/kerbs.
  for(const side of [-1,1]){
    const eo=mid+side*(roadW*.5-.26)
    if(horizontal)flat((lo+hi)*.5,y,eo,Math.max(1,hi-lo),.09,0xb4afa0,M.paint)
    else flat(eo,y,(lo+hi)*.5,.09,Math.max(1,hi-lo),0xb4afa0,M.paint)
  }
  // Solid yellow approach divider near arterial crossing, dashed yellow along mid-block.
  if(hasCross&&lo+4.5<hi){
    for(const s of [-.085,.085]){
      if(horizontal)flat(lo+2.2,y,mid+s,4.4,.095,0xc7a03d,M.paint)
      else flat(mid+s,y,lo+2.2,.095,4.4,0xc7a03d,M.paint)
    }
  }
  for(let t=lo+(hasCross?5.4:0);t+dash<=hi;t+=pitch){
    if(horizontal)flat(t+dash*.5,y,mid,dash,.12,0xc7a03d,M.paint)
    else flat(mid,y,t+dash*.5,.12,dash,0xc7a03d,M.paint)
  }
  if(hasCross&&roadW>=4.0){
    // White stop line + zebra crosswalk bars at arterial intersections.
    const stopAt=start+5.1
    if(horizontal)flat(stopAt,y,mid,.32,roadW-.4,0xc4bfb0,M.paint)
    else flat(mid,y,stopAt,roadW-.4,.32,0xc4bfb0,M.paint)
    const barW=.34, barLen=2.25, stripes=Math.max(4,Math.floor((roadW-.7)/.76))
    const span=(stripes-1)*.76
    const crossAt=start+2.75
    for(let k=0;k<stripes;k++){
      const off=-span*.5+k*.76
      if(horizontal)flat(crossAt,y,mid+off,barLen,barW,0xc2bdb0,M.paint)
      else flat(mid+off,y,crossAt,barW,barLen,0xc2bdb0,M.paint)
    }
  }
}

// A pair of 45-degree returns shortens the walk before each crossing.
// The asphalt, the cut stones and the walker's height use the same outline.
function wideWalk(from,to,curb,horizontal,seed,mask,startRoad=true,endRoad=true){
  if(curb+edge<3.9)return null
  const width=1.66,lip=.13,start=from+(startRoad?.48:0),end=to-(endRoad?.48:0)
  const straightStart=start+(startRoad?width:0),straightEnd=end-(endRoad?width:0)
  const mid=(straightStart+straightEnd)/2,half=(straightEnd-straightStart)/2,sign=horizontal?1:-1
  const reach=t=>Math.max(0,Math.min(width,startRoad?t-start:width,endRoad?end-t:width))
  let pave
  seeded(seed,()=>local(horizontal?mid:curb,0,horizontal?curb:mid,horizontal?Q:0,()=>{
    const point=(x,z,h=0)=>[x*sign,h,z]
    function face(a,b){
      quad(a,b,[b[0],-.082,b[2]],[a[0],-.082,a[2]],0x71695e,M.stone)
    }
    const depth=width-lip,n=Math.ceil(2*half/1.08)
    for(let i=0;i<n;i++){
      flat(sign*(depth+lip/2),0,half*((2*i+1)/n-1),lip,2*half/n,vary(0x999383),M.stone)
    }
    for(const x of [depth,width])face(point(x,-half),point(x,half))
    for(const s of [-1,1]){
      if(s<0?!startRoad:!endRoad)continue
      const corner=point(0,s*half)
      const cut=t=>point(t*width,s*(half+width*(1-t)))
      face(corner,cut(1))
      for(let k=0;k<4;k++){
        const a=cut(k/4),b=cut((k+1)/4)
        triangle(corner,...(sign===s?[a,b]:[b,a]),vary(0x918b7b),M.stone)
        face(a,b)
      }
    }
    local(sign*depth/2,0,0,0,()=>{
      pave=footpath({width:depth,length:2*half,surface:'stone',seed,kerbSide:sign,
        damage:.47,grass:.32},mask)
    })
  }))
  return {ends:[start,straightStart,straightEnd,end],reach,height(t,x){
    const u=curb-x
    if(u<0||u>reach(t))return roadLevel
    if(u>=width-lip||Math.abs(t-mid)>=half)return 0
    return pave(sign*(u-(width-lip)/2),t-mid)??0
  }}
}

// Larger salvaged slabs behind the detailed brick walk. Each course shares
// the same soil bed, including the patches where several slabs are missing.
function court(left,right,back,front,mask,market,borders,seed){
  const w=right-left,d=front-back,nx=Math.round(w/.94),nz=Math.round(d/.61)
  const dx=w/nx,dz=d/nz,phase=stream(key(seed,'wear'))(0,2*PI),rows=[]
  flat((left+right)/2,0,(back+front)/2,w,d,0x776550,M.plain,FX.rainwater)
  const bed=-.013
  const corner=(x,z)=>[x,bed,z,.46+.25*Math.sin(x*1.18+phase)+.21*Math.cos(z*1.76)]
  const soil=(a,b,c)=>triangle(a,b,c,0x785c42,M.soil,FX.earth,0,
    [a,b,c].flatMap(([x,,z])=>[x/2.6,z/2.6]),[a[3],b[3],c[3]])
  for(let j=0;j<nz;j++){
    const z=back+(j+.5)*dz,row=[],offset=j%2?.5:0
    const course=key(seed,'course/'+j)
    rows.push(row)
    let a=left
    for(let i=0;i<nx+offset;i++){
      const slab=key(course,'slab/'+i),fit=stream(key(slab,'fit'))
      const b=i+1>=nx+offset?right:left+(i+1-offset+fit(-.086,.086))*dx
      const x=(a+b)*.5,gap=fit(.005,.010),u=(b-a)*.5-gap,v=dz*.5-gap
      const A=corner(a,z+dz/2),B=corner(b,z+dz/2),C=corner(b,z-dz/2),D=corner(a,z-dz/2)
      soil(A,B,C);soil(C,D,A)
      const [wx,,wz]=at(x,0,z)
      // Keep the outer slab courses level where adjoining lots meet.
      const fixed=mask(wx,wz)<1||a===left||b===right||j===0||j===nz-1
      const wear=.48*Math.sin(x*1.21+phase)+.39*Math.cos(z*1.47)+.24*Math.sin(z*.71-x)
      // A new fixture must only level its own footing.
      seeded(key(slab,'damage'),()=>{
        const missing=!fixed&&rand()+wear>(market?1.34:1.08)
        const y=missing?bed:fixed?0:rand(-.005,.002)
        const cell={end:b,y}
        row.push(cell)
        if(!missing){
          const p=(s,t)=>[x+u*s,y,z+v*t]
          const points=[p(-1,1),p(1,1),p(1,-1)]
          if(!fixed&&rand()<.57)points.push(p(rand(-.91,-.41),-1),p(-1,rand(-.91,-.23)))
          else points.push(p(-1,-1))
          borders.set(cell,points)
          pavingBlock(points,vary(rand()<.23?0x958773:0x83827d),x,z,u,v,rand(),rand())
        }else if(rand()<.28){
          local(x+u*.62,bed,z+v*.62,rand(0,2*PI),()=>grassFan(.225,rand(.064,.15),vary(0x798347)))
        }
      })
      a=b
    }
  }
  return (x,z,exact)=>{
    const row=rows[Math.min(nz-1,Math.max(0,Math.floor((z-back)/dz)))]
    const cell=row.find(r=>x<=r.end)??row.at(-1)
    if(exact){
      const points=borders.get(cell)
      if(!points)return bed
      for(let i=0,j=points.length-1;i<points.length;j=i++){
        const [a,,b]=points[j],[c,,d]=points[i]
        if((c-a)*(z-b)>(d-b)*(x-a))return bed
      }
    }
    return cell.y
  }
}

// An estate uses one world-anchored bond across all of its tiles. Slabs are
// clipped at tile and lane edges, not restarted at each streaming boundary.
function estateCourt(left,right,back,front,mask,grid,brick=false){
  if(right-left<1e-6||front-back<1e-6)return null
  // Tier 3 Internal Estate Pedestrian/Bicycle Path (warm terracotta brick promenade vs concrete court).
  const [dx,dz,stone]=brick?[.36,.18,0xa86c54]:estateIdentity(grid.seed).court
  const bed=-.013,cells=new Map()
  const phase=stream(key(grid.seed,'estate/court-wear'))(0,2*PI)
  flat((left+right)/2,0,(back+front)/2,right-left,front-back,0x776f62,M.plain,FX.rainwater)
  flat((left+right)/2,bed,(back+front)/2,right-left,front-back,0x746f63,M.soil,FX.earth)
  const z0=Math.floor((back+grid.z)/dz),z1=Math.ceil((front+grid.z)/dz)
  for(let j=z0;j<z1;j++){
    const shift=(j%2+2)%2*.5
    const x0=Math.floor((left+grid.x)/dx-shift),x1=Math.ceil((right+grid.x)/dx-shift)
    for(let i=x0;i<x1;i++){
      const A=(i+shift)*dx-grid.x,B=A+dx,C=j*dz-grid.z,D=C+dz
      const a=Math.max(left,A),b=Math.min(right,B),c=Math.max(back,C),d=Math.min(front,D)
      if(b-a<1e-7||d-c<1e-7)continue
      const x=(a+b)/2,z=(c+d)/2,[wx,,wz]=at(x,0,z)
      const id=key(grid.seed,(brick?'lane/':'court/')+i+'/'+j)
      const r=stream(key(id,'wear')),paint=stream(key(id,'stone'))
      const fixed=mask(wx,wz)<1||a===left||b===right||c===back||d===front
      // The same slow-changing wash groups missing pieces rather than
      // distributing bright sockets evenly over the whole yard.
      const weather=.5+.5*Math.sin((i+shift)*dx*.61+phase)*Math.cos(j*dz*.71-phase*.7)
      const missing=!fixed&&r()<(brick?.04:.08+.06*weather)
      const y=missing?bed:fixed?0:r(-.005,.002),cell={y,points:null}
      cells.set((j+8192)*16384+(i+8192),cell)
      if(missing){
        if(!brick&&r()<.018)seeded(key(id,'joint-grass'),()=>
          local(x,bed,z,rand(0,2*PI),()=>grassFan(.20,rand(.065,.13),vary(0x75804c))))
        continue
      }
      // Never move the outside of a clipped course: neighbouring tiles share
      // both the bond and its colour, even when rendered separately.
      const gap=brick?.003:.006,aa=a+(Math.abs(a-A)<1e-6?gap:0),bb=b-(Math.abs(b-B)<1e-6?gap:0)
      const cc=c+(Math.abs(c-C)<1e-6?gap:0),dd=d-(Math.abs(d-D)<1e-6?gap:0)
      if(bb<=aa||dd<=cc)continue
      const repair=paint()<.08
      const color=repair?(brick?0x8e6f5d:0x8f8c83):stone
      const chip=!fixed&&r()<(brick?.01:.035)
      const cut=chip?Math.min(bb-aa,dd-cc)*r(.12,.26):0
      const points=[[aa,y,dd],[bb,y,dd],[bb,y,cc]]
      if(chip)points.push([aa+cut,y,cc],[aa,y,cc+cut])
      else points.push([aa,y,cc])
      cell.points=points
      pavingBlock(points,vary(color,paint(.94,1.06)),x,z,(b-a)/2,(d-c)/2,(i%17)/17,(j%19)/19)
      // A few hairline fractures sit on the same supported plane as the slab.
      if(!fixed&&!brick&&r()<.014){
        const u=(bb-aa)*.22,v=(dd-cc)*.33,t=.006,Y=y+.0004
        quad([x-u,Y,z+v],[x-u+t,Y,z+v],[x+u+t,Y,z-v],[x+u,Y,z-v],0x5f625e,M.stone)
      }
    }
  }
  return (x,z,exact=false)=>{
    const j=Math.floor((Math.min(z,front-1e-7)+grid.z)/dz),shift=(j%2+2)%2*.5
    const i=Math.floor((Math.min(x,right-1e-7)+grid.x)/dx-shift)
    const cell=cells.get((j+8192)*16384+(i+8192))
    if(!cell)return 0
    if(exact&&cell.points){
      const points=cell.points
      for(let i=0,j=points.length-1;i<points.length;j=i++){
        const [a,,b]=points[j],[c,,d]=points[i]
        if((c-a)*(z-b)>(d-b)*(x-a))return bed
      }
    }
    return cell.y
  }
}

function blockGround(lot,seed,context){
  const {b,front,j,kind,turn=j===1?2:0}=lot
  const hasNorth=(lot.north??Math.max(0,lot.back+edge))>0
  const hasWest=(lot.west??Math.max(0,lot.a+edge))>0
  const hasEast=(lot.east??0)>0,hasSouth=(lot.south??0)>0
  // Older planners used .12 as a placeholder when no road was present.
  const a=hasWest?lot.a:-edge,back=hasNorth?lot.back:-edge,east=b,south=front,lip=.13
  const innerLeft=a+(hasWest?lip:0),innerRight=east-(hasEast?lip:0)
  const innerBack=back+(hasNorth?lip:0),innerFront=south-(hasSouth?lip:0)
  const mask=footingMask(context),cx=(innerLeft+innerRight)/2,cz=(innerBack+innerFront)/2
  const c=[1,0,-1,0][turn],s=[0,1,0,-1][turn]
  const w=(s?innerFront-innerBack:innerRight-innerLeft)/2
  const d=(s?innerRight-innerLeft:innerFront-innerBack)/2
  const depth=kind==='market'?3.82:3.24,walk=-d+depth/2
  const borders=new Map()
  let pave,yard,north,west
  const estateAreas=[]
  function sample(x,z,exact=false){
    if(Math.abs(x)>w+1e-8||Math.abs(z)>d+1e-8)return null
    if(lot.estate){
      const area=estateAreas.find(p=>x>=p.left-1e-8&&x<=p.right+1e-8&&z>=p.back-1e-8&&z<=p.front+1e-8)
      return area?.height(x,z,exact)??0
    }
    if(kind==='park'||kind==='school')return 0
    return z<-d+depth?pave(walk-z,x,exact):yard(x,z,exact)
  }
  seeded(seed,()=>{
    const supports=footingMask(context.flatMap(p=>p.type==='streetLine'?[-5,13].map(t=>({
      type:'lamp',x:p.x+Math.sin(p.yaw)*t,z:p.z+Math.cos(p.yaw)*t})):p))
    if(hasNorth){
      north=wideWalk(a,east,back,true,seed^0xd29a7,supports,hasWest||!!lot.westTaper,hasEast||!!lot.eastTaper)
      roadStrip(-edge,edge,back,-edge,true,a,east,north)
      roadMarkings(a,east,back,-edge,true,north,hasWest)
    }
    if(hasWest){
      west=wideWalk(back,south,a,false,seed^0x7b113,mask,hasNorth||!!lot.northTaper,hasSouth||!!lot.southTaper)
      roadStrip(back,south,a,-edge,false,back,south,west)
      roadMarkings(back,south,a,-edge,false,west,hasNorth)
    }
    const face=(x,z,X,Z)=>quad([x,-.082,z],[X,-.082,Z],[X,0,Z],[x,0,z],0x776f60,M.stone)
    function rim(x,z,w,d){
      const n=Math.ceil(Math.max(w,d)/1.13)
      for(let k=0;k<n;k++){
        const t=(k+.5)/n-.5
        flat(x+(w>d?t*w:0),0,z+(d>w?t*d:0),w>d?w/n:w,d>w?d/n:d,vary(0xa09a8a),M.stone)
      }
    }
    if(hasNorth){face(a,back,east,back);rim((a+east)/2,back+lip/2,east-a,lip)}
    if(hasSouth){face(east,south,a,south);rim((a+east)/2,south-lip/2,east-a,lip)}
    if(hasWest){face(a,south,a,back);rim(a+lip/2,(innerBack+innerFront)/2,lip,innerFront-innerBack)}
    if(hasEast){face(east,back,east,south);rim(east-lip/2,(innerBack+innerFront)/2,lip,innerFront-innerBack)}
    local(cx,0,cz,turn*Q,()=>{
      if(lot.estate){
        const grid={x:36*(lot.i??0)+cx,z:36*(lot.row??0)+cz,seed:lot.estateSeed??lot.family??0}
        const add=(left,right,back,front,brick=false)=>{
          const height=estateCourt(left,right,back,front,mask,grid,brick)
          if(height)estateAreas.push({left,right,back,front,height})
        }
        const lane=lot.lane
        if(lane&&lane.width>0&&(lane.axis==='x'||lane.axis==='z')){
          const alongZ=lane.axis==='z',center=lane.center-(alongZ?cx:cz)
          const lo=Math.max(alongZ?-w:-d,center-lane.width/2)
          const hi=Math.min(alongZ?w:d,center+lane.width/2)
          if(lo<hi){
            if(alongZ){add(-w,lo,-d,d);add(lo,hi,-d,d,true);add(hi,w,-d,d)}
            else {add(-w,w,-d,lo);add(-w,w,lo,hi,true);add(-w,w,hi,d)}
          }else add(-w,w,-d,d)
        }else add(-w,w,-d,d)
      }else if(kind==='park'){
        // Three distinct 1995 county pocket-park ground layouts (matching block-proxy.js
        // in the exact same turn*Q frame — zero 90° flip on LOD switch!).
        const pv=lot.parkVariant??0
        const rectG=(x0,x1,z0,z1,col,mat,fx=0)=>{
          if(x1>x0&&z1>z0)flat((x0+x1)*.5,0,(z0+z1)*.5,x1-x0,z1-z0,col,mat,fx)
        }
        const grassZones=[]
        if(pv===0){
          // Variant 0: Old-Tree Pavilion Court — exact non-overlapping partition (matches block-proxy.js).
          const zSplit=d*.22, xSplit=-w*.22
          rectG(-w,-1.35,-d,zSplit,0x9b8e70,M.soil)
          rectG(-1.35,1.35,-d,zSplit,0x87857c,M.stone,FX.wet)
          rectG(1.35,w,-d,zSplit,0x677c43,M.moss); grassZones.push([1.35,w,-d,zSplit])
          rectG(-w,xSplit,zSplit,d,0x677c43,M.moss); grassZones.push([-w,xSplit,zSplit,d])
          rectG(xSplit,w,zSplit,d,0x9b8e70,M.soil)
        }else if(pv===1){
          // Variant 1: Ping-Pong & Chess Yard — exact non-overlapping partition (matches block-proxy.js).
          const xL=Math.min(-1.5,-w*.26), zE=Math.min(d,-d+5.2)
          rectG(-w,xL,-d,d,0x687d44,M.moss); grassZones.push([-w,xL,-d,d])
          rectG(xL,-1.5,-d,d,0xa09174,M.soil)
          rectG(-1.5,1.5,-d,zE,0x86847b,M.stone,FX.wet)
          rectG(-1.5,1.5,zE,d,0xa09174,M.soil)
          rectG(1.5,w,-d,d,0xa09174,M.soil)
        }else{
          // Variant 2: Shaded Pocket Garden — exact non-overlapping cross-walk partition (matches block-proxy.js).
          rectG(-w,-1.3,-d,-1.1,0x667b42,M.moss); grassZones.push([-w,-1.3,-d,-1.1])
          rectG(1.3,w,-d,-1.1,0x667b42,M.moss); grassZones.push([1.3,w,-d,-1.1])
          rectG(-w,-1.3,1.1,d,0x667b42,M.moss); grassZones.push([-w,-1.3,1.1,d])
          rectG(1.3,w,1.1,d,0x667b42,M.moss); grassZones.push([1.3,w,1.1,d])
          rectG(-1.3,1.3,-d,-1.1,0x88867d,M.stone,FX.wet)
          rectG(-1.3,1.3,1.1,d,0x88867d,M.stone,FX.wet)
          rectG(-w,w,-1.1,1.1,0x88867d,M.stone,FX.wet)
        }
        const gr=stream(key(seed,'park/grass'))
        for(let n=0;n<36;n++){
          const z=grassZones[n%grassZones.length]
          const gx=gr(z[0]+.6,z[1]-.6), gz=gr(z[2]+.6,z[3]-.6)
          if(Math.abs(gx)<1.6||Math.abs(gz)<1.4&&pv===2)continue
          const [wx,,wz]=at(gx,0,gz)
          if(mask(wx,wz)<1)continue
          local(gx,.005,gz,gr(0,2*PI),()=>grassFan(gr(.48,.88),gr(.16,.38),vary(0x6c8444)))
        }
      }else if(kind==='school'){
        // 1990s schoolyard: packed cinder/earth playground in front, concrete apron behind.
        const split=Math.max(-d+4,d-12.5)
        flat(0,0,(-d+split)*.5,2*w,split+d,0xa19276,M.soil)
        flat(0,0,(split+d)*.5,2*w,d-split,0x86847b,M.stone,FX.wet)
      }else{
        // Only the internal transition separates the two paving beds.
        face(-w,-d+depth,w,-d+depth)
        local(0,0,walk,Q,()=>{
          pave=footpath({borders,width:depth,length:2*w,seed:seed^0xc5749,surface:'brick',
            damage:.53,grass:.25,kerbSide:1},mask)
        })
        yard=court(-w,w,-d+depth,d,mask,kind==='market',borders,key(seed,'court'))
      }
      // Use the same bench and ice-cart scatter as the authored compound.
      // In the street frame, only a genuine road supplies a kerb.
      const kerbs=[]
      if(!lot.estate){
        const sides=[hasNorth,hasWest,hasSouth,hasEast]
        if(sides[turn])kerbs.push([w*.43,-d,1])
        if(sides[(turn+2)%4])kerbs.push([-w*.43,d,-1])
      }
      scatterLitter({seed,context,height:sample,yard:!!lot.estate,kerbs})
      borders.clear()
    })
  })
  return (x,z)=>{
    if(Math.max(Math.abs(x),Math.abs(z))>edge+1e-8)return null
    if(hasNorth&&z<back)return north?.height(x,z)??roadLevel
    if(hasWest&&x<a)return west?.height(z,x)??roadLevel
    if((!hasWest&&x<=-edge+1e-8)||(!hasNorth&&z<=-edge+1e-8)||
       (!hasEast&&x>=edge-1e-8)||(!hasSouth&&z>=edge-1e-8))return 0
    return sample(c*(x-cx)-s*(z-cz),s*(x-cx)+c*(z-cz))??0
  }
}

// The plan partitions the ground; do not draw a second pavement under a
// crossing. Each frontage and each narrow side street has a separate bond.
export function townGround({lots,seed},context){
  return blockGround(lots[0],seed,context)
}
