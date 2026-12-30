import assert from 'node:assert/strict'
import {parseSceneEntry,applySceneEntry} from '../src/app/scene-entry.js'

for(const hash of ['', '#seed=731', '#dongfeng', '#stop=x&time=18:28',
  '#seed=731&stop=x&time=24:00', '#seed=731&stop=x&time=18:60',
  '#seed=731&stop=x&time=1:23', '#seed=731&stop=x&time=18:28&stop=y',
  '#seed=731&stop=x&time=18:28&gen=legacy', '#seed=1&dongfeng&stop=x&time=18:28',
  '#seed=4294967296&stop=x&time=18:28', '#seed=1&stop=%FF&time=18:28',
  '#seed=1&stop=&time=18:28', '#seed=1&stop=x&time=18:28&weather=0']){
  assert.equal(parseSceneEntry(hash),null,hash)
}
assert.deepEqual(parseSceneEntry('#dongfeng&stop=%E5%86%B0%E6%A3%8D%E8%BD%A6&time=18%3A28'),
  {seed:null,name:'冰棍车',hour:18+28/60})
assert.equal(parseSceneEntry('#seed=0&stop=x&time=00:00').hour,0)
assert.equal(parseSceneEntry('#seed=4294967295&stop=x&time=23:59').seed,4294967295)
const calls=[]
const context={seed:731,gen:'v3',landmarks:[['a'],['b']],
  walker:{go:i=>calls.push(['go',i]),update:()=>calls.push(['update'])},
  view:{camera:{},resetHistory:()=>calls.push(['history'])},
  state:{cycle:true,setHour:x=>calls.push(['hour',x]),changeWeather:x=>calls.push(['weather',x])}}
const hash='#seed=731&stop=b&time=18:28'
assert.equal(applySceneEntry(hash,context),true)
assert.deepEqual(calls.map(x=>x[0]),['go','update','history','hour','weather'])
assert.equal(context.state.cycle,false)
calls.length=0
context.state.cycle=true
context.landmarks.push(['b'])
assert.equal(applySceneEntry(hash,context),false)
assert.equal(applySceneEntry(hash,{...context,gen:'legacy'}),false)
assert.equal(applySceneEntry(hash,{...context,seed:42}),false)
assert.equal(context.state.cycle,true)
assert.deepEqual(calls,[])
console.log('scene-entry parser and atomic validation PASS')
