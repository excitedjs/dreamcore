import {Q,local,lod,box,quad,triangle,panel,rod,column,tube,light,M,FX} from '../geometry.js'

const jade=0x326865, fascia=0x235452, ivory=0xe9dbb2

// A shallow, four-sided roof with a short central ridge. Each hip meets
// the adjacent slope at 45 degrees in plan, including the end tile runs.
export function shopRoof(){
  const w=5.13,d=3.61, eave=4.04, rise=1.01
  box(0,3.968,0,w*2,.16,d*2,fascia,M.paint)
  box(0,3.902,0,w*2+.025,.035,d*2+.025,ivory,M.iron)
  for(let i=0;i<4;i++)local(0,eave,0,i*Q,()=>{
    const span=i%2?d:w, run=i%2?w:d
    const at=(x,inset)=>[x,rise*inset/d,run-inset]
    const corner=span-d
    const a=at(-span,0),b=at(span,0),c=at(corner,d),f=at(-corner,d)
    if(corner>0)quad(a,b,c,f,0x4a6665,M.roof)
    else triangle(a,b,c,0x4a6665,M.roof)
    rod(b,c,.104,0x467875,M.paint,10)
    box(0,.009,run,.021+span*2,.105,.126,jade,M.paint)
    lod(1,()=>{
      // Rounded pans and proud lips cast thin, broken bands of shade.
      const n=Math.round(span/.105)
      for(let j=0;j<n;j++){
        const x=span*((j+.5)*2/n-1), depth=Math.min(d,span-Math.abs(x))
        const tile=[0x416861,0x527773,0x536d66,0x457069][(j*13+i)%4]
        rod(at(x,-.1),at(x,depth),.063,tile,M.paint,8,.054)
        rod(at(x,-.127),at(x,-.056),.072,tile,M.paint,8,.072)
      }
      for(let j=1;j<10;j++){
        const s=d*j/10, edge=span-s
        rod(at(-edge,s),at(edge,s),.029,0x385653,M.roof,5,.029,0,0,false)
      }
      for(let x=-span+.27;x<span;x+=.48)box(x,-.186,run-.22,.098,.14,.474,jade,M.wood)
    })
  })
  rod([d-w-.09,eave+rise,0],[w-d+.09,eave+rise,0],.134,0x3d6666,M.paint,12)
}

export function signLamps(){
  for(const side of [-1,1])local(side*2.81,4.19,3.53,0,()=>{
    // Bent, painted-steel goosenecks leave the enamel lettering readable.
    tube([[0,-.16,0],[0,.13,0],[0,.24,.09],[0,.275,.28],[0,.26,.45],[0,.19,.58],[0,.07,.61]],.025,fascia,M.iron,8)
    column(0,.025,.61,.072,.093,jade,M.iron,10,.05)
    column(0,-.078,.61,.204,.116,jade,M.paint,16,.07)
    column(0,-.094,.61,.21,.021,ivory,M.iron,16)
    column(0,-.131,.61,.097,.041,0xffe4a8,M.plain,12,.126,FX.lamp,3)
    light(0,-.278,.66,.74)
  })
}

// Folding doors stack against either jamb. The clerestory is fixed above
// head height. A row of paper packets hangs by the register.
export function shopEntrance(){
  for(const s of [-1,1]){
    local(s*2.61,.093,3.24,-s*.23,()=>{
      for(let i=0;i<3;i++)local(-s*i*.064,0,-.27,(i%2?1:-1)*s*.12,()=>{
        box(0,1.295,0,.047,2.59,.56,jade,M.paint)
        for(const y of [.434,1.662])box(0,y,0,.056,y<1?.68:1.617,.419,fascia,M.wood)
        for(const k of [-1,1])box(0,1.305,k*.255,.07,2.61,.05,0x528578,M.paint)
        if(i===2)rod([-.041*s,1.04,.179],[-.041*s,1.28,.179],.018,0xc8a875,M.iron)
      })
    })
  }
  box(0,2.754,3.21,5.36,.105,.155,jade,M.paint)
  for(let j=-5;j<=5;j++){
    panel(j*.469,2.878,3.208,.44,.143,M.plain,0x75a1a1,FX.glass)
    box((j+.5)*.469,2.878,3.228,.032,.15,.084,jade,M.paint)
  }
  lod(1,()=>{
    const pack=[0xc73329,0xe09826,0x387d84,0xe86628,0x749e40]
    for(const side of [-1,1])for(let j=0;j<3;j++){
      const x=side*(2.263-.186*j),z=3.27+j*.012
      rod([x,2.737,z],[x,2.61,z],.005,0xded7b3,M.plain,4)
      const col=pack[j+1+side]
      for(let i=0;i<4+(j+side+1)%3;i++){
        local(x,2.534-i*.167,z,Math.sin(i*4+side*j)*.19,()=>{
          const top=.087, bot=-.087
          for(let s of [-1,1]){
            quad([-.073,bot,0],[.073,bot,0],[.064,0,s*.031],[-.064,0,s*.031],col)
            quad([-.064,0,s*.031],[.064,0,s*.031],[.073,top,0],[-.073,top,0],col)
            triangle([s*.073,bot,0],[s*.064,0,.031],[s*.064,0,-.031],col)
            triangle([s*.073,top,0],[s*.064,0,.031],[s*.064,0,-.031],col)
          }
          quad([-.048,.002,.032],[.048,.002,.032],[.048,.04,.019],[-.048,.04,.019],0xffefba)
          panel(0,.078,.005,.146,.009,M.plain,ivory)
        })
      }
    }
  })
}
