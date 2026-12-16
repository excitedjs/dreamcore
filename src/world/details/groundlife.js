import {TAU,seeded,lod,rand,pick,local,triangle,box,quad,card,M,FX} from '../geometry.js'

// Small, isolated accents: road surface is y=0, pavement is y=.052,
// kerb top is y=.112, and the lane beds are at y=.075.
function leaf(x,y,z,scale){
  local(x,y,z,rand(0,TAU),()=>{
    const w=scale*rand(.28,.44), l=scale, lift=rand(.006,.017)
    const col=pick([0x9c854c,0xa8965f,0x897951,0xb2a16c,0x77794f])
    // Folded midrib gives each leaf a real silhouette and catches the light.
    const a=[0,y, -l*.53], b=[-w,y+.002,-l*.04], c=[0,y+lift,l*.48], d=[w,y+.002,-l*.04], mid=[0,y+lift*.65,0]
    triangle(a,b,mid,col); triangle(b,c,mid,col)
    triangle(a,mid,d,col); triangle(d,mid,c,col)
  })
}
function blades(x,y,z,size){
  local(x,y,z,rand(0,TAU),()=>{
    const col=pick([0x77855c,0x849064,0x8c9566])
    for(let i=0;i<3;i++){
      const a=i*TAU/3, dx=Math.cos(a),dz=Math.sin(a), h=size*rand(.7,1.1)
      // Individual tapered blades, rooted just below the surface.
      triangle([-dz*size*.09,y,dx*size*.09],[dz*size*.09,y,-dx*size*.09],[dx*size*.25,y+h,dz*size*.25],col,M.plain,FX.weed)
    }
  })
}
function scatter(x,y,z,count,spreadX,spreadZ){
  for(let i=0;i<count;i++){
    // Most material gathers close to the seam, with a few outliers.
    const dx=(rand()+rand()-1)*spreadX, dz=(rand()+rand()-1)*spreadZ
    leaf(x+dx,y+.002,z+dz,rand(.055,.14))
  }
}
function grit(x,y,z){
  local(x,y,z,rand(0,TAU),()=>{
    const w=rand(.025,.065),d=rand(.035,.10),h=rand(.006,.018)
    const c=pick([0x817967,0x918675,0x706d60])
    // Angular, partly buried chip with a sloping top.
    const a=[-w,y,-d],b=[w,y,-d*.7],c1=[w*.6,y,d],d1=[-w*.8,y,d*.7],top=[0,y+h,0]
    triangle(a,d1,top,c);triangle(d1,c1,top,c);triangle(c1,b,top,c);triangle(b,a,top,c)
  })
}
function grille(side,z){
  // The existing drain atlas sits at y=.012, under this shallow iron frame.
  const x=side*3.713
  box(x,.015,z,.46,.008,.72,0x454b46,M.iron)
  for(const s of [-1,1]){
    box(x+s*.216,.021,z,.024,.007,.70,0x77786b,M.iron)
    box(x,.021,z+s*.34,.43,.007,.024,0x77786b,M.iron)
  }
  for(let i=-5;i<=5;i++)box(x,.022,z+i*.054,.39,.008,.017,0x787a6d,M.iron)
}
function curbSeam(side,z){
  // A low broken lip on the asphalt side of the kerb, interrupted and uneven.
  const x=side*3.907, length=rand(.20,.48), h=rand(.009,.022)
  local(x,0,z,0,()=>{
    const a=[-side*.025,.002,-length*.5],b=[side*.018,.002,-length*.47],c=[side*.018,h,length*.42],d=[-side*.016,.002,length*.5]
    quad(a,d,c,b,0x888174,M.stone)
    for(let i=0;i<3;i++)grit(-side*rand(.035,.15),.001,rand(-length*.7,length*.7))
  })
}
export function groundlife(){
  seeded(427319,()=>lod(2,()=>{
    // Existing drain locations are derived from the same kerb modules as street().
    for(const side of [-1,1])for(const [from,to] of [[-73,-6.38],[6.27,45.567]]){
      const n=Math.floor((to-from)/1.15)
      for(let i=3;i<n;i+=18){
        const z=from+.569+i*1.15
        grille(side,z)
        scatter(side*3.88,.003,z+rand(.42,.7),5,.09,.25)
      }
      for(let i=0;i<13;i++){
        const z=rand(from+.8,to-.8)
        curbSeam(side,z)
        if(i%2===0){
          scatter(side*3.82,.003,z,rand(3,7)|0,.13,.45)
          blades(side*4.18,.051,z+rand(-.2,.2),rand(.09,.18))
        }
      }
    }
    // Around poles on the pavement, deliberately outside their concrete feet.
    for(const z of [42,16.64,-10.68,-37.15,-63.46]){
      scatter(-4.82,.053,z+.25,5,.16,.24)
      blades(-4.79,.051,z-.22,.13)
    }
    for(const z of [-54.71,-25.553,7.091,26.844,43.979]){
      scatter(5.43,.053,z+.17,4,.14,.22)
    }
    // Planted margins near the starting court, on the actual soil surface.
    for(const [x,z] of [[-8.7,10],[-8.7,14.2],[-8.7,30],[-8.7,35],[8.5,31],[8.5,36]]){
      scatter(x,.077,z,6,.30,.55)
      for(let i=0;i<2;i++)blades(x+rand(-.15,.15),.075,z+rand(-.3,.3),rand(.1,.2))
    }
    // A few fragments at the west block return, outside the doorway approaches.
    for(const z of [32.2,35.1,37.2]){
      scatter(-10.48,.002,z,5,.12,.38)
      blades(-10.47,0,z+.25,.14)
      for(let i=0;i<3;i++)grit(-10.46+rand(0,.15),.001,z+rand(-.35,.35))
    }
  }))
}
