import {rasterizeSupport} from './support.js'

// Exact support is authoritative. Preserve the legacy diagnostic raster and
// its alias, but create it only on the first explicit compatibility read.
export function installLazySupport(tile){
  const support=tile.support
  if(!support||Object.hasOwn(support,'heights'))return
  const read=()=>{
    const heights=rasterizeSupport(support)
    const descriptor={value:heights,writable:true,configurable:true,enumerable:true}
    Object.defineProperty(support,'heights',descriptor)
    Object.defineProperty(tile,'heights',descriptor)
    return heights
  }
  Object.defineProperty(support,'heights',{get:read,configurable:true,enumerable:true})
  Object.defineProperty(tile,'heights',{get:read,configurable:true,enumerable:true})
}
