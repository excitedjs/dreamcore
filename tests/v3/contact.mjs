import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {FloatType,NearestFilter,RedFormat} from 'three'
import {townMaps} from '../../src/resources/town-light.js'
import {V3WindowBuilder} from '../../src/world/v3/compile.js'
import {TILE_SIZE as SHIFT} from '../../src/world/v3/limits.js'
import {createSupportSampler} from '../../src/world/v3/support.js'

const SIZE=164, HALF=SIZE/2
const builder=new V3WindowBuilder(42)
const cold=builder.build(0,0,[],{needRays:false})
const {fields,blocks}=cold.message
const {ground,contact}=fields
assert.ok(ground instanceof Float32Array&&ground.length===SIZE*SIZE)
assert.equal(cold.transfers.filter(buffer=>buffer===ground.buffer).length,1)
const baseline=structuredClone(ground,{transfer:[ground.buffer]})
const baseMaps=townMaps({...fields,ground:baseline})
const tex=baseMaps.uContactGround
assert.equal(tex.image.data,baseline)
assert.equal(tex.image.width,SIZE)
assert.equal(tex.image.height,SIZE)
assert.equal(tex.type,FloatType)
assert.equal(tex.format,RedFormat)
assert.equal(tex.minFilter,NearestFilter)
assert.equal(tex.magFilter,NearestFilter)
assert.equal(tex.flipY,false)
assert.equal(townMaps({irr:fields.irr,bounce:fields.bounce,contact}).uContactGround,null)

const shifted=builder.build(1,-1,blocks.map(b=>b.key),{needRays:false})
const shiftedTex=townMaps(shifted.message.fields).uContactGround
const next=shiftedTex.image.data
assert.notEqual(shiftedTex,tex)
assert.equal(shifted.transfers.filter(buffer=>buffer===next.buffer).length,1)
let overlap=0
for(let z=0;z<SIZE-SHIFT;z++)for(let x=SHIFT;x<SIZE;x++){
  const wx=x-HALF+.5,wz=z-HALF+.5
  // Check the 1 m centres with full terrain on both sides of the origin shift.
  if(wx<-SHIFT||wx>=2*SHIFT||wz<-2*SHIFT||wz>=SHIFT)continue
  assert.equal(baseline[x+z*SIZE],next[(x-SHIFT)+(z+SHIFT)*SIZE])
  overlap++
}
assert.ok(overlap>10000)

const samplers=blocks.filter(b=>b.tile?.support).map(b=>({
  x:b.x,z:b.z,ground:createSupportSampler(b.tile.support,b.x,b.z),
}))
// Find a dark stamp at a real high street receiver, using the same XZ
// address for the baked contact page and the newly streamed height page.
let street
const aoSize=baseMaps.uContact.image.width
for(let j=41;j<123&&!street;j++)for(let i=41;i<123;i++){
  const x=i-HALF+.5,z=j-HALF+.5,y=baseline[i+j*SIZE]
  if(y<4.25||y>7.5)continue
  const a=Math.floor((x/SIZE+.5)*aoSize),b=Math.floor((z/SIZE+.5)*aoSize)
  if(contact[a+b*aoSize]>=175)continue
  const owner=samplers.find(s=>Math.abs(x-s.x)<SHIFT/2&&Math.abs(z-s.z)<SHIFT/2)
  if(!owner||owner.ground(x,z)!==y)continue
  street={x,y,z}
  break
}
assert.ok(street,'Expected a dark contact stamp on elevated town ground')
console.log('v3 streamed contact height PASS', {overlap,street})

// The regular Node run needs no browser. The GPU case links the full Patina
// shader in both modes, then reads the actual contact weight at known heights.
if(process.argv.includes('--gpu')){
  const {chromium}=await import('playwright-core')
  const shader=path=>readFileSync(new URL(`../../src/render/${path}`,import.meta.url),'utf8')
  const scene=shader('materials/scene.glsl')
  const fragSources=['common.glsl','lighting/practicals.glsl','materials/water.glsl','materials/skyline.glsl',
    'reflections/receiver.glsl','lighting/indirect.glsl','materials/surface.glsl','materials/paving.glsl',
    'materials/refraction.glsl','materials/regional-terrain.glsl'].map(shader)
  const contactSource=scene.slice(scene.indexOf('#ifdef V3_GROUND_CONTACT'),scene.indexOf('// PCSS.'))
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,
    args:process.platform==='linux'?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]})
  try{
    const page=await browser.newPage()
    const result=await page.evaluate(({SIZE,street,baseline,scene,contactSource,fragSources,vertex})=>{
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=1
      const gl=canvas.getContext('webgl2')
      const link=(vert,frag)=>{
        const program=gl.createProgram()
        for(const [kind,source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
          const shader=gl.createShader(kind)
          gl.shaderSource(shader,'#version 300 es\n'+source)
          gl.compileShader(shader)
          if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
          gl.attachShader(program,shader)
        }
        gl.linkProgram(program)
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
        return program
      }
      const probeVertex=`void main(){
        vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
        gl_Position=vec4(p,0.,1.);
      }`
      function texture(unit,type,format,width,data){
        gl.activeTexture(gl.TEXTURE0+unit)
        gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
        gl.texImage2D(gl.TEXTURE_2D,0,format,width,width,0,gl.RED,type,data)
      }
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
      texture(0,gl.UNSIGNED_BYTE,gl.R8,1,new Uint8Array([128]))
      texture(1,gl.FLOAT,gl.R32F,SIZE,new Float32Array(baseline))
      const results=[]
      for(const v3 of [false,true]){
        const define=v3?'#define V3_GROUND_CONTACT\n':''
        const surface=link(vertex,`${define}${fragSources.join('\n')}\n${scene}`)
        const samplers=[]
        for(let i=0;i<gl.getProgramParameter(surface,gl.ACTIVE_UNIFORMS);i++){
          const u=gl.getActiveUniform(surface,i)
          if([gl.SAMPLER_2D,gl.SAMPLER_3D,gl.SAMPLER_2D_ARRAY].includes(u.type))samplers.push(u.name)
        }
        const probe=link(probeVertex,`${define}precision highp float;
          precision highp sampler2D;
          uniform sampler2D uContact;
          uniform vec3 point;
          uniform float distanceToEye;
          out vec4 color;
          ${contactSource}
          void main(){color=vec4(surfaceContact(point,distanceToEye),0.,1.);}`)
        gl.useProgram(probe)
        const uniform=name=>gl.getUniformLocation(probe,name)
        gl.uniform1i(uniform('uContact'),0)
        if(v3)gl.uniform1i(uniform('uContactGround'),1)
        function weight(x,y,z,dist){
          gl.uniform3f(uniform('point'),x,y,z)
          gl.uniform1f(uniform('distanceToEye'),dist)
          gl.drawArrays(gl.TRIANGLES,0,3)
          const rgba=new Uint8Array(4)
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba)
          return rgba[1]
        }
        // Move off-centre deliberately on both axes. A nearest-height lookup
        // or an x/z transpose would yield a different fractional falloff.
        const x=street.x+.38,z=street.z+.62
        const cell=Math.floor(street.x+SIZE/2)+Math.floor(street.z+SIZE/2)*SIZE
        const y=(baseline[cell]*.62+baseline[cell+1]*.38)*.38
          +(baseline[cell+SIZE]*.62+baseline[cell+SIZE+1]*.38)*.62
        results.push({samplers,grade:weight(street.x,street.y+.06,street.z,22),
          raised:weight(street.x,street.y+1.12,street.z,22),
          ramp:weight(x,y+.524,z,22),datum:weight(street.x,.06,street.z,22),
          far:weight(street.x,street.y,street.z,67),edge:weight(82,street.y,street.z,22)})
      }
      return {results,error:gl.getError()}
    },{SIZE,street,baseline:Array.from(baseline),scene,contactSource,fragSources,
      vertex:['precision highp float;',shader('materials/wind.glsl'),shader('materials/scene.vert')].join('\n')})
    const [legacy,v3]=result.results
    assert.equal(result.error,0)
    assert.ok(!legacy.samplers.includes('uContactGround')&&v3.samplers.includes('uContactGround'))
    assert.equal(v3.samplers.length,legacy.samplers.length+1)
    assert.ok(v3.samplers.length<=16)
    assert.equal(legacy.datum,255)
    assert.equal(legacy.grade,0)
    assert.equal(v3.grade,255)
    assert.ok(Math.abs(v3.ramp-128)<=1)
    assert.equal(v3.raised,0)
    assert.equal(v3.far,0)
    assert.equal(v3.edge,0)
    console.log('v3 contact WebGL PASS', {samplers:v3.samplers.length,streetAO:v3.grade,raisedAO:v3.raised})
  }finally{
    await browser.close()
  }
}
