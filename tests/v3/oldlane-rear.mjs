// V3 style-3 upper rear sash stays on the inset upper mass, at every yaw.
import assert from 'node:assert/strict'
import {begin,finish,local,seeded,FX} from '../../src/world/geometry.js'
import {oldLaneHouse} from '../../src/world/districts/oldlane.js'
import {hamletCottageLayouts} from '../../src/world/v3/programs/civic.js'

function render(width,style,seed,yaw,options={}){
  begin({diagnostics:false})
  local(7,0,-12,yaw,()=>seeded(seed,()=>oldLaneHouse({width,style,...options})))
  return finish()
}
let panes=0
for(const width of [7,8.4,9.736,10.5])for(const seed of [0,42,731,1998])for(const yaw of [0,.73,Math.PI]){
  const plain=render(width,3,seed,yaw),explicit=render(width,3,seed,yaw,{v3RearAlign:false})
  assert.deepEqual(plain,explicit,'authored default changed')
  const aligned=render(width,3,seed,yaw,{v3RearAlign:true})
  for(const key of ['collision','levels','lights','clocks','contacts'])assert.deepEqual(aligned[key],plain[key],`${key} changed`)
  const [ct]=hamletCottageLayouts({w:14.8},{style:3,width,seed})
  const left=ct.offset-ct.upper/2,right=ct.offset+ct.upper/2,c=Math.cos(yaw),s=Math.sin(yaw)
  let n=0
  for(const {data} of aligned.meshes)for(let i=0;i<data.length;i+=16){
    if(data[i+12]!==FX.glass)continue
    const dx=data[i]-7,dz=data[i+2]+12,x=c*dx-s*dz,z=s*dx+c*dz
    if(Math.abs(z+2.784)<1e-4&&data[i+1]>ct.h+.5){
      assert.ok(x>=left-1e-4&&x<=right+1e-4,`rear pane outside upper wall at ${x}`)
      n++
    }
  }
  assert.equal(n,4,'expected the four glass vertices of the upper rear sash')
  panes++
}
for(const style of [0,1,2])assert.deepEqual(render(8.4,style,42,0),render(8.4,style,42,0,{v3RearAlign:true}),`style ${style} changed`)
console.log(`oldlane-rear passed ${panes} width/seed/yaw cases`)
