in vec2 vUV;
uniform sampler2D uDepth;
uniform vec2 uClip;
uniform float uProj;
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
vec3 pointAt(vec2 uv){return viewAt(uv,viewDepth(texture(uDepth,uv).r));}
void main(){
  vec2 pixel=1./uSize;
  vec2 uv=(floor(vUV*uSize)+.5)*pixel;
  float depth=texture(uDepth,uv).r;
  float z=viewDepth(depth);
  if(depth>.999999||z>84.){frag=vec4(1.);return;}
  vec3 p=viewAt(uv,z);
  vec3 dx=best(pointAt(uv+vec2(pixel.x,0.))-p,p-pointAt(uv-vec2(pixel.x,0.)));
  vec3 dy=best(pointAt(uv+vec2(0.,pixel.y))-p,p-pointAt(uv-vec2(0.,pixel.y)));
  vec3 n=normalize(cross(dx,dy));
  float radius=min(2.35,.88+.031*z);
  float scale=min(96.,.5*uProj*radius*uSize.y/z);
  float ao=0.;
  float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float a=noise*6.283185;
  vec2 rot=vec2(cos(a),sin(a));
  float count=uQuality<.5?7.:uQuality<1.5?11.:15.;
  for(int i=0;i<15;i++){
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
  frag=vec4(term,fract(z/128.),fract(z*2.),1.);
}
