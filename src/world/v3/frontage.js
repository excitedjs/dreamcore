// Fit whole frontages to the surveyed curb. Slabs sharing a gate have one
// rigid frame. Each detached shop or institution can take its own bearing.
import {streetV,crossStation} from './alignment.js'
import {child,unit,bits} from './seed.js'
import {siteU} from './sites.js'
import {BASIN_PITCH,Q} from './limits.js'
import {fromQ,toQ} from './frame.js'
import {blocksSidewalk,roadRibbonsInBounds,SIDEWALK_W,WALK_LIFT} from './roads.js'
import {heightAt} from './terrain.js'
import {commercialDistance,commercialProbability,shopApproaches} from './commercial.js'

const MAX_FRONTAGE_GAP=5.5
const MAX_CUT=.54, MAX_FILL=.58

function polygon(points){
  const us=points.map(p=>p[0]), vs=points.map(p=>p[1])
  const axes=points.map(([x,z],i)=>{
    const [u,v]=points[(i+1)%4],dx=u-x,dz=v-z
    const len=Math.hypot(dx,dz)||1
    return [-dz/len,dx/len]
  })
  return {points,axes,l:Math.min(...us),r:Math.max(...us),t:Math.min(...vs),b:Math.max(...vs)}
}
function rect(u,v,a,b,w,d){
  return polygon([[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>
    [u+(i*b*w+j*a*d)*.5,v+(j*b*d-i*a*w)*.5]))
}
const near=(a,b,r=0)=>a.r+r>b.l&&a.l-r<b.r&&a.b+r>b.t&&a.t-r<b.b
function separated(a,b){
  for(const [x,z] of a.axes){
    let lo=Infinity,hi=-Infinity,min=Infinity,max=-Infinity
    for(const p of a.points){
      const v=p[0]*x+p[1]*z
      if(v<lo)lo=v
      if(v>hi)hi=v
    }
    for(const p of b.points){
      const v=p[0]*x+p[1]*z
      if(v<min)min=v
      if(v>max)max=v
    }
    if(lo>=max||min>=hi)return true
  }
  return false
}
const overlaps=(a,b)=>near(a,b)&&!separated(a,b)&&!separated(b,a)

function roadSpace(root,c){
  const {ribbons}=roadRibbonsInBounds(root,c.seatU-400,c.seatU+300,c.seatV-466,c.seatV+365)
  const roads=[],crossings=new Map(),walks=new Map()
  const edge=(p,s,add=1.36)=>{
    const r=s*(p.halfW+add)
    return [p.u+r*p.nx,p.v+r*p.nv]
  }
  for(const rib of ribbons){
    if(rib.cross)crossings.set(rib.cross.id,rib.cross)
    const street=rib.axis==='ew'&&rib.id===`trunk/ew/${c.j}`?120:
      rib.axis==='back'&&rib.id.startsWith(`urban/back/${c.k}/${c.j}/`)?rib.offsetV:
      rib.cross?.id.startsWith(`urban/cross/${c.k}/${c.j}/`)?rib.cross.id:null
    if(street!==null&&!walks.has(street))walks.set(street,[])
    for(let i=1;i<rib.pts.length;i++){
      const a=rib.pts[i-1],b=rib.pts[i]
      roads.push(polygon([edge(a,1),edge(a,-1),edge(b,-1),edge(b,1)]))
      if(street===null||!a.isUrban&&!b.isUrban)continue
      for(const side of [-1,1]){
        if(blocksSidewalk(rib,a,b,side))continue
        const [u,v]=edge(a,side,SIDEWALK_W),[u1,v1]=edge(b,side,SIDEWALK_W)
        walks.get(street).push({u,v,du:u1-u,dv:v1-v,nu:side*a.nx,nv:side*a.nv,
          y0:fromQ(toQ(a.y)+toQ(WALK_LIFT)),y1:fromQ(toQ(b.y)+toQ(WALK_LIFT))})
      }
    }
    if(rib.cross)for(const p of [rib.pts[0],rib.pts.at(-1)])
      roads.push(rect(p.u,p.v,0,1,8.32,6))
  }
  return {roads,crossings,walks}
}

function frame(group){
  const {faceU:a,faceV:b}=group[0]
  let l=Infinity,r=-Infinity,t=Infinity,s=-Infinity
  for(const p of group){
    const x=b*p.su-a*p.sv,z=a*p.su+b*p.sv
    l=Math.min(l,x-p.w/2);r=Math.max(r,x+p.w/2)
    t=Math.min(t,z-p.d/2);s=Math.max(s,z+p.d/2)
  }
  const u=(b*(l+r)+a*(t+s))/2,v=(b*(t+s)-a*(l+r))/2
  return {group,u,v,a,b,w:r-l,d:s-t,shape:rect(u,v,a,b,r-l,s-t)}
}

// Shoot from the actual front edge along the gate's bearing, onto the
// rendered outer kerb. Side and stop-line clipping match the road stations.
function landing(p,walk,across){
  const {faceU:a,faceV:b}=p
  const u=p.su+a*p.d/2+b*across,v=p.sv+b*p.d/2-a*across
  let best=null
  for(const s of walk){
    if(a*s.nu+b*s.nv>=-.35)continue
    const det=a*s.dv-b*s.du
    if(Math.abs(det)<1e-7)continue
    const du=s.u-u,dv=s.v-v,t=(du*b-dv*a)/det
    if(t<0||t>1)continue
    const run=(du*s.dv-dv*s.du)/det
    if(run<-.025||run>MAX_FRONTAGE_GAP||(best&&run>=best.run))continue
    best={run,y:s.y0+t*(s.y1-s.y0)}
  }
  return best
}

// A long level court can meet several streets, and the narrow lots behind
// a shop may have no surveyed footway. Transfer the entrance elevations
// into the block subject to the available run between actual pad edges.
// A group is one rigid terrace, even if its slabs have different owners.
function tieNeighbours(lots){
  const links=[]
  const distance=(a,b)=>{
    const u=b.u-a.u,v=b.v-a.v
    const cos=Math.abs(a.a*b.a+a.b*b.b),sin=Math.abs(a.a*b.b-a.b*b.a)
    const gap=(p,q)=>Math.max(
      Math.abs(u*p.b-v*p.a)-(p.w+q.w*cos+q.d*sin)*.5,
      Math.abs(u*p.a+v*p.b)-(p.d+q.d*cos+q.w*sin)*.5)
    return Math.max(gap(a,b),gap(b,a))
  }
  const range=4
  lots.sort((a,b)=>a.shape.l-b.shape.l)
  for(let i=0;i<lots.length;i++){
    const a=lots[i]
    for(let j=i+1;j<lots.length;j++){
      const b=lots[j]
      if(b.shape.l>a.shape.r+range)break
      if(!near(a.shape,b.shape,range))continue
      const d=distance(a,b)
      if(d<=range)links.push({a,b,limit:toQ(Math.max(.025,d*.115))})
    }
  }
  // Project the lot heights onto the pairwise limits. Give an actual
  // doorway priority over the estimated floor of a back lot. At a hard
  // constraint the remaining rise belongs at the retaining wall.
  for(let pass=0;pass<8;pass++){
    let changed=false
    for(const {a,b,limit} of links){
      const high=a.y>b.y?a:b,low=high===a?b:a
      const excess=high.y-low.y-limit
      if(excess<=0)continue
      const up=low.hi-low.y,down=high.y-high.lo
      if(low.group[0].court&&low.entry&&excess<toQ(.12))continue
      const share=high.entry===low.entry ? .5 : high.entry ? 1 : 0
      const raise=Math.min(up,Math.max(excess-down,Math.round(excess*share)))
      const lower=Math.min(down,excess-raise)
      low.y+=raise
      high.y-=lower
      if(raise||lower)changed=true
    }
    if(!changed)break
  }
  for(const {group,y} of lots)for(const p of group)p.padY=fromQ(y)
}

function gradeFrontages(root,pads,walks){
  const lots=[]
  const groups=new Map()
  for(const p of pads){
    if(p.sector==='village')continue
    const key=p.court?.id??p.id
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(p)
  }
  for(const group of groups.values()){
    const gate=group[0].court?group.find(p=>p.court.gate):group[0]
    const walk=walks.get(gate?.frontage)
    const entry=gate&&walk&&landing(gate,walk,0)
    const lot=frame(group)
    const {u,v,a,b,w,d}=lot
    let minY=-Infinity,maxY=Infinity,dry=true
    for(const x of [-w/2,0,w/2])for(const z of [-d/2,0,d/2]){
      const ground=heightAt(root,u+b*x+a*z,v-a*x+b*z)
      if(ground.wet)dry=false
      minY=Math.max(minY,ground.bedY-MAX_CUT,ground.floodY+.48)
      maxY=Math.min(maxY,ground.bedY+MAX_FILL)
    }
    if(!dry)continue
    // A level bay can span a sloping street. Keep its ends near the same
    // kerb grade while centring the landing on the actual entrance.
    if(entry)for(const p of group){
      if(p.court&&!p.court.front)continue
      for(const across of [-p.w*.47,p.w*.47]){
        const edge=landing(p,walk,across)
        if(!edge)continue
        const step=Math.min(.24,.13+Math.max(0,edge.run)*.08)
        minY=Math.max(minY,edge.y-step)
        maxY=Math.min(maxY,edge.y+step+(p.court ? .134 : 0))
      }
    }
    const lo=Math.ceil(minY*Q), hi=Math.floor(maxY*Q)
    if(lo>hi)continue
    const target=entry?entry.y+Math.max(.012,Math.min(.023,(entry.run-.15)/12)):group[0].padY
    const y=Math.max(lo,Math.min(hi,toQ(target)))
    const slack=entry?toQ(.006):Infinity
    // A gated compound has a built-in 134 mm step. It can take that
    // rise at the gate if the uphill lots would otherwise be undercut.
    const climb=entry&&gate.court?toQ(.134):slack
    lots.push({...lot,entry:!!entry,y,lo:Math.max(lo,y-slack),hi:Math.min(hi,y+climb)})
  }
  tieNeighbours(lots)
}

export function alignFrontages(root,c,pads,foundation,center){
  if(!pads.length)return
  const groups=new Map()
  for(const p of pads){
    const key=p.court?.id??p.id
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(p)
  }
  const {roads,crossings,walks}=roadSpace(root,c)
  // Rotate campuses and shared courts first: individual shops can find room
  // around their rigid frames, whereas the reverse can pin a gate or campus
  // at an obsolete bearing.
  const priority=p=>p.group[0].large?2:p.group[0].court?1:0
  const lots=Array.from(groups.values(),frame).sort((a,b)=>priority(b)-priority(a))
  for(const lot of lots){
    const {group,u,v,a,b,w,d}=lot
    const street=group[0].frontage
    if(street==null)continue // Interior service-alley lots have no curb to align with.
    const cross=typeof street==='string'?crossings.get(street):null
    if(typeof street==='string'&&!cross)continue
    const center=cross?v:u
    const at=cross?x=>crossStation(cross,x).u:x=>streetV(root,c.j,x,street)
    const slope=(at(center+w/2)-at(center-w/2))/w
    // Campus placement may already have a surveyed bearing. Rotate by the
    // difference from that bearing rather than applying the curb angle twice.
    const bearing=Math.atan2(a,b)
    const sign=Math.sign(cross?a:b)
    const desired=cross?Math.atan2(sign,-sign*slope):Math.atan2(-sign*slope,sign)
    const target=Math.atan2(Math.sin(desired-bearing),Math.cos(desired-bearing))
    const distance=(at(center)-(cross?u:v))*(cross?a:b)
    const line=distance/Math.hypot(1,slope)-d/2-(street===120?5.92:4.35)
    const advance=Math.min(6,Math.max(0,line))
    const radius=Math.abs(target)*Math.hypot(w,d)/2+advance+4
    const obstacles=roads.filter(p=>near(p,lot.shape,radius))
    for(const other of lots)if(other!==lot&&near(other.shape,lot.shape,radius))obstacles.push(other.shape)
    // Try the true frontage first. On a tight corner reduce the turn only
    // as much as necessary to retain the street, the yard and its neighbours.
    search:for(const ratio of [1,.8,.6,.4,.25,.12,0]){
      const theta=target*ratio,ct=Math.cos(theta),st=Math.sin(theta)
      const fu=a*ct+b*st,fv=b*ct-a*st
      for(const shift of [0,-.45,.45,-1.2,1.2,-2.5,2.5]){
        for(const travel of [advance,advance*.5,0,-.4,-1,-2]){
          const su=u+travel*fu+shift*fv,sv=v+travel*fv-shift*fu
          const shape=rect(su,sv,fu,fv,w,d)
          if(obstacles.some(p=>overlaps(p,shape)))continue
          if(group[0].court){
            // The street can curve under the length of a shared court. Keep
            // its full front edge outside the sidewalk in the curb frame.
            const station=cross?sv:su
            const grade=(at(station+w/2)-at(station-w/2))/w
            const norm=Math.hypot(1,grade)
            const nx=cross?1/norm:-grade/norm,nv=cross?-grade/norm:1/norm
            const delta=Math.abs(at(station)-(cross?su:sv))/norm
            const setback=delta-d/2*Math.abs(fu*nx+fv*nv)-w/2*Math.abs(fv*nx-fu*nv)-(street===120?4.2:2.6)
            if(setback<=1)continue
          }
          const padY=foundation(root,su,sv,w,d,fu,fv)
          if(padY===null)continue
          lot.shape=shape
          for(const p of group){
            const x=p.su-u,z=p.sv-v
            p.su=su+x*ct+z*st
            p.sv=sv+z*ct-x*st
            p.padY=padY
            p.faceU=fu;p.faceV=fv
            p.yaw=Math.atan2(fu,fv)
          }
          break search
        }
      }
    }
  }
  if(center)subdivideCoreHousing(root,c,pads,center)
  return {roads,crossings,walks}
}

export function finishFrontages(root,c,pads,foundation,plan,blocks,center,{roads,crossings,walks}){
  closeGaps(root,c,pads,foundation,plan,blocks,roads,crossings,center)
  gradeFrontages(root,pads,walks)
}

// Behind the four shop corners land is shared by narrow, deep dwellings.
// Subdivide in the fitted pad frame so both households keep the original
// street or alley access. Retain cottage yards farther out and by the water.
function subdivideCoreHousing(root,c,pads,center){
  const count=pads.length
  for(let i=0;i<count;i++){
    const p=pads[i]
    if(p.kind!=='hamlet'||p.w<18||commercialDistance(root,c,center,p.su,p.sv)>140)continue
    const {faceU:a,faceV:b}=p
    const gap=1.25
    const cut=(unit(p.node,'partition')-.5)*3
    for(const side of [-1,1]){
      const node=child(p.node,'unit','house',side)
      const w=(p.w-gap)*.5-side*cut
      const d=10.5-unit(node,'depth')*.55
      const x=side*(p.w-w)*.5,z=(p.d-d)*.5-.6
      const house={...p,kind:'infill',node,id:node.id,use:'home',w,d,
        su:p.su+b*x+a*z,sv:p.sv-a*x+b*z,floors:2+bits(node,'floor')%2,
        buildingNode:child(child(node,'zone','home'),'building',0)}
      if(side===-1)pads[i]=house
      else pads.push(house)
    }
  }
}

// The broad lots leave narrow street returns, irregular wedges on bends and
// deep strips behind shops. Subdivide those residuals in the actual curb
// frame. A road, gated entrance or occupied plot is a hard exclusion.
function closeGaps(root,c,pads,foundation,plan,blocks,roads,crossings,center){
  const cells=new Map()
  function index(r,insert){
    for(let x=Math.floor(r.l/24);x<=Math.floor(r.r/24);x++)
      for(let z=Math.floor(r.t/24);z<=Math.floor(r.b/24);z++){
        const key=(x-Math.floor(c.seatU/24))*128+(z-Math.floor(c.seatV/24))
        let list=cells.get(key)
        if(insert){
          if(!list)cells.set(key,list=[])
          list.push(r)
        }else if(list)for(const obstacle of list)if(overlaps(r,obstacle))return true
      }
    return false
  }
  for(const r of roads)index(r,true)
  for(const p of pads){
    const {su,sv,faceU:a,faceV:b,w,d}=p
    const gap=commercialDistance(root,c,center,su,sv)<140?.83:1.4
    index(rect(su,sv,a,b,w+gap,d+gap),true)
    if(p.court&&!p.court.gate)continue
    // Rows and market halls have several doors. Single entrances,
    // including civic shops, only reserve the central approach for infill.
    if(p.kind==='commerce'||p.kind==='market'){
      for(const r of shopApproaches(p))index(rect(r.su,r.sv,r.faceU,r.faceV,r.w,r.d),true)
    }else{
      const width=Math.min(w,p.large?10:6)
      index(rect(su+a*(d/2+6),sv+b*(d/2+6),a,b,width,12),true)
    }
  }
  const origin=siteU(root,c.k,c.j)
  const lo=Math.max(origin-350,c.k*BASIN_PITCH-508)
  const hi=Math.min(origin+206,c.k*BASIN_PITCH+411)
  // Face the street. The front of the lot remains fixed as we try shallower
  // footprints. Keep a narrow service lane between rear buildings.
  function tryLot(u,v,a,b,run,key,station,side,street,interior){
    if(u<lo||u>hi)return 0
    const frontage=interior?undefined:street
    const offset=interior?0:typeof street==='string'?4.85:street===120?6.2:4.52
    const fits=(w,d)=>{
      const x=u-a*(offset+d/2),z=v-b*(offset+d/2)
      return !index(rect(x,z,a,b,w+.46,d+(interior?1.8:.46)),false)
    }
    if(!fits(4.4,3.6))return 0
    const node=child(key,'compound','return',station,side)
    const span=Math.min(run,6.1+unit(node,'width')*8.9)
    for(const w of [span,Math.min(span,9.5),6.6,5.25,4.4]){
      if(w>run||!fits(w,3.6))continue
      for(const d of [9.3+unit(node,'rear')*1.2,8.1,6.2,4.9,3.6]){
        if(!fits(w,d))continue
        const su=u-a*(offset+d/2),sv=v-b*(offset+d/2)
        if(su-(Math.abs(b)*w+Math.abs(a)*d)/2<lo||su+(Math.abs(b)*w+Math.abs(a)*d)/2>hi)continue
        const padY=foundation(root,su,sv,w,d,a,b)
        if(padY===null)continue
        const chance=commercialProbability(commercialDistance(root,c,center,su,sv))*.45
        const use=interior?(d<5||unit(node,'annex')<.35?'shed':'home'):
          unit(node,'store')<chance?'shop':d<5?'shed':'home'
        const floors=use==='shed'?1:1+bits(node,'levels')%(d>=6?3:2)
        const buildingNode=child(child(node,'zone',use),'building',0)
        pads.push({id:node.id,node,buildingNode,kind:'infill',sector:'oldStreet',countyName:c.name,use,
          faceU:a,faceV:b,yaw:Math.atan2(a,b),su,sv,padY,w,d,floors,cohort:bits(node,'cohort')%6,frontage})
        index(rect(su,sv,a,b,w+.45,d+(interior?1.8:.45)),true)
        return w
      }
    }
    return 0
  }
  function line(from,to,street,key,at,transverse,side){
    // Leave longer units on open runs, and allow a narrow return when
    // the next full-width shop would cross a gate or a street corner.
    for(let t=from+4.8,i=0;t<to-2.2;i++){
      const delta=(at(t+3)-at(t-3))/6, inv=side/Math.hypot(1,delta)
      const w=tryLot(transverse?at(t):t,transverse?t:at(t),
        transverse?inv:-delta*inv,transverse?-delta*inv:inv,
        2*Math.min(t-from,to-t),key,Math.round(t*100),side,street,false)
      t+=w?w/2+3.75+unit(key,'next',i,side)*3.35:1.75
    }
  }
  // Develop the side of each street that fronts the built district. Avoid
  // the river side of the quay and the open land outside the final ward.
  for(const s of plan.streets){
    const at=u=>streetV(root,c.j,u,s.v)
    for(const side of [-1,1]){
      if(s.v===plan.bank&&side===1||s.v===plan.opposite&&side===-1)continue
      if(!plan.bands.some(b=>(side===1?b.to:b.from)===s.v))continue
      const start=s.lo-(s.v===120?19:0),end=s.hi+(s.v===120?19:0)
      line(start,end,s.v,child(child(c.node,'sector','oldStreet'),'district','street',s.v),at,false,side)
    }
  }
  for(const link of plan.crossings){
    const cross=crossings.get(link.id)
    if(!cross||link.bridge)continue
    const at=v=>crossStation(cross,v).u
    const key=child(child(c.node,'sector','oldStreet'),'district','cross',link.from,link.u)
    for(const side of [-1,1])line(cross.vLo+1,cross.vHi-1,link.id,key,at,true,side)
  }
  for(const block of blocks){
    const {left,right,top,bottom}=block.rect
    if(right-left<5||bottom-top<5)continue
    const sign=unit(block.node,'serviceLane')<.5?1:-1
    const core=block.crossSide!==0
    for(let v=top+4,i=0;v<=bottom-4;v+=core?1.25:4){
      for(let u=left+3;u<right-2.2;i++){
        const w=tryLot(u,v+sign*2,0,sign,2*Math.min(u-left,right-u),block.node,i,sign,null,true)
        u+=w?w/2+4.9:core?1.25:3.8
      }
    }
  }
}
