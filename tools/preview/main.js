import {graphics,View} from '../../src/render/renderer.js'
import {townLighting} from '../../src/resources/town-light.js'
import {townSeed,landmarks} from '../../src/world/neighborhood.js'
import {makeWorld} from '../../src/world/create-world.js'
import {resources} from '../../src/resources/loader.js'
import {Atmosphere} from '../../src/simulation/atmosphere.js'
async function run(){
  const r=graphics(document.getElementById('world'))
  const gl=r.getContext()
  const glname=gl.getExtension('WEBGL_debug_renderer_info')
  console.log('GL',gl.getParameter(glname.UNMASKED_RENDERER_WEBGL))
  r.domElement.addEventListener('webglcontextlost',e=>console.log('context lost',performance.now(),e.statusMessage))
  r.domElement.addEventListener('webglcontextrestored',e=>console.log('restored',performance.now()))
  const s=new Atmosphere()
  const world=makeWorld()
  console.log('after world',performance.now(),gl.isContextLost())
  // Compare both lighting paths without changing the camera or scene.
  const runtime=townSeed!==null||new URLSearchParams(location.search).get('lighting')==='runtime'
  const maps=await resources(false,!runtime)
  if(runtime)Object.assign(maps,townLighting(world))
  console.log('after textures',performance.now(),gl.isContextLost())
  if(gl.isContextLost())await new Promise(ok=>r.domElement.addEventListener('webglcontextrestored',ok,{once:true}))
  const v=new View(r,world,maps)
  window.view=v;window.state=s
  window.paint=([x,y,z],[a,b,c],hour=13.5,weather=-1)=>{
    s.setHour(hour)
    if(weather!==-1)s.changeWeather(weather,true)
    v.camera.position.set(x,y,z)
    v.camera.lookAt(a,b,c)
    v.settleGeometry()
    v.render(s)
    return [v.r.info.render.calls,v.r.info.render.triangles]
  }
  window.paint(...landmarks[0].slice(1))
  window.ready=true
}
run().catch(e=>{console.error(e.stack);window.problem=e.stack})
