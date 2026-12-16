import {M,FX,PI,box,block,quad,rod,column,tube,solid,lod} from '../geometry.js'
import {bicycle} from '../props.js'

const iron=0x626860, concrete=0xaaa99b, brick=0xa47760, timber=0x6e5b49

// A folded sheet built as shallow ridges, with the corrugations running down
// the slope. All sheets share the same fall but have visible narrow seams.
function corrugated(width,back,front,backY,frontY,colour){
  const count=Math.ceil(width/.18), step=width/count
  quad([-width/2,backY-.018,back],[width/2,backY-.018,back],
    [width/2,frontY-.018,front],[-width/2,frontY-.018,front],0x686e68,M.roof)
  for(let i=0;i<count;i++){
    const x=-width/2+i*step, next=x+step, mid=(x+next)*.5
    quad([x,frontY,front],[next,frontY,front],[next,backY,back],[x,backY,back],colour,M.roof)
    quad([x,frontY+.006,front],[mid,frontY+.034,front],[mid,backY+.034,back],[x,backY+.006,back],0x93948b,M.roof)
    quad([mid,frontY+.034,front],[next,frontY+.006,front],[next,backY+.006,back],[mid,backY+.034,back],0x777d78,M.roof)
  }
}

// 7.6 x 2.8 m. Post collisions leave the shelter open for navigation.
export function bikeShed(){
  const W=7.6
  for(const x of [-3.57,0,3.57])for(const z of [-1.12,1.12]){
    const h=z<0?2.47:2.12
    block(x,h/2,z,.11,h,.11,timber,M.wood)
    box(x,.12,z,.17,.24,.17,0x777c70,M.stone)
  }
  for(const z of [-1.12,1.12])box(0,z<0?2.42:2.07,z,7.3,.12,.12,timber,M.wood)
  for(const x of [-3.57,0,3.57])rod([x,2.43,-1.12],[x,2.08,1.12],.045,timber,M.wood,5)
  solid(0,.61,-1.24,7.34,1.15,.079)
  solid(0,2.32,0,7.6,.14,2.74)
  // The low, open rear screen uses mismatched salvaged boards.
  for(let i=0;i<15;i++)box(-3.42+i*.49,.62,-1.24,.46,1.15,.07,i%3?0x8d7860:0x786f5e,M.wood)
  corrugated(W,-1.37,1.37,2.55,2.14,0x858c86)
  bicycle(-2.25,-.26,.13,0x345854)
  bicycle(0,.19,-.12,0x453e36)
  bicycle(2.23,-.23,.12,0x50574b)
}

// 2.4 x 1.25 m. The sink is assembled around a visible recessed basin.
export function washStand(){
  block(0,.56,-.49,2.32,1.12,.22,0xaaa89a,M.plaster)
  solid(0,.48,.01,2.24,.96,.94)
  box(0,.13,.01,2.24,.22,.93,0x929387,M.stone)
  for(const x of [-.94,0,.94])box(x,.48,.02,.16,.72,.82,0x999b8e,M.stone)
  box(0,.73,.02,2.24,.13,.94,0xb8b6a6,M.stone)
  // Thick rim, floor and inner walls describe two usable concrete basins.
  for(const x of [-.55,.55]){
    box(x,.81,.02,1.02,.08,.88,concrete,M.stone)
    box(x,.89,.41,1.02,.2,.10,0xc2c0b0,M.stone)
    box(x,.89,-.37,1.02,.2,.10,0xc2c0b0,M.stone)
    for(const s of [-1,1])box(x+s*.47,.89,.02,.08,.2,.70,0xb3b3a4,M.stone)
    box(x,.858,.01,.82,.015,.66,0x888f84,M.stone)
    // A simple tap, spout and cross handle stand out against the wall.
    tube([[x,1.08,-.37],[x,1.22,-.37],[x,1.22,-.22],[x,1.16,-.22]],.025,iron,M.iron,6,FX.metal)
    rod([x-.065,1.23,-.37],[x+.065,1.23,-.37],.012,0x9a9a8e,M.iron,5)
  }
  tube([[.83,.68,-.34],[.83,.25,-.34],[.63,.25,-.34],[.63,.09,-.34]],.035,0x777d75,M.iron,6)
  // An angled wooden washboard sits inside the left basin.
  quad([-.825,.90,.08],[-.315,.90,.08],[-.315,1.12,-.32],[-.825,1.12,-.32],0x997b5b,M.wood)
  lod(1,()=>{for(let i=0;i<7;i++){
    const t=(i+1)/8, yy=.90+t*.22, zz=.08-t*.4
    rod([-.80,yy+.01,zz],[-.34,yy+.01,zz],.009,0xc0a27e,M.wood,4)
  }})
  // Hollow enamel bowl: dark interior, sloping white sides and blue rim.
  const bx=.57,bz=.02,n=12
  column(bx,.88,bz,.17,.025,0xe0dfd0,M.paint,n)
  for(let i=0;i<n;i++){
    const a=i*2*PI/n,b=(i+1)*2*PI/n
    const p=(r,y,t)=>[bx+r*Math.cos(t),y,bz+r*Math.sin(t)]
    quad(p(.17,.9,a),p(.17,.9,b),p(.245,1.02,b),p(.245,1.02,a),0xe3e2d4,M.paint)
    quad(p(.17,.905,b),p(.17,.905,a),p(.24,1.015,a),p(.24,1.015,b),0xc7d0c9,M.paint)
    rod(p(.245,1.02,a),p(.245,1.02,b),.009,0x607f8e,M.paint,4,.009,0,0,false)
  }
}

// 8.7 x 4.2 m. Three locked timber doors face the lane.
export function brickStores(){
  block(0,1.14,-.14,8.62,2.28,3.88,brick,M.brick)
  box(0,.20,1.805,8.62,.4,.06,0x77796d,M.stone)
  const colours=[0x587264,0x796858,0x586b70]
  for(let bay=0;bay<3;bay++){
    const x=(bay-1)*2.82, door=colours[bay]
    // Recessed dark opening and individually painted vertical boards.
    box(x,1.08,1.818,1.54,2.05,.09,0x493e35,M.wood)
    for(let j=0;j<6;j++)box(x-.62+j*.248,1.06,1.874,.233,1.94,.055,door,M.wood)
    for(const yy of [.32,1.73])box(x,yy,1.909,1.43,.09,.04,0x504b3e,M.wood)
    for(const yy of [.42,1.62])box(x-.63,yy,1.938,.08,.16,.025,iron,M.iron)
    box(x+.49,1.01,1.933,.075,.14,.035,0x484a42,M.iron)
    box(x+.51,.93,1.958,.075,.09,.04,0x9b855e,M.iron,FX.metal)
    box(x,2.18,1.815,1.8,.13,.16,0xaaa491,M.stone)
  }
  for(const x of [-4.18,-1.41,1.41,4.18])box(x,1.16,1.815,.18,2.32,.16,0xb18168,M.brick)
  box(0,2.29,0,8.68,.14,4.15,0x7c7668,M.wood)
  corrugated(8.76,-2.12,2.12,2.67,2.38,0x7c8380)
  // A crate and a lidded utility can sit against the front within the footprint.
  // They are placed in the narrow side returns, clear of the doors.
  box(-4.03,.25,1.96,.38,.5,.24,0x806953,M.wood)
  for(const yy of [.08,.42])box(-4.03,yy,2.085,.39,.05,.025,0x5b5142,M.wood)
  column(4.04,.02,1.96,.12,.48,0x7d8074,M.iron,10)
  column(4.04,.50,1.96,.125,.035,0x676c64,M.iron,10)
}
