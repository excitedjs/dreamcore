import {stems as estates} from './plates.js'
// Work in integer 36 m survey cells. Roads are property boundaries, not
// streaming boundaries. All queries are local, including negative addresses.
import {key,stream} from './world-seed.js'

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
export function county(seed,x,z){
  const i=line(seed,x,true),j=line(seed,z,false)
  const id=key(seed,'city/'+x+'/'+z),r=stream(id)
  const name=r.pick(first)+r.pick(last)
  const river=key(seed,'watershed/'+x)
  const channel=i+7+river%4
  // Reserve a market on the central frontage, a courtyard in its interior,
  // a neighbourhood pocket park near the core, and an industrial mill compound.
  // The guide uses these same addresses even after a long journey.
  const [,right]=division(key(seed,'streets/'+j),i,channel,i)
  const market=i+1+key(id,'marketplace')%(right-i-1)
  const estateI=i+1+key(id,'estate/x')%2,estateJ=j+1+key(id,'estate/z')%2
  const parkI=i-1, parkJ=j-1
  const millJ=j-2
  const [mLow,mHigh]=strip(seed,millJ,false)
  const [mTop]=division(key(seed,'strips'),mLow,mHigh,millJ)
  const [mLeft]=division(key(seed,'streets/'+mTop),i,channel,i+1)
  const millI=mLeft+1
  const tower=channel+1+key(id,'water tower')%2
  const extent=stream(key(id,'extent'))
  return {x,z,i,j,id,name,river,channel,market,estateI,estateJ,parkI,parkJ,millI,millJ,tower,
    rx:extent(6.1,9.4),rz:extent(5.1,7.6)}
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
  const north=onLake?0:trunk?6.35+unit(seed,'artery/'+j)*.85:
    nh&&secondary?3.31+unit(seed,'cross/'+top)*.76:0
  const west=onRiver||onLake?0:through?5.55+unit(seed,'route/'+i)*.75:
    wh&&Math.abs(i-city.i)<=city.rx+.5&&Math.abs((top+bottom)/2-city.j)<city.rz?
      3.14+unit(seed,'lane/'+top+'/'+left)*.74:0
  const hub=i===city.i&&j===city.j
  const corner=nh&&wh
  const front=nh&&north>0
  const market=i===city.market&&j===city.j
  const adjacent=top===city.j&&left===city.i
  const centralEstate=i>=city.estateI&&i<=city.estateI+1&&j>=city.estateJ&&j<=city.estateJ+1
  const mill=town&&!onRiver&&!onLake&&!hub&&!market&&!centralEstate&&
    j===city.millJ&&(i===city.millI||i===city.millI+1)
  const park=town&&!onRiver&&!onLake&&!hub&&!market&&!centralEstate&&!mill&&
    ((i===city.parkI&&j===city.parkJ)||(!adjacent&&!front&&!wh&&unit(id,'pocket-park')<.045))
  const commercial=front&&(trunk||unit(k,'shop')<.41)||wh&&through&&unit(id,'front')<.61
  const usage=unit(k,'zone')
  const core=usage<.66?'flats':'cottages'
  const tower=i===city.tower&&j===city.j
  const openField=trunk&&Math.abs(i-(lowX+highX)*.5)<1.5
  const village=!town&&!openField&&((unit(k,'hamlet')<.31&&(nh||wh))||
    (j===city.j&&(i===city.channel+2||i===city.channel+3||i===city.i-11))||
    (trunk||through)&&unit(id,'village')<.36)
  const kind=onLake?'lake':onRiver?'river':tower?'village':!town?(village?'village':'fields'):
    hub?(unit(city.id,'hotel')<.31?'corner':'shops'):
    market?'market':mill?'factory':park?'park':
    corner&&north&&west&&!adjacent&&unit(k,'market')<.24?'market':
    commercial?'shops':adjacent?'flats':core
  const turn=kind==='factory'?0:kind==='park'?0:
    kind==='shops'||kind==='market'||kind==='corner'?
    (north?0:west?1:key(k,'alignment')%4):key(k,'light')%2
  const name=onLake?lake.name:kind==='river'?stem(city.river)+'河':kind==='village'?stem(k)+'村':
    kind==='fields'?stem(k)+'田':kind==='corner'?'金都大酒店':
    kind==='factory'?stem(city.id)+'棉纺厂':kind==='park'?stem(k)+'公园':
    kind==='market'?stem(k)+'菜场':kind==='flats'?stem(k)+'新村':
    kind==='cottages'?stem(k)+'里':stem(front?key(city.id,'street/'+j):key(city.id,'street-x/'+i))+'街'
  const waterSeed=onRiver?key(seed,'watershed/'+col):city.river
  return {city,lake,tower,waterSeed,districtSeed:k,top,bottom,left,right,kind,name,family,id,north,west,turn,hub}
}
