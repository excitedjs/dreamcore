import {WindowBuilder} from './window.js'
import {V3WindowBuilder} from './v3/compile.js'
import {buildHorizon,horizonAnchor} from './v3/horizon.js'

let builder, needsReset=true
self.onmessage=({data:{kind='build',requestId,seed,gen=null,a,b,resident,horizon,needRays=true,exactSupportOnly=false}})=>{
  try{
    const mode=gen==='v3'?'v3':null
    const switched=!builder||builder.seed!==seed||(builder.gen??null)!==mode
    if(switched){
      builder=mode==='v3'?new V3WindowBuilder(seed):new WindowBuilder(seed)
      needsReset=true
    }
    // Preserve resident-key invalidation across any intervening rays-only request until the first full build settles!
    const isRays=kind==='rays'
    const activeResident=needsReset?[]:resident
    const {message,transfers}=isRays?builder.buildRays(a,b):builder.build(a,b,activeResident,{needRays,exactSupportOnly})
    if(mode&&!isRays){
      // A speculative window can be discarded. Compare with the packet
      // actually displayed, never with the last request sent to the worker.
      const anchor=horizonAnchor(a,b)
      if(needsReset||horizon?.x!==anchor.x||horizon?.z!==anchor.z){
        message.horizon=buildHorizon(builder.survey,a,b)
        for(const field of Object.values(message.horizon))
          if(ArrayBuffer.isView(field))transfers.push(field.buffer)
      }
    }
    if(!isRays)needsReset=false
    message.requestId=requestId
    self.postMessage(message,transfers)
  }catch(error){
    const detail=error instanceof Error?(error.stack||error.message):String(error)
    self.postMessage({requestId,error:detail||'街区生成失败'})
  }
}
