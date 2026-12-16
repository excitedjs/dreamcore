import fs from 'node:fs'
import path from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import {transformVolume,volumeLayout} from '../src/resources/volume-codec.js'
import {build} from 'esbuild'
const preview=process.argv.includes('--preview')
const template=preview?'<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><title>夏日回声</title><style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style></head><body><canvas id="world"></canvas><script>/*app*/</script></body></html>':fs.readFileSync('src/app/index.html','utf8')
// Embed only runtime inputs. Missing files or Git LFS pointers must fail
// the build before it replaces the last working offline file.
const materials=JSON.parse(fs.readFileSync('assets/materials.json','utf8'))
const textures=[
  'atlas.webp','canopy.webp','contact.webp','luna.webp','paving.webp',
  'crown1.webp','crown2.webp','crown3.webp','crown4.webp',
  'cloudvolume.gz','corners.gz','irradiance.gz','sunbounce.gz',
  ...materials.flatMap((_,i)=>['m'+i+'.webp','n'+i+'.webp','h'+i+'.webp'])
].sort()
const pointer=Buffer.from('version https://git-lfs.github.com/spec/v1')
function embed(name){
  const file=path.join('assets',name)
  const source=fs.existsSync(file)?fs.readFileSync(file):null
  if(!source?.length||source.subarray(0,pointer.length).equals(pointer)){
    const reason=source?.length?'仍是 Git LFS 指针':'缺失或为空'
    throw Error(file+' '+reason+'。请在仓库根目录执行 git lfs install 和 git lfs pull，再运行 npm run build。')
  }
  const key=path.parse(name).name
  if(!volumeLayout(key))return source.toString('base64')
  const bytes=gunzipSync(source)
  const packed=gzipSync(transformVolume(key,bytes,true),{level:9})
  if(!bytes.equals(transformVolume(key,gunzipSync(packed))))throw Error('Volume round trip failed for '+key)
  return packed.toString('base64')
}
const assets=Object.fromEntries(textures.map(name=>[name,embed(name)]))
const plugin={name:'embedded',setup(b){
  b.onResolve({filter:/^virtual:assets$/},args=>({path:args.path,namespace:'local'}))
  b.onLoad({filter:/.*/,namespace:'local'},()=>({contents:'export default '+JSON.stringify(assets),loader:'js'}))
}}
const {outputFiles}=await build({entryPoints:[preview?'tools/preview/main.js':'src/app/main.js'],bundle:true,write:false,
  define:{__TEST__:process.argv.includes('--test')?'true':'false'},platform:'browser',format:'iife',target:'es2020',legalComments:'none',minify:true,charset:'utf8',plugins:[plugin],
  loader:{'.glsl':'text','.vert':'text'}})
const code=outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
const licenses=fs.readFileSync('node_modules/three/LICENSE','utf8')+'\nGeometry material credits (Poly Haven, CC0):\n'+fs.readFileSync('assets/credits.json','utf8')+'\nAtmosphere and 3D procedural cloud volume generated locally.\nMoon: NASA SVS / Ernie Wright, NASA GSFC, Arizona State University, LRO WAC.\n'
const file=preview?'work/preview.html':process.argv.includes('--test')?'work/test.html':'dist/夏日回声.html'
const creditLinks='https://polyhaven.com/license\nhttps://science.nasa.gov/svs/cgi-moon-kit/\nFoliage, shop shelves, poster motifs and interior texture art generated with the built-in image generation tool.\n'
const html=template.replace('/*app*/',()=>code).replace('</html>',()=>('<!--\n'+licenses+creditLinks+'-->\n</html>'))
fs.mkdirSync(path.dirname(file),{recursive:true})
fs.writeFileSync(file,html)
console.log(file,(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB',textures.length,'embedded textures and volume')
