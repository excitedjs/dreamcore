import assert from 'node:assert/strict'
import {begin,finish,stride,M} from '../src/world/geometry.js'
import {streetUtilities} from '../src/world/districts/street-utilities.js'
import {Walker} from '../src/simulation/navigation.js'

// Both halves of the gate belong to one asset, so the cross-asset
// intersection test cannot catch a rail disappearing into its own post.
begin()
streetUtilities()
const world=finish(),walker=new Walker(world)
const gateZ=37.93,epsilon=.00001
for(const side of [-1,1]){
  const leaves=world.collision.filter(([x,,z,w,,,c])=>
    side*x>2.5&&side*x<4&&Math.abs(z-gateZ)<4&&w>1&&Math.abs(c)<.5)
  assert.equal(leaves.length,1)
  const [x,y,z,w,h,d,c,s]=leaves[0]
  const supports=world.collision.filter(([px,,pz])=>Math.abs(px-side*3.31)<.01&&Math.abs(pz-gateZ)<.01)
  assert(supports.length>=2,'Missing post or cap')
  const front=Math.max(...supports.map(p=>p[2]+p[5]))
  assert(z-Math.abs(s)*w-Math.abs(c)*d>front+.08,'Leaf collider clips the pillar')
  assert(side*x-Math.abs(c)*w-Math.abs(s)*d>2.94,'Leaf obstructs the passage')

  let pickets=0,plate=0
  for(const {data} of world.meshes)for(let i=0;i<data.length;i+=stride){
    const a=data[i],b=data[i+1],f=data[i+2],mat=data[i+11]
    if(side*a<2.5||side*a>4||Math.abs(f-gateZ)>4||b>1.7)continue
    // Only hinge straps and their bolts can touch the masonry.
    if(mat===M.iron){
      if(Math.abs(b-.471)<.121||Math.abs(b-1.396)<.121)continue
      pickets++
    }else if(mat===M.paint)plate++
    else continue
    assert(f>front+.08,'Moving ironwork cuts through a gatepost')
    const dx=a-x,dz=f-z
    assert(Math.abs(dx*c-dz*s)<=w+epsilon&&Math.abs(dx*s+dz*c)<=d+epsilon&&
      Math.abs(b-y)<=h+epsilon,'Visible gate outside its collision box')
  }
  assert(pickets&&plate)
  for(let dz=-1;dz<=4;dz+=.1){
    const [px,,pz]=walker.resolve(side*2.65,gateZ+dz,0)
    assert(Math.hypot(px-side*2.65,pz-gateZ-dz)<epsilon,'Entrance too narrow')
  }
}
console.log('Both south gate leaves clear the pillars and match their collisions')
