import {Data3DTexture,DataTexture,FloatType,LinearFilter,RedFormat,RGBAFormat} from 'three'

// World coordinates and packing match lighting/indirect.glsl. The extra
// border is CPU-only so blockers outside the probe field still cast shade.
const W=164,H=34,S=96,Y=24,contactSize=2048
const pad=32,N=W+2*pad,F=N*3
const clamp=x=>Math.max(0,Math.min(1,x))
const clampRange=(x,a,b)=>Math.max(a,Math.min(b,x))

function texture(data,w,h,d){
  const t=d?new Data3DTexture(data,w,h,d):new DataTexture(data,w,h,RedFormat)
  if(d)t.format=RGBAFormat
  t.minFilter=t.magFilter=LinearFilter
  t.needsUpdate=true
  return t
}

// Rasterise oriented collision boxes and tree canopies once. Keep vertical
// occupancy separate from the roof line so a lamp can shine through a passage.
function blockers({collision=[],levels=[],canopies=[],ground=null}){
  const top=new Float32Array(N*N),canopyTop=new Float32Array(N*N),solid=new Uint32Array(F*F)
  const ao=new Uint8Array(contactSize*contactSize).fill(255)
  const baseAt=(x,z)=>{
    if(!ground)return 0
    const gx=Math.max(0,Math.min(W-1,Math.floor(x+W/2)))
    const gz=Math.max(0,Math.min(W-1,Math.floor(z+W/2)))
    return ground[gx+gz*W]
  }
  function stamp(x,y,z,w,h,d,c=1,s=0,occlude=1){
    if(occlude===0)return
    const lo=y-h,hi=y+h,baseY=baseAt(x,z),rLo=lo-baseY,rHi=hi-baseY
    // Water safety volumes extend far below grade. Low paving is the receiver.
    if(rHi<.12||(rLo<-.5&&rHi<1.3&&w*d>5))return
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
    if(rLo<.62){
      // Two-band ground contact AO: crisp wall-base crease + broad soft bounce darkening.
      const range0=Math.min(.92,.28+.38*rHi)
      const strength0=.55*clamp(rHi*1.9)*clamp(1-rLo*1.49)*clamp((w+d)*1.4)
      const tall=rHi>2.4?clamp((rHi-2.0)/4.5):0
      const range1=tall>0?Math.min(2.55,.72+.16*rHi):range0
      const strength1=tall*.25*clamp(1-rLo*1.49)
      const reach=Math.max(range0,range1)
      raster(contactSize,W,reach,(i,j,r2)=>{
        const k=i+j*contactSize,dist=Math.sqrt(r2)
        const f0=dist<range0?1-dist/range0:0
        const f1=tall>0&&dist<range1?1-dist/range1:0
        const dark=Math.max(strength0*f0*f0,strength1*f1*f1)
        if(dark>0)ao[k]=Math.min(ao[k],Math.round(255*(1-dark)))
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
  // Stamp soft leafy tree canopies into both contact shadow and translucent sky horizon.
  const cScale=contactSize/W
  for(const [x,h,z,width=.7,base=0] of canopies){
    const treeH=Math.max(1,h-base)
    const R=clampRange(treeH*.29*Math.max(.55,width),1.65,4.3)
    const reach=R*1.15
    const left=Math.max(0,Math.floor((x-reach)*cScale+contactSize/2))
    const right=Math.min(contactSize,Math.ceil((x+reach)*cScale+contactSize/2))
    const back=Math.max(0,Math.floor((z-reach)*cScale+contactSize/2))
    const front=Math.min(contactSize,Math.ceil((z+reach)*cScale+contactSize/2))
    for(let j=back;j<front;j++)for(let i=left;i<right;i++){
      const u=(i+.5-contactSize/2)/cScale-x, v=(j+.5-contactSize/2)/cScale-z
      const r2=u*u+v*v
      if(r2>reach*reach)continue
      const f=1-Math.sqrt(r2)/reach
      const dapple=.84+.16*Math.sin(i*.23+j*.29)*Math.cos(i*.17-j*.21)
      const k=i+j*contactSize
      ao[k]=Math.min(ao[k],Math.round(255*(1-.34*f*f*dapple)))
    }
    const gL=Math.max(0,Math.floor(x-R+N/2)), gR=Math.min(N,Math.ceil(x+R+N/2))
    const gB=Math.max(0,Math.floor(z-R+N/2)), gF=Math.min(N,Math.ceil(z+R+N/2))
    const crownH=base+treeH*.88
    for(let j=gB;j<gF;j++)for(let i=gL;i<gR;i++){
      const u=i+.5-N/2-x, v=j+.5-N/2-z
      if(u*u+v*v<=R*R)canopyTop[i+j*N]=Math.max(canopyTop[i+j*N],crownH)
    }
  }
  return {top,canopyTop,solid,ao}
}

const distances=[1,2,3,4,6,9,13,18,24,31]
function ray(dx,dz){
  return distances.map(d=>Math.round(dx*d)+Math.round(dz*d)*N)
}

// Integrate the horizon in sixteen azimuths with semi-transparent leafy canopy
// occlusion. For elevation sine u, the sky weighting matches .45*u + .55*u².
function sky(data,{top,canopyTop,solid}){
  const rays=Array.from({length:16},(_,i)=>ray(Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)))
  let ceiling=0
  for(let i=0;i<top.length;i++)ceiling=Math.max(ceiling,top[i],canopyTop[i])
  for(let z=0;z<W;z++)for(let j=0;j<H;j++)for(let x=0;x<W;x++){
    const y=.29+j*.75,k=4*(x+W*(j+H*z)),p=x+pad+(z+pad)*N
    if(y>=ceiling){data[k]=255;continue}
    if(top[p]>y&&j<32&&(solid[3*(x+pad)+1+(3*(z+pad)+1)*F]&(1<<j)))continue
    let blocked=0
    for(let i=0;i<rays.length;i++){
      const offsets=rays[i]
      let slope=0, leafSlope=0
      for(let q=0;q<offsets.length;q++){
        const idx=p+offsets[q], d=distances[q]
        const rise=top[idx]-y
        if(rise>slope*d)slope=rise/d
        const cRise=canopyTop[idx]-y
        if(cRise>leafSlope*d)leafSlope=cRise/d
      }
      const u=slope/Math.sqrt(1+slope*slope)
      const bSolid=u*(.45+.55*u)
      let bTotal=bSolid
      if(leafSlope>slope){
        const ul=leafSlope/Math.sqrt(1+leafSlope*leafSlope)
        bTotal+=Math.max(0,ul*(.45+.55*ul)-bSolid)*.46
      }
      blocked+=bTotal
    }
    const overhead=top[p]>y?.33:(canopyTop[p]>y?.76:1)
    const open=clamp((1-blocked/rays.length)*overhead)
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
    const ly=inSolid?Math.min(y-.09,.29+(layer-.5)*.75-.02):y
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
function sunlight(irr,top,canopyTop,surveyFrame){
  const data=new Uint8Array(S*Y*9*S*4)
  for(let phase=0;phase<9;phase++){
    const angle=phase*Math.PI/8,east=.536*Math.cos(angle),dy=1.137*Math.sin(angle)
    // Live v3 has a survey compass. Existing runtime light fields keep
    // the authored trajectory unless their builder supplies that frame.
    const [dx,dz]=surveyFrame?surveyFrame.vecToDisplay(east,.884):[east,-.884]
    const length=Math.hypot(dx,dz),slope=dy/length,up=dy/Math.hypot(length,dy)
    const offsets=ray(dx/length,dz/length)
    for(let z=0;z<S;z++)for(let x=0;x<S;x++){
      const a=Math.floor((x+.5)*W/S),b=Math.floor((z+.5)*W/S),p=a+pad+(b+pad)*N
      let horizon=top[p], canopyHorizon=canopyTop[p]
      for(let i=0;i<offsets.length;i++){
        const idx=p+offsets[i], drop=slope*distances[i]
        horizon=Math.max(horizon,top[idx]-drop)
        canopyHorizon=Math.max(canopyHorizon,canopyTop[idx]-drop)
      }
      for(let j=0;j<Y;j++){
        const y=(j+.5)*25.5/Y,k=4*(x+S*(j+Y*(phase+9*z)))
        const open=irr[4*(a+W*(Math.floor(y/.75)+H*b))]/255
        const solidSun=clamp(.5+(y-horizon)*.28)
        const leafSun=clamp(.5+(y-canopyHorizon)*.28)
        const sun=solidSun*(.58+.42*leafSun)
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

export function townFields(world,surveyFrame=null){
  const field=blockers(world),data=new Uint8Array(W*H*W*4)
  sky(data,field)
  lamps(data,field.solid,world.lights??[])
  return {irr:data,bounce:sunlight(data,field.top,field.canopyTop,surveyFrame),contact:field.ao}
}
export function townMaps({irr,bounce,contact,ground}){
  // V3 streams the same 1 m, texel-centred elevations used to stamp contact AO.
  // R32F stays nearest-filtered; the scene shader interpolates explicitly.
  const uContactGround=ground?new DataTexture(ground,W,W,RedFormat,FloatType):null
  if(uContactGround)uContactGround.needsUpdate=true
  return {uIrr:texture(irr,W,H,W),uSunBounce:texture(bounce,S,Y*9,S),
    uContact:texture(contact,contactSize,contactSize),uContactGround,visibility:null}
}
export function townLighting(world){
  return townMaps(townFields(world))
}
