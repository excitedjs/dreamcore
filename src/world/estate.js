import {estateIdentity} from './architecture.js'
// Work in metres measured from the back of the property towards its gate.
// A whole court is planned before a streaming cell takes ownership of anything.
import {key,stream} from './world-seed.js'

const Q=Math.PI/2,P=Math.PI
export function estateStyle(family){
  const r=stream(key(family,'plan')),design=estateIdentity(family)
  return {variant:r.pick([0,1,2,3,4]),storeys:design.storeys,
    species:r.pick(['plane','camphor','pagoda','poplar']),width:r(3.55,4.52),
    gate:design.gate,porterSide:design.porterSide,wall:design.wallStyle}
}
// Fit whole five-, seven-, nine- and eleven-bay buildings. Allow organic per-row
// variety instead of cloning the exact same max-packed sequence on every row.
function fitFrontage(length,draw=null,preferVaried=false){
  const candidates=[]
  function choose(space,bays,total,maximum){
    if(bays.length)candidates.push({sequence:bays,linear:total*3.6})
    for(let n=maximum;n>=5;n-=2){
      const size=n*3.6+1.62
      if(size<=space)choose(space-size,[...bays,n],total+n,n)
    }
  }
  choose(length,[],0,11)
  if(!candidates.length)return {sequence:[],linear:0}
  candidates.sort((a,b)=>b.linear-a.linear||a.sequence.length-b.sequence.length)
  if(!draw||!preferVaried)return candidates[0]
  const bestLin=candidates[0].linear
  const minFrac=preferVaried===2?.78:.71
  const pool=candidates.filter(c=>c.linear>=bestLin*minFrac).slice(0,6)
  return pool[Math.floor(draw(0,pool.length))]
}
export function buildEstate({w,d,place,id,family,plate}){
  const style=estateStyle(family)
  const r=stream(key(id,'principal lane'))
  const spine=w/2+r(-1,1)*Math.min(11,(w-54)*.18)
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

  // Five distinct 1980s-1990s county-town residential compound morphologies:
  // 0: Staggered Echelon (错列式 — alternating row shifts, mixed bays, phased heights)
  // 1: L-Wing & Pocket Courtyard (围合小院式 — perpendicular wing + shaded inner garden pocket)
  // 2: Mixed-Axis Split (纵横混排式 — left/right wings perpendicular with staggered gables)
  // 3: Bungalow Front + Walk-up Rear (前瓦房后楼房老家属院 — pitched old-lane front row)
  // 4: Double-Longitudinal Staggered (双纵错位大院 — parallel wings with offset bays & corner yard)
  const alleys=[],pockets=[]
  let droppedPocket=false
  for(const hand of [-1,1]){
    const along=
      style.variant===1?hand<0:
      style.variant===2?hand>0:
      style.variant===4?true:false
    const a=hand<0?.93:spine+throat,b=hand<0?spine-throat:w-.93
    const length=along?end-1:b-a,depth=along?b-a:end-1
    const point=(u,v)=>along?[a+v,1+u]:[a+u,1+v]
    const baseFit=fitFrontage(length)
    const rows=Math.max(1,Math.min(Math.floor(depth/13.65),Math.round(depth/16.87)))
    const pitch=depth/rows
    // Account for courtyard pocket / bungalow front & stagger slack so compound coverage stays in 0.40..0.54.
    const required=.52*(b-a)*d*w/(Math.max(18,baseFit.linear)*rows*(w-2*throat-1.86))
    const masonry=Math.min(11.95,pitch-4.2,Math.max(9.8,required+.5))
    const maxCrossShift=Math.min(1.35,Math.max(.22,(pitch-masonry-4.38)*.45))
    // On variant 1 (or large 4+ row estates), turn one interior slot into a shaded courtyard pocket
    // whenever there are enough buildings that coverage stays cleanly above 0.38.
    const wantPocket=!droppedPocket&&baseFit.sequence.length>=1&&
      ((rows>=4&&w*d>=6000)||(rows>=3&&baseFit.sequence.length>=2))&&
      (style.variant===1&&hand>0||rows>=4&&r()<.45)
    const pocketRow=wantPocket?Math.max(1,Math.min(rows-2,Math.floor(rows/2))):-1

    for(let row=0;row<rows;row++){
      const tag='wing/'+hand+'/'+row
      const lane=stream(key(id,tag+'/setback'))
      // Genuine row-to-row setback rhythm (±0.6..1.55 m) instead of laser-aligned ±0.24 m!
      const cross=(row+.5)*pitch+lane(-maxCrossShift,maxCrossShift)
      const facing=along?(hand<0?Q:-Q):(style.variant===0&&row%2?P:0)

      // Variant 3 front row on one wing: mix authentic 1-2 storey pitched-roof bungalows + service stores!
      if(style.variant===3&&hand<0&&!along&&rows>=4&&row===rows-1&&length>=20){
        const cnt=Math.max(2,Math.min(4,Math.floor(length/7.4)))
        const step=length/cnt
        for(let k=0;k<cnt;k++){
          const bd=stream(key(id,tag+'/bungalow/'+k))
          const bw=Math.min(8.8,step-bd(.35,.75))
          const bu=(k+.5)*step+bd(-.25,.25)
          const bv=cross-3.3+bd(-.35,.35)
          const [bx,bz]=point(bu,bv)
          place(tag+'/old/'+k,'oldLaneHouse',bx,bz,P,
            {width:bw,style:bd.pick([0,1,2,3])},[bw/2,3.18,4.27])
          // Twin rear pitched cottage or brick store forming a real 1980s front lane courtyard!
          const [rx,rz]=point(bu+bd(-.3,.3),cross+3.1+bd(-.25,.25))
          if(!place(tag+'/old2/'+k,'oldLaneHouse',rx,rz,0,
            {width:Math.min(7.8,bw-.4),style:bd.pick([0,1,2,3])},[Math.min(7.8,bw-.4)/2,3.18,4.27])){
            place(tag+'/store/'+k,'brickStores',rx,rz,0)
          }
        }
        pockets.push({x:point(length*.5,cross)[0],z:point(length*.5,cross)[1],tag})
        continue
      }

      // Alternate full-span anchor rows with shorter zigzag rows + nook annex/trees so coverage stays >= 0.39!
      const shortenRow=rows>=2&&length>=25&&((row+(hand>0?1:0))%2===1)
      const {sequence,linear}=fitFrontage(length,lane,shortenRow?(rows>=3?true:2):false)
      const totalSlack=Math.max(0,length-linear-sequence.length*1.62)
      const slack=totalSlack/Math.max(1,sequence.length)
      const order=lane()<.5?[...sequence].reverse():sequence
      // Strong alternating zigzag bias (push even rows toward one edge, odd rows toward opposite edge!)
      const zigSign=((row+(hand>0?1:0))%2===0?-1:1)
      let offset=0
      for(const [n,slots] of order.entries()){
        const code=tag+'/'+n,unit=stream(key(id,code+'/building'))
        const span=slots*3.6+1.62+slack
        // Push strongly toward zigSign edge whenever there is >= 2 m slack (creates 4–8 m visual stagger!).
        const push=slack>2.2?zigSign*unit(.30,.46):zigSign*unit(.14,.32)
        const center=offset+span/2+push*slack
        const nookStart=zigSign>0?offset+1.8:offset+span-1.8
        offset+=span
        const [x,z]=point(center,cross)
        // Courtyard pocket dropout: replace one interior slab with a shaded community court!
        if(row===pocketRow&&n===0&&!droppedPocket){
          droppedPocket=true
          pockets.push({x,z,tag:code})
          place(code+'/court/store','brickStores',x+(along?0:-3.6),z+(along?-3.6:0),facing)
          place(code+'/court/shed','bikeShed',x+(along?3.8:-3.6),z+(along?-3.6:4.2),facing)
          place(code+'/court/play',unit()<.55?'pingPongTable':'yardScene',x+(along?0:2.8),z+(along?2.8:0),facing,{variant:0})
          place(code+'/court/bench','bench',x+(along?2.2:-1.2),z+(along?-1.2:3.2),facing)
          for(const [tk,dx,dz] of [[0,-3.6,3.2],[1,3.8,-2.8]]){
            place(code+'/court/tree/'+tk,'tree',x+dx,z+dz,0,
              {species:unit.pick(['camphor','plane','pagoda']),height:unit(6.8,9.2),width:unit(.68,.84)},[2.2,2.2])
          }
          continue
        }
        // Strong phased 1980s-90s construction height variation (65% step ±1 storey around family base).
        // Keep building #0 at exact style.storeys so every estate anchors its programme.
        let levels=style.storeys
        if(number>0){
          const ph=unit()
          const delta=ph<.36?-1:ph<.68?1:0
          levels=Math.max(3,Math.min(6,style.storeys+delta))
        }
        const bDepth=Math.max(9.35,Math.min(11.8,pitch-4.35,masonry+unit(-.15,.28)))
        // Try staggered position first; fall back to nominal row line if a neighbouring wing got too close.
        const fp=[slots*1.8+.63,bDepth/2+1.91]
        if(place(code,'house',x,z,facing,{slots,depth:bDepth,num:number,levels},fp)){
          number++
          // Fill the open zigzag nook beside a shorter slab with a pitched annex/shed + mature shade tree!
          if(slack>=3.8){
            const [nx,nz]=point(nookStart+zigSign*2.2,cross+unit(-.8,.8))
            const nw=Math.min(7.6,Math.max(5.8,slack-1.2))
            if(slack<5.6||!place(code+'/nook/old','oldLaneHouse',nx,nz,facing,{width:nw,style:unit.pick([0,1,2,3])},[nw/2,3.18,4.27])){
              if(!place(code+'/nook/shed','brickStores',nx,nz,facing+(unit()<.5?Q:0))){
                place(code+'/nook/bike','bikeShed',nx,nz,facing+Q)
              }
            }
            const [tx,tz]=point(nookStart+zigSign*2.0,cross+(zigSign>0?4.0:-4.0))
            place(code+'/nook/tree','tree',tx,tz,0,
              {species:unit.pick(['camphor','plane','pagoda']),height:unit(6.6,9.0),width:unit(.64,.82)},[2.1,2.1])
          }
        }else{
          const [fx,fz]=point(center,(row+.5)*pitch)
          if(place(code,'house',fx,fz,facing,{slots,depth:bDepth,num:number,levels},fp))number++
        }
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
