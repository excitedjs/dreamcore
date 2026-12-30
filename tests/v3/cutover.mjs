// Phase 4 Exit Gate: Default v3 Cutover (Schema 5), Explicit Legacy Rollback Isolation,
// Authored Dongfeng Freeze, Multi-Seed End-to-End Landmark Traversal & Cross-Generator Determinism!
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {townVersion,parseTownSeed,parseTownGen} from '../../src/world/town.js'
import {makeWorld} from '../../src/world/create-world.js'
import {WindowBuilder} from '../../src/world/window.js'
import {V3WindowBuilder} from '../../src/world/v3/compile.js'
import {createSupportSampler} from '../../src/world/v3/support.js'
import {v3AtlasFrame,v3FacilityStops} from '../../src/app/atlas.js'
import {Walker} from '../../src/simulation/navigation.js'

// 1. Schema 5 routing contract:
assert.equal(townVersion,5,'Phase 4 cutover must bump townVersion to 5')
assert.equal(parseTownGen(''),null)
assert.equal(parseTownGen('#'),null)
assert.equal(parseTownGen('#dongfeng'),null)
assert.equal(parseTownGen('#seed=-1'),null)
assert.equal(parseTownGen('#seed=731'),'v3','Default #seed=<N> must select v3')
assert.equal(parseTownGen('#seed=0'),'v3','Default #seed=0 must select v3')
assert.equal(parseTownGen('#seed=4294967295'),'v3','Default max uint32 seed must select v3')
assert.equal(parseTownGen('#seed=731&gen=v3'),'v3','Explicit gen=v3 must select v3')
assert.equal(parseTownGen('#seed=731&gen=legacy'),'legacy','Explicit gen=legacy must select legacy rollback')
assert.equal(parseTownSeed('#seed=731&gen=legacy'),731)

// 2. Authored Dongfeng bake hash & mesh digest strictly frozen across interleaved v3 + legacy window builds!
// Pristine 5cf215d input: d29f22fea269518cf9e7de8632ceec24706bd3bcbe84a340f433432164090842. Corridor door/attachment correction requires a full rebake.
const EXPECTED_INPUT_HASH='62a7a0691e6b8d5aa447fd4ede8fd7de7b77e758b8f91f95b5d3e0e50f411008'
const bakeHash=execFileSync(process.execPath,['tools/bake/ensure.mjs','--input-hash'],{encoding:'utf8'}).trim()
assert.equal(bakeHash,EXPECTED_INPUT_HASH,'Frozen bake input hash changed after Phase 4 cutover!')

const digestAuthored=()=>{
  const w=makeWorld(), h=createHash('sha256')
  h.update(JSON.stringify([w.collision.length,w.levels.length,w.lights.length,w.meshes.length]))
  for(const m of w.meshes){
    h.update(Buffer.from(m.data.buffer,m.data.byteOffset,m.data.byteLength))
    h.update(Buffer.from(m.index.buffer,m.index.byteOffset,m.index.byteLength))
  }
  return h.digest('hex')
}
const authoredBefore=digestAuthored()

// 3. Multi-seed v3 default cutover verification: all 6 hero seeds load cleanly, 144 blocks, valid v3 tag,
//    all landmarks supported & unobstructed, zero cross-contamination with legacy WindowBuilder!
const SEEDS=[0,42,731,1998,2025,5435]
let totalLandmarks=0
for(const seed of SEEDS){
  const wb=new V3WindowBuilder(seed)
  const msg=wb.build(0,0,[],{needRays:false}).message
  assert.equal(msg.gen,'v3',`Seed ${seed} message must carry gen='v3'`)
  assert.equal(msg.blocks.length,144,`Seed ${seed} must emit 144 window blocks`)
  assert.ok(msg.landmarks.length>=5,`Seed ${seed} expected >=5 landmarks, got ${msg.landmarks.length}`)
  assert.match(msg.landmarks[0][0],/十字街$/)
  assert.ok(msg.landmarks.some(([name])=>name.endsWith('新村院里')),`Seed ${seed} missing a courtyard walk`)
  const surfs=msg.blocks.filter(b=>b.tile?.support).map(b=>createSupportSampler(b.tile.support,b.x,b.z))
  const wk=new Walker({...msg,surfaces:surfs})
  for(let i=0;i<msg.landmarks.length;i++){
    wk.go(i)
    assert.ok(Number.isFinite(wk.floorY),`Seed ${seed} landmark ${i} floorY not finite`)
    const [rx,ry,rz]=wk.resolve(wk.x,wk.z,wk.floorY)
    assert.ok(Number.isFinite(ry)&&Math.hypot(rx-wk.x,rz-wk.z)<0.01,`Seed ${seed} landmark ${i} obstructed: push=${Math.hypot(rx-wk.x,rz-wk.z)}`)
    totalLandmarks++
  }
}

// Interleave legacy WindowBuilder(731) and verify zero mutation to authored Dongfeng or v3!
const leg731=new WindowBuilder(731).build(0,0,[],{needRays:false}).message
assert.equal(leg731.gen,undefined,'Legacy WindowBuilder must stay untagged')
assert.equal(leg731.blocks.length,144)
const authoredAfter=digestAuthored()
assert.equal(authoredAfter,authoredBefore,'Authored Dongfeng mutated after interleaved v3 + legacy cutover builds!')

// 4. Worker cache invalidation across generator switches (v3 -> legacy -> v3) on the SAME worker instance!
{
  const posted=[]
  const prevSelf=globalThis.self
  globalThis.self={postMessage(msg){posted.push(msg)}}
  try{
    await import('../../src/world/town-worker.js')
    const dispatch=data=>globalThis.self.onmessage({data})
    dispatch({kind:'build',requestId:1,seed:731,gen:'v3',a:0,b:0,resident:[],needRays:false})
    const mV3=posted.pop()
    assert.equal(mV3.gen,'v3')
    assert.equal(mV3.blocks.filter(b=>!b.tile).length,0,'Initial v3 build must emit all 144 tiles')
    const keys=mV3.blocks.map(b=>b.key)
    // Switch the SAME worker from v3 -> legacy forwarding all 144 v3 resident keys: MUST invalidate ALL 144!
    dispatch({kind:'build',requestId:2,seed:731,gen:null,a:0,b:0,resident:keys,needRays:false})
    const mLeg=posted.pop()
    assert.equal(mLeg.gen,undefined)
    assert.equal(mLeg.blocks.filter(b=>!b.tile).length,0,'Switching v3 -> legacy leaked stale resident keys!')
    // Switch back legacy -> v3 with an intervening rays-only request, then build forwarding all 144 legacy keys: MUST invalidate ALL 144!
    dispatch({kind:'rays',requestId:3,seed:731,gen:'v3',a:0,b:0})
    posted.pop()
    dispatch({kind:'build',requestId:4,seed:731,gen:'v3',a:0,b:0,resident:keys,needRays:false})
    const mV3Again=posted.pop()
    assert.equal(mV3Again.gen,'v3')
    assert.equal(mV3Again.blocks.filter(b=>!b.tile).length,0,'Switching legacy -> v3 rays -> v3 build leaked stale resident keys!')
  }finally{
    if(prevSelf===undefined)delete globalThis.self
    else globalThis.self=prevSelf
  }
}

// 5. Regional atlas dynamic framing: marker stays cleanly inside 1080x550 after traveling to EVERY stop (incl. bridge & prev)!
{
  const init=v3AtlasFrame(731,0,0,0,0,1080,550)
  assert.equal(init.stops.length,6)
  const facilities=v3FacilityStops(init)
  assert.deepEqual(facilities.map(s=>s.code),['school','estate','factory','market','hospital','cinema'])
  for(const st of [...init.stops,...facilities]){
    const fr=v3AtlasFrame(731,st.a,st.b,st.x,st.z,1080,550)
    const mx=fr.X(fr.curU), my=fr.Y(fr.curV)
    assert.ok(mx>=40&&mx<=1040&&my>=40&&my<=510,`Atlas marker out of bounds for stop '${st.code}': (${mx.toFixed(1)}, ${my.toFixed(1)})`)
  }
}

// 6. tools/seed.mjs reports v5 (v3) 东关 by default and v4 (legacy) 高昌市 with --legacy!
{
  const outV5=execFileSync(process.execPath,['tools/seed.mjs','731'],{encoding:'utf8'})
  assert.ok(outV5.includes('生成器 v5 (v3)')&&outV5.includes('东关'),`Unexpected default seed.mjs output:\n${outV5}`)
  const outLeg=execFileSync(process.execPath,['tools/seed.mjs','731','--legacy'],{encoding:'utf8'})
  assert.ok(outLeg.includes('生成器 v4 (legacy)')&&outLeg.includes('高昌市'),`Unexpected legacy seed.mjs output:\n${outLeg}`)
}

console.log(`v3 Phase 4 Gate (default v3 cutover, schema 5, worker invalidation, atlas framing & legacy rollback) PASS — ${SEEDS.length} seeds, ${totalLandmarks} landmarks verified`)
