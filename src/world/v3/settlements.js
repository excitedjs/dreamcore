// Inter-valley links compete on geology, the two approaches and expected
// earthworks. Settlement rank is upstream of both routing and this choice.
import {unit} from './seed.js'
import {geologyAt} from './geology.js'
import {mountainRelief} from './mountains.js'
import {heightAt} from './terrain.js'
import {valleyAxisV,gapSaddleU,departureU} from './watershed.js'
import {estimatedPassCut} from './pass.js'
import {memo,windowWinner} from './settlement-rank.js'
export {settlementRank,nextCounty} from './settlement-rank.js'

const PASS_WINDOW=3
const CACHE_LIMIT=8192
const PASS_NOISE=90
const passScores=new Map(), winners=new Map(), passState=new Map(), surveys=new Map()

function passScore(root,k,j){
  const key=`${root.id}/${k}/${j}`
  return memo(passScores,key,CACHE_LIMIT,()=>{
    const u=gapSaddleU(root,k,j)
    const v=(valleyAxisV(root,j,u)+valleyAxisV(root,j+1,u))*0.5
    const geo=geologyAt(root,u,v)
    const relief=mountainRelief(root,u,v,geo)
    const from=departureU(root,k,j)
    const low=valleyAxisV(root,j,from), high=valleyAxisV(root,j+1,u)
    // Inspect the ungraded divide and both approaches. Permanent rock
    // shoulders are much more expensive than a detour to another crossing.
    let ridge=0
    for(let i=3;i<=13;i++){
      const t=i/16
      const x=from+(u-from)*t
      ridge=Math.max(ridge,heightAt(root,x,low+(high-low)*t).bedY)
    }
    const base=-relief-7*geo.hardness-0.10*geo.rangeAmp+2*geo.moisture
    const noise=PASS_NOISE*(unit(root,'passNoise',k,j)-0.5)
    return {base:base+noise,score:base+noise-18*Math.max(0,ridge-11),ridge}
  })
}

// A straight transect is sufficient for easy crossings. Where the likely
// winner meets high ground, compare the actual fits of the three candidates
// over the grade-limited approaches. Preserve exact through junctions.
function crossing(root,j,start){
  if(start<=0&&start+PASS_WINDOW>0&&(j===0||j===-1))return 0
  const winner=windowWinner(root,j,start,PASS_WINDOW,(r,k,row)=>passScore(r,k,row).score)
  if(passScore(root,winner,j).ridge<12)return winner
  return windowWinner(root,j,start,PASS_WINDOW,surveyedScore)
}

function surveyedScore(root,k,j){
  return memo(surveys,root.id+'/'+k+'/'+j,CACHE_LIMIT,()=>{
    const peak=estimatedPassCut(root,k,j)
    return passScore(root,k,j).base-60*Math.max(0,peak-3)
  })
}

export function passOpen(root,k,j){
  const key=root.id+'/'+k+'/'+j
  return memo(passState,key,CACHE_LIMIT,()=>{
    for(let start=k-PASS_WINDOW+1;start<=k;start++){
      const best=memo(winners,root.id+'/'+start+'/'+j,CACHE_LIMIT,()=>crossing(root,j,start))
      if(best===k)return true
    }
    return false
  })
}
