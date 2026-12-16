// Follow an actual window in the central estate. Addresses use the survey
// frame, before rotation into the viewer's compass frame.
import {county,survey} from '../src/world/region.js'
import {blockPlan} from '../src/world/block.js'
import {houseFinish,estateIdentity} from '../src/world/districts/houses.js'
import {M} from '../src/world/geometry.js'
import {householdKey,componentKey,householdProfile} from '../src/world/household.js'
import {parseTownSeed,townVersion} from '../src/world/town.js'
import {key} from '../src/world/world-seed.js'
import assert from 'node:assert/strict'

const seed=parseTownSeed('#seed='+encodeURIComponent(process.argv[2]??'731'))
if(seed===null)throw RangeError('请输入 0 到 4294967295 之间的世界种子')
const {estateI:i,estateJ:j}=county(seed,0,0)
const site=survey(seed,i,j)
const [lot]=blockPlan(seed,i,j).lots
assert(lot?.estate&&lot.parcel!==undefined,`中心小区地块缺失：种子 ${seed}，(${i}, ${j})`)
const expected=key(lot.parcel,'wing/-1/0/0'),matches=[]
// Building ownership follows the building centre, which may be in another
// streaming cell of this parcel. Never take a house from an adjacent parcel.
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
assert.equal(site.family,building.family)
assert.equal(site.family,key(site.districtSeed,'estate'))
assert.equal(site.districtSeed,key(site.city.id,`district/${site.left}/${site.top}`))
const facade=key(building.seed,'facade:1'),floor=key(facade,'floor:1')
const home=householdKey(building.seed,1,1,0)
const curtain=componentKey(home,'curtain'),pattern=key(curtain,'property:pattern')
assert.equal(home,key(floor,'household:0'))
const profile=householdProfile(home)
const identity=estateIdentity(building.family),[tint,material]=houseFinish(building.family,building.seed)
const roofs=['平屋顶','红瓦坡屋顶','浅灰坡屋顶']
const materials={[M.plaster]:'灰泥',[M.brick]:'砖墙',[M.redbrick]:'红砖',[M.tile]:'瓷砖'}
const color='#'+tint.toString(16).padStart(6,'0')
console.log('生成器 v'+townVersion+'　'+site.city.name+'市 · '+site.name+'　小区地块 ('+i+', '+j+')')
console.log('首栋住宅位于格子 ('+col+', '+row+')　'+building.levels+' 层 · '+building.slots+' 开间')
console.log(identity.name+'　'+(roofs[identity.roof]??String(identity.roof))+'　'+(materials[material]??'材质 '+material)+' ('+color+'，材质 '+material+')')
console.log('正面二层第一扇窗　窗帘图案 '+profile.curtain)
const trace={世界:seed,城市:site.city.id,街区:site.districtSeed,小区:site.family,地块:lot.parcel,
  楼栋:building.seed,立面:facade,楼层:floor,住户:home,窗帘:curtain,图案:pattern}
for(const [n,[name,value]] of Object.entries(trace).entries())
  console.log(String(n+1).padStart(2,' '),name,String(value).padStart(10,' '))
