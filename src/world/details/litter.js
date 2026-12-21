import {at,local,lod,groundContact,M,FX,TAU,unit,cross,vsub,smoothQuad,triangle,vary,pick,seeded,rand} from '../geometry.js'
import {footingMask} from '../footpath.js'
import {shopLayout} from '../districts/highstreet.js'
import {treeSeed} from '../vegetation/stand.js'
import {discardedBottle} from './discarded-bottle.js'
import {discardedPacket} from './discarded-packet.js'

// The resilient filter retains its volume. A local dent and a twist in
// the paper record where the shoe pressed it against the ground. In mm.
export function cigaretteEnd(){
  const side=pick([-1,1]),skid=side*rand(3.6,6.6)
  const start=rand(-17.8,-13.4),end=rand(9.8,15.4)
  const tip=vary(pick([0xac774a,0xa56f42,0xb58252,0xb9ab94]),rand(.88,1.04))
  const pinch=rand(.29,.53),dent=rand(1.78,2.98),thick=rand(6.24,7.19)
  const slant=side*rand(.37,.91),offset=rand(0,TAU)
  const count=18,sides=16
  const stations=Array.from({length:count+1},(_,k)=>{
    const t=k/count,fold=Math.exp(-(((t-pinch)/.133)**2))
    const bend=(t-pinch)*9
    const axis=skid*(.5+.5*Math.tanh(bend*.68)-.135*Math.sin(t*Math.PI))
    const lip=t**8
    const h=thick-dent*fold-3.3*lip-.73*t
    const w=4.04+.25*dent*fold+.48*lip
    const ring=Array.from({length:sides},(_,j)=>{
      const a=(j/sides-.25)*TAU,b=Math.cos(a),l=(1+Math.sin(a))*.5
      const ripple=Math.sin(a*4+offset+8*t)*(.055+.24*fold+.39*lip)
      const x=start+(end-start)*t+b*slant+rand(-.12,.12)+
        (k===count?rand(-.92,.91):k===0?rand(-.28,.28):0)
      const groove=fold*Math.exp(-(((b-.12*side)/.34)**2))
      const y=Math.max(0,(h+ripple-.75*groove)*l-.106)
      const z=axis+(w+ripple)*b
      return [x*.001,y*.001,z*.001]
    })
    return {ring,centre:[(start+(end-start)*t)*.001,h*.00046,axis*.001]}
  })
  // Central differences use the same neighbouring rings on either side
  // of each seam. The paper fibres have a continuous coordinate along them.
  const normals=stations.map(({ring},i)=>ring.map((_,j)=>{
    const along=vsub(stations[Math.min(i+1,count)].ring[j],stations[Math.max(i-1,0)].ring[j])
    const around=vsub(ring[(j+1)%sides],ring[(j+sides-1)%sides])
    return unit(cross(along,around))
  }))
  for(let i=0;i<count;i++)for(let j=0;j<sides;j++){
    const a=stations[i],b=stations[i+1],k=(j+1)%sides
    const pts=[a.ring[j],b.ring[j],b.ring[k],a.ring[k]]
    const n=[normals[i][j],normals[i+1][j],normals[i+1][k],normals[i][k]]
    smoothQuad(pts,n,tip,M.plain,FX.stub,[i/count,(j+1)/sides,(i+1)/count,j/sides])
    if(!i)triangle(a.centre,a.ring[j],a.ring[k],0xad9066)
    if(i===count-1)triangle(b.centre,b.ring[k],b.ring[j],vary(0x4a443c))
  }
  // Pressed-out flakes of ash follow the same short scuff, fading to grit.
  const n=pick([4,5,7])
  for(let i=0;i<n;i++){
    const t=(i+rand(.09,.91))/n,x=end+2.72+t*8.13,z=skid+side*t*3.5+rand(-3.6,3.6)
    const r=rand(.74,1.86)*(1-.52*t),ash=pick([0x38342f,0x565149,0x777268,0x484038])
    const peak=[x*.001,r*.00052,z*.001]
    const rim=[[1,.17],[-.14,-.84],[-.93,.27],[.08,.68]].map(([u,v])=>[(x+r*u)*.001,0,(z+r*v)*.001])
    for(let j=0;j<4;j++)triangle(peak,rim[j],rim[(j+1)%4],vary(ash))
  }
}

const models={butt:[.028,.017,cigaretteEnd],bottle:[.118,.038,discardedBottle],packet:[.1,.068,discardedPacket]}

// Site and model have independent streams. Each site is attached to a
// real fixture, shop or gutter, even after the district has been rotated.
export function scatterLitter({seed,height,context,kerbs=[],yard=false,occupied=[],seatOnSurface=false}){
  const [ox,,oz]=at(0,0,0),[ax,,az]=at(1,0,0),c=ax-ox,s=oz-az
  const clear=footingMask(context.filter(o=>o.type!=='highStreet'&&o.type!=='busStop'))
  const placed=[]
  function drop(x,z,yaw,kind){
    const [w,d,draw]=models[kind],radius=Math.hypot(w,d)
    const [wx,,wz]=at(x,0,z)
    if(!clear(wx,wz)||occupied.some(([a,b,r])=>(x-a)**2+(z-b)**2<(r+radius)**2))return false
    if(placed.some(p=>(p.x-x)**2+(p.z-z)**2<(p.radius+radius+.024)**2))return false
    // Reject open joints, abrupt steps and deep water. Check the axis and
    // both sides, including the heel of each glass bottle.
    const C=Math.cos(yaw),S=Math.sin(yaw)
    let low=Infinity,high=-Infinity
    for(const u of [-w,-w*.5,0,w*.5,w])for(const v of [-d,0,d]){
      const h=height(x+C*u+S*v,z-S*u+C*v)
      if(h==null||h<-.009)return false
      low=Math.min(low,h);high=Math.max(high,h)
    }
    if(high-low>(kind==='butt'?.0009:.0028))return false
    const limits=kind==='bottle'?[-.089,.018,.037]:kind==='packet'?[-.039,.032,.051]:[-.011,.011,.0057]
    // A broken-off corner or a wide joint can leave the entire contact
    // line suspended even if the nominal block height is level.
    let support=-Infinity
    for(let j=0;j<=12;j++){
      const t=limits[0]+(limits[1]-limits[0])*j/12
      const h=height(x+C*t,z-S*t,true)
      if(h!=null)support=Math.max(support,h)
    }
    if(Math.abs(high-support)>.0027)return false
    // On generated lots seat the underside on the actual contact line.
    // Keep authored placements in sync with their baked contact map.
    const y=seatOnSurface?support-.00008:high+.00024
    placed.push({kind,x,z,y,yaw,radius})
    const key=seed^Math.imul(Math.round(x*1000),73856093)^Math.imul(Math.round(z*1000),19349663)
    local(x,y,z,yaw,()=>{
      groundContact(...limits)
      seeded(key,()=>kind==='butt'?lod(1,draw):draw())
    })
    return true
  }
  for(const item of context){
    const {x,z,yaw=0,type}=item
    if(yard?!['bench','iceCart','shop'].includes(type):!['highStreet','busStop','marketStall','marketTent'].includes(type))continue
    const key=item.seed??treeSeed(x,z)
    seeded(key^seed^0x5db41a,()=>{
      const a=yaw-Math.atan2(s,c),C=Math.cos(a),S=Math.sin(a)
      const X=c*(x-ox)-s*(z-oz),Z=s*(x-ox)+c*(z-oz)
      function near(kind,u,v,rx,rz){
        for(let k=0;k<6;k++){
          const l=u+rand(-rx,rx),h=v+rand(-rz,rz)
          if(drop(X+C*l+S*h,Z-S*l+C*h,a+rand(0,TAU),kind))break
        }
      }
      function butts(u,v,n){
        for(let i=0;i<n;i++)near('butt',u,v,.27,.17)
      }
      const side=pick([-1,1])
      if(type==='highStreet'){
        const {centre}=seeded(key,()=>shopLayout(item))
        if(rand()<.51||item.style===5)butts(centre+side*.69,rand(4.14,5.28),pick([1,2,2,3]))
        if(rand()<.22||item.style===5)near('packet',-side*((item.width??10)*.5-1.02),5.58,.47,.237)
      }else if(type==='busStop'){
        butts(side*1.05,.16,4)
        near('packet',-side*2.13,-.29,.19,.21)
        near('bottle',side*1.97,-.27,.194,.217)
      }else if(type==='bench'){
        if(rand()<.57)butts(side*.95,.81,2)
        if(rand()<.34)near('bottle',side*1.56,.14,.16,.32)
      }else if(type==='iceCart'||type==='shop'){
        near('packet',side*(type==='shop'?3.46:1.12),type==='shop'?5.86:1.43,.42,.23)
      }else if(rand()<.37){
        near(rand()<.8?'packet':'bottle',side*1.32,2.04,.61,.34)
      }
    })
  }
  // Small eddies beside inlets catch light packets. Heavier bottles lie
  // roughly parallel to the curb, clear of the grating and its rubble.
  for(const [x,z,side] of kerbs)seeded(seed^Math.imul(Math.round(x*100),33191)^Math.round(z*100),()=>{
    const chance=rand()
    if(chance>.28&&chance<.69)return
    const kind=chance>.28?'bottle':'packet'
    for(let n=0;n<9;n++){
      const a=x+pick([-1,1])*rand(.38,1.21),b=z+side*rand(.246,.418)
      const yaw=kind==='packet'?rand(0,TAU):pick([0,Math.PI])+rand(-.31,.31)
      if(drop(a,b,yaw,kind))break
    }
  })
  return placed
}
