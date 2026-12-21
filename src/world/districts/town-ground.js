import {estateIdentity} from '../architecture.js'
import {key,stream} from '../world-seed.js'
import {M,FX,PI,Q,at,flat,box,solid,local,seeded,rand,vary,quad,triangle,pavingBlock} from '../geometry.js'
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
  const datum=at(0,0,0)[1]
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
    const h=pave(sign*(u-(width-lip)/2),t-mid)
    return h==null?0:h-datum
  }}
}

// Subtract axis-aligned stairwell cutouts from a flat ground rectangle so recessed
// descending stairs open cleanly through the upper yard paving with zero floating roof.
function subtractHoles(x0,x1,z0,z1,holes){
  let rects=[[x0,x1,z0,z1]]
  if(!holes||!holes.length)return rects
  for(const [hx0,hx1,hz0,hz1] of holes){
    const next=[]
    for(const [a,b,c,d] of rects){
      if(b<=hx0+1e-4||a>=hx1-1e-4||d<=hz0+1e-4||c>=hz1-1e-4){next.push([a,b,c,d]);continue}
      if(c<hz0-1e-4)next.push([a,b,c,hz0])
      if(d>hz1+1e-4)next.push([a,b,hz1,d])
      const yc=Math.max(c,hz0), yd=Math.min(d,hz1)
      if(yd>yc+1e-4){
        if(a<hx0-1e-4)next.push([a,hx0,yc,yd])
        if(b>hx1+1e-4)next.push([hx1,b,yc,yd])
      }
    }
    rects=next
  }
  return rects
}

function inAnyHole(x,z,holes,pad=0){
  if(!holes||!holes.length)return false
  for(const [hx0,hx1,hz0,hz1] of holes){
    if(x>=hx0-pad&&x<=hx1+pad&&z>=hz0-pad&&z<=hz1+pad)return true
  }
  return false
}

// Larger salvaged slabs behind the detailed brick walk. Each course shares
// the same soil bed, including the patches where several slabs are missing.
function court(left,right,back,front,mask,market,borders,seed,holes){
  const w=right-left,d=front-back,nx=Math.round(w/.94),nz=Math.round(d/.61)
  const dx=w/nx,dz=d/nz,phase=stream(key(seed,'wear'))(0,2*PI),rows=[]
  for(const [rx0,rx1,rz0,rz1] of subtractHoles(left,right,back,front,holes))
    flat((rx0+rx1)/2,0,(rz0+rz1)/2,rx1-rx0,rz1-rz0,0x776550,M.plain,FX.rainwater)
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
      const cut=inAnyHole(x,z,holes,.04)
      if(!cut){
        const A=corner(a,z+dz/2),B=corner(b,z+dz/2),C=corner(b,z-dz/2),D=corner(a,z-dz/2)
        soil(A,B,C);soil(C,D,A)
      }
      const [wx,,wz]=at(x,0,z)
      // Keep the outer slab courses level where adjoining lots meet.
      const fixed=mask(wx,wz)<1||a===left||b===right||j===0||j===nz-1
      const wear=.48*Math.sin(x*1.21+phase)+.39*Math.cos(z*1.47)+.24*Math.sin(z*.71-x)
      // A new fixture must only level its own footing.
      seeded(key(slab,'damage'),()=>{
        const missing=cut||(!fixed&&rand()+wear>(market?1.34:1.08))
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
        }else if(!cut&&rand()<.28){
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
function estateCourt(left,right,back,front,mask,grid,brick=false,holes){
  if(right-left<1e-6||front-back<1e-6)return null
  // Tier 3 Internal Estate Pedestrian/Bicycle Path (warm terracotta brick promenade vs concrete court).
  const [dx,dz,stone]=brick?[.36,.18,0xa86c54]:estateIdentity(grid.seed).court
  const bed=-.013,cells=new Map()
  const phase=stream(key(grid.seed,'estate/court-wear'))(0,2*PI)
  for(const [rx0,rx1,rz0,rz1] of subtractHoles(left,right,back,front,holes)){
    flat((rx0+rx1)/2,0,(rz0+rz1)/2,rx1-rx0,rz1-rz0,0x776f62,M.plain,FX.rainwater)
    flat((rx0+rx1)/2,bed,(rz0+rz1)/2,rx1-rx0,rz1-rz0,0x746f63,M.soil,FX.earth)
  }
  const z0=Math.floor((back+grid.z)/dz),z1=Math.ceil((front+grid.z)/dz)
  for(let j=z0;j<z1;j++){
    const shift=(j%2+2)%2*.5
    const x0=Math.floor((left+grid.x)/dx-shift),x1=Math.ceil((right+grid.x)/dx-shift)
    for(let i=x0;i<x1;i++){
      const A=(i+shift)*dx-grid.x,B=A+dx,C=j*dz-grid.z,D=C+dz
      const a=Math.max(left,A),b=Math.min(right,B),c=Math.max(back,C),d=Math.min(front,D)
      if(b-a<1e-7||d-c<1e-7)continue
      const x=(a+b)/2,z=(c+d)/2,[wx,,wz]=at(x,0,z)
      if(inAnyHole(x,z,holes,.04)){cells.set((j+8192)*16384+(i+8192),{y:bed,points:null});continue}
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

function bilinear(c,x,z){
  const u=Math.max(0,Math.min(1,(x+edge)/(2*edge))), v=Math.max(0,Math.min(1,(z+edge)/(2*edge)))
  return (1-u)*(1-v)*c[0]+u*(1-v)*c[1]+(1-u)*v*c[2]+u*v*c[3]
}

// Sloped bilinear urban road + sloped sidewalk + blue-stone retaining wall for rolling hillside towns.
function rampRoad(start,end,curb,outer,horizontal,relB,hasCross,swFrom=start){
  const totalW=Math.abs(curb-outer)
  const wide=totalW>=3.9, arterial=totalW>=5.4
  const roadCol=arterial?0x464744:0x838077
  const swW=wide?1.66:0, inner=curb-swW
  const roadW=totalW-swW, mid=outer+roadW*.5
  const uvScale=13/(2*edge)
  // Build clean split stations including swFrom so crossing stays full asphalt with zero seam.
  const pts=[start]
  const n=Math.max(4,Math.ceil((end-start)/2.25))
  for(let i=1;i<n;i++)pts.push(start+(end-start)*i/n)
  pts.push(end)
  if(swFrom>start+1e-4&&swFrom<end-1e-4)pts.push(swFrom)
  pts.sort((a,b)=>a-b)
  const ts=pts.filter((v,k)=>k===0||v-pts[k-1]>1e-4)
  for(let i=1;i<ts.length;i++){
    const t0=ts[i-1], t1=ts[i], inSw=wide&&t0>=swFrom-1e-4
    const edgeIn=inSw?inner:curb
    if(horizontal){
      const y00=roadLevel+relB(t0,outer), y10=roadLevel+relB(t1,outer)
      const y01=roadLevel+relB(t0,edgeIn), y11=roadLevel+relB(t1,edgeIn)
      quad([t0,y01,edgeIn],[t1,y11,edgeIn],[t1,y10,outer],[t0,y00,outer],roadCol,M.asphalt,FX.wet,roadLevel,
        [t0*uvScale,outer*uvScale,t1*uvScale,edgeIn*uvScale])
      if(inSw){
        const s00=relB(t0,inner), s10=relB(t1,inner), s01=relB(t0,curb), s11=relB(t1,curb)
        quad([t0,s01,curb],[t1,s11,curb],[t1,s10,inner],[t0,s00,inner],0x8a8780,M.stone,FX.wet)
        quad([t0,y01-.01,inner],[t1,y11-.01,inner],[t1,s10,inner],[t0,s00,inner],0x71695e,M.stone)
      }
      if(t0>=swFrom-1e-4){
        const e0=(inSw?relB(t0,curb):y01), e1=(inSw?relB(t1,curb):y11)
        if(e0<0||e1<0)quad([t0,Math.min(0,e0)-.10,curb],[t1,Math.min(0,e1)-.10,curb],[t1,0,curb],[t0,0,curb],0x6f6b5f,M.stone)
        if(e0>0||e1>0)quad([t1,0,curb],[t0,0,curb],[t0,Math.max(0,e0),curb],[t1,Math.max(0,e1),curb],0x6f6b5f,M.stone)
      }
    }else{
      const y00=roadLevel+relB(outer,t0), y01=roadLevel+relB(outer,t1)
      const y10=roadLevel+relB(edgeIn,t0), y11=roadLevel+relB(edgeIn,t1)
      quad([outer,y01,t1],[edgeIn,y11,t1],[edgeIn,y10,t0],[outer,y00,t0],roadCol,M.asphalt,FX.wet,roadLevel,
        [outer*uvScale,t0*uvScale,edgeIn*uvScale,t1*uvScale])
      if(inSw){
        const s00=relB(inner,t0), s01=relB(inner,t1), s10=relB(curb,t0), s11=relB(curb,t1)
        quad([inner,s01,t1],[curb,s11,t1],[curb,s10,t0],[inner,s00,t0],0x8a8780,M.stone,FX.wet)
        quad([inner,y11-.01,t1],[inner,y10-.01,t0],[inner,s00,t0],[inner,s01,t1],0x71695e,M.stone)
      }
      const e0=(inSw?relB(curb,t0):y10), e1=(inSw?relB(curb,t1):y11)
      if(e0<0||e1<0)quad([curb,Math.min(0,e1)-.10,t1],[curb,Math.min(0,e0)-.10,t0],[curb,0,t0],[curb,0,t1],0x6f6b5f,M.stone)
      if(e0>0||e1>0)quad([curb,0,t0],[curb,0,t1],[curb,Math.max(0,e1),t1],[curb,Math.max(0,e0),t0],0x6f6b5f,M.stone)
    }
  }
  // Sloped road markings (yellow dashed centerline on arterials, concrete slab joints on side streets).
  if(arterial){
    const lo=Math.max(start,swFrom)+(hasCross?4.0:1.2), hi=end-1.0
    for(let t=lo;t+2.5<=hi;t+=5.6){
      if(horizontal){
        const y0=roadLevel+relB(t,mid)+.006, y1=roadLevel+relB(t+2.5,mid)+.006
        quad([t,y0,mid+.06],[t+2.5,y1,mid+.06],[t+2.5,y1,mid-.06],[t,y0,mid-.06],0xc7a03d,M.paint)
      }else{
        const y0=roadLevel+relB(mid,t)+.006, y1=roadLevel+relB(mid,t+2.5)+.006
        quad([mid-.06,y1,t+2.5],[mid+.06,y1,t+2.5],[mid+.06,y0,t],[mid-.06,y0,t],0xc7a03d,M.paint)
      }
    }
  }else{
    for(let t=Math.max(start,swFrom)+2.2;t<end-1.4;t+=4.6){
      const hw=Math.max(.5,roadW-.4)*.5
      if(horizontal){
        const y0=roadLevel+relB(t,mid-hw)+.005, y1=roadLevel+relB(t,mid+hw)+.005
        quad([t-.03,y1,mid+hw],[t+.03,y1,mid+hw],[t+.03,y0,mid-hw],[t-.03,y0,mid-hw],0x626059,M.stone)
      }else{
        const y0=roadLevel+relB(mid-hw,t)+.005, y1=roadLevel+relB(mid+hw,t)+.005
        quad([mid-hw,y0,t+.03],[mid+hw,y1,t+.03],[mid+hw,y1,t-.03],[mid-hw,y0,t-.03],0x626059,M.stone)
      }
    }
  }
  // Safety collision barrier along steep retaining curbs (|relB| >= 0.45 m) so nobody can clip underneath.
  for(let i=1;i<ts.length;i++){
    const t0=ts[i-1], t1=ts[i], tm=(t0+t1)*.5
    if(horizontal&&t0<swFrom-1e-4)continue
    const ym=horizontal?relB(tm,curb):relB(curb,tm)
    if(Math.abs(ym)<.45)continue
    const span=t1-t0, yLo=Math.min(0,ym)-.35, yHi=Math.max(0,ym)+(Math.abs(ym)>=.75?1.0:.12)
    const h=yHi-yLo, yc=(yLo+yHi)*.5
    if(horizontal)solid(tm,yc,curb+.10,span,h,.24)
    else solid(curb+.10,yc,tm,.24,h,span)
  }
}

// Self-sealing stone retaining skirt along an outer lot boundary to meet the bilinear road/terrain surface.
// When an entire edge has |relB| > 0.28 m, carve a monolithic walkable stone staircase (青石台阶)
// with solid grounded steps, solid cheek walls, exact retaining-wall joins (0 mm gap), and full colliders!
function edgeSkirt(start,end,fixed,horizontal,signOut,relB,stairs,mask){
    const yS=horizontal?relB(start,fixed):relB(fixed,start)
    const yE=horizontal?relB(end,fixed):relB(fixed,end)
    const center=(start+end)*.5, yCenter=(yS+yE)*.5
    let needStair=Math.min(Math.abs(yS),Math.abs(yE))>.28&&Math.sign(yS)===Math.sign(yE)&&Math.abs(yCenter)<3.2&&(end-start)>8
    const stairHW=1.45
    let mid=center, yMid=yCenter, stairDepth=Math.max(1.8,Math.min(3.4,Math.abs(yMid)*1.55))
    if(needStair&&mask){
      const clear=(t)=>{
        if(t-stairHW<start+1||t+stairHW>end-1)return false
        const yt=horizontal?relB(t,fixed):relB(fixed,t)
        const dMax=Math.max(1.8,Math.min(3.4,Math.abs(yt)*1.55))
        for(const du of [-1.55,0,1.55])for(const dp of [.35,1.0,1.75,dMax+.15]){
          const lx=horizontal?t+du:fixed-signOut*dp, lz=horizontal?fixed-signOut*dp:t+du
          const [wx,,wz]=at(lx,0,lz)
          if(mask(wx,wz)<1)return false
        }
        return true
      }
      const cands=[center]
      for(let d=1.5;d<(end-start)*.5-1.5;d+=1.5)cands.push(center-d,center+d)
      const found=cands.find(clear)
      if(found===undefined){needStair=false}
      else{
        mid=found
        yMid=horizontal?relB(mid,fixed):relB(fixed,mid)
        stairDepth=Math.max(1.8,Math.min(3.4,Math.abs(yMid)*1.55))
      }
    }
    if(needStair){
      stairs.push({horizontal,fixed,signOut,mid,hw:stairHW,depth:stairDepth,endY:yMid})
      const ySL=horizontal?relB(mid-stairHW,fixed):relB(fixed,mid-stairHW)
      const ySR=horizontal?relB(mid+stairHW,fixed):relB(fixed,mid+stairHW)
      const yBot=Math.min(0,yMid,ySL,ySR)-.45
      const yTop=Math.max(0,yMid,ySL,ySR)
      const steps=Math.max(3,Math.ceil(Math.abs(yMid)/.18))
      // Monolithic grounded stone steps: every step extends solidly down to yBot (zero floating sawtooth void!).
      for(let k=0;k<steps;k++){
        const f0=k/steps, f1=(k+1)/steps
        const yStep=yMid*(1-(k+.5)/steps)
        const d0=f0*stairDepth, d1=f1*stairDepth, dc=(d0+d1)*.5, dl=d1-d0
        const pos=fixed-signOut*dc, col=k%2?0x8e887a:0x827d70
        const topY=yStep+.02, bh=Math.max(.18,topY-yBot), yc=(topY+yBot)*.5
        if(horizontal)box(mid,yc,pos,stairHW*2+.04,bh,dl+.04,col,M.stone)
        else box(pos,yc,mid,dl+.04,bh,stairHW*2+.04,col,M.stone)
      }
      // Solid masonry cheek walls + full-height collision on BOTH sides of the stairwell (zero side gap!).
      const cwT=.18, cwLen=stairDepth+.16, cwMid=fixed-signOut*(stairDepth*.5+.04)
      const cwTop=yTop+.24, cwH=cwTop-yBot, cwYC=(cwTop+yBot)*.5
      const colTop=yTop+1.1, colH=colTop-yBot, colYC=(colTop+yBot)*.5
      for(const side of [-1,1]){
        const u=mid+side*(stairHW+cwT*.5)
        if(horizontal){
          box(u,cwYC,cwMid,cwT,cwH,cwLen,0x767266,M.stone)
          solid(u,colYC,cwMid,cwT+.06,colH,cwLen)
        }else{
          box(cwMid,cwYC,u,cwLen,cwH,cwT,0x767266,M.stone)
          solid(cwMid,colYC,u,cwLen,colH,cwT+.06)
        }
      }
    }
    // Build exact sorted stations splitting precisely at [mid-stairHW, mid+stairHW] so retaining walls
    // seal directly into the stair cheek walls with 0.000 mm gap!
    const n=Math.max(2,Math.ceil((end-start)/4.5))
    const rawPts=[start]
    for(let i=1;i<n;i++)rawPts.push(start+(end-start)*i/n)
    rawPts.push(end)
    if(needStair)rawPts.push(mid-stairHW,mid+stairHW)
    rawPts.sort((a,b)=>a-b)
    const ts=rawPts.filter((v,k)=>k===0||v-rawPts[k-1]>1e-4)
    for(let i=1;i<ts.length;i++){
      const t0=ts[i-1], t1=ts[i], tm=(t0+t1)*.5
      if(needStair&&tm>mid-stairHW&&tm<mid+stairHW)continue
      const y0=horizontal?relB(t0,fixed):relB(fixed,t0)
      const y1=horizontal?relB(t1,fixed):relB(fixed,t1)
      const ym=(y0+y1)*.5
      if(Math.max(Math.abs(y0),Math.abs(y1))<.02)continue
      if(y0<0||y1<0){
        const lo0=Math.min(0,y0)-.35, lo1=Math.min(0,y1)-.35
        if(horizontal){
          if(signOut>0)quad([t1,lo1,fixed],[t0,lo0,fixed],[t0,0,fixed],[t1,0,fixed],0x6f6b5f,M.stone)
          else quad([t0,lo0,fixed],[t1,lo1,fixed],[t1,0,fixed],[t0,0,fixed],0x6f6b5f,M.stone)
        }else{
          if(signOut>0)quad([fixed,lo0,t0],[fixed,lo1,t1],[fixed,0,t1],[fixed,0,t0],0x6f6b5f,M.stone)
          else quad([fixed,lo1,t1],[fixed,lo0,t0],[fixed,0,t0],[fixed,0,t1],0x6f6b5f,M.stone)
        }
      }
      if(y0>0||y1>0){
        const hi0=Math.max(0,y0)+.04, hi1=Math.max(0,y1)+.04
        if(horizontal){
          if(signOut>0)quad([t0,-.25,fixed],[t1,-.25,fixed],[t1,hi1,fixed],[t0,hi0,fixed],0x6f6b5f,M.stone)
          else quad([t1,-.25,fixed],[t0,-.25,fixed],[t0,hi0,fixed],[t1,hi1,fixed],0x6f6b5f,M.stone)
        }else{
          if(signOut>0)quad([fixed,-.25,t1],[fixed,-.25,t0],[fixed,hi0,t0],[fixed,hi1,t1],0x6f6b5f,M.stone)
          else quad([fixed,-.25,t0],[fixed,-.25,t1],[fixed,hi1,t1],[fixed,hi0,t0],0x6f6b5f,M.stone)
        }
      }
      if(Math.abs(ym)>=.45){
        const span=t1-t0, inOff=fixed-signOut*.11
        if(ym<0){
          if(Math.abs(ym)>=.75){
            if(horizontal)box(tm,.16,inOff,span,.32,.20,0x999282,M.stone)
            else box(inOff,.16,tm,.20,.32,span,0x999282,M.stone)
          }
          const yLo=Math.min(y0,y1)-.45, yHi=Math.abs(ym)>=.75?1.1:.10
          const h=yHi-yLo, yc=(yLo+yHi)*.5
          if(horizontal)solid(tm,yc,inOff,span,h,.26)
          else solid(inOff,yc,tm,.26,h,span)
        }else{
          const yLo=-.45, yHi=Math.max(y0,y1)+.8
          const h=yHi-yLo, yc=(yLo+yHi)*.5
          if(horizontal)solid(tm,yc,inOff,span,h,.26)
          else solid(inOff,yc,tm,.26,h,span)
        }
      }
    }
  }

function blockGround(lot,seed,context){
  const {b,front,j,kind,turn=j===1?2:0,corners}=lot
  const elev=lot.elev??0
  const hasSlope=!!corners&&(Math.max(...corners)-Math.min(...corners)>1e-4||Math.abs(corners[0]-elev)>1e-4)
  const relB=(x,z)=>hasSlope?bilinear(corners,x,z)-elev:0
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
  const datum=at(0,0,0)[1]
  const borders=new Map()
  let pave,yard,north,west
  const estateAreas=[], blockStairs=[]
  function sample(x,z,exact=false){
    if(Math.abs(x)>w+1e-8||Math.abs(z)>d+1e-8)return null
    if(lot.estate){
      const area=estateAreas.find(p=>x>=p.left-1e-8&&x<=p.right+1e-8&&z>=p.back-1e-8&&z<=p.front+1e-8)
      return area?.height(x,z,exact)??0
    }
    if(kind==='park'||kind==='school')return 0
    if(z<-d+depth){
      const h=pave(walk-z,x,exact)
      return h==null?null:h-datum
    }
    return yard(x,z,exact)
  }
  seeded(seed,()=>{
    const supports=footingMask(context.flatMap(p=>p.type==='streetLine'?[-5,13].map(t=>({
      type:'lamp',x:p.x+Math.sin(p.yaw)*t,z:p.z+Math.cos(p.yaw)*t})):p))
    if(hasNorth){
      if(hasSlope){
        rampRoad(-edge,edge,back,-edge,true,relB,hasWest,a)
      }else{
        north=wideWalk(a,east,back,true,seed^0xd29a7,supports,hasWest||!!lot.westTaper,hasEast||!!lot.eastTaper)
        roadStrip(-edge,edge,back,-edge,true,a,east,north)
        roadMarkings(a,east,back,-edge,true,north,hasWest)
      }
    }
    if(hasWest){
      if(hasSlope){
        rampRoad(back,south,a,-edge,false,relB,hasNorth,back)
      }else{
        west=wideWalk(back,south,a,false,seed^0x7b113,mask,hasNorth||!!lot.northTaper,hasSouth||!!lot.southTaper)
        roadStrip(back,south,a,-edge,false,back,south,west)
        roadMarkings(back,south,a,-edge,false,west,hasNorth)
      }
    }
    const face=(x,z,X,Z)=>quad([x,-.082,z],[X,-.082,Z],[X,0,Z],[x,0,z],0x776f60,M.stone)
    function rim(x,z,w,d){
      const n=Math.ceil(Math.max(w,d)/1.13)
      for(let k=0;k<n;k++){
        const t=(k+.5)/n-.5
        flat(x+(w>d?t*w:0),0,z+(d>w?t*d:0),w>d?w/n:w,d>w?d/n:d,vary(0xa09a8a),M.stone)
      }
    }
    if(hasNorth){if(!hasSlope)face(a,back,east,back);rim((a+east)/2,back+lip/2,east-a,lip)}
    if(hasSouth){if(!hasSlope)face(east,south,a,south);rim((a+east)/2,south-lip/2,east-a,lip)}
    if(hasWest){if(!hasSlope)face(a,south,a,back);rim(a+lip/2,(innerBack+innerFront)/2,lip,innerFront-innerBack)}
    if(hasEast){if(!hasSlope)face(east,back,east,south);rim(east-lip/2,(innerBack+innerFront)/2,lip,innerFront-innerBack)}
    // Self-sealing perimeter retaining skirts + walkable stone staircases on every non-same-parcel outer edge.
    if(hasSlope){
      const addSkirt=(s,e,f,h,so)=>edgeSkirt(s,e,f,h,so,relB,blockStairs,mask)
      if(!lot.sameS)addSkirt(a,east,south,true,1)
      if(!lot.sameE)addSkirt(back,south,east,false,1)
      if(!hasNorth&&!lot.sameN)addSkirt(a,east,-edge,true,-1)
      if(!hasWest&&!lot.sameW)addSkirt(back,south,-edge,false,-1)
    }
    // Convert recessed descending stairwells (endY < -0.05) into yard-frame cutout boxes
    // so upper yard paving opens cleanly above every descending staircase.
    const yardHoles=[]
    for(const st of blockStairs){
      if(st.endY>=-.05)continue
      const xA=st.horizontal?st.mid-st.hw:Math.min(st.fixed,st.fixed-st.signOut*st.depth)
      const xB=st.horizontal?st.mid+st.hw:Math.max(st.fixed,st.fixed-st.signOut*st.depth)
      const zA=st.horizontal?Math.min(st.fixed,st.fixed-st.signOut*st.depth):st.mid-st.hw
      const zB=st.horizontal?Math.max(st.fixed,st.fixed-st.signOut*st.depth):st.mid+st.hw
      const pts=[[xA,zA],[xB,zA],[xA,zB],[xB,zB]].map(([px,pz])=>[c*(px-cx)-s*(pz-cz),s*(px-cx)+c*(pz-cz)])
      yardHoles.push([
        Math.min(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[0])),
        Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[1]))
      ])
    }
    local(cx,0,cz,turn*Q,()=>{
      if(lot.estate){
        const grid={x:36*(lot.i??0)+cx,z:36*(lot.row??0)+cz,seed:lot.estateSeed??lot.family??0}
        const add=(left,right,back,front,brick=false)=>{
          const height=estateCourt(left,right,back,front,mask,grid,brick,yardHoles)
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
          if(x1<=x0||z1<=z0)return
          for(const [rx0,rx1,rz0,rz1] of subtractHoles(x0,x1,z0,z1,yardHoles))
            flat((rx0+rx1)*.5,0,(rz0+rz1)*.5,rx1-rx0,rz1-rz0,col,mat,fx)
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
          if(Math.abs(gx)<1.6||Math.abs(gz)<1.4&&pv===2||inAnyHole(gx,gz,yardHoles,.35))continue
          const [wx,,wz]=at(gx,0,gz)
          if(mask(wx,wz)<1)continue
          local(gx,.005,gz,gr(0,2*PI),()=>grassFan(gr(.48,.88),gr(.16,.38),vary(0x6c8444)))
        }
      }else if(kind==='school'){
        // 1990s county primary schoolyard (操场): red-ochre cinder track with lime lane lines,
        // grass/earth infield, concrete basketball court with painted court markings, sandpit & apron.
        const split=Math.max(-d+8,d-12.5)
        for(const [rx0,rx1,rz0,rz1] of subtractHoles(-w,w,-d,split,yardHoles))
          flat((rx0+rx1)*.5,0,(rz0+rz1)*.5,rx1-rx0,rz1-rz0,0xa68968,M.soil)
        for(const [rx0,rx1,rz0,rz1] of subtractHoles(-w,w,split,d,yardHoles))
          flat((rx0+rx1)*.5,0,(rz0+rz1)*.5,rx1-rx0,rz1-rz0,0x86847b,M.stone,FX.wet)
        // Outer cinder running track border + 3 faded lime-white lane lines around the playground.
        const py0=-d+3.0, py1=split-1.2, pmZ=(py0+py1)*.5, pD=py1-py0
        if(pD>6&&w>9){
          const tw=Math.min(w-3.2,14.2), th=Math.min(pD*.5-.5,6.8)
          // Concrete basketball court pad on the right half of the playground + lime court lines.
          const inW=Math.max(2,tw-2.8), inH=Math.max(1.8,th-2.4)
          const cw=Math.min(4.8,Math.max(3.2,inW*.46)), ch=Math.min(4.4,Math.max(2.8,inH*.82))
          const bcX=Math.min(tw-cw-2.2,Math.max(1.0,inW*.35))
          const hasCourt=bcX+cw<tw-1.2&&ch>2.2
          // Inner weathered grass/earth sports infield (cut cleanly around the basketball court so zero z-fighting!).
          if(inW>2.5&&inH>2.0){
            const infieldHoles=hasCourt?[...yardHoles,[bcX-cw-.05,bcX+cw+.05,pmZ-ch-.05,pmZ+ch+.05]]:yardHoles
            for(const [rx0,rx1,rz0,rz1] of subtractHoles(-inW,inW,pmZ-inH,pmZ+inH,infieldHoles))
              flat((rx0+rx1)*.5,.004,(rz0+rz1)*.5,rx1-rx0,rz1-rz0,0x738449,M.moss)
          }
          // 3 faded lime-white running track lanes along top & bottom straightaways.
          const line=(x0,z0,x1,z1)=>{
            if(inAnyHole((x0+x1)*.5,(z0+z1)*.5,yardHoles,.4))return
            const lw=Math.abs(x1-x0), ld=Math.abs(z1-z0)
            flat((x0+x1)*.5,.011,(z0+z1)*.5,Math.max(.07,lw),Math.max(.07,ld),0xd9d4c4,M.paint)
          }
          for(let lane=0;lane<3;lane++){
            const off=lane*.86
            const lx=tw-off, lz=th-off
            if(lx>2&&lz>1.5){
              line(-lx,pmZ-lz,lx,pmZ-lz)
              line(-lx,pmZ+lz,lx,pmZ+lz)
              line(-lx,pmZ-lz,-lx,pmZ+lz)
              line(lx,pmZ-lz,lx,pmZ+lz)
            }
          }
          if(hasCourt){
            for(const [rx0,rx1,rz0,rz1] of subtractHoles(bcX-cw,bcX+cw,pmZ-ch,pmZ+ch,yardHoles))
              flat((rx0+rx1)*.5,.006,(rz0+rz1)*.5,rx1-rx0,rz1-rz0,0x85847c,M.stone,FX.wet)
            line(bcX-cw+.25,pmZ-ch+.25,bcX+cw-.25,pmZ-ch+.25)
            line(bcX-cw+.25,pmZ+ch-.25,bcX+cw-.25,pmZ+ch-.25)
            line(bcX-cw+.25,pmZ-ch+.25,bcX-cw+.25,pmZ+ch-.25)
            line(bcX+cw-.25,pmZ-ch+.25,bcX+cw-.25,pmZ+ch-.25)
            line(bcX-cw+.25,pmZ,bcX+cw-.25,pmZ)
            // Free-throw paint rectangles at both ends.
            const kw=Math.min(1.5,cw*.45), kd=Math.min(1.6,ch*.42)
            for(const s of [-1,1]){
              const ez=pmZ+s*(ch-.25)
              line(bcX-kw,ez-s*kd,bcX+kw,ez-s*kd)
              line(bcX-kw,ez,bcX-kw,ez-s*kd)
              line(bcX+kw,ez,bcX+kw,ez-s*kd)
            }
          }
          // Long-jump sandpit (沙坑) with concrete curb border on the left side of infield.
          const sx=-Math.min(inW-2.0,Math.max(2.2,inW*.52)), sz=pmZ+inH*.28
          if(Math.abs(sx)<inW-.5&&!inAnyHole(sx,sz,yardHoles,.8)){
            flat(sx,.007,sz,3.4,2.0,0x7d7a70,M.stone)
            flat(sx,.010,sz,3.0,1.6,0xc7b58a,M.soil)
          }
          // Scattered perimeter weeds/grass along the track edge.
          const sr=stream(key(seed,'school/grass'))
          for(let k=0;k<24;k++){
            const gx=sr(-w+1.2,w-1.2), gz=sr(-d+1.0,split-.5)
            if(Math.abs(gx)<tw+.3&&Math.abs(gz-pmZ)<th+.3)continue
            if(inAnyHole(gx,gz,yardHoles,.4))continue
            const [wx,,wz]=at(gx,0,gz)
            if(mask(wx,wz)<1)continue
            local(gx,.005,gz,sr(0,2*PI),()=>grassFan(sr(.42,.78),sr(.14,.32),vary(0x6d8242)))
          }
        }
      }else{
        // Only the internal transition separates the two paving beds.
        face(-w,-d+depth,w,-d+depth)
        local(0,0,walk,Q,()=>{
          pave=footpath({borders,width:depth,length:2*w,seed:seed^0xc5749,surface:'brick',
            damage:.53,grass:.25,kerbSide:1},mask)
        })
        yard=court(-w,w,-d+depth,d,mask,kind==='market',borders,key(seed,'court'),yardHoles)
      }
      // Use the same bench and ice-cart scatter as the authored compound.
      // In the street frame, only a genuine road supplies a kerb.
      const kerbs=[]
      if(!lot.estate){
        const sides=[hasNorth,hasWest,hasSouth,hasEast]
        if(sides[turn])kerbs.push([w*.43,-d,1])
        if(sides[(turn+2)%4])kerbs.push([-w*.43,d,-1])
      }
      // A stairwell opening has no courtyard surface at the block datum.
      const litterHeight=(x,z,exact)=>inAnyHole(x,z,yardHoles,.04)?null:sample(x,z,exact)
      scatterLitter({seed,context,height:litterHeight,yard:!!lot.estate,kerbs,seatOnSurface:true})
      borders.clear()
    })
  })
  return (x,z)=>{
    if(Math.max(Math.abs(x),Math.abs(z))>edge+1e-8)return null
    if(hasNorth&&z<back){
      if(hasSlope){
        return relB(x,z)+(back+edge>=3.9&&x>=a&&z>=back-1.66?0:roadLevel)
      }
      return north?.height(x,z)??roadLevel
    }
    if(hasWest&&x<a){
      if(hasSlope){
        return relB(x,z)+(a+edge>=3.9&&x>=a-1.66?0:roadLevel)
      }
      return west?.height(z,x)??roadLevel
    }
    for(const st of blockStairs){
      const along=st.horizontal?x:z, perp=(st.fixed-(st.horizontal?z:x))*st.signOut
      if(Math.abs(along-st.mid)<=st.hw&&perp>=0&&perp<=st.depth){
        return st.endY*(1-perp/st.depth)
      }
    }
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
