import {begin,finish,local,lod,rod,box,quad,M} from '../geometry.js'

// Supplement the authored shelters after the baked world has been generated.
// The existing posts, roof and bicycles remain the structural reference: these
// members fit entirely beneath the roof and do not occupy the walking surface.
function shelterJoinery(){
  const timber=0x77624d, fastener=0x89877a
  // Intermediate rafters follow the same fall as the three existing rafters.
  for(const x of [-2.38,-1.19,1.19,2.38])
    rod([x,2.425,-1.12],[x,2.075,1.12],.035,timber,M.wood,5,.035,0,0,false)
  // Two longitudinal purlins make the roof's support legible from below.
  for(const z of [-.48,.43]){
    const y=2.425-(z+1.12)*.35/2.24-.045
    box(0,y,z,7.14,.075,.075,timber,M.wood)
  }
  // Angled knee braces meet the existing posts and eaves, rather than
  // introducing freestanding obstacles into the open bicycle parking bays.
  for(const z of [-1.12,1.12]){
    const top=z<0?2.36:2.01
    for(const x of [-3.57,0,3.57])for(const side of [-1,1]){
      if(x===-3.57&&side<0||x===3.57&&side>0)continue
      rod([x,top-.43,z],[x+side*.46,top,z],.042,timber,M.wood,5,.042,0,0,false)
    }
    for(const x of [-3.57,0,3.57])
      box(x,top-.12,z+(z>0?.061:-.061),.075,.095,.012,fastener,M.iron)
  }
}

// Thin rolled guards follow the wheels instead of covering the painted chest.
// The little catches tie the insulated lid to the body at each end.
function cartFittings(){
  const metal=0x858b80, dark=0x535950
  for(const side of [-1,1]){
    const inner=side*.395, outer=side*.51, radius=.375
    const point=(a,z)=>[-.08+radius*Math.cos(a),.34+radius*Math.sin(a),z]
    const steps=12, start=Math.PI*.11, end=Math.PI*.89
    for(let i=0;i<steps;i++){
      const a=start+(end-start)*i/steps,b=start+(end-start)*(i+1)/steps
      // The shared surface material is double-sided.
      quad(point(a,inner),point(a,outer),point(b,outer),point(b,inner),metal,M.iron)
      rod(point(a,outer),point(b,outer),.006,dark,M.iron,4,.006,0,0,false)
    }
    for(const a of [start,end]){
      const p=point(a,inner)
      rod(p,[p[0],p[1]-.09,side*.35],.012,dark,M.iron,5,.012,0,0,false)
    }
    for(const x of [-.47,.47]){
      box(x,.971,side*.362,.075,.13,.018,metal,M.iron)
      box(x,1.035,side*.377,.092,.055,.026,dark,M.iron)
      box(x,.961,side*.376,.036,.056,.012,0xaaa99b,M.iron)
    }
  }
}

// Reuse at a full-detail cart's local origin; iceCart() uses the same .006m lift.
export function emitDongfengCartFittings(){
  local(0,.006,0,0,()=>lod(1,cartFittings))
}

// Add the raised rails and spring clip to the existing rear carrier plate.
// Small moulded rings articulate the ends of the existing rubber grips.
function shopBicycleFittings(){
  const metal=0x9a9f93, dark=0x38413c
  for(const z of [-.065,.065]){
    rod([-.77,.782,z],[-.40,.782,z],.007,metal,M.iron,5,.007,0,0,false)
    rod([-.76,.782,z],[-.76,.80,z],.006,dark,M.iron,5,.006,0,0,false)
  }
  for(const x of [-.73,-.59,-.45])
    rod([x,.783,-.066],[x,.783,.066],.005,metal,M.iron,4,.005,0,0,false)
  rod([-.71,.80,0],[-.47,.80,0],.006,dark,M.iron,5,.006,0,0,false)
  for(const side of [-1,1])for(const x of [.14,.19,.225])
    rod([x-.003,1.09,side*.229],[x+.003,1.09,side*.229],.0235,0x4f514b,M.iron,6,.0235,0,0,false)
}

// Call only after makeWorld() completes: geometry.js uses a shared builder.
// Return ordinary paged meshes without changing authored collision or bake data.
export function makeDongfengDetails(){
  begin({diagnostics:false})
  lod(1,()=>{
    local(-20.64,0,9.3,Math.PI/2,shelterJoinery)
    local(20.86,0,-1.54,-Math.PI/2,shelterJoinery)
    // The lane sidewalk raises this cart by .072m; its model adds .006m.
    local(3.24,.072,21.75,Math.PI/2+.08,emitDongfengCartFittings)
    // Shop-local bicycle (3.621, 4.9) sits on the road-height pavement.
    local(2.01,.009,16.521,-Math.PI/2+.176,shopBicycleFittings)
  })
  return finish().meshes
}
