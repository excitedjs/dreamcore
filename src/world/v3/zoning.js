// Allocate whole districts between surveyed streets. A building can be owned
// by any streaming tile; its neighbours, court and gate are planned just once.
import {child,unit,pick,bits} from './seed.js'
import {BASIN_PITCH as P} from './limits.js'
import {watershedAt,valleyAxisV} from './watershed.js'
import {slopeAt,heightAt} from './terrain.js'
import {countyPlan} from './county.js'
import {townPlan} from './plan.js'
import {roadAt,SHELF_V} from './roads.js'
import {streetV,crossStation} from './alignment.js'
import {alignFrontages,finishFrontages} from './frontage.js'
import {commercialCenter,commercialDistance,commercialProbability,shopShare} from './commercial.js'
import {settlementRank} from './settlements.js'
import {siteU,SITE_U_REACH,AXIS_REACH,valleyRow} from './sites.js'
import {blockComposition,coordinateCornerTrades} from './composition.js'

export const SECTORS=Object.freeze(['oldStreet','newTown','civicEdu','industry','village','wilderness'])
export const COMPOUNDS=Object.freeze(['estate','commerce','civicShop','school','hospital','park','cinema','factory','market','hamlet','infill'])

const layouts=new WeakMap()
const halfRoad=v=>v===SHELF_V?4.2:2.6
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const midpoint=(a,b)=>(a+b)/2

// Local +Z is the unit vector out of the gate, local +X its right angle.
export function padExtents(c){
  const a=Math.abs(c.faceU??0),b=Math.abs(c.faceV??1)
  return [(b*c.w+a*c.d)/2,(a*c.w+b*c.d)/2]
}

export function padContains(c,u,v,margin=0){
  const x=u-c.su,z=v-c.sv,a=c.faceU??0,b=c.faceV??1
  return Math.abs(x*b-z*a)<c.w/2+margin&&Math.abs(x*a+z*b)<c.d/2+margin
}

function districtAt(root,j,plan,u,v,rel){
  for(const band of plan.bands){
    const {links,from,to}=band
    if(rel<from-16||rel>to+16)continue
    const vLo=streetV(root,j,u,from),vHi=streetV(root,j,u,to)
    if(v<vLo||v>vHi)continue
    const edge=c=>crossStation({u:c.u,endU:c.endU,vLo:vLo+halfRoad(from)+1.8,vHi:vHi-halfRoad(to)-1.8},v).u
    if(u>=edge(links[0])&&u<=edge(links.at(-1)))return band
  }
}

export function isUrbanPavedAt(root,U,V){
  const k=Math.round(U/P), j=valleyRow(root,U,V)
  const du=U-siteU(root,k,j)
  if(du< -355||du>208||Math.abs(V-j*P)>AXIS_REACH+355)return false
  const rel=V-valleyAxisV(root,j,U)
  if(rel< -208||rel>353||Math.abs(rel)<25)return false
  const plan=townPlan(root,k,j)
  if(!plan.bands.length)return false
  if(districtAt(root,j,plan,U,V,rel))return true
  const quays=plan.bands[0].xs
  if(U>=quays[0]&&U<=quays.at(-1)&&Math.abs(rel)>29&&
    V>=streetV(root,j,U,plan.opposite)&&V<=streetV(root,j,U,plan.bank))return true
  // Keep paving continuous along market corners, but follow the actual
  // street ends at the outskirts instead of painting a rectangular apron.
  return plan.streets.some(s=>U>=s.lo-5&&U<=s.hi+5&&Math.abs(s.v-rel)<20&&
    Math.abs(streetV(root,j,U,s.v)-V)<halfRoad(s.v)+2)
}

export function sectorAt(root,U,V){
  const ws=watershedAt(root,U,V), k=Math.round(U/P), j=ws.j
  const c=countyPlan(root,k,j), base=slopeAt(root,U,V)
  const dry=!base.wet&&base.bedY>=base.floodY+.55
  const urban=dry&&isUrbanPavedAt(root,U,V)
  let sector='wilderness'
  if(urban){
    const district=districtAt(root,j,townPlan(root,k,j),U,V,ws.v)
    sector=district?sectorName(district.index,U-c.seatU):'oldStreet'
  }else if(dry&&ws.channelD>=ws.halfW+18&&base.grad12<=.14)sector='village'
  return {sector,county:c,base,ws,node:child(c.node,'sector',sector),inUrbanBand:urban}
}

// Survey the surface before levelling a plot. Large pads share one datum,
// including all the slabs in a housing court. The road envelope is reserved
// at block level, so interior points need no per-metre road searches.
function foundation(root,x,z,w,d,a=0,b=1){
  let min=Infinity,max=-Infinity
  for(const dx of [-w/2,0,w/2])for(const dz of [-d/2,0,d/2]){
    const h=heightAt(root,x+dx*b+dz*a,z+dz*b-dx*a)
    if(h.wet||h.bedY<h.floodY+.48)return null
    min=Math.min(min,h.bedY)
    max=Math.max(max,h.bedY)
  }
  return max-min<=1.3?max+.075:null
}

function building(c,node,sector,kind,su,sv,w,d,faceU,faceV,padY,extras={}){
  const b=child(node,'building',0)
  const floors=kind==='park'?0:kind==='hamlet'?1+bits(b,'levels')%2:
    kind==='estate'?3+bits(b,'levels')%3:kind==='commerce'?2+bits(b,'levels')%2:2
  return {id:node.id,node,buildingNode:b,sector,kind,countyName:c.name,
    su,sv,w,d,padY,floors,cohort:bits(node,'cohort')%6,
    faceU,faceV,yaw:Math.atan2(faceU,faceV),...extras}
}

// For a bend, use the most restrictive edge over this particular frontage.
// Include all six-metre stations, the two frontage ends and their midpoint.
function roadEdge(root,j,left,right,v,sign){
  const at=x=>sign*streetV(root,j,x,v)
  let hi=Math.max(at(left),at(right),at(midpoint(left,right)))
  for(let u=Math.ceil(left/6)*6;u<right;u+=6)hi=Math.max(hi,at(u))
  return hi*sign
}
function plot(root,c,from,to,left,right){
  const top=roadEdge(root,c.j,left,right,from,1)+halfRoad(from)+1.65
  const bottom=roadEdge(root,c.j,left,right,to,-1)-halfRoad(to)-1.65
  return {left,right,top,bottom}
}

// Shared lanes run right through the residential block. No internal fence
// or extra gate between building owners, even across a 36 m streaming seam.
function court(root,c,block,rect,sideways,sign,out){
  const {left,right,top,bottom}=rect
  const span=right-left, depth=bottom-top
  // Do not lose a whole court because the last strip is a few metres
  // too shallow for another apartment. Give that strip to the approach.
  const spaceW=sideways?depth:span,spaceD=sideways?span:depth
  const cols=Math.min(Math.ceil(spaceW/39),Math.floor(spaceW/19.8))
  const rows=Math.min(Math.ceil(spaceD/24),Math.floor(spaceD/17.6))
  const width=Math.min(spaceW,39*cols),length=Math.min(spaceD,24*rows)
  if(!cols||!rows||spaceW-width>2||spaceD-length>5.1)return false
  const su=midpoint(left,right),sv=midpoint(top,bottom)
  const padY=foundation(root,su,sv,span,depth)
  if(padY===null)return false
  const node=child(block.node,'compound','court')
  const faceU=sideways?sign:0, faceV=sideways?0:sign
  const frontage=sideways?(sign>0?block.rightId:block.leftId):(sign>0?block.to:block.from)
  const cohort=(bits(node,'housing')%3+(c.eraYear<1990?0:3))%6
  const gate=Math.floor((cols-1)*.5+unit(node,'entrance'))
  const cuts=[0]
  const room=Math.min(width/cols-19.8,39-width/cols)
  for(let i=1;i<cols;i++)cuts.push(i*width/cols+(unit(node,'width',i)-.5)*room)
  cuts.push(width)
  const d=length/rows
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    const index=row*cols+col
    const w=cuts[col+1]-cuts[col]
    const x=midpoint(cuts[col],cuts[col+1])-width/2, z=(row+.5)*d-length/2
    const u=su+faceV*x+faceU*z, v=sv-faceU*x+faceV*z
    const court={id:node.id,seed:node.a,index,gate:row===rows-1&&col===gate,
      left:col===0,right:col===cols-1,front:row===rows-1,rear:row===0}
    out.push(building(c,child(block.node,'compound','estateSlab',index),block.sector,'estate',u,v,w,d,faceU,faceV,padY,{cohort,court,frontage}))
  }
  return true
}

const sizes={
  hospital:[23.4,17.2],school:[25.6,25],factory:[23.6,18.8],cinema:[24,22.4],
  civicShop:[23.2,14.8],hamlet:[19.4,13.4],park:[19.8,17.6],estate:[19.8,17.6],
  commerce:[19.8,16.4],market:[19.8,16.4],
}

// Divide a street wall after reserving the corner institution. Keep local
// alleys between the rows and bring small shops forward on curved streets.
function frontage(root,c,block,rect,side,row,theme,anchor,out,center){
  const {left,right,top,bottom}=rect
  const width=right-left
  const street=side===1?block.to:block.from
  const n=Math.max(1,Math.floor((width+1-(anchor?sizes[anchor][0]-19.8:0))/20.8))
  const main=street===SHELF_V
  const corner=block.east<=c.seatU?n-1:0
  const slots=[]
  for(let i=0;i<n;i++){
    const node=child(block.node,'compound','row',row,i)
    let kind=anchor&&i===corner?anchor:pick(node,theme,'trade')
    const slotU=left+(i+.5)*width/n
    const roadV=streetV(root,c.j,slotU,street)
    // A long block can straddle the edge of the commercial district. Zone
    // individual frontage lots by their own location, not its midpoint.
    if(!(anchor&&i===corner)&&['commerce','market'].includes(kind)&&
      unit(node,'frontage')>=shopShare(commercialDistance(root,c,center,slotU,roadV)))kind=oldHome(block.sector)
    // A shallow rear housing strip must not silently become a shop facing
    // through the buildings in front of it.
    if(sizes[kind][1]>bottom-top+.00001)kind='hamlet'
    slots.push({node,kind,w:sizes[kind][0],d:sizes[kind][1]})
  }
  let spare=width-slots.reduce((s,p)=>s+p.w,0)-(n-1)*.88
  const extend=slots.filter(p=>['commerce','market','estate','park','hamlet'].includes(p.kind))
  for(let i=0;i<extend.length;i++){
    const p=extend[i],extra=clamp(spare/(extend.length-i),0,(p.kind==='hamlet'?21:p.kind==='estate'?24:p.kind==='commerce'&&block.crossSide?30.6:27)-p.w)
    p.w+=extra
    spare-=extra
  }
  if(spare<-.001||bottom-top<13.4)return
  const gap=spare/(n+1)
  let edge=left+gap
  for(const {node,kind,w,d} of slots){
    const su=edge+w/2
    const local=plot(root,c,block.from,block.to,edge,edge+w)
    const edgeV=side===1?(row===0?local.bottom:bottom):(row===0?local.top:top)
    const setback=Math.min(Math.max(0,bottom-top-d),unit(node,'setback')*(main?.38:.84))
    const sv=edgeV-side*(d/2+setback)
    const padY=foundation(root,su,sv,w,d)
    // An inner row faces its service alley, not the distant street beyond
    // another occupied row. Do not advertise that road as its frontage.
    const edgeDistance=Math.abs(streetV(root,c.j,su,street)-(sv+side*d*.5))
    const frontage=row>0&&edgeDistance>halfRoad(street)+12?undefined:street
    if(padY!==null)out.push(building(c,node,block.sector,kind,su,sv,w,d,0,side,padY,{frontage}))
    edge+=w+.88+gap
  }
}

function oldHome(sector){return sector==='oldStreet'?'hamlet':'estate'}

// Corner blocks dedicate one narrow strip to shops facing the cross street.
// The remaining block continues the main-street frontage and its rear court.
function crossFrontage(root,c,b,rect,side,out){
  const span=rect.bottom-rect.top,gap=.88,depth=16.4
  const n=Math.floor((span+gap)/(19.8+gap))
  if(n<1||rect.right-rect.left<depth+20.7)return null
  const w=clamp((span-gap*(n-1))/n,19.8,30.6)
  const start=rect.top+(span-(n*w+gap*(n-1)))*.5
  const su=side<0?rect.left+depth*.5:rect.right-depth*.5
  for(let i=0;i<n;i++){
    const sv=start+(i+.5)*w+i*gap
    const padY=foundation(root,su,sv,depth,w)
    if(padY===null)continue
    const node=child(b.node,'compound','crossRow',i)
    out.push(building(c,node,b.sector,'commerce',su,sv,w,depth,side,0,padY,
      {frontage:side<0?b.leftId:b.rightId}))
  }
  return side<0?{...rect,left:rect.left+depth+gap}:{...rect,right:rect.right-depth-gap}
}

function neighbourhood(root,c,b,out,center){
  const before=out.length
  const r=b.crossSide?crossFrontage(root,c,b,b.rect,b.crossSide,out)??b.rect:b.rect
  const {left,right,top,bottom}=r
  const {node,sector}=b
  const sign=unit(node,'face')<.5?-1:1
  const old=sector==='oldStreet'
  const shops=['commerce','commerce','commerce','commerce','commerce','commerce','commerce','market']
  const homes=old?['hamlet','hamlet','estate']:['estate','estate','hamlet']
  const roll=unit(node,'block')
  const distance=commercialDistance(root,c,center,midpoint(left,right),midpoint(top,bottom))
  const commercial=!!b.crossSide||unit(node,'commercial')<commercialProbability(distance)
  const side=!commercial&&!b.corner?1:b.to===SHELF_V?1:-1
  if(!commercial&&!b.corner&&roll<.74){
    // Long east–west slabs sit north of the yard. Narrow blocks can use a side gate.
    if(court(root,c,b,r,false,1,out)||court(root,c,b,r,true,sign,out))return
  }
  const anchor=b.corner
  const first=Math.max(anchor?sizes[anchor][1]:0,commercial?16.4:17.6)
  const gap=.9
  const deep=bottom-top-first-gap
  const front=side===1?{...r,top:bottom-first}:{...r,bottom:top+first}
  const rear=side===1?{...r,bottom:bottom-first-gap}:{...r,top:top+first+gap}
  frontage(root,c,b,front,side,0,commercial?shops:homes,anchor,out,center)
  // Prefer the long east–west row and keep its gate on the quiet, open street.
  if(court(root,c,b,rear,false,-side,out))return
  if(!b.crossSide&&court(root,c,b,rear,true,sign,out))return
  const count=deep>=28.3?2:1
  const step=(deep+1.4)/count
  for(let i=0;i<count;i++){
    const t=rear.top+i*step
    const sub={...rear,top:t,bottom:t+step-1.4}
    const dir=count===1?-side:i===0?-1:1
    const theme=old&&i===0?['hamlet']:homes
    frontage(root,c,b,sub,dir,1+i,theme,null,out,center)
  }
  // A narrow remnant can still hold a traditional single cottage. Keep the
  // small lot and its front apron inside the surveyed block and off roads.
  if(out.length===before&&right-left>=15.4&&bottom-top>=14.2){
    const w=14.8,d=12.8,su=midpoint(left,right),sv=midpoint(top,bottom)
    const padY=foundation(root,su,sv,w,d)
    let clear=padY!==null
    const clearAt=(x,z,margin)=>{
      const rd=roadAt(root,su+x,sv+side*z)
      return rd.kind==='none'||rd.dist>=rd.halfW+margin
    }
    // Cover the full footprint edge; the half-metre sampling guard keeps
    // the 1.25 m sidewalk clear between adjacent road queries.
    const padW=w+.3,padD=d+.3
    for(let i=0;i<=16&&clear;i++)for(const z of [-padD/2,padD/2])
      if(!clearAt(-padW/2+padW*i/16,z,1.8)){clear=false;break}
    for(let i=0;i<=14&&clear;i++)for(const x of [-padW/2,padW/2])
      if(!clearAt(x,-padD/2+padD*i/14,1.8)){clear=false;break}
    for(const x of [-2.8,0,2.8])if(!clearAt(x,d/2+1.2,.2))clear=false
    if(clear){
      const lot=child(node,'compound','sliverCottage')
      out.push(building(c,lot,sector,'hamlet',su,sv,w,d,0,side,padY,
        {frontage:side===1?b.to:b.from}))
    }
  }
}

function sectorName(band,x){
  if(band===0||band===-1)return 'oldStreet'
  if(x< -112)return 'industry'
  return band>=2&&x>0?'civicEdu':'newTown'
}

function quays(root,c,plan,pads,center){
  const xs=plan.bands[0].xs
  for(const side of [-1,1]){
    const road=side===1?plan.bank:plan.opposite
    const sector='oldStreet'
    const lane=child(c.node,'sector',sector)
    for(let i=1;i<xs.length;i++){
      const a=xs[i-1]+4.7,b=xs[i]-4.7
      const node=child(lane,'district','quay',side,i)
      const count=Math.floor((b-a)/20.5),step=(b-a)/count
      for(let col=0;col<count;col++){
        const su=a+step*(col+.5)
        const lot=child(node,'compound',col)
        const v=streetV(root,c.j,su,road)
        const distance=commercialDistance(root,c,center,su,v)
        // Compact markets have only the quay as their secondary retail
        // street. Keep its short trading clusters across the bridge.
        const quayShare=plan.rank==='market'?(distance<195?1:.65):shopShare(distance)
        const chance=commercialProbability(distance)*(distance<115?.65:quayShare)
        const kind=unit(lot,'shop')<chance?'commerce':'hamlet'
        const w=clamp(step-1.1,19.8,kind==='hamlet'?21:27), d=sizes[kind][1]
        const sv=roadEdge(root,c.j,su-w/2,su+w/2,road,-side)-side*(4.7+d/2)
        const padY=foundation(root,su,sv,w,d)
        if(padY!==null)pads.push(building(c,lot,sector,kind,su,sv,w,d,0,side,padY,{frontage:road}))
      }
    }
  }
}

// Two terraces can share a lane around a corner, but an intervening market
// or school breaks the row. Check both lots' axes after frontage fitting.
function shareLane(a,b){
  const u=b.su-a.su,v=b.sv-a.sv
  for(const p of [a,b]){
    for(const [x,z] of [[p.faceU,p.faceV],[p.faceV,-p.faceU]]){
      const span=q=>Math.abs(x*q.faceU+z*q.faceV)*q.d+Math.abs(x*q.faceV-z*q.faceU)*q.w
      if(Math.abs(u*x+v*z)>(span(a)+span(b))*.5+3.2)return false
    }
  }
  return true
}

// Mark coherent groups of genuine street-front shops as older open blocks.
// Walled estates remain independent residential compounds with their own
// gates; no part of a court is converted into retail or shares this tag.
// The corner itself is a single existing cross-street pad: its local X end
// faces the main street and can contain a second shop without extending the
// survey footprint or streaming ownership.
function tagOpenCommercialBlocks(root,c,blocks,pads,center){
  if(!center)return
  for(const b of blocks){
    if(b.used)continue
    const plots=pads.filter(p=>p.kind==='commerce'&&p.frontage!=null&&
      !p.court&&p.id.startsWith(b.node.id+'/'))
    if(plots.length<2)continue
    const distance=commercialDistance(root,c,center,midpoint(b.rect.left,b.rect.right),midpoint(b.rect.top,b.rect.bottom))
    if(!b.crossSide&&(distance<90||distance>210||unit(b.node,'openResidential')>=.72))continue
    const remaining=new Set(plots),members=[]
    for(const [index,first] of plots.entries()){
      if(!remaining.delete(first))continue
      const row=[first]
      for(const p of row)for(const q of remaining)if(shareLane(p,q)){
        remaining.delete(q)
        row.push(q)
      }
      if(row.length<2)continue
      const group=child(b.node,'compound','openBlock',index)
      // Taller walk-ups cluster at the main junction. Shorter terraces
      // remain among the mixed rows on the way out to residential courts.
      const roll=bits(group,'floors')%10
      const floors=b.crossSide?(roll<3?5:6):(roll<2?4:roll<6?5:6)
      for(const p of row){
        p.openBlock={id:group.id,seed:group.a,floors}
        p.floors=floors
        members.push(p)
      }
    }
    if(!b.crossSide)continue
    const arm=b.to===SHELF_V?center.lower:center.upper
    const candidates=members.filter(p=>p.frontage===arm.id&&p.d>=15.5&&p.w>=19.8)
      .map(p=>{
        const dv=streetV(root,c.j,p.su,SHELF_V)-p.sv
        const side=Math.sign(-p.faceU*dv)
        const u=p.su+side*p.faceV*p.w*.5, v=p.sv-side*p.faceU*p.w*.5
        const curb=streetV(root,c.j,u,SHELF_V)
        const slope=(streetV(root,c.j,u+1,SHELF_V)-streetV(root,c.j,u-1,SHELF_V))/2
        return {p,side,gap:Math.abs(curb-v)/Math.hypot(1,slope)}
      })
      .filter(x=>x.side!==0&&x.gap>=4.2&&x.gap<=14)
      .sort((a,b)=>a.gap-b.gap||(a.p.id<b.p.id?-1:a.p.id>b.p.id?1:0))
    if(candidates.length){
      const {p,side}=candidates[0]
      const corner=child(p.node,'zone','corner',0)
      p.corner={id:corner.id,seed:corner.a,side}
    }
  }
}

function allocate(root,c){
  const cached=layouts.get(c)
  if(cached)return cached
  const plan=townPlan(root,c.k,c.j)
  const center=commercialCenter(root,c,plan)
  const blocks=[],pads=[]
  for(const {index:band,from,to,xs,links} of plan.bands){
    for(let i=1;i<xs.length;i++){
      const west=xs[i-1],east=xs[i], x=midpoint(west,east)-c.seatU
      const left=Math.max(links[i-1].u,links[i-1].endU)+4.25
      const right=Math.min(links[i].u,links[i].endU)-4.25
      const rect=plot(root,c,from,to,left,right)
      const sector=sectorName(band,x)
      const node=child(child(c.node,'sector',sector),'district',band,west-c.seatU)
      const leftId=links[i-1].id,rightId=links[i].id
      const arm=center?(to===120?center.lower:from===120?center.upper:null):null
      const crossSide=arm?(leftId===arm.id?-1:rightId===arm.id?1:0):0
      blocks.push({west,east,x,band,from,to,rect,sector,node,leftId,rightId,
        leftLink:links[i-1],rightLink:links[i],crossSide})
    }
  }
  // Allocate civic land before infill. Each anchor gets one intact road-facing
  // block. Prefer education near housing, a mill on the edge, and the hospital
  // next to a through road. Land suitability resolves ties before parcel seeds.
  const scores={
    school:b=>Math.abs(b.x-78)+Math.abs(b.band-2)*55,
    hospital:b=>Math.abs(b.x+38)+Math.abs(b.band-2)*52,
    factory:b=>b.x+Math.abs(b.band-2)*34,
  }
  for(const kind of plan.rank==='county'?['school','hospital','factory']:[]){
    const score=b=>scores[kind](b)+unit(b.node,kind)*45
    const sites=blocks.filter(b=>!b.used&&!b.crossSide&&b.rect.right-b.rect.left>=62&&
      (b.band>1||b.band<0||Math.abs(b.x)>95)).sort((a,b)=>score(a)-score(b))
    for(const b of sites){
      const midpointU=midpoint(b.rect.left,b.rect.right)
      const preferred=kind==='factory'&&unit(b.node,'gate')<.5?1:-1
      let chosen=null
      const {top,bottom}=plot(root,c,b.from,b.to,midpointU-31,midpointU+31)
      const preferredRoad=preferred>0?b.to:b.from
      const curbSlope=(streetV(root,c.j,midpointU+31,preferredRoad)-streetV(root,c.j,midpointU-31,preferredRoad))/62
      if(bottom-top>=46&&Math.abs(curbSlope)<.05){
        const sv=preferred===1?bottom-23:top+23
        const padY=foundation(root,midpointU,sv,62,46)
        if(padY!==null)chosen={su:midpointU,sv,padY,faceU:0,faceV:preferred}
      }
      if(!chosen){
        // The street corridor can be diagonal even though the conservative
        // rectangle above is axis aligned. Fit the whole campus to a local
        // curb chord, then verify its rotated perimeter against real roads.
        const withinRoadClearance=(u,v,margin)=>{
          const rd=roadAt(root,u,v)
          return rd.kind==='none'||rd.dist>=rd.halfW+margin
        }
        const span=b.rect.right-b.rect.left
        const shifts=[0,-2,2,-4,4,-6,6]
        search:for(const shift of shifts){
          const su=midpointU+shift
          for(const face of [preferred,-preferred]){
            const road=face>0?b.to:b.from
            const slope=(streetV(root,c.j,su+31,road)-streetV(root,c.j,su-31,road))/62
            const faceV=face/Math.hypot(1,slope),faceU=-slope*faceV
            const extent=31.15*Math.abs(faceV)+23.15*Math.abs(faceU)
            if(span<2*extent||su-extent<b.rect.left||su+extent>b.rect.right)continue
            const sv=streetV(root,c.j,su,road)-(halfRoad(road)+3+23)/faceV
            const point=(x,z)=>[su+faceV*x+faceU*z,sv-faceU*x+faceV*z]
            let clear=true
            // Sampling the edge at <=1 m and keeping 1.8 m from the road
            // preserves the 1.25 m sidewalk, including between samples.
            for(let i=0;i<=63&&clear;i++)for(const z of [-23.15,23.15]){
              const [u,v]=point(-31.15+62.3*i/63,z)
              if(!withinRoadClearance(u,v,1.8)){clear=false;break}
            }
            for(let i=0;i<=47&&clear;i++)for(const x of [-31.15,31.15]){
              const [u,v]=point(x,-23.15+46.3*i/47)
              if(!withinRoadClearance(u,v,1.8)){clear=false;break}
            }
            // The entrance apron extends 1.14 m beyond the front wall.
            for(const x of [-2.8,0,2.8]){
              const [u,v]=point(x,24.2)
              if(!withinRoadClearance(u,v,.2))clear=false
            }
            if(!clear)continue
            const padY=foundation(root,su,sv,62.3,46.3,faceU,faceV)
            if(padY===null)continue
            chosen={su,sv,padY,faceU,faceV}
            break search
          }
        }
      }
      if(!chosen)continue
      b.sector=kind==='factory'?'industry':'civicEdu'
      b.used=true
      b.node=child(child(c.node,'sector',b.sector),'district',b.band,b.west-c.seatU)
      pads.push(building(c,child(b.node,'compound',kind),b.sector,kind,chosen.su,chosen.sv,62,46,
        chosen.faceU,chosen.faceV,chosen.padY,{large:true,frontage:chosen.faceV>0?b.to:b.from}))
      break
    }
  }

  // Different civic corners, not a repeated set of four lots around every spawn.
  const centers=blocks.filter(b=>!b.used&&b.band>=0&&b.band<2&&(b.east===c.seatU||b.west===c.seatU))
    .sort((a,b)=>unit(a.node,'corner')-unit(b.node,'corner'))
  const focus={marketAgri:'market',factoryTown:'civicShop',passTransit:'commerce',civicCulture:'cinema',riverTrade:'market'}
  if(centers[0])centers[0].corner=plan.rank==='market'?'market':focus[c.archetype]
  if(centers[1])centers[1].corner=pick(c.node,['park','hospital','civicShop','estate'],'greens')
  if(centers[2])centers[2].corner=pick(c.node,['commerce','school','cinema','factory','market'],'third')
  // Reserve a single frontage before the remaining blocks draw their own
  // programme. The market hall, cinema and postal/co-op shop may be on the
  // high street, a side street, or across the bridge in the older quarter.
  for(const kind of ['market','cinema','civicShop']){
    if(centers.some(b=>b.corner===kind))continue
    const rank=b=>Math.abs(b.x)+(b.band<0?50:0)+unit(b.node,kind)*96
    const b=blocks.filter(b=>!b.used&&!b.corner&&b.band>=-1&&b.band<=1)
      .sort((a,b)=>rank(a)-rank(b))[0]
    if(b)b.corner=kind
  }
  for(const b of blocks){
    if(b.used)continue
    const dist=commercialDistance(root,c,center,midpoint(b.rect.left,b.rect.right),midpoint(b.rect.top,b.rect.bottom))
    if(!b.corner&&dist<200&&Math.abs(b.x)>90&&unit(b.node,'shop')<.18)
      b.corner=pick(b.node,['park','civicShop','market','cinema'],'cornerKind')
    b.composition=blockComposition(c,b,dist)
    neighbourhood(root,c,b,pads,center)
  }
  quays(root,c,plan,pads,center)
  // Both shop elevations must be known before subdividing leftover land.
  const streets=alignFrontages(root,c,pads,foundation,center)
  tagOpenCommercialBlocks(root,c,blocks,pads,center)
  if(streets)finishFrontages(root,c,pads,foundation,plan,blocks,center,streets)
  // Infill and aligned lots retain their original district address, so the
  // same rule also applies after frontage fitting and across streaming seams.
  const composed=new Map(blocks.filter(b=>b.composition).map(b=>[b.node.id,b.composition]))
  const rowsByComposition=new Map()
  const parcelsByComposition=new Map()
  for(const p of pads){
    const end=p.id.indexOf('/s8:compound')
    const composition=end<0?null:composed.get(p.id.slice(0,end))
    if(!composition)continue
    p.composition=composition
    if(!parcelsByComposition.has(composition))parcelsByComposition.set(composition,[])
    parcelsByComposition.get(composition).push(p)
    if(p.kind!=='commerce'||p.frontage==null)continue
    let rows=rowsByComposition.get(composition)
    if(!rows){rows=new Map();rowsByComposition.set(composition,rows)}
    if(!rows.has(p.frontage))rows.set(p.frontage,[])
    rows.get(p.frontage).push(p)
  }
  // Walk consecutive shop lots along each surveyed street in order. A
  // shared cycle prevents the same sign repeating at a parcel boundary.
  for(const rows of rowsByComposition.values()){
    for(const row of rows.values()){
      // Shop order runs along local +X (faceV, -faceU), which reverses on
      // opposite sides of a street. Use one row frame for a stable ordering.
      const {faceU,faceV}=row[0]
      row.sort((a,b)=>(a.su-b.su)*faceV-(a.sv-b.sv)*faceU||(a.id<b.id?-1:a.id>b.id?1:0))
      let offset=0
      for(const p of row){p.tradeOffset=offset;offset+=(p.w>=22?3:2)}
    }
  }
  // A county's main street has a radio/electrical repair service within
  // walking distance of the junction, alongside the independently chosen
  // food and civic programmes. Reserve one existing frontage; no lot moves.
  const services=[]
  for(const [composition,parcels] of parcelsByComposition){
    if(parcels.some(p=>p.kind==='market'))continue
    for(const p of parcels)if(p.kind==='commerce'&&p.frontage===SHELF_V&&Number.isInteger(p.tradeOffset)&&
      Math.abs(p.su-c.seatU)<150)services.push({composition,p})
  }
  services.sort((a,b)=>Math.abs(a.p.su-c.seatU)-Math.abs(b.p.su-c.seatU)||
    (a.p.id<b.p.id?-1:a.p.id>b.p.id?1:0))
  if(services.length){
    const {composition,p}=services[0]
    const service=Object.freeze({...composition,trade:'workshop',serviceOffset:p.tradeOffset})
    const lots=parcelsByComposition.get(composition)
    for(const lot of lots)lot.composition=service
    parcelsByComposition.delete(composition)
    parcelsByComposition.set(service,lots)
  }
  coordinateCornerTrades(parcelsByComposition,center)
  for(const p of pads)if(p.kind==='estate')p.livingSide=p.faceV<0?-1:1
  const result={blocks,pads}
  layouts.set(c,result)
  return result
}

// Cluster small groups off the intercity road, leaving the canal side and
// high slopes for agriculture and woodland. The group owns all of its plots.
const villageCache=new WeakMap()
function cluster(root,c,i,u,rank,delta){
  let map=villageCache.get(c)
  if(!map){map=new Map();villageCache.set(c,map)}
  if(map.has(i))return map.get(i)
  const plots=[],j=c.j
  map.set(i,plots)
  const node=child(child(c.node,'sector','village'),'district',i)
  if((rank!=='village'||Math.abs(delta)>112)&&unit(node,'village')>.59)return plots
  const side=unit(node,'bank')<.5?-1:1
  const count=2+bits(node,'size')%3
  for(let n=0;n<count;n++){
    const lot=child(node,'compound',n)
    const su=u+(n-(count-1)/2)*21+unit(lot,'stagger')*2
    const w=14.8,d=12.8
    const along=(streetV(root,j,su+w/2)-streetV(root,j,su-w/2))/w
    const a=side*along/Math.hypot(1,along), b=-side/Math.hypot(1,along)
    const edge=roadEdge(root,j,su-w/2,su+w/2,SHELF_V,side)
    const sv=edge+side*(15+unit(lot,'edge')*6)
    // A saddle road can be beyond roadAt's blend radius at the pivot
    // and still graze the cottage. Reserve its whole approach here.
    if(Math.min(Math.abs(su-c.saddleNorthU),Math.abs(su-c.saddleSouthU))<w/2+5.5)continue
    const padY=foundation(root,su,sv,w,d,a,b)
    if(padY===null)continue
    const r=roadAt(root,su,sv)
    if(r.kind!=='none'&&r.dist<r.halfW+10.5)continue
    plots.push(building(c,lot,'village','hamlet',su,sv,w,d,a,b,padY,{frontage:SHELF_V}))
  }
  return plots
}

function intersects(c,uMin,uMax,vMin,vMax){
  const [x,z]=padExtents(c)
  return c.su+x+4>=uMin&&c.su-x-4<=uMax&&c.sv+z+4>=vMin&&c.sv-z-4<=vMax
}

export function villagePlotsInBounds(root,uMin,uMax,vMin,vMax){
  const out=[]
  for(let i=Math.floor((uMin-65)/108);i<=Math.floor((uMax+65)/108);i++){
    const u=i*108+54
    const k=Math.round(u/P)
    for(let j=Math.ceil((vMin-250-AXIS_REACH)/P);j<=Math.floor((vMax+AXIS_REACH)/P);j++){
      const delta=u-siteU(root,k,j)
      const rank=settlementRank(root,k,j)
      if(rank!=='village'&&delta>=-392&&delta<=262)continue
      const c=countyPlan(root,k,j)
      for(const lot of cluster(root,c,i,u,rank,delta))
        if(intersects(lot,uMin,uMax,vMin,vMax))out.push(lot)
    }
  }
  return out
}

export function countyCompounds(root,k,j){return allocate(root,countyPlan(root,k,j)).pads}

export function compoundsInBounds(root,uMin,uMax,vMin,vMax){
  const out=[]
  for(let k=Math.ceil((uMin-215-SITE_U_REACH)/P);k<=Math.floor((uMax+360+SITE_U_REACH)/P);k++){
    for(let j=Math.ceil((vMin-355-AXIS_REACH)/P);j<=Math.floor((vMax+221+AXIS_REACH)/P);j++){
      if(settlementRank(root,k,j)==='village')continue
      if(uMax<siteU(root,k,j)-360||uMin>siteU(root,k,j)+215)continue
      for(const pad of allocate(root,countyPlan(root,k,j)).pads)
        if(intersects(pad,uMin,uMax,vMin,vMax))out.push(pad)
    }
  }
  return out.concat(villagePlotsInBounds(root,uMin,uMax,vMin,vMax))
}
