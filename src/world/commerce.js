import {key,stream} from './world-seed.js'

// Seeded storefronts pair authentic 1990s enamel signs (both baked atlas and
// runtime plates.js slots) with matching three-dimensional trades.
const trades={
  noodle:{style:1,sign:'noodle',variant:'food'}, bun:{style:1,sign:'bun',variant:'food'},
  diner:{style:1,sign:'food',variant:'food'},
  food:{style:1,sign:'shopProduce',variant:'produce'}, market:{style:4,sign:'marketSign',variant:'produce'},
  repair:{style:3,sign:'workshop',variant:'repair'}, locks:{style:3,sign:'locks',variant:'repair'},
  bikes:{style:3,sign:'bikes',variant:'repair'}, radio:{style:0,sign:'radio',variant:'electronics'},
  electric:{style:0,sign:'electric',variant:'electronics'}, video:{style:0,sign:'video',variant:'arcade'},
  photo:{style:0,sign:'photo',variant:'photo'}, book:{style:5,sign:'book',variant:'books'},
  xinhua:{style:5,sign:'civicBooks',variant:'books'}, news:{style:5,sign:'civicNews',variant:'books'},
  clothes:{style:5,sign:'clothes',variant:'tailor'}, tailor:{style:5,sign:'shopTailor',variant:'tailor'},
  wash:{style:5,sign:'wash',variant:'laundry'}, barber:{style:2,sign:'barber',variant:'barber'},
  clinic:{style:2,sign:'hospitalClinic',variant:'clinic'}, pharmacy:{style:4,sign:'pharmacy',variant:'clinic'},
  supply:{style:4,sign:'supply',variant:'hardware'}, goods:{style:4,sign:'civicGoods',variant:'hardware'},
  closed:{style:3,sign:'street3',variant:'shutter'}
}
const programs=[
  {id:'market',name:'菜市生活街',shops:['food','market','noodle','bun','diner','barber','repair','clothes','goods','pharmacy','wash','book','closed']},
  {id:'workshop',name:'修理铺街',shops:['repair','locks','bikes','electric','radio','supply','goods','diner','barber','noodle','photo','wash','closed']},
  {id:'leisure',name:'影像文化街',shops:['video','xinhua','news','book','photo','radio','clothes','barber','noodle','diner','electric','tailor','wash','closed']},
  {id:'neighborhood',name:'街坊便民街',shops:['pharmacy','clinic','barber','wash','tailor','food','supply','noodle','repair','news','market','diner','closed']}
]
function program(seed){return programs[Math.floor(stream(key(seed>>>0,'street program'))(0,programs.length))]}
export function streetProgram(seed){const {id,name}=program(seed);return {id,name}}
export function tenancy(seed,index){
  if(!Number.isSafeInteger(index))throw Error('Street tenancy index must be a safe integer')
  const shops=program(seed).shops,cycle=Math.floor(index/shops.length)
  const shuffle=c=>{
    const order=[...shops],r=stream(key(seed>>>0,`street schedule:${c}`))
    for(let i=order.length-1;i>0;i--){const j=Math.floor(r(0,i+1));[order[i],order[j]]=[order[j],order[i]]}
    return order
  }
  const order=shuffle(cycle),previous=shuffle(cycle-1)
  // Swapping the first two leaves each cycle's last item unchanged, so even
  // callers visiting distant signed indices agree about the boundary.
  if(order[0]===previous.at(-1))[order[0],order[1]]=[order[1],order[0]]
  const slot=index-cycle*order.length,trade=order[slot]
  const height=stream(key(seed>>>0,`tenancy:${index}:levels`))()
  // Authentic 1995 county-town rhythm: 1–3 storeys dominant, 4–5 occasional.
  const levels=height<.18?1:height<.56?2:height<.84?3:height<.95?4:5
  return {...trades[trade],levels}
}
