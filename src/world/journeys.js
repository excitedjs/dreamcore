// A stop is a surveyed point on the same ground as the continuous walk.
// The paper map can be regenerated from any town without keeping a route log.
import {estateIdentity} from './architecture.js'
import {blockPlan} from './block.js'
import {county,nearestCounty,survey,basinSite} from './region.js'
import {blockSize as size,compass} from './town.js'
import {landing} from './districts/lakeshore.js'
import {countryDryPoint} from './districts/countryside.js'

export function journeys(seed,a=0,b=0,{neighbours=false}={}){
  const {toWorld,fromWorld}=compass(seed)
  const home=nearestCounty(seed,...fromWorld(a,b))
  const {j,channel,market:marketI,estateI,estateJ}=home,stops=[]
  const next=county(seed,home.x+1,home.z)
  const prev=county(seed,home.x-1,home.z)
  function add(code,label,u,v,x,z,dx,dz,pitch=0){
    const [a,b]=toWorld(u,v),[X,Z]=toWorld(x,z),[U,V]=toWorld(dx,dz)
    stops.push({code,label,a,b,x:X,z:Z,yaw:Math.atan2(-U,-V),pitch,u:u+x/size,v:v+z/size})
  }
  function center(code,city){
    const p=survey(seed,city.i,city.j)
    add(code,city.name+'市',city.i,city.j,p.west/2,p.north/2,18,3,.036)
  }
  center('center',home)
  // Find an actual commercial 'shops' cell along the main street.
  let shopI=home.i+(marketI===home.i+1?2:1)
  for(const di of [1,2,-1,3,-2,4,-3]){
    const cand=home.i+di
    if(cand!==marketI&&survey(seed,cand,j).kind==='shops'){shopI=cand;break}
  }
  const main=blockPlan(seed,shopI,j).lots[0]
  add('street',main.name,shopI,j,14.35,main.north/2-.16,9,7,.067)
  const market=survey(seed,marketI,j)
  add('market',market.name,marketI,j,18,market.north*.24,-1,19,.198)
  const estate=survey(seed,estateI,estateJ)
  const [court]=blockPlan(seed,estateI,estateJ).lots
  if(court.gate){
    const [x,z,t]=court.gate,dx=t?1:0,dz=t?0:1
    // The gate, the tree-lined walk and the tea table share one local frame.
    function visit(code,label,side,out,look,tilt){
      const u=18+x+dx*out+dz*side,v=18+z+dz*out-dx*side
      const col=Math.floor(u/size+.5),row=Math.floor(v/size+.5)
      add(code,label,estateI+col,estateJ+row,u-col*size,v-row*size,-dx+dz*look,-dz-dx*look,tilt)
    }
    visit('estate',estate.name,1.01,7.67,.026,.122)
    visit('lane','院内主巷',-.51,-9.26,.206,.011)
    visit('chess','门前棋桌',10.84,5.13,.39,-.215)
  }else{
    const [x,z]=court.stop??[0,0]
    add('estate',estate.name,estateI,estateJ,18+x,18+z,12,6,.07)
  }
  const crossing=survey(seed,channel,j)
  add('bridge',crossing.name+'桥',channel,j,10,crossing.north/2,12,8,.016)
  const lake=basinSite(seed,home.x,home.z),[end,z]=landing(lake.id),x=end-6
  const du=Math.round(x/size),dv=Math.round(z/size)
  add('lake',lake.name+'码头',lake.i+du,lake.j+dv,x-du*size,z-dv*size,20,3,-.108)
  // The next settlement follows the bridge, beyond the urban fringe.
  const hamlet=survey(seed,home.tower,j)
  add('village',hamlet.name,home.tower+1,j,-3,15.8,-16,-1,.015)
  for(let u=channel+2;u<next.i;u++)if(survey(seed,u,j).kind==='fields'){
    const ground=blockPlan(seed,u,j).plan[0]
    const [dx,dz,tx,tz]=countryDryPoint(ground)
    add('fields','水田埂',u,j,dx+18,dz+18,tx*16,tz*16,-.06)
    break
  }
  if(neighbours&&court.gate){
    // Link to real entrances in this city. Do not instantiate geometry or
    // fabricate a showcase building when a town has fewer housing types.
    const types=new Set([estateIdentity(estate.family).type]),names=new Set([estate.name])
    const seen=new Set([court.parcel]),candidates=[]
    const [cx,cz]=court.gate
    for(let i=home.i-7;i<=home.i+7;i++)for(let j=home.j-7;j<=home.j+7;j++){
      const site=survey(seed,i,j)
      if(site.city.id!==home.id||site.kind!=='flats')continue
      const lot=blockPlan(seed,i,j).lots[0]
      if(!lot.gate||seen.has(lot.parcel))continue
      seen.add(lot.parcel)
      const [x,z,t]=lot.gate
      const distance=Math.hypot((i-estateI)*size+x-cx,(j-estateJ)*size+z-cz)
      candidates.push({i,j,x,z,t,distance,type:estateIdentity(lot.family).type,name:site.name})
    }
    for(const {i,j,x,z,t,type,name} of candidates.sort((a,b)=>a.distance-b.distance)){
      if(types.has(type)||names.has(name))continue
      const u=18+x+(t?7.67:1.01),v=18+z+(t?-1.01:7.67)
      const du=Math.round(u/size),dv=Math.round(v/size)
      add('neighbour'+names.size,name,i+du,j+dv,u-du*size,v-dv*size,t?-1:.026,t?-.026:-1,.122)
      types.add(type);names.add(name)
      if(names.size===4)break
    }
  }
  center('next',next)
  center('prev',prev)
  return {home,next,prev,stops}
}
