// A shared two-tenant shelter following each actual frontage transform.
import {quad,rod,M,FX} from '../../geometry.js'

const colours={canvas:[0x9a4a3b,0xd8ccb3],metal:[0x667870,0x879187]}
const point=(l,x,z)=>{
  const c=Math.cos(l.syaw),s=Math.sin(l.syaw)
  return [l.sx+c*x+s*z,l.sz-s*x+c*z]
}
// Return null before suppressing the authored canopies if any projection
// would leave the pad or if the joined edges are too far apart.
export function shadeRun(comp,layouts,run){
  if(!run||run.count!==2||!Number.isInteger(run.start)||run.start<0||!Number.isFinite(run.seed)||!colours[run.style]||comp.corner||comp.kind!=='commerce'||comp.frontage==null)return null
  const pair=layouts.slice(run.start,run.start+2)
  if(pair.length!==2||pair.some(l=>l.cornerWing||!Number.isFinite(l.sx)||!Number.isFinite(l.syaw)||!Number.isFinite(l.sz)||!Number.isFinite(l.w)||l.w<=1.2||!Number.isFinite(l.sh?.seed)||!Number.isFinite(l.sh?.family)||typeof l.sh?.variant!=='string'))return null
  const samples=pair.map(l=>{
    const left=-l.w/2+.60,right=l.w/2-.60
    return {l,left,right,back:[point(l,left,3.56),point(l,right,3.56)],front:[point(l,left,4.55),point(l,right,4.55)]}
  })
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
  if(samples[0].back[1][0]>=samples[1].back[0][0]||samples[0].front[1][0]>=samples[1].front[0][0])return null
  if(distance(samples[0].back[1],samples[1].back[0])>1.45||distance(samples[0].front[1],samples[1].front[0])>1.45)return null
  if(samples.flatMap(s=>[...s.back,...s.front]).some(([x,z])=>Math.abs(x)>(comp.w??19.8)/2||Math.abs(z)>(comp.d??16.4)/2))return null
  return {samples,style:run.style,seed:run.seed>>>0}
}
const v=(p,y)=>[p[0],y,p[1]]
export function emitShadeRun(run,proxy=false){
  if(!run)return
  const {samples,style,seed}=run, palette=colours[style]
  const backY=2.86,frontY=2.42,mat=style==='canvas'?M.plain:M.iron,fx=style==='canvas'?FX.canvas:0
  for(const s of samples){
    const n=proxy?1:Math.ceil((s.right-s.left)/(style==='canvas'?1.2:2.4))
    for(let i=0;i<n;i++){
      const a=s.left+(s.right-s.left)*i/n,b=s.left+(s.right-s.left)*(i+1)/n
      const striped=style==='canvas'&&((seed>>>3)%4!==0)
      const c=palette[striped?(i+(seed&1))%2:seed&1]
      quad(v(point(s.l,a,4.55),frontY),v(point(s.l,b,4.55),frontY),v(point(s.l,b,3.56),backY),v(point(s.l,a,3.56),backY),c,mat,fx)
      if(!proxy){
        const mid=(a+b)*.5, drop=style==='canvas'?.13+.035*((seed+i)%3)/2:.10
        const ends=frontY-drop*.70,lowest=frontY-drop
        quad(v(point(s.l,a,4.55),ends),v(point(s.l,mid,4.55),lowest),v(point(s.l,mid,4.55),frontY),v(point(s.l,a,4.55),frontY),c,mat,fx)
        quad(v(point(s.l,mid,4.55),lowest),v(point(s.l,b,4.55),ends),v(point(s.l,b,4.55),frontY),v(point(s.l,mid,4.55),frontY),c,mat,fx)
      }else{
        quad(v(point(s.l,a,4.55),frontY-.14),v(point(s.l,b,4.55),frontY-.14),v(point(s.l,b,4.55),frontY),v(point(s.l,a,4.55),frontY),c,mat,fx)
      }
    }
  }
  // Small folded connector follows the actual two facade planes.
  quad(v(samples[0].front[1],frontY),v(samples[1].front[0],frontY),v(samples[1].back[0],backY),v(samples[0].back[1],backY),palette[0],mat,fx)
  if(!proxy)for(const s of samples)for(const i of [0,1])
    rod(v(s.back[i],2.22),v(s.front[i],frontY),.018,0x505b52,M.iron,4,.018,0,0,false)
}
