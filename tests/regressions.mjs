import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import * as T from 'three'
import {begin,finish,local,lod,at,solid} from '../src/world/geometry.js'
import {riverBelt} from '../src/world/districts/river-belt.js'
import {lakeshore} from '../src/world/districts/lakeshore.js'
import {townFields} from '../src/resources/town-light.js'
import {MAX_PRIMITIVES,buildRayTree} from '../src/render/reflections/raytree.js'
import {RayWorld} from '../src/render/reflections/rayworld.js'
import {WindowBuilder} from '../src/world/window.js'
import {generateTown} from '../src/world/town.js'
import {makeWorld} from '../src/world/create-world.js'
import {Walker} from '../src/simulation/navigation.js'
import {Atmosphere,clockText} from '../src/simulation/atmosphere.js'
import {Soundscape} from '../src/simulation/sound.js'

// 1. Water safety barriers must block walking without casting fake wall shadows/AO.
{
  begin()
  local(0,0,0,0,()=>{riverBelt({seed:71,row:0,north:0},false)})
  const river=finish()
  assert(river.collision.length>10,'river should emit water safety colliders')
  assert(river.collision.every(b=>b[8]===0),'river water barriers must be non-occluding')
  const {irr,contact}=townFields({collision:river.collision,levels:[],lights:[]})
  const centerCell=4*(82+164*(1+34*82))
  assert.equal(irr[centerCell],255,'open river water must retain full sky visibility')
  assert.equal(contact[1024+1024*2048],255,'open river water must not receive contact AO from safety barriers')

  begin()
  local(0,0,0,0,()=>{lakeshore({seed:42,col:2,row:2},false)})
  const lake=finish()
  assert(lake.collision.length>0&&lake.collision.every(b=>b[8]===0),'lake water barriers must be non-occluding')
  const lakeField=townFields({collision:lake.collision,levels:[],lights:[[120,3,120,3,0]]})
  assert.equal(lakeField.irr[centerCell],255,'open lake must stay unoccluded by safety barriers')
}

// 2. Geometry local() and lod() must restore state after exceptions.
{
  begin()
  assert.throws(()=>local(10,5,-7,1,()=>{throw Error('boom')}))
  assert.deepEqual(at(0,0,0),[0,0,0],'local() must restore frame on throw')
  assert.throws(()=>lod(2,()=>{throw Error('boom')}))
  solid(0,1,0,1,1,1)
  const w=finish()
  assert.equal(w.collision.length,1)
}

// 3. BVH primitive cap must fit 2048x2048 under worst-case 2-record leaves, and RayWorld tolerates rays:null.
{
  assert(MAX_PRIMITIVES<=699_000,'MAX_PRIMITIVES must stay within worst-case 2048x2048 RGBA32UI capacity')
  const rw=new RayWorld({rays:null,meshes:[]})
  assert.equal(rw.prepare(4096),null,'rays:null must return null without throwing')
  const recs=new Uint32Array(16*4),bnds=new Float32Array(6*4)
  for(let i=0;i<4;i++){bnds[i*6]=i;bnds[i*6+3]=i+1;bnds[i*6+4]=1;bnds[i*6+5]=1}
  const tree=buildRayTree(recs,bnds,4)
  assert(tree.height<=2048)
}

// 4. WindowBuilder produces landmarks/roads/mapItems/trees directly and supports deferred rays.
{
  const builder=new WindowBuilder(731)
  const {message:noRays}=builder.build(0,0,[],{needRays:false})
  assert.equal(noRays.rays,null)
  assert.equal(noRays.raysPending,true)
  assert.deepEqual(noRays.landmarks,generateTown(731,0,0).landmarks,'worker landmarks must match generateTown')
  assert(noRays.roads.length>0&&noRays.mapItems.length>0&&noRays.trees.length>0)
  const {message:lazy}=builder.buildRays(0,0)
  assert(lazy.rays&&lazy.rays.data instanceof Uint32Array&&lazy.rays.height<=2048)
}

// 5. Walker.floor() must not teleport up a 45cm ledge from depressed terrain, and rebase() keeps speed.
{
  const surfaces=[(x,z)=>x<0?-.45:0]
  const w=new Walker({collision:[],levels:[],surfaces,travelLimit:50,landmarks:[['start',[-2,1.13,0],[0,1.13,0]]]})
  assert(Math.abs(w.floorY+.45)<1e-6)
  const [,y]=w.resolve(.2,0,-.45)
  assert.equal(y,-Infinity,'ledge above cap from negative elevation must not fall back to 0')
  w.speed=3.2;w.phase=1.5
  const cam=new T.PerspectiveCamera()
  w.rebase(36,0,cam)
  assert.equal(w.speed,3.2,'rebase must preserve walker speed')
  assert.equal(w.phase,1.5,'rebase must preserve stride phase')
}

// 6. Atmosphere negative hour wrapping & clockText safety.
{
  const a=new Atmosphere(731)
  a.setHour(-30)
  assert(a.hour>=0&&a.hour<24)
  assert.equal(clockText(-1.5),'22:30')
}

// 7. Soundscape stereo pan rotates with listener yaw.
{
  const parameter=()=>({value:0,setTargetAtTime(){},cancelScheduledValues(){}})
  class MockNode{
    constructor(){this.gain=parameter();this.frequency=parameter();this.Q=parameter();this.playbackRate=parameter()}
    connect(n){return n}
    start(){}
    stop(){}
  }
  class MockContext{
    constructor(){this.currentTime=0;this.state='running';this.destination=new MockNode()}
    createGain(){return new MockNode()}
    createBiquadFilter(){return new MockNode()}
    createBufferSource(){return new MockNode()}
    createBuffer(c,l,r){const d=Array.from({length:c},()=>new Float32Array(l));return {duration:l/r,getChannelData:i=>d[i]}}
    close(){return Promise.resolve()}
  }
  const samplePan=(yaw)=>{
    const s=new Soundscape(731),ctx=new MockContext(),pans=[]
    s.initialize(ctx);s.context=ctx;s.enabled=true
    s.play=(_b,_t,_d,_l,pan)=>pans.push(pan)
    for(let i=0;i<60;i++){
      ctx.currentTime=i*.2
      s.update({time:ctx.currentTime,hour:14,x:0,z:0,yaw,groves:[[20,0]],seeded:true})
    }
    s.dispose()
    return pans
  }
  const north=samplePan(0),south=samplePan(Math.PI)
  assert(north.length>0&&north.every(p=>p>0),'sound to east (+X) should pan right when facing north')
  assert(south.length>0&&south.every(p=>p<0),'sound to east (+X) should pan left when facing south')
}

// 8. Build CLI rejects unknown and conflicting flags.
{
  for(const bad of [['--bogus'],['--preview','--test'],['--world','--test']]){
    const res=spawnSync(process.execPath,['tools/build.mjs',...bad],{encoding:'utf8'})
    assert.notEqual(res.status,0,`build.mjs should reject ${bad.join(' ')}`)
  }
}

// 9. Canopy radius clampRange responds to tree width (catches unary clamp regression).
{
  const narrow=townFields({collision:[],levels:[],lights:[],canopies:[[0,9,0,.55]]})
  const wide=townFields({collision:[],levels:[],lights:[],canopies:[[0,9,0,1.8]]})
  const sum=arr=>arr.reduce((s,v)=>s+v,0)
  const sumSky=arr=>{let s=0;for(let i=0;i<arr.length;i+=4)s+=arr[i];return s}
  assert(sum(wide.contact)<sum(narrow.contact),'wider tree canopy must darken more contact AO')
  assert(sumSky(wide.irr)<sumSky(narrow.irr),'wider tree canopy must occlude more sky irradiance')
}

// 10. Park pavilion plinth is walkable (registers ground() levels).
{
  const w=makeWorld([{type:'parkPavilion',x:0,z:0,yaw:0,seed:1}])
  const walker=new Walker({...w,surfaces:[(x,z)=>0],travelLimit:50})
  assert(walker.floor(0,0,.35)>=.30,'pavilion center must stand on raised plinth')
}

console.log('All architecture & bugfix regression checks passed')
