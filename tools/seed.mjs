// Trace a real residential window down the 15-level v3 (Schema 5) seed tree.
// Pass --legacy to inspect the previous v4 legacy generator trace.
import assert from 'node:assert/strict'
import {parseTownSeed,townVersion} from '../src/world/town.js'
import {houseFinish,estateIdentity} from '../src/world/districts/houses.js'
import {M} from '../src/world/geometry.js'
import {world as v3World} from '../src/world/v3/seed.js'
import {createSurvey} from '../src/world/v3/county.js'
import {compoundsInBounds} from '../src/world/v3/zoning.js'
import {buildCompoundSpec} from '../src/world/v3/programs/spec.js'
import {county,survey} from '../src/world/region.js'
import {blockPlan} from '../src/world/block.js'
import {householdKey,componentKey,householdProfile} from '../src/world/household.js'
import {key} from '../src/world/world-seed.js'

const legacy=process.argv.includes('--legacy')
const rawArg=process.argv.slice(2).find(a=>!a.startsWith('-'))??'731'
const seed=parseTownSeed('#seed='+encodeURIComponent(rawArg))
if(seed===null)throw RangeError('请输入 0 到 4294967295 之间的世界种子')

const roofs=['平屋顶','红瓦坡屋顶','浅灰坡屋顶']
const materials={[M.plaster]:'灰泥',[M.brick]:'砖墙',[M.redbrick]:'红砖',[M.tile]:'瓷砖'}

if(legacy){
  const {estateI:i,estateJ:j}=county(seed,0,0)
  const site=survey(seed,i,j)
  const [lot]=blockPlan(seed,i,j).lots
  assert(lot?.estate&&lot.parcel!==undefined,`中心小区地块缺失：种子 ${seed}，(${i}, ${j})`)
  const expected=key(lot.parcel,'wing/-1/0/0'),matches=[]
  for(let row=site.top;row<site.bottom;row++)for(let col=site.left;col<site.right;col++){
    const block=blockPlan(seed,col,row)
    if(block.lots[0]?.parcel!==lot.parcel)continue
    for(const item of block.plan){
      if(item.type==='house'&&item.num===0&&item.seed===expected)
        matches.push({building:item,col,row})
    }
  }
  assert.equal(matches.length,1,`找不到唯一的首栋住宅：种子 ${seed}，地块 ${lot.parcel}`)
  const {building,col,row}=matches[0]
  const facade=key(building.seed,'facade:1'),floor=key(facade,'floor:1')
  const home=householdKey(building.seed,1,1,0)
  const curtain=componentKey(home,'curtain'),pattern=key(curtain,'property:pattern')
  const profile=householdProfile(home)
  const identity=estateIdentity(building.family),[tint,material]=houseFinish(building.family,building.seed)
  const color='#'+tint.toString(16).padStart(6,'0')
  console.log('生成器 v4 (legacy)　'+site.city.name+'市 · '+site.name+'　小区地块 ('+i+', '+j+')')
  console.log('首栋住宅位于格子 ('+col+', '+row+')　'+building.levels+' 层 · '+building.slots+' 开间')
  console.log(identity.name+'　'+(roofs[identity.roof]??String(identity.roof))+'　'+(materials[material]??'材质 '+material)+' ('+color+'，材质 '+material+')')
  console.log('正面二层第一扇窗　窗帘图案 '+profile.curtain)
  const trace={世界:seed,城市:site.city.id,街区:site.districtSeed,小区:site.family,地块:lot.parcel,
    楼栋:building.seed,立面:facade,楼层:floor,住户:home,窗帘:curtain,图案:pattern}
  for(const [n,[name,value]] of Object.entries(trace).entries())
    console.log(String(n+1).padStart(2,' '),name,String(value).padStart(10,' '))
  process.exit(0)
}

// Default v3 (Schema 5) 15-level semantic seed trace!
const root=v3World(seed)
const sv=createSurvey(seed,root)
const comps=compoundsInBounds(root,sv.home.seatU-260,sv.home.seatU+260,sv.home.seatV-140,sv.home.seatV+140)
const estate=comps.find(c=>c.kind==='estate')
assert(estate,`中心小区缺失：种子 ${seed}`)
const spec=buildCompoundSpec(estate,{collectTrace:true})
const b=spec.building
const identity=estateIdentity(spec.family)
const [rawTint,rawMat]=houseFinish(spec.family,b.seed)
const tint=spec.family===5?0x8e6452:rawTint, material=spec.family===5?M.redbrick:rawMat
const color='#'+tint.toString(16).padStart(6,'0')
const wing=b.wings[0], floor1=wing.floors[1]??wing.floors[0], unit0=floor1.units[0]
const fx0=unit0.fixtures[0], det0=fx0.details[0]

console.log('生成器 v'+townVersion+' (v3)　'+sv.home.name+'县城 · '+spec.displayName+'　('+estate.su.toFixed(1)+', '+estate.sv.toFixed(1)+')')
console.log('首栋住宅　'+b.levels+' 层 · '+b.slots+' 开间 · 布局 '+spec.layout+' · 共 '+spec.trace.length+' 个子种子')
console.log(identity.name+'　'+(roofs[identity.roof]??String(identity.roof))+'　'+(materials[material]??'材质 '+material)+' ('+color+'，材质 '+material+')')
console.log('正面二层第一户　窗帘图案 '+unit0.curtain+' · 亮灯 '+(unit0.occupied?'是':'否'))
const trace=[
  ['L01 世界',root.a],
  ['L04 县城',sv.home.node.a],
  ['L08 院落',estate.node.a],
  ['L10 楼栋',b.seed],
  ['L11 翼段',wing.id??wing.seed??spec.trace[4]],
  ['L12 楼层',floor1.id??floor1.seed??spec.trace[5]],
  ['L13 住户',unit0.id??unit0.seed??spec.trace[6]],
  ['L14 构件('+fx0.role+')',fx0.id??fx0.seed??spec.trace[7]],
  ['L15 细节('+det0.role+')',det0.id??det0.seed??spec.trace[8]],
]
for(const [n,[name,value]] of trace.entries()){
  console.log(String(n+1).padStart(2,' '),name.padEnd(18,' '),String(value).padStart(10,' '))
}
