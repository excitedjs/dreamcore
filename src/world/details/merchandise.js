import {seeded,lod,rand,pick,box,column,panel,flat,M,FX} from '../geometry.js'

// Called in shop()'s local frame. Shelf and counter heights follow houses.js.
export function merchandise(){
  seeded(981207,()=>lod(2,()=>{
    const paper=[0xc7b58d,0xd4c5a0,0xbba983,0xd2bda0]
    const ink=[0x8c4233,0x53675d,0x6e5945,0x485b64]
    function pack(x,y,z,w,h,d){
      const c=pick(paper), mark=pick(ink)
      box(x,y+h/2,z,w,h,d,c)
      // Restrained printed band and a small off-white label on the front.
      panel(x,y+h*.64,z+d/2+.001,w*.83,h*.13,-1,mark)
      panel(x,y+h*.36,z+d/2+.002,w*.48,h*.13,-1,0xe0d1ac)
    }
    function tin(x,y,z,r,h){
      const c=pick([0x9a5540,0x8b7860,0x777e69,0xa88c60])
      column(x,y,z,r,h,c,M.paint,8)
      column(x,y+h-.008,z,r*1.04,.013,0xaaa18b,M.iron,8,undefined,FX.metal)
      panel(x,y+h*.52,z+r+.001,r*1.25,h*.32,-1,0xd2c09a)
      panel(x,y+h*.52,z+r+.002,r*.68,h*.045,-1,0x955644)
    }
    // Rear ledges are shallow: all goods sit between the printed backing and
    // the front edge, in small groups with the existing shelf art visible.
    for(const [start,row,count] of [[-3.75,2,5],[-2.35,4,4],[-.95,3,4],[.38,2,5],[1.72,5,4],[3.02,3,5]]){
      const y=.154+row*.464+.0205, z=-2.361
      for(let i=0;i<count;i++){
        const w=.105+rand(-.008,.01), h=rand(.16,.24)
        pack(start+i*.12,y,z,w,h,.13)
      }
    }
    for(const [x,row] of [[-3.05,3],[-1.44,5],[.88,4],[2.7,2]]){
      const y=.154+row*.464+.0205
      for(let i=0;i<3;i++)tin(x+i*.135,y,-2.36,.055,rand(.13,.19))
    }
    // Hand-cut paper price slips tucked against the front of a few ledges.
    for(const [x,row] of [[-3.45,2],[-1.95,4],[.68,2],[2.12,5]]){
      const y=.154+row*.464
      panel(x,y,-2.285,.105,.031,-1,0xd9c9a5)
      panel(x-.012,y+.002,-2.283,.048,.003,-1,0x795d4c)
      panel(x+.021,y-.005,-2.283,.018,.003,-1,0x795d4c)
    }
    // One small enamel balance in the open part of the counter; the bottles
    // and existing jars occupy its ends. No collision or light is added.
    const y=1.1475
    box(-.36,y+.025,.16,.34,.05,.23,0x6d796b,M.paint)
    box(-.36,y+.085,.16,.21,.07,.14,0x788574,M.paint)
    column(-.36,y+.12,.16,.022,.13,0x85877a,M.iron,8,undefined,FX.metal)
    box(-.36,y+.255,.16,.43,.025,.025,0x827b6c,M.iron,FX.metal)
    for(const x of [-.54,-.18]){
      column(x,y+.205,.16,.008,.05,0x827b6c,M.iron,6)
      column(x,y+.195,.16,.105,.014,0xaaa28a,M.iron,10,undefined,FX.metal)
    }
    // Hanging pans, small iron weights and a pointer for the counter scale.
    for(const x of [-.54,-.18]){
      for(const dx of [-.065,.065])box(x+dx,y+.23,.16,.004,.05,.004,0x77766b,M.iron,FX.metal)
      column(x,y+.208,.16,.095,.006,0xc0b59b,M.iron,12,.09,FX.metal)
    }
    column(-.54,y+.214,.16,.025,.027,0x605e54,M.iron,8,.018,FX.metal)
    column(-.54,y+.241,.16,.008,.009,0x68665a,M.iron,8)
    panel(-.36,y+.242,.177,.008,.072,-1,0x4f5049)
    // A squat tinted sweets jar with a paper label and metal screw lid.
    const jarX=.72, jarZ=.16
    column(jarX,y,jarZ,.105,.17,0x8a8d6d,-1,12,.105,17)
    column(jarX,y+.17,jarZ,.105,.035,0x929576,-1,12,.075,17)
    column(jarX,y+.205,jarZ,.078,.024,0x846b50,M.iron,12,.078,FX.metal)
    column(jarX,y+.229,jarZ,.075,.006,0xa39170,M.iron,12,.075,FX.metal)
    panel(jarX,y+.092,jarZ+.106,.12,.066,-1,0xd3c49e,18)
    panel(jarX,y+.104,jarZ+.107,.09,.005,-1,0x955244,18)
    panel(jarX,y+.084,jarZ+.108,.055,.005,-1,0x6c6753,18)
    pack(.43,y,.15,.105,.13,.085)
    // A folded slip on the counter, clear of the scale and bottles.
    flat(.16,y+.002,.23,.22,.13,0xd2c39e)
    for(let i=0;i<3;i++)flat(.13,y+.003,.20+i*.026,.12-i*.018,.003,0x8b7159)
  }))
}
