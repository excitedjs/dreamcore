import {WindowBuilder} from './window.js'

let builder
self.onmessage=({data:{kind='build',requestId,seed,a,b,resident,needRays=true}})=>{
  try{
    if(!builder||builder.seed!==seed)builder=new WindowBuilder(seed)
    const {message,transfers}=kind==='rays'?builder.buildRays(a,b):builder.build(a,b,resident,{needRays})
    message.requestId=requestId
    self.postMessage(message,transfers)
  }catch(error){
    const detail=error instanceof Error?(error.stack||error.message):String(error)
    self.postMessage({requestId,error:detail||'街区生成失败'})
  }
}
