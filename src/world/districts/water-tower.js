import {PI,TAU,rand,pick,vary,box,quad,rod,column,solid,lod,M,FX} from '../geometry.js'

// A municipal tank on four concrete piers. All dimensions are local metres;
// callers position and seed the asset before invoking it.
export function waterTower(item={},proxy=false){
  const concrete=pick([0xaaa99b,0xb1ad9e,0xa49f90,0xb5b0a2])
  const band=pick([0x9e5044,0xa95849,0x9d584c])
  const iron=0x66685f,stain=0x77796c
  const sides=proxy?8:16
  const pier=1.72,top=14.4

  // Individual collision volumes preserve the open space between the legs.
  for(const x of [-pier,pier])for(const z of [-pier,pier]){
    column(x,0,z,.52,top,concrete,M.plaster,proxy?6:8,.43,FX.wall)
    if(!proxy){
      solid(x,top/2,z,1.04,top,1.04)
      // Thin weather marks sit on the outward faces, above the footing.
      const height=rand(3.8,9.2),width=rand(.08,.18),offset=rand(-.17,.17)
      const face=z>0?z+.516:z-.516
      const a=[x+offset-width/2,.38,face],b=[x+offset+width/2,.38,face]
      const c=[x+offset+width/2,height,face],d=[x+offset-width/2,height,face]
      if(z>0)quad(a,b,c,d,stain,M.plaster,FX.wall)
      else quad(b,a,d,c,stain,M.plaster,FX.wall)
    }
  }
  for(const z of [-pier,pier])box(0,7.2,z,3.75,.42,.44,concrete,M.plaster,FX.wall)
  for(const x of [-pier,pier])box(x,7.2,0,.44,.42,3.75,concrete,M.plaster,FX.wall)

  // The underside flares into the reservoir, then a worn red municipal band
  // wraps the cylindrical body. A low conical cap closes the silhouette.
  column(0,14.1,0,1.38,2.55,concrete,M.plaster,sides,3.23,FX.wall)
  column(0,16.65,0,3.23,2.15,concrete,M.plaster,sides,3.23,FX.wall)
  column(0,18.8,0,3.23,.8,band,M.paint,sides,3.23,FX.wall)
  column(0,19.6,0,3.23,1.48,concrete,M.plaster,sides,3.23,FX.wall)
  column(0,21.08,0,3.32,.23,0x929487,M.stone,sides,3.32)
  column(0,21.31,0,3.25,.68,concrete,M.plaster,sides,.48,FX.wall)
  column(0,21.99,0,.49,.22,0x878a7e,M.stone,8)
  rod([0,22.21,0],[0,23.7,0],.035,iron,M.iron,5,.035,FX.metal,0,false)

  if(proxy)return
  // An access ladder and its half-round cage stay inside the tower footprint.
  for(const x of [-.29,.29])rod([x,.25,3.17],[x,16.55,3.17],.032,iron,M.iron,5,.032,FX.metal,0,false)
  for(let y=.58;y<16.5;y+=.38)rod([-.29,y,3.17],[.29,y,3.17],.022,iron,M.iron,5,.022,FX.metal,0,false)
  for(let y=3;y<16.3;y+=.9){
    // Semicircular hoops project outwards and terminate at the ladder rails.
    let previous=[-.29,y,3.17]
    for(let i=1;i<=8;i++){
      const a=PI-i*PI/8,next=[.29*Math.cos(a),y,3.17+.45*Math.sin(a)]
      rod(previous,next,.018,iron,M.iron,4,.018,FX.metal,0,false)
      previous=next
    }
  }
  for(const x of [-.2,0,.2]){
    const z=3.17+.45*Math.sqrt(1-(x/.29)**2)
    rod([x,3,z],[x,16.3,z],.016,iron,M.iron,4,.016,FX.metal,0,false)
  }
  // A narrow maintenance rail follows the roof rim, with no new textures.
  lod(1,()=>{
    const n=12,r=3.38
    for(let i=0;i<n;i++){
      const a=TAU*i/n,b=TAU*(i+1)/n
      const x=r*Math.cos(a),z=r*Math.sin(a),X=r*Math.cos(b),Z=r*Math.sin(b)
      rod([x,21.29,z],[x,22.25,z],.027,iron,M.iron,4,.027,FX.metal,0,false)
      for(const y of [21.77,22.25])rod([x,y,z],[X,y,Z],.024,iron,M.iron,4,.024,FX.metal,0,false)
    }
    // Hairline runoff streaks below the rim make the tank read as old concrete.
    for(let i=0;i<8;i++){
      const a=TAU*(i+.23)/8,r=3.235,h=rand(.45,1.2),w=rand(.035,.09)
      const x=r*Math.cos(a),z=r*Math.sin(a),dx=-Math.sin(a)*w,dz=Math.cos(a)*w
      quad([x-dx,21.02-h,z-dz],[x+dx,21.02-h,z+dz],
        [x+dx,21.02,z+dz],[x-dx,21.02,z-dz],vary(stain,.97),M.plaster,FX.wall)
    }
  })
}
