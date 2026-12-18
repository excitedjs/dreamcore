import {buildEstate,estateStyle} from './estate.js'
import {tenancy,streetProgram} from './commerce.js'
import {stems} from './plates.js'
import {key,stream} from './world-seed.js'
import {riverProfile} from './districts/river-belt.js'
import {shoreDistance,shoreStop,landing} from './districts/lakeshore.js'
import {survey} from './region.js'
import {urbanCornerElev} from './terrain.js'
import {countryPlan} from './districts/countryside.js'
import {placementFootprints as props} from './footprints.js'

const P=Math.PI,Q=P/2
const groundProps=new Set(['planters','bench','pot','bush','grass','bicycle','iceCart'])
const urban=p=>['flats','shops','market','corner','cottages','park','factory','hospital','cinema','school','civicShop'].includes(p.kind)

// Canonical elevation at 36 m lattice intersection (i, j), shared identically by all 4 touching blocks.
// Returns 0 at any corner touching a river or lake so bridges and shores meet at 0.000 mm.
function cornerH(seed,i,j){
  let city=null
  for(const [di,dj] of [[-1,-1],[0,-1],[-1,0],[0,0]]){
    const s=survey(seed,i+di,j+dj)
    if(s.kind==='river'||s.kind==='lake')return 0
    if(!city&&urban(s))city=s.city
  }
  return city?urbanCornerElev(seed,city,i,j):0
}
function bilinear(c,x,z){
  const u=(x+18)/36, v=(z+18)/36
  return (1-u)*(1-v)*c[0]+u*(1-v)*c[1]+(1-u)*v*c[2]+u*v*c[3]
}

export function blockPlan(seed,i,j){
  const site=survey(seed,i,j)
  const {west,north,id,kind,turn,family,name,city,waterSeed}=site
  const roads=[]
  if(north)roads.push({x:0,z:-18+north/2,width:36,length:north})
  if(west)roads.push({x:-18+west/2,z:north/2,width:west,length:36-north})
  const a=-18+west,back=-18+north
  const lot={a,b:18,back,front:18,j:turn<2?2:1,kind,turn,north,west,family,name,
    district:[site.left,site.top,site.right,site.bottom],city:city.name}
  const lots=[lot]
  if(kind==='lake'){
    const {lake}=site,col=i-lake.i,row=j-lake.j
    const plan=[{type:'lakeshore',x:0,z:0,yaw:0,seed:lake.id,col,row}]
    const stop=shoreStop(lake.id,col,row)
    lot.stop=stop
    const [jettyX,jettyZ]=landing(lake.id)
    for(let k=0;k<15&&plan.length<5;k++){
      const tree=key(id,'lake tree/'+k),r=stream(key(tree,'placement'))
      const x=r(-14,14),z=r(-14,14),X=x+col*36+18,Z=z+row*36+18
      if(shoreDistance(lake.id,X,Z)<4||Math.abs(Z-jettyZ)<3.5&&X<jettyX+4)continue
      if(stop&&Math.hypot(x-stop[0],z-stop[1])<3)continue
      if(plan.slice(1).some(p=>Math.hypot(p.x-x,p.z-z)<6.3))continue
      plan.push({type:'tree',x,z,yaw:0,species:r.pick(['willow','plane','poplar','camphor']),
        seed:tree,height:r(5.7,9.6),width:r(.61,.85)})
    }
    return {plan,roads,lots,name}
  }
  if(kind==='river'){
    const plan=[{type:'riverBelt',x:0,z:0,yaw:0,seed:waterSeed,row:j,north}]
    for(const side of [-1,1])for(const sign of [-1,1]){
      const tree=key(id,'river tree/'+side+'/'+sign),r=stream(key(tree,'placement'))
      const z=sign*r(4.2,11.5),x=riverProfile(waterSeed,j*36+18+z)[side===1?1:0]+side*r(2.96,5.45)
      if(Math.abs(x)>14.3||north&&z<north-13||r()<.22)continue
      plan.push({type:'tree',x,z,yaw:0,species:r.pick(['willow','willow','camphor','poplar']),
        height:r(6.2,9.3),width:r(.61,.84),seed:tree})
    }
    return {plan,roads,lots,name}
  }
  if(kind==='village'||kind==='fields'){
    const isField=s=>s.kind==='fields'
    const isRural=s=>s.kind==='fields'||s.kind==='village'
    const nSite=survey(seed,i,j-1), sSite=survey(seed,i,j+1)
    const wSite=survey(seed,i-1,j), eSite=survey(seed,i+1,j)
    const nwSite=survey(seed,i-1,j-1), neSite=survey(seed,i+1,j-1)
    const swSite=survey(seed,i-1,j+1), seSite=survey(seed,i+1,j+1)
    const openN=kind==='fields'&&!north&&isField(nSite)&&west===nSite.west
    const openS=kind==='fields'&&!sSite.north&&isField(sSite)&&west===sSite.west
    const openW=kind==='fields'&&!west&&isField(wSite)&&north===wSite.north
    const openE=kind==='fields'&&!eSite.west&&isField(eSite)&&north===eSite.north
    const cornerOpen=(dx,dz)=>{
      const dSite=dx<0?(dz<0?nwSite:swSite):(dz<0?neSite:seSite)
      const hSite=dx<0?wSite:eSite, vSite=dz<0?nSite:sSite
      const seamH=dx<0?(!west&&!vSite.west):(!eSite.west&&!dSite.west)
      const seamV=dz<0?(!north&&!hSite.north):(!sSite.north&&!dSite.north)
      return isField(dSite)&&seamH&&seamV
    }
    const plan=countryPlan({seed:id,family,worldSeed:seed,west,north,
      openN,openS,openE,openW,
      openNW:openN&&openW&&cornerOpen(-1,-1),
      openNE:openN&&openE&&cornerOpen(1,-1),
      openSW:openS&&openW&&cornerOpen(-1,1),
      openSE:openS&&openE&&cornerOpen(1,1),
      terrain:true,southRoad:sSite.north>0,eastRoad:eSite.west>0,
      ruralN:isRural(nSite),ruralS:isRural(sSite),ruralW:isRural(wSite),ruralE:isRural(eSite),
      ruralNW:isRural(nwSite),ruralNE:isRural(neSite),ruralSW:isRural(swSite),ruralSE:isRural(seSite),
      h00:cornerH(seed,i,j),h10:cornerH(seed,i+1,j),h01:cornerH(seed,i,j+1),h11:cornerH(seed,i+1,j+1),
      i,j,village:kind==='village'})
    if(site.tower){
      const n=plan.findIndex(p=>p.type==='oldLaneHouse')
      const tower={type:'waterTower',x:-6.95,z:-7.5,yaw:0,seed:key(id,'tower')}
      if(plan[0].villageY)tower.y=plan[0].villageY
      if(n>=0)plan[n]=tower
      else plan.push(tower)
    }
    return {plan,roads,lots,name}
  }
  return urbanBlock(seed,i,j,site,roads)
}

// The survey grid is an index into a continuous plan. Give a building to
// its centre cell exactly once, and let adjacent pavements see its feet.
const plans=new Map()
function urbanBlock(seed,i,j,site,roads){
  const cacheKey=[seed,site.left,site.top].join('/')
  let blocks=plans.get(cacheKey)
  if(blocks){
    plans.delete(cacheKey)
    plans.set(cacheKey,blocks)
  }else{
    blocks=districtPlan(seed,site)
    if(plans.size>=32)plans.delete(plans.keys().next().value)
    plans.set(cacheKey,blocks)
  }
  const cell=blocks.get(i+','+j)
  const {lot,items,neighbors}=cell
  const elev=lot.elev??0
  const lots=[{...lot,corners:lot.corners?.slice(),district:[...lot.district],gate:lot.gate?.slice(),stop:lot.stop?.slice(),look:lot.look?.slice(),lane:lot.lane&&{...lot.lane}}]
  const lift=p=>!elev||groundProps.has(p.type)?{...p}:{...p,y:(p.y??0)+elev}
  const ground={type:'townGround',x:0,z:0,yaw:0,seed:key(site.id,'ground'),roads,lots,chunk:true,
    neighbors:neighbors.map(lift)}
  if(elev)ground.y=elev
  return {plan:[ground,...items.map(lift)],roads,lots,name:site.name}
}

function districtPlan(seed,{left,top,right,bottom}){
  const cells=new Map()
  const cell=(i,j)=>cells.get(i+','+j)
  for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
    const site=survey(seed,i,j)
    if(!urban(site))continue
    const {west,north,family,kind,name,city,turn}=site
    const eastSite=survey(seed,i+1,j),southSite=survey(seed,i,j+1)
    const westSite=survey(seed,i-1,j),northSite=survey(seed,i,j-1)
    const corners=[cornerH(seed,i,j),cornerH(seed,i+1,j),cornerH(seed,i,j+1),cornerH(seed,i+1,j+1)]
    const elev=Math.round((corners[0]+corners[1]+corners[2]+corners[3])*25)/100
    const lot={a:-18+west,b:18,back:-18+north,front:18,i,row:j,kind,name,family,city:city.name,
      north,west,east:eastSite.west,south:southSite.north,elev,corners,
      eastTaper:!urban(eastSite),southTaper:!urban(southSite),
      westTaper:!urban(westSite),northTaper:!urban(northSite),
      district:[left,top,right,bottom],j:turn<2?2:1,turn,parkVariant:site.parkVariant??0}
    cells.set(i+','+j,{i,j,lot,site,items:[],neighbors:[],bounds:[]})
  }
  const parcels=[]
  function allocate(first,n,m,estate){
    const {i,j,site}=first
    const id=key(site.family,'parcel/'+i+'/'+j)
    const members=[]
    for(let z=j;z<j+m;z++)for(let x=i;x<i+n;x++){
      const part=cell(x,z)
      part.lot.parcel=id
      members.push(part)
    }
    parcels.push({i,j,n,m,id,site,members,estate})
  }
  // Lay out the largest connected housing courts first. A rural fringe
  // can cut off a corner. Recompute the remaining rectangles after each cut.
  for(;;){
    let best,score=0
    for(const part of cells.values()){
      const {i,j,site,lot}=part
      if(lot.parcel!==undefined||site.kind!=='flats')continue
      let n=right-i
      for(let z=j;z<bottom&&n>=2;z++){
        for(let x=0;x<n;x++){
          const p=cell(i+x,z)
          if(!p||p.lot.family!==lot.family||p.site.kind!=='flats'||p.lot.parcel!==undefined){n=x;break}
        }
        const m=z-j+1
        if(n<2||m<2||m>3)continue
        const c=site.city
        const cw=Math.min(n,3)
        const main=c.estateI>=i&&c.estateI<i+cw&&c.estateJ>=j&&c.estateJ<j+m
        // Cap non-central estates to <= 6 cells (2×2 / 2×3 / 3×2) so towns have varied compounds instead of mega-barracks.
        const fn=main?cw:Math.min(cw,Math.floor(6/m))
        if(fn<2)continue
        const rank=fn*m+(main?32:0)
        if(rank>score){best=[part,fn,m];score=rank}
      }
    }
    if(!best)break
    allocate(...best,true)
  }
  // A single ribbon of small businesses faces a street, even if its
  // tenancies, awnings and service yards span several loading cells.
  for(const part of cells.values()){
    const {lot,i,j,site}=part
    if(lot.parcel!==undefined)continue
    const across=(site.turn&1)===0
    let count=1
    const cH=lot.corners
    const sloped=cH&&Math.max(...cH)-Math.min(...cH)>.45
    // On steep hilly towns, step shops & cottages block-by-block so buildings follow the hillside slope!
    const mergeable=site.kind==='factory'||(site.large&&(site.kind==='hospital'||site.kind==='school'))||
      (!sloped&&(site.kind==='shops'||site.kind==='cottages'))
    if(mergeable){
      for(;;count++){
        const next=cell(i+(across?count:0),j+(across?0:count))
        if(!next||next.lot.parcel!==undefined||next.lot.family!==lot.family||
          next.lot.kind!==lot.kind||next.site.turn!==site.turn||
          (site.large&&!next.site.large)||
          (across?next.lot.west||next.lot.north!==lot.north:next.lot.north||next.lot.west!==lot.west))break
      }
    }
    allocate(part,across?count:1,across?1:count,false)
  }
  for(const {i,j,n,m,id,site,members,estate} of parcels){
    const {west,north,kind,family,districtSeed}=site
    const W=n*36-west,D=m*36-north
    const turn=estate?(W>D*1.28?1:D>W*1.28?0:key(family,'axis')%2):((site.turn%4)+4)%4
    const swap=(turn&1)!==0
    const w=swap?D:W,d=swap?W:D
    // Exact 4-way orthonormal transform (0=N, 1=W, 2=S, 3=E frontage at v=0).
    const point=(u,v)=>
      turn===0?[west+u,north+v]:
      turn===1?[west+v,north+D-u]:
      turn===2?[west+W-u,north+D-v]:
      [west+W-v,north+u]
    const target=(X,Z)=>cell(i+Math.floor(X/36),j+Math.floor(Z/36))
    function emit(item,u,v,ex,ez){
      const [x,z]=point(u,v),owner=target(x,z)
      const a=swap?ez:ex,b=swap?ex:ez
      for(const p of members){
        const X=x-(p.i-i)*36-18,Z=z-(p.j-j)*36-18
        if(Math.abs(X)>a+22||Math.abs(Z)>b+22)continue
        const relative={...item,x:X,z:Z,yaw:item.yaw+turn*Q}
        if(p===owner)p.items.push(relative)
        else p.neighbors.push(relative)
        p.bounds.push({x:X,z:Z,a,b})
      }
    }
    const street=key(site.city.id,swap?'street-x/'+i:'street/'+j)
    const result=parcel({id,family,w,d,kind,west,north,estate,emit,street,site,
      firstIndex:swap?-(j+m)*6:i*6,plate:(estate?'estate':'bazaar')+(districtSeed%stems.length)})
    const isCivic=['hospital','cinema','school','civicShop','park','factory'].includes(kind)
    // Canonical road-center entrance approach & facade look target (works for all 4 turns & 2×1 parcels).
    const lot0=members[0].lot
    const roadW=turn===0?lot0.north:turn===1?lot0.west:turn===2?lot0.south:lot0.east
    const sw=roadW>=3.9?1.66:0
    const eyeV=roadW>0?(turn<2?-(roadW+sw)*.5:-(roadW-sw)*.5):.8
    const [entryU,entryV]=point(w*.5,eyeV)
    const [lookU,lookV]=point(w*.5,kind==='park'?14:kind==='school'?16:kind==='civicShop'?10.6:12)
    const lookY=
      kind==='hospital'?(site.large?7.2:4.6):
      kind==='school'?7.5:
      kind==='cinema'?5.2:
      kind==='factory'?5.0:
      kind==='civicShop'?3.8:
      kind==='park'?3.2:2.6
    const primary=isCivic?(cell(
      i+Math.min(n-1,Math.max(0,Math.floor(entryU/36))),
      j+Math.min(m-1,Math.max(0,Math.floor(entryV/36)))
    )??members[0]):null
    // Anchor every parcel's flat terrace flush to the sloping street right at its actual entrance/gate!
    const sampleParcelB=(U,V)=>{
      const pi=Math.min(n-1,Math.max(0,Math.floor(U/36)))
      const pj=Math.min(m-1,Math.max(0,Math.floor(V/36)))
      const c=cell(i+pi,j+pj)??members[0]
      return bilinear(c.lot.corners,Math.max(-18,Math.min(18,U-pi*36-18)),Math.max(-18,Math.min(18,V-pj*36-18)))
    }
    let parcelElev
    if(estate){
      // Average member corners so 2×2 hillside estates stay within easy step/stair reach on all sides.
      let sum=0
      for(const mp of members)for(const ch of mp.lot.corners)sum+=ch
      parcelElev=Math.round((sum/(members.length*4))*100)/100
    }else if(isCivic){
      parcelElev=Math.round(sampleParcelB(entryU,entryV)*100)/100
    }else if(roadW>0){
      const [fU,fV]=point(w*.5,0)
      parcelElev=Math.round(sampleParcelB(fU,fV)*100)/100
    }else{
      const [cU,cV]=point(w*.5,d*.5)
      parcelElev=Math.round(sampleParcelB(cU,cV)*100)/100
    }
    for(const p of members){
      const lot=p.lot
      lot.elev=parcelElev
      lot.sameN=cell(p.i,p.j-1)?.lot.parcel===id
      lot.sameS=cell(p.i,p.j+1)?.lot.parcel===id
      lot.sameW=cell(p.i-1,p.j)?.lot.parcel===id
      lot.sameE=cell(p.i+1,p.j)?.lot.parcel===id
      if(estate){
        const {spine,gateZ,width,variant}=result
        lot.estate=true
        lot.turn=0
        lot.layout=variant
        const [U,V]=point(spine,gateZ)
        const X=U-(p.i-i)*36-18,Z=V-(p.j-j)*36-18
        const center=turn?Z:X
        if(Math.abs(center)<18+width/2)lot.lane={axis:turn?'x':'z',center,width}
        lot.gate=[X,Z,turn]
      }else if(kind==='shops'||kind==='corner'){
        lot.street=street
        lot.program=streetProgram(street).name
      }
      // Civic compounds & parks emit ONE canonical road-center entrance landmark on primary
      // (without clamping to tile bounds) and suppress fallback NW stops on sibling cells.
      if(isCivic){
        if(p===primary){
          lot.stop=[entryU-(p.i-i)*36-18,entryV-(p.j-j)*36-18]
          lot.look=[lookU-(p.i-i)*36-18,lookV-(p.j-j)*36-18]
          lot.lookY=lookY
        }else{
          lot.stop=null
        }
      }else if(lot.north||lot.west){
        lot.stop=[-18+(lot.west?lot.west/2:1.27),-18+(lot.north?lot.north/2:1.27)]
      }else{
        const choices=[]
        if(lot.lane&&Math.abs(lot.lane.center)<17){
          choices.push(turn?[-7,lot.lane.center]:[lot.lane.center,-7])
        }
        for(const u of [-15,-9,-4,1,6,11,15])for(const v of [-15,-10,-5,0,5,10,15])choices.push([u,v])
        lot.stop=choices.find(([x,z])=>!p.bounds.some(b=>Math.abs(x-b.x)<b.a+.63&&Math.abs(z-b.z)<b.b+.63))
      }
    }
    // Place 1990s cantilever traffic lights at main arterial intersections (Tier 1 trunk × through)!
    for(const p of members){
      if(p.lot.north>=5.8&&p.lot.west>=5.2){
        const tl1x=-18+p.lot.west+.72, tl1z=-18+p.lot.north+.72
        const tl2x=-18+p.lot.west+.72, tl2z=-18+p.lot.north+4.6
        const clear=(tx,tz)=>!p.bounds.some(b=>Math.abs(tx-b.x)<b.a+.48&&Math.abs(tz-b.z)<b.b+.48)
        if(clear(tl1x,tl1z)){
          p.items.push({type:'trafficLight',seed:key(id,'traffic/0'),family,x:tl1x,z:tl1z,yaw:Q,phase:0})
          p.bounds.push({x:tl1x,z:tl1z,a:.45,b:.45})
        }
        if(clear(tl2x,tl2z)){
          p.items.push({type:'trafficLight',seed:key(id,'traffic/1'),family,x:tl2x,z:tl2z,yaw:P,phase:1})
          p.bounds.push({x:tl2x,z:tl2z,a:.45,b:.45})
        }
      }
    }
  }
  return cells
}

function parcel({id,family,w,d,kind,west,north,estate,emit,street,site,firstIndex,plate}){
  const r=stream(key(id,'architecture'))
  const used=[],treeSites=[]
  let built=0

  // Work in metres from the left corner of the chosen frontage. Reserve
  // the full projected silhouette, including roofs and asymmetric overhangs.
  function place(tag,type,u,v,yaw,opts={},size=props[type]){
    const [half,back,front=back]=size
    const C=Math.cos(yaw),S=Math.sin(yaw),shift=(front-back)/2,deep=(front+back)/2
    const x=u+S*shift,z=v+C*shift
    const a=Math.abs(C)*half+Math.abs(S)*deep,b=Math.abs(S)*half+Math.abs(C)*deep
    if(x-a<.2||z-b<.2||x+a>w-.2||z+b>d-.2)return false
    for(const p of used)if(Math.abs(x-p.x)<a+p.a+.047&&Math.abs(z-p.z)<b+p.b+.047)return false
    if(type==='tree'){
      if(used.some(p=>p.type==='lamp'&&Math.hypot(x-p.x,z-p.z)<5.55))return false
      if(treeSites.some(([X,Z])=>Math.hypot(X-x,Z-z)<8.9))return false
      treeSites.push([x,z])
    }
    if(type==='lamp'&&treeSites.some(([X,Z])=>Math.hypot(X-x,Z-z)<5.55))return false
    used.push({x,z,a,b,type})
    if(type==='highStreet')built+=(opts.width-.16)*7
    if(type==='oldLaneHouse')built+=(opts.width-.4)*5.5
    emit({type,seed:key(id,tag),family,yaw,...opts},u,v,a+Math.abs(S*shift),b+Math.abs(C*shift))
    return true
  }

  if(estate)return buildEstate({id,family,w,d,place,plate})
  // Split a continuous street wall into irregular tenancies. The opening
  // between two shops sometimes leads through to the shared service yard.
  function row(tag,lo,hi,depth,angle,homes=false,side=false){
    const cut=stream(key(id,tag)),length=hi-lo
    const n=Math.max(1,Math.min(Math.floor(length/6.49),Math.round(length/cut(7.3,10.7))))
    const chance=tag==='rear'||side?.19:.63
    const passage=n>=3&&length>n*7.2&&cut()<chance?Math.floor(cut(1,n)):-1
    const extra=passage<0?0:cut(1.05,1.72)
    const pitch=(length-extra)/n
    let start=lo
    const program=tag==='front'||tag==='shop'?street:key(id,'secondary/'+tag)
    for(let k=0;k<n;k++){
      const tagKey=tag+'/'+k,draw=stream(key(id,tagKey))
      if(k===passage)start+=extra
      const drift=Math.min(.72,(pitch-6.24)/2)
      const end=k===n-1?hi:lo+(k+1)*pitch+(passage>0&&k>=passage?extra:0)+cut(-drift,drift)
      const along=(start+end)/2,width=end-start-draw(.30,.56)
      // Organic 1990s non-orthogonal street wall: varied setbacks & crooked alley angles
      // safely clamped inside parcel margins (preserve tight market/wing aisle offsets when side=true!).
      const jitter=side?(homes?.26:.14):(homes?.72:.55)
      const rawAt=depth+draw(-jitter,jitter)
      const at=side?rawAt:Math.max(homes?4.85:5.5,Math.min(d-(homes?4.85:5.5),rawAt))
      const yaw=angle+draw(side?-.015:(homes?-.055:-.030),side?.015:(homes?.055:.030))
      const x=side?at:along,z=side?along:at
      if(homes){
        if(!place(tagKey,'oldLaneHouse',x,z,yaw,{width,style:draw.pick([0,1,2,3])},[width/2,3.18,4.27])){
          place(tagKey,'oldLaneHouse',side?depth:along,side?along:depth,angle,{width,style:draw.pick([0,1,2,3])},[width/2,3.18,4.27])
        }
      }else{
        const lease=tenancy(program,firstIndex+k)
        if(!place(tagKey,'highStreet',x,z,yaw,{width,...lease,street:program,index:firstIndex+k},[width/2+.02,3.7,5.5])){
          place(tagKey,'highStreet',side?depth:along,side?along:depth,angle,{width,...lease,street:program,index:firstIndex+k},[width/2+.02,3.7,5.5])
        }
      }
      start=end
    }
  }
  const yardSeed=key(id,'yard'),front=stream(key(id,'frontage'))
  const trike=draw=>({style:draw.pick([0,1,2]),cab:draw()<.52})
  let near,far
  if(kind==='factory'){
    // Industrial textile mill compound: 56×20 m sawtooth workshop, 26 m smokestack,
    // water reservoir, guardroom and factory gate facing the north street frontage.
    if(w>=59&&d>=23){
      const millV=Math.min(d-10.8,Math.max(11.4,d*.47))
      place('mill','textileMill',w/2,millV,P,{},[28.1,10.1])
      for(const hand of [-1,1]){
        const tx=w/2+hand*Math.min(31.5,w/2-3.2)
        place('mill/tree/'+hand,'tree',tx,millV-4+r(-1.5,1.5),0,
          {species:r.pick(['plane','camphor','poplar']),height:r(6.6,8.8),width:r(.62,.78)},[2.5,2.5])
        place('mill/lamp/'+hand,'lamp',w/2+hand*12,1.15,Q)
      }
      place('mill/bikes','bikeShed',w/2-14,d-3.1,0)
      place('mill/notice','notice',w/2+11,1.3,P)
    }else{
      row('front',.31,w-.31,6.2,P,false)
      row('rear',.31,w-.31,d-5.5,0,true)
      near=10.5;far=d-9.5
    }
  }else if(kind==='hospital'){
    // 1990s Township Health Clinic (1×1) or County People's Hospital (2×1).
    const large=!!site.large&&w>=50&&d>=24
    const hv=large?Math.min(d-8.2,14.8):Math.min(d-14.5,9.0)
    place('hospital','hospital',w*.5,hv,P,{large},large?[23.4,8.2]:[10.9,6.8])
    if(!large){
      // Enclosed clinic rear courtyard: staff/inpatient bungalows, pharmacy store, brick perimeter walls & shade trees.
      row('hospital/rear',1.2,w-1.2,d-5.2,0,true)
      place('hospital/store','brickStores',Math.max(5.2,w*.26),Math.min(d-11.2,hv+9.8),0)
      place('hospital/bikes','bikeShed',Math.min(w-5.2,w*.74),Math.min(d-11.2,hv+9.4),0)
      for(const s of [-1,1]){
        const wx=s<0?.85:w-.85
        if(d>24)place('hospital/wall/'+s,'patchedWall',wx,(hv+d-5.2)*.5,Q,{width:Math.min(10,d-hv-11),style:1},[Math.min(10,d-hv-11)*.5,.28])
      }
    }else{
      place('hospital/bikes','bikeShed',Math.max(4.6,w*.18),Math.min(d-3.2,hv+9.4),0)
      place('hospital/store','brickStores',Math.min(w-6.0,w*.80),Math.min(d-3.4,hv+9.6),0)
    }
    place('hospital/notice','notice',Math.min(w-3.2,w*.5+(large?11:6.8)),2.4,P)
    place('hospital/bench','bench',Math.max(3.2,w*.5-(large?10:6.8)),2.8,0)
    place('hospital/lamp','lamp',w*.5+(large?6.5:4.5),1.6,Q)
    for(const [k,tx,tz] of [[0,3.2,3.6],[1,w-3.2,3.8],[2,3.4,hv+7.2],[3,w-3.4,hv+7.4],[4,w*.5,Math.min(d-9.8,hv+10.5)]]){
      place('hospital/tree/'+k,'tree',tx,tz,0,
        {species:r.pick(['camphor','plane','pagoda']),height:r(6.6,8.8),width:r(.64,.80)},[2.2,2.2])
    }
  }else if(kind==='cinema'){
    // 1990s County Cinema (人民电影院) or Workers' Cultural Palace (工人文化宫).
    const palace=!!site.palace
    const cv=Math.min(d-10.5,14.8)
    place('cinema','cinema',w*.5,cv,P,{palace},[11.2,10.2,11.0])
    place('cinema/ice','iceCart',Math.max(3.0,w*.5-11.8),5.8,Q)
    place('cinema/bikes','bikeShed',Math.min(w-4.5,w-5.2),d-3.2,0)
    place('cinema/store','brickStores',Math.max(5.0,5.2),d-3.6,0)
    place('cinema/bike/0','bicycle',Math.max(2.6,w*.5-9.2),3.2,Q+r(-.2,.2))
    place('cinema/bike/1','bicycle',Math.max(2.6,w*.5-7.4),3.0,Q+r(-.2,.2))
    place('cinema/bench','bench',Math.min(w-2.6,w*.5+9.2),3.6,-Q+r(-.1,.1))
    place('cinema/lamp','lamp',w*.5+6.2,1.6,Q)
    for(const [k,tx,tz] of [[0,2.8,3.6],[1,w-2.8,3.8],[2,2.8,d*.52],[3,w-2.8,d*.54]]){
      place('cinema/tree/'+k,'tree',tx,tz,0,
        {species:r.pick(['plane','camphor','pagoda']),height:r(6.8,9.0),width:r(.66,.82)},[2.2,2.2])
    }
  }else if(kind==='school'){
    // 1990s Open-Gallery Elementary School (外廊式小学教学楼 + 升旗台 + 跑道操场 + 双篮球架 + 乒乓球台 + 校门).
    const large=!!site.large&&w>=48
    const sv=Math.max(15.2,d-7.2)
    const splitV=Math.max(8,d-12.5), pmV=(3.0+splitV-1.2)*.5, pD=splitV-4.2
    const tw=Math.min(w*.5-3.2,14.2), th=Math.min(pD*.5-.5,6.8)
    const inW=Math.max(2,tw-2.8), inH=Math.max(1.8,th-2.4)
    const cw=Math.min(4.8,Math.max(3.2,inW*.46)), ch=Math.min(4.4,Math.max(2.8,inH*.82))
    const bcX=w*.5+Math.min(tw-cw-2.2,Math.max(1.0,inW*.35))
    place('school','school',w*.5,sv,P,{large},large?[21.4,6.0]:[11.3,5.6])
    place('school/gate','schoolGate',w*.5,1.3,P,{central:!large},[8.5,.6])
    // Flag dais centered cleanly on the concrete apron in front of the teaching building (outside track!).
    place('school/flag','flagPole',w*.5,Math.min(sv-6.5,splitV+.8),P)
    // Opposing pair of outdoor steel basketball hoops aligned directly to the painted concrete court baselines!
    const hoopZ1=Math.max(4.4,pmV-ch+.4), hoopZ2=Math.min(splitV-1.6,pmV+ch-.4)
    place('school/hoop/0','basketballHoop',bcX,hoopZ1,0)
    if(hoopZ2-hoopZ1>=4.4)place('school/hoop/1','basketballHoop',bcX,hoopZ2,P)
    // Concrete outdoor ping-pong table tucked cleanly on the concrete apron beside the teaching building.
    place('school/pp/0','pingPongTable',Math.max(4.4,w*.5-6.6),Math.min(sv-6.5,splitV+.8),0)
    if(large)place('school/pp/1','pingPongTable',Math.max(4.4,w*.5-6.6)-4.2,Math.min(sv-6.5,splitV+.8),0)
    // Bike shed tucked cleanly outside the running track perimeter.
    place('school/bikes','bikeShed',Math.max(2.2,w*.5-tw-1.5),pmV,Q)
    place('school/notice','notice',Math.min(w-3.5,w*.5+6.2),2.6,P)
    for(const [k,tx,tz] of [[0,2.4,3.2],[1,w-2.4,3.2],[2,2.8,d-3.2]]){
      place('school/tree/'+k,'tree',tx,tz,0,
        {species:r.pick(['plane','camphor','pagoda']),height:r(6.6,8.8),width:r(.62,.78)},[2.4,2.4])
    }
  }else if(kind==='civicShop'){
    // 1990s County Post Office (中国邮电), Supply Co-op (供销合作社), or Xinhua Bookstore (新华书店).
    // Front main building + enclosed rear staff/warehouse courtyard + street-side shade trees (no barren plaza!).
    const variant=site.civicVariant??0
    const postal=!!site.postal
    const shopV=8.0
    place('civicShop','civicShop',w*.5,shopV,P,{variant,postal},[11.1,5.2,6.8])
    // Rear courtyard row of 1-2 storey staff quarters / warehouses along the back edge.
    row('civicShop/rear',1.2,w-1.2,d-5.2,0,true)
    // Mid-courtyard storeroom, cycle shed, delivery trike & yard scene.
    place('civicShop/store','brickStores',Math.max(5.4,w*.28),Math.min(d-11.2,shopV+9.6),0)
    place('civicShop/bikes','bikeShed',Math.min(w-5.0,w*.74),Math.min(d-11.2,shopV+9.2),0)
    place('civicShop/trike','deliveryTrike',w*.5,Math.min(d-10.5,shopV+8.4),r(-.3,.3),trike(r))
    // Brick courtyard enclosure walls along left & right side edges behind the main building.
    for(const s of [-1,1]){
      const wx=s<0?.85:w-.85
      if(d>24)place('civicShop/wall/'+s,'patchedWall',wx,(shopV+d-5.2)*.5,Q,{width:Math.min(10,d-shopV-10.5),style:1},[Math.min(10,d-shopV-10.5)*.5,.28])
    }
    place('civicShop/bench','bench',Math.max(2.6,w*.5-7.8),1.6,0)
    place('civicShop/bike','bicycle',Math.min(w-2.4,w*.5+7.8),1.7,r(-.25,.25))
    place('civicShop/lamp','lamp',w*.5+8.6,1.3,Q)
    for(const [k,tx,tz] of [[0,2.8,3.4],[1,w-2.8,3.6],[2,3.2,shopV+8.6],[3,w-3.2,shopV+8.8],[4,w*.5,d-11.8]]){
      place('civicShop/tree/'+k,'tree',tx,tz,0,
        {species:r.pick(['camphor','plane','pagoda']),height:r(6.6,8.8),width:r(.64,.80)},[2.2,2.2])
    }
  }else if(kind==='park'){
    // Three distinct 1995 county pocket-park variants matching town-ground.js & block-proxy.js!
    const pv=site.parkVariant??0
    // Slotted masonry wall (花格围墙) with pedestrian opening along street edge.
    const wallW=Math.min(w-2.4,22)
    place('park/wall','parkWall',w*.5,1.15,P,{width:wallW},[wallW/2,.4])
    if(pv===0){
      // Variant 0: Old-Tree Pavilion Court (organic angled pavilion & paths).
      place('pavilion','parkPavilion',Math.min(w-5.2,Math.max(6.2,w*.32+r(-1,1))),Math.min(d-5.2,d*.68+r(-1,1)),r(-.24,.24))
      place('chess','yardScene',Math.min(w-4.2,w*.68),Math.max(5.5,d*.36),r(-.35,.35),{variant:0})
      place('bed/0','flowerBed',Math.max(4.5,w*.26),Math.max(4.8,d*.24),r(-.18,.18),{width:4.4,depth:2.0},[2.3,1.1])
      place('bed/1','flowerBed',Math.min(w-4.5,w*.74),Math.min(d-4.4,d*.76),r(-.18,.18),{width:4.2,depth:2.0},[2.2,1.1])
      place('bench/0','bench',w*.52,Math.max(4.6,d*.26),r(-.2,.2))
      place('bench/1','bench',Math.min(w-3.6,w*.76),d*.52,-Q+r(-.2,.2))
    }else if(pv===1){
      // Variant 1: Neighbourhood Ping-Pong & Chess Yard (no pavilion!).
      place('pingpong/0','pingPongTable',Math.min(w-4.8,w*.64),Math.max(6.2,d*.38),r(-.14,.14))
      place('pingpong/1','pingPongTable',Math.min(w-4.8,w*.64),Math.min(d-5.2,d*.68),r(-.14,.14))
      place('chess','yardScene',Math.max(4.8,w*.28),d*.52,r(-.32,.32),{variant:0})
      place('bed/0','flowerBed',Math.max(4.5,w*.28),Math.max(4.8,d*.24),r(-.16,.16),{width:4.6,depth:2.2},[2.4,1.2])
      place('bench/0','bench',Math.max(3.4,w*.24),Math.min(d-4.2,d*.76),P+r(-.2,.2))
      place('bench/1','bench',w*.5,Math.min(d-3.2,d*.84),P+r(-.2,.2))
    }else{
      // Variant 2: Shaded Pocket Garden (weeping willow, camphor, angled beds & benches, no pavilion).
      place('bed/0','flowerBed',w*.34,d*.42,r(-.24,.24),{width:5.0,depth:2.4},[2.6,1.3])
      place('bed/1','flowerBed',w*.66,d*.58,r(-.24,.24),{width:5.0,depth:2.4},[2.6,1.3])
      place('chess','yardScene',w*.32,d*.70,r(-.35,.35),{variant:0})
      place('bench/0','bench',w*.64,d*.28,r(-.22,.22))
      place('bench/1','bench',w*.36,d*.28,r(-.22,.22))
      place('bench/2','bench',w*.68,d*.82,P+r(-.22,.22))
    }
    place('notice','notice',Math.max(3.8,w*.26),2.6,P)
    place('park/lamp','lamp',w*.5+2.6,2.1,Q)
    for(const [k,tx,tz,sp] of [
      [0,4.6,5.8,'plane'],[1,w-4.6,5.6,'camphor'],[2,4.8,d-4.8,'willow'],[3,w-4.8,d-4.8,'pagoda']
    ]){
      place('park/tree/'+k,'tree',tx+r(-.9,.9),tz+r(-.9,.9),0,
        {species:sp,height:r(7.0,9.6),width:r(.68,.86)},[2.5,2.5])
    }
  }else if(kind==='market'){
    place('market arch','marketArch',w/2,1.06,P,{plate})
    // Permanent shops and temporary stalls share an inward-facing aisle.
    row('west',.27,d-.27,4.53,Q,false,true)
    row('east',.27,d-.27,w-4.53,-Q,false,true)
    const width=w-20.96
    const grocer=width>8.3
    if(grocer)place('counter','highStreet',w/2,d-4.07,P,{width,style:1,sign:'food',levels:2,variant:'shelf'},[width/2+.02,3.7,5.5])
    else place('counter','oldLaneHouse',w/2,d-3.62,P,{width,style:2},[width/2,3.18,4.27])
    for(const hand of [-1,1]){
      const stalls=key(id,'vendor/'+hand),spacing=stream(key(stalls,'spacing'))
      const end=d-(grocer?9.74:8.15)
      for(let k=0,v=3.58+spacing(0,.62);v<end-2.03;k++,v+=spacing(4.76,5.36)){
        const pitch=stream(key(stalls,'slot/'+k))
        const tent=w>28.35&&pitch()<.49,cart=k>0&&pitch()<.19
        const x=w/2+hand*Math.min(pitch(3.16,3.76),w/2-12.31)
        const type=cart?'deliveryTrike':tent?'marketTent':'marketStall'
        place('pitch/'+hand+'/'+k,type,x,v,-hand*Q+pitch(-.123,.123),
          cart?trike(pitch):{style:Math.floor(pitch(0,tent?2:3))})
      }
    }
  }else if(kind==='corner'){
    const width=Math.min(17,14.36+(d-27)*.59+r(-.24,.53))
    place('hotel','arcadeCorner',1.78+width/2,9.12,P,{width},[width/2,7])
    row('shop',width+2.31,w-.33,7.71,P)
    row('rear',.32,w-.32,d-6.13,0,d<29.65)
    near=11.97;far=d-10.23
  }else if(kind==='flats'){
    // Break up single-cell flats into 4 distinct residential silhouettes:
    // 0: Staggered front/rear pair with different bays, depths, shifts & storeys
    // 1: L-shaped corner court (one rear slab + one perpendicular side slab)
    // 2: Rear walk-up slab + front shops/bungalows
    // 3: 6-7 storey cruciform Point-Block Residential Tower (点式小高层) + low courtyard bungalows!
    const flatLayout=key(id,'flat-layout')%4
    const {storeys}=estateStyle(family)
    const serial=key(id,"house numbers")%26
    if(flatLayout===3&&w>=28&&d>=28){
      // Distinctive 6-7 storey cruciform point tower + front 2-storey commercial row + side courtyard wing!
      const leftSide=r()<.5
      const tx=leftSide?Math.max(8.4,w*.30):Math.min(w-8.4,w*.70)
      const tz=Math.min(d-8.4,Math.max(18.2,d-9.2))
      const tLevels=r()<.55?6:7
      place('tower','pointTower',tx,tz,P,{levels:tLevels},[7.6,7.6,8.4])
      row('front',.31,w-.31,6.15,P,false)
      const annexW=Math.min(13.2,Math.max(7.2,w-18.8))
      const sideX=leftSide?w-annexW*.5-.45:annexW*.5+.45
      if(!place('tower/annex','highStreet',sideX,d-5.9,P,{width:annexW,levels:2,style:Math.floor(r(0,5)),variant:'shelf'},[annexW/2+.02,3.7,5.5])){
        place('tower/old','oldLaneHouse',sideX,d-5.2,P,{width:Math.min(10.5,annexW),style:r.pick([0,1,2,3])},[Math.min(10.5,annexW)/2,3.18,4.27])
      }
      place('tower/store','brickStores',sideX,d-14.2,P)
      place('tower/shed','bikeShed',leftSide?w-5.2:5.2,11.8,0)
      place('tower/yard','yardScene',w*.5,11.6,0,{variant:0})
      near=10.8; far=d-16.5
    }else{
      const rearSlots=w>34&&r()<.68?9:7
      const frontSlots=flatLayout===0&&w<=33&&r()<.35?5:7
      const paired=flatLayout!==2&&(!west&&!north||r()<.78)
      const lWing=flatLayout===1&&w>=30&&d>=30
      const target=paired?.465*w*d/(rearSlots*7.2):(.47*w*d-(w-3.86)*7)/(rearSlots*3.6)
      const depthRear=Math.min(10.55,paired?(d-9.2)/2:10.45,Math.max(target,r(9.0,9.8)))
      const depthFront=Math.min(10.2,Math.max(8.8,depthRear+r(-.65,.35)))
      const offsetRear=depthRear/2+2.37+r(-.25,.45)
      const offsetFront=depthFront/2+2.37+r(-.2,.75)
      const shiftRearMax=Math.max(0,Math.min(rearSlots===7?2.4:.55,w/2-(rearSlots*1.8+.64)-.3))
      const shiftFrontMax=Math.max(0,Math.min(frontSlots===5?4.8:2.4,w/2-(frontSlots*1.8+.64)-.3))
      const shiftRear=r(-shiftRearMax,shiftRearMax)
      const shiftFront=(shiftRear>=0?-1:1)*r(.4,1)*shiftFrontMax
      const frontLevels=Math.max(3,Math.min(6,storeys+(r()<.42?-1:r()<.58?1:0)))
      place('rear','house',w/2+shiftRear,d-offsetRear,0,
        {slots:rearSlots,levels:storeys,num:serial*2+1,depth:depthRear},[rearSlots*1.8+.64,depthRear/2+1.92])
      let placedL=false
      if(lWing){
        const sideSign=r()<.5?-1:1
        const lx=sideSign<0?depthFront/2+2.2:w-(depthFront/2+2.2)
        const lz=Math.max(9.8,Math.min(d-depthRear-11.2,10.2))
        placedL=place('front','house',lx,lz,sideSign<0?Q:-Q,
          {slots:5,levels:frontLevels,num:serial*2,depth:depthFront},[5*1.8+.64,depthFront/2+1.92])
        if(placedL){
          const cx=sideSign<0?w-6.8:6.8
          if(!place('corner/old','oldLaneHouse',cx,6.2,P,{width:8.6,style:r.pick([0,1,2,3])},[4.3,3.18,4.27])){
            place('corner/store','brickStores',cx,5.6,P)
          }
          place('corner/shed','bikeShed',cx,12.8,0)
          place('corner/yard','yardScene',sideSign<0?w-13.2:13.2,8.5,0,{variant:0})
        }
      }
      if(!placedL){
        if(paired){
          place('front','house',w/2+shiftFront,offsetFront+.91,P,
            {slots:frontSlots,levels:frontLevels,num:serial*2,depth:depthFront},[frontSlots*1.8+.64,depthFront/2+1.92])
        }else{
          row('shop',.31,w-.31,6.45,P,false)
        }
      }
      near=paired&&!placedL?depthFront+5.3:11.6
      far=d-depthRear-4.32
      used.push({x:w/2+shiftRear,z:d/2,a:1.76,b:d/2})
    }
  }else{
    const homes=kind==='cottages'
    const start=homes?front(5.12,6.05):front()<.09?8.42:front(6.18,6.83),end=homes?5.19:6.12
    row('front',.31,w-.31,start,P,homes)
    row('rear',.31,w-.31,d-end,0,homes||r()<.43)
    near=start+(homes?3.6:4.11)
    far=d-end-(homes?3.6:4.11)
    const span=far-near-.39
    for(const hand of [-1,1]){
      if(span<5.58||(!homes&&hand===1&&r()<.33))continue
      const shop=homes?(hand<0||built+(span-.98)*5.5<.456*w*d||r()<.55):r()<.34
      const x=shop?6.18:5.12
      row('wing/'+hand,near+.195,far-.195,hand<0?x:w-x,hand*Q,!shop,true)
    }
    if(homes&&w>45){
      // The inner lane has its own shorter row of dwellings and shared sheds.
      // Leave two ends open for handcarts and access from the outer lanes.
      const gap=front(1.1,3.8),center=(near+far)/2
      row('inner west',11.83,w*.5-gap,center-.23,0,true)
      row('inner east',w*.5+gap,w-11.83,center+.28,P,true)
    }else if(homes&&built<.43*w*d&&far-near>4.6){
      const center=(near+far)/2
      const cw=Math.min(14.2,Math.max(6.4,w-19.6))
      if(!(far-near>7.6&&place('inner mid/0','oldLaneHouse',w*.5,center,front()<.5?0:P,{width:cw,style:2},[cw/2,3.18,4.27]))){
        if(!place('inner mid/store','brickStores',w*.5,center,P))place('inner mid/storeQ','brickStores',w*.5,center,Q)
      }
    }
    // On a short plot the covered bus bay can leave too little space for
    // a side shop. Fill the service end with a row of stores or cycle shed.
    if(built<.45*w*d){
      const v=(near+far)/2
      if(!place('stores','brickStores',w-4.92,v,P)&&!place('stores/mid','brickStores',w*.5,v,P))place('shed','bikeShed',w-4.35,v,P)
    }
    if(start>8)place('stop','busStop',w/2,1.43,P)
  }

  if(w>45&&near!==undefined){
    // Outbuildings and mature trees occupy the back lane, not a new
    // pair of shops facing an invisible 36 metre property line.
    const mid=(near+far)/2
    for(let k=0,x=12;x<w-10;k++,x+=front(7.6,11.8)){
      const dir=k%2?P:0
      const tag='service/'+k
      if(k%3===0)place(tag,'tree',x,mid,0,{height:front(5.9,7.4),species:'camphor',width:.67},[2.55,2.55])
      else place(tag,front.pick(['bikeShed','brickStores','yardScene','washing']),x,mid,dir,{variant:k%4})
      place(tag+'/parked',front.pick(['planters','bicycle','bench']),x,1.15,dir+.034)
    }
  }
  if(near!==undefined){
    const mid=(near+far)/2
    // Prefer broad shade in the yard; fit slimmer poplars into the remaining
    // gaps. Keep crowns inside the lot and neighbouring trees well apart.
    const shade=key(id,'shade'),flip=key(shade,'orientation')%2===1
    let planted
    function plant(tag,narrow){
      const tree=stream(key(shade,tag+(narrow?'/narrow':'/wide')))
      const space=narrow?1.85:2.59
      const opts=narrow?{species:'poplar',height:tree(5.15,6.4),width:tree(.55,.67)}:
        {species:tree.pick(['plane','poplar','camphor','pagoda']),height:tree(5.15,6.6),width:tree(.56,.72)}
      const v=mid+tree(-.31,.31)
      for(const f of [.17,.81,.39,.59,.32,.67,.46,.54]){
        const u=Math.max(4.12,Math.min(w-4.12,w*(flip?1-f:f)))
        if(planted!==undefined&&Math.abs(planted-u)<6)continue
        if(place(tag,'tree',u,v,0,opts,[space,space])){
          planted=u
          return true
        }
      }
      return false
    }
    if(!plant('tree',false))plant('tree',true)
    if(planted!==undefined&&stream(key(shade,'pair'))()<(kind==='flats'?.9:.56))plant('poplar',true)
    const goods=kind==='flats'?['bikeShed','washing','washStand','bench','notice']:
      ['brickStores','bikeShed','washing','washStand','bicycle','bench']
    if(kind==='shops'&&stream(key(yardSeed,'ice cart'))()<.26)goods.unshift('iceCart')
    for(const type of goods){
      const yard=stream(key(yardSeed,type))
      if(yard()<.26)continue
      for(let k=0;k<6;k++){
        const face=yard()<.5?0:P
        if(place('yard/'+type,type,yard(2.3,w-2.3),mid+yard(-1.32,1.32),face+yard(-.047,.047)))break
      }
    }
  }
  // Shop signs, parked cycles and the arms of the lamps all use the same
  // reservations; a failed candidate never moves the next shop or street.
  // Skip generic street-clutter pass on civic compounds & parks (they place their own).
  if(!['park','school','factory','hospital','cinema','civicShop'].includes(kind))
  for(const rear of [false,true]){
    // A bicycle and a shop at frontage index 0 must never share an address.
    const tag=rear?'fixtures/back/':'fixtures/front/',v=rear?d-.84:1.02
    if(kind==='market'&&!rear)continue
    place(tag+'lamp','lamp',rear?w-1.38:1.19,v,rear?-Q:Q)
    const props=rear?['bicycle','planters']:['deliveryTrike','bicycle','planters','bicycle']
    for(const [k,type] of props.entries()){
      const front=stream(key(key(id,tag+k),'placement'))
      if(front()<.17)continue
      const opts=type==='deliveryTrike'?trike(front):{}
      for(let t=0;t<5;t++){
        const angle=(rear?0:P)+front(-.17,.17)
        if(place(tag+k,type,front(1.94,w-1.94),v+front(-.091,.102),angle,opts))break
      }
    }
  }
}
