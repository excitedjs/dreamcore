// Reproduce the small alpha-only sprite from the repository's original art.
// `node tests/v3/proxy-foliage-resource.mjs --write` updates the tracked JS
// resource; without --write this checks it and the complete atlas padding.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import sharp from 'sharp'
import {plates,paintPlates} from '../../src/world/plates.js'
import {createCanvas,loadImage} from '@napi-rs/canvas'

const size=128,inset=8,inner=size-2*inset,rect=[1488,800,size,size],padding=32
const source=await sharp('tools/art/species.png')
  .extract({left:0,top:0,width:627,height:505}).resize(inner,inner).ensureAlpha().raw().toBuffer()
const rgba=Buffer.alloc(size*size*4)
for(let y=0;y<inner;y++)for(let x=0;x<inner;x++){
  const edge=Math.min(x,y,inner-1-x,inner-1-y)
  const alpha=Math.round(source[(y*inner+x)*4+3]*Math.min(1,edge/6))
  const i=((y+inset)*size+x+inset)*4
  rgba[i]=rgba[i+1]=rgba[i+2]=255;rgba[i+3]=alpha
}
const png=await sharp(rgba,{raw:{width:size,height:size,channels:4}})
  .png({compressionLevel:9,adaptiveFiltering:false}).toBuffer()
const uri='data:image/png;base64,'+png.toString('base64')
const target='src/world/v3/proxy-foliage-sprite.js'
if(process.argv.includes('--write'))fs.writeFileSync(target,
  `// Generated from tools/art/species.png; reproduce with tests/v3/proxy-foliage-resource.mjs --write.\n`+
  `export const proxyFoliageRect=Object.freeze([${rect.join(',')}])\n`+
  `export const proxyFoliageSprite=${JSON.stringify(uri)}\n`)
const generated=await import('../../'+target+'?check='+Date.now())
assert.deepEqual(generated.proxyFoliageRect,rect)
assert.equal(generated.proxyFoliageSprite,uri,'derived sprite differs from repo art')
for(let i=0;i<size;i++)for(const [x,y] of [[i,0],[i,size-1],[0,i],[size-1,i]])
  assert.equal(rgba[(y*size+x)*4+3],0,'sprite perimeter must be transparent')
assert.ok(rgba[(64*size+64)*4+3]>128,'the branch attachment must stay covered')
const [x,y,w,h]=rect,box=[x-padding,y-padding,w+padding*2,h+padding*2]
const overlap=([a,b,c,d])=>box[0]<a+c&&box[0]+box[2]>a&&box[1]<b+d&&box[1]+box[3]>b
for(const p of plates)assert.ok(!overlap([p.x,p.y,p.w,p.h]),`sprite padding overlaps dynamic plate ${p.id}`)
const atlasRects=JSON.parse(fs.readFileSync('assets/atlas.json'))
for(const [name,[a,b,c,d]] of Object.entries(atlasRects))
  assert.ok(!overlap([a*4096,b*4096,(c-a)*4096,(d-b)*4096]),`sprite padding overlaps atlas entry ${name}`)
const blank=await sharp('assets/atlas.webp').extract({left:box[0],top:box[1],width:box[2],height:box[3]}).ensureAlpha().raw().toBuffer()
for(let i=3;i<blank.length;i+=4)assert.equal(blank[i],0,'sprite padding must be transparent in the source atlas')
// Exercise the actual seeded canvas hook at full and compact resolution.
// Dynamic signs and every pixel outside the intended shelf must be unchanged.
globalThis.document={createElement:()=>createCanvas(1,1)}
const atlas=await loadImage('assets/atlas.webp'),sprite=await loadImage(uri)
for(const compact of [false,true]){
  const scale=compact?.5:1,plain=paintPlates(atlas,compact),seeded=paintPlates(atlas,compact,{image:sprite,rect})
  const width=plain.width,height=plain.height
  const a=plain.getContext('2d').getImageData(0,0,width,height).data
  const b=seeded.getContext('2d').getImageData(0,0,width,height).data
  const x0=x*scale,x1=(x+w)*scale,y0=y*scale,y1=(y+h)*scale
  let changed=0
  for(let row=0;row<height;row++){
    const start=row*width*4,end=start+width*4
    if(row<y0||row>=y1)assert.ok(Buffer.from(a.buffer,start,end-start).equals(Buffer.from(b.buffer,start,end-start)),`pixels outside sprite changed at row ${row}`)
    else{
      const left=start+x0*4,right=start+x1*4
      assert.ok(Buffer.from(a.buffer,start,left-start).equals(Buffer.from(b.buffer,start,left-start)),`left atlas pixels changed at row ${row}`)
      assert.ok(Buffer.from(a.buffer,right,end-right).equals(Buffer.from(b.buffer,right,end-right)),`right atlas pixels changed at row ${row}`)
      for(let i=left;i<right;i+=4)if(a[i+3]!==b[i+3])changed++
    }
  }
  assert.ok(changed>100,`${compact?'compact':'full'} canvas omitted the sprite`)
}
console.log(`Proxy foliage resource: ${png.length} bytes, deterministic alpha, clear 32 px atlas padding and plate/UV exclusions passed`)
