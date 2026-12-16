import {estateIdentity} from './architecture.js'
// Work in metres measured from the back of the property towards its gate.
// A whole court is planned before a streaming cell takes ownership of anything.
import {key,stream} from './world-seed.js'

const Q=Math.PI/2,P=Math.PI
export function estateStyle(family){
  const r=stream(key(family,'plan')),design=estateIdentity(family)
  return {variant:r.pick([0,1,2]),storeys:design.storeys,
    species:r.pick(['plane','camphor','pagoda','poplar']),width:r(3.55,4.52),
    gate:design.gate,porterSide:design.porterSide,wall:design.wallStyle}
}
// Fit whole five-, seven-, nine- and eleven-bay buildings. Maximise usable
// frontage while preserving a passage between consecutive gable walls.
function fitFrontage(length){
  let best=[],most=0
  function choose(space,bays,total,maximum){
    if(total>most||total===most&&bays.length<best.length){best=bays;most=total}
    for(let n=maximum;n>=5;n-=2){
      const size=n*3.6+1.62
      if(size<=space)choose(space-size,[...bays,n],total+n,n)
    }
  }
  choose(length,[],0,11)
  return {sequence:best,linear:most*3.6}
}
export function buildEstate({w,d,place,id,family,plate}){
  const style=estateStyle(family)
  const r=stream(key(id,'principal lane'))
  const spine=w/2+r(-1,1)*Math.min(9,(w-58)*.14)
  const throat=style.width/2+.62,gateZ=d-8.25,end=gateZ-1.9
  let number=0
  function fence(tag,start,stop,z){
    const count=Math.ceil((stop-start)/7.4)
    for(let k=0;k<count;k++){
      const span=(stop-start)/count
      place(tag+k,'patchedWall',start+span*(k+.5),z,0,
        {width:span-.063,style:style.wall},[span/2-.03,.23])
    }
  }
  place('gate','estateGate',spine,gateZ,0,{variant:style.gate,plate})
  fence('left wall/',.85,spine-7.5,gateZ)
  fence('right wall/',spine+7.5,w-.85,gateZ)

  // A wing may be parallel or transverse to the spine. A common drying
  // court separates the rows. Secondary addresses do not depend on how
  // many decorations happened to fit in the preceding yard.
  const alleys=[]
  for(const hand of [-1,1]){
    const along=style.variant===1||style.variant===2&&hand>0
    const a=hand<0?.93:spine+throat,b=hand<0?spine-throat:w-.93
    const length=along?end-1:b-a,depth=along?b-a:end-1
    const point=(u,v)=>along?[a+v,1+u]:[a+u,1+v]
    const {sequence,linear}=fitFrontage(length)
    const rows=Math.max(1,Math.min(Math.floor(depth/13.65),Math.round(depth/16.87)))
    const pitch=depth/rows,slack=(length-linear)/sequence.length-1.62
    // Old housing has a deeper floor plate on wider plots. Account for the
    // entrance apron and spine when sizing the shared load-bearing walls.
    const required=.452*(b-a)*d*w/(linear*rows*(w-2*throat-1.86))
    const masonry=Math.min(11.94,pitch-4.5,Math.max(9.2,required+.12))
    for(let row=0;row<rows;row++){
      const tag='wing/'+hand+'/'+row
      const lane=stream(key(id,tag+'/setback'))
      const cross=(row+.5)*pitch+lane(-.24,.24)
      const facing=along?(hand<0?Q:-Q):(style.variant===0&&row%2?P:0)
      const order=lane()<.5?[...sequence].reverse():sequence
      let offset=0
      for(const [n,slots] of order.entries()){
        const code=tag+'/'+n,unit=stream(key(id,code+'/building'))
        const span=slots*3.6+1.62+slack
        const center=offset+span/2+unit(-.4,.4)*slack
        offset+=span
        const [x,z]=point(center,cross)
        const depth=masonry-unit(.02,.22)
        if(place(code,'house',x,z,facing,{slots,depth,num:number,levels:style.storeys},
          [slots*1.8+.63,depth/2+1.91]))number++
        const [u,v]=point(center,cross+(facing===P||facing===-Q?-1:1)*(pitch/2-.15))
        alleys.push({x:u,z:v,tag:code,angle:facing})
      }
    }
  }
  // The entrance is shared. Leave a straight walking route down the centre
  // and access to every stairwell. Groups relate to actual doors and trees.
  const reserve=(tag,type,x,z,angle,options)=>place('court/'+tag,type,x,z,angle,options)
  for(const hand of [-1,1]){
    const at=spine+hand*(throat+1.82)
    const entrance=hand<0?'notice':'bench'
    reserve('entry/'+hand,entrance,at,gateZ-2.47,-hand*Q)
    reserve('lamp/'+hand,'lamp',spine+hand*(throat-.21),gateZ-3.93,-hand*Q)
    reserve('planters/'+hand,'planters',spine+hand*4.1,gateZ+2.14,0)
  }
  // The deeper porch at the street end has room for a shared summer stall.
  const vendor=key(family,'summer')%3
  reserve('summer',vendor===0?'iceCart':'yardScene',spine-10.46,gateZ+2.51,0,{variant:vendor-1})
  reserve('guest bicycle','bicycle',spine+8.04,gateZ+2.21,.12)
  reserve('stoop','yardScene',spine+11.96,gateZ+2.29,0,{variant:0})
  // Small street-facing store rooms grew against the long entrance wall.
  for(const hand of [-1,1]){
    const rand=stream(key(id,'garages/'+hand))
    let step=0
    for(let x=spine+hand*19;x>5&&x<w-5;x+=hand*rand(9,13)){
      const type=rand()<.6?'brickStores':'bikeShed'
      reserve('annex/'+hand+'/'+step++,type,x,gateZ+2.77,0)
    }
  }
  const life=key(family,'domestic')%4
  let grouped=0
  for(const {x,z,tag,angle} of alleys){
    const draw=stream(key(id,tag+'/life'))
    const c=Math.cos(angle),s=Math.sin(angle)
    const at=(du,dv)=>[x+c*du+s*dv,z+c*dv-s*du]
    const side=draw()<.5?1:-1
    const options=draw.pick([['yardScene','washing','bicycle'],['washStand','washing','planters'],
      ['bikeShed','bicycle','bench'],['yardScene','bench','planters'],['brickStores','bicycle','yardScene']])
    if(!grouped)options[0]='yardScene'
    for(const [k,type] of options.entries()){
      const hand=k===1?-side:side
      const angle2=angle+(k===1?P:0)
      for(const dist of k===2?[10.3,8.4]:[6.35,8.13,4.65]){
        const [X,Z]=at(hand*dist,draw(-.62,.62))
        if(Math.abs(X-spine)<throat+1.23||Z>gateZ-2.27)continue
        const opts=type==='yardScene'?{variant:(life+grouped)%4}:{}
        if(reserve(tag+'/'+k,type,X,Z,angle2,opts)){
          if(type==='yardScene')grouped++
          break
        }
      }
    }
  }
  // Fit mature trees first along the gate axis, then in the wider gaps.
  // Reserve the crown horizontally. Small failures leave an open yard.
  for(const hand of [-1,1]){
    const draw=stream(key(id,'shade/'+hand))
    let n=0
    for(let z=draw(3,9);z<gateZ-5;z+=draw(8.3,13.1)){
      const tag=hand+'/'+n++,x=spine+hand*(throat+.06)
      for(const dz of [0,2.16,-2.16,4.1]){
        if(z+dz<2.6||z+dz>gateZ-4.3)continue
        if(place('shade/'+tag,'tree',x,z+dz,0,{species:style.species,height:draw(6.56,9.8),
          width:draw(.62,.79)},[2.06,2.06]))break
      }
    }
  }
  for(const {x,z,tag,angle} of alleys){
    const draw=stream(key(id,tag+'/tree'))
    for(const du of [6.1,-5.7,9,-9]){
      const X=x+Math.cos(angle)*du,Z=z-Math.sin(angle)*du
      if(Math.abs(X-spine)<throat+2.4)continue
      if(place(tag+'/tree','tree',X,Z,0,{species:draw.pick([style.species,'camphor','poplar']),
        height:draw(5.3,7.3),width:draw(.53,.7)},[2,2]))break
    }
  }
  // Shade the approach on one side, keeping the clear opening and the
  // chess corner free. The tree pit is outside the entrance wall.
  const shade=key(family,'gate shade')%4
  if(shade){
    const draw=stream(key(id,'gate tree'))
    // Side signs must be readable from the designated approach.
    const hand=style.gate===2?-style.porterSide:shade===2?-1:1
    const u=spine+hand*draw(3.48,4.75)
    place('gate tree','tree',u,gateZ+draw(4.35,4.98),0,
      {height:draw(6.6,8.45),width:draw(.68,.8),species:style.species},[1.3,1.35])
  }
  // Small groups gather along the walls, with a continuous path through
  // the middle. Keep this pass last so a new pot cannot displace a tree.
  for(const hand of [-1,1]){
    const draw=stream(key(id,'doorsteps/'+hand))
    let n=0
    for(let z=draw(4,8);z<gateZ-5;z+=draw(5.2,9.7)){
      const tag='stoop/'+hand+'/'+n++
      const type=draw.pick(['bicycle','planters','bench','planters','bicycle','lamp'])
      const x=spine+hand*(throat-.41)
      for(const dz of [0,.8,1.7,-1.4]){
        if(z+dz<2.5||z+dz>gateZ-4.6)continue
        if(reserve(tag,type,x,z+dz,-hand*Q+draw(-.08,.08)))break
      }
    }
  }
  return {spine,gateZ,width:style.width,number,variant:style.variant}
}
