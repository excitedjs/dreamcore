// Headwater and receiving-pool properties shared by erosion and hydrology.
import {child,unit} from './seed.js'
import {geoClimateNode} from './geology.js'

export function basinNode(root,k,j){
  return child(geoClimateNode(root,k,j),'basin',k,j)
}

export function lakeWidth(root,k,j){
  const pool=unit(basinNode(root,k,j),'pool',0)
  return k===0&&j===0?24+pool*11:pool<.48?0:8+26*(pool-.48)/.52
}
