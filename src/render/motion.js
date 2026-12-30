import * as T from 'three'
import common from './common.glsl'

function shader(uniforms,vertex,fragment){
  return new T.RawShaderMaterial({uniforms,side:T.DoubleSide,glslVersion:T.GLSL3,
    vertexShader:common+'\nin vec3 position; uniform mat4 projectionMatrix, modelViewMatrix; uniform vec3 uMotionEye;\n'+vertex,fragmentShader:common+'\nlayout(location=0) out vec4 frag;\nlayout(location=1) out vec4 receiver;\n'+
      fragment.replace('void main()', 'void movingObject()')+'\nvoid main(){receiver=vec4(0.);movingObject();}'})
}
function drops(u){
  let n=6900
  const geom=new T.BufferGeometry()
  const data=new Float32Array(n*6)
  for(let i=0;i<n;i++){
    data[6*i]=data[6*i+3]=i+1
    data[6*i+4]=1
  }
  geom.setAttribute('position',new T.BufferAttribute(data,3))
  const material=shader(u,`
    uniform sampler2D uRoof;
    uniform mat4 uRoofVP;
    out float vAlpha;
    out vec3 vLight;
    void main(){
      float i=position.x;
      float v=hash(vec2(i,4.));
      float vel=10.8+v*5.7;
      vec3 base=vec3(hash(vec2(51.,i)),hash(vec2(i,14.)),hash(vec2(i,67.)));
      vec3 range=vec3(31.,19.,31.);
      vec3 velocity=vec3(1.037,-vel,.517);
      vec3 p=mod(base*range+velocity*uTime-uMotionEye,range)+uMotionEye-range*vec3(.5,.264,.5);
      float gust=.63*sin(uTime*.81+.128*p.z)+.37*cos(.106*p.x-uTime*.71);
      p.x+=.546*gust;
      velocity.x+=gust*.85;
      p+=velocity*(position.y*.016);
      vec2 glow=textureLod(uIrr,(p+vec3(82.,.085,82.))/vec3(164.,25.5,164.),0.).zw;
      vLight=(vec3(1.,.72,.39)*glow.x*glow.x+vec3(.68,.94,.83)*glow.y*glow.y)*uLamps;
      vec3 c=(uRoofVP*vec4(p,1.)).xyz*.5+.5;
      bool inRoof=max(abs(c.x-.5),abs(c.y-.5))<=.499&&c.z>=0.&&c.z<=1.;
      float roof=inRoof?texture(uRoof,c.xy).r:1.;
      float dist=length(p-uEye);
      float w=smoothstep(.347,1.546,dist)*(1.-smoothstep(11.,16.,dist));
      vAlpha=w*(.128+.193*v)*uRain*(inRoof?step(c.z-.001,roof):1.)*(1.-.27*position.y);
      gl_Position=uVP*vec4(p,1.);
    }`,`
    in float vAlpha;
    in vec3 vLight;
    void main(){
      frag=vec4(mix(vec3(.25,.33,.42),vec3(.846,.907,.939),uDay)+vLight*1.16,vAlpha);
    }`)
  material.transparent=true;material.depthWrite=false
  material.blendSrcAlpha=T.ZeroFactor;material.blendDstAlpha=T.OneFactor;material.blending=T.CustomBlending
  material.blendSrc=T.SrcAlphaFactor;material.blendDst=T.OneMinusSrcAlphaFactor
  const lines=new T.LineSegments(geom,material)
  lines.frustumCulled=false;lines.renderOrder=6
  return lines
}
function splashes(u){
  const geom=new T.BufferGeometry(),count=1320,points=new Float32Array(count*9)
  for(let i=0;i<count;i++)for(let j=0;j<3;j++){
    points[9*i+3*j]=i+1
    points[9*i+3*j+1]=j
  }
  geom.setAttribute('position',new T.BufferAttribute(points,3))
  const mat=shader(u,`
    uniform sampler2D uRoof;
    uniform mat4 uRoofVP;
    out float vAlpha;
    void main(){
      float i=position.x,j=position.y;
      float cycle=2.71*uTime+hash(vec2(i,12.03));
      vec2 key=vec2(i,floor(cycle)+42.);
      vec2 seed=vec2(hash(key),hash(key.yx+.873));
      vec2 point=mod(seed*22.-uMotionEye.xz,22.)+uMotionEye.xz-11.;
      vec3 top=(uRoofVP*vec4(point.x,.0,point.y,1.)).xyz*.5+.5;
      bool inRoof=max(abs(top.x-.5),abs(top.y-.5))<=.499;
      float depth=inRoof?textureLod(uRoof,top.xy,0.).r:top.z;
      float y=inRoof?(top.z-depth)/(-.5*uRoofVP[1][2]):0.;
      float h=hash(vec2(i,j+6.41));
      float t=fract(cycle)*.369;
      float angle=h*PI*2.;
      float rise=(.739+.535*h)*t-4.905*t*t;
      vec2 offset=vec2(cos(angle),sin(angle))*t*(.208+.317*h);
      vec3 p=vec3(point.x+offset.x,y+.007+max(.0,rise),point.y+offset.y);
      float d=length(p-uEye);
      float strength=(1.-smoothstep(6.61,11.,d))*smoothstep(.6,1.53,d);
      vAlpha=strength*smoothstep(.0,.029,rise)*uRain*(.204+.281*h);
      gl_Position=uVP*vec4(p,1.);
      gl_PointSize=clamp(.014*uSize.y/max(.1,d),1.,4.);
    }`,`
    in float vAlpha;
    void main(){
      float shape=1.-smoothstep(.137,.5,length(gl_PointCoord-.5));
      frag=vec4(mix(vec3(.38,.444,.516),vec3(.81,.89,.93),uDay),vAlpha*shape);
    }`)
  mat.transparent=true;mat.depthWrite=false
  mat.blending=T.CustomBlending;mat.blendSrc=T.SrcAlphaFactor;mat.blendDst=T.OneMinusSrcAlphaFactor
  mat.blendSrcAlpha=T.ZeroFactor;mat.blendDstAlpha=T.OneFactor
  const obj=new T.Points(geom,mat)
  obj.frustumCulled=false;obj.renderOrder=6
  return obj
}
function pollen(u){
  const geom=new T.BufferGeometry()
  const n=1524, data=new Float32Array(n*3)
  for(let i=0;i<n;i++)data[3*i]=i+1
  geom.setAttribute('position',new T.BufferAttribute(data,3))
  const mat=shader(u,`
    out float vAlpha;
    void main(){
      float i=position.x;
      vec3 p=vec3(hash(vec2(i,4.)),hash(vec2(i,6.)),hash(vec2(i,7.)));
      float t=uTime*.321;
      vec3 a=vec3(143.,5.71,148.);
      if(uDistrict.z>0.){
        vec3 range=vec3(38.,5.71,38.);
        p=mod(p*range-vec3(uMotionEye.x,0.,uMotionEye.z),range)+vec3(uMotionEye.x-19.,.37,uMotionEye.z-19.);
      }else{
        p=p*a-vec3(71.5,-.37,74.);
      }
      p+=vec3(sin(t+i)*.631,.439*sin(1.2*t+i),cos(t+i*.371)*.84);
      float d=length(p-uEye);
      float v=hash(vec2(i,9.));
      gl_Position=uVP*vec4(p,1.);
      gl_PointSize=clamp((.007+v*.008)*uSize.y/max(.2,d),.88,6.);
      vAlpha=(1.-uRain)*(1.-smoothstep(9.,29.,d))*(.5+.48*sin(3.1*t+54.1*v))*(.49+uLamps*.433);
    }`,`
    in float vAlpha;
    void main(){
      float s=1.-smoothstep(.02,.5,length(gl_PointCoord-.5));
      frag=vec4(1.,.937,.618,s*vAlpha);
    }`)
  mat.transparent=true;mat.depthWrite=false
  mat.blending=T.CustomBlending;mat.blendSrc=T.SrcAlphaFactor;mat.blendDst=T.OneFactor
  mat.blendSrcAlpha=T.ZeroFactor;mat.blendDstAlpha=T.OneFactor
  const obj=new T.Points(geom,mat)
  obj.frustumCulled=false;obj.renderOrder=5
  return obj
}
function swifts(u){
  const data=[]
  for(let i=0;i<17;i++)for(let k of [-1,1]){
    // Narrow swept primaries, a tapered torso and a forked tail.
    for(const [a,b] of [[.116,.0],[.045,.039],[-.108,0],[.05,.021],[.107,.139],[-.044,.175],
      [.05,.021],[-.044,.175],[-.037,.023],[.107,.139],[-.12,.363],[-.044,.175],[-.051,0],[-.153,.064],[-.104,0]])
      data.push(i,a,k*b)
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(data,3))
  const mat=shader(u,`
    void main(){
      float i=position.x;
      float phase=.135*uTime-.58+i*.052;
      float r=17.+12.*hash(vec2(i,2.));
      vec2 center=uDistrict.z>0.?uMotionEye.xz+vec2(0.,-18.):vec2(0.,-27.);
      vec3 p=vec3(center.x+r*sin(phase),14.+6.*hash(vec2(i,14.))+sin(phase*2.+i),center.y+r*cos(phase));
      float f=sin(uTime*10.6+3.7*i);
      float flap=.17+f*smoothstep(-.5,.56,sin(.74*uTime+i))*.953;
      float bank=.262+.22*sin(.717*uTime+i);
      float tilt=flap*sign(position.z)+bank;
      p+=vec3(cos(phase),.0,-sin(phase))*position.y+vec3(sin(phase),.0,cos(phase))*position.z*cos(tilt);
      p.y+=position.z*sin(tilt);
      gl_Position=uVP*vec4(p,1.);
    }`,`
    void main(){frag=vec4(encodeColor(vec3(.071,.093,.108)),0.);}`)
  const obj=new T.Mesh(geom,mat)
  obj.frustumCulled=false;obj.renderOrder=1
  return obj
}
export class Motion{
  constructor(scene,clocks,u){
    this.scene=scene;this.u=u
    this.rain=new T.Group();this.rain.add(drops(u),splashes(u));this.dust=pollen(u);this.birds=swifts(u)
    scene.add(this.rain,this.dust,this.birds)
    this.handMaterial=shader(u,'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      'void main(){frag=vec4(.129,.127,.117,0.);}')
    this.hands=[]
    this.setClocks(clocks)
  }
  setClocks(clocks=[]){
    for(const [hand] of this.hands){
      this.scene.remove(hand)
      hand.geometry.dispose()
    }
    this.hands=[]
    for(const [x,y,z,a,r] of clocks){
      for(let i=0;i<2;i++){
        const h=r*(i?.75:.536),w=r*(i?.046:.071)
        const g=new T.BoxGeometry(w,h,.012)
        g.translate(0,h*.37,.03+.013*i)
        const hand=new T.Mesh(g,this.handMaterial)
        hand.position.set(x,y,z)
        hand.rotation.order='YXZ';hand.rotation.y=a
        this.scene.add(hand)
        this.hands.push([hand,i])
      }
    }
  }
  dispose(){
    this.setClocks([])
    this.handMaterial.dispose()
    for(const child of this.rain.children){child.geometry.dispose();child.material.dispose()}
    this.dust.geometry.dispose();this.dust.material.dispose()
    this.birds.geometry.dispose();this.birds.material.dispose()
    this.scene.remove(this.rain,this.dust,this.birds)
  }
  update(s){
    this.rain.visible=s.rain>.006
    this.birds.visible=s.day>.77&&s.rain<.4
    this.dust.visible=s.rain<.25
    for(const [hand,isMinute] of this.hands)hand.rotation.z=-Math.PI*2*s.hour/(isMinute?1:12)
  }
}
