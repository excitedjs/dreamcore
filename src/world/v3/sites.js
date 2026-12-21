import {BASIN_PITCH as P} from './limits.js'
import {unit} from './seed.js'

export const SITE_U_REACH=300
export const AXIS_REACH=655
const sites=new Map()
// No lateral movement is shared between neighbouring catchments. At a
// given station at most this much compression is allowed, leaving space
// for two separate fans and a natural divide between them.
const reach=AXIS_REACH, drop=338

function site(root,k,j){
  const key=root.id+'/'+k+'/'+j
  let point=sites.get(key)
  if(point)return point
  const home=k===0&&j===0
  point={u:k*P+(home?0:Math.min(280,Math.round((2*unit(root,'divideSite',k,j)-1)*SITE_U_REACH))),
    fault:(unit(root,'valleyFloor',k,j)*2-1)*reach}
  if(sites.size>=4096)sites.delete(sites.keys().next().value)
  sites.set(key,point)
  return point
}
export function siteU(root,k,j){return site(root,k,j).u}

// Enclose each random offset between two one-sided envelopes. Both
// envelopes respect the minimum gap, hence their average does as well.
function section(root,k,j){
  const s=site(root,k,j)
  if(s.shift!==undefined)return s.shift
  let above=s.fault,below=s.fault
  for(let i=1;i*drop<2*reach;i++){
    above=Math.max(above,site(root,k,j-i).fault-i*drop)
    below=Math.min(below,site(root,k,j+i).fault+i*drop)
  }
  return s.shift=(above+below)*.5
}

// Bound the change along a single river as well. Longitudinal and
// transverse limits commute because max, min and averaging preserve order.
function control(root,k,j){
  const s=site(root,k,j)
  if(s.level!==undefined)return s.level
  const rise=384
  const own=section(root,k,j)
  let lo=own,hi=own
  for(let i=1;i*rise<2*reach;i++)for(const side of [-i,i]){
    const h=section(root,k+side,j)
    lo=Math.max(lo,h-i*rise)
    hi=Math.min(hi,h+i*rise)
  }
  return s.level=(lo+hi)*.5
}

export function valleyAxisV(root,j,u){
  const t=(u+5)/P,k=Math.floor(t),x=t-k,y=1-x
  const s=site(root,k,j)
  const [a,b,c,d]=s.knots??(s.knots=[control(root,k-1,j),control(root,k,j),
    control(root,k+1,j),control(root,k+2,j)])
  // Both bases are convex blends of the same sections at the same U.
  // The broad alluvial fan softens the grade at the basin head, while
  // the cubic spline carries a continuous bearing through it.
  const rise=b+((a-b)*y*y*y+(c-b)*(1+3*x+3*x*x-2*x*x*x)+(d-c)*x*x*x)/6
  const z=Math.min(1,Math.max(0,(x-.055)/.89))
  const tangent=z*z*(3-2*z)
  return j*P+.30*rise+.70*(b+(c-b)*tangent)
}
export function valleyRow(root,u,v){
  const j=Math.round(v/P), delta=v-valleyAxisV(root,j,u)
  if(2*Math.abs(delta)<P-drop)return j
  const other=delta>0?j+1:j-1
  return Math.abs(valleyAxisV(root,other,u)-v)<Math.abs(delta)?other:j
}
