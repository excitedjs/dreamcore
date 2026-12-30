import assert from 'node:assert/strict'
import {build} from 'esbuild'
import * as T from 'three'
const result=await build({entryPoints:['src/render/renderer.js'],bundle:true,platform:'node',format:'esm',write:false,loader:{'.glsl':'text','.vert':'text'},logLevel:'silent'})
const {baseMotionBounds}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
const point=(x,y,z,fx=0,mat=0,flex=0,v=0,ny=0)=>{const a=new Float32Array(16);a.set([x,y,z,.7,ny,-.6,0,v,1,1,1,mat,fx,flex,0,.9]);return a}
const vertices=new Float32Array([ ...point(-1,2,-8,4,-1,2),...point(1,3,-9,21,0,3,-.2),...point(0,1,-7,16,0,0,0)])
const box=baseMotionBounds(vertices)
const sphere=box.getBoundingSphere(new T.Sphere());sphere.radius+=.005
for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])assert.ok(sphere.containsPoint(new T.Vector3(x,y,z)),'practical-shadow sphere encloses the motion box')
for(let i=0;i<vertices.length;i+=16){
  const [x,y,z,nx,,nz,,v,,,,mat,fx,flex,,t]=vertices.slice(i,i+16)
  for(const rain of [0,.5,1])for(const phase of [-1,1]){
    let dx=0,dy=0,dz=0
    let power=fx===4?.046*(mat===-1?flex:1):fx===21?.034*flex*(1-v):0
    if(power){const gust=power*phase*(1+.382+rain*.63)*(1+.57*rain);dx=.72*gust;dz=.52*gust}
    if(fx===16){const sail=t*(.48+.52*t),gust=phase*(1+.312);dx=(.048*(gust+.719*rain)+nx*.029)*sail;dz=(.097*(gust+.719*rain)+nz*.029)*sail;dy=sail*(.012*gust*gust+.009)}
    assert.ok(box.containsPoint(new T.Vector3(x+dx,y+dy,z+dz)),'motion bound must enclose shader displacement')
  }
}
const cam=new T.PerspectiveCamera(64,1.3,.1,300)
for(const [eye,projectionOffset] of [[-.032,.12],[.032,-.09],[0,0]]){
  cam.position.set(eye,1.6,0);cam.updateMatrixWorld();cam.projectionMatrix.elements[8]=projectionOffset
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
  for(const offset of [[0,0,0],[40,0,0],[-40,0,0],[12,0,-10]]){
    const shifted=box.clone().translate(new T.Vector3(...offset))
    for(let i=0;i<vertices.length;i+=16){const p=new T.Vector3(vertices[i]+offset[0],vertices[i+1]+offset[1],vertices[i+2]+offset[2]);if(frustum.containsPoint(p))assert.ok(frustum.intersectsBox(shifted))}
  }
}
const ortho=new T.OrthographicCamera(-20,20,20,-20,.1,300);ortho.position.set(0,35,0);ortho.up.set(0,0,-1);ortho.lookAt(0,0,0);ortho.updateMatrixWorld()
const roof=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(ortho.projectionMatrix,ortho.matrixWorldInverse))
assert.ok(roof.intersectsBox(box),'roof shadow camera includes ground-facing geometry')
assert.equal(baseMotionBounds(point(NaN,0,0)),null)
console.log('Base frustum bounds: asymmetric eyes, orthographic shadow, rebasing and shader motion passed')
