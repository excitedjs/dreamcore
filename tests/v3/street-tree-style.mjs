import assert from 'node:assert/strict'
import {world,child} from '../../src/world/v3/seed.js'
import {streetTreeStyle} from '../../src/world/v3/street-tree-style.js'

const root=world(731),street=child(root,'streetlife',0)
const parcel=(character,su=0)=>({su,sv:0,composition:{character}})
for(const character of ['residential','civic','workUnit','riverside','oldStreet']){
  const nearby=[parcel(character)]
  const styles=[0,12,24,36,48,60].map((station,i)=>
    streetTreeStyle(street,child(street,'tree',i),0,1,station,1,'trunk/ew/0',nearby))
  assert.equal(new Set(styles.map(s=>s.species)).size,1,`${character}: avenue species should be coherent`)
  assert.ok(styles.every(s=>s.height>=8&&s.height<=9.3))
  const repeated=streetTreeStyle(street,child(street,'tree',0),0,1,0,1,'trunk/ew/0',nearby)
  assert.deepEqual(repeated,styles[0])
  const wireSide=streetTreeStyle(street,child(street,'tree',0),0,1,0,-1,'trunk/ew/0',nearby,7.5)
  assert.equal(wireSide.height,7.5,'power-line side must retain crown clearance')
}
assert.notDeepEqual(
  streetTreeStyle(street,child(street,'tree',0),0,1,0,1,'trunk/ew/0',[parcel('civic')]),
  streetTreeStyle(street,child(street,'tree',0),0,1,0,1,'trunk/ew/0',[parcel('residential')]),
  'land use should influence avenue character')
console.log('Street tree style: coherent groups, land use, deterministic height and cable-side bound passed')
