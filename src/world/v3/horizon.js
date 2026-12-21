import {blockSize} from '../town.js'
import {fromQ,toQ} from './frame.js'
import {heightAt} from './terrain.js'

// Every spacing divides the anchor pitch, so adjacent packets share one global
// lattice at each level. Ring boundaries also lie on the next level's lattice.
const rings=[[9,360],[18,648],[36,936],[72,2160]]
const anchorPitch=rings.at(-1)[0]
const caches=new WeakMap()
const cacheLimit=35000

export function horizonAnchor(a,b){
  const snap=block=>Math.sign(block)*Math.ceil(Math.abs(block)*blockSize/anchorPitch-.5)*anchorPitch+0
  return {
    x:snap(a),
    z:snap(b),
  }
}

export function buildHorizon(survey,a,b){
  const {root,frame}=survey,{x,z}=horizonAnchor(a,b)
  const previous=caches.get(survey)
  const samples=new Map()
  caches.set(survey,samples)
  const sample=(dx,dz)=>{
    const key=(x+dx)+','+(z+dz)
    let value=samples.get(key)
    if(value)return value
    value=previous?.get(key)
    if(!value){
      const [uQ,vQ]=frame.pointToSurvey(toQ(x+dx),toQ(z+dz))
      const {bedY,ws}=heightAt(root,fromQ(uQ),fromQ(vQ))
      value=[bedY,Math.round(ws.channelV*8),Math.round(ws.halfW*8),Math.round(ws.channelD*8)]
    }
    samples.set(key,value)
    return value
  }
  const height=(dx,dz)=>sample(dx,dz)[0]
  const positions=[],normals=[],indices=[],morph=[],morphNormals=[],morphRange=[],channel=[]
  const writeNormal=(gx,gz,target)=>{
    const scale=127/Math.hypot(gx,1,gz)
    target.push(Math.round(-gx*scale),Math.round(scale),Math.round(-gz*scale))
  }
  const gradient=(dx,dz,step)=>[
    (height(dx+step,dz)-height(dx-step,dz))/(2*step),
    (height(dx,dz+step)-height(dx,dz-step))/(2*step),
  ]
  let inner=108
  for(const [step,outer] of rings){
    const count=2*outer/step+1,base=positions.length/3
    const ids=new Int32Array(count*count).fill(-1)
    const parent=step*2,outermost=step===anchorPitch
    for(let j=0,dz=-outer;j<count;j++,dz+=step)for(let i=0,dx=-outer;i<count;i++,dx+=step){
      const reach=Math.max(Math.abs(dx),Math.abs(dz))
      if(reach<inner)continue
      // Collapse alternate edge vertices onto the coarser edge. Triangles
      // on both sides then share the very same segments, without T-junctions.
      if(!outermost){
        if(Math.abs(dz)===outer&&i%2){ids[j*count+i]=ids[j*count+i-1];continue}
        if(Math.abs(dx)===outer&&j%2){ids[j*count+i]=ids[(j-1)*count+i];continue}
      }
      ids[j*count+i]=positions.length/3
      const [y,signed,width,absolute]=sample(dx,dz),[gx,gz]=gradient(dx,dz,step)
      positions.push(dx,y,dz)
      channel.push(signed,width,absolute)
      writeNormal(gx,gz,normals)
      let coarseY=y,coarseX=gx,coarseZ=gz
      if(!outermost&&reach>=outer-240){
        const px=Math.floor(dx/parent)*parent,pz=Math.floor(dz/parent)*parent
        const fx=(dx-px)/parent,fz=(dz-pz)/parent
        // Interpolate on the parent triangle, including the parent's normal
        // field. Both grids use the same diagonal through every cell.
        const diagonal=fx+fz>1
        const ox=px+(diagonal?parent:0),oz=pz+(diagonal?parent:0)
        const w0=Math.abs(1-fx-fz),w1=diagonal?1-fx:fz,w2=diagonal?1-fz:fx
        const y0=height(ox,oz)
        const [gx0,gz0]=gradient(ox,oz,parent)
        coarseY=w0*y0;coarseX=w0*gx0;coarseZ=w0*gz0
        if(w1){
          const [nx,nz]=gradient(px,pz+parent,parent)
          coarseY+=w1*height(px,pz+parent);coarseX+=w1*nx;coarseZ+=w1*nz
        }
        if(w2){
          const [nx,nz]=gradient(px+parent,pz,parent)
          coarseY+=w2*height(px+parent,pz);coarseX+=w2*nx;coarseZ+=w2*nz
        }
      }
      morph.push(coarseY)
      writeNormal(coarseX,coarseZ,morphNormals)
      morphRange.push(outermost?0:outer)
    }
    for(let j=0;j<count-1;j++)for(let i=0;i<count-1;i++){
      const q=j*count+i,p=ids[q],s=ids[q+count],t=ids[q+1],u=ids[q+count+1]
      if(Math.min(p,s,t,u)<base)continue
      if(!outermost&&i===count-2&&j===count-2){
        // Both collapsed edges meet here. Split the remaining corner face
        // at its diagonal midpoint to match the two adjoining faces.
        indices.push(t,p,u,p,s,u)
        continue
      }
      if(p!==s&&p!==t&&s!==t)indices.push(p,s,t)
      if(t!==s&&t!==u&&s!==u)indices.push(t,s,u)
    }
    inner=outer
  }
  if(previous)for(const [key,value] of previous){
    if(samples.size>=cacheLimit)break
    if(!samples.has(key))samples.set(key,value)
  }
  return {x,z,positions:new Float32Array(positions),indices:new Uint16Array(indices),
    normals:new Int8Array(normals),morph:new Float32Array(morph),
    morphNormals:new Int8Array(morphNormals),morphRange:new Uint16Array(morphRange),
    channel:new Int16Array(channel)}
}
