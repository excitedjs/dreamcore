// An optional scene link must be complete and unambiguous. The world parser
// remains authoritative; invalid links leave the normal startup untouched.
export function parseSceneEntry(hash){
  if(!hash.startsWith('#')||/%(?![0-9a-f]{2})/i.test(hash))return null
  try{decodeURIComponent(hash.slice(1).replace(/\+/g,' '))}catch{return null}
  const fields=new URLSearchParams(hash.slice(1)),keys=[...fields.keys()]
  if(keys.length!==3||new Set(keys).size!==3||!fields.has('stop')||!fields.has('time'))return null
  const seeded=fields.has('seed'),dongfeng=fields.has('dongfeng')
  if(seeded===dongfeng||dongfeng&&fields.get('dongfeng')!=='')return null
  const seed=fields.get('seed')
  if(seeded&&(!/^\d{1,10}$/.test(seed)||Number(seed)>0xffffffff))return null
  const name=fields.get('stop'),time=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(fields.get('time'))
  if(!name||!time)return null
  return {seed:seeded?Number(seed):null,name,hour:Number(time[1])+Number(time[2])/60}
}

// This uses the exact initial map stops, the same Walker.go as map navigation,
// and the same paused time and gradual clear-weather settings as the controls.
export function applySceneEntry(hash,{seed,gen,landmarks,walker,view,state}){
  const entry=parseSceneEntry(hash)
  if(!entry||seed!==entry.seed||gen==='legacy')return false
  const matching=[]
  landmarks.forEach((stop,i)=>{if(stop[0]===entry.name)matching.push(i)})
  if(matching.length!==1)return false
  walker.go(matching[0])
  walker.update(0,view.camera)
  view.resetHistory()
  state.cycle=false
  state.setHour(entry.hour+.0000001)
  state.changeWeather(0)
  return true
}
