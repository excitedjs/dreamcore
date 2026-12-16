// Shared outline for the full gate and its distant silhouette.
import {M,box,quad,triangle,panel} from '../geometry.js'
import {estateIdentity} from '../architecture.js'

export function entryDesign(item){
  const family=item.family==null?null:estateIdentity(item.family)
  const v=((Math.trunc(item.variant||0)%3)+3)%3
  const hand=family?.porterSide??1
  return {v,hand,family,x:5.84*hand}
}

export function entryRoof(item,{v,x,family},proxy=false){
  const kind=family?.type,trim=family?.entry??0x998e7d
  const roof=family?.roof??0
  if(roof){
    const rise=roof===1?.64:.39,tint=roof===1?0x985f46:0x5b605c
    const a=x-1.56,b=x+1.56,h=2.6
    box(x,2.55,0,3.12,.1,3.08,trim,M.wood)
    for(const sign of [-1,1]){
      const z=1.65*sign
      quad([a,h,z],[b,h,z],[b,h+rise,0],[a,h+rise,0],tint,M.roof)
      box(x,h-.055,z*.95,3.12,.12,.147,trim,M.wood)
      const u=x+sign*1.56
      triangle([u,h,-1.65],[u,h,1.65],[u,h+rise,0],family.wall,family.material)
    }
    box(x,h+rise,0,3.12,.11,.17,tint,M.roof)
    if(!proxy)for(let k=-7;k<=7;k++)box(x+k*.2,h-.132,1.48,.085,.1,.29,trim,M.wood)
  }else{
    box(x,2.59,0,3.12,.18,3.3,0x77786f,M.stone)
    if(family)box(x,2.76,0,3.12,.24,3.3,trim,M.paint)
  }
  if(v===2){
    const y=roof?3.25:3.41
    for(const u of [-1.22,1.22])box(x+u,y-.44,1.32,.07,.5,.07,0x6a6a60,M.iron)
    box(x,y,1.32,3,.82,.14,0x7d776b,M.wood)
    if(item.plate)panel(x,y,1.394,2.8,.7,item.plate)
  }else if(kind===0||kind===2){
    // A suspended enamel board on an open welded truss.
    for(const sign of [-1,1])box(sign*2.25,3.39,-.24,.094,.98,.093,0x445c51,M.iron)
    for(const y of [3.11,3.83])box(0,y,-.24,4.55,.082,.089,0x45524d,M.iron)
    box(0,3.47,-.1,3.16,.86,.2,0x544a3d,M.wood)
    if(item.plate)panel(0,3.47,.008,3,.75,item.plate)
  }else{
    box(0,3.45,0,4.52,1,.42,trim,M.plaster)
    if(kind===3){
      box(0,4.02,0,5.24,.16,1.21,0x728785,M.stone)
      box(0,4.14,0,5.01,.091,1.04,0xb2b6a3,M.stone)
    }
    if(item.plate)panel(0,3.45,.216,3.28,.82,item.plate)
  }
}
