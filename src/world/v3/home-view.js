// Select a view from the actual seat crossing, never a new spawn location.
// Candidate directions follow surveyed street arms; pads and active solid
// boxes reject close obstructions before visible frontages are scored.
import {unit} from './seed.js'
import {toQ,fromQ} from './frame.js'
import {streetFrame,crossStation} from './alignment.js'
import {townPlan} from './plan.js'
import {countyCompounds} from './zoning.js'

// Select among already-safe directions; if none contain a readable retail
// frontage, keep the original safe choice rather than looking into open road.
export function selectHomeView(candidates,original){
  const reference=original?.originalScore>=.35?original:null
  let best=null
  for(const candidate of candidates){
    if(candidate.retail<.25)continue
    const keepsLandmark=reference&&[...candidate.landmarks].some(id=>reference.landmarks.has(id))
    const score=candidate.score+(keepsLandmark?1.2:0)
    if(!best||score>best.score)best={score,view:candidate.view}
  }
  return best&&best.score>=.35?best.view:reference?.view??null
}

export function homeView({survey,seatV,collision=[],originXQ=0,originZQ=0}){
  const {root,home,frame}=survey, u=home.seatU,v=seatV
  const plan=townPlan(root,home.k,home.j)
  const f=streetFrame(root,home.j,u,120)
  const arms=[[f.tx,f.tz],[-f.tx,-f.tz]]
  for(const c of plan.crossings){
    if(c.bridge||c.from!==120&&c.to!==120)continue
    const at=c.from===120?c.u:c.endU
    if(Math.abs(at-u)>1e-6)continue
    const direction=c.from===120?1:-1
    const sample=crossStation({...c,vLo:0,vHi:Math.abs(c.to-c.from)},Math.abs(c.to-c.from)*.5)
    const du=sample.du*direction,dv=direction,len=Math.hypot(du,dv)
    arms.push([du/len,dv/len])
  }
  const pads=countyCompounds(root,home.k,home.j).filter(p=>Math.hypot(p.su-u,p.sv-v)<95)
  const originY=home.seatY??0
  const [qx,qz]=frame.pointToDisplay(toQ(u),toQ(v))
  const wx=fromQ(qx-originXQ),wz=fromQ(qz-originZQ)
  const hits=(x,z,dx,dz,halfX,halfZ,reach)=>{
    let lo=2,hi=reach
    for(const [p,d,h] of [[x,dx,halfX],[z,dz,halfZ]]){
      if(Math.abs(d)<1e-9){if(Math.abs(p)>h)return false;continue}
      const a=(-h-p)/d,b=(h-p)/d
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b))
      if(lo>hi)return false
    }
    return true
  }
  const obstructed=(dx,dz,reach)=>{
    for(const p of pads){
      const x=u-p.su,z=v-p.sv,a=p.faceU??0,b=p.faceV??1
      if(hits(x*b-z*a,x*a+z*b,dx*b-dz*a,dx*a+dz*b,p.w/2+.3,p.d/2+.3,reach))return true
    }
    const [vx,vz]=frame.vecToDisplay(dx,dz)
    // Continuous ray-box intersection catches thin poles between sample
    // stations; ignore solids above or below eye level.
    for(const [cx,cy,cz,w,h,d,c,s] of collision){
      if(cy-h>originY+1.7||cy+h<originY+1.3)continue
      const xx=c*(wx-cx)-s*(wz-cz),zz=s*(wx-cx)+c*(wz-cz)
      if(hits(xx,zz,c*vx-s*vz,s*vx+c*vz,w+.2,d+.2,reach))return true
    }
    return false
  }
  const candidates=[]
  let original=null
  for(let i=0;i<arms.length;i++)for(const angle of [-.50,-.32,0,.32,.50]){
    const [ax,az]=arms[i],cs=Math.cos(angle),sn=Math.sin(angle)
    const dx=ax*cs-az*sn,dz=ax*sn+az*cs
    // The pedestrian can continue along the surveyed arm, independently of
    // looking toward a shop corner or leafy edge. Only the first eight metres
    // of the viewing ray must be empty; a frontage beyond it is a focal point.
    if(obstructed(ax,az,24)||obstructed(dx,dz,8))continue
    let originalScore=angle===0?0:.65
    let retail=0,publicSpace=0,landmark=0,wall=0,far=0
    const kinds=new Set(),landmarks=new Set()
    for(const p of pads){
      const x=p.su-u,z=p.sv-v,along=x*dx+z*dz,lateral=x*dz-z*dx
      if(along<10||along>80||Math.abs(lateral)>along*.9+8)continue
      // Read the frontage, not an unarticulated back wall.
      const faces=(u-p.su)*(p.faceU??0)+(v-p.sv)*(p.faceV??1)
      if(faces<=0)continue
      const dist=Math.hypot(x,z),weight=Math.max(0,1-dist/105)
      if(['commerce','market','civicShop','cinema','hospital','school'].includes(p.kind))
        originalScore+=weight*(p.kind==='commerce'?1:1.3)*(1+.5*Math.max(0,1-Math.abs(lateral)/25))
      const limit=along*.75+7
      if(Math.abs(lateral)>limit)continue
      if(Math.abs(lateral)<limit&&['market','civicShop','cinema','hospital','school','park'].includes(p.kind))landmarks.add(p.id)
      if(['commerce','market','civicShop'].includes(p.kind)){
        retail+=weight;kinds.add(p.kind)
        if(along>35)far=Math.max(far,weight)
      }
      if(['cinema','hospital','school'].includes(p.kind)){landmark=Math.max(landmark,weight);kinds.add(p.kind)}
      if(p.kind==='park'&&p.frontage!=null){publicSpace=Math.max(publicSpace,weight);kinds.add('park')}
      if((p.openBlock?.floors??p.floors??0)>=4){
        const span=Math.max(1,p.w*Math.abs((p.faceV??1)*dz+(p.faceU??0)*dx)+
          p.d*Math.abs((p.faceU??0)*dz-(p.faceV??1)*dx))
        wall+=Math.atan2(span*.5,Math.max(1,dist))*weight
      }
    }
    originalScore+=unit(home.node,'homeView',i,Math.round(angle*100))*.35
    const view={lookU:u+dx*48,lookV:v+dz*48,lookYOff:3.2,approachU:u+ax*24,approachV:v+az*24}
    const entry={view,originalScore,landmarks,retail,
      score:Math.min(retail,2)*1.1+landmark*2.2+publicSpace*2.6+far*.8+
        Math.min(kinds.size,3)*.35-Math.min(wall,2.5)*.9+(angle===0?0:.35)+
        unit(home.node,'homeLayeredView',i,Math.round(angle*100))*.65}
    candidates.push(entry)
    if(!original||originalScore>original.originalScore)original=entry
  }
  return selectHomeView(candidates,original)
}
