// Measure how much room a lateral branch has from the planting site.
// A wall never translates the main stem or redirects it towards the road.
// Constrain the skeleton before meshing, including the tips under the leaves.
export function growthSpace(x,z,plan){
  const faces=[]
  let ceiling=Infinity
  for(const item of plan){
    const angle=item.yaw??0, c=Math.cos(angle),s=Math.sin(angle)
    const u=c*(x-item.x)-s*(z-item.z),v=s*(x-item.x)+c*(z-item.z)
    // Unloaded neighbours can have a wall just over the property line.
    // Protect the street canopy without reading another tile's generation.
    if(item.type==='townGround'&&item.chunk||item.type==='countryGround'||item.type==='lakeshore'){
      for(const [t,dx,dz] of [[u,c,-s],[v,s,c]]){
        if(Math.abs(t)>9){
          const sign=-Math.sign(t)
          faces.push({nx:dx*sign,nz:dz*sign,room:Math.max(.5,17.64-Math.abs(t))})
        }
      }
      continue
    }
    if(item.type==='streetLine'&&Math.abs(u)<5)ceiling=Math.min(ceiling,10.02)
    if(item.type==='lane'&&item.utility){
      const {x,stations,height=13.19}=item.utility
      // Lower conductor hangs 1.04 m below the top and sags up to .96 m.
      if(Math.abs(u-x)<7.5&&v>Math.min(...stations)-6&&v<Math.max(...stations)+6)
        ceiling=Math.min(ceiling,height-2.45)
      continue
    }
    const house=item.type==='house'
    const outer=item.type==='highStreet'||item.type==='oldLaneHouse'||item.type==='arcadeCorner'
    const seededCivic=(item.family!==undefined||item.type==='waterTower')&&
      ({estateGate:[7.4,1.65],marketArch:[3.23,.37],waterTower:[3.8,3.8],busStop:[3.4,1.1],bikeShed:[3.83,1.4],brickStores:[4.41,2.15]})[item.type]
    if(!house&&!outer&&item.type!=='shop'&&!seededCivic)continue
    const a=seededCivic?seededCivic[0]:house?(item.slots??7)*1.8:outer?(item.type==='arcadeCorner'?(item.width??17)/2:item.width/2):4.8
    const b=seededCivic?seededCivic[1]:house?(item.depth??9.4)*.5:item.type==='arcadeCorner'?7:
      item.type==='highStreet'?(v>0?5.4:3.65):item.type==='oldLaneHouse'?(v>0?4.23:3.15):3.18
    const du=Math.abs(u)-a,dv=Math.abs(v)-b
    if(Math.max(du,dv)>10)continue
    const side=du>dv
    const sign=Math.sign(side?u:v)
    const nx=sign*(side?c:s),nz=sign*(side?-s:c)
    const projection=seededCivic||outer?0:house?(side?.59:v>0?1.71:Math.abs(u)<4.5?1.54:.65):(side?1.1:v>0?2.1:.62)
    const room=Math.max(.23,(side?du:dv)-projection-.39)
    faces.push({nx,nz,room})
  }
  return p=>{
    const q=p.slice()
    if(q[1]<.7)return q
    for(const {nx,nz,room} of faces){
      const dx=q[0]-x,dz=q[2]-z
      const reach=-(nx*dx+nz*dz)
      const free=Math.max(.16,room*.44), space=room-free
      if(reach<=free)continue
      // Shorten only the wall-facing component. Continue a little upwards
      // and along the wall so that the enclosed side still carries foliage.
      // The mapping is smooth, monotone and leaves the leader undisturbed.
      const extra=reach-free,shortened=extra*extra/(space+extra)
      const along=.24*shortened*Math.tanh((nx*dz-nz*dx)*1.7)
      q[0]+=nx*shortened-nz*along
      q[2]+=nz*shortened+nx*along
      q[1]+=.21*shortened
    }
    if(q[1]>ceiling-.5)q[1]=ceiling-.5/(1+2*(q[1]-ceiling+.5))
    return q
  }
}
