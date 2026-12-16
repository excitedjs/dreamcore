// Metres in the caller's seeded local frame. Shelters open towards +Z.
// The tricycle runs along X with its front wheel at the positive end.
import {PI,TAU,M,FX,local,lod,rand,pick,vary,solid,box,column,quad,panel,rod,tube,triangle} from '../geometry.js'

const iron=0x545650,steel=0x98998b,rust=0x794630,timber=0x956c48,
  ivory=0xe0d5b8,rubber=0x252824,jade=0x32615d
const sides=[-1,1]
const styleIndex=style=>(style%3+3)%3

// The seam, the lashings and the ragged hem use the very same drape.
// The centre ridge and two eaves are held by separate bamboo poles.
function tarpaulin(style){
  const palette=[
    [0x3f798e,0xddd5bb,0x4a8da7,0xddd5bb,0xb14e41,0xe5d9b8],
    [0x607e65,0x718d76,0x6a856c,0x627f69,0x7a947b,0x65816f],
    [0xb98853,0xcaa574,0xbf8a59,0xcba679,0xa16a46,0xc8965d]
  ][style]
  const sag=rand(.154,.25),pitch=rand(-.097,.097),phase=rand(0,TAU)
  const lean=pick(sides)*rand(.076,.164),tear=pick([3,8,17,20])
  const n=24,m=8,patch=Math.floor(rand(1,20))
  function cloth(i,j,hem=0){
    const u=i*2/n-1,v=j*2/m-1
    const fold=Math.sin(i*2.15+phase+v*.47)*(.015+.023*v*v)
    const y=2.673+lean*u+pitch*v-.313*Math.abs(v)-sag*(1-u*u)
      -.097*Math.sin(Math.abs(v)*PI)+fold+.046*Math.sin(u*6+phase)
    return [u*1.88,y-hem,v*(1.184+fold*.92+hem*.051)+.133*(1-Math.abs(v))*Math.sin(phase)]
  }
  for(let i=0;i<n;i++){
    const color=vary(palette[i%palette.length],rand(.94,1.05))
    for(let j=0;j<m;j++){
      const repair=i>=patch&&i<patch+4&&j>=5&&j<7
      const tint=repair?vary(0x93765d,1+(i-patch)*.023):i===tear&&j===7?vary(color,.67):color
      quad(cloth(i,j+1),cloth(i+1,j+1),cloth(i+1,j),cloth(i,j),tint,M.plaster,FX.canvas,0,
        [i*.087,j*.17,(i+1)*.087,(j+1)*.17])
    }
    for(const j of [0,m]){
      if(i===tear)continue
      const drop=k=>.158+.076*Math.sin(phase+k*.74)+.035*Math.sin(k*3.27)+(k===tear+1?.195:0)
      quad(cloth(i,j,drop(i)),cloth(i+1,j,drop(i+1)),cloth(i+1,j),cloth(i,j),color,M.plain,FX.canvas)
      quad(cloth(i,j,drop(i)+.016),cloth(i+1,j,drop(i+1)+.016),
        cloth(i+1,j,drop(i+1)),cloth(i,j,drop(i)),ivory)
    }
  }
  for(const side of sides){
    const i=side<0?2:n-2,x=cloth(i,0)[0]
    const peak=cloth(i,m/2,.025)
    for(const j of [1,m-1]){
      const [,y,z]=cloth(i,j,.024)
      const base=[x+rand(-.067,.067),.022,z]
      const head=[x,y,z]
      rod(base,head,.031,timber,M.wood,7,.022)
      column(base[0],0,z,.073,.148,0x888681,M.stone,7)
      solid(base[0],1.19,z,.16,2.38,.16)
      const step=j===1?1:-1
      tube([head,cloth(i,j+step,.028),cloth(i,j+2*step,.028),peak],.022,timber,M.wood,5)
      rod([x,y-.27,z],[x,y+.085,z*.56],.015,timber,M.wood,5)
      lod(1,()=>{
        for(let k=0;k<3;k++)column(x,y-.046+k*.019,z,.035,.012,0x51442e,M.plain,7)
      })
    }
  }
  // Spliced bamboo bends with the fabric between its supports.
  for(const j of [1,m/2,m-1]){
    const points=[]
    for(let i=0;i<=n;i+=2)points.push(cloth(i,j,.057))
    tube(points,.024,0x856444,M.wood,5)
  }
  solid(0,2.39,0,3.76,.12,2.44)
}

// Open boards leave glimpses of the goods through the sides.
function crate(x,y,z,w,d,paint){
  const h=.164
  box(x,y+.017,z,w,.034,d,0x785334,M.wood)
  for(const s of sides){
    box(x+s*(w/2-.012),y+h*.5,z,.024,h,d,vary(paint),M.wood)
    for(const t of [.063,.141])box(x,y+t,z+s*(d/2-.012),w-.048,.046,.024,vary(paint),M.wood)
  }
}

// A plump, six-sided fruit with a recessed crown, plus a short stem.
// Squashing the meridians gives the elongated melons a different profile.
function fruit(x,y,z,r,h,col){
  const n=6,phase=rand(0,TAU)
  const ring=(i,l,t)=>{
    const a=i*TAU/n+phase
    return [x+r*l*Math.sin(a),y+t*h,z+r*l*Math.cos(a)]
  }
  for(let i=0;i<n;i++){
    const a=ring(i,.87,.18),b=ring(i+1,.87,.18)
    const c=ring(i+1,.96,.67),d=ring(i,.96,.67)
    const e=ring(i,.55,.98),f=ring(i+1,.55,.98)
    triangle([x,y,z],b,a,vary(col,.79))
    quad(a,b,c,d,col)
    quad(d,c,f,e,vary(col,1.03))
    triangle(e,f,[x,y+h*.94,z],vary(col,.9))
  }
  if(rand()<.55)lod(1,()=>{
    const t=y+h*.94
    triangle([x-.005,t,z],[x+.005,t,z],[x+.012,t+.026,z-.005],0x584527)
    triangle([x+.007,t+.014,z],[x+.03,t+.033,z+.013],[x+.068,t+.018,z],0x54682c)
  })
}

function produce(style,i){
  if(!style){
    const count=[4,2,4][i],spacing=.58/count
    const base=[0xd4862d,0x526a37,0xab4630][i]
    for(let a=0;a<count;a++)for(let b=0;b<count;b++){
      const r=spacing*rand(.435,.503)
      const offset=k=>(k-(count-1)/2)*spacing+rand(-.006,.006)
      fruit(offset(a),.034,offset(b),r,r*(i===1?2.21:1.87),vary(base))
    }
    if(count>2)for(const x of [-spacing,0,spacing]){
      fruit(x,.034+spacing*.786,0,spacing*.48,spacing*.89,vary(base))
    }
  }else if(i===0){
    // Overlapping leaves curl back towards the white hearts.
    for(const x of [-.132,.132])for(const z of [-.132,.132]){
      fruit(x,.034,z,.113,.213,vary(0xb0b970))
      for(let j=0;j<8;j++){
        const a=TAU*j/8,reach=rand(.105,.145),top=rand(.198,.291)
        const point=(r,y,t)=>[x+r*Math.cos(a)-t*Math.sin(a),y,z+r*Math.sin(a)+t*Math.cos(a)]
        const left=point(reach,.165,-.048),right=point(reach,.165,.048)
        const stem=point(.026,.049,0),tip=point(reach*.87,top,0)
        const vein=point(reach+.018,.164,0),color=vary(0x698543)
        for(const edge of [left,right]){
          triangle(stem,edge,vein,color)
          triangle(vein,edge,tip,vary(color,1.12))
        }
      }
    }
  }else{
    for(let j=0;j<9;j++){
      const x=(j%5-2+(j>=5?.5:0))*.108,y=j<5?.088:.173
      const col=vary(i===1?0xcc6d2e:0x416437)
      rod([x,y,-.246],[x+rand(-.024,.024),y,.246],.052,col,M.plain,7,i===1?.018:.041)
      rod([x,y,-.246],[x+.01,y+.021,-.286],.013,0x758341,M.plain,5,.009)
    }
  }
}

// Reused enamel, a stack of clothbound books and an old portable radio.
function secondHand(i){
  if(i===0){
    for(const x of [-.14,.14])for(const z of [-.14,.14]){
      const count=Math.floor(rand(2,5)),color=pick([ivory,0xacccc2,0xdec58c])
      for(let j=0;j<count;j++){
        const h=.034+j*.041
        rod([x,h,z],[x,h+.081,z],.077,color,M.paint,9,.117,0,0,false)
        rod([x,h+.081,z],[x,h+.09,z],.118,jade,M.paint,9,.118,0,0,false)
      }
      column(x,.034+(count-1)*.041,z,.077,.005,vary(color,.71),M.paint,9)
    }
  }else if(i===1){
    for(const x of [-.136,.136])for(let k=0;k<6;k++){
      local(x,.034+.032*k,.02,rand(-.076,.076),()=>{
        const color=pick([0x74513b,0x434e52,0x435849,0x9f5a43])
        box(0,.016,0,.22,.031,.37,vary(0xcdbf9b),M.plain)
        box(0,.03,0,.225,.005,.377,color)
        box(-.112,.016,0,.008,.032,.377,color)
      })
    }
  }else{
    box(0,.228,.08,.49,.388,.208,0x624435,M.wood)
    panel(0,.335,.186,.437,.088,M.plain,0xb9ad83)
    panel(-.07,.199,.186,.292,.148,M.plain,0x353b38)
    for(const y of [.164,.244])rod([.15,y,.187],[.15,y,.228],.033,steel,M.iron,9)
    tube([[-.18,.408,.08],[-.18,.502,.08],[.18,.502,.08],[.18,.408,.08]],.016,rubber)
    rod([.192,.406,.024],[.279,.765,-.112],.006,steel,M.iron,6)
    lod(1,()=>{
      for(let k=0;k<12;k++)panel(-.189+.034*k,.33,.188,.004,.036,M.plain,iron)
      for(let k=0;k<6;k++)box(-.07,.147+.021*k,.192,.294,.007,.01,0x897d60)
    })
  }
}

function scale(){
  box(0,.033,0,.377,.066,.305,jade,M.paint)
  column(0,.064,0,.111,.17,jade,M.paint,8,.079)
  rod([0,.195,0],[0,.195,.135],.147,jade,M.paint,16)
  rod([0,.195,.135],[0,.195,.148],.127,ivory,M.plain,16)
  rod([0,.195,.149],[.032,.289,.149],.005,0x9c4435,M.plain,4)
  lod(1,()=>{
    for(let j=-5;j<=5;j++){
      const a=j*.416
      rod([.1*Math.sin(a),.195+.1*Math.cos(a),.15],[.118*Math.sin(a),.195+.118*Math.cos(a),.15],.003,iron,M.plain,3)
    }
  })
  column(0,.225,0,.035,.146,steel,M.iron,6)
  column(0,.37,0,.123,.061,steel,M.iron,14,.223)
  column(0,.431,0,.225,.015,0xbcbcb1,M.iron,14)
}

export function marketStall({style=0}={}){
  const kind=styleIndex(style)
  tarpaulin(kind)
  fitStall(kind,false)
}

// A folding market tent with a high central peak. Each of the four seams
// follows a corner stay, while the fabric between them sags under tension.
export function marketTent({style=0}={}){
  const kind=style&1,paint=vary(kind?0xb9322c:0xe77e27,rand(.96,1.05))
  const peak=rand(.81,1.16),eave=2.39,halfX=2.017,halfZ=1.64
  const dx=pick(sides)*rand(.19,.49),dz=rand(-.29,.29)
  const corners=[0,1,2,3].map(()=>rand(-.118,.086))
  for(let side=0;side<4;side++)local(0,0,0,side*PI/2,()=>{
    const a=side*PI/2
    const apex=[Math.cos(a)*dx-Math.sin(a)*dz,eave+peak,Math.sin(a)*dx+Math.cos(a)*dz]
    const w=side%2?halfZ:halfX,d=side%2?halfX:halfZ
    const n=12,phase=rand(0,TAU),shade=vary(paint,rand(.83,1.06))
    const tilt=u=>corners[side]*(1+u)/2+corners[(side+3)%4]*(1-u)/2
    const tear=pick([1,3,7,10]),depth=rand(.196,.319)
    const drop=i=>depth+.079*Math.sin(phase+i*.89)+.033*Math.cos(i*2.2)+(i===tear?.139:0)
    function cloth(i,v,drop=0){
      const u=2*i/n-1,t=1-v
      const fold=(1-u*u)*(.075+.045*Math.sin(phase+i*2.235+v))
      const y=eave+peak*v-.137*Math.sin(v*PI)+t*(tilt(u)-fold)-drop
      return [w*u*t+apex[0]*v,y,(d+fold*drop*.24)*t+apex[2]*v]
    }
    for(let i=0;i<n;i++){
      const color=vary(shade,rand(.914,1.035))
      for(let j=0;j<4;j++)quad(cloth(i,j/5),cloth(i+1,j/5),cloth(i+1,(j+1)/5),cloth(i,(j+1)/5),
        i>=tear-1&&i<=tear+1&&j<2?vary(0x8e5140):color,M.plaster,FX.canvas)
      triangle(cloth(i,.8),cloth(i+1,.8),apex,color,M.plain,FX.canvas)
      const h=drop(i),k=i===tear?drop(i+1)*.44:drop(i+1)
      quad(cloth(i,0,h),cloth(i+1,0,k),cloth(i+1,0),cloth(i,0),i===tear?0xb89a73:color,M.plain,FX.canvas)
      quad(cloth(i,0,h+.022),cloth(i+1,0,k+.022),cloth(i+1,0,k),cloth(i,0,h),0xeccc83,M.plain,FX.canvas)
    }
    const x=w-.073,z=d-.073,head=eave+tilt(1)-.081
    box(x,.604,z,.052,1.208,.052,steel,M.iron)
    box(x,(head+1.18)/2,z,.04,head-1.18,.04,ivory,M.paint)
    box(x,1.189,z,.061,.056,.061,iron,M.iron)
    box(x,.017,z,.137,.034,.133,iron,M.iron)
    solid(x,1.174,z,.108,2.348,.108)
    tube([[x,head,z],[(x+apex[0])*.5,(head+apex[1])*.5-.151,(z+apex[2])*.5],
      [apex[0],apex[1]-.106,apex[2]]],.018,steel,M.iron,5)
    // Pinned scissor frames along the insides of the valances.
    for(let j=-2;j<2;j++)for(const s of sides){
      const a=x*j/2,b=x*(j+1)/2
      rod([a,2.158+tilt(a/x)+s*.111,z+s*.013],[b,2.158+tilt(b/x)-s*.111,z+s*.013],.014,
        steel,M.iron,4,.014,0,0,false)
    }
  })
  column(dx,eave+peak-.136,dz,.038,.149,paint,M.paint,6)
  solid(0,eave-.08,0,halfX*2,.15,halfZ*2)
  fitStall(kind,true)
}

// Ragged sun screens are tied to the side facing the afternoon sun.
// Some have been let down to the ground, others caught back at one corner.
function screen(w,h,color){
  const n=14,phase=rand(0,TAU),gather=rand(.08,.54)
  function point(i,v){
    const u=i/n,bow=Math.sin(PI*u)
    const crease=Math.sin(i*1.68+phase+v*.54),lobe=Math.sin(i*.61+phase)
    const drop=h*(1-gather*u*u)+.118*lobe+.054*crease
    return [w*(u-.5)-.098*v*u,-.106*bow-v*drop,.069*crease+.046*bow*v+.032*lobe]
  }
  for(let i=0;i<n;i++){
    const tint=vary(i===3||i===4?0xcab89a:color,rand(.91,1.072))
    for(let j=0;j<4;j++){
      const a=j*.25,b=a+.25
      quad(point(i,b),point(i+1,b),point(i+1,a),point(i,a),
        i>=8&&i<=11&&j===2?0x937458:tint,M.plaster,FX.canvas)
    }
    const p=point(i,1),q=point(i+1,1)
    if(i%4===1)triangle(p,q,[(p[0]+q[0])/2,p[1]-.089,p[2]+.043],tint,M.plain,FX.canvas)
  }
  for(const i of [0,n/2,n]){
    const [x,y,z]=point(i,0)
    tube([[x,y,z],[x-.026,.038,0],[x+.033,-.06,z],[x+.051,-rand(.296,.53),z+.062]],.009,0x765337,M.plain,4)
  }
}

// The lettering is on the front of a tilted board. Both cords attach at
// punched holes, with their loose ends hanging free in front of the board.
function priceBoard(kind,hand,tent){
  const width=rand(.655,.804),h=width/2.1,slope=rand(-.16,.135)
  const x=hand*rand(.672,1.03),z=tent?1.303:.941,y=rand(1.53,1.655)
  const angle=hand*rand(.373,.647)
  const ca=Math.cos(angle),sa=Math.sin(angle)
  local(x,y,z,angle,()=>{
    const p=(u,v,d=0)=>[u-v*slope,v+u*slope,d]
    const a=width/2,b=h/2
    quad(p(-a,-b),p(a,-b),p(a,b),p(-a,b),0xffffff,'price'+kind)
    quad(p(a,-b,-.012),p(-a,-b,-.012),p(-a,b,-.012),p(a,b,-.012),0xa78157,M.wood)
    for(const s of sides){
      quad(p(-a,s*b),p(a,s*b),p(a,s*b,-.012),p(-a,s*b,-.012),0xa77a43)
      quad(p(s*a,-b),p(s*a,b),p(s*a,b,-.012),p(s*a,-b,-.012),0x684c2e)
      const hole=p(s*a*.78,b*.77,.005)
      const tie=[s*a*.84,(tent?2.103:2.017)-y,0]
      tube([tie,hole,[hole[0]-.01,hole[1]-.081,.043]],.009,0x765834,M.plain,5)
      const endpoint=tent?[hand*1.942-x,2.162-y,1.567-z]:[hand*1.567-x,2.031-y,.89-z]
      rod(tie,[endpoint[0]*ca-endpoint[2]*sa,endpoint[1],endpoint[0]*sa+endpoint[2]*ca],.013,timber,M.wood,5)
    }
    solid(0,0,0,width,h,.034)
  })
}

function carton(w,h,d,open){
  const col=vary(pick([0x9f7848,0x997447,0xb79363,0x836946]))
  box(0,h/2,0,w,h,d,col,M.wood)
  for(const s of sides)box(s*w*.292,h/2,0,.044,h,d+.004,0xc09e62)
  panel(-.054,h*.6,d/2+.003,w*.35,h*.35,M.plain,0xd7c4a4)
  if(open){
    panel(0,h*.45,d/2+.004,w*.48,h*.42,'box')
    quad([-w/2,h+.002,d/2],[w/2,h+.002,d/2],[w/2,h+.002,-d/2],[-w/2,h+.002,-d/2],0x59412b)
    for(const s of sides){
      const f=d/2*s
      quad([-w/2,h,f],[w/2,h,f],[w/2,h+.09,f+s*.092],[-w/2,h+.128,f+s*.092],col,M.wood)
    }
  }
}

function basket(kind,r){
  const h=r*1.49,tint=vary(pick([0xb4854b,0x99815c,0x995630]))
  column(0,0,0,r*.704,h,tint,M.wood,12,r)
  for(const v of [.18,.55,.966]){
    const radius=r*(.757+v*.296)
    rod([0,v*h-.015,0],[0,v*h+.015,0],radius,0x764d2e,M.wood,12,radius,0,0,false)
  }
  for(const s of sides)tube([[s*r*.91,h-.06,-.069],[s*r,h+.094,-.049],
    [s*r,h+.099,.051],[s*r*.91,h-.06,.073]],.013,0x825834,M.wood,4)
  if(kind===2){
    for(const s of sides)column(s*r*.39,h,0,r*.293,.239,0x415733,M.plain,7,r*.122,FX.bottle)
  }else{
    for(let i=0;i<6;i++){
      const a=TAU*i/6,rad=r*rand(.292,.349)
      fruit(.61*r*Math.cos(a),h-.024,.61*r*Math.sin(a),rad,rad*1.997,vary(kind?0x718540:0xc25736))
    }
    fruit(0,h+.025,0,r*.338,r*.694,kind?0xa8ac5a:0xdd8337)
  }
  solid(0,h/2,0,r*2,h,r*2)
}

function fitStall(kind,tent){
  const s=pick(sides),x=tent?1.84:1.569,z=tent?1.453:.887
  const h=tent?2.112:2.019,color=pick([0x395958,0xab8764,0x637679,0x77764d,0x8d4851])
  const span=z*rand(1.337,1.813)
  // A loose rope at the leading edge and a ragged half-wall opposite.
  for(const side of sides){
    const X=tent?1.944:1.565,Z=tent?1.567:.887
    tube([[side*X,h,-Z],[side*x,h,-z],[side*x,h,z],[side*X,h,Z]],.015,iron,M.iron,5)
  }
  local(-s*x,h,-z+span/2,-s*PI/2,()=>{
    screen(span,rand(1.209,1.615),color)
    solid(0,-.713,0,span,1.426,.142)
  })
  tube([[s*x,h,z],[s*x-s*.045,h-.334,z+.043],[s*x+s*.019,h-.54,z+.039],
    [s*x+s*.022,h-rand(.82,1.16),z-.071]],.013,0x735739,M.plain,5)
  const back=rand(1.33,2.365)
  local(s*(x-back/2),h,-z,0,()=>{
    const a=-s*x+s*back/2
    rod([a-x,0,0],[a+x,0,0],.017,timber,M.wood,6)
    screen(back,rand(.622,1.095),pick([0xb7a376,0x777f68,0x965e3f]))
    solid(0,-.407,0,back,.816,.129)
  })
  priceBoard(kind,s,tent)
  stallTable(kind,s)
  // Stock rests against the short side, with a narrower pile at the front.
  local(-s*.999,0,tent?-.741:-.501,rand(-.073,.073),()=>{
    const layers=pick([2,3,4]),w=rand(.63,.812)
    for(let j=0;j<layers;j++)local(rand(-.045,.045),j*.314,0,rand(-.07,.07),()=>{
      carton(w,.314,.423,false)
    })
    solid(0,.157*layers,0,w,layers*.314,.46)
  })
  const radius=tent?.273:.175
  local(s*.988,0,tent?1.214:1.038,rand(-.247,.249),()=>basket(kind,radius))
  local(-s*.432,0,tent?1.177:1.047,rand(-.046,.046),()=>{
    const depth=tent?.498:.322,n=pick([1,2,3])
    for(let i=0;i<n;i++)local(rand(-.047,.047),.164*i,0,rand(-.041,.041),()=>{
      crate(0,0,0,.72,depth,vary(timber))
    })
    for(const v of [-.218,0,.218]){
      if(kind===2)box(v,.164*n-.047,0,.197,rand(.149,.222),.209,vary(0x95794c),M.wood)
      else fruit(v,.164*n-.13,0,.107,.224,vary(kind?0x8aab67:0x637634))
    }
    solid(0,.082*n,0,.75,.164*n,depth)
  })
  if(tent)local(s*1.318,0,-.783,s*rand(-.208,.088),()=>{
    const n=pick([1,2]),h=rand(.283,.38)
    for(let i=0;i<n;i++)local(.026*i,i*h,0,rand(-.11,.126),()=>carton(.751,h,.64,false))
    local(-.04,n*h,.037,rand(-.127,.178),()=>crate(0,0,0,.716,.568,pick([0x477676,0x993b26])))
    solid(0,(n*h+.164)/2,0,.783,n*h+.164,.65)
  })
}

function stallTable(kind,s){
  for(const x of [-1.356,1.356]){
    for(const z of [.004,.688]){
      box(x,.39,z,.064,.78,.063,timber,M.wood)
      rod([x,.36,z],[x*.78,.755,z],.019,0x73492e,M.wood,5)
    }
    box(x,.253,.346,.041,.062,.73,timber,M.wood)
  }
  for(const z of [.004,.688])box(0,.733,z,2.66,.093,.042,0x875f36,M.wood)
  for(let i=0;i<5;i++)box(0,.8,-.038+.192*i,2.99,.045,.187,vary(timber),M.wood)
  solid(0,.55,.346,3,1.1,.953)
  const raised=pick([0,1,2]),high=pick([1,1,2])
  for(let i=0;i<3;i++)local(s*(-1.082+.748*i),.8225,.346+rand(-.055,.055),rand(-.064,.064),()=>{
    const count=i===raised?high:0
    for(let j=0;j<count;j++)crate(0,.164*j,0,.69,.693,vary(timber))
    local(0,count*.164,0,0,()=>{
      crate(0,0,0,.69,.693,pick([0x886339,0x7a573a,0x886b4c]))
      if(kind===2)secondHand(i)
      else produce(kind,i)
    })
  })
  local(s*1.141,.8225,.331,rand(-.211,.193),scale)
  const apron=pick([0x577a6e,0xa74535,0x9d804d,0x517089]),width=rand(.717,1.162)
  local(s*.579,.819,.838,0,()=>{
    const p=(i,v)=>[width*(i/8-.5),-v*(.498+.125*Math.sin(i*.414)+.031*Math.cos(i*2.06)),
      v*(.018+.027*Math.sin(i*1.85))]
    for(let i=0;i<8;i++){
      const tint=vary(i%4===0?0xccba99:apron)
      quad(p(i,1),p(i+1,1),p(i+1,0),p(i,0),tint,M.plaster,FX.canvas)
    }
  })
  for(let j=0;j<3;j++)local((j-1)*.813,0,.326,rand(-.074,.074),()=>{
    if(j===1)carton(.665,.377,.515,true)
    else for(let k=0;k<(j===0?3:2);k++)local(0,.164*k,0,rand(-.088,.088),()=>crate(0,0,0,.693,.497,vary(timber)))
  })
}

// Bowed roof panels follow the same radius as the steel ribs. A shallow
// rear rail carries two old enamel advertisements above the timber bench.
export function busStop(){
  const y=z=>2.855-.311*z*z
  const width=6.64,bays=8,steps=14
  const point=(x,j,dy=0)=>{
    const z=1.025*(1-2*j/steps)
    return [x,y(z)+dy,z]
  }
  for(let i=0;i<=bays;i++){
    const x=width*(i/bays-.5)
    const arc=Array.from({length:steps+1},(_,j)=>point(x,j,-.008))
    tube(arc,.027,jade,M.paint,6)
    if(i===bays)break
    const next=x+width/bays,color=vary(0x60948c,rand(.84,1.05))
    for(let j=0;j<steps;j++){
      quad(point(x,j),point(next,j),point(next,j+1),point(x,j+1),color,M.paint,FX.canvas,0,
        [0,j*.105,.71,(j+1)*.105])
    }
  }
  for(const s of sides){
    box(0,2.491,s*1.023,width+.072,.119,.075,jade,M.paint)
    box(0,2.478,s*1.064,width+.064,.022,.011,ivory,M.paint)
    box(0,y(.49)-.039,s*.49,width-.023,.051,.045,0x40655a,M.iron)
    const x=s*2.49
    column(x,0,-.799,.128,.155,0x807862,M.stone,10)
    column(x,.145,-.799,.073,2.502,jade,M.paint,10)
    column(x,.145,-.799,.096,.116,rust,M.iron)
    solid(x,1.32,-.799,.161,2.64,.161)
    tube([[x,2.088,-.799],[x,2.552,-.324],[x,2.552,.838],[x,2.51,1.014]],.035,jade,M.paint,6)
    rod([x,2.55,.181],[x,y(.181)-.026,.181],.028,jade,M.paint,6)
    box(x,2.049,-.799,.183,.102,.194,0x777363,M.iron)
    local(s*2.037,1.398,-.786,0,()=>{
      box(0,0,0,.754,1.208,.068,jade,M.paint)
      panel(0,0,.036,.708,1.154,s<0?'ad3':'ad4')
      local(0,0,-.036,PI,()=>panel(0,0,0,.708,1.154,s<0?'ad5':'ad2'))
    })
  }
  for(const yy of [.648,1.959])box(0,yy,-.801,5.005,.064,.061,jade,M.iron)
  for(const yy of [.98,1.678])box(0,yy,-.842,4.97,.031,.029,0x4b7066,M.iron)
  solid(0,1.32,-.803,5.073,1.412,.135)
  solid(0,2.525,0,width,.14,2.05)
  for(const x of [-1.285,0,1.285]){
    box(x,.196,-.455,.116,.392,.443,0x928d7c,M.stone)
    box(x,.386,-.454,.124,.056,.512,iron,M.iron)
    rod([x,.371,-.65],[x,.91,-.72],.022,jade,M.iron,6)
  }
  for(let k=0;k<5;k++)box(0,.439,-.658+.101*k,3.12,.05,.094,vary(0x966445),M.wood)
  for(let k=0;k<3;k++)box(0,.606+.111*k,-.64-.014*k,3.12,.099,.045,vary(0x885738),M.wood)
  solid(0,.435,-.46,3.12,.87,.578)
  box(0,2.36,1.013,1.999,.456,.077,jade,M.iron)
  panel(0,2.36,1.055,1.90,.38,'busName')
  // Double-sided route plate on a separate cast-iron standard.
  local(2.791,0,.628,0,()=>{
    column(0,0,0,.149,.114,0x777268,M.stone,10)
    column(0,.114,0,.052,2.086,jade,M.iron,10)
    box(0,1.565,0,.788,1.279,.116,ivory,M.paint)
    for(const s of sides)local(0,1.565,s*.06,s<0?PI:0,()=>panel(0,0,0,.72,1.2,'busRoute'))
    column(0,2.205,0,.07,.054,jade,M.iron,8,.034)
    solid(0,1.12,0,.799,2.24,.147)
  })
}

// Welded rim, flat tread and both sidewalls are continuous rings. A vertex
// lies directly below the hub, so the tyre contacts the local floor at y=0.
function wheel(x,z){
  local(x,.353,z,0,()=>{
    const n=24
    const p=(j,r,t)=>[r*Math.cos(j*TAU/n),r*Math.sin(j*TAU/n),t]
    for(let j=0;j<n;j++){
      quad(p(j,.353,-.016),p(j+1,.353,-.016),p(j+1,.353,.016),p(j,.353,.016),rubber)
      for(const s of sides){
        quad(p(j,.353,s*.016),p(j+1,.353,s*.016),p(j+1,.337,s*.031),p(j,.337,s*.031),0x343630)
        quad(p(j,.337,s*.031),p(j+1,.337,s*.031),p(j+1,.307,s*.014),p(j,.307,s*.014),rubber)
        quad(p(j,.307,s*.014),p(j+1,.307,s*.014),p(j+1,.291,s*.014),p(j,.291,s*.014),steel,M.plain,FX.metal)
      }
      quad(p(j,.291,-.014),p(j+1,.291,-.014),p(j+1,.291,.014),p(j,.291,.014),iron)
      if(j%2===0)rod(p(j,.296,.002),p(j+12,.296,-.002),.0028,steel,M.plain,3,.0028,FX.metal,0,false)
    }
    rod([0,0,-.063],[0,0,.063],.036,steel,M.iron,8)
  })
}

function trikeBed(paint,style){
  local(-.825,0,0,0,()=>{
    rod([0,.353,-.622],[0,.353,.622],.035,iron,M.iron,8)
    for(const s of sides){
      wheel(0,.566*s)
      box(0,.433,.334*s,1.44,.068,.046,iron,M.iron)
      box(0,.395,.334*s,.292,.059,.058,iron,M.iron)
      for(const h of [.594,.72]){
        box(0,h,.453*s,1.445,.118,.044,vary(paint),M.wood)
        box(.698*s,h,0,.047,.118,.861,vary(paint),M.wood)
      }
      for(const x of [-.673,0,.673]){
        box(x,.633,.479*s,.053,.327,.018,iron,M.iron)
        lod(1,()=>{
          for(const h of [.594,.72])box(x,h,.49*s,.018,.018,.012,rust,M.iron)
        })
      }
      // Faded hand-painted safety stripe and rear reflectors.
      box(0,.747,.476*s,1.438,.014,.001,0xd2bd80)
      box(-.73,.566,.332*s,.02,.07,.145,0x992822,M.paint)
      box(0,.799,.454*s,1.48,.039,.056,iron,M.iron)
      box(.71*s,.797,0,.06,.039,.892,iron,M.iron)
    }
    for(let i=0;i<7;i++)box(0,.5,-.383+i*.128,1.443,.066,.125,vary(timber),M.wood)
    if(style===1){
      for(const x of [-.341,.341]){
        crate(x,.533,0,.656,.762,0xbe905a)
        for(const a of sides)for(const b of sides)fruit(x+a*.14,.567,b*.161,.131,.283,vary(0x526934))
      }
    }else if(style===2){
      for(const x of [-.336,.336]){
        const h=rand(.366,.529),col=vary(0xb58e5c)
        box(x,.533+h/2,0,.633,h,.696,col,M.wood)
        box(x,.533+h,0,.638,.009,.048,0xc89f68)
        for(const s of sides)box(x+s*.195,.533+h/2,0,.016,h+.012,.704,0x586856)
        panel(x,.493+h,.351,.109,.061,M.plain,ivory)
      }
    }
  })
}

// Pressed-steel cab with open side entrances, a wraparound screen and a
// curved sun visor. The screen, apron and roof share one cross-section.
function trikeCab(red){
  const shade=0x612728,black=0x282625
  const line=(u,y,edge,bulge)=>[edge+bulge*(1-u*u),y,.526*u]
  const bottom=u=>line(u,.744,.973,.164)
  const brow=u=>line(u,1.039,1.053,.178)
  const foot=u=>line(u,1.193,1.009,.14)
  const top=u=>line(u,1.833+.043*(1-u*u),.793,.108)
  const crown=u=>line(u,1.911+.049*(1-u*u),.863,.103)
  const rear=u=>line(u,crown(u)[1],-.057,0)
  const n=10
  for(let i=0;i<n;i++){
    const a=1-i*2/n,b=1-(i+1)*2/n
    const band=(lo,hi,color,m=M.paint,fx=0)=>quad(lo(a),lo(b),hi(b),hi(a),color,m,fx)
    band(bottom,brow,red)
    band(brow,foot,vary(red,1.075))
    band(foot,top,0x738182,M.plain,FX.glass)
    band(top,crown,red)
    band(crown,rear,red)
    band(rear,u=>line(u,1.815,-.057,0),red)
    for(const edge of [foot,top])rod(edge(a),edge(b),.017,black,M.iron,5,.017,0,0,false)
  }
  // Seat box, footwell, dashboard and a short handlebar under the screen.
  for(const s of sides)box(-.139,.372,s*.334,.509,.071,.052,iron,M.iron)
  box(.381,.302,0,.876,.093,1.032,red,M.paint)
  box(.019,.75,0,.126,.813,1.046,red,M.paint)
  box(.193,.491,0,.412,.296,.931,shade,M.paint)
  box(.252,.657,0,.429,.089,.928,black)
  box(.092,.853,0,.103,.313,.904,black)
  box(.917,1.009,0,.262,.139,.973,shade,M.paint)
  tube([[1.035,.811,0],[.979,.844,0],[.774,.896,0],[.686,1,0]],.032,iron,M.iron,7)
  rod([1.035,.811,-.067],[1.035,.811,.067],.038,iron,M.iron,7)
  rod([.686,1,-.335],[.686,1,.335],.021,black,M.iron,7)
  local(-.045,1.485,0,-PI/2,()=>panel(0,0,0,.948,.658,M.plain,0x627170,FX.glass))
  for(const s of sides){
    const p=(x,y)=>[x,y,s*.526]
    quad(p(.799,.297),p(.963,.297),bottom(s),p(.81,.74),red,M.paint)
    quad(p(.81,.74),bottom(s),brow(s),p(.777,1.04),red,M.paint)
    quad(p(.777,1.04),brow(s),foot(s),p(.879,1.177),red,M.paint)
    quad(p(-.057,1.822),top(s),crown(s),rear(s),red,M.paint)
    tube([p(.8,.322),p(.807,.741),p(.781,1.04),p(.903,1.17),foot(s),top(s),p(-.03,1.838)],.025,red,M.paint)
    box(-.015,1.47,.49*s,.087,.712,.074,red,M.paint)
    box(.418,.329,.522*s,.743,.036,.033,steel,M.iron)
    rod([1.235,.353,s*.063],[1.035,.811,s*.063],.024,steel,M.iron,6)
    // Amber indicators, rubber-backed mirrors and worn stripes on the bed.
    box(1.122,.948,.416*s,.079,.079,.148,black)
    box(1.165,.948,.416*s,.025,.058,.122,0xe29038,M.plain,FX.metal)
    rod(foot(s),[1.014,1.372,.649*s],.011,iron,M.iron,5)
    box(1.008,1.38,.661*s,.05,.118,.135,black)
    for(const x of [-1.164,-.487])panel(x,.704,.478*s,.544,.048,M.plain,0xe6d4ab)
  }
  // Rear face of the leg shield leaves room for the tyre to turn.
  box(.811,.673,0,.067,.685,1.02,shade,M.paint)
  for(const s of sides)box(.895,.521,.288*s,.155,.447,.474,red,M.paint)
  rod([1.122,.919,0],[1.279,.919,0],.115,black,M.iron,16,.138)
  rod([1.279,.919,0],[1.307,.919,0],.138,steel,M.plain,16,.13,FX.metal)
  rod([1.307,.919,0],[1.334,.919,0],.109,0xe1dac5,M.plain,16,.087,FX.glass)
  const fender=(i,s)=>[1.235+.392*Math.cos(.55+i*.215),.353+.392*Math.sin(.55+i*.215),.079*s]
  for(let i=0;i<10;i++)quad(fender(i,-1),fender(i,1),fender(i+1,1),fender(i+1,-1),red,M.paint)
  lod(1,()=>{
    rod([1.158,1.18,.045],[1.043,1.474,-.212],.01,black,M.iron,5)
    rod([1.099,1.385,-.029],[.947,1.59,-.385],.012,black,M.iron,5)
  })
  solid(.567,.976,0,1.269,1.952,1.072)
  solid(1.379,.537,0,.445,1.074,.282)
}

export function deliveryTrike({style=0,cab=false}={}){
  const kind=styleIndex(style),paint=vary(cab?0x953836:[jade,0x3b6171,0x884236][kind])
  trikeBed(paint,kind)
  solid(-.825,.464,0,1.505,.928,1.26)
  wheel(1.235,0)
  if(cab)return trikeCab(paint)
  // Double chain stays run back to the driven axle under the deck.
  const crank=[.39,.318,0],head=[.959,.849,0]
  for(const s of sides){
    tube([[-.459,.431,.336*s],[-.024,.434,.108*s],[.39,.318,.062*s]],.026,paint,M.iron,6)
    tube([[.959,.848,s*.047],[1.108,.464,s*.05],[1.235,.353,s*.05]],.019,paint,M.iron,6)
    rod([-.129,.447,.185*s],[.238,.796,.016*s],.015,iron,M.iron,6)
  }
  tube([crank,[.578,.352,0],[1.018,.667,0],head],.031,paint,M.iron,7)
  rod(crank,[.213,.878,0],.031,paint,M.iron,7)
  column(.213,.87,0,.021,.073,steel,M.iron,8)
  box(.201,.963,0,.226,.064,.211,0x49372d,M.paint)
  box(.332,.953,0,.114,.051,.096,0x473128,M.paint)
  // Freewheel, chain, crank arms and offset rubber pedals.
  rod([.39,.318,-.093],[.39,.318,.093],.039,iron,M.iron,8)
  rod([.39,.318,.07],[.39,.318,.088],.102,iron,M.iron,14)
  for(const s of sides){
    rod([.39,.318,.096*s],[.39+.105*s,.318-.089*s,.096*s],.013,steel,M.iron,6)
    box(.39+.105*s,.318-.089*s,.152*s,.082,.027,.116,rubber)
    rod([-.825,.353+s*.053,.078],[.39,.318+s*.099,.078],.008,iron,M.plain,5)
  }
  // Swept-back handlebars, bell and front brake cable.
  tube([head,[.916,1.018,0],[1.002,1.084,0]],.018,steel,M.iron,7)
  for(const s of sides){
    tube([[1.002,1.084,0],[1.004,1.084,.136*s],[.915,1.124,.302*s],[.813,1.124,.315*s]],.016,steel,M.iron,6)
    rod([.928,1.124,.302*s],[.80,1.124,.317*s],.021,rubber,M.plain,7)
  }
  column(.948,1.117,.247,.031,.042,steel,M.iron,8,.025)
  lod(1,()=>{
    tube([[.944,1.1,.27],[1.126,1.025,.146],[1.181,.947,.07],[1.134,.81,.039],[1.04,.718,.04]],.004,rubber,M.plain,4)
    const arc=[]
    for(let i=0;i<11;i++){
      const a=.876+i*.217
      arc.push([1.235+.382*Math.cos(a),.353+.382*Math.sin(a),0])
    }
    tube(arc,.022,paint,M.paint,6)
  })
  solid(.724,.529,0,1.73,1.058,.386)
}
