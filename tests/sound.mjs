import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Soundscape} from '../src/simulation/sound.js'

const parameter=()=>({value:0,setTargetAtTime(){}})
class Node {
  constructor(){this.gain=parameter();this.frequency=parameter();this.Q=parameter();this.playbackRate=parameter()}
  connect(node){return node}
  start(){}
}
class Context {
  constructor(){this.currentTime=0;this.state='running';this.destination=new Node();this.buffers=[]}
  createGain(){return new Node()}
  createBiquadFilter(){return new Node()}
  createBufferSource(){return new Node()}
  createBuffer(channels,length,rate){
    const data=Array.from({length:channels},()=>new Float32Array(length))
    const buffer={duration:length/rate,getChannelData:i=>data[i]}
    this.buffers.push({buffer,data})
    return buffer
  }
}
function run(seed,speed){
  const scene=new Soundscape(seed),context=new Context(),calls=[]
  scene.initialize(context);scene.context=context;scene.enabled=true
  const buffers=[...scene.cicadas,...scene.crickets,...scene.birds,...scene.drops,...scene.steps]
  const hash=createHash('sha256')
  for(const {data} of context.buffers)for(const channel of data)hash.update(Buffer.from(channel.buffer))
  scene.play=(buffer,now,destination,level,pan,rate)=>{
    if(!scene.steps.includes(buffer))calls.push([buffers.indexOf(buffer),now,level,pan,rate])
  }
  for(let i=0;i<500;i++){
    context.currentTime=i*.1
    scene.update({time:context.currentTime,hour:14,rain:.1,speed,x:0,z:0})
  }
  return {hash:hash.digest('hex'),calls}
}
const original=Math.random
try{
  Math.random=()=>{throw Error('Seeded audio used global randomness')}
  const first=run(1998,0)
  assert.deepEqual(run(1998,0),first,'Same seed must reproduce samples and events')
  const moving=run(1998,3)
  assert.equal(moving.hash,first.hash)
  assert.deepEqual(moving.calls,first.calls,'Footsteps changed weather or wildlife events')
  assert.notEqual(run(1999,0).hash,first.hash,'Audio ignored seed')
}finally{Math.random=original}
let legacyDraws=0
try{
  Math.random=()=>{legacyDraws++;return .5}
  run(null,0)
  assert(legacyDraws>0,'Legacy audio should remain nondeterministic')
}finally{Math.random=original}
console.log('Seeded audio samples, independent streams and legacy mode passed')
