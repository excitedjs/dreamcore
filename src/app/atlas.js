import {shoreDistance} from '../world/districts/lakeshore.js'
import {journeys} from '../world/journeys.js'
import {survey} from '../world/region.js'
import {blockSize,compass} from '../world/town.js'
import {riverProfile} from '../world/districts/river-belt.js'
import {world as v3World} from '../world/v3/seed.js'
import {createSurvey as createV3Survey,countyPlan} from '../world/v3/county.js'
import {channelAxisV,valleyAxisV,gapSaddleU,departureU,basinProfileAt,floodplainStream} from '../world/v3/watershed.js'
import {streetV,crossStation} from '../world/v3/alignment.js'
import {passStation,PASS_REACH} from '../world/v3/pass.js'
import {siteU,SITE_U_REACH,AXIS_REACH} from '../world/v3/sites.js'
import {settlementRank,nextCounty,passOpen} from '../world/v3/settlements.js'
import {heightAt} from '../world/v3/terrain.js'
import {finishedGroundAt,roadAt,SHELF_V} from '../world/v3/roads.js'
import {compoundsInBounds,padContains,villagePlotsInBounds} from '../world/v3/zoning.js'
import {townPlan} from '../world/v3/plan.js'
import {buildCompoundSpec} from '../world/v3/programs/spec.js'
import {ecologyInBounds} from '../world/v3/ecology.js'
import {toQ,fromQ,floorDiv} from '../world/v3/frame.js'
import {TILE_TICKS} from '../world/v3/limits.js'

const colours={flats:'#c2a078',corner:'#ac7056',shops:'#b17e61',cottages:'#c5ac83',
  market:'#ca8562',village:'#b3ac7e',river:'#aebc90'}
const types={center:'老城',street:'商街',estate:'院门',lane:'楼间',chess:'街坊',market:'早市',bridge:'河桥',lake:'湖湾',village:'乡村',
  fields:'稻田',pass:'山口',next:'下一城',prev:'上一城',school:'学校',factory:'工厂',hospital:'医院',cinema:'影院'}
// Include curved street/lot margins in addition to the maximum river drift.
const TOWN_MIN_V=-AXIS_REACH-214, TOWN_MAX_V=AXIS_REACH+354
const v3MapColours={estate:'#b9a58e',hamlet:'#b8af94',commerce:'#b7785e',market:'#be795d',
  civicShop:'#b37d65',factory:'#98887d',park:'#8daa76',school:'#d8c58e',
  hospital:'#e3d8c1',cinema:'#ad7766'}

// Shared by the regional and local maps, so a shop keeps the same visual
// meaning across scales. Quiet homes and sheds recede from retail frontages.
export function v3MapFill(item){
  if(item.kind==='infill'){
    if(item.use==='shop')return '#b87d62'
    if(item.use==='home'||item.type==='house')return '#b9ab97'
    return '#a9a08e'
  }
  return v3MapColours[item.kind]??null
}

function clearOfPads(compounds,u,v,margin=1.2){
  return compounds.every(c=>!padContains(c,u,v,margin))
}

function passEnds(root,k,j){
  const lower=departureU(root,k,j),upper=gapSaddleU(root,k,j)
  return [streetV(root,j,lower,SHELF_V),streetV(root,j+1,upper,SHELF_V)]
}

function crossAlignment(root,j,cross){
  const u=cross.u,endU=cross.bridge?u:(cross.endU??u)
  const v0=streetV(root,j,u,cross.from),v1=streetV(root,j,endU,cross.to)
  const vLo=v0+(cross.from===SHELF_V?4.2:2.6)+1.8
  const vHi=v1-(cross.to===SHELF_V?4.2:2.6)-1.8
  return {u,endU,v0,v1,vLo,vHi}
}

function crossU(alignment,v){
  if(v<=alignment.vLo)return alignment.u
  if(v>=alignment.vHi)return alignment.endU
  return crossStation(alignment,v).u
}

// Intersect the entrance-facing ray with a continuous road centreline.
// Sample short intervals before bisection to allow for local road bends.
function rayIntersections(gu,gv,fu,fv,fn,inside){
  const hits=[]
  const at=t=>fn(gu+fu*t,gv+fv*t)
  let ta=0,fa=at(0)
  for(let tb=2;tb<=24;tb+=2){
    const fb=at(tb)
    if(fa===0||fb===0||fa*fb<0){
      let lo=ta,hi=tb,flo=fa
      if(fa===0)hi=lo
      else if(fb===0)lo=hi
      else for(let i=0;i<16;i++){
        const mid=(lo+hi)/2,fm=at(mid)
        if(flo*fm<=0)hi=mid
        else{lo=mid;flo=fm}
      }
      const distance=(lo+hi)/2,u=gu+fu*distance,v=gv+fv*distance
      if(inside(u,v)&&!hits.some(h=>Math.abs(h.distance-distance)<.02))hits.push({u,v,distance})
    }
    ta=tb;fa=fb
  }
  return hits
}

// Optional destinations are actual home-county compounds, approached from
// their facing side on the nearest planned street center. Do not invent a
// landmark when its entrance has no clear adjacent road.
export function v3FacilityStops(atlas,compounds=compoundsInBounds(atlas.root,-350,210,TOWN_MIN_V,TOWN_MAX_V)){
  const {root,home,makeStop}=atlas, plan=townPlan(root,0,0)
  const kinds=[['school','学校'],['estate','住宅区'],['factory','工厂'],['market','集市'],['hospital','医院'],['cinema','影院']]
  const homeU=siteU(root,0,0)
  const eligible=compounds.filter(c=>c.countyName===home.name&&(!c.node?.id||c.node.id.startsWith(home.node.id+'/'))&&
    c.su>=homeU-350&&c.su<=homeU+210&&c.sv>=TOWN_MIN_V&&c.sv<=TOWN_MAX_V)
  const out=[]
  for(const [kind,label] of kinds){
    const candidates=[]
    for(const c of eligible){
      if(c.kind!==kind||(c.court&&!c.court.gate))continue
      const fu=c.faceU??0,fv=c.faceV??1
      const gu=c.su+fu*c.d/2, gv=c.sv+fv*c.d/2
      for(const street of plan.streets){
        const hits=rayIntersections(gu,gv,fu,fv,
          (u,v)=>v-streetV(root,0,u,street.v),u=>u>=street.lo&&u<=street.hi)
        for(const hit of hits)candidates.push({c,...hit})
      }
      for(const cross of plan.crossings){
        if(cross.bridge)continue
        const alignment=crossAlignment(root,0,cross)
        const hits=rayIntersections(gu,gv,fu,fv,
          (u,v)=>u-crossU(alignment,v),(u,v)=>v>=alignment.v0&&v<=alignment.v1)
        for(const hit of hits)candidates.push({c,...hit})
      }
    }
    // Prefer a campus with a sports ground or a shared residential court
    // over a compact frontage. Break ties by proximity to the town centre.
    const rank=({c,u,v,distance})=>(c.large||c.court?0:1000)+Math.hypot(u-home.seatU,v-home.seatV)+distance
    candidates.sort((a,b)=>rank(a)-rank(b)||a.c.su-b.c.su||a.c.sv-b.c.sv)
    for(const candidate of candidates){
      const {c}=candidate,fu=c.faceU??0,fv=c.faceV??1
      const gu=c.su+fu*c.d/2,gv=c.sv+fv*c.d/2
      let {u,v,distance}=candidate, road=roadAt(root,u,v)
      // The streamed junction rails may shift a rounded portal slightly from
      // its plan approximation; search along the entrance ray for the road.
      if(road.dist>.25){
        for(let step=-12;step<=12;step++){
          const t=candidate.distance+step*.25
          if(t<0||t>24)continue
          const probeU=gu+fu*t,probeV=gv+fv*t,probe=roadAt(root,probeU,probeV)
          if(probe.dist<road.dist){u=probeU;v=probeV;distance=t;road=probe}
        }
      }
      const ground=finishedGroundAt(root,u,v)
      if(road.kind==='none'||road.kind==='bridge'||road.dist>.25||!ground.passable||!clearOfPads(compounds,u,v))continue
      // A nearer road on the far side of another parcel is not an entrance.
      let approach=true
      for(let d=1;d<distance-.5;d+=1){
        const pu=u-fu*d,pv=v-fv*d
        if(!clearOfPads(compounds,pu,pv,.35)||!finishedGroundAt(root,pu,pv).passable){approach=false;break}
      }
      if(!approach)continue
      const eco=ecologyInBounds(root,u-4,u+4,v-4,v+4,compounds,{needShrubs:false})
      if(eco.trees.some(t=>Math.hypot(u-t.u,v-t.v)<1.2)||eco.rocks.some(r=>Math.hypot(u-r.u,v-r.v)<r.size+1.2))continue
      const spec=c.node?.id?buildCompoundSpec(c):null
      const typeName=kind==='school'?'小学':kind==='estate'?'住宅区':kind==='factory'?'纺织厂':
        kind==='market'?'菜场':kind==='hospital'?(spec?.large?'人民医院':'卫生院'):
        kind==='cinema'?(spec?.palace?'文化宫':'电影院'):label
      const stop=makeStop(kind,spec?.displayName??home.name+label,u,v,c.su,c.sv)
      stop.typeName=typeName
      stop.compoundId=c.id
      out.push(stop)
      break
    }
  }
  return out
}

// Pure framing & stop planner for v3 regional atlas (shared by drawV3Atlas and Phase 4 tests).
// Dynamically re-centers viewport whenever the player travels outside the default home-to-next box (e.g. bridge / prev)!
export function v3AtlasFrame(seed,a,b,wx=0,wz=0,W=1080,H=550){
  const root=v3World(seed)
  const v3=createV3Survey(seed,root)
  const {frame,home}=v3
  const nextK=nextCounty(root,0,0,1),prevK=nextCounty(root,0,0,-1)
  const next=countyPlan(root,nextK,0), prev=countyPlan(root,prevK,0)
  const [curUQ,curVQ]=frame.pointToSurvey(a*TILE_TICKS+toQ(wx),b*TILE_TICKS+toQ(wz))
  const curU=fromQ(curUQ), curV=fromQ(curVQ)

  const initialLeft=Math.min(home.seatU-340,siteU(root,0,0)-370)
  const spanU=Math.max(1500,(next.seatU-home.seatU)+680,siteU(root,nextK,0)+230-initialLeft,
    (Math.abs(next.seatV-home.seatV)+300)*W/H)
  const scale=W/spanU
  const spanV=H/scale
  const minTop=Math.max(home.seatV,next.seatV)+150-spanV
  const maxTop=Math.min(home.seatV,next.seatV)-150
  let leftU=initialLeft, topV=Math.max(minTop,Math.min(maxTop,home.seatV-spanV*0.5))
  if(curU<leftU+160||curU>leftU+spanU-160)leftU=curU-spanU*0.5
  if(curV<topV+120||curV>topV+spanV-120)topV=curV-spanV*0.5
  const X=u=>scale*(u-leftU), Y=v=>scale*(v-topV)

  const makeStop=(code,label,u,v,lookU,lookV)=>{
    const [dxQ,dzQ]=frame.pointToDisplay(toQ(u),toQ(v))
    const ti=floorDiv(dxQ,TILE_TICKS), tj=floorDiv(dzQ,TILE_TICKS)
    const sa=ti+(dxQ-ti*TILE_TICKS>=TILE_TICKS/2?1:0)
    const sb=tj+(dzQ-tj*TILE_TICKS>=TILE_TICKS/2?1:0)
    const lx=fromQ(dxQ-sa*TILE_TICKS), lz=fromQ(dzQ-sb*TILE_TICKS)
    const [ldx,ldz]=frame.vecToDisplay(lookU-u,lookV-v)
    return {code,label,u,v,a:sa,b:sb,x:lx,z:lz,yaw:Math.atan2(-ldx,-ldz),pitch:-0.04}
  }
  const us0=gapSaddleU(root,0,0)
  // The lower mouth and far-bank bridge have independent trunk anchors.
  const [v0,v1]=passEnds(root,0,0)
  const passV=(v0+v1)*0.5
  const brV=valleyAxisV(root,1,us0)
  const passU=passStation(root,0,0,passV).u
  const bridgeV=brV-34, bridgeU=passStation(root,0,0,bridgeV).u
  const prof0=basinProfileAt(root,0,0,home.seatU)
  const lakeViewV=streetV(root,0,prof0.lakeU,SHELF_V)
  const seatV=streetV(root,0,home.seatU,SHELF_V)
  const nextV=streetV(root,0,next.seatU,SHELF_V)
  const prevV=streetV(root,0,prev.seatU,SHELF_V)
  const streetLook=u=>streetV(root,0,u,SHELF_V)
  const stops=[
    makeStop('center',home.name+'十字街',home.seatU,seatV,home.seatU+22,streetLook(home.seatU+22)),
    makeStop('lake',home.name+'湖畔路',prof0.lakeU,lakeViewV,prof0.lakeU+22,streetLook(prof0.lakeU+22)),
    makeStop('pass',home.name+'山口公路',passU,passV,passStation(root,0,0,passV+24).u,passV+24),
    makeStop('bridge',home.name+'南河大桥',bridgeU,bridgeV,passStation(root,0,0,bridgeV+24).u,bridgeV+24),
    makeStop('next',next.name+'县城',next.seatU,nextV,next.seatU-22,streetLook(next.seatU-22)),
    makeStop('prev',prev.name+'县城',prev.seatU,prevV,prev.seatU+22,streetLook(prev.seatU+22)),
  ]
  return {root,v3,frame,home,next,prev,curU,curV,spanU,spanV,scale,leftU,topV,X,Y,makeStop,stops}
}

// Draw only the submerged portions, including when a surveyed tributary
// passes through a dry patch. Nearby samples keep it continuous at map scale.
function paintFloodplainStream(ctx,root,points,scale,X,Y,W,H){
  if(!points||points.length<2)return
  let previous=null
  ctx.strokeStyle='#5c9393';ctx.lineCap='round'
  for(let segment=1;segment<points.length;segment++){
    const a=points[segment-1],b=points[segment]
    const n=Math.max(1,Math.ceil(Math.hypot(b.u-a.u,b.v-a.v)/2))
    for(let i=segment===1?0:1;i<=n;i++){
      const t=i/n,u=a.u+(b.u-a.u)*t,v=a.v+(b.v-a.v)*t
      const x=X(u),y=Y(v),halfW=Math.max(0,a.halfW+(b.halfW-a.halfW)*t)
      const wet=x>=-8&&x<=W+8&&y>=-8&&y<=H+8&&heightAt(root,u,v).wet
      if(wet&&previous&&heightAt(root,(previous.u+u)/2,(previous.v+v)/2).wet){
        ctx.lineWidth=Math.max(1,(previous.halfW+halfW)*scale)
        ctx.beginPath();ctx.moveTo(previous.x,previous.y);ctx.lineTo(x,y);ctx.stroke()
      }
      previous=wet?{u,v,x,y,halfW}:null
    }
  }
}

// Certified v3 topographic regional atlas & dry-ground travel planner (Phase 2..4).
function drawV3Atlas(canvas,container,stream,walker,travel){
  canvas._atlasCleanup?.()
  const {seed,a,b}=stream
  const ctx=canvas.getContext('2d',{willReadFrequently:true}), W=canvas.width, H=canvas.height
  const atlas=v3AtlasFrame(seed,a,b,walker.x,walker.z,W,H)
  const {root,home,next,prev,curU,curV,spanU,spanV,scale,leftU,topV,X,Y,makeStop,stops}=atlas
  const allStops=[...stops]

  // Rasterize real v3 terrain elevation & water contours cleanly on an 8px grid.
  const stepPx=8
  for(let py=0;py<H;py+=stepPx){
    const v=topV+(py+stepPx*0.5)/scale
    for(let px=0;px<W;px+=stepPx){
      const u=leftU+(px+stepPx*0.5)/scale
      const h=heightAt(root,u,v)
      if(h.wet)ctx.fillStyle='#5c9393'
      else if(h.bedY>22)ctx.fillStyle='#8c967a'
      else if(h.bedY>12)ctx.fillStyle='#9ea882'
      else if(h.bedY>6)ctx.fillStyle='#b3bc8e'
      else ctx.fillStyle='#c4c393'
      ctx.fillRect(px,py,stepPx+1,stepPx+1)
    }
  }

  const reachU=SITE_U_REACH+550
  const k0=floorDiv(Math.floor(leftU-reachU),1152), k1=floorDiv(Math.floor(leftU+spanU+reachU),1152)
  const reachV=Math.max(AXIS_REACH+360,TOWN_MAX_V,-TOWN_MIN_V)
  const j0=Math.floor((topV-reachV)/1152), j1=Math.ceil((topV+spanV+reachV)/1152)

  // The terrain raster can skip a narrow river entirely; trace its wet banks
  // at a finer resolution, including the widened lake reaches.
  for(let jj=j0;jj<=j1;jj++){
    if(jj*1152+AXIS_REACH+270<topV||jj*1152-AXIS_REACH-270>topV+spanV)continue
    const banks=[[],[]], n=Math.ceil(spanU/Math.max(12,4/scale)), bankStep=Math.max(2,.75/scale)
    for(let i=0;i<=n;i++){
      const u=leftU+spanU*i/n, axis=channelAxisV(root,jj,u)
      const profile=basinProfileAt(root,floorDiv(Math.floor(u),1152),jj,u)
      for(let side=0;side<2;side++){
        const sign=side?1:-1
        let edge=0
        for(let d=0;d<=profile.halfW+0.5;d+=bankStep)if(heightAt(root,u,axis+sign*d).wet)edge=d
        banks[side].push([X(u),Y(axis+sign*edge)])
      }
    }
    ctx.beginPath()
    for(const [i,p] of [...banks[0],...banks[1].reverse()].entries()){
      if(i===0)ctx.moveTo(...p);else ctx.lineTo(...p)
    }
    ctx.closePath();ctx.fillStyle='#5c9393';ctx.fill()
  }

  // Branches are surveyed per basin; only draw portions actually covered by
  // water and only inspect the bounded floodplain around the viewport.
  for(let jj=j0;jj<=j1;jj++){
    if(jj*1152+AXIS_REACH+360<topV||jj*1152-AXIS_REACH-360>topV+spanV)continue
    for(let kk=k0;kk<=k1;kk++){
      if(kk*1152+825<leftU||kk*1152+575>leftU+spanU)continue
      paintFloodplainStream(ctx,root,floodplainStream(root,kk,jj),scale,X,Y,W,H)
    }
  }

  // Draw real E-W valley trunks & N-S mountain-pass/bridge trunks across all visible rows!
  ctx.lineCap='round'
  for(const [lw,col] of [[6,'#967c54'],[3.6,'#fbefd0']]){
    ctx.strokeStyle=col; ctx.lineWidth=lw
    for(let jj=j0;jj<=j1;jj++){
      ctx.beginPath()
      for(let u=leftU-40;u<=leftU+spanU+40;u+=Math.max(24,4/scale)){
        const v=streetV(root,jj,u,SHELF_V)
        if(u===leftU-40)ctx.moveTo(X(u),Y(v))
        else ctx.lineTo(X(u),Y(v))
      }
      ctx.stroke()
      for(let kk=k0;kk<=k1;kk++){
        if(!passOpen(root,kk,jj))continue
        const lower=departureU(root,kk,jj),upper=gapSaddleU(root,kk,jj)
        if(Math.max(lower,upper)+PASS_REACH+6<leftU||Math.min(lower,upper)-PASS_REACH-6>leftU+spanU)continue
        if((jj+1)*1152+AXIS_REACH+180<topV||jj*1152-AXIS_REACH-60>topV+spanV)continue
        const [v0,v1]=passEnds(root,kk,jj), n=Math.max(1,Math.ceil((v1-v0)/Math.max(24,4/scale)))
        ctx.beginPath()
        for(let i=0;i<=n;i++){
          const v=v0+(v1-v0)*i/n, u=passStation(root,kk,jj,v).u
          if(i===0)ctx.moveTo(X(u),Y(v));else ctx.lineTo(X(u),Y(v))
        }
        ctx.stroke()
      }
    }
  }

  // Use the same aligned street centerline and cross-street endpoints as the generator.
  const placeLabels=[]
  for(let jj=j0;jj<=j1;jj++)for(let kk=k0;kk<=k1;kk++){
    const townU=siteU(root,kk,jj)
    if(townU+210<leftU||townU-350>leftU+spanU)continue
    if(jj*1152+TOWN_MAX_V<topV||jj*1152+TOWN_MIN_V>topV+spanV)continue
    const plan=townPlan(root,kk,jj)
    const rank=settlementRank(root,kk,jj)
    if(!(jj===0&&(kk===0||kk===next.k||kk===prev.k))){
      const c=countyPlan(root,kk,jj),x=X(c.seatU),y=Y(c.seatV)
      if(x>30&&x<W-30&&y>25&&y<H-25&&!placeLabels.some(p=>Math.hypot(p.x-x,p.y-y)<80)){
        const ending=rank==='village'?'村':'镇'
        const suffix=rank==='county'?'县城':c.name.endsWith(ending)?'':ending
        placeLabels.push({x,y,label:c.name+suffix})
      }
    }
    for(const street of plan.streets){
      if(street.hi<=street.lo)continue
      ctx.beginPath()
      const n=Math.max(1,Math.ceil((street.hi-street.lo)/Math.max(16,2/scale)))
      for(let i=0;i<=n;i++){
        const u=street.lo+(street.hi-street.lo)*i/n
        const v=streetV(root,jj,u,street.v)
        if(i===0)ctx.moveTo(X(u),Y(v));else ctx.lineTo(X(u),Y(v))
      }
      ctx.lineWidth=Math.max(1,street.halfW*2*scale);ctx.strokeStyle='#f6e8c7';ctx.stroke()
    }
    for(const cross of plan.crossings){
      const alignment=crossAlignment(root,jj,cross)
      const n=Math.max(1,Math.ceil((alignment.v1-alignment.v0)/Math.max(8,2/scale)))
      ctx.beginPath()
      for(let i=0;i<=n;i++){
        const v=alignment.v0+(alignment.v1-alignment.v0)*i/n
        const u=cross.bridge?cross.u:crossU(alignment,v)
        if(i===0)ctx.moveTo(X(u),Y(v));else ctx.lineTo(X(u),Y(v))
      }
      ctx.lineWidth=Math.max(1,cross.halfW*2*scale);ctx.strokeStyle='#f6e8c7';ctx.stroke()
    }
  }
  ctx.font='13px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'
  for(const p of placeLabels){
    ctx.lineWidth=3;ctx.strokeStyle='#f4e9cb';ctx.strokeText(p.label,p.x,p.y-8)
    ctx.fillStyle='#514a3b';ctx.fillText(p.label,p.x,p.y-8)
  }

  function dot(x,y,col,r){
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI)
    ctx.fillStyle=col;ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#fff5d7';ctx.stroke()
  }
  let baseImg=null, cancelled=false, pending=null, focused=''
  canvas._atlasCleanup=()=>{cancelled=true;clearTimeout(pending);baseImg=null;canvas.onclick=null;container.replaceChildren()}
  const labels=[]
  function paint(code=''){
    focused=code
    if(code&&baseImg)ctx.putImageData(baseImg,0,0)
    const placed=[]
    labels.length=0
    const city=st=>['center','next','prev'].includes(st.code)
    for(const st of [...allStops].sort((p,q)=>Number(q.code===code)-Number(p.code===code)||Number(city(q))-Number(city(p)))){
      if(st.compoundId&&st.code!==code)continue
      const x=X(st.u), y=Y(st.v)
      if(x<15||x>W-15||y<16||y>H-16)continue
      const focus=code===st.code, isCity=city(st)
      const col=focus?'#973f28':isCity?'#264a43':'#48645b'
      ctx.font=isCity?'600 28px serif':'500 22px sans-serif'
      ctx.textAlign='center'; ctx.textBaseline='middle'
      const width=ctx.measureText(st.label).width+28, h=isCity?46:36
      let tx=x, ty=y-54, free=false
      for(const [dx,dy] of [[0,-56],[0,56],[88,-44],[-88,-44],[88,44],[-88,44]]){
        tx=Math.max(width/2+4,Math.min(W-width/2-4,x+dx))
        ty=Math.max(h/2+6,Math.min(H-h/2-6,y+dy))
        if(!placed.some(p=>Math.abs(p.tx-tx)<(width+p.width)/2+10&&Math.abs(p.ty-ty)<(h+p.h)/2+8)){free=true;break}
      }
      if(!free&&!focus){dot(x,y,col,5);continue}
      placed.push({tx,ty,width,h})
      ctx.strokeStyle=col; ctx.lineWidth=2
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(tx,ty); ctx.stroke()
      ctx.fillStyle=col; ctx.fillRect(tx-width/2,ty-h/2,width,h)
      ctx.fillStyle='#fff3d5'; ctx.fillText(st.label,tx,ty+1)
      dot(x,y,col,7)
      labels.push({tx,ty,width,h,id:st.code})
    }
    dot(X(curU),Y(curV),'#cc472a',10)
    ctx.fillStyle='#2a473e'; ctx.font='20px sans-serif'; ctx.textAlign='left'
    const target=130/scale, unit=10**Math.floor(Math.log10(target))
    const metres=[1,2,5,10].map(n=>n*unit).filter(n=>n<=target).at(-1)??unit
    ctx.fillRect(25,H-25,scale*metres,4)
    ctx.fillText(metres>=1000?(metres/1000)+' 公里':metres+' 米',25,H-45)
  }
  baseImg=ctx.getImageData(0,0,W,H)
  paint()
  // Query the home county first. Interleave the other counties with small
  // viewport tiles of rural plots; yield between batches so travel stays usable.
  const homeU=siteU(root,0,0)
  const counties=[[homeU-350,homeU+210,TOWN_MIN_V,TOWN_MAX_V,0,0]]
  for(let jj=j0;jj<=j1;jj++)for(let kk=k0;kk<=k1;kk++){
    if(kk===0&&jj===0)continue
    const townU=siteU(root,kk,jj)
    const u0=Math.max(leftU,townU-350), u1=Math.min(leftU+spanU,townU+210)
    const v0=Math.max(topV,jj*1152+TOWN_MIN_V), v1=Math.min(topV+spanV,jj*1152+TOWN_MAX_V)
    if(u0<u1&&v0<v1)counties.push([u0,u1,v0,v1,kk,jj])
  }
  const rural=[]
  const tileSize=432
  for(let v=topV;v<topV+spanV;v+=tileSize)for(let u=leftU;u<leftU+spanU;u+=tileSize)
    rural.push([u,Math.min(u+tileSize,leftU+spanU),v,Math.min(v+tileSize,topV+spanV)])
  let ruralIndex=0,ruralTurn=false
  const seen=new Set()
  function paintCounty(){
    if(cancelled||(!counties.length&&ruralIndex>=rural.length))return
    ctx.putImageData(baseImg,0,0)
    const districtNames={oldStreet:'老街',newTown:'新城区',civicEdu:'文教区',industry:'工业区',village:'城郊村落'}
    const start=performance.now()
    let processed=0
    do{
      const useRural=ruralIndex<rural.length&&(ruralTurn||!counties.length)
      const [u0,u1,v0,v1,kk,jj]=useRural?rural[ruralIndex++]:counties.shift()
      ruralTurn=!useRural
      const compounds=useRural?villagePlotsInBounds(root,u0,u1,v0,v1):compoundsInBounds(root,u0,u1,v0,v1)
      if(!useRural&&kk===0&&jj===0){
        for(const stop of v3FacilityStops(atlas,compounds)){
          allStops.push(stop)
          addStopButton(stop)
        }
      }
      const districts=new Map()
      for(const c of compounds){
        if(seen.has(c.id))continue
        seen.add(c.id)
        ctx.fillStyle=v3MapFill(c)??'#bd9878'
        ctx.save();ctx.translate(X(c.su),Y(c.sv))
        ctx.rotate(-Math.atan2(c.faceU??0,c.faceV??1))
        ctx.fillRect(-c.w*scale/2,-c.d*scale/2,Math.max(1,c.w*scale),Math.max(1,c.d*scale))
        ctx.restore()
        if(!useRural&&districtNames[c.sector]){
          const d=districts.get(c.sector)??{u:0,v:0,n:0}
          d.u+=c.su;d.v+=c.sv;d.n++;districts.set(c.sector,d)
        }
      }
      ctx.font='12px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'
      for(const [sector,d] of districts){
        if(d.n<3)continue
        const x=X(d.u/d.n),y=Y(d.v/d.n),label=districtNames[sector]
        ctx.lineWidth=3;ctx.strokeStyle='#f4e9cb';ctx.strokeText(label,x,y)
        ctx.fillStyle='#514a3b';ctx.fillText(label,x,y)
      }
      processed++
    }while(processed<4&&performance.now()-start<10&&(counties.length||ruralIndex<rural.length))
    baseImg=ctx.getImageData(0,0,W,H)
    paint(focused||'reset')
    if(counties.length||ruralIndex<rural.length)pending=setTimeout(paintCounty,0)
  }
  pending=setTimeout(paintCounty,0)
  container.replaceChildren()
  function addStopButton(stop){
    const button=document.createElement('button'), name=document.createElement('b'), detail=document.createElement('small')
    const meters=Math.round(Math.hypot(curU-stop.u,curV-stop.v))
    button.dataset.stop=stop.code
    name.textContent=stop.label
    detail.textContent=(stop.typeName??types[stop.code]??'地标')+' · '+(meters<1000?meters+' 米':(meters/1000).toFixed(1)+' 公里')
    button.append(name,detail)
    button.onclick=()=>travel(stop)
    button.onmouseenter=button.onfocus=()=>paint(stop.code)
    button.onmouseleave=button.onblur=()=>paint('reset')
    container.append(button)
  }
  for(const stop of stops)addStopButton(stop)
  canvas.onclick=event=>{
    const x=event.offsetX*W/canvas.clientWidth, y=event.offsetY*H/canvas.clientHeight
    const marker=labels.find(p=>Math.abs(x-p.tx)<=p.width/2&&Math.abs(y-p.ty)<=p.h/2)
    if(marker)return travel(allStops.find(s=>s.code===marker.id))
    let u=leftU+x/scale, v=topV+y/scale
    // Certify arrival against water, cliffs, compounds (hospitals/houses) & ecology trees/rocks!
    const comps=compoundsInBounds(root,u-56,u+56,v-56,v+56)
    const eco=ecologyInBounds(root,u-44,u+44,v-44,v+44,comps,{needShrubs:false})
    const isClear=(cu,cv)=>{
      const g=finishedGroundAt(root,cu,cv)
      if(!g.passable)return false
      if(!clearOfPads(comps,cu,cv))return false
      for(const t of eco.trees)if(Math.hypot(cu-t.u,cv-t.v)<1.2)return false
      for(const r of eco.rocks)if(Math.hypot(cu-r.u,cv-r.v)<r.size+1.2)return false
      return true
    }
    if(!isClear(u,v)){
      let snapped=null
      for(let rad=4;rad<=36&&!snapped;rad+=4){
        for(let k=0;k<8;k++){
          const ang=k*Math.PI/4
          const cu=u+Math.cos(ang)*rad, cv=v+Math.sin(ang)*rad
          if(isClear(cu,cv)){snapped=[cu,cv];break}
        }
      }
      if(snapped){[u,v]=snapped}
      else return
    }
    travel(makeStop('custom','漫游选点',u,v,u+18,v))
  }
}

// The guide follows the intercity road left to right, independent of the
// player's heading. Only query the regional plan, never generate mesh data.
export function drawAtlas(canvas,container,stream,walker,travel){
  if(stream?.gen==='v3')return drawV3Atlas(canvas,container,stream,walker,travel)
  const {seed,a,b}=stream
  const {toWorld,fromWorld}=compass(seed)
  const {home,next,stops}=journeys(seed,a,b,{neighbours:true})
  const [u,v]=fromWorld(a+walker.x/blockSize,b+walker.z/blockSize)
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),W=canvas.width,H=canvas.height
  const scale=W/(next.i-home.i+22),left=home.i-13,top=home.j-H/scale/2
  const X=x=>scale*(x-left),Y=z=>scale*(z-top)
  const roads=[]
  for(let j=Math.floor(top);j<=top+H/scale;j++)for(let i=left;i<left+W/scale;i++){
    const {kind,id,west,north,waterSeed,lake}=survey(seed,i,j)
    const x=X(i),y=Y(j)
    ctx.fillStyle=colours[kind]??['#bfbd8d','#ccca98','#c8c794','#c0c39a','#d2cb9d'][id%5]
    ctx.fillRect(Math.floor(x),Math.floor(y),Math.ceil(scale)+1,Math.ceil(scale)+1)
    if(kind==='lake'){
      ctx.fillStyle='#a6b388'
      ctx.fillRect(x,y,scale+1,scale+1)
      ctx.fillStyle='#528b91'
      for(let t=0;t<scale;t++)for(let q=0;q<scale;q++){
        if(shoreDistance(lake.id,(i-lake.i+q/scale)*36,(j-lake.j+t/scale)*36)<0)ctx.fillRect(x+q,y+t,1.45,1.45)
      }
    }else if(kind==='river'){
      ctx.beginPath()
      for(const sign of [0,1])for(let h=0;h<=8;h++){
        const t=j+(sign?8-h:h)/8
        const bank=riverProfile(waterSeed,t*blockSize)[sign]
        ctx.lineTo(X(i+.5+bank/blockSize),Y(t))
      }
      ctx.fillStyle='#5c9393';ctx.fill()
    }else if(kind==='fields'){
      ctx.fillStyle='#f5e1a452'
      ctx.fillRect(x,y+scale*(.28+id%5/9),scale,1)
      ctx.fillRect(x+scale*(.22+id%3/4),y,1,scale)
    }else{
      ctx.fillStyle='#79543755'
      for(let k=0;k<(kind==='village'?1:3);k++)ctx.fillRect(x+scale*(.17+k*.25),y+scale*.18,scale*.15,scale*(.35+(id>>>k)%5*.064))
    }
    if(north)roads.push([x,y,north,scale+.7,0])
    if(west)roads.push([x,y,west,0,scale+.7])
  }
  for(const pass of [1,0]){
    ctx.fillStyle=pass?'#967c54':'#fbefd0'
    for(const [x,y,w,dx,dy] of roads){
      const d=w/36*scale
      ctx.fillRect(x-pass,y-pass,(dx||d)+2*pass,(dy||d)+2*pass)
    }
  }
  const line=Y(home.j+.061)
  ctx.strokeStyle='#a65333';ctx.lineWidth=3;ctx.setLineDash([8,6])
  ctx.beginPath();ctx.moveTo(X(home.i),line);ctx.lineTo(X(next.i),line);ctx.stroke()
  ctx.setLineDash([])
  function dot(x,y,col,r){
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI)
    ctx.fillStyle=col;ctx.fill();ctx.lineWidth=3;ctx.strokeStyle='#fff5d7';ctx.stroke()
  }
  let base=null
  canvas._atlasCleanup=()=>{
    base=null
    canvas.onclick=null
    container.replaceChildren()
  }
  const labels=[]
  function paint(code=''){
    if(code&&base)ctx.putImageData(base,0,0)
    const placed=[]
    for(const {label,u,v,code:id} of [...stops].sort((a,b)=>Number(b.code===code)-Number(a.code===code))){
      const x=X(u),y=Y(v)
      if(id!==code&&!['center','next','lake','village','bridge'].includes(id))continue
      if(x<15||x>W-15||y<16||y>H-16)continue
      const focus=code===id,city=id==='center'||id==='next'
      const col=focus?'#973f28':city?'#264a43':'#48645b'
      ctx.font=city?'600 30px serif':'500 23px sans-serif'
      ctx.textAlign='center';ctx.textBaseline='middle'
      const width=ctx.measureText(label).width+32,h=city?51:39
      let tx,ty
      const side=id==='village'||id==='lake'?1:-1
      for(const [dx,dy] of [[0,61*side],[0,-61*side],[94,53*side],[-94,53*side],[110,-64*side],[-110,-64*side],[0,120*side]]){
        tx=Math.max(width/2+4,Math.min(W-width/2-4,x+dx))
        ty=Math.max(h/2+6,Math.min(H-h/2-6,y+dy))
        if(!placed.some(p=>Math.abs(p.tx-tx)<(width+p.width)/2+12&&Math.abs(p.ty-ty)<(h+p.h)/2+9))break
      }
      placed.push({tx,ty,width,h})
      ctx.strokeStyle=col;ctx.lineWidth=2
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke()
      ctx.fillStyle=col;ctx.fillRect(tx-width/2,ty-h/2,width,h)
      ctx.fillStyle='#fff3d5';ctx.fillText(label,tx,ty+1)
      dot(x,y,col,7)
      if(!code)labels.push({tx,ty,width,h,id})
    }
    dot(X(u),Y(v),'#cc472a',10)
    ctx.fillStyle='#2a473e';ctx.font='20px sans-serif';ctx.textAlign='left'
    ctx.fillRect(25,H-25,scale*200/blockSize,4)
    ctx.fillText('200 米',25,H-45)
  }
  base=ctx.getImageData(0,0,W,H)
  paint()
  container.replaceChildren()
  for(const stop of stops){
    const button=document.createElement('button'),name=document.createElement('b'),detail=document.createElement('small')
    const meters=Math.round(Math.hypot(u-stop.u,v-stop.v)*blockSize)
    button.dataset.stop=stop.code
    name.textContent=stop.label
    detail.textContent=(types[stop.code]??'邻里')+' · '+(meters<1000?meters+' 米':(meters/1000).toFixed(1)+' 公里')
    button.append(name,detail)
    button.onclick=()=>travel(stop)
    button.onmouseenter=button.onfocus=()=>paint(stop.code)
    button.onmouseleave=button.onblur=()=>paint('reset')
    container.append(button)
  }
  canvas.onclick=event=>{
    const x=event.offsetX*W/canvas.clientWidth,y=event.offsetY*H/canvas.clientHeight
    const marker=labels.find(p=>Math.abs(x-p.tx)<=p.width/2&&Math.abs(y-p.ty)<=p.h/2)
    if(marker)return travel(stops.find(s=>s.code===marker.id))
    const i=Math.floor(left+x/scale),j=Math.floor(top+y/scale)
    const [a,b]=toWorld(i,j),site=survey(seed,i,j)
    if(site.kind==='lake'){
      const lake=journeys(seed,...toWorld(site.lake.i-8,site.lake.j-3)).stops.find(p=>p.code==='lake')
      if(lake)return travel(lake)
    }
    travel({a,b,label:site.name})
  }
}
