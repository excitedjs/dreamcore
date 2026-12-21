// Dongfeng's paving, on a pair of swept, sloping kerbs. A strip is addressed
// by its surveyed stations, never by the tile or the order of its neighbours.
import {pavingBlock,seeded,rand,pick,local,lod,FX,M} from '../geometry.js'
import {buriedChip,layPaver} from '../footpath.js'
import {tuft} from '../props.js'
import {bits} from './seed.js'
import {Q} from './limits.js'
import {SIDEWALK_W} from './roads.js'

export const KERB_W=.16
const clamp=t=>Math.max(0,Math.min(1,t))
const inside=(x,z,b)=>x>=b.x0&&x<b.x1&&z>=b.z0&&z<b.z1

// Set out the courses before deciding whether a kerb can be built.
// The pavers on the town side of a junction continue past its opening.
export function walkPattern(root,rib,side,[a,b,c,d]){
  const dx=d[0]-a[0],dz=d[2]-a[2],L=Math.hypot(dx,dz)/Q
  if(L<.06||Math.hypot(c[0]-b[0],c[2]-b[2])<.05*Q)return null
  const direction=dx*(b[2]-a[2])-dz*(b[0]-a[0])
  const seed=bits(root,'pavement',a[0],a[2],d[0],d[2],side)
  // One bond per street, independent little repairs per stretch.
  const styles=rib.kind==='trunk'?['square','stone','square']:['stone','brick','stone','square']
  const style=styles[bits(root,'bond',rib.id.replaceAll('/','.'),side)%styles.length]
  const edge=SIDEWALK_W,kerb=KERB_W
  const linear=(x,z,i)=>{
    const t=x/L,k=z/edge
    return a[i]+(b[i]-a[i])*k+t*((d[i]-a[i])*(1-k)+(c[i]-b[i])*k)
  }
  const nx=Math.max(1,Math.round(L/(style==='stone'?.54:style==='brick'?.38:.33)))
  const nz=style==='brick'?5:3
  const depth=(edge-kerb)/nz
  function course(j){
    const shift=style!=='square'&&j%2?.5:0
    return {
      z0:kerb+j*depth,z1:kerb+(j+1)*depth,count:nx+shift,
      station:i=>L*clamp((i-shift)/nx),
      brick:i=>seed^Math.imul(i+1,668265263)^Math.imul(j+1,374761393),
    }
  }
  return {linear,L,edge,kerb,seed,style,direction,nz,course}
}

export function paveWalk(bounds,rib,[a,b,c,d],pattern,facet,station,visibleStreet,sampleBed){
  const {cx,cz,x0,x1,z0,z1}=bounds
  if(!pattern)return facet(a,b,c,d,0x8c8980,M.stone,FX.wet,true)
  const {linear,L,edge,kerb,seed,style,direction,nz,course}=pattern
  if(Math.max(a[0],b[0],c[0],d[0])<x0||Math.min(a[0],b[0],c[0],d[0])>x1||
     Math.max(a[2],b[2],c[2],d[2])<z0||Math.min(a[2],b[2],c[2],d[2])>z1)return false
  const grade=x=>a[1]+(d[1]-a[1])*x/L
  const point=(x,z,drop=0)=>[Math.round(linear(x,z,0)),Math.round(grade(x)-drop*Q),Math.round(linear(x,z,2))]
  const start=point(0,kerb),end=point(L,kerb)
  const hit=facet(a,start,end,d,0x928e84,M.stone,FX.wet,true)
  return seeded(seed,()=>{
    // The first approach at a crossing is a level landing.
    const landing=rib.juncs?.some(j=>Math.abs(j.u-station)<13+L*.5)
    const wear=rand(.22,.65),mud=L>2.3&&!landing&&rand()<.38
    const X=rand(.32,.68)*L,Z=rand(.52,.82)
    const length=Math.min(L*.30,rand(.62,1.12)),radius=rand(.38,.51)
    const depth=mud?rand(.034,.052):rand(.001,.005),skew=rand(-.37,.37)
    function sink(x,z){
      const u=(x-X)/length,v=(z-Z)/radius+skew*u
      const taper=clamp(Math.min(x,L-x,z-kerb,edge-z)*6)
      const low=clamp(1-u*u-v*v)
      return taper*(.0022*(1+Math.sin(4.7*x+seed)*Math.cos(6*z))+depth*low*low)
    }
    const datum=grade(X)/Q
    const water=x=>Math.min(datum,grade(x)/Q+.003)
    // Use the original weather shader's local spill level. A proxy sheet
    // supplies secondary rays only. It is never part of walkable support.
    facet(start,point(0,edge),point(L,edge),end,0x594936,M.plain,FX.rainwater,false,false,datum)
    // The exposed bed is recessed 6 mm below the walking crowns. Mud where
    // stones washed away follows the actual hollow through the support mesh.
    const rows=mud?6:3,cols=Math.ceil(L/(mud?.23:.55))
    let previous,bedHit=false
    for(let i=0;i<=cols;i++){
      const x=L*i/cols,row=[]
      for(let j=0;j<=rows;j++){
        const z=kerb+(edge-kerb)*j/rows
        // The recessed bed has more stations than the kerb. Extend
        // it beyond both edges by two ticks so independent XZ rounding
        // cannot open a slit between a long edge and a short one.
        const inset=j===0?-2/Q:j===rows?2/Q:0
        row.push(point(x,z+inset,sink(x,z)))
        if(i&&j){
          const drop=sink(x-L/cols*.5,z-(edge-kerb)/rows*.5)
          const soil=drop>.022?0x755538:drop>.009?0x775f47:0x615548
          if(facet(previous[j-1],previous[j],row[j],row[j-1],soil,M.soil,FX.earth,true,false,water(x-L/cols*.5)))bedHit=true
        }
      }
      previous=row
    }
    if(!bedHit)return hit
    // Small stones are always emitted whole by the owner of their centre.
    // Coordinates are evaluated before applying the tile origin, including
    // the skew of the end rails on bends.
    const repair=rand()<.23?pick([0xb19a7d,0x9e7156,0x727c7d]):0
    const repairX=rand(.14,.86)*L
    for(let j=0;j<nz;j++){
      const {z0,z1,count,station,brick}=course(j)
      for(let i=0;i<count;i++){
        const lo=station(i),hi=station(i+1)
        const x=(lo+hi)/2,z=(z0+z1)/2
        const px=linear(x,z,0),pz=linear(x,z,2)
        if(!inside(px,pz,bounds))continue
        const id=brick(i)
        seeded(id,()=>{
          const drop=sink(x,z),missing=drop>.021||rand()<wear*(.016+drop*4)
          const patch=repair&&Math.abs(x-repairX)<.53&&rand()<.7?repair:0
          const y0=water(x)
          if(!missing)local(0,y0,0,0,()=>{
            layPaver(style,lo,hi,z0,z1,sink,wear+drop*13,patch,(stones,col,s,t,w,h,u,v)=>{
              const points=stones.map(([p,y,q,r,f,tint])=>[
                (linear(p,q,0)-cx)/Q,y+grade(p)/Q-y0,(linear(p,q,2)-cz)/Q,r,f,tint,
              ])
              if(direction<0)points.reverse()
              pavingBlock(points,col,(px-cx)/Q,(pz-cz)/Q,w,h,u,v)
              const top=points.map(([x,y,z])=>[Math.fround(x),Math.fround(y+y0),Math.fround(z)])
              for(let k=2;k<top.length;k++)visibleStreet.add(top[0],top[k-1],top[k])
            })
          })
          const lx=(px-cx)/Q,lz=(pz-cz)/Q
          if(missing){
            // Anchor chips to the exposed soil triangles, even at the edge
            // of a depression where an analytic height can miss the bed.
            lod(1,()=>seeded(id^0xa166,()=>{
              const n=pick([2,3,5])
              for(let k=0;k<n;k++){
                const u=rand(lo,hi),v=rand(z0,z1)
                const sx=(linear(u,v,0)-cx)/Q,sz=(linear(u,v,2)-cz)/Q
                const y=sampleBed(sx,sz)
                if(y!==null)buriedChip(sx,sz,rand(.009,.033),()=>y)
              }
            }))
          }
          if(j===nz-1&&rand()<.127||missing&&drop<.013){
            const bed=sampleBed(lx,lz)
            if(bed!==null)lod(1,()=>tuft(lx,bed-.004,lz,rand(.065,.19),id))
          }
        })
      }
    }
    return true
  })
}
