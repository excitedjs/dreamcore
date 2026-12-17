import {Data3DTexture,DataTexture,LinearFilter,RedFormat,RGBAFormat} from 'three'

// World coordinates and packing match lighting/indirect.glsl. The extra
// border is CPU-only so blockers outside the probe field still cast shade.
const W=164,H=34,S=96,Y=24,contactSize=2048
const pad=32,N=W+2*pad,F=N*3
const clamp=x=>Math.max(0,Math.min(1,x))

function texture(data,w,h,d){
  const t=d?new Data3DTexture(data,w,h,d):new DataTexture(data,w,h,RedFormat)
  if(d)t.format=RGBAFormat
  t.minFilter=t.magFilter=LinearFilter
  t.needsUpdate=true
  return t
}

// Rasterise oriented collision boxes once. Keep vertical occupancy separate
// from the roof line so a lamp can shine through a ground-floor passage.
function blockers({collision=[],levels=[]}){
  const top=new Float32Array(N*N),solid=new Uint32Array(F*F)
  const ao=new Uint8Array(contactSize*contactSize).fill(255)
  function stamp(x,y,z,w,h,d,c=1,s=0,occlude=1){
    if(occlude===0)return
    const lo=y-h,hi=y+h
    // Water safety volumes extend far below grade. Low paving is the receiver.
    if(hi<.12||(lo<-.5&&hi<1.3&&w*d>5))return
    const dx=Math.abs(c)*w+Math.abs(s)*d,dz=Math.abs(s)*w+Math.abs(c)*d
    function raster(size,metres,margin,write){
      const scale=size/metres
      const left=Math.max(0,Math.floor((x-dx-margin)*scale+size/2))
      const right=Math.min(size,Math.ceil((x+dx+margin)*scale+size/2))
      const back=Math.max(0,Math.floor((z-dz-margin)*scale+size/2))
      const front=Math.min(size,Math.ceil((z+dz+margin)*scale+size/2))
      for(let j=back;j<front;j++)for(let i=left;i<right;i++){
        const u=(i+.5-size/2)/scale-x,v=(j+.5-size/2)/scale-z
        const a=Math.max(0,Math.abs(u*c-v*s)-w),b=Math.max(0,Math.abs(u*s+v*c)-d)
        if(a*a+b*b<=margin*margin)write(i,j,a*a+b*b)
      }
    }
    if(lo<.62){
      const range=Math.min(1.04,.27+.45*hi)
      const strength=.43*clamp(hi*1.8)*clamp(1-lo*1.49)*clamp((w+d)*1.35)
      raster(contactSize,W,range,(i,j,r2)=>{
        const k=i+j*contactSize,f=1-Math.sqrt(r2)/range
        ao[k]=Math.min(ao[k],Math.round(255*(1-strength*f*f)))
      })
    }
    if(hi<.28)return
    // A thin wall centred on a cell boundary can otherwise disappear from
    // both adjacent columns. Include its projected half-cell reach.
    const thin=Math.min(w,d)<.3,reach=.5*(Math.abs(c)+Math.abs(s))
    raster(N,N,thin?reach:.15,(i,j)=>{top[i+j*N]=Math.max(top[i+j*N],hi)})
    // One bit per 75 cm layer. Thin slabs occupy their nearest layer.
    const first=Math.max(0,Math.ceil((lo-.29)/.75)),last=Math.floor((hi-.29)/.75)
    if(first>=32)return
    const layer=Math.max(0,Math.round((y-.29)/.75))
    const mask=last<first?1<<layer:(0xffffffff<<first)&(0xffffffff>>>Math.max(0,31-last))
    raster(F,N,thin?reach/3:.063,(i,j)=>{solid[i+j*F]|=mask})
  }
  for(const box of collision)stamp(...box)
  for(const [x,y,z,w,d,c,s,rise=0] of levels)if(y>.35)stamp(x,y-.08,z,w,.08+Math.abs(rise)/2,d,c,s)
  return {top,solid,ao}
}

const distances=[1,2,3,4,6,9,13,18,24,31]
function ray(dx,dz){
  return distances.map(d=>Math.round(dx*d)+Math.round(dz*d)*N)
}

// Integrate the horizon in twelve azimuths. For elevation sine u, the
// integral of the sky weighting in trace.py is .45*u + .55*u².
function sky(data,{top,solid}){
  const rays=Array.from({length:12},(_,i)=>ray(Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)))
  let ceiling=0
  for(const h of top)ceiling=Math.max(ceiling,h)
  for(let z=0;z<W;z++)for(let j=0;j<H;j++)for(let x=0;x<W;x++){
    const y=.29+j*.75,k=4*(x+W*(j+H*z)),p=x+pad+(z+pad)*N
    if(y>=ceiling){data[k]=255;continue}
    if(top[p]>y&&j<32&&(solid[3*(x+pad)+1+(3*(z+pad)+1)*F]&(1<<j)))continue
    let blocked=0
    for(let i=0;i<rays.length;i++){
      const offsets=rays[i]
      let slope=0
      for(let q=0;q<offsets.length;q++){
        const rise=top[p+offsets[q]]-y
        if(rise>slope*distances[q])slope=rise/distances[q]
      }
      const u=slope/Math.sqrt(1+slope*slope)
      blocked+=u*(.45+.55*u)
    }
    const open=(1-blocked/rays.length)*(top[p]>y?.33:1)
    data[k]=Math.round(255*open)
    data[k+1]=Math.round(255*Math.sqrt((1-open)*(.023+.139*open)))
  }
}

function lamps(data,solid,lights){
  // Accumulate warm and cool light in linear space before applying the
  // shader's square-root packing. Trace only inside each lamp's influence.
  const energy=new Float32Array(W*H*W*2)
  for(const [lx,y,lz,power,kind=0] of lights){
    // Keep a pendant below its own eave when their separation is smaller
    // than half a voxel. Only bias the traced source if it quantised solid.
    const lu=Math.floor((lx+N/2)*3),lv=Math.floor((lz+N/2)*3)
    const layer=Math.round((y-.29)/.75)
    const inSolid=lu>=0&&lu<F&&lv>=0&&lv<F&&layer>=0&&layer<32&&(solid[lu+lv*F]&(1<<layer))
    const ly=y-(inSolid?.09:0)
    const r=4+4.7*power
    const left=Math.max(0,Math.ceil(lx-r+81.5)),right=Math.min(W-1,Math.floor(lx+r+81.5))
    const low=Math.max(0,Math.ceil((ly-r-.29)/.75)),high=Math.min(H-1,Math.floor((ly+r-.29)/.75))
    for(let z=Math.max(0,Math.ceil(lz-r+81.5));z<W&&z<=lz+r+81.5;z++)
    for(let j=low;j<=high;j++)for(let x=left;x<=right;x++){
      const dx=lx+81.5-x,dz=lz+81.5-z,dy=ly-.29-j*.75
      const d2=dx*dx+dy*dy+dz*dz
      if(d2>=r*r)continue
      const steps=Math.ceil(Math.sqrt(d2)*3.1)
      let blocked=false
      for(let n=0;n<steps;n++){
        const t=n/steps,u=Math.floor((x+pad+.5+dx*t)*3),v=Math.floor((z+pad+.5+dz*t)*3)
        const h=Math.floor(j+.5+dy*t/.75)
        if(u>=0&&u<F&&v>=0&&v<F&&h>=0&&h<32&&(solid[u+v*F]&(1<<h))){blocked=true;break}
      }
      if(blocked)continue
      const cone=kind===0?.19+.81*clamp(.62+.52*dy):1
      energy[2*(x+W*(j+H*z))+(kind===1?1:0)]+=cone*power*2.37*(1-d2/(r*r))**2/(.79+d2)
    }
  }
  for(let i=0;i<energy.length;i++){
    const e=energy[i]
    if(e)data[4*(i>>1)+2+(i&1)]=Math.round(255*Math.sqrt(e/(1+e)))
  }
}

// Estimate a diffuse bounce from the sunlit ground and surrounding walls.
// Nine independent Y slabs follow the existing 06:00–18:00 sun trajectory.
function sunlight(irr,top){
  const data=new Uint8Array(S*Y*9*S*4)
  for(let phase=0;phase<9;phase++){
    const angle=phase*Math.PI/8,dx=.536*Math.cos(angle),dy=1.137*Math.sin(angle),dz=-.884
    const length=Math.hypot(dx,dz),slope=dy/length,up=dy/Math.hypot(length,dy)
    const offsets=ray(dx/length,dz/length)
    for(let z=0;z<S;z++)for(let x=0;x<S;x++){
      const a=Math.floor((x+.5)*W/S),b=Math.floor((z+.5)*W/S),p=a+pad+(b+pad)*N
      let horizon=top[p]
      for(let i=0;i<offsets.length;i++)horizon=Math.max(horizon,top[p+offsets[i]]-slope*distances[i])
      for(let j=0;j<Y;j++){
        const y=(j+.5)*25.5/Y,k=4*(x+S*(j+Y*(phase+9*z)))
        const open=irr[4*(a+W*(Math.floor(y/.75)+H*b))]/255
        const sun=clamp(.5+(y-horizon)*.28)
        const floor=.093*up*(1-y/32)*(.16+.84*sun)
        const walls=.076*(1-open)*(1-.48*up)*(.48+.52*sun)
        const value=255*Math.sqrt(2*open*(floor+walls))
        data[k]=Math.round(value)
        data[k+1]=Math.round(value*.924)
        data[k+2]=Math.round(value*.813)
        data[k+3]=255
      }
    }
  }
  return data
}

export function townFields(world){
  const field=blockers(world),data=new Uint8Array(W*H*W*4)
  sky(data,field)
  lamps(data,field.solid,world.lights??[])
  return {irr:data,bounce:sunlight(data,field.top),contact:field.ao}
}
export function townMaps({irr,bounce,contact}){
  return {uIrr:texture(irr,W,H,W),uSunBounce:texture(bounce,S,Y*9,S),
    uContact:texture(contact,contactSize,contactSize),visibility:null}
}
export function townLighting(world){
  return townMaps(townFields(world))
}
