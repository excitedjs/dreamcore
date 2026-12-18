import {WindowBuilder} from './window.js'
import {V3WindowBuilder} from './v3/compile.js'

let builder
self.onmessage=({data:{kind='build',requestId,seed,gen=null,a,b,resident,needRays=true}})=>{
  try{
    const mode=gen==='v3'?'v3':null
    if(!builder||builder.seed!==seed||(builder.gen??null)!==mode){
      builder=mode==='v3'?new V3WindowBuilder(seed):new WindowBuilder(seed)
    }
    const {message,transfers}=kind==='rays'?builder.buildRays(a,b):builder.build(a,b,resident,{needRays})
    message.requestId=requestId
    self.postMessage(message,transfers)
  }catch(error){
    const detail=error instanceof Error?(error.stack||error.message):String(error)
    self.postMessage({requestId,error:detail||'街区生成失败'})
  }
}
