import {FX,M,triangle} from '../geometry.js'
import {countyNode} from './county.js'
import {fromQ,toQ} from './frame.js'
import {BASIN_PITCH,CELL_TICKS} from './limits.js'
import {roadAt} from './roads.js'
import {child,unit} from './seed.js'
import {AXIS_REACH,valleyRow} from './sites.js'
import {heightAt,slopeAt} from './terrain.js'
import {valleyAxisV,watershedAt} from './watershed.js'
import {isUrbanPavedAt,padContains} from './zoning.js'

const CONTOURS=[33,57,91,141,168,196,224,254,282,309]
const CANAL_CONTOURS=new Set([2,4,6])
const PLOT_PITCH=49
const MAX_GRADE=.12
const STREAM_SETBACK=3
const NORTH_FRINGE=219, SOUTH_FRINGE=267, FRINGE_SWAY=24
const TAU=2*Math.PI
const EMPTY={styleAt:()=>null,plantedAt:()=>false,emit:()=>{}}
const WATER={col:0x526b60,mat:M.plain,fx:FX.pool}
const TOWPATH={col:0x958261,mat:M.soil,fx:0}
const BUND={col:0x89754e,mat:M.soil,fx:0}
const GRASS_BANK={col:0x677445,mat:M.moss,fx:0}
const MUD_BANK={col:0x645c42,mat:M.soil,fx:0}
const CROPS=[
  {col:0x6a6a49,mat:M.soil,fx:FX.wet,shoot:0x859a42,height:.31,across:.90,along:.72}, // transplanted seedlings
  {col:0x647e39,mat:M.moss,fx:0,shoot:0x829a43,height:.55,across:1.0,along:.79},
  {col:0x7c8746,mat:M.moss,fx:0,shoot:0x9e9b51,height:.69,across:1.04,along:.79},
  {col:0x857753,mat:M.soil,fx:0,shoot:0x9a8758,height:.16,across:1.1,along:.94}, // cut rice stubble
]

function tint(col,multiplier){
  const r=Math.round((col>>16)*multiplier), g=Math.round((col>>8&255)*multiplier), b=Math.round((col&255)*multiplier)
  return (r<<16)|(g<<8)|b
}

// Intersect a polygon with a linear scalar field on its source ground triangle.
// Vertices are tile-local metres with barycentric coordinates for the other cuts.
function clip(poly,values,threshold,sign=1){
  if(!poly.length)return poly
  const value=p=>sign*(values[0]+(values[1]-values[0])*p[3]+(values[2]-values[0])*p[4]-threshold)
  const out=[]
  let a=poly.at(-1), da=value(a)
  for(const b of poly){
    const db=value(b)
    if((da>=0)!==(db>=0)){
      const t=da/(da-db)
      out.push(a.map((x,i)=>x+(b[i]-x)*t))
    }
    if(db>=0)out.push(b)
    a=b; da=db
  }
  return out
}

function strip(poly,values,lo,hi){
  if(Math.min(...values)>=hi||Math.max(...values)<=lo)return []
  return clip(clip(poly,values,lo),values,hi,-1)
}

function emitBand(poly,values,lo,hi,liftLo,liftHi,style){
  const band=strip(poly,values,lo,hi)
  if(band.length<3)return
  const points=band.map(([x,y,z,s,t])=>{
    const f=(values[0]+(values[1]-values[0])*s+(values[2]-values[0])*t-lo)/(hi-lo)
    return [x,y+liftLo+(liftHi-liftLo)*f,z]
  })
  for(let i=1;i<points.length-1;i++)triangle(points[0],points[i],points[i+1],style.col,style.mat,style.fx)
}

function emitBund(poly,values){
  emitBand(poly,values,-.39,.39,.066,.066,BUND)
  emitBand(poly,values,-.84,-.39,.002,.066,GRASS_BANK)
  emitBand(poly,values,.39,.84,.066,.002,GRASS_BANK)
}

// The scalar has a nominal 1.42 m water half-width. Normalizing each lattice
// vertex lets width meander without a discontinuity at triangle or tile edges.
function emitCanal(poly,values){
  emitBand(poly,values,-1.42,1.42,.012,.012,WATER)
  emitBand(poly,values,-2.06,-1.42,.092,.012,MUD_BANK)
  emitBand(poly,values,1.42,2.06,.012,.092,MUD_BANK)
  emitBand(poly,values,-2.68,-2.06,.092,.092,TOWPATH)
  emitBand(poly,values,2.06,2.48,.092,.092,GRASS_BANK)
  emitBand(poly,values,-3.14,-2.68,.002,.092,GRASS_BANK)
  emitBand(poly,values,2.48,2.92,.092,.002,GRASS_BANK)
}

// Full-ring only rice clumps, with the bases buried in the finished mesh. Each blade
// has a narrow split base, a tapered bent tip and the existing two-sided blade shading.
function shoot([x,y,z],angle,height,col,blades){
  for(let i=0;i<blades;i++){
    const a=angle+i*TAU/blades, dx=Math.cos(a), dz=Math.sin(a)
    const reach=.07+height*(.22+i*.045), w=.045+height*.055
    const p=[x+dx*reach*.40,y+height*.58,z+dz*reach*.40]
    const tip=[x+dx*reach,y+height*(1-i*.086),z+dz*reach]
    const midL=[p[0]-dz*w,p[1],p[2]+dx*w], midR=[p[0]+dz*w,p[1],p[2]-dx*w]
    triangle([x,y-.014,z],midL,midR,col,M.plain,FX.blade,0,[.5,1,0,.42,1,.42])
    triangle(midL,tip,midR,col,M.plain,FX.blade,0,[0,.42,.5,0,1,.42])
  }
}

export function createFarmland(survey,bounds,compounds,full){
  const {root,frame}=survey
  const {x0,x1,z0,z1,cx,cz}=bounds
  const closed=[frame.pointToSurvey(x0,z0),frame.pointToSurvey(x1,z1)]
  const vLo=fromQ(Math.min(closed[0][1],closed[1][1])), vHi=fromQ(Math.max(closed[0][1],closed[1][1]))
  const uMid=fromQ(closed[0][0]*.5+closed[1][0]*.5)
  const centreRow=valleyRow(root,uMid,(vLo+vHi)*.5)
  const nominalV=centreRow*BASIN_PITCH
  if(vLo>nominalV+AXIS_REACH+SOUTH_FRINGE+FRINGE_SWAY||vHi<nominalV-AXIS_REACH-NORTH_FRINGE-FRINGE_SWAY)return EMPTY

  const phases=new Map(), plots=new Map(), cuts=new Map()
  const blockedSamples=new Map(), clearCells=new Map()

  // The same ground cell controls terrain paint, the draped strips and rice roots.
  // Sample road shoulders and seasonal banks on a 1.5 m lattice with an apron
  // for grid corners and leaves overhanging the cell.
  function clearOfRoadAndStream(x,z){
    const key=`${x}/${z}`
    if(clearCells.has(key))return clearCells.get(key)
    const step=CELL_TICKS/2
    for(let j=-1;j<=3;j++)for(let i=-1;i<=3;i++){
      const sampleX=x+i*step, sampleZ=z+j*step, sampleKey=`${sampleX}/${sampleZ}`
      if(!blockedSamples.has(sampleKey)){
        const [u,v]=frame.pointToSurvey(sampleX,sampleZ).map(fromQ)
        const rd=roadAt(root,u,v)
        const road=rd.kind!=='none'&&rd.dist<=Math.max(rd.shoulderW,rd.halfW+1.6)
        blockedSamples.set(sampleKey,road||watershedAt(root,u,v).streamBank<=STREAM_SETBACK)
      }
      if(blockedSamples.get(sampleKey)){
        clearCells.set(key,false)
        return false
      }
    }
    clearCells.set(key,true)
    return true
  }

  // A vertex on a blocked cell belongs to the setback even when its own
  // triangle is clear. Both incident tiles then cut a shared edge identically.
  function clearVertex(x,z){
    return clearOfRoadAndStream(x-CELL_TICKS,z-CELL_TICKS)&&clearOfRoadAndStream(x-CELL_TICKS,z)
      &&clearOfRoadAndStream(x,z-CELL_TICKS)&&clearOfRoadAndStream(x,z)
  }

  const phaseFor=(row,side)=>{
    const key=`${row}/${side}`
    if(!phases.has(key))phases.set(key,[unit(root,'paddyContour',row,side)*TAU,unit(root,'paddyBank',row,side)*TAU])
    return phases.get(key)
  }
  const contour=(u,idx,phase)=>CONTOURS[idx]+5.8*Math.sin(u/75+phase[0]+idx*.44)
    +2.9*Math.sin(u/26+phase[1]+idx*.71)+1.3*Math.sin(u/11+phase[0]-idx*.29)
  const canalWidth=(u,idx,phase)=>1.42+.28*Math.sin(u/23+phase[1]+idx)
  const margin=(u,idx,phase)=>CANAL_CONTOURS.has(idx)?canalWidth(u,idx,phase)*2.26:.93
  const districtFor=(u,row,side,band)=>child(child(countyNode(root,Math.round(u/BASIN_PITCH),row),'sector','alluvial',side),
    'district',band,Math.floor(u/196))

  function cutAt(row,side,band,col,d,lo,hi){
    const key=`${row}/${side}/${band}/${col}`
    let data=cuts.get(key)
    if(!data){
      const u=col*PLOT_PITCH
      const node=districtFor(u,row,side,band)
      data={u:u+(unit(node,'paddyBundOffset',col)-.5)*26,
        slant:(unit(node,'paddyBundSlant',col)-.5)*.79, bend:(unit(node,'paddyBundBend',col)-.5)*5}
      cuts.set(key,data)
    }
    const t=(d-lo)/(hi-lo)
    return data.u+(d-(lo+hi)*.5)*data.slant+data.bend*Math.sin(Math.PI*t)
  }

  function plotFor(row,side,band,col){
    const key=`${row}/${side}/${band}/${col}`
    if(!plots.has(key)){
      const u=(col+.5)*PLOT_PITCH
      const planting=child(child(districtFor(u,row,side,band),'compound','holding',Math.floor(col/2)),'zone','paddy',col)
      const stage=unit(planting,'cropStage')
      const kind=stage<.28?0:stage<.70?1:stage<.90?2:3
      const {col:baseCol,mat,fx}=CROPS[kind]
      const colTint=tint(baseCol,.95+.10*unit(planting,'cropTone'))
      plots.set(key,{key,row,side,band,col,u,planting,kind,style:{col:colTint,mat,fx},slant:(unit(planting,'rowSlant')-.5)*.30})
    }
    return plots.get(key)
  }

  function coordinates(u,v){
    const row=valleyRow(root,u,v)
    const rel=v-valleyAxisV(root,row,u)
    const side=rel<0?-1:1, d=Math.abs(rel)
    return {u,v,row,side,d,phase:phaseFor(row,side)}
  }

  function parcel(p){
    const {u,row,side,d,phase}=p
    const end=side<0?7:9
    let lo=contour(u,0,phase)
    if(d<lo)return null
    for(let n=1;n<=end;n++){
      const hi=contour(u,n,phase)
      if(d<hi){
        const band=n-1
        let col=Math.floor(u/PLOT_PITCH)
        let cutLo=cutAt(row,side,band,col,d,lo,hi)
        let cutHi=cutAt(row,side,band,col+1,d,lo,hi)
        if(u<cutLo){
          col--; cutHi=cutLo; cutLo=cutAt(row,side,band,col,d,lo,hi)
        }else if(u>=cutHi){
          col++; cutLo=cutHi; cutHi=cutAt(row,side,band,col+1,d,lo,hi)
        }
        return {plot:plotFor(row,side,band,col),lo,hi,cutLo,cutHi}
      }
      lo=hi
    }
    return null
  }

  function fringeClearance({u,d,side,phase}){
    const outer=side<0?NORTH_FRINGE:SOUTH_FRINGE
    return outer+13*Math.sin(u/59+phase[1])+11*Math.sin(u/116+phase[0])-d
  }

  function eligible(p,base){
    const {u,v,d}=p
    if(d<29||base?.grad12>MAX_GRADE)return false
    const h=heightAt(root,u,v)
    if(h.wet||h.bedY<h.stageY+.74||h.ws.channelD<h.ws.halfW+20)return false
    if(isUrbanPavedAt(root,u,v))return false
    if(compounds.some(pad=>padContains(pad,u,v,3)))return false
    return slopeAt(root,u,v).grad12<=MAX_GRADE
  }

  function query(u,v,base){
    const p=coordinates(u,v)
    if(fringeClearance(p)<0||!eligible(p,base))return null
    const [x,z]=frame.pointToDisplay(toQ(u),toQ(v))
    if(!clearOfRoadAndStream(Math.floor(x/CELL_TICKS)*CELL_TICKS,Math.floor(z/CELL_TICKS)*CELL_TICKS))return null
    const area=parcel(p)
    return area?{...area,p}:null
  }

  function styleAt(u,v,base){
    return query(u,v,base)?.plot.style??null
  }

  function plantedAt(u,v){
    return query(u,v)!==null
  }

  function emit(groundTriangles){
    const byCell=new Map(), samples=new Map(), plantingBounds=new Map()
    function vertex(xQ,zQ){
      const key=`${xQ}/${zQ}`
      if(!samples.has(key)){
        const [uQ,vQ]=frame.pointToSurvey(xQ,zQ)
        const p=coordinates(fromQ(uQ),fromQ(vQ))
        samples.set(key,{p,fringe:fringeClearance(p)})
      }
      return samples.get(key)
    }

    for(const tri of groundTriangles){
      const verts=tri.map(([x,,z])=>vertex(x,z))
      const samples=verts.map(s=>s.p)
      const {row,side,phase}=samples[0]
      if(samples.some(p=>p.row!==row||p.side!==side))continue
      const fringe=verts.map(s=>s.fringe)
      if(fringe.every(d=>d<0))continue
      if(verts.some(s=>!(s.ok??=eligible(s.p))))continue
      const centre=coordinates(samples.reduce((s,p)=>s+p.u/3,0),samples.reduce((s,p)=>s+p.v/3,0))
      if(!eligible(centre))continue
      const ix=Math.floor((Math.min(...tri.map(p=>p[0]))-x0)/CELL_TICKS)
      const iz=Math.floor((Math.min(...tri.map(p=>p[2]))-z0)/CELL_TICKS)
      if(!clearOfRoadAndStream(x0+ix*CELL_TICKS,z0+iz*CELL_TICKS))continue
      const poly=tri.map(([x,y,z],i)=>[fromQ(x-cx),fromQ(y),fromQ(z-cz),+(i===1),+(i===2)])
      const setbacks=tri.map(([x,,z])=>clearVertex(x,z)?1:-1)
      let visible=setbacks.every(d=>d>0)?poly:clip(poly,setbacks,0)
      // Clip through the wavering cultivated fringe on the shared ground edge,
      // even where a tributary opens more level ground around its upper reach.
      if(fringe.some(d=>d<0))visible=clip(visible,fringe,0)
      if(visible.length<3)continue
      const [a,b,c]=poly
      const det=(b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2])
      if(Math.abs(det)<1e-7)continue
      const gx=((b[1]-a[1])*(c[2]-a[2])-(c[1]-a[1])*(b[2]-a[2]))/det
      const gz=((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/det
      if(Math.hypot(gx,gz)>MAX_GRADE)continue

      const end=side<0?7:9
      const edges=CONTOURS.slice(0,end+1).map((_,idx)=>samples.map(p=>p.d-contour(p.u,idx,phase)))
      for(let idx=1;idx<=end;idx++){
        if(CANAL_CONTOURS.has(idx))emitCanal(visible,edges[idx].map((d,i)=>d*1.42/canalWidth(samples[i].u,idx,phase)))
        else emitBund(visible,edges[idx])
      }
      for(let band=0;band<end;band++){
        if(Math.max(...edges[band])<0||Math.min(...edges[band+1])>0)continue
        // Terminate transverse bunds at the outside edge of the adjoining towpath.
        const lower=edges[band].map((d,i)=>d-margin(samples[i].u,band,phase))
        const upper=edges[band+1].map((d,i)=>d+margin(samples[i].u,band+1,phase))
        const land=clip(clip(visible,lower,0),upper,0,-1)
        if(land.length<3)continue
        const c0=Math.round((centre.u-22)/PLOT_PITCH), c1=Math.round((centre.u+22)/PLOT_PITCH)
        for(let col=c0;col<=c1;col++){
          const values=samples.map((p,i)=>p.u-cutAt(row,side,band,col,p.d,p.d-edges[band][i],p.d-edges[band+1][i]))
          emitBund(land,values)
        }
      }
      if(!full)continue

      const key=ix+':'+iz
      if(!byCell.has(key))byCell.set(key,[])
      byCell.get(key).push({poly,det,gx,gz,setbacks})
      for(const point of [...samples,centre]){
        const area=parcel(point)
        if(!area)continue
        const {plot}=area
        if(!plantingBounds.has(plot.key))plantingBounds.set(plot.key,{plot,minU:Infinity,maxU:-Infinity,minR:Infinity,maxR:-Infinity})
        const span=plantingBounds.get(plot.key)
        for(const p of samples){
          const r=p.d-contour(p.u,plot.band,phase)-plot.slant*(p.u-plot.u)
          span.minU=Math.min(span.minU,p.u); span.maxU=Math.max(span.maxU,p.u)
          span.minR=Math.min(span.minR,r); span.maxR=Math.max(span.maxR,r)
        }
      }
    }

    for(const {plot,minU,maxU,minR,maxR} of plantingBounds.values()){
      const {row,side,band,planting,kind}=plot
      const phase=phaseFor(row,side), crop=CROPS[kind]
      for(let i=Math.floor((minU-1-plot.u)/crop.along);i<=Math.ceil((maxU+1-plot.u)/crop.along);i++){
        for(let j=Math.floor((minR-1)/crop.across);j<=Math.ceil((maxR+1)/crop.across);j++){
          const wear=unit(planting,'hill',i,j)
          if(wear<(kind===3?.28:.065))continue
          const jitter=unit(planting,'hillOffset',i,j)-.5
          const u=plot.u+crop.along*(i+(j%2)*.13+jitter*.27)
          const r=crop.across*(j+(wear-.5)*.27)
          const d=r+contour(u,band,phase)+plot.slant*(u-plot.u)
          if(fringeClearance({u,d,side,phase})<0)continue
          const v=valleyAxisV(root,row,u)+side*d
          const [xQ,zQ]=frame.pointToDisplay(toQ(u),toQ(v))
          if(xQ<x0||xQ>=x1||zQ<z0||zQ>=z1)continue
          const cell=byCell.get(Math.floor((xQ-x0)/CELL_TICKS)+':'+Math.floor((zQ-z0)/CELL_TICKS))
          if(!cell)continue
          const area=parcel({u,v,row,side,d,phase})
          if(!area||area.plot!==plot)continue
          if(d-area.lo<margin(u,band,phase)+.26||area.hi-d<margin(u,band+1,phase)+.26)continue
          if(u-area.cutLo<1.08||area.cutHi-u<1.08)continue
          const x=fromQ(xQ-cx), z=fromQ(zQ-cz)
          for(const {poly:[a,b,c],det,gx,gz,setbacks:[r0,r1,r2]} of cell){
            const dx=x-a[0], dz=z-a[2]
            const s=(dx*(c[2]-a[2])-dz*(c[0]-a[0]))/det
            const t=((b[0]-a[0])*dz-(b[2]-a[2])*dx)/det
            if(s<0||t<0||s+t>1||r0+(r1-r0)*s+(r2-r0)*t<0)continue
            shoot([x,a[1]+dx*gx+dz*gz,z],wear*TAU,crop.height*(.83+wear*.22),tint(crop.shoot,.91+wear*.17),kind===3?2:3)
            break
          }
        }
      }
    }
  }

  return {styleAt,plantedAt,emit}
}
