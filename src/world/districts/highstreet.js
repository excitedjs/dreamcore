import {PI,Q,TAU,local,lod,rand,pick,vary,box,block,panel,quad,triangle,rod,column,wire,
  seeded,hangingFabric,solid,light,M,FX} from '../geometry.js'
import {key,stream} from '../world-seed.js'
import {householdKey,householdProfile,component,componentKey,property} from '../household.js'

// The six signboard colours carry through to joinery, folding shades and counters.
const enamel=[0x315481,0x9d3524,0x34766c,0x284661,0x843747,0x366657]
const goods=[0x91352d,0xc98437,0x53777a,0x758855,0x456f98,0xd6b985,0xbb745f]
const iron=0x4e524b,ivory=0xe2d5b2,wood=0x875e3e,cement=0xa39d8d

// Each upstairs tenant builds out a different depth. Keep the decorative
// draws local so changing a balcony can't rearrange the stock on the pavement.
function dryingRack(x,y,z,w){
  const length=w+.057,tip=z+rand(.379,.421)
  for(const s of [-1,1]){
    const u=x+s*length/2
    box(u,y,(tip+z)/2,.033,.039,tip-z+.077,iron,M.iron)
    lod(1,()=>rod([u,y-.36,z],[u,y,tip-.12],.014,iron,M.iron,3,.014,0,0,false))
  }
  wire([x-length/2,y,tip],[x+length/2,y,tip],.126,.012,0x57493d,6)
  const count=length>2.64?3:2,step=length/count
  for(let i=0;i<count;i++){
    const u=step*(i+.5-count/2)+rand(-.025,.025),h=rand(.58,1.07)
    const tint=pick([0xbfd2d1,0xd9cdb5,0x394f6c,0x963235,0xd39782,0xe0d6c9,0x718981])
    const shirt=rand()<.48,breadth=Math.min(step-.084,shirt?.71:rand(.39,.63))
    local(x,y,tip,0,()=>hangingFabric(u,length,breadth,h,tint,shirt,i+x+y))
  }
}

function condenser(x,y,z,unit){
  box(x,y,z+.258,.83,.535,.413,unit,M.paint)
  panel(x-.09,y,z+.467,.463,.421,M.iron,0x404842)
  panel(x+.295,y+.121,z+.469,.138,.068,M.plain,0x50757a)
  for(const s of [-1,1])box(x+s*.32,y-.294,z+.241,.044,.053,.526,iron,M.iron)
  lod(1,()=>{
    for(let j=-4;j<=4;j++)panel(x-.09,y+j*.043,z+.474,.46,.012,M.iron,0x9b9e92)
    const elbow=x+rand(.54,.69)
    const run=[[x+.396,y+.05,z+.211],[x+.506,y-.069,z+.188],[elbow,y-.238,z+.087],
      [elbow+.084,y-.135,z+.044],[elbow+.06,y+.212,z+.039],[elbow-.042,y+.296,z-.012]]
    for(let i=1;i<run.length;i++)rod(run[i-1],run[i],.029,0xcac1a1,M.paint,4,.029,0,0,false)
    wire([x-.38,y-.084,z+.162],[x-.639,y+.269,z],rand(.167,.31),.015,0x3b3831,4)
  })
}

function room(x,y,w,frame,bay,ac,span,profile){
  const seed=profile?.seed,window=seed==null?null:componentKey(seed,'window'),air=seed==null?null:componentKey(seed,'ac')
  const h=window===null?rand(1.4,1.65):property(window,'height')(1.4,1.65)
  const curtain='curtain'+(profile?profile.curtain:Math.floor(rand(0,9)))
  const lit=(window===null?rand():property(window,'light')())<.38?(window===null?rand(.55,1.18):property(window,'brightness')(.55,1.18)):0
  const tint=lit?0xc6b99d:(window===null?vary(0x879994):vary(0x879994,property(window,'tint')(.86,1.12)))
  const unit=ac?(air===null?vary(0xc7c6b5):vary(0xc7c6b5,property(air,'tint')(.86,1.12))):null
  seeded(seed==null?Math.floor(h*1e9):componentKey(seed,'enclosure geometry'),()=>{
    const enclosed=bay||rand()<.22,z=enclosed?rand(4.19,4.619):3.57
    if(enclosed){
      w=span-rand(.81,.976)
      frame=pick([0x40605b,0x743c2b,0x84847a,0xbbb7a9,frame])
      const top=y-h/2-.118,bottom=y-1.579
      const [paint,mat]=pick([[0x995a40,M.redbrick],[0xbcb8a6,M.tile],[0x557677,M.paint],
        [0x94836c,M.plaster],[0xb49e7c,M.brick]])
      box(x,(top+bottom)/2,(z+3.49)/2,w+.124,top-bottom,z-3.49,vary(paint),mat,FX.wall)
      box(x,bottom+.05,(z+3.536)/2,w+.228,.109,z-3.447,0x807f73,M.stone)
      for(const s of [-1,1])local(x+s*(w/2+.025),y,(z+3.5)/2,s*Q,()=>{
        panel(0,0,0,z-3.5,h,curtain,0x82928b,FX.glass,lit*.67)
        panel(0,h*.241,.01,z-3.5,.05,M.iron,frame)
        panel(0,0,.011,.048,h,M.paint,frame)
      })
    }
    panel(x,y,z,w,h,curtain,tint,FX.glass,lit)
    if(profile&&profile.drape)lod(1,()=>{
      const width=w*(profile.drape===1?.15:.24)
      for(const side of [-1,1])panel(x+side*(w-width)*.5,y,z+.015,width,h*.94,M.plain,profile.fabric)
    })
    for(const s of [-1,1]){
      box(x,y+s*(h/2+.061),(z+3.61)/2,w+.24,.122,z-3.36,cement,M.stone)
      box(x+s*(w/2+.034),y,z,.075,h,.121,frame,M.paint)
      panel(x,y+s*(h/2-.027),z+.012,w,.054,M.iron,frame)
    }
    const n=enclosed&&w>2?4:3,pane=w/n
    for(let i=1;i<n;i++)box(x-w/2+i*pane,y,z+.034,.046,h,.061,frame,M.paint)
    box(x,y+h*.241,z+.041,w,.058,.066,frame,M.paint)
    component(seed,'window infill',()=>{if(rand()<.59){
      const u=x-w/2+(Math.floor(rand(0,n))+.5)*pane
      const [paint,mat]=pick([[0x2b312d,M.plain],[0x758e88,M.iron],[0xb3a484,M.wood],[0x485453,M.plain]])
      panel(u,y-h*.118,z+.021,pane-.038,h*.72,mat,paint)
      if(mat===M.wood)panel(u,y-.225,z+.026,pane-.026,.076,M.wood,wood)
    }})
    component(seed,'guard geometry',()=>{if(profile?profile.guarded:rand()<.49){
      const c=pick([0x584437,0x476059,0x706f63])
      for(const s of [-1,1]){
        box(x,y+s*h*.385,z+.162,w+.141,.046,.061,c,M.iron)
        box(x+s*(w/2+.031),y,z+.117,.027,h*.81,.156,c,M.iron)
      }
      lod(1,()=>{
        const bars=Math.ceil(w/(profile?[.2,.135,.105][profile.guard]:.135))
        for(let i=0;i<=bars;i++)panel(x+w*(i/bars-.5),y,z+.197,.022,h,M.iron,c)
        panel(x,y-.196,z+.202,w,.028,M.iron,c)
        if(profile&&profile.guard===2)panel(x,y+.21,z+.202,w,.028,M.iron,c)
      })
    }})
    if((seed==null?rand():property(componentKey(seed,'drying rack'),'presence')())<(enclosed?.63:.28))component(seed,'drying rack geometry',()=>dryingRack(x,y+.502,z,w))
    if(ac)component(seed,'ac geometry',()=>condenser(x+(seed==null?rand(-.131,.131):property(air,'position')(-.131,.131))*w,y-h*.5-.417,enclosed?z:3.5,unit))
    component(seed,'wall repairs',()=>{if(rand()<.49){
      const s=pick([-1,1]),u=x+s*(w/2+.136),v=y+rand(-.795,.435)
      lod(1,()=>{
        for(let j=0;j<5;j++){
          const width=rand(.085,.212)
          panel(u+s*width/2,v+j*.081,3.505,width,.079,M.redbrick,vary(0x915f45))
        }
      })
    }})
  })
}

// Single-slope scrap-metal lean-tos occupy just part of the roof. Alternating
// folds share their ridges; a wider replacement sheet breaks up the rust.
function roofShedLayout(width,eave){
  const w=width*rand(.31,.51),x=pick([-1,1])*(width/2-w/2-rand(.38,.95))
  const y=eave+.174,h=rand(1.598,2.28),front=rand(2.714,3.24)
  const [paint,mat]=pick([[0xa06c53,M.redbrick],[0x8b8b79,M.plaster],[0x999c87,M.brick]])
  const base=pick([0x803f30,0x4d757c,0x707267,0x527288]),patch=pick([0x95654e,0x778279,0x52687b])
  return {w,x,y,h,front,paint,mat,base,patch}
}
function roofShed(width,eave){
  const {w,x,y,h,front,paint,mat,base,patch}=roofShedLayout(width,eave)
  box(x,y+h/2,front-1.307,w,h,2.614,paint,mat,FX.wall)
  panel(x,y+h-.419,front+.009,w*.731,.616,'curtain4',0x65716a,FX.glass)
  for(let k=-2;k<=2;k++)panel(x+k*w*.145,y+h-.419,front+.024,.046,.619,M.paint,iron)
  const roof=(i,t)=>[x+(w+.584)*(i/24-.5),y+h+.424-.443*t+(i%2)*.047,front-2.751+3.375*t]
  for(let i=0;i<24;i++)quad(roof(i,1),roof(i+1,1),roof(i+1,0),roof(i,0),i>5&&i<12?patch:base,M.iron)
  box(x,y+h+.199,front-2.568,w,.405,.092,paint,mat,FX.wall)
  box(x,y+h+.039,front-.042,w,.079,.084,paint,mat,FX.wall)
  for(const s of [-1,1]){
    const u=x+s*w/2
    triangle([u,y+h,front],[u,y+h,front-2.614],[u,y+h+.414,front-2.614],paint,mat,FX.wall)
    box(u,y+h-.101,front+.248,.046,.072,.752,iron,M.iron)
  }
  box(x,y+h-.064,front+.533,w+.52,.117,.053,base,M.iron)
}

function floorLayout(width,levels,family,seed){
  const structure=family===undefined?null:componentKey(seed,'flat structure')
  const pitch=structure===null?rand(2.85,3.1):property(structure,'floor pitch')(2.85,3.1),bays=Math.max(2,Math.round(width/3.18)),span=width/bays
  const eave=4.22+(levels-1)*pitch
  const kitchen=Math.floor(structure===null?rand(0,bays):property(structure,'kitchen bay')(0,bays)),hasBay=(structure===null?rand():property(structure,'bay presence')())<.53
  return {structure,pitch,bays,span,eave,kitchen,hasBay}
}

function roofLayout(eave){
  return rand()<.48?{ridge:eave+.178+rand(.75,1.25)}:{parapet:rand(.28,.58)}
}

// Distant streets use the same independent streams as the detailed upper floors.
export function shopSilhouette({width,levels,seed,family}){
  const floors=floorLayout(width,levels,family,seed)
  const roof=component(seed,'roof',()=>roofLayout(floors.eave))
  const shed=roof.parapet&&component(seed,'roof detail',()=>rand()<.79?roofShedLayout(width,floors.eave):null)
  return {...floors,...roof,shed}
}

function flats(width,levels,wall,mat,frame,family,seed,lightingSeed){
  const {structure,pitch,bays,span,eave,kitchen,hasBay}=floorLayout(width,levels,family,seed)
  // V3 selects at most one household for the whole building, with most
  // buildings retaining their original naturally ventilated facade. Keep
  // the authored / legacy independent-bay behaviour when the V3 seed is absent.
  let acSlot=-1
  if(lightingSeed!==undefined&&family!==undefined&&levels>1){
    const choice=componentKey(lightingSeed,'v3 residential air')
    if(property(choice,'presence')()<.16)
      acSlot=Math.floor(property(choice,'household')(0,(levels-1)*bays))
  }
  if(levels>1)block(0,(eave+4.22)/2,0,width-.16,eave-4.22,7,wall,mat,FX.wall)
  for(let k=1;k<levels;k++){
    const floor=4.22+(k-1)*pitch,y=floor+1.765
    box(0,floor+.048,3.568,width-.13,.096,.168,vary(cement),M.stone)
    for(let i=0;i<bays;i++){
      const x=(i+.5-bays/2)*span
      const household=family===undefined?null:householdKey(seed,'front',k,i)
      if(household===null){
        const w=Math.min(span-.92,rand(1.7,2.21))
        room(x,y,w,rand()<.36?0xadae9e:frame,(hasBay||k===1)&&i===kitchen,i===kitchen||rand()<.16,span)
        local(x,y,-3.512,PI,()=>{
          panel(0,0,0,w*.83,1.36,'curtain'+pick([0,2,4,6]),0x75827c,FX.glass,rand()<.22?.63:0)
          panel(0,0,.012,.05,1.36,M.paint,frame)
          box(0,-.704,.052,w*.83+.11,.089,.146,cement,M.stone)
        })
      }else{
        const profile=householdProfile(household),window=componentKey(household,'window'),air=componentKey(household,'ac')
        const w=Math.min(span-.92,property(window,'width')(1.7,2.21))
        const roomFrame=property(window,'frame variant')()<.36?0xadae9e:frame
        const ac=lightingSeed===undefined?property(air,'presence')()<.20:
          (k-1)*bays+i===acSlot
        component(household,'room geometry',()=>room(x,y,w,roomFrame,(hasBay||k===1)&&i===kitchen,ac,span,profile))
        const rear=householdKey(seed,'rear',k,i),rearProfile=householdProfile(rear),rearWindow=componentKey(rear,'window')
        component(rear,'window geometry',()=>local(x,y,-3.512,PI,()=>{
          panel(0,0,0,w*.83,1.36,'curtain'+rearProfile.curtain,0x75827c,FX.glass,property(rearWindow,'light')()<.22?.63:0)
          panel(0,0,.012,.05,1.36,M.paint,frame)
          box(0,-.704,.052,w*.83+.11,.089,.146,cement,M.stone)
        }))
      }
    }
  }
  // Uneven extensions leave some roofs with their old tile ridge intact.
  box(0,eave+.087,.064,width,.174,7.408,cement,M.stone)
  const buildRoof=()=>{
    const {ridge,parapet}=roofLayout(eave)
    if(ridge){
      const x=width*.5-.05,y=eave+.178,h=ridge
      for(const s of [-1,1]){
        quad([-x,y,3.594*s],[x,y,3.594*s],[x,h,0],[-x,h,0],0x65645b,M.roof)
        triangle([s*x,y,3.594],[s*x,y,-3.594],[s*x,h,0],wall,mat,FX.wall)
      }
      box(0,h,0,width-.035,.128,.19,0x68645e,M.stone)
      seeded(structure===null?Math.floor(pitch*1e8):componentKey(seed,'roof detail'),()=>{
        const x=rand(-.34,.34)*width
        box(x,h-.191,1.882,.423,1.365,.494,0x95634c,M.redbrick)
        box(x,h+.513,1.882,.513,.112,.582,cement,M.stone)
        if(rand()<.65){
          const edge=x>0?-width*.331:width*.125
          const point=(u,t)=>[edge+width*.21*u,h-(h-y)*t+.027,3.594*t]
          for(let i=0;i<4;i++){
            const a=i/4,b=a+.25,t=rand(.847,1.014)
            quad(point(a,t),point(b,t),point(b,.273),point(a,.273),vary(0x597780),M.iron)
          }
        }
      })
    }else{
      for(const s of [-1,1]){
        box(0,eave+.174+parapet/2,s*3.43,width-.13,parapet,.162,wall,mat,FX.wall)
        box(0,eave+.198+parapet,s*3.43,width-.079,.055,.223,0x79766e,M.stone)
      }
      seeded(structure===null?Math.floor(pitch*1e8):componentKey(seed,'roof detail'),()=>{
        if(rand()<.79)roofShed(width,eave)
        const x=pick([-1,1])*width*.317,w=width*.285
        const y=eave+.226+parapet
        if(structure!==null){
          // Iconic 1990s county commercial crown silhouettes (stepped parapet / glazed-tile eaves / gable pediment).
          const crown=Math.floor(rand(0,3))
          if(crown===0){
            // 3-tier stepped county Art-Deco parapet with ceramic tile accent band.
            box(0,y+.24,3.43,width*.62,.48,.18,wall,mat,FX.wall)
            box(0,y+.58,3.43,width*.34,.32,.20,0x456b62,M.tile)
            box(0,y+.78,3.43,width*.38,.08,.26,0x8c897d,M.stone)
          }else if(crown===1){
            // Classic 1990s green/blue glazed-tile eyebrow eaves crowning the storefront roof!
            const tileCol=rand()<.5?0x3a6e5b:0x3c5f7c
            quad([-width*.49,y+.02,3.92],[width*.49,y+.02,3.92],[width*.49,y+.46,3.34],[-width*.49,y+.46,3.34],tileCol,M.roof)
            box(0,y+.49,3.34,width*.98,.08,.18,0x79766e,M.stone)
          }else{
            // Central triangular pediment gable crowning the facade.
            const pw=Math.min(width*.44,4.2), ph=.72
            triangle([-pw*.5,y,3.46],[pw*.5,y,3.46],[0,y+ph,3.46],wall,mat,FX.wall)
            triangle([pw*.5,y,3.36],[-pw*.5,y,3.36],[0,y+ph,3.36],wall,mat,FX.wall)
            box(0,y+.08,3.43,width*.92,.14,.22,0x8c6352,M.redbrick)
          }
        }else{
          box(x,y+.112,3.43,w,.224,.15,0x955b42,M.redbrick)
          box(x+w*.17,y+.262,3.43,w*.64,.076,.15,0x7f5344,M.redbrick)
        }
      })
      if(levels>1){
        const x=rand(-.22,.22)*width
        box(x,eave+1.23,-.85,.044,2.17,.044,iron,M.iron)
        box(x,eave+2.22,-.85,1.84,.029,.032,iron,M.iron)
        for(let i=-2;i<=2;i++)box(x+i*.34,eave+2.245,-.85,.021,.023,.92-i*.085,iron,M.iron)
      }
    }
  }
  if(structure===null)buildRoof()
  else seeded(componentKey(seed,'roof'),buildRoof)
  return eave
}

// A separate blade sign is readable from both directions of the footway.
function fascia(width,style,paint,sign,related=false){
  const label=sign??'street'+style
  // Exactly one legible name on the front. Leave faded paint and the old
  // screw holes exposed where the replacement is narrower than the building.
  const w=(width-.48)*rand(.77,.995)
  const h=Math.min(rand(1.04,1.25),w/3.51)
  const center=(width-w-.48)*rand(-.32,.32),y=rand(2.91+h/2,4.16-h/2)
  const backing=rand()<.5?0x805749:vary(paint,.71)
  box(0,3.535,3.617,width-.23,1.42,.242,backing,M.paint,FX.wall)
  const pitch=rand(-.009,.009)
  for(const s of [-1,1]){
    const x=s*(width/2-.244)
    if(Math.abs(x-center)<w/2+.105)continue
    lod(1,()=>{
      for(const h of [3.04,3.994]){
        const len=.051+.097*Math.abs(Math.sin(h*13+x*7))
        triangle([x-.021,h,3.74],[x+.009,h-len,3.74],[x+.019,h,3.74],0x70412c,M.iron)
        rod([x,h,3.738],[x,h,3.744],.021,0x382f27,M.iron,7)
      }
    })
  }
  const ramp=(x,k,z)=>[x+center,y+h*k+x*pitch,z]
  box(center,y,3.779,w+.073,h+.018,.082,vary(iron),M.iron)
  quad(ramp(-w/2,-.5,3.824),ramp(w/2,-.5,3.824),ramp(w/2,.5,3.824),ramp(-w/2,.5,3.824),vary(0xeee4d1),label,FX.neon,rand(.45,.92))
  for(const s of [-1,1])rod(ramp(-w/2,s*.5,3.828),ramp(w/2,s*.5,3.828),.021,0xa2a18f,M.iron,5)
  const a=width/2-.176
  for(const s of [-1,1]){
    box(0,3.535+s*.704,3.642,width-.211,.046,.356,0x827668,M.iron)
    wire([-a,4.248,3.906],[a,4.256,3.906],rand(.073,.336),.012,0x37302d,7)
  }
  if(rand()<.34){
    const x=pick([-1,1])*(width/2-.364)
    for(const v of [3.28,4.134])box(x,v,4.274,.066,.071,1.209,iron,M.iron)
    local(x,3.652,4.643,rand(-.105,.105),()=>{
      box(0,0,0,.174,1.609,.93,paint,M.paint)
      for(const s of [-1,1])local(s*.093,0,0,s*Q,()=>panel(0,0,0,.906,1.572,related?label:'offer'+style,0xf4e2bf,FX.neon,.573))
    })
  }else if(rand()<.75){
    const x=pick([-1,1])*(width/2-.392)
    box(x,3.783,4.517,.075,.073,1.73,iron,M.iron)
    box(x,3.403,4.57,.14,.459,1.588,paint,M.paint)
    for(const s of [-1,1]){
      box(x,3.69,4.57+s*.576,.032,.138,.038,iron,M.iron)
      local(x+s*.072,3.403,4.57,s*Q,()=>panel(0,0,0,1.537,.385,label,0xffffff,FX.neon,.8))
    }
  }
}

function shade(width,paint){
  const reach=rand(.75,1.678),drop=rand(.13,.516),w=width-rand(.48,1.17)
  const n=Math.ceil(w/.398),stripe=rand()<.41
  const dye=pick([paint,paint,0x3e705a,0x9b4a36,0x496a94,0xbd7539])
  if(rand()<.19){
    // One merchant has rolled up the awning, another has left the
    // rusty frame and roller in place.
    rod([-w/2,2.76,3.81],[w/2,2.76,3.81],.119,dye,M.plain,8,.134,FX.canvas)
    for(const u of [-.48,.48]){
      box(u*w,2.76,3.75,.083,.293,.62,iron,M.iron)
      rod([u*w,2.78,3.79],[u*w,2.41,4.57],.022,iron,M.iron,5)
    }
    return
  }
  // Interpolated ribs leave the centre slack, with a corner pulled low.
  const fall=rand(-.155,.155),slack=rand(.032,.2)
  const point=(x,t)=>[x,2.82-t*(drop+fall*x*2/w)-slack*Math.sin(t*PI)-.074*t*Math.cos(x*3),3.554+t*reach]
  const tear=rand()<.65?Math.floor(rand(1,n-1)):-1
  for(let i=0;i<n;i++){
    const a=w*(i/n-.5),b=w*((i+1)/n-.5)
    const c=vary(stripe&&i%2?ivory:i===tear?0x99795d:dye,rand(.829,1.085))
    for(let j=0;j<3;j++){
      const t=j/3,T=(j+1)/3
      if(i===tear&&j===2){
        const loose=point(a,1);loose[1]-=.269;loose[2]-=.148
        triangle(loose,point(b,t),point(a,t),c,M.plain,FX.canvas)
      }else quad(point(a,T),point(b,T),point(b,t),point(a,t),c,M.plain,FX.canvas)
    }
    if(i===tear)continue
    const hem=rand(.111,.192)
    const lip=x=>[x,point(x,1)[1]-hem-.032*Math.sin(PI*(x-a)/(b-a)),3.56+reach]
    for(const x of [a,(a+b)/2]){
      const next=x+(b-a)/2
      quad(lip(x),lip(next),point(next,1),point(x,1),c,M.plain,FX.canvas)
    }
  }
  rod(point(-w/2,1),point(w/2,1),.024,iron,M.iron,6)
  for(const s of [-1,1]){
    const x=s*(w/2-.055)
    rod([x,2.066,3.515],point(x,1),.018,iron,M.iron,5)
    box(x,2.106,3.532,.082,.181,.081,iron,M.iron)
  }
}

// Pasted bills accumulate over the old poster, each at a different angle.
function bills(x,z){
  const n=Math.floor(rand(2,9))
  for(let i=0;i<n;i++){
    const a=rand(-.24,.24),y=rand(.56,2.045),u=x+rand(-.137,.137)
    const w=rand(.072,.139),h=w*1.32
    const p=(s,t)=>[u+s*w-t*h*a,y+t*h+s*w*a,z+i*.0026]
    quad(p(-1,-1),p(1,-1),p(1,1),p(-1,1),vary(0xc5b192),'flyer'+Math.floor(rand(0,6)))
  }
}

// Ground-level goods use their own recognisable silhouettes. All pieces
// stand on the same pavement datum, with the common counter top at .89 m.
function wares(style,paint){
  if(style===2){
    // Vinyl waiting bench on bent steel legs.
    for(const s of [-1,1]){
      for(const z of [-.213,.217])box(s*.65,.176,z,.045,.352,.049,iron,M.iron)
      box(s*.65,.378,-.239,.049,.679,.041,iron,M.iron)
      box(s*.765,.554,.023,.052,.217,.047,iron,M.iron)
      box(s*.765,.671,0,.092,.056,.58,wood,M.wood)
      box(s*.36,.417,.043,.709,.142,.53,0x8b493a,M.paint)
      box(s*.36,.713,-.263,.709,.408,.118,0x77392e,M.paint)
    }
    solid(0,.409,0,1.608,.818,.66)
    return
  }
  const finish=style===1?M.tile:M.wood
  block(0,.417,0,1.57,.834,.684,style===1?0xccc4a3:wood,finish)
  box(0,.862,0,1.66,.056,.742,0xb5a47d,finish)
  for(const s of [-1,1]){
    box(.388*s,.445,.351,.703,.601,.026,vary(paint),M.paint)
    box(.111*s,.49,.38,.036,.125,.042,0xc4b49b,M.iron)
  }
  if(style===0){
    // A pair of heavy CRT receivers, inset screens and tuning dials.
    for(const s of [-1,1])local(s*.378,.89,0,s*.086,()=>{
      const h=rand(.425,.521)
      box(0,h/2,0,.628,h,.485,s<0?0x63412b:0x343734,M.paint)
      box(-.067,h/2,.25,.455,h-.074,.048,0x262722,M.iron)
      panel(-.067,h/2,.277,.403,h-.118,M.plain,0x536568,FX.glass)
      for(let i=0;i<2;i++)rod([.231,h-.092-i*.091,.23],[.231,h-.092-i*.091,.273],.034,0xb6ae95,M.iron,8)
      for(let i=0;i<5;i++)panel(.233,.067+i*.021,.245,.096,.01,M.plain,0x161919)
    })
  }else if(style===1){
    // Bamboo steamers and a lidded aluminium stockpot.
    const x=.381
    for(let i=0;i<4;i++){
      column(-.36,.89+i*.1,0,.286,.1,vary(0xc89a59),M.wood,12)
      column(-.36,.899+i*.1,0,.291,.017,0x8e5f32,M.wood,12)
    }
    column(x,.89,0,.234,.346,0xbcbfb5,M.iron,14)
    column(x,1.236,0,.258,.056,0xbec3b7,M.iron,14,.061)
    box(x,1.31,0,.088,.037,.052,iron,M.iron)
    for(const s of [-1,1])box(x+.263*s,1.147,0,.114,.038,.063,iron,M.iron)
  }else if(style===3){
    // Spare inner tubes lean on a stand. Each segment follows the circle.
    for(let j=0;j<3;j++){
      const round=t=>[(j-1)*.391+.258*Math.cos(t),1.167+.257*Math.sin(t),(j-1)*.16]
      for(let i=0;i<16;i++)rod(round(i*TAU/16),round((i+1)*TAU/16),.025,0x292c28,M.plain,4,.025,0,0,false)
      box((j-1)*.391,1.075,(j-1)*.16-.049,.048,.37,.051,iron,M.iron)
    }
  }else if(style===4){
    for(let i=0;i<8;i++){
      const x=(i-3.5)*.176,h=rand(.77,1.16)
      column(x,.89,0,.084,h,pick(goods),M.grain,8)
      column(x,.91,0,.085,.065,ivory,M.plain,8)
      column(x,.89+h,0,.037,.026,wood,M.wood,6)
    }
  }else{
    for(let j=0;j<4;j++){
      const x=(j-1.5)*.385,count=Math.floor(rand(3,8))
      for(let i=0;i<count;i++)local(x,.89+i*.048,0,rand(-.093,.093),()=>{
        box(0,.024,0,.328,.048,.429,pick(goods),M.plain,FX.paper)
        panel(0,.025,.216,.314,.036,M.plain,ivory)
      })
    }
  }
}

function barberPole(x){
  // The stripe wraps twice around the glowing cylinder.
  for(const y of [1.146,2.275]){
    box(x,y,3.675,.061,.058,.35,iron,M.iron)
    column(x,y-.069,3.85,.139,.138,ivory,M.iron,10)
  }
  const helix=(k,t)=>{
    const angle=TAU*(k/10+t*2)
    return [x+.112*Math.sin(angle),1.215+t*.991,3.85+.112*Math.cos(angle)]
  }
  for(let j=0;j<16;j++)for(let k=0;k<10;k++){
    const t=j/16,v=(j+1)/16
    const col=k<3?0xb12c24:k>4&&k<8?0x335d98:ivory
    quad(helix(k,t),helix(k+1,t),helix(k+1,v),helix(k,v),col,M.plain,FX.neon,1.3)
  }
  solid(x,1.73,3.725,.271,1.302,.456)
}

export const thresholdDepth=3.064+1.248/2

// The paving can query the same entrance before any walls are emitted.
export function shopLayout(options){
  return component(options.family===undefined?null:options.seed,'shop layout',()=>buildShopLayout(options))
}
function buildShopLayout({width=10,style=0,family,seed}){
  const paint=vary(enamel[style]),frame=pick([0x3d574f,0x596c69,0x795c3c,0xb6b6a7])
  const palette=[[0xb9b29e,M.plaster],[0x9c6c50,M.redbrick],[0xa79b86,M.brick],[0xc7c1af,M.plaster]]
  const legacy=pick(palette)
  const finish=family===undefined?legacy:stream(key(family,'shop finish')).pick(palette)
  const wall=family===undefined?finish[0]:vary(finish[0],stream(key(seed,'shop finish'))(.95,1.05)),mat=finish[1]
  const opening=width-1.22,door=Math.min(1.65,opening*.33)
  const centre=pick([-1,1])*(opening-door)*rand(.034,.134)
  return {paint,frame,wall,mat,opening,door,centre}
}

// Seeded commercial rows use real open-front arrangements rather than merely
// changing the name on the same shop. All stock stays beside the entrance.
function tradeDisplay(variant,x,paint){
  const work=(y,z,w,h,d,c,mat=M.wood)=>box(x,y,z,w,h,d,c,mat)
  if(variant==='food'){
    work(.46,4.05,1.34,.92,.7,0x82918a,M.iron)
    work(.94,4.05,1.42,.07,.76,0xb4b4a8,M.iron)
    for(let i=0;i<3;i++)column(x-.43+i*.42,.98,4.05,.18,.15,0xba925e,M.wood,10)
    column(x+.25,1.13,4.05,.2,.23,0xc6b89b,M.iron,10)
    for(const side of [-1,1])rod([x+side*.61,.94,4.05],[x+side*.61,2.06,4.05],.025,iron,M.iron,5)
    box(x,2.06,4.05,1.28,.06,.12,0xa19c8d,M.iron)
  }else if(variant==='produce'){
    for(let i=0;i<3;i++){
      const X=x+(i-1)*.45
      box(X,.27,4.05,.4,.49,.6,0x806345,M.wood)
      for(let k=0;k<4;k++)column(X+(k%2-.5)*.16,.53,4+(Math.floor(k/2)-.5)*.17,.095,.11,k%2?0x8a9250:0xa9573c,M.plain,7)
    }
  }else if(variant==='repair'){
    work(.47,4.0,1.25,.9,.62,0x756b59,M.wood)
    work(.95,4.0,1.36,.08,.7,0x8c8d7e,M.iron)
    for(let i=0;i<3;i++){
      const X=x+(i-1)*.36,y=1.27+(i%2)*.1
      for(let n=0;n<10;n++){
        const a=n*TAU/10,b=(n+1)*TAU/10
        rod([X+.14*Math.cos(a),y+.14*Math.sin(a),4.04],[X+.14*Math.cos(b),y+.14*Math.sin(b),4.04],.025,0x30332e,M.iron,4,.025,0,0,false)
      }
    }
    work(1.76,3.54,1.15,.62,.06,0x685d4c,M.wood)
    for(let i=0;i<5;i++)box(x+(i-2)*.18,1.76,3.59,.035,.42,.04,0x9eaa9b,M.iron)
  }else if(variant==='arcade'){
    work(.7,4.0,1.28,1.4,.75,0x544053,M.paint)
    work(1.23,4.39,1.08,.66,.06,0x302f31,M.iron)
    panel(x,1.25,4.43,.88,.48,M.plain,0x53676c,FX.glass,.25)
    work(.84,4.44,1.18,.08,.3,0x8c4f4a,M.paint)
    for(const side of [-1,1])column(x+side*.32,.89,4.45,.04,.06,side<0?0xc14735:0xc2ad72,M.paint,6)
  }else if(variant==='electronics'||variant==='photo'){
    work(.53,4.0,1.42,1.06,.7,0x796653,M.wood)
    for(let i=0;i<2;i++){
      const X=x+(i-.5)*.64
      box(X,1.3,4.02,.57,.46,.43,variant==='photo'?0x666964:0x574a3d,M.paint)
      panel(X,1.3,4.245,.43,.3,M.plain,variant==='photo'?0x9eaaa0:0x4f6665,FX.glass)
    }
  }else if(variant==='tailor'||variant==='laundry'){
    for(const side of [-1,1])rod([x+side*.62,.12,4.06],[x+side*.62,2.12,4.06],.035,iron,M.iron,5)
    rod([x-.62,2.12,4.06],[x+.62,2.12,4.06],.035,iron,M.iron,5)
    for(let i=0;i<3;i++){
      const X=x+(i-1)*.38,c=[0x718b83,0xa17972,0xc0b59a][i]
      box(X,1.45,4.06,.32,.83,.045,c,M.plain,FX.fabric)
      box(X,1.86,4.06,.22,.055,.045,c,M.plain,FX.fabric)
    }
  }else if(variant==='books'){
    work(.61,4.05,1.38,1.22,.55,0x7d5c43,M.wood)
    for(let j=0;j<3;j++)for(let i=0;i<6;i++){
      const X=x+(i-2.5)*.19
      box(X,.28+j*.35,4.35,.13,.29,.12,goods[(i+j)%goods.length],M.plain,FX.paper)
    }
  }else if(variant==='clinic'){
    work(.5,4.02,1.22,.98,.6,0xb1b4a7,M.paint)
    work(1.19,4.02,1.08,.4,.51,0x94a99c,M.paint)
    for(let i=0;i<4;i++)column(x+(i-1.5)*.21,1.01,4.3,.065,.28,0xe0dbc1,M.plain,7)
  }else if(variant==='barber'){
    work(.42,4.02,1.27,.84,.62,0x785041,M.paint)
    work(.98,3.87,1.21,.35,.2,0x8a5649,M.paint)
  }else if(variant==='hardware'){
    work(.5,4.02,1.32,.99,.64,0x7e715c,M.wood)
    for(let i=0;i<5;i++)column(x+(i-2)*.22,1.01,4.02,.085,.3,0xa59875,M.iron,7)
  }
}
function tradeInterior(variant,width,paint){
  const x=Math.min(width*.22,1.5)
  if(variant==='food'){
    box(0,.5,-2.83,Math.min(width-1,3.5),1,.72,0x999f94,M.iron)
    for(const s of [-1,1]){
      column(s*.6,1.01,-2.75,.25,.18,0xb7a88a,M.iron,10)
      box(s*.6,1.25,-2.76,.58,.09,.59,0x6f7971,M.iron)
    }
    box(0,2.28,-2.93,2.7,.28,.85,0x8a9188,M.iron)
  }else if(variant==='repair'||variant==='hardware'){
    box(0,1.55,-3.27,Math.min(width-1,3.5),1.45,.08,0x675f50,M.wood)
    for(let i=-4;i<=4;i++){
      rod([i*.3,1.1,-3.2],[i*.3,1.85,-3.2],.025,i%2?0xa0a292:0x797c70,M.iron,4)
      box(i*.3,1.12,-3.17,.12,.08,.08,0x665f52,M.wood)
    }
    box(0,.45,-2.78,2.8,.9,.65,0x81745e,M.wood)
  }else if(variant==='arcade'||variant==='electronics'||variant==='photo'){
    for(const side of [-1,1]){
      box(side*x,.72,-2.85,.83,1.44,.65,variant==='arcade'?0x634b60:0x786c5c,M.paint)
      box(side*x,1.25,-2.5,.7,.48,.08,0x303b3b,M.paint)
      panel(side*x,1.25,-2.45,.58,.34,M.plain,0x71847d,FX.glass,.25)
    }
  }else if(variant==='tailor'||variant==='laundry'){
    for(const side of [-1,1])rod([side*x,.1,-2.7],[side*x,2.3,-2.7],.036,iron,M.iron,5)
    rod([-x,2.27,-2.7],[x,2.27,-2.7],.03,iron,M.iron,5)
    for(let i=-3;i<=3;i++)box(i*x/3,1.76,-2.7,.25,.76,.05,goods[(i+3)%goods.length],M.plain,FX.fabric)
  }else{
    box(0,1.35,-3.13,Math.min(width-1,3.5),2.25,.26,0x746b58,M.wood)
    for(let j=0;j<4;j++)for(let i=-4;i<=4;i++){
      const X=i*.29,h=.16+.04*((i+j+9)%3)
      box(X,.43+j*.46,-2.95,.21,h,.12,goods[(i+j+14)%goods.length],M.plain,FX.paper)
    }
  }
}
// V3 supplies a separate key to keep the threshold, its glass and its tube
// on the same evening schedule without consuming any of the layout draws.
function eveningShop(seed,variant){
  const fixture=componentKey(seed,'shop lights')
  const late=variant==='food'||variant==='clinic'||variant==='arcade'
  const open=property(fixture,'open')()<(late?.91:.76)
  const power=property(fixture,'tube')(open?.88:.29,open?1.14:.51)
  const glass=property(fixture,'glass')(open?.55:.05,open?.84:.19)
  return {power,glass}
}
function programFront(width,style,layout,sign,variant,lightingSeed,omitAwning=false){
  const {paint,frame,opening,door,centre}=layout,side=centre>0?-1:1
  const display=side*(width/2-1.25)
  const lit=variant!=='shutter'
  const evening=lit&&lightingSeed!==undefined?eveningShop(lightingSeed,variant):null
  block(0,1.39,-3.42,width-.16,2.78,.14,0xaaa08b,M.plaster,FX.wall)
  for(const s of [-1,1])block(s*(width/2-.14),1.39,-.15,.16,2.78,6.4,0xada28c,M.brick,FX.wall)
  block(0,3.5,0,width-.16,1.44,7,0xbcb398,M.plaster,FX.wall)
  box(0,.046,thresholdDepth-1.248/2,opening,.092,1.248,0x9e9b8d,M.floor)
  for(const s of [-1,1]){
    const pier=s*(width/2-.31)
    block(pier,1.4,3.39,.46,2.8,.5,0xbcb39c,M.plaster,FX.wall)
    box(pier,.5,3.66,.45,1,.05,paint,M.paint)
  }
  if(variant==='shutter'){
    block(0,1.38,3.32,opening,2.68,.12,0x8f9187,M.shutter)
    for(let i=0;i<12;i++)box(0,.19+i*.205,3.39,opening,.018,.025,0x686f68,M.iron)
    box(0,2.78,3.36,opening+.08,.2,.22,0x73796e,M.iron)
  }else{
    for(const s of [-1,1]){
      const a=centre+s*door/2,b=s*opening/2,w=Math.abs(b-a),x=(a+b)/2
      box(x,.36,3.24,w,.72,.19,paint,M.paint)
      solid(x,1.35,3.24,w,2.7,.19)
      panel(x,1.68,3.16,w,1.88,'curtain'+(style%9),evening?.glass>.5?0x9b907e:0x768783,FX.glass,evening?.glass??.25)
      box(x,2.63,3.22,w,.09,.12,frame,M.paint)
      for(let i=0;i<=Math.ceil(w/1.1);i++)box(a+(b-a)*i/Math.ceil(w/1.1),1.66,3.23,.055,1.99,.11,frame,M.paint)
    }
    for(const s of [-1,1])box(centre+s*door/2,1.37,2.91,.07,2.74,.48,frame,M.paint)
    box(centre,2.7,2.9,door,.08,.5,frame,M.paint)
    // A low inner counter and trade-specific wares are visible through the glass.
    box(side*(opening/2-.85),.45,1.86,1.35,.9,.64,0x80755f,M.wood)
    solid(side*(opening/2-.85),.45,1.86,1.35,.9,.64)
    tradeInterior(variant,width,paint)
    tradeDisplay(variant,display,paint)
    solid(display,.58,4.05,1.25,1.16,.72)
    if(variant==='barber')barberPole(width/2-.31)
  }
  // Preserve the threshold landmark for paving and the evening light field.
  const emission=evening?evening.power*2.65:lit?1.73:0
  box(centre,2.58,3.027,1.08,.072,.14,lit?0xfff3ce:0x898a81,M.plain,FX.lamp,emission)
  // Leave half a lighting voxel below the solid 2.78 m header on raised pads.
  light(centre,evening?2.36:2.481,3.027,evening?.power??(lit?1.02:.15),1)
  fascia(width,style,paint,sign,true)
  if(omitAwning){
    // A v3 row supplies its own continuous canopy.
  }else if(variant==='arcade'||variant==='repair'||variant==='shutter'){
    const c=variant==='arcade'?0x405b69:variant==='repair'?0x6e776d:0x7b786b
    box(0,2.94,4.02,width-.42,.12,1.0,c,M.iron)
    for(const s of [-1,1])rod([s*(width/2-.3),2.1,3.54],[s*(width/2-.3),2.9,4.45],.024,iron,M.iron,5)
  }else shade(width,paint)
  return side
}

function shopfront(width,style,{paint,frame,opening,door,centre},sign){
  const finish=style%2?M.tile:M.paint
  // The rear core ends at 2.44 m. A shop door sits back from the display
  // windows and the outer piers, leaving a deep, shaded threshold.
  block(0,1.395,-.53,width-.16,2.79,5.94,0xa69278,M.brick,FX.wall)
  block(0,3.505,0,width-.16,1.43,7,0xbcb398,M.plaster,FX.wall)
  box(0,.046,thresholdDepth-1.248/2,opening,.092,1.248,0x9e9b8d,M.floor)
  for(const s of [-1,1]){
    const pier=s*(opening/2+.265)
    block(pier,1.395,2.97,.53,2.79,1.06,0xc2bca7,finish,FX.wall)
    box(pier,.494,3.528,.529,.988,.057,vary(paint),finish)
    if(style===2&&s===1)barberPole(pier)
    else panel(pier,1.551,3.505,.359,.536,'ad'+Math.floor(rand(0,6)),0xdfd6bd)
    if(rand()<.74&&!(style===2&&s===1))bills(pier,3.568)
    const a=centre+s*door/2,b=s*opening/2,w=Math.abs(b-a),x=(a+b)*.5
    const blind=rand()<.27
    block(x,.344,2.904,w,.523,.928,vary(paint),finish)
    box(x,.637,2.93,w,.066,.988,0xc5b598,M.stone)
    block(x,1.704,2.472,w,2.161,.064,0x44453d,M.paint)
    panel(x,1.655,2.518,w-.054,1.881,'curtain'+pick([0,2,4,6,7]),0x8d9780,FX.glass,.72)
    if(blind){
      block(x,1.738,3.316,w,2.09,.06,vary(0x938d7e),M.shutter)
      if(rand()<.62){
        panel(x-w*.23,1.48,3.353,.441,.627,'ad'+Math.floor(rand(0,6)),0xb09677)
        bills(x+w*.19,3.358)
      }
      for(const y of [.726,2.702])box(x,y,3.367,w,.053,.063,iron,M.iron)
    }else{
      const n=Math.max(2,Math.floor(w/.325))
      const stock=style===1||style===2||rand()<.29
      if(stock){
        panel(x,1.636,3.057,w-.062,1.863,style===1?'shelf':'curtain'+pick([2,5,7,8]),0x9b907e,FX.glass,.61)
      }else
      for(let j=0;j<3;j++){
        const y=.67+j*.49
        if(j)box(x,y-.024,2.871,w,.048,.562,wood,M.wood)
        for(let k=0;k<n;k++){
          const h=rand(.16,.402),xx=x+((k+.5)/n-.5)*w
          box(xx,y+h/2,2.855,.81*w/n,h,.292,pick(goods),M.plain,FX.paper)
          panel(xx,y+h*.604,3.003,.544*w/n,h*.215,M.plain,ivory)
        }
      }
      box(x,2.303,3.31,w,.069,.067,frame,M.paint)
      for(let i=1;i<Math.ceil(w/1.12);i++)box(a+s*w*i/Math.ceil(w/1.12),1.73,3.31,.057,2.119,.075,frame,M.paint)
    }
    box(a,1.47,2.922,.082,2.69,.973,frame,M.paint)
    const dx=centre+s*door*.25
    block(dx,1.379,2.585,door*.5-.008,2.564,.131,frame,M.paint)
    panel(dx,1.534,2.656,door*.5-.098,1.611,'curtain'+pick([1,5,8]),0x8b8e7e,FX.glass,.84)
    box(dx,.396,2.659,door*.5-.118,.492,.036,vary(paint),M.wood)
    box(centre+.083*s,1.125,2.694,.033,.367,.093,0xb9b6a2,M.iron)
  }
  box(0,2.713,3.017,opening,.151,1.026,vary(frame),M.paint)
  box(centre,2.613,2.963,door*.69,.046,.097,0xe3ecc9,M.plain,FX.lamp,3)
  light(centre,2.481,3.027,1.02,1)
  fascia(width,style,paint,sign)
  shade(width,paint)
  const side=centre>0?-1:1
  local(side*(opening/2-.923),0,4.173,rand(-.073,.073),()=>wares(style,paint))
  return side
}

// One shop with optional rental flats. +Z faces the street; y=0 is the
// pavement. Each placement inherits an independent seed from placeAsset.
export function highStreet(options={}){
  return component(options.family===undefined?null:options.seed,'building',()=>buildHighStreet(options))
}
function buildHighStreet({width=10,levels=3,style=0,sign,family,seed,variant,lightingSeed,omitAwning=false}={}){
  if(!Number.isFinite(width)||width<5||!Number.isInteger(levels)||levels<1||
    !Number.isInteger(style)||!enamel[style])throw Error('Invalid high street building')
  const layout=shopLayout({width,style,family,seed})
  const {paint,frame,wall,mat}=layout
  const root=family===undefined?null:seed
  const side=component(root,'shopfront',()=>variant===undefined?shopfront(width,style,layout,sign):programFront(width,style,layout,sign,variant,lightingSeed,omitAwning&&family!==undefined&&Number.isFinite(seed)))
  const eave=component(root,'flats',()=>flats(width,levels,family===undefined?vary(wall):wall,mat,frame,family,seed,lightingSeed))
  const x=pick([-1,1])*(width/2-.182)
  for(const z of [3.736,3.793])wire([-width/2+.11,4.322,z],[width/2-.11,4.322,z],rand(.048,.087),.011,0x39372e,5)
  column(x,.061,3.699,.051,eave-.061,0x777569,M.iron,7)
  for(let i=0;i<levels;i++)box(x,i?4.68+(i-1)*2.85:1.237,3.61,.135,.055,.24,iron,M.iron)
  rod([x,.061,3.699],[x,.05,3.891],.046,iron,M.iron,7)
  // Merchandise and a folding sign encroach on one side of the pavement.
  // Keep the centre clear for the recessed shop entrance.
  if(variant===undefined&&width>=6.2)local(-side*(width/2-1.48),0,4.26,rand(-.119,.119),()=>{
    const n=pick([1,2,2,3])
    for(let i=0;i<n;i++){
      const x=(i-1)*.56,h=pick([.278,.343,.384]),count=pick([1,2,2,3,4])
      const z=rand(-.182,.158)
      solid(x,h*count/2,z,.513,h*count,.508)
      for(let j=0;j<count;j++)local(x,j*h,z,rand(-.058,.058),()=>{
        const tape=pick([0xb6a47b,0xb4935f,0xe7d8bd,0x9d7f4c])
        box(0,h/2,0,.507,h-.004,.456,vary(pick([0xc2a276,0xd5ba8a,0x886749,0xa2875d])),M.plain,FX.paper)
        lod(1,()=>{
          box(0,h-.001,0,.508,.004,.045,tape)
          panel(.119,h*.47,.229,.161,h*.306,M.plain,0xdfd9c2)
          for(let k=0;k<8;k++)panel(.07+k*.011,h*.47,.23,k%3?.004:.007,.054,M.plain,iron)
          panel(-.111,h*.59,.229,.106,.036,M.paint,paint)
        })
      })
    }
    if(rand()<.72)local(-side*.036,0,.712,-side*rand(.18,.72),()=>{
      const h=1.26,d=.21
      for(const s of [-1,1]){
        const y=.034
        for(const u of [-.343,.343])rod([u,y,s*d],[u,h,0],.019,iron,M.iron,5)
        quad([-.328,.141,s*.204],[.328,.141,s*.204],[.328,1.221,s*.023],[-.328,1.221,s*.023],0xbbaa8d,M.wood)
      }
      quad([-.3,.175,.204],[.3,.175,.204],[.3,1.193,.034],[-.3,1.193,.034],0xffffff,'offer'+style)
      solid(0,.646,0,.702,1.253,.423)
    })
  })
}
