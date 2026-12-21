// A boot bridges mortar. A 7 mm filter does not. Index the actual finished
// carriageway and stone crowns for litter, leaving open joints unoccupied.
// These few triangle references are discarded with the tile compiler.
import {TILE_SIZE} from './limits.js'

export function streetSurface(){
  const bins=new Map(),half=TILE_SIZE/2
  const bin=(x,z)=>Math.floor(x+half)+Math.floor(z+half)*TILE_SIZE
  function add(a,b,c){
    const ux=b[0]-a[0],uz=b[2]-a[2],vx=c[0]-a[0],vz=c[2]-a[2]
    const det=ux*vz-vx*uz
    if(Math.abs(det)<1e-10)return
    const face={x:a[0],z:a[2],y:a[1],ux,uz,vx,vz,det,uy:b[1]-a[1],vy:c[1]-a[1]}
    const right=Math.floor(Math.max(a[0],b[0],c[0])),front=Math.floor(Math.max(a[2],b[2],c[2]))
    for(let x=Math.floor(Math.min(a[0],b[0],c[0]));x<=right;x++){
      for(let z=Math.floor(Math.min(a[2],b[2],c[2]));z<=front;z++){
        const key=bin(x,z)
        const list=bins.get(key)
        if(list)list.push(face)
        else bins.set(key,[face])
      }
    }
  }
  function sample(x,z){
    const list=bins.get(bin(x,z))
    if(!list)return null
    let result=null
    for(const f of list){
      const dx=x-f.x,dz=z-f.z
      const u=(dx*f.vz-dz*f.vx)/f.det,v=(dz*f.ux-dx*f.uz)/f.det
      if(u>=-1e-7&&v>=-1e-7&&u+v<=1.0000001){
        const y=f.y+u*f.uy+v*f.vy
        if(result===null||y>result)result=y
      }
    }
    return result
  }
  return {add,sample}
}
