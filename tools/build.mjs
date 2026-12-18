import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {gzipSync, gunzipSync} from 'node:zlib'
import {build} from 'esbuild'
import {transformVolume, volumeLayout} from '../src/resources/volume-codec.js'
import {ensureLighting} from './bake/ensure.mjs'

const allowed = new Set(['--preview', '--test', '--world', '--web', '--skip-lighting-bake'])
for (const arg of process.argv.slice(2)) {
  if (!allowed.has(arg)) throw Error('Unknown build flag: ' + arg)
}
const preview = process.argv.includes('--preview')
const test = process.argv.includes('--test')
const world = process.argv.includes('--world')
const web = process.argv.includes('--web')
const skipLighting = process.argv.includes('--skip-lighting-bake')
if ([preview, test, world, web].filter(Boolean).length > 1) {
  throw Error('--preview, --test, --world and --web are mutually exclusive')
}
if (skipLighting && !preview) throw Error('--skip-lighting-bake is only allowed with --preview')
if (skipLighting) console.warn('WARNING: preview may contain stale lighting (--skip-lighting-bake)')
else await ensureLighting()
const entry = preview ? 'tools/preview' : 'src/app'
const output = preview ? 'work/preview.html' : test ? 'work/test.html' : world ? 'dist/夏日回声·种子世界.html' : 'dist/夏日回声.html'
const readText = file => fs.readFileSync(file, 'utf8')

// Only the inputs used by the runtime belong in the offline page. Keep
// unrelated experiments and source art out of the embedded resource set.
const materials = JSON.parse(readText('assets/materials.json'))
const textures = [
  'atlas.webp', 'contact.webp', 'luna.webp',
  'cloudvolume.gz', 'corners.gz', 'irradiance.gz', 'sunbounce.gz',
  ...materials.flatMap((_, i) => ['m' + i + '.webp', 'n' + i + '.webp', 'h' + i + '.webp'])
].sort()
const pointer = Buffer.from('version https://git-lfs.github.com/spec/v1')

const shortHash = data => createHash('sha256').update(data).digest('hex').slice(0, 8)

function packAsset(name) {
  const file = path.join('assets', name)
  const source = fs.existsSync(file) ? fs.readFileSync(file) : null
  if (!source?.length || source.subarray(0, pointer.length).equals(pointer)) {
    const reason = source?.length ? '仍是 Git LFS 指针' : '缺失或为空'
    throw Error(file + ' ' + reason + '。请在仓库根目录执行 git lfs install 和 git lfs pull，再运行 npm run build。')
  }
  const key = path.parse(name).name
  if (!volumeLayout(key)) return source

  const bytes = gunzipSync(source)
  const packed = gzipSync(transformVolume(key, bytes, true), {level: 9})
  // Normalize the gzip OS header byte so offline bundles are identical across OSes.
  packed[9] = 3
  if (!bytes.equals(transformVolume(key, gunzipSync(packed)))) {
    throw Error('Volume round trip failed for ' + key)
  }
  return packed
}

const packedAssets = textures.map(name => [name, packAsset(name)])
const assets = Object.fromEntries(packedAssets.map(([name, bytes]) => [
  name,
  web ? `./assets/${name}?v=${shortHash(bytes)}` : bytes.toString('base64')
]))
// The town builder runs off the render thread even for a double-clicked
// single HTML file. No network fetch or origin-specific cache is required.
const worker = preview ? '' : (await build({
  entryPoints: ['src/world/town-worker.js'], bundle: true, write: false,
  platform: 'browser', format: 'iife', target: 'es2020', minify: true,
  charset: 'utf8', legalComments: 'none'
})).outputFiles[0].text
const workerHash = web ? shortHash(worker) : ''
const embedded = {
  name: 'embedded',
  setup(b) {
    b.onResolve({filter: /^virtual:town-worker$/}, args => ({path: args.path, namespace: 'worker'}))
    b.onLoad({filter: /.*/, namespace: 'worker'}, () => ({
      contents: web ? `./town-worker.js?v=${workerHash}` : worker,
      loader: 'text'
    }))
    b.onResolve({filter: /^virtual:assets$/}, args => ({path: args.path, namespace: 'local'}))
    b.onLoad({filter: /.*/, namespace: 'local'}, () => ({
      contents: 'export default ' + JSON.stringify(assets),
      loader: 'js'
    }))
  }
}

const {outputFiles} = await build({
  entryPoints: [path.join(entry, 'main.js')],
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  target: 'es2020',
  minify: true,
  charset: 'utf8',
  legalComments: 'none',
  define: {__TEST__: String(test), __WORLD__: String(world || web), __WEB__: String(web)},
  loader: {'.glsl': 'text', '.vert': 'text'},
  plugins: [embedded]
})

const credits = [
  readText('node_modules/three/LICENSE'),
  'Geometry material credits (Poly Haven, CC0):',
  readText('assets/credits.json'),
  'Atmosphere and 3D procedural cloud volume generated locally.',
  'Moon: NASA SVS / Ernie Wright, NASA GSFC, Arizona State University, LRO WAC.',
  'https://polyhaven.com/license',
  'https://science.nasa.gov/svs/cgi-moon-kit/',
  'Procedural tree geometry. Shop shelves, poster motifs and interior texture art generated with the built-in image generation tool.'
].join('\n')

// Resolve the template before opening the output file so a missing asset
// or an invalid entry point leaves an existing local build untouched.
const template = path.join(entry, 'index.html')
let html = readText(template)
function insert(marker, value) {
  if (!html.includes(marker)) throw Error(template + ' 缺少插入位置 ' + marker)
  html = html.replace(marker, () => value)
}
// The standalone seed edition and web edition start in the procedural world.
// The normal offline release keeps the original authored district as its entry.
const start = (world || web) ? "if(!location.hash){try{history.replaceState(null,'','#seed=731')}catch{location.hash='#seed=731'}}\n" : ''

if (web) {
  const webDir = 'dist/web'
  const stageDir = `${webDir}.${process.pid}.tmp`
  const stageAssets = path.join(stageDir, 'assets')
  fs.rmSync(stageDir, {recursive: true, force: true})
  fs.mkdirSync(stageAssets, {recursive: true})
  let totalAssetBytes = 0
  for (const [name, bytes] of packedAssets) {
    fs.writeFileSync(path.join(stageAssets, name), bytes)
    totalAssetBytes += bytes.length
  }
  const styles = readText('src/app/styles.css').trimEnd() + '\n'
  const appCode = start + outputFiles[0].text
  const stylesHash = shortHash(styles)
  const appHash = shortHash(appCode)
  fs.writeFileSync(path.join(stageDir, 'styles.css'), styles)
  fs.writeFileSync(path.join(stageDir, 'app.js'), appCode)
  fs.writeFileSync(path.join(stageDir, 'town-worker.js'), worker)
  fs.writeFileSync(path.join(stageDir, '.nojekyll'), '')
  const styleBlock = /<style>\r?\n\/\*styles\*\/\r?\n<\/style>/
  if (!styleBlock.test(html)) throw Error(template + ' 缺少内联样式块')
  html = html.replace(styleBlock, () => `<link rel="stylesheet" href="./styles.css?v=${stylesHash}">`)
  insert('<script>/*app*/</script>', `<script src="./app.js?v=${appHash}" defer></script>`)
  insert('</html>', '<!--\n' + credits + '\n-->\n</html>')
  fs.writeFileSync(path.join(stageDir, 'index.html'), html)
  fs.rmSync(webDir, {recursive: true, force: true})
  fs.renameSync(stageDir, webDir)
  const shellBytes = Buffer.byteLength(html) + Buffer.byteLength(styles) + Buffer.byteLength(appCode) + Buffer.byteLength(worker)
  console.log(webDir, (shellBytes / 1048576).toFixed(2) + ' MiB shell +', (totalAssetBytes / 1048576).toFixed(2) + ' MiB assets (' + textures.length + ' files)')
} else {
  const code = outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  if (!preview) insert('/*styles*/', readText('src/app/styles.css').trimEnd())
  insert('</html>', '<!--\n' + credits + '\n-->\n</html>')
  insert('/*app*/', start + code)

  fs.mkdirSync(path.dirname(output), {recursive: true})
  const tmp = output + '.' + process.pid + '.tmp'
  fs.writeFileSync(tmp, html)
  fs.renameSync(tmp, output)
  console.log(output, (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB', textures.length, 'embedded textures and volume')
}
