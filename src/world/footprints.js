// Single source of truth for asset footprints shared across parcel placement,
// paving footing masks, road scatter exclusion, tree clearance and 2D maps.

// Half width and half depth (optional separate front depth) for parcel packing.
export const placementFootprints={
  estateGate:[7.4,1.65],yardScene:[2.25,1.12],marketArch:[3.23,.37],
  bikeShed:[3.83,1.4],brickStores:[4.41,2.15],washing:[3.19,.25],
  busStop:[3.4,1.1],marketTent:[2.05,1.68],marketStall:[1.95,1.35],
  bicycle:[.99,.31],deliveryTrike:[1.65,.78],planters:[1.27,.56],
  notice:[2.05,.33],washStand:[1.21,.64],bench:[1.06,.39],lamp:[.33,.21,1.46],iceCart:[2.16,1.71],
  parkPavilion:[3.2,3.2],pingPongTable:[1.95,1.35],textileMill:[28.1,10.1],
  cinema:[11.2,10.0,10.9],civicShop:[11.1,5.0,6.6],flagPole:[1.2,1.2],basketballHoop:[1.2,.9,1.8],schoolGate:[8.5,.6],
  trafficLight:[.42,.42],pointTower:[7.6,7.6,8.4]
}

const footingBase={
  marketArch:[3.23,.4],estateGate:[7.45,1.7],yardScene:[2.35,1.22],tree:[.81,.81],
  planters:[1.13,.55],lamp:[.28,.28],bench:[1.12,.4],iceCart:[2.06,1.1],
  shop:[5.41,5.21],bikeShed:[3.88,1.49],brickStores:[4.43,2.24],
  notice:[2.05,.36],washStand:[1.32,.73],bicycle:[1.04,.33],pot:[.31,.31],
  drain:[.31,.31],washing:[3.24,.21],marketStall:[1.95,1.35],marketTent:[2.05,1.68],
  deliveryTrike:[1.65,.78],busStop:[3.4,1.1],
  parkPavilion:[2.55,2.55],pingPongTable:[1.45,.82],textileMill:[28.05,10.05],
  cinema:[11.0,10.2],civicShop:[10.9,5.4],flagPole:[1.15,1.15],basketballHoop:[.8,1.2],schoolGate:[8.4,.45],
  trafficLight:[.35,.35],pointTower:[7.4,7.4]
}

export function footingSize(item){
  const {type,slots=7,depth=9.4,width=10,family,seed}=item
  if(type==='patchedWall')return family!==undefined?[width/2,.28]:null
  if(type==='flowerBed')return [(width??4.4)/2+.1,(depth??2.6)/2+.1]
  if(type==='parkWall')return [(width??16)/2,.35]
  if(type==='hospital')return item.large?[23.2,8.0]:[10.8,6.6]
  if(type==='school')return item.large?[21.2,5.8]:[11.2,5.4]
  if(type==='house')return [1.8*slots+.13,depth*.5+.73]
  if(type==='highStreet')return [width/2,5.4]
  if(type==='oldLaneHouse')return [width/2,4.22]
  if(type==='arcadeCorner')return [(item.width??17)/2,7]
  // Preserve legacy authored Dongfeng notice mask for baked lighting stability;
  // seeded towns use the full 4.1 m board span so both legs sit on level paving.
  if(type==='notice'&&seed===undefined&&family===undefined)return [1.08,.36]
  return footingBase[type]??null
}

const scatterBase={
  tree:[.72,.72],lamp:[.21,.21],bench:[1.06,.32],planters:[1.1,.45],
  shop:[5.35,3.78],iceCart:[1.18,.58],bicycle:[.95,.29],washStand:[1.2,.62],
  brickStores:[4.4,2.12],bikeShed:[3.8,1.41],notice:[2.05,.28]
}

export function scatterFootprint(item){
  if(item.type==='house')return [(item.slots??7)*1.8,(item.depth??9.4)*.5+.58]
  if(item.type==='notice'&&item.seed===undefined&&item.family===undefined)return [1.06,.28]
  return scatterBase[item.type]??null
}

const mapBase={
  estateGate:[14.8,1.12],marketArch:[6,.6],yardScene:[3.6,1.8],shop:[9.6,6.36],
  bikeShed:[7.6,2.74],brickStores:[8.76,4.24],marketStall:[3.8,2.6],
  marketTent:[4.1,3.36],busStop:[6.8,2.2],textileMill:[56,20],
  parkPavilion:[5.2,5.2],pingPongTable:[2.8,1.6],cinema:[22,19],civicShop:[21.6,9.6],schoolGate:[16.6,.7],
  pointTower:[14.4,14.4]
}

export function mapFootprint(item){
  const {type,slots=7,depth=9.4,width}=item
  if(type==='flowerBed')return [width??4.4,depth??2.6]
  if(type==='parkWall')return [width??16,.5]
  if(type==='hospital')return item.large?[46,13.5]:[21,11]
  if(type==='school')return item.large?[42,11.2]:[22,10.4]
  if(type==='house')return [slots*3.6,depth]
  if(type==='highStreet')return [width??10,7]
  if(type==='oldLaneHouse')return [width??8,5.5]
  if(type==='patchedWall')return [width??6,.48]
  if(type==='arcadeCorner')return [width??17,14]
  return mapBase[type]??null
}
