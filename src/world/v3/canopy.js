// Keep the V3 collector scoped to one geometry batch. The shared geometry
// module is a frozen input of the authored lighting bake.
import {at,begin as beginGeometry,finish as finishGeometry} from '../geometry.js'

let urbanCanopies=null
export function begin(options){
  beginGeometry(options)
  urbanCanopies=[]
}
export function finish(){
  const built=finishGeometry()
  built.urbanCanopies=urbanCanopies
  urbanCanopies=null
  return built
}

// The trunk origin includes the plot rotation and any raised planter.
// townFields uses the ecology width factor relative to tree height.
export function urbanCanopy(height,width){
  if(!urbanCanopies)return
  const [x,base,z]=at(0,0,0)
  urbanCanopies.push([x,base+height,z,width,base])
}
