import assert from 'node:assert/strict'
import {world} from '../../src/world/v3/seed.js'
import {siteU} from '../../src/world/v3/sites.js'
import {geologyAt} from '../../src/world/v3/geology.js'
import {mountainRelief} from '../../src/world/v3/mountains.js'
import {valleyAxisV,gapSaddleU} from '../../src/world/v3/watershed.js'
import {settlementRank,nextCounty,passOpen} from '../../src/world/v3/settlements.js'

const SEEDS=[0,42,731,1998,2025,0xffffffff]
const ROWS=[-4,-3,-2,-1,0,1,2,3,4]
const LO=-100, HI=100

const totals={county:0,market:0,village:0,all:0}
let passOpenTotal=0, passTotal=0
const reliefSum={county:0,market:0,village:0}
const reliefCount={county:0,market:0,village:0}
const passReliefSum={open:0,closed:0}
const passReliefCount={open:0,closed:0}
let maxCountyGap=0, maxVillageRun=0, maxPassGap=0, minUnique4=Infinity
const signatures=[]

for(const seed of SEEDS){
  const root=world(seed)
  assert.equal(settlementRank(root,0,0),'county',`seed ${seed}: home county must be a full seat`)
  assert.equal(passOpen(root,0,0),true,`seed ${seed}: home south pass must be open`)
  assert.equal(passOpen(root,0,-1),true,`seed ${seed}: home north pass must be open`)
  assert.throws(()=>nextCounty(root,0,0,0),RangeError)

  for(const j of ROWS){
    const ranks=[], opens=[]
    let lastCounty=null, countyGap=0, villageRun=0, lastOpen=null, passGap=0
    for(let k=LO;k<=HI;k++){
      const rank=settlementRank(root,k,j)
      assert.ok(rank==='county'||rank==='market'||rank==='village')
      ranks.push(rank)
      totals[rank]++
      totals.all++
      if(rank==='county'){
        if(lastCounty!==null)countyGap=Math.max(countyGap,k-lastCounty)
        lastCounty=k
        villageRun=0
      }else if(rank==='village'){
        villageRun++
        maxVillageRun=Math.max(maxVillageRun,villageRun)
      }else{
        villageRun=0
      }

      const u=siteU(root,k,j)
      const v=valleyAxisV(root,j,u)+120
      const geo=geologyAt(root,u,v)
      const relief=mountainRelief(root,u,v,geo)
      reliefSum[rank]+=relief
      reliefCount[rank]++

      const open=passOpen(root,k,j)
      opens.push(open)
      passTotal++
      if(open){
        passOpenTotal++
        if(lastOpen!==null)passGap=Math.max(passGap,k-lastOpen)
        lastOpen=k
      }
      const pu=gapSaddleU(root,k,j)
      const pv=(valleyAxisV(root,j,pu)+valleyAxisV(root,j+1,pu))*0.5
      const pgeo=geologyAt(root,pu,pv)
      const prelief=mountainRelief(root,pu,pv,pgeo)
      const key=open?'open':'closed'
      passReliefSum[key]+=prelief
      passReliefCount[key]++
    }
    maxCountyGap=Math.max(maxCountyGap,countyGap)
    maxPassGap=Math.max(maxPassGap,passGap)

    // Every local 4-seat window keeps a county; no 4 vacant/village seats.
    for(let i=0;i+4<=ranks.length;i++){
      const window=ranks.slice(i,i+4)
      assert.ok(window.includes('county'),`seed ${seed} row ${j}: 4-window without county at ${LO+i}`)
      assert.ok(!window.every(r=>r==='village'),`seed ${seed} row ${j}: 4 consecutive villages at ${LO+i}`)
      assert.ok(!window.every(r=>r!=='county'),`seed ${seed} row ${j}: 4 vacant seats at ${LO+i}`)
    }
    // Pass rows keep at least one open gap every 4 k and never close 4 in a row.
    for(let i=0;i+4<=opens.length;i++){
      const window=opens.slice(i,i+4)
      assert.ok(window.some(Boolean),`seed ${seed} row ${j}: 4 closed passes at ${LO+i}`)
      assert.ok(!window.every(o=>!o),`seed ${seed} row ${j}: 4 open passes at ${LO+i}`)
    }

    // Actual proportions stay in broad intervals rather than fixed block fractions.
    const countyRatio=ranks.filter(r=>r==='county').length/ranks.length
    const marketRatio=ranks.filter(r=>r==='market').length/ranks.length
    const passRatio=opens.filter(Boolean).length/opens.length
    assert.ok(countyRatio>=0.38&&countyRatio<=0.52,`seed ${seed} row ${j}: county ratio ${countyRatio}`)
    assert.ok(marketRatio>=0.10&&marketRatio<=0.30,`seed ${seed} row ${j}: market ratio ${marketRatio}`)
    assert.ok(passRatio>=0.40&&passRatio<=0.60,`seed ${seed} row ${j}: pass ratio ${passRatio}`)

    // Sliding terrain winners produce varied local patterns, not periodic stripes.
    const patterns=new Map()
    for(let i=0;i+4<=ranks.length;i++){
      const key=ranks.slice(i,i+4).join('')
      patterns.set(key,(patterns.get(key)||0)+1)
    }
    minUnique4=Math.min(minUnique4,patterns.size)
    assert.ok(patterns.size>=30,`seed ${seed} row ${j}: only ${patterns.size} distinct 4-seat patterns`)
    assert.ok(Math.max(...patterns.values())<=Math.ceil((ranks.length-3)*0.2),
      `seed ${seed} row ${j}: a 4-seat pattern repeats too often`)
    const seq=ranks.map(r=>r[0]).join('')
    for(const period of [2,3,4,5]){
      let periodic=true
      for(let i=0;i+period<seq.length;i++)if(seq[i]!==seq[i+period]){periodic=false;break}
      assert.equal(periodic,false,`seed ${seed} row ${j}: periodic stripe of period ${period}`)
    }
    signatures.push(seq)

    // nextCounty is nearest, directional, bounded and excludes the current address.
    for(let k=-40;k<=40;k++){
      for(const dir of [-1,1]){
        const nk=nextCounty(root,k,j,dir)
        assert.ok(Number.isInteger(nk))
        assert.notEqual(nk,k)
        assert.equal(Math.sign(nk-k),dir)
        assert.equal(settlementRank(root,nk,j),'county')
        assert.ok(Math.abs(nk-k)<=4,`seed ${seed} row ${j} k=${k}: nextCounty distance ${Math.abs(nk-k)}`)
        for(let x=k+dir;x!==nk;x+=dir){
          assert.notEqual(settlementRank(root,x,j),'county',`seed ${seed} row ${j}: skipped a nearer county`)
        }
      }
    }
  }
}

const countyRatio=totals.county/totals.all
const marketRatio=totals.market/totals.all
const villageRatio=totals.village/totals.all
const passRatio=passOpenTotal/passTotal
assert.ok(countyRatio>=0.40&&countyRatio<=0.50,`aggregate county ratio ${countyRatio}`)
assert.ok(marketRatio>=0.15&&marketRatio<=0.25,`aggregate market ratio ${marketRatio}`)
assert.ok(villageRatio>=0.28&&villageRatio<=0.42,`aggregate village ratio ${villageRatio}`)
assert.ok(passRatio>=0.42&&passRatio<=0.58,`aggregate pass ratio ${passRatio}`)
assert.ok(maxCountyGap<=4,`county gap ${maxCountyGap}`)
assert.ok(maxPassGap<=4,`pass gap ${maxPassGap}`)
assert.ok(maxVillageRun<=3,`village run ${maxVillageRun}`)
assert.ok(minUnique4>=30,`min unique 4-patterns ${minUnique4}`)
assert.equal(new Set(signatures).size,signatures.length,'rows/seeds must not repeat a settlement signature')

const mean=(sum,count)=>sum/count
assert.ok(mean(reliefSum.county,reliefCount.county)<mean(reliefSum.village,reliefCount.village)-10,
  'counties must prefer lower raw relief than villages')
assert.ok(mean(passReliefSum.open,passReliefCount.open)<mean(passReliefSum.closed,passReliefCount.closed)-10,
  'open passes must prefer lower saddle relief than closed passes')

console.log(
  `v3 settlements PASS: county ${(countyRatio*100).toFixed(1)}% market ${(marketRatio*100).toFixed(1)}% `+
  `village ${(villageRatio*100).toFixed(1)}% pass ${(passRatio*100).toFixed(1)}% `+
  `gaps<=${maxCountyGap}/${maxPassGap} villageRun<=${maxVillageRun} min4=${minUnique4}`)
