// The four sides grew independently. Frontages are surveyed from the kerb,
// not snapped to a repeating plot width. +Z is the front of each asset.
const Q=Math.PI/2, P=Math.PI
export const streetLandmarks=[
  ['新村南门',[.19,1.58,35.94],[-2.6,3.13,59]],
  ['纺织路',[-9.3,1.51,52.38],[4.7,3.49,59.56]],
  ['公交站',[21.5,1.51,49.4],[13.23,2.23,45.05]],
  ['和平菜场',[-51.87,1.58,39.29],[-52.81,2.72,22.32]],
  ['棉纺厂',[-9.5,1.58,-47.38],[.45,4.1,-56.5]],
  ['青石桥',[58.95,1.72,6.34],[56.33,1.18,-3.18]]
]

export const streetPlan=[
  {type:'outside',x:0,z:0,seed:980716},
  {type:'canal',x:58,z:0},
  {type:'textileMill',x:0,z:-62},
  {type:'arcadeCorner',x:-62.38,z:38.65},
  {type:'busStop',x:12.13,z:45.39},
  {type:'streetUtilities',x:0,z:0,seed:9016}
]
function add(type,x,z,yaw,opts={}){streetPlan.push({type,x,z,yaw,...opts})}
function shop(x,z,yaw,width,levels,style,sign){
  add('highStreet',x,z,yaw,{width,levels,style,sign})
}
function cottage(x,z,yaw,width,style){add('oldLaneHouse',x,z,yaw,{width,style})}
function fence(x,z,yaw,width,style){add('patchedWall',x,z,yaw,{width,style})}

// The shopfronts along the south pavement, interrupted by a delivery court
// and two alleys. Some have occupied upper floors, others only a parapet.
for(const [x,z,a,w,h,t,id] of [
  [-67.5,63,.03,9.6,3,0,'radio'],[-58.48,62.3,.012,7.7,2,5,'office'],
  [-45.7,63.4,-.045,8.6,3,3],[-37.08,65.65,-.023,7.8,2,4],
  [-29.53,64.67,-.026,6.86,2,1],[-21.6,62.99,0,8.68,2,2],
  [-13.38,63.84,.041,7.34,4,0],[-5.25,65.21,.02,8.42,2,5],
  [2.63,62.25,.019,6.97,3,1,'noodle'],[10.42,64.23,.035,8.16,2,5,'photo'],
  [24.2,63.47,-.063,10.9,4,4,'supply'],[34.55,62.95,-.061,9.08,2,2,'wash'],
  [48.64,64.7,.091,10.6,2,0,'electric'],[59,63.24,.062,8.85,3,5,'book'],
  [68,62.6,.027,8.1,2,1,'food']
])shop(x,z,P+a,w,h,t,id)
// Shorter return across the road, leaving the entrances and bus bay open.
shop(-44.05,41.44,-.016,9.52,3,4,'clothes')
shop(-35.18,41.46,-.016,7.92,2,0,'phone')
cottage(-26.5,41.85,.052,8.13,2)
cottage(-10.7,41.63,-.024,10.73,3)
fence(10.85,39.2,.052,10.67,1)
cottage(26.19,41.62,.032,8.9,2)
shop(35.61,41.41,0,9.34,2,1,'bun')
fence(44.52,39.57,.073,6.24,2)
cottage(68.5,41.59,-.048,8.43,1)

// Mixed market and yards. The vendor line meanders in front of the shops.
for(const [z,x,a,w,h,t,id] of [
  [25.6,-61,.023,8.5,2,1,'food'],[17.22,-61.68,.025,7.84,2,4,'supply'],
  [8.06,-62.12,-.075,9.3,3,3,'locks'],[-.9,-61.98,-.03,7.8,2,0,'radio'],
  [-10.25,-62.67,-.1,9.8,1,5,'book']
])shop(x,z,Q+a,w,h,t,id)
for(const [x,z,a,w,t] of [
  [-42.27,32.29,-.02,8.71,1],[-42.03,23.78,-.054,7.41,0],[-42.32,14.97,.04,9.11,2],
  [-42.75,6.63,.085,6.26,3],[-42.08,-8.6,-.03,10.45,2],[-43.27,-18.56,-.14,8.2,0],
  [-42.12,-28.34,-.085,9.8,3]
])cottage(x,z,-Q+a,w,t)
for(const [x,z,a,w,t] of [[-62.1,-24.2,.09,10,3],[-59.7,-34.33,.11,8.8,0],
  [-62.75,-44.74,.12,10.49,1],[-64.5,-56.9,-.06,9.2,2],[-65.5,-66.4,-.053,8.85,3]])
  cottage(x,z,Q+a,w,t)
fence(-43.7,-37.05,-Q-.18,6.34,2)
fence(-60.53,-17.33,Q-.09,2.32,1)
for(const [x,z,a,t,tent] of [
  [-48.45,32.92,-Q+.103,0,true],[-48.66,26.21,-Q+.05,1],[-54.18,22.83,Q+.065,0],
  [-48.38,17.65,-Q-.11,2],[-54.07,14.82,Q-.048,1,true],[-49.13,8.32,-Q+.09,1],
  [-54.88,4.82,Q-.176,2],[-48.53,-7.9,-Q+.02,0,true],[-55.09,-10.53,Q+.124,1],
  [-38.46,58.28,P+.068,1,true],[16.94,60.48,P-.15,0],[-18.51,44.37,.018,2]
])add(tent?'marketTent':'marketStall',x,z,a,{style:t})

// The canal is a back lane. Leave the west and east towpaths clear at both
// bridges. The taller building mass is concentrated on the commercial road.
for(const [x,z,a,w,t] of [
  [42.32,31.38,-.065,10.69,3],[42.76,20.04,-.058,10.17,0],[42.2,11.98,.01,5.39,2],
  [42.95,-2.69,.124,11.43,1],[42.42,-14.34,-.023,9.84,3],[42.11,-22.23,.008,5.7,0],
  [43.24,-35.58,-.125,9.72,2]
])cottage(x,z,Q+a,w,t)
for(const [z,x,a,w,t] of [
  [32.46,70.62,-.107,8.4,3],[21.32,70.2,-.01,10.36,2],[12.09,70.25,.022,7.43,0],
  [-1.88,70.66,.09,9.3,1],[-12.73,70.05,.052,10.05,0],[-21.89,70.3,-.012,7.76,1],
  [-36.6,70.12,.079,11.4,3],[-47.81,69.53,.085,9.09,0]
])cottage(x,z,-Q+a,w,t)
fence(66.95,27.17,-Q-.12,1.49,3)
fence(40.26,-28.36,Q+.14,3.36,0)
fence(39.09,6,Q+.03,4.92,3)

// The factory apron, service courts and a handful of older dwellings.
for(const [x,z,a,w,t] of [[-31.77,-41.98,.035,10.53,1],[-9.05,-41.7,.016,10.93,3],
  [3.32,-42.36,-.045,11.32,0],[13.02,-42.17,-.056,7.02,2],[28.18,-41.8,.014,10.99,0]])
  cottage(x,z,P+a,w,t)
for(const [x,z,a,w,t] of [[-45.31,-63.94,-.125,11.3,0],[-34.4,-64.68,-.134,9,1],
  [37.99,-59.57,.221,11.08,3],[51.47,-63.57,.169,11.38,0],[63.52,-65.19,.141,11.69,1]])
  cottage(x,z,a,w,t)
fence(-34.18,-52.8,.108,9.69,1)
fence(33.74,-53.14,-.09,8.91,2)
fence(53.9,-50.61,.15,10.6,3)
for(const [x,z,yaw] of [[-69.64,8.18,Q],[-70.24,-19.43,Q],[-36.32,-57.9,0],
  [40.37,-67.76,P],[34.7,69.34,P],[4.04,71.62,P],[-40.09,71.76,P]])
  add('brickStores',x,z,yaw)
for(const [x,z,yaw,style,cab] of [
  [-50.21,43.46,1.16,1,true],[-49.31,1.53,-1.45,0],[-54.93,-23.45,1.36,2,true],
  [-22.31,57.32,.013,0,true],[-3.63,57.67,-.177,2],[24.1,57.62,3.02,1,true],
  [45.64,44.58,.43,0],[-11.7,-46.79,.14,0,true],[65.03,-11.14,-1.28,2]
])add('deliveryTrike',x,z,yaw,{style,cab})
for(const [x,z,yaw] of [[6.41,57.79,.27],[10.68,57.7,-.341],[-31.42,45.65,.05],
  [-22.35,45.44,-.42],[28.49,45.74,-.23],[34.68,57.31,.14],[-59,57.68,2.6]])
  add('bicycle',x,z,yaw)
for(const [x,z,species,height] of [
  [-21.04,42.77,'pagoda',7.91],[-2.68,44.8,'plane',8.62],[20.54,43.8,'camphor',6.91],
  [41.34,62.54,'plane',8.59],[-52.23,63.43,'pagoda',7.78],[16.52,65.27,'poplar',8.2],
  [-54.28,26.87,'plane',8.16],[-56.31,-17.09,'pagoda',6.7],[-47.38,-35.28,'camphor',6.84],
  [-24.71,-46.72,'poplar',8.95],[26.72,-47.08,'pagoda',7.91],[46.15,-50.39,'plane',8.2],
  [51.65,16.41,'willow',7.45],[51.58,-5.48,'camphor',7.52],[64.16,-19,'willow',6.7],
  [51.76,-33.52,'willow',7.62],[64.36,29.14,'pagoda',6.65]
])add('tree',x,z,0,{species,height,width:.9})
