// Fit whole frontages to the surveyed curb. Slabs sharing a gate have one
// rigid frame. Each detached shop or institution can take its own bearing.
import {streetV,crossStation} from './alignment.js'
import {child,unit,bits} from './seed.js'
import {siteU} from './sites.js'
import {BASIN_PITCH} from './limits.js'
import {roadRibbonsInBounds} from './roads.js'
import {commercialDistance,commercialProbability} from './commercial.js'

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
  const roads=[],crossings=new Map()
  const edge=(p,s)=>{
    const r=s*(p.halfW+1.36)
    return [p.u+r*p.nx,p.v+r*p.nv]
  }
  for(const rib of ribbons){
    if(rib.cross)crossings.set(rib.cross.id,rib.cross)
    for(let i=1;i<rib.pts.length;i++){
      const a=rib.pts[i-1],b=rib.pts[i]
      roads.push(polygon([edge(a,1),edge(a,-1),edge(b,-1),edge(b,1)]))
    }
    if(rib.cross)for(const p of [rib.pts[0],rib.pts.at(-1)])
      roads.push(rect(p.u,p.v,0,1,8.32,6))
  }
  return {roads,crossings}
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

export function alignFrontages(root,c,pads,foundation,plan,blocks,center){
  if(!pads.length)return
  const groups=new Map()
  for(const p of pads){
    const key=p.court?.id??p.id
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(p)
  }
  const {roads,crossings}=roadSpace(root,c)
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
  closeGaps(root,c,pads,foundation,plan,blocks,roads,crossings,center)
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
    const shop=p.kind==='commerce'||p.kind==='market'
    const width=shop?w:Math.min(w,p.large?10:6)
    index(rect(su+a*(d/2+6),sv+b*(d/2+6),a,b,width,12),true)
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
