// Structural wood for the estate's trees. The root flare, bole and first
// forks are one implicit surface. The smaller limbs use parallel-transport rings
// whose centres are embedded in a parent, including the tips that carry leaves.
import {TAU,woodMesh,recordWood,bud,unit,vsub,vadd,vmul,cross} from '../geometry.js'

const mix=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])]
const clamp=(x,l,r)=>Math.max(l,Math.min(x,r))
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const width=(p,r)=>[p[0],p[1],p[2],r]
const place=(path,u)=>{
  let i=Math.min(path.length-2,Math.floor(u))
  return mix(path[i],path[i+1],u-i)
}

// Discretise a smooth union of tapered capsules into a signed distance field.
// Only a narrow box around each bone is visited when writing the field.
function forkMesh(paths,step,r,col,paint){
  let ax=1e5,ay=1e5,az=1e5,bx=-1e5,by=-1e5,bz=-1e5
  for(const path of paths)for(const [x,y,z,w] of path){
    const d=w+step*3.2
    ax=Math.min(ax,x-d);ay=Math.min(ay,y-d);az=Math.min(az,z-d)
    bx=Math.max(bx,x+d);by=Math.max(by,y+d);bz=Math.max(bz,z+d)
  }
  const inv=1/step,X=1+Math.ceil((bx-ax)*inv),Y=1+Math.ceil((by-ay)*inv),Z=1+Math.ceil((bz-az)*inv)
  const slab=X*Y, size=slab*Z
  const field=new Float32Array(size).fill(step*6)
  const cells=new Uint32Array(size)
  // Store a tight surface interval for each X scanline. Many cells inside
  // the horizontal extent of two opposing branches are completely empty.
  const left=new Int32Array(Y*Z).fill(X),right=new Int32Array(Y*Z)
  for(const path of paths)for(let j=1;j<path.length;j++){
    const a=path[j-1],b=path[j]
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
    const k=1/Math.max(1e-9,dx*dx+dy*dy+dz*dz),taper=b[3]-a[3]
    const soft=Math.min(r*.314,Math.max(a[3],b[3])*.52)
    const pad=Math.max(a[3],b[3])+step*1.56+soft*.42
    const l=Math.max(0,Math.floor((Math.min(a[0],b[0])-pad-ax)*inv))
    const m=Math.min(X-1,Math.ceil((Math.max(a[0],b[0])+pad-ax)*inv))
    const y0=Math.max(0,Math.floor((Math.min(a[1],b[1])-pad-ay)*inv))
    const y1=Math.min(Y-1,Math.ceil((Math.max(a[1],b[1])+pad-ay)*inv))
    const z0=Math.max(0,Math.floor((Math.min(a[2],b[2])-pad-az)*inv))
    const z1=Math.min(Z-1,Math.ceil((Math.max(a[2],b[2])+pad-az)*inv))
    for(let z=z0;z<=z1;z++){
      const fz=az+z*step-a[2]
      for(let y=y0;y<=y1;y++){
        const fy=ay+y*step-a[1],pre=fy*dy+fz*dz
        const scan=z*Y+y
        left[scan]=Math.min(left[scan],l);right[scan]=Math.max(right[scan],m)
        let off=scan*X+l
        for(let x=l;x<=m;x++,off++){
          const fx=ax+x*step-a[0],t=clamp((fx*dx+pre)*k,0,1)
          const u=fx-dx*t,v=fy-dy*t,w=fz-dz*t
          const aDist=Math.sqrt(u*u+v*v+w*w)-a[3]-t*taper
          const bDist=field[off]
          const h=Math.max(0,soft-Math.abs(aDist-bDist))
          field[off]=Math.min(aDist,bDist)-.25*h*h/soft
        }
      }
    }
  }
  // Two surfaces can almost touch at the inside of a tight fork. Resolve
  // ambiguous checkerboard faces by joining the wood on their weaker outside
  // corner. Repeat locally until there is one contour per crossed face.
  const adjust=(i,j,k,l)=>{
    const a=field[i],b=field[j],c=field[k],d=field[l]
    if((a<0)!==(d<0)||(b<0)!==(c<0)||(a<0)===(b<0))return 0
    const id=a<0?(b<c?j:k):(a<d?i:l)
    field[id]=-.139*step
    return 1
  }
  // Most cells are nowhere near a crossing. Enqueue only actual ambiguous
  // faces, then inspect the faces adjacent to each changed grid point.
  const queue=[]
  function fix(i,u,v){
    if(adjust(i,i+u,i+v,i+u+v))queue.push(i,i+u,i+v,i+u+v)
  }
  for(let z=0;z<Z-1;z++)for(let y=0;y<Y-1;y++){
    const row=z*Y+y
    for(let i=row*X+left[row],end=row*X+right[row];i<end;i++){
      const s=field[i]<0
      if((field[i+1]<0)!==s){
        if((field[i+X]<0)!==s)fix(i,1,X)
        if((field[i+slab]<0)!==s)fix(i,1,slab)
      }
      if((field[i+X]<0)!==s&&(field[i+slab]<0)!==s)fix(i,X,slab)
    }
  }
  for(let j=0;j<queue.length;j++){
    const i=queue[j]
    const x=i%X,y=Math.floor(i/X)%Y,z=Math.floor(i/slab)
    for(const u of [-1,1])for(const v of [-1,1]){
      if(x+u>=0&&x+u<X&&y+v>=0&&y+v<Y)fix(i,u,v*X)
      if(x+u>=0&&x+u<X&&z+v>=0&&z+v<Z)fix(i,u,v*slab)
      if(y+u>=0&&y+u<Y&&z+v>=0&&z+v<Z)fix(i,u*X,v*slab)
    }
  }
  // Surface nets. Put one vertex in every sign-changing cell at the
  // average edge intersection. A shared edge makes a single dual quad.
  const pos=[],normals=[],index=[]
  const vals=new Float64Array(8)
  const emit=(i,d1,d2,forward)=>{
    const a=cells[i],b=cells[i-d1],c=cells[i-d1-d2],d=cells[i-d2]
    if(forward)index.push(a,b,c,c,d,a)
    else index.push(a,d,c,c,b,a)
  }
  for(let z=0;z<Z-1;z++)for(let y=0;y<Y-1;y++){
    const row=z*Y+y
    for(let x=left[row];x<right[row];x++){
      const i=row*X+x
      const a=field[i],b=field[i+1],c=field[i+X],d=field[i+X+1]
      const e=field[i+slab],f=field[i+slab+1],g=field[i+slab+X],h=field[i+slab+X+1]
      const s=a<0
      if((b<0)===s&&(c<0)===s&&(d<0)===s&&(e<0)===s&&(f<0)===s&&(g<0)===s&&(h<0)===s)continue
      vals[0]=a;vals[1]=b;vals[2]=c;vals[3]=d;vals[4]=e;vals[5]=f;vals[6]=g;vals[7]=h
      let sx=0,sy=0,sz=0,count=0
      for(let axis=1;axis<=4;axis*=2)for(let u=0;u<8;u++){
        if(u&axis)continue
        const v=u+axis
        if((vals[u]<0)===(vals[v]<0))continue
        const t=vals[u]/(vals[u]-vals[v])
        sx+=axis===1?t:u&1
        sy+=axis===2?t:(u>>1)&1
        sz+=axis===4?t:u>>2
        count++
      }
      const px=ax+step*(x+.475*sx/count+.525*(sx+.024)/(count+.048))
      const py=ay+step*(y+.475*sy/count+.525*(sy+.024)/(count+.048))
      const pz=az+step*(z+.475*sz/count+.525*(sz+.024)/(count+.048))
      const n=unit([b+d+f+h-a-c-e-g,c+d+g+h-a-b-e-f,e+f+g+h-a-b-c-d])
      const ripple=step*(.136*Math.sin(px*9+pz*7+py*2.9)+.087*Math.sin(px*19-pz*13+py*4))
      cells[i]=pos.length
      pos.push([px+ripple*n[0],py+ripple*n[1],pz+ripple*n[2]])
      normals.push(n)
      if((b<0)!==s&&y>0&&z>0)emit(i,X,slab,s)
      if((c<0)!==s&&z>0&&x>0)emit(i,slab,1,s)
      if((e<0)!==s&&x>0&&y>0)emit(i,1,X,s)
    }
  }
  if(pos.length)woodMesh(pos,normals,index,col,paint,true)
}

// Adjacent tapered sections share their whole ring. The frame is transported
// down the shoot instead of restarting a cylinder at each kink.
function sweep(paths,sides,col,paint,core=false){
  const pos=[],normal=[],index=[],uv=[]
  for(const path of paths){
    let right=null,v=0
    for(let i=0;i<path.length;i++){
      const here=path[i],prev=path[Math.max(0,i-1)],next=path[Math.min(i+1,path.length-1)]
      const axis=vsub(next,prev),length=Math.hypot(...axis)
      if(length<.00001)throw Error('Empty segment on a branch')
      const dir=vmul(axis,1/length)
      if(i)v+=Math.hypot(...vsub(here,prev))
      right=right?unit(vsub(right,vmul(dir,dot(right,dir)))):unit(cross(dir,Math.abs(dir[1])>.88?[0,0,1]:[0,1,0]))
      const up=unit(cross(dir,right))
      for(let j=0;j<=sides;j++){
        const a=TAU*j/sides,radial=vadd(vmul(right,Math.cos(a)),vmul(up,Math.sin(a)))
        const m=here[3]*(1+.045*Math.cos(3*a+.8*i))
        const k=pos.length
        pos.push(vadd(here,vmul(radial,m)))
        normal.push(unit(vadd(radial,vmul(dir,(prev[3]-next[3])/length))))
        uv.push([j/sides,-v/1.21])
        if(i&&j){
          const l=k-(sides+1)
          index.push(l-1,l,k-1,k-1,l,k)
        }
      }
    }
  }
  if(pos.length)woodMesh(pos,normal,index,col,paint,core,uv)
}

export function growWood({x,z,h,r,bark,split,branches,coarse,form,guide}){
  const {phase,first,last,kind,lean,curve,sweepOut,paint}=form
  const wave=(k)=>Math.sin(phase+k*3.2867)
  const drift=split[0]-x,sway=split[2]-z
  const trunk=(t,rad)=>{
    // A little drift up to the first fork, with most of the individual
    // curvature higher in the crown. Keep the root flare centred on the pit.
    const s=clamp(t/first,0,1)
    const bend=Math.max(0,t-first)*h
    const waveSize=curve*(.026*s+Math.min(.077,bend*.042))
    return [x+drift*s+waveSize*Math.sin(13.62*t+phase)+lean[0]*bend,
      h*t,z+sway*s+waveSize*Math.sin(11*t+phase*.75)+lean[1]*bend,rad*r]
  }
  const axial=[trunk(-.014,1.52),trunk(.008,1.4),trunk(.039,1.09),trunk(.087,.972),trunk(first*.657,.962),trunk(first*.846,.944)]
  const parts=[axial],slender=[],twigs=[]
  const order=branches.slice(1).sort((a,b)=>a.end[1]-b.end[1])
  order.forEach((b,i)=>{
    const t=first+(last-first)*(i+.138*wave(i+.72))/(order.length-1)
    b.joint=trunk(t,(kind===1?.94:1.012)-.415*i/(order.length-1))
    axial.push(b.joint)
  })
  branches[0].joint=axial.at(-1)
  if(!coarse){
    for(let i=0;i<6;i++){
      const a=i*TAU/6+phase+.31*wave(i+7)
      const foot=(t,y,w)=>[x+Math.cos(a)*t*r,y,z+Math.sin(a)*t*r,w*r]
      parts.push([foot(.59,.41+.127*wave(i+.34),.377),foot(1.153,.123,.483),foot(1.91,.024,.32),foot(2.385,-.066,.198)])
    }
  }
  branches.forEach(({joint,end,sides,sprays},i)=>{
    const line=[],d=vsub(end,joint)
    const out=unit([d[0],0,d[2]]),perp=[-out[2],0,out[0]]
    const dir=Math.sin(i*2.225+phase)
    const start=(i===0?.63:kind===1?.468:.563+.088*wave(i*.232))*r
    // Scaffolds bow out from the trunk, then turn upward into the crown.
    for(let k=0;k<=9;k++){
      const t=k/9,g=Math.sin(Math.PI*t)
      const p=mix(joint,end,t)
      const bend=g*h*curve*(.025*dir+.012*Math.sin(9*t+phase+i))
      const turn=g*h*(i===0?.008:sweepOut*(.024+.014*wave(i+.121)))
      p[0]+=out[0]*turn+perp[0]*bend
      p[1]+=d[1]*g*((kind===4?.129:-.078)+.107*dir)*curve+.048*g*Math.sin(13*t+i)
      p[2]+=out[2]*turn+perp[2]*bend
      const radius=k===9?.057*r:k<4?start+(r*.443-start)*(k/3):r*(.443-.053*(k-3))
      line.push(width(p,radius))
    }
    if(coarse)parts.push(line)
    else{
      parts.push(line.slice(0,4))
      slender.push(line.slice(3))
    }
    const limbs=[line]
    for(let j=0;j<sides.length;j++){
      const p=place(line,3.75+j*3.548/(sides.length-1)+.33*wave(j+i))
      const q=sides[j],arm=[]
      for(let k=0;k<=4;k++){
        const t=k*.25,w=Math.sin(t*Math.PI)
        const t0=mix(p,q,t)
        const offset=w*h*(.017+.009*wave(j+2))*Math.sin(j*2.89+phase+i)
        t0[0]+=perp[0]*offset+w*out[0]*.075
        t0[2]+=perp[2]*offset+w*out[2]*.075
        t0[1]-=w*.131
        arm.push(width(t0,r*(.185-.084*j/(sides.length-1))*(.99-.833*t)))
      }
      twigs.push(arm);limbs.push(arm)
    }
    if(!coarse){
      for(let j=0;j<sprays.length;j++){
        const l=limbs[j%limbs.length]
        const p=place(l,(l.length-1)*(.785+.191*Math.cos(.837*j+phase)))
        const q=sprays[j]
        const centre=mix(p,q,.534)
        centre[0]+=wave(j+.23)*.069;centre[1]-=.07;centre[2]+=.058*wave(j+.66)
        twigs.push([width(p,r*.077),width(centre,r*.051),width(q,r*.021)])
        bud(guide(q),unit(vsub(guide(q),guide(centre))),kind)
      }
    }
  })
  // Map copies of the bones. Neighbouring sections can share the same
  // original junction and must receive the constraint exactly once.
  for(const list of [parts,slender,twigs])for(let i=0;i<list.length;i++)list[i]=list[i].map(guide)
  recordWood(parts,bark,paint)
  recordWood(slender,bark,paint)
  recordWood(twigs,bark,paint)
  if(coarse)sweep(parts,7,bark,paint,true)
  else{
    forkMesh(parts,Math.max(.034,r*.274),r,bark,paint)
    sweep(slender,9,bark,paint,true)
    sweep(twigs,5,bark,paint)
  }
}
