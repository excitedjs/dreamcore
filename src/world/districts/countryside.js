import {M,FX,flat,quad,box,column,solid,seeded,rand,vary,local,bladeLeaf} from '../geometry.js'
import {grassFan,shrubSpray} from '../vegetation/understory.js'
import {key,stream} from '../world-seed.js'

const EDGE=18, ROAD=-.071
const clampWidth=n=>Math.max(0,Math.min(36,Number.isFinite(n)?n:0))

// The shared family influences the crop palette; the tile seed controls its layout.
export function countryPlan({seed=0,family=0,north=0,west=0,village=false,i=0,j=0}={}){
  seed=seed>>>0; family=family>>>0
  north=clampWidth(north); west=clampWidth(west)
  const plan=[{type:'countryGround',x:0,z:0,yaw:0,seed,family,north,west,village:!!village,i,j}]
  if(village){
    // Houses face the earthen lane. Fixed reservations leave room for the
    // porches and crowns, while each building has its own small offset.
    for(const [n,x] of [-7.1,2.1].entries()){
      const r=stream(key(seed,'house/'+n+'/placement'))
      plan.push({type:'oldLaneHouse',x:x+r(-.28,.28),z:-7.4+r(-.32,.32),yaw:0,
        width:r(6.7,7.4),style:r.pick([0,0,1,3]),seed:key(seed,'house/'+n)})
    }
    const r=stream(key(seed,'hamlet/tree/placement'))
    plan.push({type:'tree',x:12.4+r(-.24,.24),z:-8.1+r(-.25,.25),yaw:0,
      species:r.pick(['camphor','plane','pagoda']),height:r(6.2,7.5),width:r(.56,.66),seed:key(seed,'hamlet/tree')})
    if(stream(key(seed,'notice/placement'))()<.7)plan.push({type:'notice',x:8.5,z:.05,yaw:Math.PI,seed:key(seed,'notice')})
    const pot=stream(key(seed,'pot/placement'))
    if(pot()<.65)plan.push({type:'pot',x:-7.4,z:.05,yaw:0,size:pot(.6,.8),seed:key(seed,'pot')})
    if(stream(key(seed,'bicycle/placement'))()<.55)plan.push({type:'bicycle',x:2.5,z:.05,yaw:Math.PI/2,seed:key(seed,'bicycle')})
  }
  // A field-margin grove has its own reserved parcel, clear of sheds and
  // crop beds. This also makes isolated fields visible from a distance.
  const grove=layout(plan[0]).plots.find(p=>p.grove)
  if(grove){
    const r=stream(key(seed,'field/grove/placement'))
    const x=Math.max(grove.a+2.7,Math.min(grove.b-2.7,(grove.a+grove.b)/2+r(-.25,.25)))
    const z=Math.max(grove.c+2.7,Math.min(grove.d-2.7,(grove.c+grove.d)/2+r(-.25,.25)))
    const pair=(grove.d-grove.c>9.4&&r()<.48)
    for(let n=0;n<(pair?2:1);n++){
      const tree=stream(key(seed,'field/tree/'+n+'/placement'))
      plan.push({type:'tree',x,
        z:Math.max(grove.c+2.6,Math.min(grove.d-2.6,z+(pair?(n?1.9:-1.9):0))),yaw:0,species:tree.pick(['poplar','camphor','plane','pagoda']),
        height:tree(6.6,9.2),width:tree(.48,.61),seed:key(seed,'field/tree/'+n)})
    }
  }
  return plan
}

// Each plot is a shallow flooded basin. Its sloping sides are also the
// walkable embankments; neighbours meet at exactly zero height.
function layout(item){
  const north=clampWidth(item.north),west=clampWidth(item.west)
  const left=-EDGE+Math.max(west,1.6),top=-EDGE+Math.max(north,1.6)
  const fieldTop=item.village?2.1:top
  const r=stream(key(item.seed>>>0,'countryside/plots'))
  const nx=r()<.48?3:4,plots=[]
  const xs=[left]
  for(let x=1;x<nx;x++)xs.push(left+(EDGE-left)*(x/nx+r(-.035,.035)))
  xs.push(EDGE)
  const palette=stream(key(item.family>>>0,'countryside/crops'))
  const phase=Math.floor(palette(0,4))
  const groveRandom=stream(key(item.seed>>>0,'countryside/grove'))
  const shedRandom=stream(key(item.seed>>>0,'countryside/shed'))
  const groveColumn=Math.floor(groveRandom(0,nx)),groveDraw=groveRandom(),shedColumn=Math.floor(shedRandom(0,nx))
  for(let x=0;x<nx;x++){
    // Offset the divisions in each strip so embankments do not form a grid.
    const column=stream(key(item.seed>>>0,'countryside/column/'+x))
    const nz=item.village?2:(column()<.55?2:3),zs=[fieldTop]
    for(let z=1;z<nz;z++)zs.push(fieldTop+(EDGE-fieldTop)*(z/nz+column(-.055,.055)))
    zs.push(EDGE)
    for(let z=0;z<nz;z++){
      const id=x+'/'+z
      const crop=stream(key(item.seed>>>0,'countryside/plot/'+id+'/crop'))
      const edge=stream(key(item.seed>>>0,'countryside/plot/'+id+'/bank'))
      const kind=(Math.floor(crop(0,4))+phase)%4
      const grove=groveDraw<.62&&x===groveColumn&&z===(groveDraw<.31?0:nz-1)
      const shed=!grove&&x===shedColumn&&z===nz-1&&shedRandom()<.09
      plots.push({id,a:xs[x],b:xs[x+1],c:zs[z],d:zs[z+1],kind,grove,shed,
        lip:edge(.19,.32),slope:edge(.38,.61),channel:kind!==3&&edge()<.23})
    }
  }
  return {north,west,left,top,fieldTop,plots}
}
function inside(p,x,z){return x>=p.a&&x<=p.b&&z>=p.c&&z<=p.d}
function depth(p,x,z){
  const edge=Math.min(x-p.a,p.b-x,z-p.c,p.d-z)
  return -.14*Math.max(0,Math.min(1,(edge-p.lip)/p.slope))
}
function rect(a,b,c,d,y,color,mat,fx=0){
  if(b>a&&d>c)flat((a+b)/2,y,(c+d)/2,b-a,d-c,color,mat,fx)
}
function asphaltRect(a,b,c,d){
  if(b<=a||d<=c)return
  const uvScale=13/36
  quad([a,ROAD,d],[b,ROAD,d],[b,ROAD,c],[a,ROAD,c],0x696865,M.asphalt,FX.wet,ROAD,
    [a*uvScale,c*uvScale,b*uvScale,d*uvScale])
}
function bank(p){
  const {a,b,c,d}=p,outer=p.lip,inner=p.lip+p.slope
  const ring=(t,y)=>[[a+t,y,d-t],[b-t,y,d-t],[b-t,y,c+t],[a+t,y,c+t]]
  const o=ring(0,0),m=ring(outer,0),n=ring(inner,-.14)
  for(let k=0;k<4;k++){
    const q=(k+1)%4
    quad(o[k],o[q],m[q],m[k],0x77734b,M.soil,FX.earth)
    quad(m[k],m[q],n[q],n[k],0x756d46,M.soil,FX.earth)
  }
  const colors=[0x85965d,0x768d50,0x8c9a65,0x77664a]
  // The green tints remain legible in the low-detail proxy, even where
  // individual shoots are omitted.
  const water=p.channel?.12:0
  if(water)rect(a+inner,a+inner+water,c+inner,d-inner,-.14,0x728775,M.plain,FX.pool)
  rect(a+inner+water,b-inner,c+inner,d-inner,-.14,colors[p.kind],p.kind===3?M.soil:M.moss)
}
function vegetation(p,r,scale=1){
  const inset=p.inset??1.08,spacing=(p.kind===3?.83:.58)*scale
  const colors=[0x8fa84a,0x728f3f,0xc0a452,0x668748]
  for(let x=p.a+inset;x<p.b-inset;x+=spacing)for(let z=p.c+inset;z<p.d-inset;z+=spacing){
    if(r()<.05)continue
    const X=x+r(-.18,.18),Z=z+r(-.18,.18),y=p.y??-.14
    const color=vary(colors[p.kind],r(.87,1.13))
    if(p.kind===3){
      // Low leafy vegetables: folded, pointed leaves rise and fan out.
      for(let n=0;n<4;n++){
        const angle=n*Math.PI/2+r(-.35,.35),dx=Math.cos(angle),dz=Math.sin(angle)
        const spread=r(.18,.27),height=r(.18,.32),width=r(.065,.09)
        bladeLeaf([X,y,Z],[X+dx*spread,y+height,Z+dz*spread],
          [-dz*width,0,dx*width],[0,.025,0],color,.2,3)
      }
    }else local(X,y,Z,r(0,6.283),()=>grassFan(r(1.05,1.38),r(.43,.78),color))
  }
}

// Mixed-height plants soften the ends of dikes and surround tree margins.
// Stay inside the parcel and leave the working paths and road lines open.
function meadow(p,withShed=false,seed=0){
  const cx=(p.a+p.b)/2,cz=(p.c+p.d)/2
  {
    const r=stream(key(seed,'grass'))
    for(let x=p.a+1;x<p.b-1;x+=1.0)for(let z=p.c+1;z<p.d-1;z+=1.0){
      if(withShed&&Math.abs(x-cx)<1.8&&Math.abs(z-cz)<1.7)continue
      if(r()<.30)continue
      const X=x+r(-.3,.3),Z=z+r(-.3,.3)
      const color=vary(r()<.3?0xb29e59:0x6f8a4e,r(.85,1.16))
      const yaw=r(0,6.283),w=r(.7,1.25),h=r(.23,.55)
      seeded(key(seed,`grass:${x}:${z}`),()=>local(X,.006,Z,yaw,()=>grassFan(w,h,color)))
    }
  }
  // A broken hedge along one margin, with clusters and gaps.
  {
    const r=stream(key(seed,'hedge'))
    const hedged=r()<.55
    if(hedged)for(let z=p.c+1.5;z<p.d-1.3;z+=r(.7,1.25)){
      if(r()<.32)continue
      const x=p.a+.65,angle=r(0,6.283),height=r(.38,.7)
      if(withShed&&Math.abs(x-cx)<2.1&&Math.abs(z-cz)<2)continue
      const col=vary(0x71864a,r(.86,1.12))
      seeded(key(seed,`hedge:${z}`),()=>shrubSpray([x+Math.cos(angle)*.2,height,z+Math.sin(angle)*.2],
        [x,.01,z],.6,angle,.4,0,.52,col))
    }
  }
  // Small groups instead of an evenly spaced row of identical bushes.
  {
    const r=stream(key(seed,'shrubs'))
    const n=Math.floor(r(1,4))
    for(let j=0;j<n;j++){
      const x=p.a+1.1+r(0,Math.max(.01,p.b-p.a-2.2))
      const z=p.c+1.1+r(0,Math.max(.01,p.d-p.c-2.2))
      if(withShed&&Math.abs(x-cx)<2.1&&Math.abs(z-cz)<2)continue
      const color=vary(r()<.27?0x969754:0x67824c,r(.87,1.1))
      for(let k=0;k<3;k++){
        const a=r(0,6.283),d=r(.18,.38),h=r(.36,.64)
        seeded(key(seed,`shrub:${j}:${k}`),()=>shrubSpray([x+Math.cos(a)*d,h,z+Math.sin(a)*d],
          [x,.01,z],.65,a,.5,0,.47,color))
      }
    }
  }
}
function garden(a,b,seed){
  // Kitchen plots sit on the south side of the arrival lane.
  const p={a,b,c:-1.35,d:1.65,kind:3,y:.006,inset:.32}
  vegetation(p,stream(key(seed,'vegetables')))
  const r=stream(key(seed,'border'))
  for(let x=a+.35;x<b-.35;x+=.7){
    const X=x+r(-.15,.15),Z=1.4+r(-.1,.1),yaw=r(0,6.283),w=r(.65,1),h=r(.25,.45),col=vary(0x8d9b58,r(.86,1.12))
    seeded(key(seed,`border:${x}`),()=>local(X,.008,Z,yaw,()=>grassFan(w,h,col)))
  }
}
function roadFace(a,b,c,d){
  quad([a,ROAD,b],[c,ROAD,d],[c,0,d],[a,0,b],0x85795f,M.soil,FX.earth)
}

function bankPlants(p,left,top,r){
  const mark=(x,z)=>{
    const y=depth(p,x,z)
    local(x,y+.002,z,r(0,6.283),()=>grassFan(r(.55,.85),r(.2,.4),vary(0x82924d)))
  }
  if(p.a>left+.01)for(let z=p.c+1;z<p.d-1;z+=r(.8,1.8))
    if(r()<.45)mark(p.a+.18,z)
  if(p.c>top+.01)for(let x=p.a+1;x<p.b-1;x+=r(.8,1.8))
    if(r()<.45)mark(x,p.c+.18)
}
function pump(p,proxy){
  const x=(p.a+p.b)/2,z=(p.c+p.d)/2
  // A small plastered pump house with a pitched clay-tile roof.
  box(x,.78,z,2.25,1.56,2.05,0xa7a095,M.plaster)
  if(!proxy)solid(x,.78,z,2.25,1.56,2.05)
  quad([x-1.28,1.52,z+1.15],[x+1.28,1.52,z+1.15],[x+1.28,2.12,z],[x-1.28,2.12,z],0x70645a,M.roof)
  quad([x+1.28,1.52,z-1.15],[x-1.28,1.52,z-1.15],[x-1.28,2.12,z],[x+1.28,2.12,z],0x655c53,M.roof)
  if(!proxy){
    box(x, .67,z+1.035,.75,1.34,.035,0x655a47,M.wood)
    box(x+.27,.68,z+1.06,.035,.055,.03,0xb0a77f,M.iron)
    for(let n=-3;n<=3;n++)box(x+n*.29,1.825,z+.58,.025,.025,1.28,0x514b44,M.roof)
  }
}

// Called inside the world's local geometry frame, as with townGround.
// Proxy omits the small plants and roof details but retains all terrain shapes.
export function countryGround(item,proxy=false){
  const {north,west,left,top,fieldTop,plots}=layout(item)
  // Keep dense planting within budget even on unusually large field plots.
  const candidates=plots.filter(p=>!p.grove&&!p.shed).reduce((sum,p)=>{
    const s=p.kind===3?.83:.58
    return sum+Math.max(0,Math.ceil((p.b-p.a-2.16)/s))*Math.max(0,Math.ceil((p.d-p.c-2.16)/s))
  },0)
  const spacingScale=Math.max(1,Math.sqrt(candidates/1650))
  seeded(key(item.seed>>>0,'countryside/geometry'),()=>{
    // Partition the road and the two edge routes without coplanar overlap.
    asphaltRect(-EDGE,EDGE,-EDGE,-EDGE+north)
    asphaltRect(-EDGE,-EDGE+west,-EDGE+north,EDGE)
    if(north)roadFace(-EDGE+west,-EDGE+north,EDGE,-EDGE+north)
    if(west)roadFace(-EDGE+west,EDGE,-EDGE+west,-EDGE+north)
    rect(-EDGE+west,left,-EDGE+north,EDGE,0,0x827657,M.soil,FX.earth)
    rect(left,EDGE,-EDGE+north,top,0,0x827657,M.soil,FX.earth)
    if(item.village){
      rect(left,EDGE,top,fieldTop,0,0x8b8065,M.soil,FX.earth)
      // An earthen lane crosses the fronts and joins the edge route.
      rect(left,EDGE,-2.7,-1.6,.003,0xaaa080,M.soil,FX.earth)
      if(stream(key(item.seed>>>0,'countryside/hamlet-shed'))()<.12) pump({a:12.4,b:14.6,c:-.8,d:1.2},proxy)
      if(!proxy){
        for(const [n,[a,b]] of [[-12,-9.3],[-4.8,-2],[5.1,7.2]].entries())
          garden(a,b,key(item.seed>>>0,'countryside/garden/'+n))
      }
      if(stream(key(item.seed>>>0,'countryside/hamlet-pole'))()<.8){
        // A concrete utility pole marks the lane without blocking it.
        const x=15.4,z=-3.55
        column(x,0,z,.13,6.9,0x96978b,M.stone,8,.085)
        box(x,6.55,z,1.15,.09,.1,0x504d42,M.wood)
        if(!proxy)for(const dx of [-.46,.46])column(x+dx,6.6,z,.06,.14,0xb0b0a0,M.plain,6)
        if(!proxy)solid(x,1,z,.24,2,.24)
      }
    }
    for(const p of plots){
      if(p.grove){
        rect(p.a,p.b,p.c,p.d,0,0x6e8041,M.moss)
        if(!proxy)meadow(p,false,key(item.seed>>>0,'countryside/plot/'+p.id+'/meadow'))
      }else if(p.shed){
        rect(p.a,p.b,p.c,p.d,0,0x79844f,M.moss)
        pump(p,proxy)
        if(!proxy)meadow(p,true,key(item.seed>>>0,'countryside/plot/'+p.id+'/meadow'))
      }else{
        bank(p)
        if(!proxy){
          seeded(key(item.seed>>>0,'countryside/plot/'+p.id+'/plants'),()=>vegetation(p,rand,spacingScale))
          seeded(key(item.seed>>>0,'countryside/plot/'+p.id+'/bank-plants'),()=>bankPlants(p,left,fieldTop,rand))
        }
      }
    }
  })
  return (x,z)=>{
    if(x< -EDGE||x>EDGE||z< -EDGE||z>EDGE)return null
    if(north&&z<=-EDGE+north||west&&x<=-EDGE+west)return ROAD
    if(item.village&&x>=left&&z>=-2.7&&z<=-1.6)return .003
    if(x<left||z<fieldTop)return 0
    const p=plots.find(q=>inside(q,x,z))
    return p&&!p.shed&&!p.grove?depth(p,x,z):0
  }
}
