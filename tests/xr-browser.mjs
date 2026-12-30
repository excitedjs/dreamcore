// Browser-level XR regression: injected session, real WebGL2 framebuffer.
// Run after npm run build:test. The mock is not an opaque compositor framebuffer.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import path from 'node:path'

const mock = String.raw`
(() => {
  const proto=WebGL2RenderingContext.prototype;
  proto.makeXRCompatible=async function(){};
  const cfg=window.mockXR={eyeSize:window.__mockEyeSize||512,head:[0,1.58,0],yaw:0,left:[0,0,0,0],right:[0,0,0,0],pose:true,frames:0,pending:null,session:null,reject:false,forbidden:[],layerOptions:null};
  const matrix=(x,y,z,yaw=0)=>{const c=Math.cos(yaw),s=Math.sin(yaw);return [c,0,-s,0,0,1,0,0,s,0,c,0,x,y,z,1]};
  const projection=(offset)=>[1.3,0,0,0,0,1.5,0,0,offset,0,-1.002,-1,0,0,-0.2002,0];
  class Session extends EventTarget {
    constructor(){super();this.inputSources=[{handedness:'left',gamepad:{axes:cfg.left}},{handedness:'right',gamepad:{axes:cfg.right}}];this.ended=false}
    updateRenderState(s){this.layer=s.baseLayer}
    async requestReferenceSpace(){return new EventTarget()}
    requestAnimationFrame(cb){cfg.pending=cb;return ++cfg.frames}
    async end(){if(!this.ended){this.ended=true;this.dispatchEvent(new Event('end'))}}
  }
  class Layer {
    constructor(session,gl,options){cfg.layerOptions=options;this.gl=gl;this.framebufferWidth=cfg.eyeSize*2;this.framebufferHeight=cfg.eyeSize;this.framebuffer=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.framebuffer);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,cfg.eyeSize*2,cfg.eyeSize,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);const depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,cfg.eyeSize*2,cfg.eyeSize);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('mock FBO incomplete');gl.bindFramebuffer(gl.FRAMEBUFFER,null);const external=this.framebuffer;for(const name of ['framebufferTexture2D','framebufferRenderbuffer','getFramebufferAttachmentParameter','deleteFramebuffer']){const original=gl[name].bind(gl);gl[name]=(...args)=>{if(name==='deleteFramebuffer'?args[0]===external:gl.getParameter(gl.FRAMEBUFFER_BINDING)===external)cfg.forbidden.push(name);return original(...args)}}}
    getViewport(v){return v.eye==='left'?{x:0,y:0,width:479,height:511}:{x:479,y:0,width:545,height:512}}
  }
  window.XRWebGLLayer=Layer;
  Object.defineProperty(navigator,'xr',{configurable:true,value:{isSessionSupported:async()=>true,requestSession:async()=>{if(cfg.reject)throw new DOMException('denied','NotAllowedError');return cfg.session=new Session()}}});
  cfg.step=(time=performance.now())=>{const cb=cfg.pending;cfg.pending=null;if(!cb)throw Error('no XR frame pending');const [x,y,z]=cfg.head, yaw=cfg.yaw,c=Math.cos(yaw),s=Math.sin(yaw);const eye=(e,d)=>({eye:e,transform:{matrix:matrix(x+d*c,y,z-d*s,yaw)},projectionMatrix:projection(e==='left'?.08:-.08)});const frame={getViewerPose:()=>cfg.pose?{transform:{position:{x,y,z},orientation:{x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}},views:[eye('left',-.032),eye('right',.032)]}:null};cb(time,frame)};
  cfg.pixels=()=>{const gl=cfg.session.layer.gl,p=new Uint8Array(1024*512*4);gl.bindFramebuffer(gl.FRAMEBUFFER,cfg.session.layer.framebuffer);gl.readPixels(0,0,1024,512,gl.RGBA,gl.UNSIGNED_BYTE,p);gl.bindFramebuffer(gl.FRAMEBUFFER,null);return Array.from(p)};
})();
`
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true,args:['--enable-gpu','--enable-webgl',...(process.platform==='darwin'?['--use-angle=metal']:[]),'--ignore-gpu-blocklist']})
try{
  for(const seed of [null,731]){
    const p=await browser.newPage({viewport:{width:800,height:600}}),errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('injected XR frame failure'))errors.push(m.text())})
    try{
      await p.addInitScript({content:mock})
      const url=pathToFileURL(path.resolve(process.env.XR_TEST_FILE||'work/test.html')).href+(seed===null?'':`#seed=${seed}`)
      await p.goto(url)
      await p.waitForFunction(()=>window.__tour?.xr&&window.__tour.ready(),null,{timeout:90000})
      if(seed!==null)assert(await p.evaluate(()=>!!__tour.stream),'seed stream must be active')
      await p.evaluate(()=>{
        const {view}=__tour,render=view.render.bind(view)
        window.eyeCalls=[]
        view.render=(state,opt)=>{
          if(opt)eyeCalls.push({position:opt.camera.position.toArray(),projection:opt.camera.projectionMatrix.toArray(),viewport:opt.target.viewport.toArray()})
          return render(state,opt)
        }
      })
      assert(await p.evaluate(()=>__tour.xr.setClarity('balanced')),'balanced selection before entry');
      await p.evaluate(()=>__tour.xr.toggle())
      assert(await p.evaluate(()=>__tour.xr.presenting),'session should present')
      assert.equal(await p.evaluate(()=>mockXR.layerOptions?.ignoreDepthValues),true,'compositor depth reprojection must be disabled for fullscreen output')
      assert.equal(await p.evaluate(()=>__tour.xr.setClarity('clear')),false,'clarity cannot change while presenting')
      await p.evaluate(()=>mockXR.step())
      assert.deepEqual(await p.evaluate(()=>[__tour.view.main.width,__tour.view.main.height]),[380,358],'balanced eye resolution')
      const eyes=await p.evaluate(()=>eyeCalls.slice(-2))
      assert.equal(eyes.length,2)
      assert.notDeepEqual(eyes[0].position,eyes[1].position)
      assert.notEqual(eyes[0].projection[8],eyes[1].projection[8])
      assert.deepEqual(eyes.map(e=>e.viewport),[[0,0,479,511],[479,0,545,512]])
      const pixels=await p.evaluate(()=>{
        const gl=mockXR.session.layer.gl,rgba=new Uint8Array(1024*512*4)
        gl.bindFramebuffer(gl.FRAMEBUFFER,mockXR.session.layer.framebuffer)
        gl.readPixels(0,0,1024,512,gl.RGBA,gl.UNSIGNED_BYTE,rgba)
        gl.bindFramebuffer(gl.FRAMEBUFFER,null)
        let left=0,right=0
        for(let y=0;y<512;y++)for(let x=0;x<1024;x++){const i=(y*1024+x)*4;if(rgba[i]+rgba[i+1]+rgba[i+2]>10){if(x<512)left++;else right++}}
        return {left,right,error:gl.getError()}
      })
      assert(pixels.left>1000&&pixels.right>1000,'both framebuffer eyes must contain image data')
      assert.equal(pixels.error,0)
      await p.evaluate(()=>{mockXR.head=[.5,1.58,0];mockXR.step()})
      const before=await p.evaluate(()=>eyeCalls.at(-1).position), yawBefore=await p.evaluate(()=>__tour.walker.yaw)
      await p.evaluate(()=>{mockXR.right[2]=1;mockXR.step()})
      const after=await p.evaluate(()=>eyeCalls.at(-1).position)
      assert(Math.hypot(after[0]-before[0],after[2]-before[2])<.02,'snap must pivot around head')
      assert(Math.abs((await p.evaluate(()=>__tour.walker.yaw))-yawBefore)>.5,'snap must actually rotate')
      const lost=await p.evaluate(()=>{const before=eyeCalls.length;mockXR.pose=false;mockXR.step();return [before,eyeCalls.length]})
      assert.equal(lost[0],lost[1],'missing pose must not draw')
      const guard=await p.evaluate(()=>{const w=__tour.walker,old=[w.x,w.z,w.yaw];mockXR.left[3]=-1;mockXR.right[2]=1;mockXR.pose=true;mockXR.step(performance.now()+30);mockXR.step(performance.now()+50);return {old,now:[w.x,w.z,w.yaw],stick:[...w.stick]}});assert.deepEqual(guard.now,guard.old,'held sticks must not move or turn after loss of tracking');assert.deepEqual(guard.stick,[0,0]);
      const rearmed=await p.evaluate(()=>{mockXR.left[3]=mockXR.right[2]=0;mockXR.step(performance.now()+70);mockXR.left[3]=-1;mockXR.right[2]=1;mockXR.step(performance.now()+90);return {stick:[...__tour.walker.stick],yaw:__tour.walker.yaw}});assert(Math.abs(rearmed.stick[1])>.5&&Math.abs(rearmed.yaw-guard.old[2])>.5,'input must resume after neutral')
      await p.evaluate(()=>mockXR.session.end())
      const tick=await p.evaluate(()=>__tour.view.tick)
      await p.waitForTimeout(800)
      assert(await p.evaluate(t=>!__tour.xr.session&&__tour.view.tick>t&&__tour.renderer.getContext().getError()===0,tick),'desktop must resume after exit')
      await p.evaluate(async()=>{
        mockXR.pose=true;mockXR.right[2]=0;if(!__tour.xr.setClarity('clear'))throw Error('clear selection failed');await __tour.xr.toggle()
        const view=__tour.view,render=view.render.bind(view);let injected=false
        view.render=(state,opt)=>{if(opt&&!injected){injected=true;window.clearSize=[view.main.width,view.main.height];throw Error('injected XR frame failure')}return render(state,opt)}
        mockXR.step()
      })
      await p.waitForTimeout(800)
      assert.deepEqual(await p.evaluate(()=>clearSize),[544,512],'clear eye resolution')
      const recovered=await p.evaluate(()=>({session:!!__tour.xr.session,tick:__tour.view.tick,loading:document.getElementById('loading').className,gl:__tour.renderer.getContext().getError()}))
      assert(!recovered.session&&!recovered.loading.includes('error')&&recovered.gl===0,'XR error must retain desktop context')
      await p.waitForTimeout(500)
      assert(await p.evaluate(t=>__tour.view.tick>t,recovered.tick),'desktop must resume after XR frame error')
      assert.deepEqual(await p.evaluate(()=>mockXR.forbidden),[],'XR runtime framebuffer must not be modified, inspected, or deleted')
      assert.deepEqual(errors,[])
      console.log(`XR real framebuffer and desktop recovery passed: ${seed===null?'Dongfeng':'seed '+seed}`)
    }finally{await p.close()}
  }
}finally{await browser.close()}
