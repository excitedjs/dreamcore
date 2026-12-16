// Metres, +Y up. Each asset has its own random stream: adding a bicycle
// does not re-roll a neighbouring flat's windows, washing or tree canopy.
import {generateTown,parseTownSeed,townEdge} from './town.js'
import {streetPlan,streetLandmarks} from './streets.js'
const Q=Math.PI/2
export const estateEdge=37.8, edge=townEdge
export const townSeed=typeof location==='undefined'?null:parseTownSeed(location.hash)
const town=townSeed===null?null:generateTown(townSeed)
export const townRoads=town?.roads??null
export const buildings=[
  // x, z, orientation, storeys, bays, depth
  [-9.97,18,Q,4,9,9.4], [10.68,28.25,-Q,5,5,9.6],
  [-10.8,-13.18,Q,5,7,9.4], [10.2,-7,-Q,4,7,9.4],
  [.8,-32.07,0,4,9,8.0], [-28,16,Q,5,7,9.4],
  [-28.8,-16,Q,4,7,9.4], [28.4,-15,-Q,5,9,9.4],
  [28,19,-Q,3,9,9.6],
].map(([x,z,yaw,levels,slots,depth],i)=>({type:'house',x,z,yaw,levels,slots,depth,num:i,seed:38172+i}))

export const landmarks=town?.landmarks??[
  ['梧桐里',[-.68,1.58,27.88],[1.8,5.38,8.5]],
  ['红星商店',[.32,1.58,17.61],[4.72,1.99,13.1]],
  ['冰棍车',[.71,1.58,23.69],[3.12,1.48,21.61]],
  ['穿堂',[-1.16,1.58,18.45],[-10.8,1.97,18.14]],
  ['自行车棚',[-18.6,1.58,13.73],[-21.9,1.41,9.22]],
  ['晾衣巷',[-18.85,1.58,-5.8],[-21.28,2.27,-12.65]],
  ['北巷口',[.63,1.58,-15.45],[-1.28,3.74,-25.91]],
  ['小仓房',[17.71,1.58,-20.42],[13.65,1.74,-21.89]],
  ['水池边',[19.06,1.58,13.51],[15.7,1.24,13.36]],
  ['东后街',[19.6,1.58,30.36],[21.22,3.5,17.94]],
  ...streetLandmarks
]

const trees=[
  [-2.99,22.72,'plane',8.7,4230056842], [-3,10.16,'camphor',6.87,195605641],
  [3.17,31.6,'pagoda',7,1922744109], [3.03,4.02,'poplar',7.58,3932908951],
  [-3.37,-3.92,'pagoda',8.13,3176038461], [-3.46,-18.16,'camphor',8.64],
  [3.01,-11.3,'plane',8.3,3006916468], [5.96,-22.6,'willow',6.36],
  [-20.54,22.25,'pagoda',8.4,4184635562],[-16.64,6.2,'poplar',8.3],
  [-21.04,-2.76,'camphor',7.2],[-21.36,-24.5,'willow',7.8],
  [20.93,-8.6,'poplar',7.9,2558313060],[16.97,-3.3,'plane',7.7],
  [20.57,9.14,'camphor',7.92,1285172134],[20.59,25.56,'plane',8.51,2719481423],
  [-5.24,35.83,'poplar',8.4],[-17.19,29.1,'camphor',7.4],
  [-35.46,1.05,'poplar',9.2],[35.67,-1.7,'poplar',9.2]
].map(([x,z,species,height,seed])=>({type:'tree',x,z,species,height,seed,width:species==='plane'?1.1:.91}))

// Most of the space between the blocks is occupied by domestic work.
const yards=[
  ['bikeShed',-20.64,9.3,Q], ['bikeShed',20.86,-1.54,-Q],
  ['brickStores',-21.63,33.96,Math.PI], ['brickStores',12.8,-23.74,0],
  ['brickStores',13.05,13.15,Q], ['brickStores',-21.43,-33.08,0],
  ['washStand',15.92,13.32,Q], ['washStand',-16.6,-8.24,-Q],
  ['washStand',-3.63,4.69,Q], ['washStand',17.04,23.3,Q],
  ['washing',-20.75,-11.0,Q], ['washing',17.83,32.2,Q],
  ['washing',-16.5,22.91,Q], ['washing',3.66,-1.2,Q],
  ['notice',-3.75,28.56,Q],['notice',-19.87,-29.18,0],
  ['planters',-3.8,24.98,Q], ['planters',-3.63,12.22,Q],
  ['planters',4.27,27.08,-Q], ['planters',4.38,-3.2,-Q],
  ['planters',-16.37,15.33,-Q], ['planters',21.64,15.57,Q],
  ['planters',-21.26,-17.4,Q], ['planters',15.78,-9.1,Q],
  ['bench',-3.6,14.76,Q],['bench',20.99,21.34,-Q],
  ['bicycle',-2.94,20.72,1.45],['bicycle',-3.74,20.79,1.38],
  ['bicycle',-3.76,6.83,1.34],['bicycle',4.47,24.88,-1.35],
  ['bicycle',4.47,-9.16,-1.47],['bicycle',-5.14,-10.26,1.33],
  ['bicycle',-15.65,13.32,-1.5],['bicycle',17.51,19.46,-.7],
  ['lamp',3.33,7.16,-Q], ['lamp',-17.09,1,-Q], ['lamp',-15.6,25.21,-Q],
  ['lamp',-20.48,-19.58,Q], ['lamp',16.87,-15.07,Q],['lamp',17.58,7.55,Q],
  ['lamp',20.88,29.89,-Q], ['lamp',3.67,-21.9,-Q],
].map(([type,x,z,yaw])=>({type,x,z,yaw}))

export const neighborhood=town?.plan??[
  {type:'lane',x:0,z:0,pathSeed:199807,utility:{x:-2.57,stations:[33.16,16.71,1.37,-11.56,-24.65],height:13.19}}, ...buildings,
  {type:'shop',x:6.91,z:12.9,yaw:-Q,seed:199807},
  {type:'iceCart',x:3.24,z:21.75,yaw:Q+.08},
  ...yards,...trees,...streetPlan,
  {type:'surroundings',x:0,z:0}
]

// Controls and navigation share these arrays, including across a rebase.
export function refreshTown(a,b){
  const next=generateTown(townSeed,a,b)
  for(const [current,replacement] of [[landmarks,next.landmarks],[neighborhood,next.plan],[townRoads,next.roads]]){
    current.splice(0,current.length,...replacement)
  }
}
