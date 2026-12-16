import {estateIdentity} from '../architecture.js'
import {key,stream} from '../world-seed.js'
import {M,FX,PI,Q,at,flat,box,local,seeded,rand,vary,quad,triangle,pavingBlock} from '../geometry.js'
import {footingMask,footpath} from '../footpath.js'
import {scatterLitter} from '../details/litter.js'
import {frontage} from './frontage.js'
import {mudShoulder} from './shoulder.js'
import {repair,bed} from './outside.js'
import {house} from './houses.js'
import {skyline} from './skyline.js'
import {grassFan} from '../vegetation/understory.js'

const roadLevel=-.071,edge=18

// The same asphalt crosses every tile boundary. Thirteen texture repeats
// per block keep UVs in phase even when the origin is moved. The silt
// fades out at the crossings and along the outermost seam.
function roadStrip(start,end,curb,outer,horizontal,from,to,verge){
  const n=Math.ceil((end-start)/.73),direction=Math.sign(outer-curb)
  // Snap four existing stations to the ends of the splays. Neither the
  // number of road segments nor any neighbouring random draws change.
  const pins=new Map()
  if(verge)for(const t of verge.ends)pins.set(Math.round((t-start)*n/(end-start)),t)
  const emit=(a,b,c)=>{
    const pts=direction===(horizontal?-1:1)?[a,b,c]:[a,c,b]
    const scale=13/(2*edge)
    triangle(...pts,0x696865,M.asphalt,FX.wet,roadLevel,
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
  const [dx,dz,stone]=brick?[.36,.18,0x7e807d]:estateIdentity(grid.seed).court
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
      cells.set(i+'/'+j,cell)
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
      const color=repair?(brick?0x89867d:0x8f8c83):stone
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
    const cell=cells.get(i+'/'+j)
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
    return z<-d+depth?pave(walk-z,x,exact):yard(x,z,exact)
  }
  seeded(seed,()=>{
    const supports=footingMask(context.flatMap(p=>p.type==='streetLine'?[-5,0,13].map(t=>({
      type:'lamp',x:p.x+Math.sin(p.yaw)*t,z:p.z+Math.cos(p.yaw)*t})):p))
    if(hasNorth){
      north=wideWalk(a,east,back,true,seed^0xd29a7,supports,hasWest,hasEast)
      roadStrip(-edge,edge,back,-edge,true,a,east,north)
    }
    if(hasWest){
      west=wideWalk(back,south,a,false,seed^0x7b113,mask,hasNorth,hasSouth)
      roadStrip(back,south,a,-edge,false,back,south,west)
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
export function townGround({roads,lots,seed,chunk=false},context){
  if(chunk)return blockGround(lots[0],seed,context)
  const mask=footingMask(context),samplers=[],kerbs=[],borders=new Map()
  const props=footingMask(context.filter(p=>p.type!=='highStreet'))
  const wear={holes:[],market:false,free:(x,z)=>Math.abs(x)<72&&Math.abs(z)<72?1:0}
  flat(0,-.18,0,810,810,0x726559,M.soil)
  const pave=(x,z,w,l,angle,surface,key,kerbSide=0,walk=0)=>{
    const c=Math.cos(angle),s=Math.sin(angle)
    local(x,0,z,angle,()=>{
      const pathSeed=seed^Math.imul(key,196613)
      const h=footpath({borders,width:w,length:l,seed:pathSeed,surface,grass:.64,
        frontage:walk?frontage(context,pathSeed,w,kerbSide,walk,props):null,
        damage:surface==='stone'?.49:.39,kerbSide},mask)
      samplers.push((a,b,exact)=>h(c*(a-x)-s*(b-z),s*(a-x)+c*(b-z),exact))
    })
  }
  for(const [k,{x,z,width:w,length:d}] of roads.entries()){
    if(w<6&&d>w){
      pave(x,z,w,d,0,'stone',k+1)
      continue
    }
    // The patched tarmac sits below the sidewalks. An intersecting street
    // terminates exactly at the carriageway's edge.
    const broad=d>8&&w>d
    const shoulder=broad?(d-5.28)*.5:0
    const cuts=Math.ceil(Math.max(w,d)/6.42)
    for(let i=0;i<cuts;i++){
      const X=w>d?x+w*((i+.5)/cuts-.5):x,Z=w>d?z:z+d*((i+.5)/cuts-.5)
      const a=w>d?w/cuts:w,b=w>d?d-2*shoulder:d/cuts
      if((d<8||w<d)&&rand()<.64)repair(X-a/2,X+a/2,Z-b/2,Z+b/2,-.071,true,wear)
      else flat(X,-.071,Z,a,b,vary(0x626360,rand(.93,1.054)),M.asphalt,FX.wet)
    }
    if(broad){
      const fixed=context.find(p=>p.type==='townLine')?.stations.map(u=>[u,z+d/2-.64,.52,.49])??[]
      for(const s of [-1,1]){
        const curb=z+s*d/2,openings=roads.filter(r=>r.width<r.length&&
          Math.abs(r.z-s*r.length/2-curb)<.01).map(r=>[r.x,r.width/2])
        samplers.push(mudShoulder({a:x-w/2,b:x+w/2,curb,side:s,width:shoulder,
          level:-.071,seed:seed^Math.imul(k+s,67681),openings,fixed}))
      }
    }
    samplers.push((a,b)=>Math.abs(a-x)<=w/2&&Math.abs(b-z)<=d/2?bed(wear.holes,a,b,-.071):null)
  }
  for(const [i,lot] of lots.entries()){
    const {a,b,back,front,j}=lot,w=b-a,d=front-back
    const s=j<2?1:-1,z=s>0?front:back,x=(a+b)/2
    const walk=lot.kind==='shops'||lot.kind==='corner'?Math.min(4.28,d/3):0
    const depth=lot.kind==='market'?d-.24:Math.min(walk?5.66:4.28,d/3)
    const extent=w-.24
    // Face paving follows each street's actual orientation. Even the
    // market court is a single watertight bed beneath its portable stalls.
    const start=z-s*.12
    for(let u=a+5.4;u<b-2;u+=14.37)kerbs.push([u,z,-s])
    pave(x,start-s*depth/2,depth,extent,Q,lot.kind==='market'?'stone':j%2?'square':'brick',128+i,-s,walk)
    const rest=d-depth-.24
    if(rest>.01){
      const rear=d>22?3.48:0
      if(rear)pave(x,start-s*(depth+rest-rear/2),rear,extent,Q,'stone',256+i,s)
      const nz=Math.ceil((rest-rear)/5.3),nx=Math.ceil(extent/5.72)
      const dx=extent/nx,dz=(rest-rear)/nz
      flat(x,0,start-s*(depth+(rest-rear)/2),extent,rest-rear,0x6b5942,M.plain,FX.rainwater)
      for(let u=0;u<nx;u++)for(let v=0;v<nz;v++){
        const left=a+.12+u*dx,mid=start-s*(depth+(v+.5)*dz)
        if(rand()<.54)repair(left,left+dx,mid-dz/2,mid+dz/2,0,false,wear)
        else flat(left+dx/2,0,mid,dx,dz,0x785c42,M.soil,FX.earth)
      }
    }
    const rim=(x,z,angle,length,key)=>local(x,0,z,angle,()=>seeded(seed^key,()=>{
      const n=Math.ceil(length/1.19),step=length/n
      for(let k=0;k<n;k++)box(0,-.052,(k+.5)*step-length/2,.12,.104,step-.006,vary(0x988d7d),M.stone)
    }))
    rim(x,front-.06,Q,w,523+i)
    rim(x,back+.06,Q,w,741+i)
    rim(a+.06,(back+front)/2,0,d-.24,320+i)
    rim(b-.06,(back+front)/2,0,d-.24,969+i)
    // Vertical asphalt against a raised lane must not leave a bright seam.
    for(const t of [-1,1]){
      const X=t<0?a:b,Z=t<0?back:front
      quad([X,-.086,back],[X,-.086,front],[X,0,front],[X,0,back],0x655e52,M.stone)
      quad([a,-.086,Z],[b,-.086,Z],[b,0,Z],[a,0,Z],0x655e52,M.stone)
    }
  }
  const height=(x,z,exact=false)=>{
    for(const sample of samplers){
      const h=sample(x,z,exact)
      if(h!=null)return h
    }
    return null
  }
  scatterLitter({seed,context,height,kerbs})
  borders.clear()
  return height
}

export function townBackdrop(){
  for(let i=0;i<4;i++)local(0,0,0,i*Q,()=>{
    for(const x of [-59,-30,0,30,59]){
      house(x+rand(-.7,.7),rand(82,89),PI+rand(-.04,.04),0,Math.floor(rand(3,7)),rand()<.34?5:7,true,9.4)
    }
  })
  skyline()
}
