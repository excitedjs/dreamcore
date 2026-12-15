import fs from 'node:fs'
import path from 'node:path'
import {build} from 'esbuild'
const preview=process.argv.includes('--preview')
const template=preview?'<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><title>夏日回声</title><style>*{margin:0}canvas{display:block;width:100vw;height:100vh}</style></head><body><canvas id="world"></canvas><script>/*app*/</script></body></html>':fs.readFileSync('src/index.html','utf8')
const textures=fs.readdirSync('assets').filter(name=>/\.(webp|gz)$/.test(name)).sort()
const assets=Object.fromEntries(textures.map(name=>[name,fs.readFileSync(path.join('assets',name)).toString('base64')]))
const plugin={name:'embedded',setup(b){
  b.onResolve({filter:/^virtual:assets$/},args=>({path:args.path,namespace:'local'}))
  b.onLoad({filter:/.*/,namespace:'local'},()=>({contents:'export default '+JSON.stringify(assets),loader:'js'}))
}}
const {outputFiles}=await build({entryPoints:[preview?'tools/preview.js':'src/main.js'],bundle:true,write:false,
  define:{__TEST__:process.argv.includes('--test')?'true':'false'},platform:'browser',format:'iife',target:'es2020',legalComments:'none',minify:true,charset:'utf8',plugins:[plugin],
  loader:{'.glsl':'text','.vert':'text'}})
const code=outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
const licenses=fs.readFileSync('node_modules/three/LICENSE','utf8')+'\nGeometry material credits (Poly Haven, CC0):\n'+fs.readFileSync('assets/credits.json','utf8')+'\nSkies: evening_road_01_puresky by Sergej Majboroda and Jarod Guest; kloofendal_overcast_puresky by Greg Zaal (Poly Haven, CC0).\nMoon: NASA SVS / Ernie Wright, NASA GSFC, Arizona State University, LRO WAC.\n'
const file=preview?'work/preview.html':process.argv.includes('--test')?'work/test.html':'dist/夏日回声.html'
const creditLinks='https://polyhaven.com/license\nhttps://science.nasa.gov/svs/cgi-moon-kit/\nFoliage, shop shelves, poster motifs and interior texture art generated with the built-in image generation tool.\n'
const html=template.replace('/*app*/',()=>code).replace('</html>',()=>('<!--\n'+licenses+creditLinks+'-->\n</html>'))
fs.mkdirSync(path.dirname(file),{recursive:true})
fs.writeFileSync(file,html)
console.log(file,(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB',textures.length,'embedded textures and volume')
