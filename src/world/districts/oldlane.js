import {M,FX,PI,Q,local,rand,pick,vary,block,box,solid,quad,triangle,panel,column,rod,tube,wire,light,hangingFabric} from '../geometry.js'

const clay=0x98634e, mortar=0x968b77, lime=0xc3bba6, ash=0x747775, iron=0x4d514a
const timber=0x594438, ink=0x383a36
const paint=()=>pick([0x365e56,0x49675c,0x774739,0x665442,0x506265])

// Ragged areas where the lime wash has detached. Keep the brick courses
// level and continuous across the outline, including the narrow chipped edge.
function scar(x,y,z,w,h,col,mat){
  const rim=[]
  for(let i=0;i<18;i++){
    const a=i*PI/9,r=rand(.53,1)
    rim.push([x+.5*w*r*Math.cos(a),y+.5*h*r*Math.sin(a),z])
  }
  const uv=([u,v])=>[u/1.23,-v/1.23]
  const centre=[x,y,z]
  const lip=([u,v])=>[x+(u-x)*1.09,y+(v-y)*1.08,z-.004]
  for(let i=0;i<rim.length;i++){
    const a=rim[i],b=rim[(i+1)%rim.length]
    triangle(centre,a,b,col,mat,FX.wall,0,[...uv(centre),...uv(a),...uv(b)])
    quad(a,lip(a),lip(b),b,mortar,M.plaster)
  }
}

// Curved cover tiles run from the ridge down over the last pan tile.
// The front lip extends beyond the fascia and has its own dark underside.
function tiles(w,h,wall,material){
  const half=w/2,rise=rand(.91,1.43),ridge=h+rise,fall=(rise+.14)/3.08
  const tint=pick([0x515659,0x565957,0x55534d,0x474e51])
  for(const s of [-1,1]){
    const x=s*(half-.17)
    triangle([x,h-.001,2.75*s],[x,h-.001,-2.75*s],[x,ridge,0],wall,material,FX.wall,0,
      [0,1,1.69,1,.845,1-rise/3.25])
    local(0,0,0,s>0?0:PI,()=>{
      const plane=z=>ridge-fall*z
      box(0,h-.165,2.914,w-.06,.139,.325,0x4d4337,M.wood)
      const rows=12
      for(let j=0;j<rows;j++){
        const z=j*3.08/rows,end=z+3.08/rows+.018
        const hi=plane(z),lo=plane(end)+.026
        const uv=[0,z/2.1,w/2.1,end/2.1]
        quad([-half,lo,end],[half,lo,end],[half,hi,z],[-half,hi,z],vary(tint,.94+rand(0,.11)),M.roof,0,0,uv)
        quad([-half,lo-.033,end],[half,lo-.033,end],[half,lo,end],[-half,lo,end],0x383939,M.roof)
      }
      const count=Math.min(44,Math.ceil(w/.208)),step=w/count
      for(let i=0;i<count;i++){
        const x=-half+(i+.5)*step,a=Math.min(.069,step*.39)
        const z=rand(3.107,3.146),top=rand(.067,.088),tile=vary(tint)
        const left=[x-a,plane(z)+.009,z],mid=[x,plane(z)+top,z],right=[x+a,plane(z)+.009,z]
        quad(left,mid,[x,ridge+top,0],[x-a,ridge+.009,0],tile,M.roof)
        quad(mid,right,[x+a,ridge+.009,0],[x,ridge+top,0],tile,M.roof)
        triangle(left,right,mid,0x353633)
        if(s>0){
          const lip=[x,mid[1]-.018,z+.001]
          triangle(left,lip,mid,ash)
          triangle(mid,lip,right,ash)
        }
      }
    })
  }
  box(0,ridge+.067,0,w,.16,.245,0x545857,M.roof)
  rod([-half,ridge+.156,0],[half,ridge+.156,0],.097,vary(ash),M.roof,7)
  for(const s of [-1,1])box(s*(half-.14),ridge+.197,0,.27,.22,.256,0x646661,M.roof)
  // A separate stove flue interrupts the long roof line.
  const flue=pick([-1,1])*w*.284
  box(flue,ridge-.021,-1.23,.383,1.29,.412,clay,M.redbrick)
  box(flue,ridge+.63,-1.23,.473,.09,.52,mortar,M.stone)
  column(flue,ridge+.672,-1.23,.128,.263,0x444039,M.iron,7)
}

function sash(x,y,z,w,h,frame,front=false){
  const lit=rand()<.43?rand(.5,1.13):0
  panel(x,y,z+.026,w+.108,h+.108,M.plain,ink)
  panel(x,y,z+.034,w,h,'curtain'+Math.floor(rand(0,9)),vary(0x9b9e8d),FX.glass,lit)
  const n=w>1.58?4:3
  for(let i=0;i<=n;i++){
    const u=x+w*(i/n-.5)
    if(front&&(i===0||i===n))box(u,y,z+.077,.071,h+.081,.124,frame,M.paint)
    else panel(u,y,z+.067,.037,h+.036,M.paint,frame)
  }
  for(const t of [-.5,.17,.5])panel(x,y+h*t,z+.074,w+.066,.048,M.paint,frame)
  box(x,y-h/2-.057,z+.081,w+.218,.105,.208,vary(mortar),M.stone)
  if(front){
    box(x,y+h/2+.073,z+.051,w+.254,.094,.158,mortar,M.stone)
    if(rand()<.62){
      const bars=Math.ceil(w/.175)
      for(let i=0;i<=bars;i++)box(x+w*(i/bars-.5),y-.015,z+.168,.017,h+.056,.019,iron,M.iron)
      for(const t of [-.42,.27])box(x,y+t*h,z+.161,w+.067,.027,.04,iron,M.iron)
    }
  }
}

function entrance(x,w,workshop){
  const plank=paint(),n=workshop?12:8
  local(x,0,2.75,0,()=>{
    block(0,.062,.22,w+.37,.124,.456,0x938b7d,M.stone)
    panel(0,1.262,.027,w+.18,2.407,M.plain,0x302b23)
    for(let j=0;j<n;j++){
      const a=w*((j+.5)/n-.5)
      box(a,1.1,.06,w/n-.006,1.958,.057,vary(plank),M.wood)
    }
    for(const side of [-1,1]){
      box(side*(w/2+.055),1.255,.088,.109,2.344,.18,timber,M.wood)
      if(!workshop)panel(side*w*.24,1.51,.093,.265,.265,'door',vary(0xc2a893))
      for(const y of [.356,1.891]){
        box(side*w*.25,y,.108,w*.49,.116,.053,plank,M.wood)
        panel(side*w*.428,y,.137,w*.139,.054,M.iron,ink)
      }
    }
    box(0,1.026,.133,.252,.072,.061,iron,M.iron)
    box(.047,.962,.163,.06,.09,.04,0x957b51,M.iron)
    box(0,2.12,.076,w+.18,.081,.134,timber,M.wood)
    panel(0,2.28,.053,w,.24,'curtain7',0x93988a,FX.glass,.473)
    for(let j=-2;j<=2;j++)panel(j*w/5,2.28,.074,.023,.24,M.wood,timber)
    box(0,2.464,.08,w+.319,.129,.238,mortar,M.stone)
    solid(0,1.2,.086,w+.2,2.4,.184)
  })
}

// A shallow galvanised porch with timber struts and a lamp below its beam.
function porch(x,w,shop){
  local(x,0,2.75,0,()=>{
    const d=shop?1.47:.86,n=Math.round(w/.194)
    const c=shop?0x677477:0x757671
    for(let i=0;i<n;i++){
      const a=w*(i/n-.5),b=a+w/n,t=vary(c)
      quad([a,2.53,d],[b,2.53,d],[b,2.81,0],[a,2.81,0],t,M.iron)
      quad([a,2.53,d],[a+.026,2.56,d],[a+.026,2.84,0],[a,2.81,0],ash,M.iron)
    }
    box(0,2.483,d-.056,w,.095,.091,timber,M.wood)
    for(const s of [-1,1]){
      const u=s*(w/2-.106)
      rod([u,2.244,.014],[u,2.49,d-.086],.033,timber,M.wood,4)
      if(shop)block(u,1.24,d-.087,.082,2.48,.082,timber,M.wood)
    }
    solid(0,2.66,d*.5,w,.35,d)
    column(0,2.474,.57,.014,.201,iron,M.iron,4)
    column(0,2.425,.57,.129,.069,0x45635c,M.paint,9,.042)
    column(0,2.341,.57,.044,.088,0xffe5ac,M.plain,7,.038,FX.lamp,4)
    light(0,2.292,.57,.62)
  })
}

function basin(x){
  // A hollow blue enamel washbasin and its three-legged stool.
  local(x,0,3.447,rand(-.4,.4),()=>{
    const n=10,c=pick([0x426677,0x796c64,0x496056])
    for(let j=0;j<3;j++){
      const t=j*2*PI/3
      rod([.209*Math.cos(t),.008,.209*Math.sin(t)],[.135*Math.cos(t),.433,.135*Math.sin(t)],.025,timber,M.wood,4)
    }
    column(0,.419,0,.195,.045,timber,M.wood,7)
    column(0,.464,0,.166,.012,0xd7d3bb,M.paint,n)
    const p=(a,r,y)=>[r*Math.cos(a),y,r*Math.sin(a)]
    for(let j=0;j<n;j++){
      const a=j*2*PI/n,b=(j+1)*2*PI/n
      quad(p(a,.166,.47),p(b,.166,.47),p(b,.244,.593),p(a,.244,.593),0xd8d4c1,M.paint)
      quad(p(a,.244,.593),p(b,.244,.593),p(b,.244,.609),p(a,.244,.609),c,M.paint)
    }
    solid(0,.3,0,.48,.61,.48)
  })
}

export function oldLaneHouse({width=8,style=0,v3RearAlign=false}={}){
  const w=width-.4,h=rand(3.035,3.37),tall=style===1||style===3,shop=style===2
  const upper=style===3?w*.624:w,offset=(upper-w)*.5
  const brick=style===1||shop,wall=vary(brick?clay:lime),material=brick?M.redbrick:M.plaster
  const frame=paint(),eaves=h+(tall?rand(2.81,3.05):0)
  block(0,h/2,0,w,h,5.5,wall,material,FX.wall)
  box(0,.193,0,w+.021,.386,5.525,0x726e60,M.moss,FX.wall)
  if(tall){
    block(offset,(h+eaves)/2,0,upper,eaves-h,5.5,vary(style===3?clay:lime),style===3?M.redbrick:M.plaster,FX.wall)
    box(0,h,0,w+.131,.157,5.744,0x908a7c,M.stone)
    for(const s of [-1,1])sash(offset+s*upper*.239,h+1.443,2.75,Math.min(1.85,.32*upper),1.37,frame,true)
    if(style===3){
      const a=offset+upper/2,b=w/2
      for(const s of [-1,1])box((a+b)/2,h+.435,s*2.64,b-a,.81,.22,wall,material,FX.wall)
      box(b-.11,h+.433,0,.22,.803,5.056,wall,material,FX.wall)
      box(b-.11,h+.883,0,.286,.092,5.513,ash,M.stone)
      const u=(a+b)/2
      for(const z of [-1.41,1.41])column(u,h,z,.028,2.12,iron,M.iron,5)
      local(u,h+2.093,0,Q,()=>{
        wire([-1.41,0,0],[1.41,0,0],.126,.009,iron,7)
        hangingFabric(-.42,2.82,.551,.769,0xc1b7a1,false,.734)
        hangingFabric(.373,2.82,.702,.692,0x788894,true,1.274)
      })
    }
  }
  local(offset,0,0,0,()=>tiles(upper+.34,eaves,wall,material))
  const doorX=shop?-.17*w:pick([-.226,.197])*w,sign=doorX>0?-1:1
  const doorW=Math.min(shop?2.74:1.34,(shop?.42:.289)*w)
  entrance(doorX,doorW,shop)
  porch(doorX,Math.min(doorW+(shop?.84:.57),w*.614),shop)
  const winX=sign*(shop?.246:.217)*w,winW=Math.min(shop?1.73:2.06,w*.256)
  sash(winX,rand(1.494,1.623),2.75,winW,rand(1.25,1.426),frame,true)
  solid(winX,1.4,2.86,winW+.22,1.73,.22)
  if(shop){
    const x=-.438*w
    box(x,1.656,2.83,.303,1.187,.135,0x93644e,M.paint)
    panel(x,1.656,2.902,.28,1.154,'tailor',0xc8bc9e)
  }else basin(winX+rand(-.18,.18))
  const pipe=sign*(w/2-.14)
  const outlet=tall?h-.046:h-.184
  tube([[pipe,outlet,tall?2.86:3.04],[pipe,h-.369,2.86],[pipe,.343,2.86],[pipe,.154,3.064]],.054,0x707167,M.iron,6)
  for(const y of [.55,2.46])box(pipe,y,2.84,.162,.078,.193,iron,M.iron)
  solid(pipe,1.36,2.86,.171,2.72,.204)
  for(const s of [-1,1]){
    local(s*w*.5,0,0,s*Q,()=>{
      scar(-.81,.733,.008,2.17,.91,brick?lime:clay,brick?M.plaster:M.redbrick)
      sash(1.235,1.689,0,1.047,1.11,frame)
      if(tall&&(style===1||s<0))sash(-1.243,h+1.535,0,1.26,1.144,frame)
    })
  }
  scar(winX,.562,2.778,winW,.507,brick?lime:clay,brick?M.plaster:M.redbrick)
  local(0,0,0,PI,()=>{
    for(const s of [-1,1])sash(s*w*.236,1.635,2.75,1.3,1.251,frame)
    scar(-w*.17,.864,2.777,w*.33,1.121,brick?lime:clay,brick?M.plaster:M.redbrick)
    // Rear local X is reversed by the PI rotation. Generated v3 cottages
    // align this window with the inset upper mass; the authored default is
    // retained exactly for the baked and legacy scenes.
    if(tall)sash(v3RearAlign?-offset:offset,h+1.479,2.75,1.524,1.284,frame)
  })
}

export function patchedWall({width=6,style=0}={}){
  const h=[1.68,1.97,1.25,1.47][style%4]+rand(-.109,.146)
  const render=style%2===0,colour=vary(render?lime:clay),m=render?M.plaster:M.redbrick
  const tiles=Math.max(4,Math.min(13,Math.round(width/.443))),step=width/tiles
  const notch=Math.floor(rand(.24,.78)*tiles)
  block(0,(h-.37)/2,0,width,h-.37,.26,colour,m,FX.wall)
  box(0,.164,0,width,.328,.286,0x746f60,M.moss,FX.wall)
  for(let i=0;i<tiles;i++){
    const x=(i+.5)*step-width/2,loss=Math.max(0,3-Math.abs(i-notch))
    const height=h-loss*.094+rand(-.009,.007)
    box(x,(height+h-.37)*.5,0,step,height-h+.37,.26,loss?clay:colour,loss?M.redbrick:m,FX.wall)
    box(x,height+.034,rand(-.009,.009),step-.006,.074,.338,vary(loss?clay:ash),loss?M.redbrick:M.stone)
  }
  for(const s of [-1,1]){
    const x=s*(width/2-.159)
    block(x,h*.5+.059,0,.288,h+.118,.346,clay,M.redbrick,FX.wall)
    box(x,h+.155,0,.316,.093,.426,mortar,M.stone)
    local(0,0,s*.137,s<0?PI:0,()=>scar(0,h*.475,.006,Math.min(width-.659,width*.61),h*.489,render?clay:lime,render?M.redbrick:M.plaster))
  }
}
