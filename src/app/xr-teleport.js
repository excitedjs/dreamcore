import * as T from 'three'
import {Hold,aimGround,sweptWalker,makeAuthoredDryDisk,authoredWater,makeV3DryDisk,bothEyesCanSee,sameLanding} from './xr-teleport-safety.js'
import {WALKER_EYE} from '../simulation/navigation.js'
import {TILE_SIZE} from '../world/v3/limits.js'

export async function installTeleport({xr,view,walker,stream,clock=()=>performance.now()}){
  if(stream&&!stream.gen)return null // Legacy streamed tiles lack exact dry support.
  const session=xr.session,referenceSpace=xr.space,viewerSpace=await session.requestReferenceSpace('viewer'),hold=new Hold()
  if(xr.session!==session||xr.space!==referenceSpace||!xr.presenting)throw Error('XR session ended during setup')
  const worldGeneration=()=>stream?`${stream.a}/${stream.b}/${stream.requestId}/${stream.active.size}`:'authored'
  let dry,generation,ring,ringActive=false,lastFrame=null,disposed=false
  const rig=new T.Matrix4(),matrix=new T.Matrix4(),q=new T.Quaternion(),origin=new T.Vector3(),direction=new T.Vector3(),up=new T.Vector3(0,1,0),eyeCameras=[]
  const sourceMeshes=()=>view.static.map(obj=>({data:obj.geometry.attributes.position.data.array,index:obj.geometry.index.array}))
  function classifier(){
    const key=worldGeneration()
    if(dry&&key===generation)return dry
    generation=key
    if(stream){
      const tiles=[]
      for(const [key,tile] of stream.active){
        const [kind,a,b]=key.split('/')
        if(kind!=='near'||!tile.support)continue
        tiles.push({support:tile.support,ox:(+a-stream.a+.5)*TILE_SIZE,oz:(+b-stream.b+.5)*TILE_SIZE})
      }
      dry=makeV3DryDisk(tiles)
    }else dry=makeAuthoredDryDisk(walker,authoredWater(sourceMeshes()))
    return dry
  }
  function ensureRing(){
    if(ringActive)return
    if(!ring){
      const geometry=new T.RingGeometry(.15,.22,48)
      const material=new T.RawShaderMaterial({
        glslVersion:T.GLSL3,side:T.DoubleSide,depthTest:true,depthWrite:false,
        vertexShader:`precision highp float;
          in vec3 position;
          uniform mat4 modelViewMatrix,projectionMatrix;
          void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`precision highp float;
          layout(location=0) out vec4 frag;
          layout(location=1) out vec4 receiver;
          void main(){frag=vec4(.88,.84,.25,0.);receiver=vec4(0.,0.,0.,8./255.);}`
      })
      ring=new T.Mesh(geometry,material)
      ring.rotation.x=-Math.PI/2;ring.renderOrder=2;ring.frustumCulled=false
    }
    ring.visible=false
    view.scene.add(ring)
    view.teleportRing=ring;ringActive=true
  }
  function clearRing(){
    if(!ringActive)return
    view.scene.remove(ring);view.teleportRing=null;ring.visible=false;ringActive=false
  }
  function cancel(){
    hold.cancel()
    lastFrame=null
    clearRing()
  }
  function transform(){
    q.setFromAxisAngle(up,walker.yaw);rig.makeRotationFromQuaternion(q)
    origin.set(xr.origin.x,xr.origin.y,xr.origin.z).applyQuaternion(q)
    rig.setPosition(walker.x-origin.x,walker.floorY-origin.y,walker.z-origin.z)
  }
  function eyes(pose){
    return pose.views.map((eye,i)=>{
      const camera=eyeCameras[i]??(eyeCameras[i]=new T.PerspectiveCamera())
      matrix.fromArray(eye.transform.matrix).premultiply(rig).decompose(camera.position,camera.quaternion,camera.scale)
      camera.projectionMatrix.fromArray(eye.projectionMatrix)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      camera.updateMatrixWorld()
      return camera
    })
  }
  function target(frame,viewerPose){
    if(!xr.origin||!viewerPose)return null
    const ray=frame.getPose(hold.source.targetRaySpace,referenceSpace)
    if(!ray||ray.emulatedPosition)return null
    transform();matrix.fromArray(ray.transform.matrix).premultiply(rig)
    origin.setFromMatrixPosition(matrix);direction.set(0,0,-1).transformDirection(matrix)
    const point=aimGround({origin:origin.toArray(),direction:direction.toArray(),walker})
    if(!point)return null
    const a=[walker.x,walker.floorY,walker.z],headHeight=viewerPose.transform.position.y-xr.origin.y
    const result=sweptWalker({walker,a,b:point,dryDisk:classifier(),headHeight})
    if(!result||!bothEyesCanSee([result.x,result.y,result.z],eyes(viewerPose)))return null
    return result
  }
  function update(frame,pose){
    if(!hold.source)return
    try{
      if(session.visibilityState&&session.visibilityState!=='visible'||!pose||pose.emulatedPosition){
        cancel();return
      }
      const ray=frame.getPose(hold.source.targetRaySpace,referenceSpace)
      if(!ray||ray.emulatedPosition){cancel();return}
      const candidate=target(frame,pose),now=clock()
      hold.update(hold.source,candidate,now,worldGeneration(),{visible:true,tracked:true})
      if(ring){
        ring.visible=!!candidate
        if(candidate)ring.position.set(candidate.x,candidate.y+.025,candidate.z)
      }
      lastFrame={now,pose}
    }catch{cancel()}
  }
  const onStart=e=>{
    if(disposed||session.visibilityState&&session.visibilityState!=='visible')return
    hold.start(e.inputSource,clock(),true)
    if(hold.source===e.inputSource)ensureRing()
  }
  const onSelect=e=>{
    try{
      if(e.inputSource!==hold.source||!lastFrame)return
      const head=e.frame.getPose(viewerSpace,referenceSpace)
      const q0=lastFrame.pose.transform.orientation,p0=lastFrame.pose.transform.position
      const q1=head?.transform.orientation
      const distance=head&&Math.hypot(head.transform.position.x-p0.x,head.transform.position.y-p0.y,head.transform.position.z-p0.z)
      const dot=q1&&Math.abs(q0.x*q1.x+q0.y*q1.y+q0.z*q1.z+q0.w*q1.w)
      const close=head&&!head.emulatedPosition&&distance<.025&&2*Math.acos(Math.min(1,dot))<.0524
      const fresh=clock()-lastFrame.now<=100,visible=!session.visibilityState||session.visibilityState==='visible'
      // Input event frames expose getPose(), not getViewerPose(). Carry the
      // latest eye offsets and projections to the freshly tracked head pose.
      let currentPose=null
      if(close&&fresh){
        const delta=new T.Matrix4().fromArray(head.transform.matrix)
          .multiply(new T.Matrix4().fromArray(lastFrame.pose.transform.matrix).invert())
        currentPose={transform:head.transform,views:lastFrame.pose.views.map(eye=>({
          transform:{matrix:new T.Matrix4().fromArray(eye.transform.matrix).premultiply(delta).toArray()},
          projectionMatrix:eye.projectionMatrix
        }))}
      }
      const outcome=hold.select(e.inputSource,clock(),worldGeneration(),shown=>{
        const current=target(e.frame,currentPose)
        return sameLanding(shown,current)?current:null
      },{visible,tracked:!!close&&fresh})
      if(!outcome)return
      walker.stop()
      walker.x=outcome.x;walker.z=outcome.z;walker.floorY=outcome.y;walker.y=outcome.y+WALKER_EYE
      view.resetHistory()
    }catch{cancel()}
  }
  const onEnd=e=>{hold.end(e.inputSource);if(!hold.source)clearRing()}
  const onVisibility=()=>{if(session.visibilityState!=='visible')cancel()}
  const onSources=e=>{if(hold.source&&e.removed?.includes(hold.source))cancel()}
  const dispose=()=>{
    if(disposed)return
    disposed=true
    cancel()
    if(ring){ring.geometry.dispose();ring.material.dispose();ring=null}
    referenceSpace.removeEventListener('reset',cancel)
    window.removeEventListener('blur',cancel)
    for(const [type,fn] of listeners)session.removeEventListener(type,fn)
  }
  const listeners=[
    ['selectstart',onStart],['select',onSelect],['selectend',onEnd],
    ['visibilitychange',onVisibility],['inputsourceschange',onSources],['end',dispose]
  ]
  for(const [type,fn] of listeners)session.addEventListener(type,fn)
  referenceSpace.addEventListener('reset',cancel);window.addEventListener('blur',cancel)
  return {dispose,cancel,update,get ring(){return ringActive?ring:null},get held(){return !!hold.source},get preview(){return hold.preview}}
}
