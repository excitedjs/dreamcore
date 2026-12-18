import {stems as estates} from './plates.js'
// Work in integer 36 m survey cells. Roads are property boundaries, not
// streaming boundaries. All queries are local, including negative addresses.
import {key,stream} from './world-seed.js'
import {urbanTileElev} from './terrain.js'

const first='松青江柳平海新东云长宁安清榆沅金瑞兴向高双丰'
const last='阳城平川州海山安津陵浦湖泉桥昌宁林江'
const unit=(seed,path)=>key(seed,path)/4294967296
const stem=(seed)=>estates[seed%estates.length]
function line(seed,n,vertical){
  const pitch=vertical?32:24
  return n*pitch+(n?Math.floor(unit(seed,(vertical?'county-x/':'county-z/')+n)*7)-3:0)
}
function strip(seed,n,vertical){
  const k=Math.floor(n/(vertical?32:24))
  const a=line(seed,k,vertical)
  if(n<a)return [line(seed,k-1,vertical),a,k-1]
  const b=line(seed,k+1,vertical)
  return n<b?[a,b,k]:[b,line(seed,k+2,vertical),k+1]
}
function closest(seed,n,vertical){
  const [a,b,k]=strip(seed,n,vertical)
  return Math.abs(n-a)<Math.abs(n-b)?k:k+1
}
// Pure local road & urban-envelope helper (no recursion into county/survey).
function cellRoadWidths(seed,city,lake,ti,tj){
  const d=district(seed,ti,tj)
  const onLake=ti>=lake.i&&ti<lake.i+6&&tj>=lake.j&&tj<lake.j+5
  const onRiver=ti===d.river
  const town=density(city,ti+.5,tj+.5)<1
  const along=Math.abs(ti-city.i)
  const secondary=along<=Math.ceil(city.rx)+1&&Math.abs(tj-city.j)<=city.rz+1
  const nh=d.top===tj, wh=d.left===ti
  const trunk=d.mainZ===tj, through=d.mainX===ti
  // Distinct 3-tier street hierarchy: Tier-1 main arterials (6.2-7.5 m) vs Tier-2 side streets (3.1-3.9 m).
  const north=onLake?0:trunk?6.75+unit(seed,'artery/'+tj)*.75:
    nh&&secondary?3.31+unit(seed,'cross/'+d.top)*.62:0
  const west=onRiver||onLake?0:through?6.05+unit(seed,'route/'+ti)*.72:
    wh&&Math.abs(ti-city.i)<=city.rx+.5&&Math.abs((d.top+d.bottom)/2-city.j)<city.rz?
      3.14+unit(seed,'lane/'+d.top+'/'+d.left)*.62:0
  return {...d,onLake,onRiver,town,north,west}
}
function localRoadInfo(seed,city,lake,ti,tj){
  const cur=cellRoadWidths(seed,city,lake,ti,tj)
  const south=cellRoadWidths(seed,city,lake,ti,tj+1).north>0
  const east=cellRoadWidths(seed,city,lake,ti+1,tj).west>0
  return {...cur,south,east}
}

const countyCache=new Map()
export function county(seed,x,z){
  const ck=`${seed}:${x}:${z}`
  const hit=countyCache.get(ck)
  if(hit)return hit
  const i=line(seed,x,true),j=line(seed,z,false)
  const id=key(seed,'city/'+x+'/'+z),r=stream(id)
  const name=r.pick(first)+r.pick(last)
  const river=key(seed,'watershed/'+x)
  const channel=i+7+river%4
  // Reserve a market on the central frontage, a courtyard in its interior,
  // and seed-varied 1990s county civic facilities across all four quadrants.
  // The guide uses these same addresses even after a long journey.
  const [,right]=division(key(seed,'streets/'+j),i,channel,i)
  const market=i+1+key(id,'marketplace')%(right-i-1)
  const estateI=i+1+key(id,'estate/x')%2,estateJ=j+1+key(id,'estate/z')%2
  const tower=channel+1+key(id,'water tower')%2
  const extent=stream(key(id,'extent'))
  const rx=extent(6.1,9.4), rz=extent(5.1,7.6)
  const coreCity={x,z,i,j,id,name,river,channel,market,estateI,estateJ,tower,rx,rz}

  // Five distinct county-town archetypes shape the spawn crossroad and civic layout.
  const archetype=key(id,'archetype')%5
  const cr=stream(key(id,'center/corners'))
  const pools=[
    ['civicShop','shops','cottages','cinema','hospital','school','park'],          // 0: 老街集市型
    ['cinema','civicShop','park','shops','hospital','school','cottages'],         // 1: 行政文化型
    ['hospital','school','shops','civicShop','flats','cottages','park'],          // 2: 医院文教型
    ['shops','flats','civicShop','cinema','cottages','hospital','park'],          // 3: 厂矿生活型
    ['shops','civicShop','cinema','hospital','cottages','school','flats','park']  // 4: 综合县城型
  ][archetype]
  const uniqueRoles=new Set(['park','cinema','hospital','school','corner'])
  const usedUnique=new Set()
  const pickCorner=(allowHotel=false)=>{
    if(allowHotel&&cr()<.12&&!usedUnique.has('corner')){usedUnique.add('corner');return 'corner'}
    for(let t=0;t<8;t++){
      const cand=pools[Math.floor(cr(0,pools.length))]
      if(cand==='park'&&cr()>.26)continue
      if(uniqueRoles.has(cand)&&usedUnique.has(cand))continue
      if(uniqueRoles.has(cand))usedUnique.add(cand)
      return cand
    }
    return cr()<.55?'shops':'cottages'
  }
  const corners={
    nw:pickCorner(false), ne:pickCorner(false),
    sw:pickCorner(false), se:pickCorner(true)
  }

  // Build exact reservation set (spawn corners, market, and whole central estate district).
  const reserved=new Set([
    `${i},${j}`,`${i-1},${j}`,`${i},${j-1}`,`${i-1},${j-1}`,`${market},${j}`
  ])
  const estDist=district(seed,estateI,estateJ)
  for(let tj=estDist.top;tj<estDist.bottom;tj++)
    for(let ti=estDist.left;ti<estDist.right;ti++)reserved.add(`${ti},${tj}`)
  for(let dj=0;dj<2;dj++)for(let di=0;di<2;di++)reserved.add(`${estateI+di},${estateJ+dj}`)

  const lake=basinSite(seed,x,z)
  const roadAt=(ti,tj)=>localRoadInfo(seed,coreCity,lake,ti,tj)

  // Enumerate genuine intact, same-district, road-facing, unblocked 2×1 strips
  // for major compounds (Textile Mill, County People's Hospital, First Primary School).
  const strips2x1=[]
  for(let dj=-5;dj<=5;dj++)for(let di=-4;di<=5;di++){
    const ti=i+di, tj=j+dj
    if(tj===j)continue // keep central trunk row clear of market & main commercial strip
    if(reserved.has(`${ti},${tj}`)||reserved.has(`${ti+1},${tj}`))continue
    const a=roadAt(ti,tj), b=roadAt(ti+1,tj)
    if(!a.town||!b.town||a.onRiver||b.onRiver||a.onLake||b.onLake)continue
    if(a.left!==b.left||a.top!==b.top||a.right!==b.right||a.bottom!==b.bottom)continue
    if(b.west>0||a.north!==b.north)continue
    if(!(a.north>0||a.south))continue
    // Prefer north-facing road (turn=0), else south-facing road (turn=2) only if flush with south terrace.
    if(!a.north){
      const sInfo=roadAt(ti,tj+1)
      const eA=urbanTileElev(seed,{city:coreCity,kind:'shops',left:a.left,right:a.right,top:a.top,river:a.river})
      const eS=urbanTileElev(seed,{city:coreCity,kind:sInfo.onRiver?'river':sInfo.onLake?'lake':sInfo.town?'shops':'fields',
        left:sInfo.left,right:sInfo.right,top:sInfo.top,river:sInfo.river})
      if(eS!==eA)continue
    }
    const turn=a.north>0?0:2
    strips2x1.push({i:ti,j:tj,turn,dist:Math.hypot(di+.5,dj)})
  }
  const cr2=stream(key(id,'civic/sites'))
  const claim2x1=(preferOuter=false)=>{
    const pool=strips2x1.filter(s=>!reserved.has(`${s.i},${s.j}`)&&!reserved.has(`${s.i+1},${s.j}`))
    if(!pool.length)return null
    pool.sort((a,b)=>preferOuter?(b.dist-a.dist):(a.dist-b.dist))
    const slice=pool.slice(0,Math.max(1,Math.min(6,pool.length)))
    const chosen=slice[Math.floor(cr2(0,slice.length))]
    reserved.add(`${chosen.i},${chosen.j}`); reserved.add(`${chosen.i+1},${chosen.j}`)
    return chosen
  }

  // 1. Guaranteed road-facing 2×1 Textile Mill compound in every single county!
  const millSite=claim2x1(true)
  // 2. Guaranteed 2×1 County People's Hospital (县人民医院) & 2×1 First Primary School (第一小学)
  // when not already placed as 1×1 clinic/school on a spawn corner (or even as main county anchor!).
  const hospitalLarge=claim2x1(false)
  const schoolLarge=claim2x1(false)

  // Enumerate road-facing 1×1 civic candidates near the town core.
  const singles=[]
  for(let dj=-3;dj<=3;dj++)for(let di=-3;di<=3;di++){
    const ti=i+di, tj=j+dj
    if(reserved.has(`${ti},${tj}`))continue
    const a=roadAt(ti,tj)
    if(!a.town||a.onRiver||a.onLake)continue
    if(!(a.north>0||a.west>0||a.south||a.east))continue
    singles.push([ti,tj])
  }
  const claim1x1=(avoid=[])=>{
    let avail=singles.filter(([ti,tj])=>!reserved.has(`${ti},${tj}`))
    if(avoid.length){
      const separated=avail.filter(([ti,tj])=>avoid.every(([ai,aj])=>Math.abs(ti-ai)+Math.abs(tj-aj)>1))
      if(separated.length)avail=separated
    }
    if(!avail.length)return null
    const chosen=avail[Math.floor(cr2(0,avail.length))]
    reserved.add(`${chosen[0]},${chosen[1]}`)
    return chosen
  }

  const hospitalSite=usedUnique.has('hospital')||hospitalLarge?null:claim1x1()
  const cinemaSite=usedUnique.has('cinema')?null:claim1x1()
  const schoolSite=usedUnique.has('school')||schoolLarge?null:claim1x1()
  const parkSite=usedUnique.has('park')?null:claim1x1()
  // Keep civicShop lots separated so two 1x1 institutional compounds never stack back-to-back.
  const shopAvoid=[]
  if(corners.nw==='civicShop')shopAvoid.push([i-1,j-1])
  if(corners.ne==='civicShop')shopAvoid.push([i,j-1])
  if(corners.sw==='civicShop')shopAvoid.push([i-1,j])
  if(corners.se==='civicShop')shopAvoid.push([i,j])
  const postSite=claim1x1(shopAvoid)
  if(postSite)shopAvoid.push(postSite)
  const coopSite=claim1x1(shopAvoid)

  const out={x,z,i,j,id,name,river,channel,market,estateI,estateJ,tower,archetype,corners,
    millSite,millI:millSite?.i??i+1,millJ:millSite?.j??j-2,
    hospitalLarge,schoolLarge,hospitalSite,cinemaSite,schoolSite,parkSite,postSite,coopSite,rx,rz}
  if(countyCache.size>512)countyCache.clear()
  countyCache.set(ck,out)
  return out
}
export function nearestCounty(seed,i,j){
  return county(seed,closest(seed,i,true),closest(seed,j,false))
}
// Each belt is partitioned independently, so most lanes terminate in a T.
// No rejected candidate can change a neighbouring belt.
function division(seed,lo,hi,n){
  let left=lo
  while(hi-left>=6){
    const available=Math.min(5,hi-left-3)
    const right=left+3+key(seed,'split/'+left)%(available-2)
    if(right>n)return [left,right]
    left=right
  }
  return [left,hi]
}
function district(seed,i,j){
  const [low,high]=strip(seed,j,false)
  const [top,bottom]=division(key(seed,'strips'),low,high,j)
  const [lo,hi,k]=strip(seed,i,true)
  const river=lo+7+key(seed,'watershed/'+k)%4
  const [left,right]=division(key(seed,'streets/'+top),i>river?river+1:lo,i>river?hi:river,i)
  return {top,bottom,left,right,river,mainZ:low,mainX:lo}
}
function density(city,x,z){
  const u=(x-city.i)/city.rx,v=(z-city.j)/city.rz
  const tilt=(unit(city.id,'tilt')-.5)*.8
  // Shared noise at block scale gives the urban fringe indentations.
  const rough=unit(city.id,'edge/'+Math.floor(x/2)+'/'+Math.floor(z/2))
  return Math.hypot(u+tilt*v,v)+.26*(rough-.5)
}

// A sheltered basin occupies a contiguous tract between two cities. Its
// 6 by 5 tile envelope leaves both intercity roads and the river intact.
export function basinSite(seed,x,z){
  const low=line(seed,x,true),high=line(seed,x+1,true)
  const id=key(seed,'lake/'+x+'/'+z)
  const i=Math.max(low+11,Math.floor((low+high)/2)-3+id%3-1)
  const j=line(seed,z,false)+3+key(id,'shore')%4
  return {i,j,id,name:stem(id)+'湖'}
}
export function survey(seed,i,j){
  const city=nearestCounty(seed,i+.5,j+.5)
  const {top,bottom,left,right,river,mainZ,mainX}=district(seed,i,j)
  const [lowX,highX,col]=strip(seed,i,true),[,,row]=strip(seed,j,false)
  const lake=basinSite(seed,col,row)
  const onLake=i>=lake.i&&i<lake.i+6&&j>=lake.j&&j<lake.j+5
  const onRiver=i===river
  const nh=top===j,wh=left===i
  const k=key(city.id,'district/'+left+'/'+top)
  const family=key(k,'estate')
  const id=key(family,'lot/'+i+'/'+j)
  // City arterials pass through the villages. Secondary cross streets
  // span a whole town and reach the bridge, then become farm tracks.
  const town=density(city,i+.5,j+.5)<1
  const along=Math.abs(i-city.i)
  const secondary=along<=Math.ceil(city.rx)+1&&Math.abs(j-city.j)<=city.rz+1
  const trunk=j===mainZ,through=i===mainX
  // Distinct 3-tier street hierarchy: Tier-1 main arterials (6.2-7.5 m) vs Tier-2 side streets (3.1-3.9 m).
  const north=onLake?0:trunk?6.75+unit(seed,'artery/'+j)*.75:
    nh&&secondary?3.31+unit(seed,'cross/'+top)*.62:0
  const west=onRiver||onLake?0:through?6.05+unit(seed,'route/'+i)*.72:
    wh&&Math.abs(i-city.i)<=city.rx+.5&&Math.abs((top+bottom)/2-city.j)<city.rz?
      3.14+unit(seed,'lane/'+top+'/'+left)*.62:0
  // Check adjacent south/east streets using the exact same helper as county() (zero recursion).
  const southInfo=cellRoadWidths(seed,city,lake,i,j+1)
  const eastInfo=cellRoadWidths(seed,city,lake,i+1,j)
  const southRoad=southInfo.north>0
  const eastRoad=eastInfo.west>0
  const curElev=urbanTileElev(seed,{city,kind:onLake?'lake':onRiver?'river':!town?'fields':'shops',left,right,top,river})
  const southElev=southInfo.town&&!southInfo.onRiver&&!southInfo.onLake?
    urbanTileElev(seed,{city,kind:'shops',left:southInfo.left,right:southInfo.right,top:southInfo.top,river:southInfo.river}):
    (southInfo.onRiver||southInfo.onLake?0:curElev)
  const eastElev=eastInfo.town&&!eastInfo.onRiver&&!eastInfo.onLake?
    urbanTileElev(seed,{city,kind:'shops',left:eastInfo.left,right:eastInfo.right,top:eastInfo.top,river:eastInfo.river}):
    (eastInfo.onRiver||eastInfo.onLake?0:curElev)
  const flushSouth=southRoad&&southElev===curElev
  const flushEast=eastRoad&&eastElev===curElev

  const hub=i===city.i&&j===city.j
  const corner=nh&&wh
  const front=nh&&north>0
  const market=i===city.market&&j===city.j
  const adjacent=top===city.j&&left===city.i
  const centralEstate=i>=city.estateI&&i<=city.estateI+1&&j>=city.estateJ&&j<=city.estateJ+1
  const atSite=s=>!!s&&i===s[0]&&j===s[1]
  const atStrip=s=>!!s&&j===s.j&&(i===s.i||i===s.i+1)
  const spawnCorner=
    i===city.i-1&&j===city.j-1?city.corners.nw:
    i===city.i&&j===city.j-1?city.corners.ne:
    i===city.i-1&&j===city.j?city.corners.sw:
    hub?city.corners.se:null
  const onMill=town&&!onRiver&&!onLake&&!hub&&!market&&!centralEstate&&atStrip(city.millSite)
  const onHospLarge=town&&!onRiver&&!onLake&&!hub&&!market&&!centralEstate&&atStrip(city.hospitalLarge)
  const onSchoolLarge=town&&!onRiver&&!onLake&&!hub&&!market&&!centralEstate&&atStrip(city.schoolLarge)
  const civicKind=
    onMill?'factory':
    onHospLarge?'hospital':
    onSchoolLarge?'school':
    spawnCorner?spawnCorner:
    atSite(city.hospitalSite)?'hospital':
    atSite(city.cinemaSite)?'cinema':
    atSite(city.schoolSite)?'school':
    atSite(city.parkSite)?'park':
    atSite(city.postSite)||atSite(city.coopSite)?'civicShop':null
  const commercial=front&&(trunk||unit(k,'shop')<.41)||wh&&through&&unit(id,'front')<.61
  const usage=unit(k,'zone')
  const core=usage<.48?'flats':'cottages'
  const tower=i===city.tower&&j===city.j
  const openField=trunk&&Math.abs(i-(lowX+highX)*.5)<1.5
  const village=!town&&!openField&&((unit(k,'hamlet')<.31&&(nh||wh))||
    (j===city.j&&(i===city.channel+2||i===city.channel+3||i===city.i-11))||
    (trunk||through)&&unit(id,'village')<.36)
  const kind=onLake?'lake':onRiver?'river':tower?'village':!town?(village?'village':'fields'):
    market?'market':
    civicKind?civicKind:
    corner&&north&&west&&!adjacent&&unit(k,'market')<.24?'market':
    commercial?'shops':adjacent?'flats':core
  // Orient frontages toward an actual public street on any of the 4 sides (0=N, 1=W, 2=S, 3=E),
  // preferring flush streets over hillside/hilltop terrace retaining walls.
  const roadFacing=()=>{
    const opts=[]
    if(north>0)opts.push(0)
    if(west>0)opts.push(1)
    if(flushSouth)opts.push(2)
    if(flushEast)opts.push(3)
    if(!opts.length){
      if(southRoad)opts.push(2)
      if(eastRoad)opts.push(3)
    }
    if(!opts.length)return key(id,'facing')%4
    if(north>0&&west>0)return key(id,'corner-face')%2
    if(flushSouth&&flushEast)return 2+key(id,'corner-face')%2
    return opts[key(id,'road-face')%opts.length]
  }
  const turn=
    onMill?city.millSite.turn:
    onHospLarge?city.hospitalLarge.turn:
    onSchoolLarge?city.schoolLarge.turn:
    kind==='market'||kind==='corner'?(north?0:west?1:key(k,'alignment')%4):
    kind==='hospital'||kind==='cinema'||kind==='school'||kind==='civicShop'||kind==='park'?roadFacing():
    kind==='shops'?(north?0:west?1:flushSouth?2:flushEast?3:southRoad?2:eastRoad?3:key(k,'alignment')%4):
    key(k,'light')%2

  // Single source of truth for civic variants/sizes so map name, 3D model, proxy and signage ALWAYS match!
  const large=(kind==='hospital'&&onHospLarge)||(kind==='school'&&onSchoolLarge)
  const palace=kind==='cinema'&&(key(id,'palace')%3===0)
  const civicVariant=kind!=='civicShop'?0:
    atSite(city.postSite)?0:
    atSite(city.coopSite)?1:
    key(id,'civic-shop')%3
  const postal=kind==='civicShop'&&civicVariant===0&&(key(id,'postal-split')%4===0)
  const parkVariant=kind==='park'?(key(id,'park-variant')%3):0

  const civicShopLabels=[postal?'邮政局':'邮电局','供销社','新华书店']
  const name=onLake?lake.name:kind==='river'?stem(city.river)+'河':kind==='village'?stem(k)+'村':
    kind==='fields'?stem(k)+'田':kind==='corner'?'金都大酒店':
    kind==='factory'?stem(city.id)+'棉纺厂':kind==='park'?stem(k)+'公园':
    kind==='hospital'?(large?city.name+'人民医院':stem(k)+'卫生院'):
    kind==='cinema'?(palace?city.name+'工人文化宫':city.name+'人民电影院'):
    kind==='school'?(large?city.name+'第一小学':stem(k)+'中心小学'):
    kind==='civicShop'?city.name+civicShopLabels[civicVariant]:
    kind==='market'?stem(k)+'菜场':kind==='flats'?stem(k)+'新村':
    kind==='cottages'?stem(k)+'里':stem(front?key(city.id,'street/'+j):key(city.id,'street-x/'+i))+'街'
  const waterSeed=onRiver?key(seed,'watershed/'+col):city.river
  return {city,lake,tower,river,waterSeed,districtSeed:k,top,bottom,left,right,kind,name,family,id,north,west,turn,hub,
    large,palace,civicVariant,postal,parkVariant}
}
