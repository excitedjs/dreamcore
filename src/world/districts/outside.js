import {Q,M,FX,at,local,lod,seeded,rand,vary,pick,flat,quad,triangle,box,column} from '../geometry.js'
import {footpath,footingMask} from '../footpath.js'
import {scatterLitter} from '../details/litter.js'
import {frontage} from './frontage.js'
import {mudShoulder} from './shoulder.js'
import {grassFan} from '../vegetation/understory.js'

const edge=100,inner=38.05,walkEnd=73.5
const southWalkEnd=62.32
const gateEnd=44.28,gateColumns=15,gateHalf=3*inner/gateColumns
const north=46.8,south=56.4,road=-.072,asphalt=0x62625e
const covers=[[-61,49.2],[-34,54.72],[-7.04,48.03],[14,53.37],[38,53.19],[67,48.7]]
const curbCount=158,span=2*edge/curbCount

// Patches and paint replace parts of the surface. Keep a continuous texture
// projection over the cuts, even on the irregular strips of worn paint.
function face(points,color,mat=M.asphalt,fx=FX.wet,datum=0){
  const [a,b,c,d]=points,scale=mat===M.asphalt?2.75:mat===M.soil?2.6:2.8
  const draw=(p,q,r)=>triangle(p,q,r,color,mat,fx,datum,
    [p[0]/scale,p[2]/scale,q[0]/scale,q[2]/scale,r[0]/scale,r[2]/scale],
    fx===FX.earth?[p[3],q[3],r[3]]:null)
  draw(a,b,c)
  if(d)draw(c,d,a)
}

// Inlay a tapering fissure into one sector of a patch instead of layering
// dark lines over the road. The last segment fades back into the surface.
function fracture(a,b,c,d){
  const mix=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1],p[2]+(q[2]-p[2])*t]
  let previous
  for(let j=0;j<=6;j++){
    const t=j/6,u=mix(a,d,t),v=mix(b,c,t)
    const w=Math.min(.17,(.002+.014*t)/Math.hypot(v[0]-u[0],v[2]-u[2]))
    const center=.48+.125*Math.sin(t*31+a[0])+.136*Math.cos(t*7+a[2])
    const row=[u,mix(u,v,center-w),mix(u,v,center+w),v]
    if(j)for(let k=0;k<3;k++){
      const pts=[previous[k],previous[k+1],row[k+1],row[k]]
      if(k===1)face(pts,j===1?0x514941:0x3d3832,M.stone)
      else face(pts,asphalt)
    }
    previous=row
  }
}

// A ragged inset bounded by rays to the four sides of the enclosing cell.
// Each ray meets both edges of the cut, so there is no coplanar backing.
export function repair(a,b,c,d,y,street,wear,paved=false){
  const x=a+(b-a)*rand(.35,.65),z=c+(d-c)*rand(.37,.63)
  const center=[x,y,z],rim=[[a,y,d],[b,y,d],[b,y,c],[a,y,c]]
  const size=street?rand(.24,.67):rand(.45,.92)
  const tint=street?pick([0x4e4f4d,0x52534f,0x6f6a60]):rand(.69,.97)
  const outer=[],cut=[]
  for(let i=0;i<4;i++){
    const p=rim[i],q=rim[(i+1)%4]
    for(let k=0;k<4;k++){
      const u=p[0]+(q[0]-p[0])*k/4,v=p[2]+(q[2]-p[2])*k/4
      const r=size*rand(.62,1)
      outer.push([u,y,v])
      cut.push([x+(u-x)*r,y,z+(v-z)*r])
    }
  }
  const market=wear.market??(x>-59&&x< -45&&z>-14&&z<44)
  const approach=wear.approach?.(x,z)??false
  const sunken=(street||market||approach)&&wear.free(x,z)>.8&&
    !covers.some(([u,v])=>Math.abs(x-u)<2.7&&Math.abs(z-v)<1.9)
  const pocket=[]
  if(sunken)seeded(Math.round(x*9137+z*8753),()=>{
    center[1]-=approach?rand(.046,.053):rand(.031,.055)
    for(const [u,,v] of cut){
      const k=rand()<.36?rand(.59,.78):rand(.9,.983)
      // Ease the break back to the original surface before the edge reaches
      // a support, including corners of the stall and arch footings.
      let f=k
      if(market||approach)for(let t=.1;t<=k+.08;t+=.09){
        if(wear.free(x+(u-x)*t,z+(v-z)*t)<.56){f=t-.07;break}
      }
      pocket.push([x+(u-x)*f,y,z+(v-z)*f])
    }
    wear.holes.push({x,z,depth:y-center[1],pocket})
  })
  // The entrance has a continuous paved top. Its bedding and bricks both
  // use the depression just surveyed, with no second ground plane below.
  if(paved)return
  if(!street){
    // One soil texture and one water level on both sides of each repair.
    // Compaction falls continuously to zero at the shared cell boundary.
    // The radial cuts describe the grade only, never a material outline.
    const soil=pts=>face(pts,0x785c42,M.soil,FX.earth,y)
    const strength=approach?.92:tint
    center[3]=strength
    for(let i=0;i<cut.length;i++){
      const [u,,v]=outer[i]
      outer[i][3]=0
      for(const p of [cut[i],pocket[i]])if(p){
        const r=Math.hypot(p[0]-x,p[2]-z)/Math.hypot(u-x,v-z)
        p[3]=strength*(1-r*r)
      }
    }
    const inner=sunken?pocket:cut
    for(let i=0;i<cut.length;i++){
      const j=(i+1)%cut.length
      soil([outer[i],outer[j],cut[j],cut[i]])
      if(sunken)soil([cut[i],cut[j],pocket[j],pocket[i]])
      soil([center,inner[i],inner[j]])
    }
    return
  }
  for(let i=0;i<cut.length;i++){
    const j=(i+1)%cut.length
    if(sunken&&i===Math.abs(Math.round(x*7+z))%cut.length)fracture(outer[i],outer[j],cut[j],cut[i])
    else face([outer[i],outer[j],cut[j],cut[i]],asphalt)
    if(!sunken)face([center,cut[i],cut[j]],tint)
    else{
      const split=(i+Math.floor(x))%5===0
      face([cut[i],cut[j],pocket[j],pocket[i]],split?0x585753:0x60605e,M.asphalt,FX.wet,y)
      face([center,pocket[i],pocket[j]],0x5b5953,M.asphalt,FX.wet,y)
    }
  }
}

// The walking surface and the gravel both follow the triangles in each pit.
export function bed(holes,x,z,level){
  for(const hole of holes){
    const u=x-hole.x,v=z-hole.z
    if(Math.abs(u)>3.4||Math.abs(v)>2.9)continue
    const {pocket}=hole
    for(let i=0;i<pocket.length;i++){
      const a=pocket[i],b=pocket[(i+1)%pocket.length]
      const ax=a[0]-hole.x,az=a[2]-hole.z,bx=b[0]-hole.x,bz=b[2]-hole.z
      const area=ax*bz-az*bx,l=(u*bz-v*bx)/area,m=(v*ax-u*az)/area
      if(l>=0&&m>=0&&l+m<=1)return level-hole.depth*(1-l-m)
    }
  }
  return level
}

function crossing(){
  // The broad end of each stripe is parallel to the traffic. Missing
  // islands of paint are exposed aggregate at the same height as the rest.
  const n=9,pitch=(south-north-1.48)/n
  for(let i=0;i<n;i++){
    const a=north+.74+i*pitch,b=a+pitch,z=(a+b)/2
    const point=x=>[x,road,z]
    const section=x=>{
      const half=Math.abs(x)>1.94?.064:.215
      return [[x,road,b],[x,road,z+half*rand(.57,1.13)],point(x),
        [x,road,z-half*rand(.57,1.13)],[x,road,a]]
    }
    let left=section(-2)
    const tone=rand(.89,1.03)
    for(let j=1;j<=29;j++){
      const right=section(j===29?2:-2+4*(j+rand(-.33,.33))/29)
      for(let k=0;k<4;k++){
        const paint=k>0&&k<3&&rand()>.087&&j>1&&j<29
        const tint=paint?vary(0xbbb7a5,tone*rand(.74,1.06)):asphalt
        face([left[k],right[k],right[k+1],left[k+1]],tint)
      }
      left=right
    }
  }
}

function cover(x,z){
  column(x,road-.014,z,.366,.019,0x414239,M.iron,20)
  column(x,road+.004,z,.314,.006,0x5d5d51,M.iron,20)
  for(let i=-4;i<=4;i++)
    flat(x,road+.013,z+i*.056,2*Math.sqrt(.077-(i*.056)**2),.014,0x817965,M.iron)
  for(const s of [-1,1])flat(x+s*.212,road+.014,z+.028,.053,.027,0x2e2c27)
}

// Each coping stone has a fractured front lip. Where whole sections have
// failed the lower bedding remains, with a shallow notch in the walkway.
function curbStone(x,z,s,wear,drain){
  const free=wear.free(x,z)
  const missing=!drain&&free>.76&&rand()<.112
  const split=missing||rand()<.42
  const y=missing?rand(-.055,-.036):0
  const col=missing?vary(0x786450):vary(pick([0x898472,0x9a9282,0xa29a89]))
  const chip=missing?.037:split?rand(.022,.059):rand(.003,.015)
  const n=split?5:2,width=span-.008
  if(missing)wear.gaps.push({x,z,s,y})
  let last
  for(let j=0;j<=n;j++){
    const a=x+width*(j/n-.5),bite=j===0||j===n?chip*.27:chip*rand(.12,1)
    const row=[[a,-.102,z],[a,y-bite,z],[a,y,z+s*(.012+1.55*bite)],[a,y,z+s*.15]]
    if(last)for(let k=0;k<3;k++){
      const pts=[last[k],row[k],row[k+1],last[k+1]]
      if(!k)quad(...pts,vary(col,.8),M.stone)
      else face(s<0?pts:pts.reverse(),vary(col,k===1?rand(.74,1.12):1),M.stone)
    }
    if(!j||j===n){
      quad(row[0],row[1],row[2],[a,-.102,row[2][2]],col,M.stone)
      quad([a,-.102,row[2][2]],row[2],row[3],[a,-.102,row[3][2]],col,M.stone)
    }
    last=row
  }
}

function street(drains,wear,seed){
  const shoulders=[],width=2.21
  crossing()
  for(const s of [-1,1]){
    for(let i=0;i<20;i++){
      const a=2+i*(edge-2)/20,b=2+(i+1)*(edge-2)/20
      for(let j=0;j<3;j++){
        const c=north+j*3.2+(j===0?width:0),d=north+(j+1)*3.2-(j===2?width:0)
        if(rand()<(j===1?.37:.67))repair(s<0?-b:a,s<0?-a:b,c,d,road,true,wear)
        else flat(s*(a+b)/2,road,(c+d)/2,b-a,d-c,asphalt,M.asphalt,FX.wet)
      }
    }
    const curb=s<0?north:south
    box(0,-.082,curb+s*.075,2*edge,.04,.148,0x554d42,M.stone)
    for(let i=0;i<curbCount;i++){
      const x=(i+.5)*span-edge
      const grate=i%11===(s<0?5:9)
      curbStone(x,curb,s,wear,grate)
      if(!grate)continue
      drains.push([x,curb-s*.227])
      local(x,road,curb-s*.227,Q,()=>{
        flat(0,.005,0,.397,.686,0x625f51,'drain')
        for(let k=-4;k<=4;k++)flat(0,.01,k*.069,.352,.018,0x777365,M.iron)
      })
    }
  }
  for(const [x,z] of covers)cover(x,z)
  const fixed=[...covers.map(([x,z])=>[x,z,.68,.61]),...drains.map(([x,z])=>[x,z,.57,.41])]
  for(const s of [-1,1])for(const a of [-edge,2]){
    const openings=s<0?[[0,2],[-52,1.8],[49,1.32],[12,1.91]]:[[0,2],[17,1.54],[-52,1.43]]
    shoulders.push(mudShoulder({a,b:a<0?-2:edge,curb:s<0?north:south,side:s,width,
      level:road,seed:seed^Math.imul(s*83+a,67681),openings,fixed}))
  }
  return shoulders
}

// Compacted soil opens into broken stone near the lane mouths and shopfronts.
// Only the immediate district gets individual chips. A broad proxy is enough
// for secondary rays under the dirt, as on the interior paved paths.
function yards(support,wear){
  function section(a,b,c,d,busy=false,gate=false){
    const proxy=(u,v)=>flat((u+v)/2,0,(c+d)/2,v-u,d-c,0x6b5942,M.plain,FX.rainwater)
    if(gate){proxy(a,-gateHalf);proxy(gateHalf,b)}
    else proxy(a,b)
    const nx=gate?gateColumns:Math.ceil((b-a)/(busy?5.1:15)),nz=Math.ceil((d-c)/(busy?4.3:15))
    const w=(b-a)/nx,h=(d-c)/nz
    for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
      const x=a+i*w,z=c+j*h,paved=gate&&Math.abs(x+w/2)<gateHalf
      if(busy&&rand()<(x>-60&&x< -45&&z>-18?.88:.59))repair(x,x+w,z,z+h,0,false,wear,paved)
      else if(!paved)flat(x+w/2,0,z+h/2,w,h,0x785c42,M.soil,FX.earth)
      if(!busy||rand()>.42)continue
      const u=x+w*rand(.23,.77),v=z+h*rand(.25,.75)
      const [wx,,wz]=at(u,0,v)
      if(support(wx,wz)<.99)continue
      const hue=pick([0x968678,0x876757,0x807d71])
      for(let k=0;k<8;k++){
        const X=u+rand(-.53,.53),Z=v+rand(-.24,.24),r=rand(.024,.094)
        const y=bed(wear.holes,X,Z,0),top=[X,y+r*rand(.16,.37),Z],color=vary(hue)
        if(gate&&Math.abs(X)<gateHalf)continue
        seeded(Math.round(X*8173+Z*2357),()=>{
          const phase=rand(0,6.28),rim=[]
          for(let i=0;i<6;i++){
            const a=phase-i*1.047+rand(-.28,.28),size=r*rand(.48,1.14)
            rim.push([X+size*Math.cos(a),y-.006,Z+size*.71*Math.sin(a)])
          }
          for(let t=0;t<6;t++)triangle(top,rim[t],rim[(t+1)%6],color,M.stone)
        })
      }
    }
  }
  section(-edge,edge,-edge,-46)
  section(-edge,-inner,-46,44.28,true)
  section(-inner,inner,-46,-inner,true)
  section(-inner,inner,inner,gateEnd,true,true)
  section(inner,53,-46,44.28,true)
  section(63,edge,-46,44.28)
  for(const [a,b] of [[-edge,-walkEnd],[walkEnd,edge]]){
    section(a,b,44.28,46.65)
    section(a,b,56.55,southWalkEnd)
  }
  section(-edge,edge,southWalkEnd,68,true)
  section(-edge,edge,68,edge)
}

// A small curled blade, a chipped corner of fired brick or a crumpled scrap.
// The centre crease lifts the surface off the ground between its contact points.
function fragment(size,kind){
  if(kind==='brick'){
    const tint=vary(pick([0x9f5c42,0x98523f,0xb47752]))
    const p=[[-.48,0,.25],[.45,0,.18],[-.21,0,-.37]].map(v=>v.map(u=>u*size))
    const q=p.map(([x,,z])=>[x*.84,size*rand(.11,.32),z*.88])
    triangle(...q,tint,M.stone)
    for(let i=0;i<3;i++){
      const j=(i+1)%3
      quad(p[i],p[j],q[j],q[i],vary(tint,.82),M.stone)
    }
    return
  }
  const paper=kind==='paper',tint=paper?vary(0xc3bdaa):vary(pick([0x978343,0xa3783d,0x76512f,0x878243,0x716631]))
  const edge=paper?
    [[-.27,.41],[.02,.33],[.37,.36],[.24,.02],[.28,-.43],[-.06,-.32],[-.32,-.39],[-.28,.08]]:
    [[0,.31],[.26,.18],[.13,.02],[.29,-.19],[0,-.51],[-.23,-.21],[-.14,.04],[-.22,.17]]
  const peak=[0,size*(paper?.21:.081),0]
  const ring=edge.map(([x,z],i)=>[x*size,i%3?rand(.01,paper?.17:.067)*size:0,z*size])
  for(let i=0;i<8;i++)triangle(peak,ring[i],ring[(i+1)%8],vary(tint))
  if(!paper)triangle([-.002,0,size*.28],[0,.003,size*.5],[.002,0,size*.28],vary(tint,.8))
}

function windrows(context,drains,height,support){
  const used=[]
  function drop(x,z,kind){
    if(used.length>=870)return
    const size=kind==='brick'?rand(.042,.132):rand(.088,.191),r=size*.54
    const [a,,b]=at(x,0,z)
    if(support(a,b)<.1||drains.some(([u,v])=>Math.abs(x-u)<.35+r&&Math.abs(z-v)<.21+r))return
    let y=height(x,z),low=y
    if(y==null)return
    for(const u of [-r,r])for(const v of [-r,r]){
      const h=height(x+u,z+v)
      if(h==null)return
      y=Math.max(y,h);low=Math.min(low,h)
    }
    if(y-low>.004||used.some(([u,v,d])=>(x-u)**2+(z-v)**2<(d+r)**2))return
    used.push([x,z,r])
    local(x,y+.0016,z,rand(0,4*Q),()=>fragment(size,kind))
  }
  for(const [x,z] of drains){
    const s=pick([-1,1])
    for(let i=0;i<6;i++)drop(x+s*rand(.39,1.34),z+rand(-.17,.17),'leaf')
  }
  for(const s of [-1,1]){
    const curb=s<0?north:south
    for(let i=0;i<35;i++){
      const x=-68+i*4+rand(-1.5,1.5),brick=rand()<.22
      for(let j=0;j<6;j++){
        const offset=rand()<.27?rand(.28,.68):-rand(.11,.58)
        drop(x+rand(-.86,.86),curb+s*offset,brick&&j<3?'brick':rand()<.016?'paper':'leaf')
      }
    }
  }
  const [ox,,oz]=at(0,0,0),[ax,,az]=at(1,0,0)
  for(const item of context){
    const tree=item.type==='tree'
    if(!tree&&item.type!=='marketStall'&&item.type!=='marketTent')continue
    const x=(item.x-ox)*(ax-ox)+(item.z-oz)*(az-oz)
    const z=(item.z-oz)*(ax-ox)-(item.x-ox)*(az-oz)
    if(Math.max(Math.abs(x),Math.abs(z))<=inner)continue
    for(let i=0;i<2;i++){
      const angle=tree?rand(0,4*Q):(item.yaw??0)+Math.atan2(az-oz,ax-ox)+(i?-.57:.57)
      const d=tree?rand(1.17,1.91):rand(2.24,2.63)
      const u=x+Math.sin(angle)*d,v=z+Math.cos(angle)*d
      for(let j=0;j<8;j++)drop(u+rand(-.57,.57),v+rand(-.49,.49),
        tree||j>2?'leaf':i&&j===0&&rand()<.54?'paper':'brick')
    }
  }
  return used
}

// Stone fragments remain at the grade of the broken bed. Only fine grit
// and young growth are streamed out at distance.
function rubble(wear,drains,height){
  const stones=[0x756e62,0x8d826e,0x776d61,0x504c43,0x9d8f76,0x805541]
  function chip(x,z,r){
    if(wear.free(x,z)<.14)return
    const y=height(x,z)
    if(y==null)return
    const shade=pick(stones)
    if(r>.065){
      local(x,y-.006,z,rand(0,4*Q),()=>{
        const base=[[-r,0,.58*r],[.83*r,0,.39*r],[.63*r,0,-.48*r],[-.57*r,0,-.46*r]]
        const top=base.map(([a,,b])=>[a*.84,rand(.19,.52)*r,b*.81])
        face(top,shade,M.stone)
        for(let i=0;i<4;i++)quad(base[i],base[(i+1)%4],top[(i+1)%4],top[i],vary(shade,.71),M.stone)
      })
    }else lod(1,()=>{
      const peak=[x+r*.09,y+rand(.23,.62)*r,z],h=y-.005
      const ring=[[x-r,h,z+.22*r],[x+.31*r,h,z+.64*r],[x+r,h,z],[x+.15*r,h,z-.61*r]]
      for(let i=0;i<4;i++)triangle(peak,ring[i],ring[(i+1)%4],vary(shade))
    })
  }
  function grass(x,z,n){
    if(wear.free(x,z)<.2)return
    const hue=pick([0x748246,0x68763b,0x6b6b34,0x73833f,0x7e763e])
    lod(1,()=>{
      for(let i=0;i<n;i++){
        const u=x+rand(-.095,.095),v=z+rand(-.029,.029),y=height(u,v)
        if(y==null)continue
        local(u,y-.012,v,rand(0,4*Q),()=>grassFan(rand(.155,.31),rand(.078,.165),vary(hue)))
      }
    })
  }
  for(const {x,z,s} of wear.gaps){
    if(Math.abs(x)>77)continue
    for(let i=-2;i<=2;i++)chip(x+i*.24,z+s*.075,rand(.083,.135))
    for(let i=0;i<18;i++)chip(x+rand(-.74,.74),z-s*rand(.058,.47),rand(.018,.074))
    grass(x+rand(-.49,.49),z+s*.143,5)
  }
  for(const [x,z] of drains){
    const side=pick([-1,1]),s=z<51?-1:1
    for(let i=0;i<14;i++)chip(x+side*rand(.37,.88),z+rand(-.24,.16)*s,rand(.017,.056))
    if(rand()<.67)grass(x+side*.51,z+s*.202,4)
  }
  for(const {x,z,pocket} of wear.holes){
    const side=Math.floor(rand(0,pocket.length))
    for(let i=0;i<(z<44?22:13);i++){
      const tip=pocket[(side+Math.floor(rand(0,6)))%pocket.length],k=rand(.43,1.17)
      chip(x+(tip[0]-x)*k,z+(tip[2]-z)*k,rand(.019,z<44?.092:.066))
    }
    if(z<44){
      const [a,,b]=pocket[side]
      grass(a,b,5)
    }
  }
  for(const s of [-1,1]){
    const curb=s<0?north:south
    for(let i=0;i<26;i++){
      const x=rand(-69,69)
      grass(x,curb+s*.166,3)
      for(let j=0;j<4;j++)chip(x+rand(-.53,.53),curb+s*rand(.22,.64),rand(.019,.071))
    }
    // Concentrate rubble along the stall fronts, leaving the central
    // passage and the supports under the tables clear.
    for(let i=0;i<15;i++){
      const x=-51.4+s*rand(.93,2.52),z=38-i*3.29+rand(-1,1)
      grass(x,z,4)
      for(let j=0;j<14;j++)chip(x+rand(-.32,.32),z+rand(-.71,.71),rand(.022,.091))
    }
  }
}

export function outside({seed=199604}={},context=[]){
  // The poles and arch are part of one utilities asset, with no separate
  // placement records. Protect their bases the same way as individual props.
  const anchors=context.slice(),paths=[],drains=[],borders=new Map()
  for(const item of context)if(item.type==='streetUtilities'){
    local(item.x,item.y??0,item.z,item.yaw??0,()=>{
      const feet=[[-50.26,35.61],[-50.58,12.17],[-50.64,-4.25],[-50.76,-24.9],[-49.2,-44.5],
        [-54.745,30.33],[-49.075,30.65],[3.1,45.78]]
      for(const x of [-71.41,-51.6,-29.59,-9.04,7.22,28.55,46.22,67.02])feet.push([x,56.92])
      for(const [u,v] of feet){
        const [x,,z]=at(u,0,v)
        anchors.push({type:'lamp',x,z})
      }
    })
  }
  const support=footingMask(anchors)
  const wear={holes:[],gaps:[],approach:(x,z)=>Math.abs(x)<2.25&&z>41&&z<44.28,free:(x,z)=>{
    const [u,,v]=at(x,0,z)
    return support(u,v)
  }}
  const props=footingMask(anchors.filter(p=>p.type!=='highStreet'))
  function strip(a,b,c,d,side,id,walk=0){
    const x=(a+b)/2,z=(c+d)/2
    local(x,0,z,Q,()=>{
      const key=seed^Math.imul(73856093,id)
      const sample=footpath({borders,width:d-c,length:b-a,seed:key,
        surface:'stone',damage:.96,grass:walk?.14:0,kerbSide:side,
        frontage:walk?frontage(context,key,d-c,side,walk,props):null},support)
      paths.push((u,v,exact)=>sample(z-v,u-x,exact))
    })
  }
  const center=(inner+gateEnd)/2
  let shoulders,gate
  local(0,0,0,0,()=>seeded(seed,()=>{
    yards(support,wear)
    const depressions=wear.holes.filter(h=>Math.abs(h.x)<gateHalf&&h.z>inner&&h.z<gateEnd)
    local(0,0,center,0,()=>{
      // Keep the footings of the two gateposts and the wall level.
      const [ox,,oz]=at(0,0,0),[ax,,az]=at(1,0,0)
      const footing=(x,z)=>{
        const u=(x-ox)*(ax-ox)+(z-oz)*(az-oz)
        const v=(z-oz)*(ax-ox)-(x-ox)*(az-oz)
        const clearance=Math.max(2.64-Math.abs(u),v+center-inner-.42)
        return Math.min(support(x,z),Math.max(0,clearance/.46))
      }
      gate=footpath({borders,width:2*gateHalf,length:gateEnd-inner,
        seed:seed^0x2d96b,surface:'brick',damage:.66,grass:.38,mud:1,
        settle:(x,z)=>-bed(depressions,x,z+center,0)},footing)
    })
    shoulders=street(drains,wear,seed)
    // The canal cuts into the back of the north walk. Only the short apron
    // above its culvert continues uninterrupted along the curb.
    strip(-walkEnd,53,44.28,46.65,-1,1,2.17)
    strip(53,63,46,46.65,-1,2)
    strip(63,walkEnd,44.28,46.65,-1,3,2.17)
    strip(-walkEnd,walkEnd,56.55,southWalkEnd,1,4,2.37)
  }))
  const height=(x,z,exact=false)=>{
    if(Math.abs(x)>edge||Math.abs(z)>edge)return null
    if(Math.abs(x)<=inner&&Math.abs(z)<=inner)return null
    if(x>=53&&x<=63&&Math.abs(z)<=46)return null
    if(Math.abs(x)<=gateHalf&&z>=inner&&z<gateEnd)return gate(x,z-center,exact)
    if(z>=north&&z<=south){
      for(const sample of shoulders){
        const y=sample(x,z)
        if(y!=null)return y
      }
      return bed(wear.holes,x,z,road)
    }
    if((z>north-.15&&z<north)||(z>south&&z<south+.15)){
      for(const g of wear.gaps)if(Math.abs(g.x-x)<span*.5&&Math.abs(g.z-z)<.15)return g.y
      return 0
    }
    if(Math.abs(x)<=walkEnd&&z>=44.28&&z<=southWalkEnd){
      for(const sample of paths){
        const y=sample(x,z,exact)
        if(y!=null)return y
      }
    }
    return bed(wear.holes,x,z,0)
  }
  const occupied=seeded(seed^0x49a5b,()=>windrows(context,drains,height,support))
  const kerbs=drains.filter(([x])=>Math.abs(x)<walkEnd-1.3).map(([x,z])=>z<51?[x,north,-1]:[x,south,1])
  scatterLitter({seed,context:anchors,height,kerbs,occupied})
  borders.clear()
  seeded(seed^0xd7a4,()=>rubble(wear,drains,height))
  return height
}
