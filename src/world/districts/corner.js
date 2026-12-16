import rects from '../../../assets/atlas.json' with {type:'json'}
import {M,FX,Q,PI,TAU,local,lod,rand,pick,vary,box,column,rod,solid,ground,
  panel,quad,triangle,light,wire} from '../geometry.js'

// All three continuous street elevations share the same centre of curvature.
// Positive sweep turns from the front (+Z) to the side street (+X).
const bays=9,arc=Q/bays,storey=2.94,podium=5.62,roof=podium+6*storey
const entry=2.503,glazing=3.61,marquee=4.063
const ceramic=0xc0b6a3,concrete=0x918e80,sash=0xb8b9ae,bronze=0x8e7450
const bottle=0x265853,mullion=0x567572,soot=0x393d40,red=0xa14236
const point=(i,r,y)=>[Math.sin(arc*i)*r,y,Math.cos(arc*i)*r]

function ring(r,bottom,top,col,mat,fx=0){
  for(let i=0;i<bays;i++){
    quad(point(i,r,bottom),point(i+1,r,bottom),point(i+1,r,top),point(i,r,top),col,mat,fx)
  }
}
function chord(i,r,y,fn){
  const a=(i+.5)*arc,d=r*Math.cos(arc/2)
  local(d*Math.sin(a),y,d*Math.cos(a),a,()=>fn(2*r*Math.sin(arc/2)))
}

// An L and a quarter disc form a closed floor plate. Keeping the street wall
// out of the clipped corner leaves space to approach the hotel diagonally.
function shell(w,d,r,low,high,color,mat,fx=0){
  const y=(high+low)/2,h=high-low
  box(-w/2,y,(r-d)/2,w,h,d+r,color,mat,fx)
  box(r/2,y,-d/2,r,h,d,color,mat,fx)
  solid(-w/2,y,(r-d)/2,w,h,d+r)
  solid(r/2,y,-d/2,r,h,d)
  ring(r,low,high,color,mat,fx)
  for(let i=0;i<bays;i++){
    triangle([0,high,0],point(i,r,high),point(i+1,r,high),color,mat)
    triangle([0,low,0],point(i+1,r,low),point(i,r,low),color,mat)
    chord(i,r,y,width=>solid(0,0,-.066,width+.015,h,.132))
  }
}

function glassTower(){
  for(let i=0;i<bays;i++){
    chord(i,glazing,podium,width=>{
      for(let j=0;j<12;j++){
        const h=storey/2
        const color=pick([0x46b29e,0x50b5a3,0x55b9a8,0x50ae9c,0x4ba993])
        panel(0,(j+.5)*h,.016,width,h,M.plain,color,FX.glass,rand()<.071?.35:.068)
        box(0,j*h,.048,width+.008,j%2?.027:.059,.051,mullion,M.iron)
        if(j%2===0)panel(0,j*h+.142,.028,width,.202,M.paint,0x46887d)
        if(j>6&&rand()<.076&&(i<3||i>5)){
          // A projecting transom interrupts the regular curtain wall.
          box(0,j*h+.437,.083,width*.88,.306,.09,bottle,M.iron)
          quad([-width*.44,j*h+.317,.241],[width*.44,j*h+.317,.241],
            [width*.44,j*h+.588,.116],[-width*.44,j*h+.588,.116],0x66988e,M.plain,FX.glass)
        }
      }
    })
  }
  for(let i=0;i<=bays;i++){
    const [x,,z]=point(i,glazing+.045,0)
    local(x,0,z,i*arc,()=>box(0,(podium+roof)/2,0,.043,roof-podium,.071,mullion,M.iron))
  }
  // Keep the lettering on the curved facade. Each atlas slice spans one
  // polygon of glass. A recessed bronze copy gives the gilt faces a return.
  const [u,v,U,V]=rects.hotel
  const bottom=9.671,top=bottom+10.17
  for(let j=0;j<3;j++){
    const i=j+3,uv=[u+j*(U-u)/3,v,u+(j+1)*(U-u)/3,V]
    for(const [r,dy,col,glow] of [[3.739,-.06,0x5d4c33,0],[3.789,0,0xfff5d2,.99]]){
      quad(point(i,r,bottom+dy),point(i+1,r,bottom+dy),point(i+1,r,top+dy),point(i,r,top+dy),
        col,M.print,FX.neon,glow,uv)
    }
  }
  ring(3.728,roof-.074,roof+.842,0xb26155,M.paint)
  ring(3.76,roof+.127,roof+.215,0x804539,M.iron)
  ring(3.778,roof+.842,roof+.954,0x766657,M.stone)
  // Close both radial returns behind the projecting crown.
  for(const a of [0,bays])quad([0,roof,0],point(a,3.728,roof),
    point(a,3.728,roof+.954),[0,roof+.954,0],0x8b796c,M.stone)
  for(let i=0;i<bays;i++){
    triangle([0,roof+.954,0],point(i,3.778,roof+.954),point(i+1,3.778,roof+.954),concrete,M.stone)
  }
}

function condenser(x,y){
  const z=.464
  box(x,y,z,.758,.484,.341,vary(0xcfcbbd),M.paint)
  for(const s of [-1,1])box(x+.29*s,y-.268,.39,.052,.051,.547,0x6f7069,M.iron)
  panel(x-.079,y,z+.173,.453,.424,M.iron,0x686c67)
  panel(x+.239,y+.112,z+.173,.164,.047,M.paint,0x597574)
  lod(1,()=>{
    const rim=a=>[x-.079+.189*Math.cos(a),y+.189*Math.sin(a),z+.179]
    for(let i=0;i<12;i++)triangle([x-.079,y,z+.179],rim(TAU*i/12),rim(TAU*(i+1)/12),0x303a38)
    for(let i=-3;i<=3;i++)panel(x-.079,y+i*.048,z+.182,.409,.01,M.iron,0xa0a39c)
    rod([x+.367,y,z],[x+.485,y-.109,.155],.025,0xae9d81,M.paint,5)
  })
}

// Infilled bands and frame changes break up the older rows of strip windows.
function hotelRoom(x,floor,span,ribbon){
  const w=span-(ribbon?.26:.852),h=ribbon?1.62:1.469
  const y=floor+1.769,frame=pick([sash,sash,0x939e96,0x6a7572])
  const lit=rand()<.284?rand(.48,1.24):0
  panel(x,y,.137,w,h,'curtain'+Math.floor(rand(0,9)),lit?0xdbcaa6:vary(0x85938d),FX.glass,lit)
  for(const s of [-1,1]){
    box(x+s*(w/2+.047),y,.165,.101,h+.039,.214,ceramic,M.tile)
    box(x,y+s*(h/2+.061),.161,w+.191,.116,.243,s>0?0xb6aa99:concrete,M.stone)
    box(x+s*(w/2-.036),y,.164,.069,h,.069,frame,M.iron)
    panel(x,y+s*(h/2-.029),.184,w,.059,M.iron,frame)
  }
  box(x,y+h*.232,.185,w,.061,.056,frame,M.iron)
  const n=ribbon?4:3
  for(let i=1;i<n;i++)box(x+w*(i/n-.5),y,.189,.042,h,.052,frame,M.iron)
  if(rand()<.63)condenser(x+rand(-.29,.29)*w,floor+.489)
}

// Both wings end in a staggered series of tiled piers beside the glass.
// At the upper levels more glazing is uncovered beside the corner.
function wing(length,side){
  const n=side?3:4,pitch=(length-.348)/n
  const hand=side?1:-1
  for(let k=0;k<6;k++){
    const floor=podium+k*storey
    const setback=k<2?0:k<5?1:side?1:2
    const stop=hand*(setback*pitch+.159)
    const end=hand*length
    box((stop+end)/2,floor+storey/2,.066,Math.abs(end-stop)-.008,storey-.009,.132,vary(ceramic,rand(.929,1.048)),M.tile,FX.wall)
    box((stop+end)/2,floor+.048,.147,Math.abs(end-stop),.091,.162,0xa09989,M.stone)
    box(stop,floor+storey/2,.166,.148,storey,.34,ceramic,M.tile,FX.wall)
    for(let i=setback;i<n;i++){
      const x=hand*((i+.5)*pitch+.159)
      hotelRoom(x,floor,pitch,!side&&k<3&&i>1)
      if(i>setback){
        const X=x-hand*pitch/2
        panel(X,floor+storey/2,.135,.018,storey-.013,M.plaster,0x7e776d)
      }
    }
    if(setback){
      const cols=setback*4
      for(let j=0;j<cols;j++){
        const w=pitch/4,x=hand*(j+.5)*w
        for(let row=0;row<2;row++)panel(x,floor+(row+.5)*storey/2,.017,w,storey/2,M.plain,vary(0x4aaf9e),FX.glass,.068)
        box(x+hand*w/2,floor+storey/2,.045,.04,storey,.068,mullion,M.iron)
      }
      for(const dy of [0,storey/2])box(stop/2,floor+dy,.051,Math.abs(stop),.046,.055,mullion,M.iron)
    }
  }
  const split=side?pitch:pitch*2
  box(hand*split/2,roof+.392,.022,split,.901,.227,0xb26155,M.paint)
  box(hand*split/2,roof+.894,.032,split,.119,.271,0x766657,M.stone)
  box(hand*(length+split)/2,roof+.322,.009,length-split,.692,.27,ceramic,M.tile,FX.wall)
  box(hand*(length+split)/2,roof+.714,.028,length-split+.036,.103,.338,concrete,M.stone)
}

function serviceWall(w,n){
  for(let i=0;i<n;i++){
    const x=w*((i+.5)/n-.5)
    for(let k=0;k<6;k++){
      const y=podium+storey*k+1.656
      panel(x,y,.016,1.473,1.433,'curtain'+pick([1,3,5,7]),0x75817a,FX.glass,rand()<.18?.63:0)
      box(x,y-.752,.062,1.613,.112,.214,concrete,M.stone)
      panel(x,y,.023,.053,1.433,M.iron,sash)
      panel(x,y+.341,.029,1.474,.059,M.iron,sash)
    }
  }
  for(const s of [-1,1]){
    const x=s*(w/2-.387)
    column(x,.124,.11,.055,roof-.124,0x898479,M.iron,7)
    for(let k=0;k<7;k++)box(x,podium-.57+k*storey,.08,.148,.066,.174,soot,M.iron)
  }
  box(0,roof+.243,.023,w,.489,.181,ceramic,M.tile)
}

function shopBay(x,w,name,color){
  const signDepth=marquee-entry+.107
  local(x,0,0,0,()=>{
    box(0,3.13,signDepth,w-.018,.238,.225,color,M.paint)
    const width=Math.min(7.412,w-.328),height=width/4
    box(0,4.229,signDepth,width+.115,height+.132,.213,0x777367,M.iron)
    panel(0,4.229,signDepth+.111,width,height,name,0xffffff,FX.neon,.762)
    if(name==='bank'){
      for(const s of [-1,1])for(let i=0;i<4;i++){
        box(s*(width/2+.144+i*.099),4.22,signDepth,.043,1.823,.132,sash,M.iron)
      }
    }
    const door=name==='bank'?2.14:1.65
    const offset=name==='office'?.42:name==='pharmacy'?-.302:0
    for(const s of [-1,1]){
      const dx=offset+s*door/4
      const inner=offset+s*door/2,outer=s*(w*.5-.243)
      const X=(inner+outer)/2,W=Math.abs(outer-inner)
      // Enamel piers frame recessed sliding doors with a transom and low
      // band of colour across the glazing. Shelves recede behind each jamb.
      box(s*(w/2-.127),1.528,.232,.244,3.02,.493,0x928e81,M.stone)
      solid(s*(w/2-.127),1.508,.243,.246,3.016,.509)
      panel(s*(w/2-.127),1.706,.482,.186,1.638,M.paint,color)
      box(dx,1.296,.096,door/2-.009,2.369,.148,0x7d7a6d,M.iron)
      panel(dx,1.357,.174,door/2-.125,2.079,'curtain'+(s<0?5:0),0x92aba4,FX.glass,.421)
      panel(dx,1.058,.178,door/2-.084,.078,M.paint,color)
      box(offset+.126*s,1.29,.223,.04,.51,.094,0xc3b081,M.iron)
      box(inner,1.604,.255,.096,2.794,.518,soot,M.iron)
      const n=Math.ceil(W/1.43)
      box(X,.336,.204,W,.441,.425,concrete,M.stone)
      solid(X,.488,.213,W,.757,.424)
      for(let i=0;i<n;i++){
        const x=X+((i+.5)/n-.5)*W
        panel(x,1.564,.033,W/n,2.119,name==='bank'?'curtain6':'shelf',0xb1b4a9,FX.glass,.63)
        if(name!=='bank'){
          box(x,1.233,.127,W/n,.044,.221,sash,M.iron)
          for(let k=-2;k<=2;k++){
            const xx=x+k*W/n*.179
            const h=rand(.109,.252)
            box(xx,1.255+h/2,.134,W/n*.149,h,.154,pick([0xede2c1,0x69786e,0x8cbdc4,0xd4a973]),M.plain,FX.paper)
            panel(xx,1.255+h*.6,.214,W/n*.123,.041,M.plain,color)
          }
        }
        if(i>0)box(x-W/n/2,1.633,.207,.071,2.213,.339,ironGrey,M.iron)
      }
      const poster=s<0?'ad'+pick([0,2,4]):'ad'+pick([1,3,5])
      box(X,2.66,.218,W,.668,.433,vary(0x817e73),M.shutter)
      box(X,2.323,.226,W,.066,.469,soot,M.iron)
      panel(X+s*W*.287,1.78,.264,.468,.741,poster,0xe3d9bd)
      for(const side of [-1,1])box(X+s*W*.287+.235*side,1.792,.257,.028,.79,.032,bronze,M.iron)
      rod([X+s*W*.287,2.16,.249],[X+s*W*.287,2.311,.249],.009,soot,M.iron,4)
    }
    box(offset,2.74,.182,door,.517,.202,color,M.paint)
    panel(offset,2.732,.289,door-.132,.326,M.plain,0x6b8986,FX.glass,.207)
    box(offset,2.976,.971,door*.82,.052,.13,0xf1e3c4,M.plain,FX.lamp,2.32)
    light(offset,2.824,.968,1.123,1)
  })
}

const ironGrey=0x70756d
function shopWing(length,side){
  const hand=side?1:-1
  const depth=marquee-entry
  box(hand*length/2,.065,depth*.5,length,.13,depth,0x8f8b81,M.stone)
  ground(hand*length/2,.13,depth*.5,length,depth)
  box(hand*length/2,5.421,depth+.076,length,.112,.178,red,M.paint)
  for(let j=0;j<16;j++)panel(hand*length/2,3.306+j*.126,depth+.015,length,.024,M.iron,0x242e33)
  if(side)shopBay(length/2,length,'bank',0x405b62)
  else{
    shopBay(-length*.746,length*.508,'pharmacy',0x275945)
    shopBay(-length*.246,length*.492,'office',0x355b8c)
  }
  // A separate projecting sign is fixed into each end pier under the
  // overhang. Both plates read correctly from the opposite pavement.
  const x=hand*(length-.17),pharmacy=!side
  box(x,2.944,.91,.066,.066,1.276,soot,M.iron)
  box(x,2.471,1.037,.149,.797,.842,pharmacy?0x285a49:0x345e61,M.paint)
  for(const s of [-1,1])local(x+s*.078,2.471,1.037,s*Q,()=>{
    if(pharmacy){
      panel(0,0,0,.219,.576,M.plain,0xd7eace,FX.neon,1.117)
      panel(0,0,.003,.576,.219,M.plain,0xd7eace,FX.neon,1.117)
    }else panel(0,0,0,.751,.241,'bank',0xffffff,FX.neon,.821)
  })
  const span=length/2
  wire([hand*.22,2.961,.292],[hand*span,2.947,.292],.237,.014,0x403831,7)
  wire([hand*span,2.947,.292],[hand*(length-.22),2.961,.292],.143,.014,0x403831,7)
}

function lobby(){
  const r=marquee
  ring(r+.025,5.365,5.476,red,M.paint)
  ring(r+.094,3.021,3.202,0x7a3122,M.paint)
  ring(r+.109,5.578,5.732,ironGrey,M.iron)
  for(let j=0;j<13;j++)ring(r+.018,3.361+.147*j,3.389+.147*j,0x232e34,M.iron)
  for(let i=0;i<bays;i++){
    quad(point(i,entry,.13),point(i+1,entry,.13),point(i+1,r,.13),point(i,r,.13),concrete,M.stone)
    quad(point(i,r,0),point(i+1,r,0),point(i+1,r,.13),point(i,r,.13),0x716e62,M.stone)
    chord(i,entry,0,w=>{
      panel(0,1.437,.017,w,2.596,'curtain'+pick([1,2,6]),0x668781,FX.glass,.639)
      panel(0,1.038,.031,w,.093,M.paint,bronze)
      box(0,2.856,.056,w,.273,.146,bottle,M.paint)
      box(-w/2,1.457,.049,.051,2.682,.082,bronze,M.iron)
    })
    chord(i,(entry+r)*.5,0,()=>{
      ground(0,.13,0,.559,r-entry)
      if(i%2===0)column(0,2.968,0,.107,.039,0xffdea5,M.plain,8,.105,FX.lamp,2.61)
    })
    chord(i,r,0,()=>{
      if(i%2===0){
        box(0,5.765,.195,.047,.231,.463,ironGrey,M.iron)
        box(0,5.897,.397,.313,.168,.167,soot,M.iron)
      }
    })
  }
  for(const i of [1,8]){
    const [x,,z]=point(i,3.712,0)
    column(x,.13,z,.169,2.882,ceramic,M.tile,12)
    column(x,.13,z,.209,.338,0x5d5145,M.stone,12)
    solid(x,1.52,z,.371,3.04,.371)
  }
  const [x,,z]=point(4.5,3.087,0)
  light(x,2.709,z,1.426)
}

function attic(w,d){
  // Set back a plant room, louvred screens and an antenna above the parapet.
  local(-w*.596,roof,-d*.594,0,()=>{
    box(0,1.012,0,4.786,2.024,3.241,0xb5ac98,M.tile,FX.wall)
    box(0,2.115,0,5.115,.182,3.568,0x898678,M.stone)
    for(const s of [-1,1]){
      box(s*1.144,1.105,1.649,1.424,1.117,.109,soot,M.iron)
      for(let j=0;j<10;j++)box(s*1.144,.634+j*.104,1.732,1.365,.054,.077,ironGrey,M.iron)
      rod([s*1.66,2.197,1.289],[0,3.289,0],.017,soot,M.iron,4)
    }
    column(0,2.203,0,.038,1.96,soot,M.iron,6)
    box(0,3.921,0,2.263,.039,.041,ironGrey,M.iron)
    for(let i=-3;i<=3;i++)box(i*.302,3.941,0,.019,.021,1.037+i*.08,ironGrey,M.iron)
  })
}

// A seven-storey commercial corner. The two street faces run along +Z
// and +X. Signs, sill projections and plant stay within the 17 by 14 m lot.
export function arcadeCorner({width=17}={}){
  if(!Number.isFinite(width)||width<14||width>17)throw Error('Corner building width must be 14–17 m')
  const w=width-4.881,d=9.12
  local(width/2-4.58,0,2.42,0,()=>{
    shell(w,d,entry,0,3.008,0x4a5251,M.paint)
    shell(w,d,marquee,3.008,podium,soot,M.iron)
    shell(w,d,glazing,podium,roof,ceramic,M.tile,FX.wall)
    local(0,0,entry,0,()=>shopWing(w,false))
    local(entry,0,0,Q,()=>shopWing(d,true))
    lobby()
    glassTower()
    local(0,0,glazing,0,()=>wing(w,false))
    local(glazing,0,0,Q,()=>wing(d,true))
    local((glazing-w)/2,0,-d,PI,()=>serviceWall(w+glazing,5))
    local(-w,0,(glazing-d)/2,-Q,()=>serviceWall(d+glazing,4))
    attic(w,d)
  })
}
