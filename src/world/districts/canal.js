import {Q,PI,TAU,M,FX,local,seeded,skipRandom,rand,vary,pick,box,solid,ground,quad,triangle,flat,rod,column,wire,tube} from '../geometry.js'

const water=-.8, bank=3.52, end=46
const granite=0x8c8b7e, cap=0xaba697, iron=0x5c655d, wet=0x676955
const wood=0x6a4934, tar=0x393b35, rope=0x9c855f
const bridges=[{z:-28,half:1.478,arch:true},{z:6.4,half:2.035,arch:false}]

// A stone can span two or three slopes. Split its face at the navigation
// stations, carrying the same grain across the split and no false joint.
function cut(points,x,sign){
  const result=[]
  let a=points.at(-1)
  for(const b of points){
    if((a[0]-x)*(b[0]-x)<0){
      const t=(x-a[0])/(b[0]-a[0])
      result.push([x,a[1]+t*(b[1]-a[1])])
    }
    if(sign*(b[0]-x)>=0)result.push(b)
    a=b
  }
  return result
}

function flags(half,arch,n,step,deck){
  const edge=half-.217,count=arch?5:8
  const courses=Array.from({length:count+1},(_,i)=>{
    if(!i||i===count)return ()=>i?-edge:edge
    const z=edge*(1-2*i/count)+rand(-.046,.046),slope=rand(-.016,.016)
    return x=>z+slope*x
  })
  for(let j=0;j<count;j++){
    let left=-bank
    while(left<bank){
      const first=left===-bank
      let right=left+(first&&j%2?rand(.28,.53):rand(.61,1.13))
      if(right>bank-.29)right=bank
      const gap=rand(.003,.0056),a=left+gap,b=right-gap
      const top=x=>courses[j](x)-gap,bottom=x=>courses[j+1](x)+gap
      const corners=[[a,top(a)],[b,top(b)],[b,bottom(b)],[a,bottom(a)]]
      const ring=[]
      for(let k=0;k<4;k++){
        const [x,z]=corners[k]
        if(rand()<.62)ring.push([x,z])
        else for(const neighbour of [(k+3)%4,(k+1)%4]){
          const [u,v]=corners[neighbour],f=rand(.013,.079)/Math.hypot(u-x,v-z)
          ring.push([x+(u-x)*f,z+(v-z)*f])
        }
      }
      const angle=rand(0,TAU),size=rand(1.59,2.57)
      const c=Math.cos(angle)/size,s=Math.sin(angle)/size,u=rand(),v=rand()
      const uv=([x,z])=>[u+c*x-s*z,v+s*x+c*z]
      const stone=pick([granite,0x908c80,0x848680,0x979486,0x82837b])
      const color=vary(stone,rand(.91,1.08)*(j===0||j===count-1?.92:1))
      for(let i=Math.floor((a+bank)/step);i<n&&i*step<b+bank;i++){
        const start=i*step-bank,stop=start+step
        const xy=cut(cut(ring,start,1),stop,-1)
        if(xy.length<3)continue
        const y=deck(i),slope=(deck(i+1)-y)/step
        const p=xy.map(([x,z])=>[x,y+(x-start)*slope,z])
        const tex=xy.map(uv)
        for(let k=1;k<p.length-1;k++)
          triangle(p[0],p[k],p[k+1],color,M.stone,FX.wet,0,[...tex[0],...tex[k],...tex[k+1]])
        for(let k=0;k<p.length;k++){
          const A=p[k],B=p[(k+1)%p.length]
          if(A[0]===B[0]&&(A[0]===start||A[0]===stop))continue
          const low=([x,h,z])=>[x,h-.014,z]
          quad(low(A),low(B),B,A,0x59554a,M.stone)
        }
      }
      left=right
    }
  }
}

// Each coping stone and railing panel comes from a different part of the quarry.
function facing(a,b,c,d,color,mat=M.stone,fx=0){
  const size=mat===M.stone?1.64:1.46
  const u=rand(),v=rand(),du=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/size
  const dv=Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2])/size
  quad(a,b,c,d,color,mat,fx,0,[u,v,u+du,v+dv])
}

// The short causeways rise very gently. Navigation uses the same piecewise
// linear deck as the masonry, with both ends level with the quay.
function bridge({z,half,arch}){
  const rise=arch?.32:.14,n=14,step=2*bank/n
  const x=i=>-bank+i*step
  const deck=i=>rise*(1-(2*i/n-1)**2)
  const soffit=i=>arch?-.698+.713*Math.sqrt(Math.max(0,1-(2*i/n-1)**2)):deck(i)-.379
  local(0,0,z,0,()=>{
    for(let i=0;i<n;i++){
      const a=x(i),b=x(i+1),ya=deck(i),yb=deck(i+1),ca=soffit(i),cb=soffit(i+1)
      local((a+b)/2,0,0,Q,()=>ground(0,(ya+yb)/2,0,half*2,step,yb-ya))
      // Retain the original three/two tint draws per station. Local changes
      // to a stone never move reeds, posts or boats further down the canal.
      const seed=rand()*4294967296
      skipRandom(arch?2:1)
      if(i===0)seeded(seed,()=>flags(half,arch,n,step,deck))
      // Dark recessed mortar backs every open joint and chipped corner.
      quad([a,ya-.014,half],[b,yb-.014,half],[b,yb-.014,-half],[a,ya-.014,-half],
        0x49493e,M.stone,0,0,[a/1.7,-half/1.7,b/1.7,half/1.7])
      quad([a,ca,-half],[b,cb,-half],[b,cb,half],[a,ca,half],0x605d54,M.stone)
      for(const s of [-1,1]){
        const v=s*half
        const side=vary(granite),tint=arch?vary(cap):cap
        seeded(seed^Math.imul(s,73471),()=>{
          facing([a,ca,v],[b,cb,v],[b,yb,v],[a,ya,v],side,arch?M.brick:M.stone)
          // Projecting voussoirs pick out the stone arch above the reflections.
          if(arch){
            const f=v+.041*s
            facing([a,ca,f],[b,cb,f],[b,cb+.17,f],[a,ca+.17,f],tint,M.stone)
            facing([a,ca,v],[b,cb,v],[b,cb,f],[a,ca,f],wet,M.stone)
            facing([a,ca+.17,f],[b,cb+.17,f],[b,cb+.17,v],[a,ca+.17,v],tint,M.stone)
          }
          const y=s*(half-.107)
          facing([a,ya+.102,y+.11],[b,yb+.102,y+.11],[b,yb+.102,y-.11],[a,ya+.102,y-.11],vary(cap),M.stone,FX.wet)
          for(const edge of [y+.11,y-.11])
            facing([a,ya-.014,edge],[b,yb-.014,edge],[b,yb+.102,edge],[a,ya+.102,edge],granite,M.stone)
        })
      }
    }
    for(const s of [-1,1]){
      const v=s*(half-.107)
      solid(0,.57,v,bank*2+.28,1.19,.238)
      for(let i=0;i<=n;i+=2){
        const a=x(i),ya=deck(i)
        box(a,ya+.48,v,.179,.942,.19,vary(cap),M.stone)
        box(a,ya+.965,v,.215,.089,.225,granite,M.stone)
        if(arch)box(a,ya+.155,v,.248,.183,.256,granite,M.stone)
        if(i===n)continue
        const b=x(i+2),yb=deck(i+2)
        for(const h of [.315,.824])rod([a,ya+h,v],[b,yb+h,v],arch?.068:.039,arch?cap:iron,arch?M.stone:M.iron,arch?4:7)
        if(arch){
          const f=v+.04*s
          const tint=vary(cap)
          seeded((i+5)*1371+s,()=>{
            facing([a,ya+.334,f],[b,yb+.334,f],[b,yb+.804,f],[a,ya+.804,f],tint)
            facing([a,ya+.334,v],[b,yb+.334,v],[b,yb+.804,v],[a,ya+.804,v],granite)
          })
        }else for(let j=1;j<=3;j++)box(a+step*j*.5,ya+.57+(yb-ya)*j/4,v,.032,.506,.03,iron,M.iron)
      }
    }
  })
}

// Build a low towpath railing in groups, interrupting the rails for the
// washing steps. A sagging chain still marks the drop at each stairhead.
function railing(s,a,b){
  const x=s*(bank+.133),n=Math.ceil((b-a)/2.39)
  for(let i=0;i<=n;i++){
    const z=a+(b-a)*i/n
    box(x,.387,z,.157,.791,.165,vary(granite),M.stone)
    box(x,.798,z,.194,.076,.192,vary(cap),M.stone)
    if(i===n)continue
    const next=a+(b-a)*(i+1)/n
    for(const height of [.317,.67]){
      rod([x,height,z],[x,height,next],.029,vary(iron),M.iron,5,.029,0,0,false)
    }
  }
}

function steps(s,z){
  local(bank*s,0,z,-Q*s,()=>{
    for(let i=0;i<5;i++){
      const d=i===4?.699:.29,y=-(i+1)*.14,t=i*.29+d/2
      box(0,y-.55,t,1.86,.94,d,vary(i>2?wet:granite),M.brick)
      box(0,y-.0435,t+.018,1.91,.087,d+.025,vary(i>2?wet:cap),M.stone)
    }
    for(const u of [-.87,.87]){
      column(u,-.74,1.43,.073,.51,wood,M.wood,7)
      column(u,-.317,1.43,.081,.075,iron,M.iron,7)
    }
  })
}

function quay(s,landings){
  const x=s*(bank+5)/2,width=5-bank
  box(x,-.929,0,width,1.68,end*2,0x807e70,M.brick,FX.wall)
  box(s*(bank+.064),-.795,0,.187,.379,end*2,wet,M.moss)
  const lengths=76
  let start=-end
  for(let i=0;i<lengths;i++){
    const next=i===lengths-1?end:(i+1)*2*end/lengths-end+seeded((i+1)*81797+s,()=>rand(-.204,.204))
    const len=next-start,z=(next+start)/2
    // Butt the walking slab up to the coping instead of drawing both
    // surfaces on top of one another. Leave the bridge approaches flush.
    const walk=vary(granite),border=vary(cap)
    const head=bridges.some(b=>Math.abs(z-b.z)<b.half+len/2)
    const rim=.3095,outer=width-rim
    local(s*(bank+rim+outer/2),-.049,z,i%2?PI:0,()=>box(0,0,0,outer,.098,len-.005,walk,M.stone,FX.wet))
    local(s*(bank+rim/2),head?-.0735:-.063,z,i%3?0:PI,()=>box(0,0,0,rim,.147,len-.006,border,M.stone,FX.wet))
    start=next
    // Water-line patches break up the regular retaining courses.
    const tz=z-len*.5
    const y0=water+rand(.09,.31),y1=water+rand(.06,.27)
    const u=s*(bank-.033)
    quad([u,water,tz],[u,water,tz+len],[u,y1,tz+len],[u,y0,tz],vary(0x656747),M.moss)
  }
  let last=-end+.42
  const gaps=[...bridges,...landings.map(z=>({z,half:.984,stair:true}))].sort((a,b)=>a.z-b.z)
  for(const gap of gaps){
    const a=gap.z-gap.half,b=gap.z+gap.half
    railing(s,last,a)
    if(gap.stair){
      steps(s,gap.z)
      wire([s*(bank+.133),.679,a],[s*(bank+.133),.679,b],.263,.013,iron,9)
    }
    last=b
  }
  railing(s,last,end-.42)
}

// A pair of low round-headed masonry openings in the far retaining wall.
// Darken the last portion with a recessed back wall under the road.
function culvert(s){
  local(0,0,s*end,s>0?PI:0,()=>{
    box(0,-.671,.074,2*bank,2.2,.147,0x282923,M.moss)
    box(0,.327,.855,2*bank,.26,1.693,granite,M.stone)
    box(0,.565,1.392,2*bank,.265,.395,granite,M.brick)
    box(0,.732,1.392,2*bank,.088,.464,cap,M.stone)
    for(const side of [-1,1]){
      const x=side*bank/2,r=bank/2-.28
      for(const k of [-1,1])box(x+k*(r+.14),-.596,.93,.28,1.585,1.53,wet,M.brick)
      const arc=(a,z,extra=0)=>[x+Math.cos(a)*(r+extra),-.67+Math.sin(a)*(.771+extra),z]
      for(let i=0;i<14;i++){
        const a=i*PI/14,b=a+PI/14,l=arc(a,1.7),u=arc(b,1.7)
        quad(l,u,arc(b,.145),arc(a,.145),wet,M.stone)
        quad(l,u,[u[0],.206,1.7],[l[0],.206,1.7],granite,M.brick)
        quad(arc(a,1.708),arc(b,1.708),arc(b,1.708,.163),arc(a,1.708,.163),vary(cap),M.stone)
      }
    }
    solid(0,.417,.919,2*bank,1.67,1.84)
  })
}

function rushes(x,z){
  const height=rand(.48,.94)
  for(let i=0;i<17;i++){
    const a=i*2.4,d=rand(.12,.355)
    const dx=Math.cos(a),dz=Math.sin(a),size=height*rand(.64,1.25)
    const hue=vary(pick([0x7a8933,0x798749,0x596f35,0x997d43,0x768449]))
    const point=(t,w)=>[x+dx*d*(.35+t*t*.65)+dz*w,water-.063+size*(t-.16*t*t),z+dz*d*(.35+t*t*.65)-dx*w]
    for(let j=0;j<3;j++){
      const t=j/3,u=(j+1)/3,base=.021*(1-.945*t),tip=.021*(1-.945*u)
      quad(point(t,-base),point(t,base),point(u,tip),point(u,-tip),hue,M.plain,FX.blade,0,[0,1-u,1,1-t])
    }
  }
  for(let i=0;i<2;i++){
    const u=x+rand(-.14,.14),v=z+rand(-.17,.17),h=height*rand(.88,1.15)
    column(u,water-.05,v,.009,h,0x757337,M.plain,4)
    column(u,water+h-.083,v,.021,.159,0x77502e,M.plain,5,.016)
  }
  for(let j=0;j<7;j++){
    const u=x+rand(-.453,.45),v=z+rand(-.743,.741),r=rand(.039,.125)
    const hue=pick([0x56693a,0x8c8d46,0x5d703d])
    const t=rand(0,TAU)
    const rim=a=>[u+Math.cos(a+t)*r,water+.007,v-Math.sin(a+t)*r*.728]
    for(let k=0;k<7;k++)triangle([u,water+.004,v],rim(k*.84),rim((k+1)*.84),hue)
  }
}

function skiff(){
  local(-2.37,water,1,0,()=>{
    // Narrow battened hull. Both the sheer and the chine rise at the stems.
    const n=20
    const station=i=>{
      const t=2*i/n-1
      return {z:t*2.48,w:.671-.571*Math.pow(Math.abs(t),2.82),y:.299+.235*t**4}
    }
    const rail=(i,s,depth=0)=>{
      const {z,w,y}=station(i)
      return [s*w*(1-.34*depth),y-depth*.583,z]
    }
    for(let i=0;i<n;i++){
      for(const s of [-1,1]){
        for(let j=0;j<4;j++){
          const a=j*.25,b=a+.25
          quad(rail(i,s,a),rail(i+1,s,a),rail(i+1,s,b),rail(i,s,b),vary(j>1?tar:wood),M.wood)
        }
        rod(rail(i,s),rail(i+1,s),.033,tar,M.wood,5,.033,0,0,false)
      }
      const {w,y,z}=station(i),next=station(i+1)
      quad([-w*.89,y-.166,z],[w*.89,y-.166,z],[next.w*.89,next.y-.166,next.z],
        [-next.w*.89,next.y-.166,next.z],vary(wood),M.wood)
      if(i%4===1)box(0,y-.066,z,1.927*w,.053,.202,vary(0x966946),M.wood)
    }
    for(const i of [0,n]){
      quad(rail(i,-1),rail(i,1),rail(i,1,1),rail(i,-1,1),tar,M.wood)
      const {z,y}=station(i)
      box(0,y-.12,z,.099,.46,.136,tar,M.wood)
    }
    // Bent bamboo hoops under overlapping bands of dark rain matting.
    const hoop=(angle,z,r=.583)=>[Math.cos(angle)*r,.296+Math.sin(angle)*r*1.275,z]
    for(let i=0;i<12;i++){
      const a=i*PI/12,b=a+PI/12
      for(let j=0;j<4;j++){
        const z=-1.051+j*.416
        quad(hoop(a,z),hoop(a,z+.416),hoop(b,z+.416),hoop(b,z),vary(0x41443b),M.grain)
      }
      for(const z of [-1.051,-.219,.613])rod(hoop(a,z,.591),hoop(b,z,.591),.022,0x91724b,M.wood,4,.022,0,0,false)
    }
    for(const s of [-1,1])box(s*.578,.295,-.219,.053,.089,1.743,wood,M.wood)
    // A sculling oar laid over the bow, a pail and mooring lines.
    rod([-.457,.313,.785],[.246,.587,2.78],.026,0x9c784c,M.wood,6)
    quad([.061,.528,2.335],[.205,.52,2.304],[.365,.612,2.895],[.216,.622,2.918],0x815936,M.wood)
    column(-.22,.155,1.49,.112,.229,0x697171,M.iron,9,.139)
    column(-.22,.383,1.49,.131,.008,0x383c38,M.plain,9)
    tube([[-.35,.369,1.49],[-.295,.519,1.49],[-.142,.519,1.49],[-.09,.369,1.49]],.01,iron,M.iron,4)
    // Stern to the nearest stair post, bow to the quay bollard.
    wire([0,.57,-2.468],[.28,.52,-2.97],.066,.011,rope,9)
    column(-1.283,.81,3.088,.06,.185,iron,M.iron,7)
    column(-1.283,.975,3.088,.089,.034,iron,M.iron,7)
    wire([0,.57,2.468],[-1.283,.962,3.088],.13,.011,rope,9)
  })
}

export function canal(){
  flat(0,-1.82,0,10,2*end,0x494635,M.soil)
  flat(0,water,0,2*bank,2*end,0x485b50,M.plain,FX.pool)
  quay(-1,[-18.23,-2.84,26.6])
  quay(1,[-34.83,-9.48,18.94])
  for(const s of [-1,1])culvert(s)
  // Full water volumes prevent dropping inside the channel when leaving
  // free flight. Keep the two deck openings clear right up to their rails.
  let last=-end
  for(const b of bridges){
    const a=b.z-b.half
    solid(0,.194,(a+last)/2,7.48,1.992,a-last)
    bridge(b)
    last=b.z+b.half
  }
  solid(0,.194,(last+end)/2,7.48,1.992,end-last)
  for(const s of [-1,1]){
    const sites=s<0?[-41,-34,-24,-21,-13,-9,11,17,23,31,36,41]:[-40,-31,-25,-21,-14,-6,-3,1,13,24,30,36,40]
    for(const z of sites)rushes(s*rand(2.623,2.913),z+rand(-.481,.473))
  }
  skiff()
}
