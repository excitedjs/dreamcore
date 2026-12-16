// At identical camera poses and times, isolate each effect by reading back its render target.
import assert from 'node:assert/strict'
import {browserTest} from '../tools/browser.mjs'

await browserTest(async p=>{
  const result=await p.evaluate(()=>{
    const {view:v,walker:w,state:s}=window.__tour
    const pixels=rt=>{
      const data=new Uint8Array(rt.width*rt.height*4)
      v.r.readRenderTargetPixels(rt,0,0,rt.width,rt.height,data)
      return data
    }
    const difference=(a,b)=>{
      let hits=0
      for(let i=0;i<a.length;i+=4){
        const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))
        if(d>2)hits++
      }
      return hits
    }
    function pose(id,pitch){
      w.go(id)
      if(pitch!=null)w.pitch=pitch
      w.update(0,v.camera)
      v.settleGeometry()
      v.render(s)
    }
    function compare(feature){
      const a=pixels(v.mix)
      v[feature]=false
      v.render(s)
      const b=pixels(v.mix)
      v[feature]=true
      v.render(s)
      return difference(a,b)
    }
    s.cycle=false;s.time=56.31;v.temporal=false
    s.changeWeather(2,true);s.setHour(15.25)
    v.setQuality(1);v.indirect=true
    pose(0,-.16)
    const streetAO=compare('sao')
    const streetReflection=compare('reflect')
    const streetIndirect=compare('indirect')
    function rain(){
      const a=pixels(v.main)
      v.motion.rain.visible=false
      v.cameraPass(v.camera,v.main)
      const b=pixels(v.main)
      v.motion.rain.visible=true
      return difference(a,b)
    }
    const streetDrops=rain()
    // Look down inside the residential passage, away from its openings.
    w.x=-9.35;w.z=18;w.y=1.58;w.pitch=-1.2;w.yaw=0
    if(w.indoor<.8)throw Error('Passage is not detected as sheltered')
    w.update(0,v.camera);v.settleGeometry();v.render(s)
    const passageDrops=rain()
    const passageAO=compare('sao')
    // Wet pavement in the open lane should receive reflections in rain.
    pose(0,-.26)
    const wetReflection=compare('reflect')
    s.changeWeather(0,true);s.setHour(13.15)
    pose(0,-.07)
    const a=pixels(v.main)
    // Offset all shadow lookups outside the light frustum for one frame.
    const vp=v.u.uLightVP.value
    vp.elements[12]+=20
    v.u.uNearVP.value.elements[12]+=20
    v.cameraPass(v.camera,v.main)
    const streetShadow=difference(a,pixels(v.main))
    vp.elements[12]-=20
    v.u.uNearVP.value.elements[12]-=20
    v.render(s)
    const control=difference(a,pixels(v.main))
    const low=[]
    v.setQuality(0)
    pose(0,-.26)
    low.push(compare('sao'),compare('reflect'))
    v.indirect=false;v.render(s)
    const lowIndirectGain=v.u.uIndirectGain.value
    v.indirect=true;v.render(s)
    v.temporal=true
    for(let n=0;n<9;n++)v.render(s)
    const still=v.samples
    w.turn(.15,.05);w.update(0,v.camera);v.settleGeometry();v.render(s)
    const moving=v.samples
    // Inspect the actual water material, not just changes in street colour.
    // At fixed weather the wetness input alone moves the horizontal water
    // level. Wet brick has a rough reflection and the puddle is glossy.
    s.changeWeather(0,true)
    v.temporal=false;v.setQuality(1)
    v.camera.position.set(0,3.1,23.8)
    v.camera.lookAt(0,0,23.7)
    v.settleGeometry()
    const surface=new Uint8Array(v.main.width*v.main.height*4)
    function glossyArea(wet){
      s.wet=wet;v.render(s)
      v.r.readRenderTargetPixels(v.main,0,0,v.main.width,v.main.height,surface,0,1)
      let area=0
      for(let i=0;i<surface.length;i+=4){
        if((surface[i+3]&7)===1&&surface[i+2]<32)area++
      }
      return area
    }
    const water=[0,.55,1,.55,0].map(glossyArea)
    // Compare the level and depressed sections of the same muddy brick path.
    function yard(z){
      v.camera.position.set(-.3,1.62,z)
      v.camera.lookAt(-.3,0,z-.03)
      v.settleGeometry()
      return [0,.6,1].map(glossyArea)
    }
    const levelYard=yard(39.95),hollow=yard(42.85)
    // Revisit the two puddles by the east drain. Verify an intermediate
    // film between matte paving and clear water, and a spread of depths.
    v.camera.position.set(-.68,1.58,27.88)
    v.camera.lookAt(.728,0,26.118)
    v.settleGeometry()
    s.setHour(13.68);s.wet=.60;v.render(s)
    v.r.readRenderTargetPixels(v.main,0,0,v.main.width,v.main.height,surface,0,1)
    const base=pixels(v.main)
    let film=0,gloss=0
    const depths=new Set(),strengths=new Set()
    for(let i=0;i<surface.length;i+=4){
      if((surface[i+3]&7)!==1)continue
      const rough=surface[i+2],depth=surface[i+3]>>3
      if(rough>32&&rough<60)film++
      if(rough<32&&depth){
        gloss++;depths.add(depth);strengths.add(base[i+3])
      }
    }
    const shore={film,gloss,levels:depths.size,weights:strengths.size}
    return {water,levelYard,hollow,shore,control,streetAO,streetReflection,streetIndirect,lowIndirectGain,streetDrops,passageDrops,passageAO,wetReflection,streetShadow,low,still,moving,gl:v.r.getContext().getError()}
  })
  console.log('Pixels with a difference above 2/255',result)
  assert.equal(result.gl,0)
  const [dry,part,full,receded,empty]=result.water
  assert.equal(dry+empty,0,'Standing water survived complete drying')
  assert(full>part&&part>100&&part===receded,'Puddle should fill and recede with the waterline')
  assert.deepEqual(result.levelYard,[0,0,0],'Standing water on level paving at the gate')
  const [bare,draining,filled]=result.hollow
  assert(bare===0&&draining>100&&filled>draining,'Water should gather only in the gate depression')
  const {film,gloss,levels,weights}=result.shore
  assert(gloss>500&&film>gloss*.02,'Missing transition between water and damp paving')
  assert(levels>4&&weights>6,'Puddles need depth variation and graded reflection')
  assert.equal(result.still,7)
  assert.equal(result.moving,0)
  assert(result.control<10)
  for(const n of ['streetAO','streetReflection','streetIndirect','streetDrops','passageAO','wetReflection','streetShadow'])
    assert(result[n]>150,n)
  assert(result.low.every(n=>n>150))
  assert.equal(result.lowIndirectGain,0,'Indirect lighting remains enabled at low quality')
  assert(result.passageDrops<5,'Rain below passage roof')
},{width:960,height:540})
