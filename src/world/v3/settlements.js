// L05 settlement hierarchy and pass openings. Scores use seed, site, geology and
// watershed survey positions only; no road or downstream town modules are involved.
import {unit} from './seed.js'
import {siteU} from './sites.js'
import {geologyAt} from './geology.js'
import {mountainRelief} from './mountains.js'
import {valleyAxisV,gapSaddleU} from './watershed.js'

const SETTLE_WINDOW=4
const EXTRA_WINDOW=3
const EXTRA_GATE=0.45
const MARKET_WINDOW=4
const MARKET_GATE=0.43
const PASS_WINDOW=3
const CACHE_LIMIT=8192
const SETTLE_NOISE=120
const PASS_NOISE=90

const settleScores=new Map()
const passScores=new Map()
const countyState=new Map()
const rankState=new Map()
const passState=new Map()

function memo(map,key,limit,fn){
  const hit=map.get(key)
  if(hit!==undefined){map.delete(key);map.set(key,hit);return hit}
  const value=fn()
  if(map.size>=limit)map.delete(map.keys().next().value)
  map.set(key,value)
  return value
}

function settleScore(root,k,j){
  const key=`${root.id}/${k}/${j}`
  return memo(settleScores,key,CACHE_LIMIT,()=>{
    const u=siteU(root,k,j)
    const v=valleyAxisV(root,j,u)+120
    const geo=geologyAt(root,u,v)
    const relief=mountainRelief(root,u,v,geo)
    const base=-0.75*relief+10*geo.agSuit+3*geo.moisture+2*geo.rainfall
      -6*geo.hardness-0.08*geo.rangeAmp
    const noise=SETTLE_NOISE*(unit(root,'settleNoise',k,j)-0.5)
    // Keep the home county a guaranteed full seat without adding a special block.
    return base+noise+(k===0&&j===0?1e6:0)
  })
}

function windowWinner(root,j,start,len,score){
  let bestK=start, best=score(root,start,j)
  for(let k=start+1;k<start+len;k++){
    const value=score(root,k,j)
    if(value>best||(value===best&&k<bestK)){best=value;bestK=k}
  }
  return bestK
}

function winsAnyWindow(root,k,j,len,score){
  for(let start=k-len+1;start<=k;start++){
    if(windowWinner(root,j,start,len,score)===k)return true
  }
  return false
}

function isCounty(root,k,j){
  const key=`${root.id}/${k}/${j}`
  return memo(countyState,key,CACHE_LIMIT,()=>{
    if(winsAnyWindow(root,k,j,SETTLE_WINDOW,settleScore))return true
    if(unit(root,'settleExtra',k,j)>=EXTRA_GATE)return false
    return winsAnyWindow(root,k,j,EXTRA_WINDOW,settleScore)
  })
}

function isMarket(root,k,j){
  if(unit(root,'marketGate',k,j)>=MARKET_GATE)return false
  for(let start=k-MARKET_WINDOW+1;start<=k;start++){
    let bestK, best=-Infinity
    for(let x=start;x<start+MARKET_WINDOW;x++){
      if(isCounty(root,x,j))continue
      const value=settleScore(root,x,j)
      if(value>best||(value===best&&x<bestK)){best=value;bestK=x}
    }
    if(bestK===k)return true
  }
  return false
}

export function settlementRank(root,k,j){
  const key=`${root.id}/${k}/${j}`
  const hit=rankState.get(key)
  if(hit!==undefined){rankState.delete(key);rankState.set(key,hit);return hit}
  const rank=isCounty(root,k,j)?'county':isMarket(root,k,j)?'market':'village'
  if(rankState.size>=CACHE_LIMIT)rankState.delete(rankState.keys().next().value)
  rankState.set(key,rank)
  return rank
}

export function nextCounty(root,k,j,dir){
  if(dir!==1&&dir!==-1)throw new RangeError(`Direction must be +1 or -1: ${String(dir)}`)
  for(let d=1;d<=5;d++){
    const kk=k+d*dir
    if(settlementRank(root,kk,j)==='county')return kk
  }
  throw new Error(`No county within bounded reach of (${k},${j}) direction ${dir}`)
}

function passScore(root,k,j){
  const key=`${root.id}/${k}/${j}`
  return memo(passScores,key,CACHE_LIMIT,()=>{
    const u=gapSaddleU(root,k,j)
    const v=(valleyAxisV(root,j,u)+valleyAxisV(root,j+1,u))*0.5
    const geo=geologyAt(root,u,v)
    const relief=mountainRelief(root,u,v,geo)
    const base=-relief-7*geo.hardness-0.10*geo.rangeAmp+2*geo.moisture
    const noise=PASS_NOISE*(unit(root,'passNoise',k,j)-0.5)
    // Both home gaps stay open without forcing neighbouring gaps.
    return base+noise+(k===0&&(j===0||j===-1)?1e6:0)
  })
}

export function passOpen(root,k,j){
  const key=`${root.id}/${k}/${j}`
  return memo(passState,key,CACHE_LIMIT,()=>winsAnyWindow(root,k,j,PASS_WINDOW,passScore))
}
