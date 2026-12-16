import {key,stream} from './world-seed.js'
import {seeded} from './geometry.js'

// Address each decision by its role, not by the number of previous draws.
export function householdKey(building,facade,floor,household){
  return key(key(key(building,`facade:${facade}`),`floor:${floor}`),`household:${household}`)
}
export const componentKey=(household,component)=>key(household,`component:${component}`)
export const property=(component,name)=>stream(key(component,`property:${name}`))
export function component(seed,name,fn){
  return seed===undefined||seed===null?fn():seeded(componentKey(seed,name),fn)
}
export function householdProfile(seed){
  const curtain=componentKey(seed,'curtain'),guard=componentKey(seed,'guard'),ac=componentKey(seed,'ac')
  return {seed,curtain:Math.floor(property(curtain,'pattern')(0,9)),
    drape:Math.floor(property(curtain,'drape')(0,3)),
    fabric:property(curtain,'fabric').pick([0xc3b49d,0xa9b4a8,0xb8a599,0xd1c7b1]),
    guarded:property(guard,'presence')()<.58,guard:Math.floor(property(guard,'style')(0,3)),
    acColor:property(ac,'color').pick([0xcac9b9,0xb8bcb1,0xd7d2c0,0xaab6b1]),
    acType:Math.floor(property(ac,'style')(0,2))}
}
