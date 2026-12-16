import {TAU,local,seeded,rand,pick,vary,triangle,quad,box} from '../geometry.js'

const litter=[0xa48349,0x816139,0xb59250,0x887a43,0x88853c,0x75642b,0x94723c,0x806043,0x777c39]
// The centre fold sits above two curled margins. The stem and the lowest
// lobe touch the paving. These dead leaves do not animate with the canopy.
function fallenLeaf(size,plane){
  const tint=vary(pick(litter)), curl=rand(.025,.104)*size
  const centre=[0,curl*.63,0],base=[0,0,.27*size],tip=[0,curl*.36,-.51*size]
  const outline=plane?[[.32,.252],[.227,.072],[.46,-.17],[.165,-.13],[.131,-.26]]:
    [[.14,.18],[.196,.035],[.137,-.233]]
  for(const side of [-1,1]){
    const width=size*side*rand(.79,1.04)
    let prev=base
    for(let i=0;i<=outline.length;i++){
      const next=i===outline.length?tip:[width*outline[i][0],i===1?0:rand(.08,1)*curl,outline[i][1]*size]
      triangle(centre,side>0?prev:next,side>0?next:prev,vary(tint,rand(.89,1.07)))
      prev=next
    }
  }
  const w=size*.009
  quad([-w,.001,.49*size],[w,.001,.49*size],[w,0,base[2]],[-w,0,base[2]],vary(tint,.75))
}

function pebble(size){
  const tint=pick([0x635e55,0x736a5d,0x8f8676,0x554a42,0xa19784])
  const top=[.06*size,.232*size,0]
  const rim=[[0,0,.4*size],[.47*size,0,0],[0,0,-.27*size],[-.46*size,0,-.13*size]]
  for(let i=0;i<4;i++)triangle(top,rim[i],rim[(i+1)%4],vary(tint))
}
function twig(size){
  const col=pick([0x564333,0x67503a,0x725636])
  const w=.003
  quad([-.006,0,size*.5],[0,.001,size*.5],[.016,.004,0],[.01,.004,0],col)
  quad([.01,.004,0],[.016,.004,0],[w,0,-size*.47],[0,0,-size*.47],col)
  triangle([.012,.004,0],[.015,.004,0],[.054,0,-size*.24],col)
}

// A torn ice-pop sleeve with a faded two-colour stripe across the fold.
function wrapper(){
  const paper=0xcac0a0, ink=pick([0x9d5140,0x557d76])
  const bands=[[-.034,0],[0,.009],[.029,0]]
  const folds=bands.map(([x,y])=>[[x,0,rand(.04,.063)],[x,y,.017],[x,y,.003],[x,y,-.004],[x,0,-.052]])
  for(let i=0;i<2;i++)for(let j=0;j<4;j++){
    const a=folds[i],b=folds[i+1]
    quad(a[j],b[j],b[j+1],a[j+1],j===1?ink:paper)
  }
}

// Conservative ground footprints in each asset's own frame. Avoid spreading
// into wells, under the shop entrance or across the feet of parked cycles.
const feet={tree:[.72,.72],lamp:[.21,.21],bench:[1.06,.32],planters:[1.1,.45],
  shop:[5.35,3.78],iceCart:[1.18,.58],bicycle:[.95,.29],washStand:[1.2,.62],
  brickStores:[4.4,2.12],bikeShed:[3.8,1.41],notice:[1.06,.28]}

export function roadScatter(lane,context,surfaceHeight,drains=[]){
  const c=Math.cos(lane.yaw??0),s=Math.sin(lane.yaw??0)
  const obstacles=[]
  for(const asset of context){
    const size=asset.type==='house'?[(asset.slots??7)*1.8,(asset.depth??9.4)*.5+.58]:feet[asset.type]
    if(size)obstacles.push({x:asset.x,z:asset.z,c:Math.cos(asset.yaw??0),s:Math.sin(asset.yaw??0),size})
  }
  const placed=[]
  function drop(x,z,kind,size){
    const u=(x-lane.x)*c-(z-lane.z)*s,v=(z-lane.z)*c+(x-lane.x)*s
    const r=size*.55
    if(Math.abs(Math.abs(u)-2.27)<.075+r)return
    if(drains.some(([a,b])=>Math.abs(u-a)<.18+r&&Math.abs(v-b)<.32+r))return
    if([29,9,-11].some(b=>Math.hypot(u+1.46,v-b)<.33+r))return
    if(lane.utility?.stations?.some(b=>Math.hypot(u-lane.utility.x,v-b)<.22+r))return
    for(const o of obstacles){
      const dx=x-o.x,dz=z-o.z
      if(Math.abs(o.c*dx-o.s*dz)<o.size[0]+r&&Math.abs(o.s*dx+o.c*dz)<o.size[1]+r)return
    }
    for(const p of placed)if((x-p.x)**2+(z-p.z)**2<(p.r+r)**2)return
    let y=surfaceHeight(x,z,context),low=y
    for(const dx of [-r,r])for(const dz of [-r,r]){
      const h=surfaceHeight(x+dx,z+dz,context)
      low=Math.min(low,h);y=Math.max(y,h)
    }
    if(y-low>.004)return
    placed.push({x,z,r})
    local(x,y+.0015,z,rand(0,TAU),()=>{
      if(kind==='stone')pebble(size)
      else if(kind==='twig')twig(size)
      else if(kind==='paper')wrapper()
      else if(kind==='stick')box(0,.001,0,.011,.002,size,0xbda570)
      else fallenLeaf(size,kind==='plane')
    })
  }
  function scatter(x,z,plane){
    const k=rand()
    if(k<.25)drop(x,z,'stone',rand(.022,.064))
    else if(k<.309)drop(x,z,'twig',rand(.11,.24))
    else if(plane)drop(x,z,'plane',rand(.113,.214))
    else drop(x,z,'leaf',rand(.072,.149))
  }
  const roadside=(u,v)=>scatter(lane.x+c*u+s*v,lane.z-s*u+c*v,rand()<.59)
  seeded((lane.seed??199807)^0x9362,()=>{
    for(const [u,v] of drains){
      const end=pick([-1,1])
      for(let i=0;i<9;i++)roadside(u+Math.sign(u)*rand(-.39,.12),v+end*rand(.21,1.45))
    }
    for(let i=0;i<43;i++){
      const side=pick([-1,1]),v=rand(-24,36)
      for(let k=0;k<5;k++)roadside(side*rand(1.56,2.16),v+rand(-.57,.57))
    }
    for(let i=0;i<17;i++)roadside(rand(-1.51,1.51),rand(-24,36))
  })
  for(const item of context){
    const {type,x,z}=item
    if(type!=='tree'&&type!=='iceCart'&&type!=='shop')continue
    seeded((item.seed??(Math.round(x*100)*997+Math.round(z*100)))^0x34c5,()=>{
      if(type==='tree'){
        for(let i=0;i<3;i++){
          const a=rand(0,TAU),dist=rand(.9,2.1)
          const cx=x+Math.cos(a)*dist,cz=z+Math.sin(a)*dist
          for(let j=0;j<8;j++)scatter(cx+rand(-.54,.54),cz+rand(-.49,.49),item.species==='plane')
        }
      }else{
        const cart=type==='iceCart'
        for(let i=0;i<2;i++){
          const a=item.yaw??0,u=cart?rand(-1.89,1.75):rand(-4.3,4.3),v=cart?rand(-1.9,-.74):rand(4.15,5.36)
          drop(x+u*Math.cos(a)+v*Math.sin(a),z-u*Math.sin(a)+v*Math.cos(a),i===0?'paper':'stick',.118)
        }
      }
    })
  }
  return placed.map(({x,z,r})=>[x,z,r])
}
