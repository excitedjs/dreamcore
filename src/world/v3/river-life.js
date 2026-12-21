import {FX,M,box,column,ground,local,quad,rod,seeded,solid,triangle,tube,wire} from '../geometry.js'
import {laundry} from '../props.js'
import {countyNode} from './county.js'
import {fromQ,toQ} from './frame.js'
import {BASIN_PITCH,CELL_TICKS} from './limits.js'
import {townPlan} from './plan.js'
import {roadAt,underBridgeClearY} from './roads.js'
import {bits,child,pick,unit} from './seed.js'
import {AXIS_REACH,siteU,valleyRow} from './sites.js'
import {heightAt} from './terrain.js'
import {basinProfileAt,channelAxisV,watershedAt} from './watershed.js'
import {isUrbanPavedAt,padContains} from './zoning.js'

const TIMBER=0x6f5941, DARK=0x544537, END=0x806a4d
const BOAT_COLORS=[0x775039,0x535d4c,0x686151,0x76634e]
const REED_COLORS=[0x6f8148,0x82894c,0x68723e,0x8c874e]
const P=BASIN_PITCH
// Includes the widest lake shore and the landward end of a landing.
const BANK_REACH=64

// Match the compiler's global 3 m lattice, unraised road subgrade and alternating diagonals.
function bankSampler({root,frame}){
  const vertices=new Map()
  function vertex(x,z){
    const key=`${x}/${z}`
    if(!vertices.has(key)){
      const [u,v]=frame.pointToSurvey(x,z).map(fromQ)
      const h=heightAt(root,u,v), rd=roadAt(root,u,v)
      const base=underBridgeClearY(root,u,v,h.bedY,h.ws)
      const y=rd.kind!=='bridge'&&rd.blendT>0?base+(rd.roadY-.015-base)*rd.blendT:base
      vertices.set(key,[fromQ(toQ(y)),fromQ(toQ(h.stageY))])
    }
    return vertices.get(key)
  }
  return (u,v)=>{
    const [x,z]=frame.pointToDisplay(toQ(u),toQ(v))
    const i=Math.floor(x/CELL_TICKS), j=Math.floor(z/CELL_TICKS)
    const dx=x/CELL_TICKS-i, dz=z/CELL_TICKS-j
    const x0=i*CELL_TICKS,z0=j*CELL_TICKS
    const a=vertex(x0,z0), b=vertex(x0+CELL_TICKS,z0), c=vertex(x0,z0+CELL_TICKS), d=vertex(x0+CELL_TICKS,z0+CELL_TICKS)
    const interpolate=n=>{
      if((i+j)&1){
        return dx<=dz?a[n]*(1-dz)+c[n]*(dz-dx)+d[n]*dx:a[n]*(1-dx)+b[n]*(dx-dz)+d[n]*dz
      }
      return dx+dz<=1?a[n]*(1-dx-dz)+b[n]*dx+c[n]*dz:b[n]*(1-dz)+c[n]*(1-dx)+d[n]*(dx+dz-1)
    }
    return {bed:interpolate(0),stage:interpolate(1)}
  }
}

function deckGeometry(site,full){
  const {width,length,high,low,node,bed}=site
  const hw=width/2, hz=length/2
  const y=z=>high+(low-high)*(z+hz)/length
  const faces=(x0,x1,z0,z1,depth,col)=>{
    const a=[x0,y(z0),z0], b=[x0,y(z1),z1], c=[x1,y(z1),z1], d=[x1,y(z0),z0]
    quad(a,b,c,d,col,M.wood)
    if(!depth)return
    const foot=p=>[p[0],p[1]-depth,p[2]]
    quad(foot(a),foot(b),b,a,DARK,M.wood)
    quad(foot(c),foot(d),d,c,DARK,M.wood)
    quad(foot(b),foot(c),c,b,END,M.wood)
    quad(foot(d),foot(a),a,d,END,M.wood)
  }
  if(full){
    const planks=Math.ceil(length/.26)
    for(let i=0;i<planks;i++){
      const z0=-hz+i*length/planks, z1=-hz+(i+1)*length/planks
      const col=pick(node,[0x907755,0x826a4c,0x987e5a,0x7c674d],'board',i)
      faces(-hw,hw,z0,z1-.008,.07,col)
    }
    for(const x of [-hw*.64,hw*.64]){
      const a=[x,y(-hz)-.09,-hz], b=[x,y(hz)-.09,hz]
      rod(a,b,.077,DARK,M.wood,4,.077,0,0,false)
    }
  }else faces(-hw,hw,-hz,hz,.12,0x8a7353)
  // The dock, its visible support piles and walkable deck use the same transform.
  for(const x of [-hw+.10,hw-.10])for(const z of [-hz+.45,-.15,hz-.26]){
    const bottom=bed(x,z)-.14, top=y(z)+(z>0?.39:.59)
    box(x,(bottom+top)/2,z,.13,top-bottom,.13,TIMBER,M.wood)
    if(full)solid(x,(bottom+top)/2,z,.13,top-bottom,.13)
  }
  const x=-hw+.10
  const a=[x,y(-hz+.45)+.56,-hz+.45], b=[x,y(-.15)+.56,-.15]
  rod(a,b,.045,TIMBER,M.wood,4,.045,0,0,false)
  if(full){
    ground(0,(high+low)/2,0,width,length,low-high)
    // Match the slope with short rail colliders. The other side stays open for loading.
    const railLength=b[2]-a[2], segments=Math.ceil(railLength/.45)
    for(let i=0;i<segments;i++){
      const t=(i+.5)/segments
      solid(x,a[1]+(b[1]-a[1])*t,a[2]+railLength*t,.09,.09,railLength/segments)
    }
  }
}

// The authored canal skiff uses bent bamboo hoops and overlapping rain mats.
// Span the wide middle of this hull and leave both working ends uncovered.
function rainCanopy({x,y,z,length,width,node}){
  const mid=x+(unit(node,'coverOffset')-.58)*length*.24
  const reach=length*(.15+.04*unit(node,'matLength'))
  const rise=.43+.14*unit(node,'hoopRise')
  const station=u=>Math.abs(2*(u-x)/length)
  const railY=u=>y+.25+.115*station(u)**4
  const beam=u=>.055+width*.5*(1-station(u)**1.7)
  const point=(i,u,outer=0)=>{
    const angle=i*Math.PI/8
    return [u,railY(u)-.012+Math.sin(angle)*(rise+outer),z+Math.cos(angle)*(beam(u)-.014+outer)]
  }
  for(let i=0;i<8;i++){
    for(let j=0;j<3;j++){
      const a=mid-reach+j*2*reach/3,b=a+2*reach/3+(j<2?.025:0)
      const lap=(2-j)*.008
      const col=pick(node,[0x41443b,0x505044,0x49483b],'mat',j)
      quad(point(i,a,lap),point(i,b,lap),point(i+1,b,lap),point(i+1,a,lap),col,M.grain)
    }
    for(const u of [mid-reach,mid+reach]){
      rod(point(i,u,.013),point(i+1,u,.013),.014,0x91724b,M.wood,4,.014,0,0,false)
    }
  }
  for(const side of [-1,1]){
    const a=mid-reach,b=mid+reach
    const lash=u=>[u,railY(u)-.021,z+side*(beam(u)-.012)]
    rod(lash(a),lash(mid),.018,END,M.wood,4,.018,0,0,false)
    rod(lash(mid),lash(b),.018,END,M.wood,4,.018,0,0,false)
    for(const u of [a,b])rod([u,railY(u)-.033,z+side*beam(u)],[u,railY(u)+.034,z+side*(beam(u)-.026)],
      .009,0x9a865f,M.wood,4,.009,0,0,false)
  }
}

function tinPail(x,y,z,node){
  const col=pick(node,[0x697171,0x79776b,0x727f7c],'pailPaint')
  column(x,y,z,.078,.147,col,M.iron,8,.104)
  column(x,y+.145,z,.093,.004,0x383c38,M.plain,8)
  tube([[x-.101,y+.134,z],[x-.070,y+.216,z],[x+.057,y+.220,z],[x+.101,y+.134,z]],.007,0x5c655d,M.iron,4)
}

function boatGeometry({x,z,y,length,width,node,side,postY},dockWidth,full){
  const steps=full?6:4
  const col=pick(node,BOAT_COLORS,'boatPaint')
  const point=(i,edge,top)=>{
    const t=2*i/steps-1
    return [x+t*length/2,y+(top?.25:-.145)+.115*Math.abs(t)**4,
      z+edge*(.055+width*.5*(1-Math.abs(t)**1.7))*(top?1:.68)]
  }
  for(let i=0;i<steps;i++){
    const a=point(i,-1,false), b=point(i+1,-1,false), c=point(i+1,1,false), d=point(i,1,false)
    const al=point(i,-1,true), bl=point(i+1,-1,true), cl=point(i+1,1,true), dl=point(i,1,true)
    quad(a,b,bl,al,col,M.wood)
    quad(c,d,dl,cl,col,M.wood)
    const floor=p=>[p[0],y+.034,p[2]]
    quad(floor(a),floor(d),floor(c),floor(b),DARK,M.wood)
    if(full){
      rod(al,bl,.022,END,M.wood,4,.022,0,0,false)
      rod(dl,cl,.022,END,M.wood,4,.022,0,0,false)
    }
    if(i===0)quad(d,a,al,dl,col,M.wood)
    if(i===steps-1)quad(b,c,cl,bl,col,M.wood)
  }
  for(const loc of [-.25,.20])box(x+loc*length,y+.165,z,.23,.055,width*.69,END,M.wood)
  const knot=[side*(dockWidth/2-.10),postY,z]
  const bow=[x-side*(length/2-.09),y+.31,z]
  if(!full){rod(knot,bow,.012,0x9a865f,M.plain,4,.012,0,0,false);return}
  wire(knot,bow,.065,.012,0x9a865f,5)
  const use=unit(node,'skiffUse')
  if(use<.31)rainCanopy({x,y,z,length,width,node})
  if(use<.68)tinPail(x+.20*length,y+.192,z-.14,node)
  const a=[x-.28*length,y+.197,z-.12], b=[x+.36*length,y+.259,z+.09]
  rod(a,b,.021,0xa38353,M.wood,5,.021,0,0,false)
  quad([b[0]-.16,b[1]-.008,b[2]-.048],[b[0]+.16,b[1]+.003,b[2]-.034],
    [b[0]+.16,b[1]+.003,b[2]+.058],[b[0]-.16,b[1]-.008,b[2]+.027],0x815936,M.wood)
}

function reeds(x,y,z,node,full){
  const angle=unit(node,'lean')*Math.PI*2
  const count=full?9:3
  for(let i=0;i<count;i++){
    const a=angle+i*2.39996, dx=Math.cos(a), dz=Math.sin(a)
    const h=.42+.55*unit(node,'height',i), w=.025+.044*unit(node,'bladeWidth',i)
    const r=.13+.18*unit(node,'spread',i)
    const middle=[x+dx*r*.53,y+h*.62,z+dz*r*.53]
    const left=[middle[0]-dz*w,middle[1],middle[2]+dx*w], right=[middle[0]+dz*w,middle[1],middle[2]-dx*w]
    const tip=[x+dx*r,y+h,z+dz*r], color=pick(node,REED_COLORS,'blade',i)
    triangle([x,y,z],left,right,color,M.plain,FX.blade,0,[.5,1,0,.42,1,.42])
    triangle(left,tip,right,color,M.plain,FX.blade,0,[0,.42,.5,0,1,.42])
  }
}

// Portable plank washboard and enamel bowl rest on an embedded stone at the entry.
function washPlace(x,y,z){
  box(x,y-.05,z,.66,.20,.46,0x7b7666,M.stone)
  const a=[x-.16,y+.054,z-.15], b=[x+.13,y+.054,z-.15]
  const c=[x+.13,y+.37,z+.03], d=[x-.16,y+.37,z+.03]
  quad(a,b,c,d,0xa38662,M.wood)
  rod(d,[d[0],y+.04,z+.14],.022,DARK,M.wood,4,.022,0,0,false)
  rod(c,[c[0],y+.04,z+.14],.022,DARK,M.wood,4,.022,0,0,false)
  for(let i=1;i<7;i++){
    const t=i/7, r=y+.054+.316*t, v=z-.15+.18*t
    rod([a[0],r,v],[b[0],r,v],.012,0x897252,M.wood,4,.012,0,0,false)
  }
  const side=x+.17, cy=y+.044, radius=.12
  rod([side,cy,z+.07],[side,cy+.06,z+.07],radius*.65,0x879e9a,M.paint,8,radius,0,0,false)
  rod([side,cy+.013,z+.07],[side,cy+.014,z+.07],radius*.65,0x708e88,M.paint,8)
}

// Wetland patches use the authored river-belt lily silhouette and low stones.
function lilyPad(x,y,z,r,node,index){
  const yaw=unit(node,'lilyTurn',index)*2*Math.PI
  const col=pick(node,[0x657e47,0x768a50,0x526e46],'lilyTone',index)
  const rim=i=>[x+Math.cos(yaw+i*.84)*r,y,z+Math.sin(yaw+i*.84)*r*.73]
  for(let i=0;i<7;i++)triangle([x,y,z],rim(i+1),rim(i),col)
}

function shoreStone(u,v,r,node,sample,place){
  const points=Array.from({length:6},(_,i)=>{
    const angle=(i+unit(node,'stoneTurn'))*Math.PI/3
    const radius=r*(.76+.24*unit(node,'stoneSide',i))
    const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius*.74
    return [x,sample(u+x,v+z).bed-.012,z]
  })
  const top=[0,sample(u,v).bed+r*.38,0]
  const col=pick(node,[0x898a79,0x777c6c,0x9a9582],'shoreStone')
  place(u,v,0,0,()=>{
    for(let i=0;i<6;i++)triangle(points[(i+1)%6],points[i],top,col,M.stone)
  })
}

export function emitRiverLife(survey,bounds,full,compoundsAll){
  const {root,frame}=survey, {x0,x1,z0,z1,cx,cz}=bounds
  const [u0,v0]=frame.pointToSurvey(x0,z0).map(fromQ), [u1,v1]=frame.pointToSurvey(x1,z1).map(fromQ)
  const uLo=Math.min(u0,u1),uHi=Math.max(u0,u1),vLo=Math.min(v0,v1),vHi=Math.max(v0,v1)
  const uMid=(uLo+uHi)*.5
  const k=Math.round(uMid/P),j=valleyRow(root,uMid,(vLo+vHi)*.5)
  const reach=full?166:BANK_REACH
  if(vLo>j*P+AXIS_REACH+reach||vHi<j*P-AXIS_REACH-reach)return
  const townU=siteU(root,k,j)
  const nearTown=uLo<=townU+213&&uHi>=townU-366
  const lake=full&&basinProfileAt(root,Math.floor(uMid/P),j,uMid)
  const nearLake=lake&&uLo<lake.lakeU+62&&uHi>lake.lakeU-62
  if(!nearTown&&!nearLake)return
  const quayInRange=nearTown&&vLo<=j*P+AXIS_REACH+BANK_REACH&&vHi>=j*P-AXIS_REACH-BANK_REACH
  const plan=quayInRange?townPlan(root,k,j):null
  const banks=plan?[{side:-1,offset:plan.opposite},{side:1,offset:plan.bank}].flatMap(({side,offset})=>{
    const street=plan.streets.find(s=>s.v===offset)
    return street?[{side,street}]:[]
  }):[]
  if(!banks.length&&!nearLake)return
  const hasBridge=Number.isFinite(plan?.bridgeU)
  const bridgeDistance=u=>hasBridge?Math.abs(u-plan.bridgeU):Infinity
  const sample=bankSampler(survey)
  const display=(u,v)=>frame.pointToDisplay(toQ(u),toQ(v))
  const inside=(u,v,margin=0)=>{
    const [x,z]=display(u,v), m=toQ(margin)
    return x>=x0+m&&x<x1-m&&z>=z0+m&&z<z1-m
  }
  if(!full&&compoundsAll.some(c=>inside(c.su,c.sv)))return
  function open(u,v,clearance){
    const rd=roadAt(root,u,v)
    if(rd.kind!=='none'&&rd.dist<rd.halfW+clearance)return false
    return !compoundsAll.some(c=>padContains(c,u,v,clearance))
  }
  function detailFits(u,v,edge){
    if(!inside(u,v,edge)||bridgeDistance(u)<11||isUrbanPavedAt(root,u,v))return false
    const rd=roadAt(root,u,v)
    if(rd.kind!=='none'&&rd.dist<=Math.max(rd.halfW+2.3,rd.shoulderW))return false
    return !compoundsAll.some(c=>padContains(c,u,v,2.2))
  }
  const place=(u,v,y,yaw,fn)=>{
    const [x,z]=display(u,v)
    local(fromQ(x-cx),y,fromQ(z-cz),yaw+frame.turn*Math.PI/2,fn)
  }
  const county=countyNode(root,k,j), sites=[]
  for(const {side,street} of banks){
    if(uLo>street.hi+10||uHi<street.lo-10)continue
    const bank=child(child(county,'sector','riverfront',side),'district','quay')
    function tryLanding(u,node,priority){
      if(u<street.lo-5||u>street.hi+5||bridgeDistance(u)<12||u<uLo-7||u>uHi+7)return
      const axis=channelAxisV(root,j,u)
      const {halfW}=watershedAt(root,u,axis)
      if(!inside(u,axis+side*(halfW+1.15)))return
      const slope=(channelAxisV(root,j,u+5)-channelAxisV(root,j,u-5))/10
      const yaw=Math.atan2(side*slope,-side), sin=Math.sin(yaw), cos=Math.cos(yaw)
      const waterReach=Math.min(3.9,halfW*.60)
      const entry=unit(node,'shore')
      if(landing(6.8+1.9*entry,.27,.25))return
      landing(5.0+.38*entry,.155,.115)

      // A shorter low landing fits a narrow toe of bank without splitting the
      // visual deck or its support across independently streamed tiles.
      function landing(entrance,freeboard,minEntry){
        const length=(entrance+waterReach)*Math.hypot(1,slope), width=1.56+.36*unit(node,'landingWidth')
        const v=axis+side*(halfW+(entrance-waterReach)/2)
        if(!inside(u,v))return
        const fromLocal=(x,z)=>[u+x*cos+z*sin,v-x*sin+z*cos]
        const hz=length/2, hw=width/2
        const fits=(x,z)=>{const p=fromLocal(x,z);return inside(...p,.27)&&open(...p,2.5)}
        for(const x of [-hw,0,hw])for(const z of [-hz,0,hz])if(!fits(x,z))return
        const bankHeights=[-hw,0,hw].map(x=>sample(...fromLocal(x,-hz)))
        const high=Math.max(...bankHeights.map(p=>p.bed))+.045
        const water=sample(...fromLocal(0,hz)), low=water.stage+freeboard
        if(high-low<.065||high-low>.65||water.bed>water.stage-.08)return
        if(bankHeights.some(p=>high-p.bed>.26||p.bed-p.stage<minEntry))return
        for(const x of [-hw,0,hw])for(let dz=1;dz<length;dz++){
          const {bed}=sample(...fromLocal(x,dz-hz))
          if(bed>high+(low-high)*dz/length-.016)return
        }
        const boatSide=unit(node,'mooringSide')<.5?-1:1
        const boatLength=3.55+.67*unit(node,'hullLength'), boatWidth=.83+.23*unit(node,'hullWidth')
        const bx=boatSide*(hw+boatLength/2+.32), bz=hz-.26
        let boat=null
        const waterY=sample(...fromLocal(bx,bz)).stage
        const boatFits=[-boatLength/2,0,boatLength/2].every(dx=>[-boatWidth*.60,boatWidth*.60].every(dz=>{
          if(!fits(bx+dx,bz+dz))return false
          const r=sample(...fromLocal(bx+dx,bz+dz))
          return r.bed<waterY-.16&&Math.abs(r.stage-waterY)<.045
        }))
        if(boatFits)boat={x:bx,z:bz,y:waterY,length:boatLength,width:boatWidth,node,side:boatSide,postY:low+.31}
        sites.push({u,v,side,yaw,length,width,high,low,node,boat,priority,fromLocal,bed:(x,z)=>sample(...fromLocal(x,z)).bed})
        return true
      }
    }
    if(hasBridge)for(const sign of [-1,1]){
      const node=child(bank,'compound','bridgeLanding',sign)
      tryLanding(plan.bridgeU+sign*(19+unit(node,'offBridge')*12),node,.95+unit(node,'priority')*.05)
    }
    for(let i=Math.floor((uLo-14)/42);i<=Math.floor((uHi+14)/42);i++){
      const node=child(bank,'compound','landing',i)
      const u=i*42+9+24*unit(node,'site')
      if(bridgeDistance(u)>36&&unit(node,'chance')<.69)tryLanding(u,node,unit(node,'priority'))
    }
  }
  sites.sort((a,b)=>Number(!!b.boat)-Number(!!a.boat)||b.priority-a.priority)
  const landings=[sites.find(s=>s.side===-1),sites.find(s=>s.side===1)].filter(Boolean)
  for(const site of landings)place(site.u,site.v,0,site.yaw,()=>{
    deckGeometry(site,full)
    if(site.boat)boatGeometry(site.boat,site.width,full)
    if(full&&unit(site.node,'wash')<.55){
      const x=site.width/2+.62,z=-site.length/2-.65
      const p=site.fromLocal(x,z)
      if(inside(...p,.5)&&open(...p,1.6)){
        washPlace(x,site.bed(x,z),z)
        if(unit(site.node,'washingDay')<.64)dryingLine(site)
      }
    }
  })

  function dryingLine(site){
    const length=2.28+.46*unit(site.node,'lineLength')
    const x=site.width/2+.76+length/2,z=-site.length/2-1.15
    const sides=[x-length/2,x+length/2]
    const samples=[...sides,x].flatMap(a=>[z-.22,z+.22].map(b=>site.fromLocal(a,b)))
    if(samples.some(p=>!detailFits(...p,.27)))return
    const heights=samples.map(p=>sample(...p))
    if(heights.some(p=>p.bed-p.stage<.095))return
    const top=Math.max(...heights.map(p=>p.bed))+1.68
    if(heights.some(p=>top-p.bed>1.91))return
    for(const a of sides)rod([a,site.bed(a,z)-.025,z],[a,top+.048,z],.033,0x75613e,M.wood,5,.031)
    // The same hanging garments and pegs as the authored courtyards.
    seeded(bits(site.node,'riverLaundry'),()=>laundry(x,top,z,length))
  }

  const nearLanding=(u,v,margin)=>landings.some(site=>{
    const du=u-site.u,dv=v-site.v,c=Math.cos(site.yaw),s=Math.sin(site.yaw)
    const x=du*c-dv*s,z=du*s+dv*c
    if(Math.abs(x)<site.width/2+margin+.3&&z>-site.length/2-margin-1.4&&z<site.length/2+margin)return true
    const boat=site.boat
    return boat&&Math.abs(x-boat.x)<boat.length/2+margin+.2&&Math.abs(z-boat.z)<boat.width/2+margin+.2
  })
  let clumps=0
  for(const {side,street} of banks){
    const bank=child(child(county,'sector','riverfront',side),'district','reeds')
    for(let i=Math.floor(uLo/7);i<=Math.floor(uHi/7);i++){
      const node=child(bank,'detail','reed',i), u=i*7+.35+6.3*unit(node,'along')
      if(clumps>=(full?13:6)||u<street.lo-12||u>street.hi+12||bridgeDistance(u)<8||unit(node,'patch')<.24)continue
      const axis=channelAxisV(root,j,u)
      const {halfW}=watershedAt(root,u,axis)
      const v=axis+side*(halfW-1.3+unit(node,'across')*5.8)
      if(!inside(u,v,.40)||!open(u,v,1.3))continue
      if(landings.some(site=>Math.abs(u-site.u)<(site.boat?6.1:2.0)&&Math.abs(v-site.v)<site.length*.60))continue
      const {bed,stage}=sample(u,v)
      if(bed<stage-.32||bed>stage+.37)continue
      // Skip sharp cuts where the 3 m shore mesh bridges a deep scour.
      if(Math.abs(bed-heightAt(root,u,v).bedY)>.18)continue
      place(u,v,0,0,()=>reeds(0,bed-.025,0,node,full))
      clumps++
    }
  }
  if(!full)return

  // Keep the wider pool open and concentrate a few plant/stone groups in its
  // shallows and quiet urban pockets. They are independently owned by tile.
  for(const side of [-1,1])for(let i=Math.floor(uLo/9);i<=Math.floor(uHi/9);i++){
    const node=child(root,'shoreDetail',j,side,i), u=i*9+.4+8.1*unit(node,'station')
    if(u<uLo||u>uHi||unit(node,'patch')<.42)continue
    const urban=banks.some(b=>b.side===side&&u>=b.street.lo-8&&u<=b.street.hi+8)
    const axis=channelAxisV(root,j,u)
    const {halfW,isLake}=watershedAt(root,u,axis)
    if(!urban&&!(nearLake&&isLake&&halfW>=14))continue
    const waterV=axis+side*(halfW-1.55)
    if(detailFits(u,waterV,1.35)&&!nearLanding(u,waterV,1.35)){
      for(let n=0;n<5;n++){
        const x=(unit(node,'lilyU',n)-.5)*1.95,z=(unit(node,'lilyV',n)-.5)*1.3
        const r=.095+.12*unit(node,'lilySize',n)
        const U=u+x,V=waterV+z,p=sample(U,V)
        if(p.bed>=p.stage-.05||p.bed<=p.stage-.46)continue
        const submerged=[-r,r].every(dx=>[-r,r].every(dz=>{
          const edge=sample(U+dx,V+dz)
          return edge.bed<edge.stage-.012
        }))
        if(submerged)place(U,V,p.stage+.014,0,()=>lilyPad(0,0,0,r,node,n))
      }
    }
    for(const d of [1.1,2.1,3.1]){
      const v=axis+side*(halfW+d)
      if(nearLanding(u,v,.35)||!detailFits(u,v,.4))continue
      const {bed,stage}=sample(u,v)
      if(bed<stage+.018||bed>stage+.39)continue
      shoreStone(u,v,.14+.15*unit(node,'stoneSize'),node,sample,place)
      break
    }
  }
}
