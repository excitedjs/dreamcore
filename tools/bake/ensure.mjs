import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'

const sidecar = 'assets/lighting.json'
const sources = [
  'tools/bake/ensure.mjs',
  'tools/bake/trace.mjs', 'tools/bake/trace.py', 'tools/bake/contact.py',
  'tools/bake/transport.py', 'tools/bake/vertexao.mjs', 'tools/bake/vertexao.py',
  'src/world/geometry.js', // Defines stride and material/effect constants used by the bakers.
  'src/simulation/atmosphere.js', // Defines the solar arc shared with transport.py.
  'src/render/lighting/indirect.glsl' // Defines probe volume bounds and packing decoded at runtime.
]
const outputs = ['assets/contact.webp', 'assets/corners.gz', 'assets/irradiance.gz', 'assets/sunbounce.gz']
const pointer = Buffer.from('version https://git-lfs.github.com/spec/v1')

function fileBytes(file) {
  const bytes = fs.readFileSync(file)
  if (!bytes.length || bytes.subarray(0, pointer.length).equals(pointer)) throw Error(`${file} is empty or a Git LFS pointer`)
  return bytes
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

// Length-prefix every part so neither array boundaries nor file boundaries are ambiguous.
function part(hash, bytes) {
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  const length = Buffer.alloc(8)
  length.writeBigUInt64BE(BigInt(data.length))
  hash.update(length).update(data)
}

export function inputHash(world, files) {
  const hash = createHash('sha256')
  part(hash, 'lighting-input-v1')
  for (const mesh of world.meshes) {
    part(hash, JSON.stringify(mesh.detail))
    for (const array of [mesh.data, mesh.index]) {
      part(hash, array.constructor.name)
      part(hash, Buffer.from(array.buffer, array.byteOffset, array.byteLength))
    }
  }
  part(hash, JSON.stringify(world.lights))
  for (const [name, bytes] of files) { part(hash, name); part(hash, bytes) }
  return hash.digest('hex')
}

async function calculateInputs() {
  const {makeWorld} = await import('../../src/world/create-world.js')
  return inputHash(makeWorld(), sources.map(file => [file, fileBytes(file)]))
}
function inputs() {
  // Reload world modules in a fresh process so post-bake checks see disk edits.
  const run = spawnSync(process.execPath, ['tools/bake/ensure.mjs', '--input-hash'], {encoding: 'utf8'})
  if (run.error) throw run.error
  if (run.status !== 0) throw Error(`Could not fingerprint lighting inputs: ${run.stderr || run.signal || run.status}`)
  const hash = run.stdout.trim()
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid lighting input fingerprint')
  return hash
}
function outputHashes() {
  return Object.fromEntries(outputs.map(file => [file, sha(fileBytes(file))]))
}
function outputsMatch(saved, actual) {
  if (!saved || typeof saved !== 'object') return false
  const keys = Object.keys(actual)
  return Object.keys(saved).length === keys.length && keys.every(k => saved[k] === actual[k])
}
function record(input) {
  const result = {version: 1, input, outputs: outputHashes()}
  // Verify the snapshot still matches after reading the outputs.
  if (inputs() !== input) throw Error('Lighting inputs changed during the bake; bake again before recording')
  fs.writeFileSync(sidecar, JSON.stringify(result, null, 2) + '\n')
}
function runBake(input = inputs()) {
  for (const args of [['tools/bake/trace.mjs', '256'], ['tools/bake/vertexao.mjs']]) {
    const run = spawnSync(process.execPath, args, {stdio: 'inherit', env: process.env})
    if (run.error) throw run.error
    if (run.status !== 0) throw Error(`Lighting bake failed: ${args[0]} (${run.signal || run.status})`)
  }
  record(input)
  console.log(`Recorded ${sidecar}`)
}
export async function ensureLighting() {
  const input = await calculateInputs()
  let saved
  try { saved = JSON.parse(fs.readFileSync(sidecar, 'utf8')) } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error
  }
  let current = false
  if (saved?.version === 1 && saved.input === input) {
    try { current = outputsMatch(saved.outputs, outputHashes()) } catch { /* Missing or invalid outputs require a bake. */ }
  }
  if (current) console.log('Lighting bake is current')
  else { console.log('Lighting bake is missing or stale; running full bake'); runBake(input) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const option = process.argv[2]
  if (option === '--input-hash' && process.argv.length === 3) {
    console.log(await calculateInputs())
  } else if (process.argv.length !== 3 || !['--bake', '--record'].includes(option)) {
    throw Error('Usage: node tools/bake/ensure.mjs --bake|--record')
  }
  else if (option === '--bake') runBake()
  else { record(inputs()); console.log(`Recorded ${sidecar} for the verified manual full bake`) }
}
