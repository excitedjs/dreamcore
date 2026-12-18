// 15-level typed semantic seed tree built strictly on top of world-seed.js::key.
// Every node carries two independent 32-bit unsigned words (a, b) and a canonical ASCII structural address.
import {key} from '../world-seed.js'
import {ALGO_ID} from './limits.js'

const ROLE_RE=/^[A-Za-z][A-Za-z0-9_.-]*$/

export function atom(v){
  if(typeof v==='string'&&ROLE_RE.test(v))return 's'+v.length+':'+v
  if(typeof v==='bigint')return 'i'+(v===0n?'0':v.toString())+','
  if(typeof v==='number'&&Number.isSafeInteger(v))return 'i'+(Object.is(v,-0)?'0':String(v))+','
  throw new RangeError(`Non-canonical v3 address atom: ${String(v)}`)
}

export function world(seed){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)
    throw new RangeError(`Invalid world seed: ${seed}`)
  const s=seed>>>0
  return Object.freeze({
    id:`${ALGO_ID}/${s}`,
    a:key(s,`${ALGO_ID}/A`),
    b:key(s,`${ALGO_ID}/B`),
  })
}

export function child(parent,role,...ids){
  if(!parent||typeof parent.id!=='string'||!Number.isInteger(parent.a)||!Number.isInteger(parent.b))
    throw new TypeError('Invalid parent seed node')
  if(typeof role!=='string'||!ROLE_RE.test(role))
    throw new RangeError(`Invalid v3 seed role: ${String(role)}`)
  const token=[role,...ids].map(atom).join('')
  return Object.freeze({
    id:parent.id+'/'+token,
    a:key(parent.a,'a/'+token),
    b:key(parent.b,'b/'+token),
  })
}

export function bits(node,role,...ids){
  if(!node||typeof node.id!=='string'||!Number.isInteger(node.a)||!Number.isInteger(node.b))
    throw new TypeError('Invalid parent seed node')
  if(typeof role!=='string'||!ROLE_RE.test(role))
    throw new RangeError(`Invalid v3 seed role: ${String(role)}`)
  let token='s'+role.length+':'+role
  for(let k=0;k<ids.length;k++){
    const v=ids[k]
    if(typeof v==='number'&&Number.isSafeInteger(v)){
      token+='i'+(v===0?'0':String(v))+','
    }else{
      token+=atom(v)
    }
  }
  const a=key(node.a,'a/'+token)
  const b=key(node.b,'b/'+token)
  return key(a,'draw/'+b)
}

export function unit(node,role,...ids){
  return bits(node,role,...ids)/4294967296
}

export function range(node,lo,hi,role,...ids){
  return lo+(hi-lo)*unit(node,role,...ids)
}

export function pick(node,list,role,...ids){
  if(!list.length)throw new RangeError('Empty pick list')
  return list[Math.floor(unit(node,role,...ids)*list.length)]
}

// Weighted deterministic pick by permanent variant ID (weight sum in 1..2^20).
export function weightedPick(node,entries,role,...ids){
  const sorted=[...entries].sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0)
  let total=0
  for(const e of sorted){
    if(!Number.isInteger(e.weight)||e.weight<0)throw new RangeError(`Invalid weight for ${e.id}`)
    total+=e.weight
  }
  if(total<1||total>1048576)throw new RangeError(`Weight sum out of range: ${total}`)
  const target=Math.floor(unit(node,role,...ids)*total)
  let acc=0
  for(const e of sorted){
    acc+=e.weight
    if(acc>target)return e
  }
  return sorted[sorted.length-1]
}

// Canonical twin-owned edge key (sorted structural tuples, independent of query order).
export function linkNode(root,tupleA,tupleB){
  const enc=t=>'t'+t.length+':'+t.map(atom).join('')
  const ea=enc(tupleA), eb=enc(tupleB)
  const [lo,hi]=ea<=eb?[tupleA,tupleB]:[tupleB,tupleA]
  return child(root,'link',lo.length,...lo,hi.length,...hi)
}
