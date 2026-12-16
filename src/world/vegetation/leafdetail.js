import {rand,vary,lod,vadd,vmul,vsub,cross,unit,bladeLeaf,rod} from '../geometry.js'

// Leaf size, half-width fraction, petioles per shoot, inclination and tint.
// Shoots follow the branching skeleton. The growing axis turns down for a
// willow, up for a poplar, and spreads laterally on a pagoda tree.
const shapes=[
  [.206,.45,12,.15,0x739d40],
  [.171,.43,15,.44,0x78a654],
  [.154,.34,18,.13,0x95ac43],
  [.169,.28,16,.18,0x528b3e],
  [.233,.104,23,-.84,0x95ac4b]
]
const up=[0,1,0]

export function leafSprays(root,base,axis,kind,spread,guide=p=>p){
  const [size,breadth,count,angle,tint]=shapes[kind]
  const radial=unit(vsub(root,base))
  const outward=unit(vadd(radial,axis))
  const phase=Math.atan2(outward[2],outward[0])+rand(-.42,.42)
  const shade=rand(.84,1.06)+.09*radial[1]
  for(let i=0;i<4;i++){
    const a=phase+i*2.4+rand(-.28,.28)
    const y=angle+rand(-.39,.42)+.31*outward[1]
    const len=spread*rand(.61,.95)*(i?.77:1)
    const reach=kind===4?.52:1
    const forward=unit([Math.cos(a)*reach,y,Math.sin(a)*reach])
    const side=unit(cross(up,forward))
    const bend=kind===4?.32:rand(-.09,.152)
    const path=[root]
    for(let j=1;j<=3;j++){
      const t=j/3
      const point=vadd(root,vmul(forward,len*t))
      point[1]+=len*bend*Math.sin(Math.PI*t)
      path.push(vadd(point,vmul(side,len*rand(-.052,.052))))
    }
    for(let j=0;j<path.length;j++)path[j]=guide(path[j])
    for(let j=1;j<=3;j++){
      rod(path[j-1],path[j],.009-.0019*j,0x635839,-1,3,.0071-.0019*j,0,0,false)
    }
    for(let j=0;j<count;j++){
      const t=.08+.92*j/(count-1)
      const k=Math.min(2,Math.floor(t*3)),u=t*3-k
      const origin=vadd(vmul(path[k],1-u),vmul(path[k+1],u))
      const spreadAngle=a+(j%2?-1:1)*rand(.7,1.82)
      const direction=unit([Math.cos(spreadAngle),rand(-.61,.52)+(kind===4?-1.7:.07),Math.sin(spreadAngle)])
      const leafLength=size*rand(.68,1.31)*(1.14-.23*t)
      const tip=vadd(origin,vmul(direction,leafLength))
      const across=unit(cross(up,direction))
      const normal=unit(vadd(cross(direction,across),vmul(across,rand(-1.15,1.15))))
      const half=vmul(unit(cross(normal,direction)),leafLength*breadth)
      const fold=vmul(normal,leafLength*rand(.051,.143))
      const color=vary(tint,shade*(.71+.33*t)*rand(.84,1.16))
      // Opposite shoots are optional refinement. The other two always
      // retain real leaf silhouettes, even at the lowest quality.
      const emit=()=>bladeLeaf(origin,tip,half,fold,color,kind===4?1:.57,kind)
      if(i>=2)lod(1,emit)
      else emit()
    }
  }
}
