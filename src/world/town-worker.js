import {WindowBuilder} from './window.js'

let builder
self.onmessage=({data:{seed,a,b,resident}})=>{
  try{
    if(!builder||builder.seed!==seed)builder=new WindowBuilder(seed)
    const {message,transfers}=builder.build(a,b,resident)
    self.postMessage(message,transfers)
  }catch(error){
    self.postMessage({error:error.stack||error.message})
  }
}
