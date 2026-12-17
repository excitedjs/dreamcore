in vec2 vUV;
uniform sampler2D uDepth;
uniform vec2 uClip;
uniform float uProj;
uniform vec3 uLightView;
out vec4 frag;
float viewDepth(float d){
  return uClip.x*uClip.y/(uClip.y-d*(uClip.y-uClip.x));
}
vec3 viewAt(vec2 uv,float d){
  return vec3((2.*uv-1.)*vec2(uSize.x/uSize.y,1.)*d/uProj,-d);
}
// Scalable Ambient Obscurance. Reconstruct camera-space neighbours from depth;
// use the smaller one-sided derivative at silhouettes and a rotated spiral.
vec3 best(vec3 a,vec3 b){return dot(a,a)<dot(b,b)?a:b;}
vec3 pointAt(vec2 uv){return viewAt(uv,viewDepth(textureLod(uDepth,uv,0.).r));}
// Short contact ray in view space catches wires, chair legs and the very
// first few centimetres of shadow lost to the cascades' normal bias.
float contactSun(vec3 pos,vec3 n,float jitter){
  float nl=dot(uLightView,n);
  if(nl<.075||pos.z< -24.||uSun.y<.014||uCloud>.91)return 1.;
  float coverage=0.;
  float worldPixel=-pos.z*2./(uProj*uSize.y);
  float start=max(.006,worldPixel*1.32);
  vec3 origin=pos+n*start;
  vec2 proj=.5*uProj*vec2(uSize.y/uSize.x,1.);
  for(int i=0;i<14;i++){
    float k=(float(i)+.47+jitter*.71)/14.;
    vec3 s=origin+uLightView*(start+k*k*.358);
    if(s.z>-.11)break;
    vec2 uv=.5-proj*s.xy/s.z;
    if(max(abs(uv.x-.5),abs(uv.y-.5))>.499)break;
    float dz=-s.z-viewDepth(textureLod(uDepth,uv,0.).r);
    float thickness=.042+.104*k+worldPixel*1.81;
    if(dz>start*.66&&dz<thickness){
      coverage=max(coverage,(1.-smoothstep(.42,.996,k))*(1.-smoothstep(.493,.995,dz/thickness)));
      if(coverage>.96)break;
    }
  }
  return 1.-.386*coverage*smoothstep(.075,.314,nl)*smoothstep(.014,.149,uSun.y)*(1.-uCloud)*(1.-smoothstep(12.,24.,-pos.z));
}
void main(){
  vec2 pixel=1./uSize;
  vec2 uv=(floor(vUV*uSize)+.5)*pixel;
  float depth=texture(uDepth,uv).r;
  float z=viewDepth(depth);
  if(depth>.999999||z>84.){frag=vec4(1.);return;}
  vec3 p=viewAt(uv,z);
  vec3 dx=best(pointAt(uv+vec2(pixel.x,0.))-p,p-pointAt(uv-vec2(pixel.x,0.)));
  vec3 dy=best(pointAt(uv+vec2(0.,pixel.y))-p,p-pointAt(uv-vec2(0.,pixel.y)));
  vec3 cr=cross(dx,dy);
  float cr2=dot(cr,cr);
  vec3 n=cr2>1.e-12?cr*inversesqrt(cr2):vec3(0.,0.,1.);
  float radius=min(2.35,.88+.031*z);
  float scale=min(uQuality>2.5?188.:96.,.5*uProj*radius*uSize.y/z);
  float ao=0.;
  float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  noise=fract(noise+.754877666*uFrame);
  float a=noise*6.283185;
  vec2 rot=vec2(cos(a),sin(a));
  float count=uQuality<.5?7.:uQuality<1.5?11.:uQuality<2.5?15.:32.;
  for(int i=0;i<32;i++){
    float t=(float(i)+.29+.68*noise)/count;
    vec2 st=uv+floor(rot*(scale*t*t+1.3)+.5)*pixel;
    vec3 delta=pointAt(st)-p;
    float dist2=dot(delta,delta);
    float w=max(0.,1.-dist2/(radius*radius));
    float cosine=(dot(delta,n)-(.013+.00031*z))*inversesqrt(dist2+.0007);
    ao+=max(cosine-.058,0.)*w*w;
    rot=mat2(-.737369,.67549,-.67549,-.737369)*rot;
    if(float(i)+1.>=count)break;
  }
  float term=exp(-4.47*ao/count);
  term=mix(term,1.,smoothstep(47.,84.,z));
  float direct=uQuality>2.5?contactSun(p,n,noise):1.;
  frag=vec4(term,fract(z/128.),fract(z*2.),direct);
}
