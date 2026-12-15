import {Q,PI,TAU,hangingFabric,local,at,lod,rand,pick,vary,box,block,quad,flat,panel,rod,column,tube,solid,light,wire,loop,card,vadd,vmul,unit,cross,vsub,M,FX} from './geometry.js'
const dark=0x363936,steel=0x858987,fern=0x385635
export function tuft(x,y,z,size=.6){
  local(x,y,z,rand(0,TAU),()=>{
    const h=rand(.55,.85)*size, col=vary(0xb5cd90,rand(.69,1.24))
    card([0,h*.5,0],[size,0,0],[.08,h,0],col,'grass',FX.weed,0,[0,1,0])
    card([0,h*.46,0],[0,0,size],[0,h,0],col,'grass',FX.weed,0,[0,1,0])
    // A third, leaning blade fan fills the gaps between the crossed cards.
    lod(1,()=>card([size*.08,h*.4,0],[size*.57,0,size*.57],[-size*.16,h*.8,size*.12],col,'grass',FX.weed,0,[0,1,0]))
  })
}
export function verge(x,z,w,d,num=24){
  lod(1,()=>{for(let i=0;i<num;i++)tuft(x+rand(-w*.5,w*.5),.025,z+rand(-d*.5,d*.5),rand(.21,.76))})
}
function branchLeaves(x,y,z,diameter,base,shrub=false){
  const norm=unit([x-base[0],(y-base[1])*.8+.16,z-base[2]])
  const a=rand(0,TAU)
  const h=rand(-.56,.67),c=Math.sqrt(1-h*h)
  const up=unit([Math.sin(a)*c,h,Math.cos(a)*c])
  const dx=unit(cross(up,[0,1,0])),dy=unit(cross(dx,up))
  const rot=rand(-1.39,1.39),w=diameter*rand(.73,1.21)
  const U=vmul(vadd(vmul(dx,Math.cos(rot)),vmul(dy,Math.sin(rot))),w)
  const V=vmul(vadd(vmul(dy,Math.cos(rot)),vmul(dx,-Math.sin(rot))),w*.94)
  const leaf=shrub?pick([0x75b079,0x568b73,0x83b075]):pick([0x91b98d,0xabbe94,0xbfc67d,0x90bc81,0xc6cc89])
  const col=vary(leaf,rand(.74,1.15)*(.93+.16*norm[1]))
  // Overlapping smaller sprays make the edge of each crown irregular while
  // retaining the original random draws and the existing leaf atlas.
  const p=[x,y,z]
  card(p,vmul(U,.82),vmul(V,.82),col,-3,FX.leaf,0,norm)
  lod(1,()=>{
    const u=vmul(U,.52),v=vmul(V,.56)
    card(vadd(p,vadd(vmul(U,.26),vmul(V,.13))),u,v,col,-3,FX.leaf,0,norm)
    card(vadd(p,vadd(vmul(U,-.24),vmul(V,-.15))),vmul(v,.92),vmul(u,-1.05),col,-3,FX.leaf,0,norm)
  })
}
export function bush(x,y,z,s=1){
  for(let i=0;i<15;i++){
    const a=rand(0,TAU),r=rand(.1,.5)*s
    branchLeaves(x+r*Math.cos(a),y+rand(.16,.54)*s,z+r*Math.sin(a),s*.79,[x,y,z],true)
  }
}
export function pot(x,y,z,s=.34){
  const terra=pick([0xb66949,0x945335,0x955838,0xa3664a,0x766859])
  column(x,y,z,s*.32,s*.73,terra,7,9,s*.5)
  column(x,y+s*.71,z,s*.54,s*.12,vary(terra),7)
  column(x,y+s*.81,z,s*.45,s*.04,0x3b2a1f,7)
  bush(x,y+s*.85,z,s*1.26)
}
export function tree(x,z,h=9,width=1,coarse=false){
  const r=h*.021*rand(.76,1.32),bark=vary(0x68533e),base=[x,h*.67,z]
  const split=[x+rand(-.24,.24),h*rand(.25,.4),z+rand(-.24,.24)]
  const foot=[x,0,z],stem=vadd(vmul(foot,.72),vmul(split,.28))
  rod(foot,stem,r*1.45,0xc7c6ab,M.bark,8,r)
  rod(stem,split,r,bark,M.bark,8,r*.79)
  if(!coarse){
    solid(x,1.2,z,r*1.67,2.6,r*1.67)
    for(let i=0;i<5;i++){
      const a=rand(0,TAU)
      rod([x,.28,z],[x+Math.cos(a)*r*2.3,.04,z+Math.sin(a)*r*2.3],r*.8,0x9b9676,9,6,r*.16)
    }
    // Shallow buttress roots merge the trunk into the ground without adding
    // collision or expanding the planted footprint.
    lod(1,()=>{for(let i=0;i<4;i++){
      const a=i*TAU/4+x*.37+z*.19
      rod([x+Math.cos(a)*r*.5,.32,z+Math.sin(a)*r*.5],
        [x+Math.cos(a)*r*2.05,.025,z+Math.sin(a)*r*2.05],r*.38,0x92866d,M.bark,5,r*.04,0,0,false)
    }})
    lod(1,()=>{for(let i=0;i<6;i++)tuft(x+rand(-.45,.45),.06,z+rand(-.45,.45),rand(.2,.61))})
  }
  const turns=coarse?5:7
  const start=rand(0,TAU)
  for(let i=0;i<turns;i++){
    const a=i*2.4+start,dx=Math.cos(a)*width,dz=Math.sin(a)*width
    const w=rand(.13,.29)*(i===0?.3:1),top=i===0?.93:rand(.58,.87)
    const mid=[x+h*dx*w*.49,h*(top*.46+.22),z+h*dz*w*.42]
    const end=[x+h*dx*w,h*top,z+h*dz*w]
    rod(split,mid,r*.57,bark,9,coarse?4:6,r*.35,0,0,false)
    rod(mid,end,r*.35,bark,9,5,r*.09,0,0,false)
    if(!coarse)for(let j=0;j<3;j++){
      const side=vadd(end,[rand(-.132,.132)*h*width,rand(-.136,.111)*h,rand(-.136,.136)*h*width])
      rod(mid,side,r*.19,bark,9,4,r*.013,0,0,false)
      lod(1,()=>{
        const axis=vsub(side,mid),out=unit([axis[0],0,axis[2]])
        const fork=vadd(mid,vmul(axis,.68))
        const tip=vadd(side,[out[2]*h*.055,h*.035,-out[0]*h*.055])
        rod(fork,tip,r*.065,bark,M.bark,4,r*.008,0,0,false)
      })
    }
    for(let j=0;j<(coarse?5:14);j++){
      const extent=(j===0?.02:.123)*h
      const v=vadd(end,[rand(-extent,extent)*width,rand(-extent,extent),rand(-extent,extent)*width])
      branchLeaves(...v,(coarse?.38:rand(.172,.282))*h*Math.min(1,width+.15),base)
    }
  }
}
export function grove(x,z,w,d,count,h=8){
  const raised=Math.abs(x)<10&&z>0
  flat(x,raised?.075:.02,z,w,d,0x939464,M.soil)
  verge(x,z,w,d,Math.min(230,w*d*.62))
  for(let i=0;i<count;i++){
    const a=rand(-.44,.44),b=rand(-.44,.44),height=rand(h*.68,h*1.25),spread=rand(.72,1.08)
    if(raised){
      const Z=z+((i+.5+b*.39)/count-.5)*d
      const landmark=z<18&&i===1
      tree(x+w*a*.49,Z,landmark?12.92:height,landmark?1.31:spread)
    }else tree(x+w*a,z+d*b,height,spread)
  }
  for(let i=0;i<count*2;i++)bush(x+rand(-w*.45,w*.45),.04,z+rand(-d*.45,d*.45),rand(.6,1.82))
}
export function lamp(x,z,yaw=0,height=5.25){
  local(x,0,z,yaw,()=>{
    const paint=vary(0x455b55)
    column(0,0,0,.19,.32,0x726d61,7)
    column(0,.32,0,.099,height-.31,paint,10,10,.053)
    solid(0,1,0,.24,3,.24)
    tube([[0,height-.42,0],[0,height-.12,.18],[0,height+.04,.48],[0,height+.09,1.18]],.044,paint,10)
    rod([0,height-.76,0],[0,height+.03,.68],.021,paint,10)
    column(0,height-.04,1.12,.31,.14,paint,10,16,.086)
    column(0,height-.121,1.12,.164,.099,0xffd99c,-1,12,.235,FX.lamp,5)
    light(0,height-.29,1.12,2.25,0)
  })
}
export function pole(x,z,side=1){
  local(x,0,z,0,()=>{
    const cement=vary(0x9a9281)
    column(0,0,0,.177,8.9,cement,7,12,.107)
    column(0,0,0,.195,.62,0xaa9d7a,7,12,.19)
    for(let j=0;j<3;j++)column(0,.18+j*.23,0,.197,.09,0x423e30,-1,12,.191)
    solid(0,1,0,.34,3,.34)
    for(const y of [8.31,7.2]){
      box(0,y,0,2.16,.117,.14,0x49443a,10)
      for(let k=-1;k<=1;k+=2){
        rod([0,y-.7,0],[k*.82,y,0],.024,dark,10)
        for(const d of [.52,.97]){
          column(k*d,y,0,.054,.26,0x5e615c,10)
          for(let n=0;n<2;n++)column(k*d,y+.14+n*.067,0,.09,.038,0xb1b2a3,-1,8)
        }
      }
    }
    for(const y of [4,5.13,5.68,6.6,7.9])column(0,y,0,.15,.077,0x453e37,10,12)
    box(0,4.83,-.19,.42,.46,.21,0x747670,7)
    wire([0,5.5,0],[.04,4.91,-.26],.62,.022)
    loop(.09,4.13,-.18,.328,.033,0x2a2926,true,14)
    panel(0,1.76,.178,.18,.27,'notice',0xafad99)
    if(side){
      const a=side
      tube([[0,5.21,0],[a*.42,5.72,0],[a*.9,5.92,0],[a*1.79,5.95,0]],.052,0x61625c,10)
      rod([0,4.94,0],[a*.81,5.86,0],.022,0x6c6558)
      box(a*1.71,5.93,0,.81,.15,.37,0x5a625b,7)
      box(a*1.76,5.826,0,.638,.065,.298,0xffd8a2,-1,FX.lamp,6)
      light(a*1.76,5.65,0,2.55,0)
    }
  })
}
export function powerLines(x,zlist){
  zlist.forEach((z,i)=>{
    pole(x,z,i%2||i===0?1:0)
    if(i){
      const last=zlist[i-1]
      for(const k of [-.97,-.52,.52,.97])wire([x+k,8.57,last],[x+k,8.57,z],rand(.67,1.19),.016)
      for(const k of [-.97,.97])wire([x+k,7.46,last],[x+k,7.46,z],rand(.8,1.24),.021)
      wire([x,5.64,last],[x,5.64,z],.62,.034)
      wire([x+.13,5.56,last],[x+.09,5.51,z],1.01,.019)
    }
  })
}
export function bench(x,z,yaw=0){
  local(x,.045,z,yaw,()=>{
    const paint=pick([0x92623b,0x804830,0x456963,0x834423])
    for(const a of [-.78,.78]){
      box(a,.235,0,.112,.48,.51,0x858477,7)
      rod([a,.25,-.18],[a,.92,-.31],.037,dark,10)
    }
    for(let i=0;i<5;i++)box(0,.454,-.23+i*.115,2.06,.06,.102,vary(paint),M.wood)
    for(let i=0;i<3;i++)box(0,.62+i*.125,-.193-i*.026,2.06,.105,.048,vary(paint),M.wood)
    solid(0,.42,0,2,.9,.53)
  })
}
export function bicycle(x,z,angle=0,col=0x243d3a){
  local(x,.025,z,angle,()=>{
    const rubber=0x242529,rim=0xb4b5ad
    for(let a of [-.55,.55]){
      loop(a,.35,0,.336,.023,rubber,true,28);loop(a,.35,0,.303,.012,rim,true,28)
      for(let i=0;i<12;i++){
        const t=i*PI/12,dx=.3*Math.cos(t),dy=.3*Math.sin(t)
        rod([a+dx,.35+dy,0],[a-dx,.35-dy,0],.0029,rim,-1,3,.0029,6,0,false)
      }
      rod([a,.35,-.06],[a,.35,.06],.037,rim)
      const guard=[]
      for(let i=0;i<13;i++){let t=.13+i*.245;guard.push([a+.376*Math.cos(t),.35+.376*Math.sin(t),0])}
      tube(guard,.018,col)
    }
    const axle=[-.08,.306,0],seat=[-.24,.84,0]
    tube([axle,seat,[.352,.846,0],[.55,.35,0]],.021,col,10)
    tube([seat,[-.55,.35,0],axle,[.389,.74,0]],.018,col,10)
    tube([[.41,.68,0],[.285,1.09,0],[.286,1.09,.229],[.14,1.096,.229]],.016,rim)
    tube([[.285,1.09,0],[.286,1.09,-.229],[.14,1.096,-.229]],.016,rim)
    for(const a of [-1,1])rod([.12,1.09,a*.229],[.235,1.09,a*.229],.022,rubber)
    rod(seat,[-.24,.938,0],.021,rim)
    box(-.27,.954,0,.256,.065,.157,0x3d322a,10)
    box(-.583,.754,0,.433,.036,.17,col,10)
    tube([[-.73,.77,0],[-.55,.35,0],[-.46,.746,0]],.011,col)
    loop(-.08,.307,.046,.114,.016,steel,true,16)
    rod([-.55,.35,.052],[-.08,.306,.052],.044,col,10,6,.075)
    rod([-.11,.26,0],[-.23,.006,.16],.014,rim)
    for(const y of [.832,.94,1.025])for(const s of [-1,1])tube([[.356,y,s*.159],[.677,y,s*.159],[.677,y,0]],.007,dark,-1,4)
    for(let j=0;j<=4;j++)for(const k of [-1,1])rod([.36+.079*j,.83,k*.16],[.36+.079*j,1.03,k*.16],.005,dark,-1,4)
    solid(0,.49,0,1.68,.91,.366)
  })
}
export function laundry(x,y,z,length,angle=0){
  local(x,y,z,angle,()=>{
    wire([-length/2,0,0],[length/2,0,0],.126,.011,0x484337)
    const count=Math.floor(length/1.08)
    for(let i=0;i<count;i++){
      const t=(i+.55)/count, a=(t-.5)*length
      const shirt=rand()<.56
      const w=rand(.64,.96),h=shirt?w*1.26:rand(.68,1.44)
      const col=pick([0xd8d2ab,0xb8cbd6,0xd9dfd5,0xb24c47,0x517578,0x9da994,0x345381,0xc6a17e])
      hangingFabric(a,length,w,h,col,shirt,i*2.84+x*.61+z*.41)
      for(const side of [-1,1]){
        const xx=a+side*w*(shirt?.172:.358),u=xx/length+.5
        box(xx,-.504*u*(1-u),.012,.029,.091,.035,0xc2986e,M.wood)
      }
    }
  })
}
export function awning(x,y,z,w,reach,red=true){
  local(x,y,z,0,()=>{
    const n=Math.ceil(w/.225),u=w/n,drop=.15+reach*.18
    for(let i=0;i<n;i++){
      const a=u*i-w*.5, b=a+u
      const col=vary((i%2)?0xe9e3c2:(red?0xb43124:0x277c70),rand(.953,1.07))
      quad([a,-drop,reach],[b,-drop,reach],[b,0,0],[a,0,0],col,12)
      panel(a+u/2,-drop-.103,reach,u,.208,12,col)
    }
    for(let k of [-1,1]){
      rod([k*(w/2-.06),-.93,0],[k*(w/2-.06),-drop,reach],.022,dark)
    }
    rod([-w*.5,-drop,reach],[w*.5,-drop,reach],.027,steel)
  })
}
export function notice(x,z,ang=0){
  local(x,0,z,ang,()=>{
    box(0,1.555,0,3.84,1.63,.106,0x315451,10)
    box(0,2.429,0,4.03,.093,.59,0x486566,10)
    for(const k of [-1,1])column(k*1.74,.01,0,.053,2.46,0x456461,10)
    panel(0,2.177,.06,1.05,.249,'courtTitle')
    panel(-.72,1.438,.061,1.594,1.073,'notice')
    panel(.56,1.438,.061,.694,1.077,'ad3')
    panel(1.376,1.438,.061,.69,1.077,'ad5')
    solid(0,1.1,0,3.84,2,.2)
  })
}
