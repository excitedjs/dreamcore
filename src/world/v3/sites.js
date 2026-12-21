// Indices address independent catchments. Only the streaming and seed
// addresses use the nominal pitch; the valley floor and town share a site.
import {BASIN_PITCH as P} from './limits.js'
import {unit} from './seed.js'

export const SITE_U_REACH=300
const MEANDER=397
export const AXIS_REACH=186+MEANDER

// A regional fold sweeps several catchments together. This common component
// cancels from inter-valley clearance, even on a narrow mountain pass.
export function regionalDrift(root,u){
  const w=u/(1080+(root.a>>>23))
  const z=u/(1690+(root.b>>>22))
  const bend=220*Math.sin(w)*Math.sin(z+.05)+177*Math.sin(z)**2*Math.sin(.73*w)
  return bend*((root.b&1)?-1:1)
}
export function valleyRow(root,u,v){
  return Math.round((v-regionalDrift(root,u))/P)
}
const sites=new Map()

function site(root,k,j){
  const key=`${root.id}/${k}/${j}`
  let point=sites.get(key)
  if(point)return point
  const draw=(name,reach)=>{
    if(k===0&&j===0)return 0
    return Math.round((2*unit(root,name,k,j)-1)*reach)
  }
  point={u:k*P+Math.min(280,draw('divideSite',SITE_U_REACH)),offset:draw('valleyFloor',146)}
  if(sites.size>=1024)sites.delete(sites.keys().next().value)
  sites.set(key,point)
  return point
}
export function siteU(root,k,j){return site(root,k,j).u}

// Hold the broad valley floor near the town, then interpolate the rise or
// fall across the intercity reach. Sample the same two sites on either side
// of a catchment boundary, including at negative coordinates.
export function valleyShift(root,j,u){
  const k=Math.round(u/P),c=site(root,k,j)
  const delta=u-c.u
  if(delta>=-100&&delta<=88)return c.offset
  const n=site(root,k+(delta<0?-1:1),j)
  const t=Math.min(1,(Math.abs(delta)-(delta<0?100:88))/(Math.abs(n.u-c.u)-188))
  return c.offset+(n.offset-c.offset)*t*t*(3-2*t)
}
