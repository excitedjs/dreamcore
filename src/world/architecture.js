// Repeated construction details belong to the original housing programme.
// These are coordinated specifications, not independent colour lotteries.
// Keep this module free of geometry so the planner and both LODs agree.
import {key,stream} from './world-seed.js'

const patterns=[
  {name:'红砖工房',wall:0xa35941,material:6,roof:2,storeys:3,gate:0,rail:0,frame:0x3e5d53,
    entry:0xc0b292,base:0x765d4e,paint:0x4b695a,balconies:'pair',gable:'piers',window:1.77,closed:.12},
  {name:'红瓦粉墙',wall:0xd6c8a9,material:3,roof:1,storeys:4,gate:2,rail:1,frame:0x5c6e5b,
    entry:0xa47962,base:0x847364,paint:0x948370,balconies:'ends',gable:'vents',window:1.85,closed:.17},
  {name:'青砖里院',wall:0x8c928b,material:5,roof:2,storeys:3,gate:1,rail:0,frame:0x605349,
    entry:0xb2aa95,base:0x656a66,paint:0x526157,balconies:'inner',gable:'vents',window:1.69,closed:.12},
  {name:'白瓷砖新村',wall:0xdddcd0,material:14,roof:0,storeys:5,gate:1,rail:2,frame:0x426867,
    entry:0x547975,base:0x63746e,paint:0x80a19c,balconies:'paired',gable:'spine',window:2.09,closed:.43},
  {name:'黄墙板楼',wall:0xceae7a,material:3,roof:0,storeys:5,gate:2,rail:2,frame:0x685c51,
    entry:0x91644d,base:0x837361,paint:0xbd9b79,balconies:'alternating',gable:'piers',window:2.01,closed:.34},
  {name:'褐砖住宅',wall:0xa67e64,material:5,roof:1,storeys:4,gate:2,rail:1,frame:0x6a6051,
    entry:0xc6bca4,base:0x726359,paint:0xa79981,balconies:'outer',gable:'spine',window:1.96,closed:.26}
]
export function estateIdentity(family){
  const type=key(family,'housing pattern')%patterns.length
  const p=patterns[type]
  // Independent batches of paint and local plans still differ between
  // compounds built from the same standard drawings.
  const extra=key(family,'storeys')%4===0
  const finish=stream(key(family,'masonry batch'))(.925,1.042)
  const court=[
    [.72,.5,0x7e7d74], [.9,.6,0x909087], [.6,.6,0x777c77],
    [.75,.75,0x8b8c88], [1,.6,0x918878], [.72,.5,0x848580]
  ][type]
  return {...p,type,court,porterSide:type%2?1:-1,wallStyle:[1,2,3,0,2,1][type],storeys:p.storeys+Number(extra),finish,
    railPaint:stream(key(family,'estate rail paint')).pick([p.paint,p.frame]),
    band:stream(key(family,'concrete trim')).pick([p.entry,0xc0b9a6,0xada793])}
}

export function balconyBay(pattern,bay,count){
  const edge=Math.min(bay,count-1-bay),mid=(count-1)/2
  if(edge===mid)return false
  switch(pattern){
    case 'ends':return edge===0
    case 'pair':return edge===1
    case 'inner':return edge===mid-1
    case 'alternating':return edge%2===0
    case 'outer':return edge<2
    case 'paired':return edge===mid-1||edge===mid-2
    default:return edge===1||edge===mid-1
  }
}
