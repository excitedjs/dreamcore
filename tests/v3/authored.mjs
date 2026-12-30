// Phase 1 Exit Gate 1: Hard-freeze guard for authored Dongfeng & baked assets.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {makeWorld} from '../../src/world/create-world.js'
import {Walker} from '../../src/simulation/navigation.js'
import {world} from '../../src/world/v3/seed.js'
import {baseAt} from '../../src/world/v3/terrain.js'
import {compileFixtureTile} from '../../src/world/v3/fixture.js'

// Pristine 5cf215d input: d29f22fea269518cf9e7de8632ceec24706bd3bcbe84a340f433432164090842. Corridor door/attachment correction requires a full rebake.
const EXPECTED_INPUT_HASH='62a7a0691e6b8d5aa447fd4ede8fd7de7b77e758b8f91f95b5d3e0e50f411008'

// 1. Verify bake input hash & all 4 baked output SHA-256 hashes match assets/lighting.json.
const inputHash=execFileSync(process.execPath,['tools/bake/ensure.mjs','--input-hash'],{encoding:'utf8'}).trim()
assert.equal(inputHash,EXPECTED_INPUT_HASH,'Frozen bake input hash changed!')

const sidecar=JSON.parse(fs.readFileSync('assets/lighting.json','utf8'))
assert.equal(sidecar.input,EXPECTED_INPUT_HASH,'assets/lighting.json input hash mismatch')
const expectedOutputs=['assets/contact.webp','assets/corners.gz','assets/irradiance.gz','assets/sunbounce.gz']
assert.deepEqual(Object.keys(sidecar.outputs||{}).sort(),expectedOutputs.sort(),'Lighting output names must exactly match the four baked assets')
for(const [relPath,expectedSha] of Object.entries(sidecar.outputs||{})){
  const buf=fs.readFileSync(relPath)
  const sha=createHash('sha256').update(buf).digest('hex')
  assert.equal(sha,expectedSha,`Frozen baked asset changed: ${relPath}`)
}

// 2. Snapshot authored makeWorld() before and after interleaved v3 evaluations.
function authoredDigest(){
  const w=makeWorld()
  const h=createHash('sha256')
  h.update(JSON.stringify([w.collision,w.levels,w.lights,w.contacts,w.clocks,w.meshes.length]))
  for(const m of w.meshes){
    h.update(Buffer.from(m.data.buffer,m.data.byteOffset,m.data.byteLength))
    h.update(Buffer.from(m.index.buffer,m.index.byteOffset,m.index.byteLength))
  }
  const wk=new Walker(w)
  const samples=[]
  for(let x=-40;x<=40;x+=10)for(let z=-40;z<=40;z+=10)samples.push(wk.floor(x,z,Infinity))
  h.update(JSON.stringify(samples))
  return h.digest('hex')
}

const before=authoredDigest()
// Exercise v3 terrain AND actual full/proxy geometry emissions across edge-case seeds.
for(const s of [0,731,0xffffffff]){
  const r=world(s)
  for(const [u,v] of [[0,0],[-512,384],[1152,-720]]){
    const b=baseAt(r,u,v)
    assert(Number.isFinite(b.bedY)&&Number.isFinite(b.stageY))
  }
}
compileFixtureTile(0,0,false,731)
compileFixtureTile(1,1,true,731)
const after=authoredDigest()
assert.equal(after,before,'Interleaved v3 evaluation mutated authored makeWorld() output!')

// 3. Reject invalid v3 seeds cleanly.
for(const bad of [-1,0x100000000,1.5,NaN,'731',null,undefined]){
  assert.throws(()=>world(bad),RangeError,`Expected RangeError for seed ${String(bad)}`)
}
console.log('v3 Phase 1 Gate 1 (authored freeze & bake guard) passed')
