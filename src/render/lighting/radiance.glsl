// Local diffuse exchange between surfaces visible in the current frame.
// The world-space probes supply the off-screen and long-range component.
// All distances below are metres in a right-handed view frame.
in vec2 vUV;
out vec4 frag;
uniform sampler2D uMain,uDepth;
uniform vec2 uClip;
uniform float uProj;
float viewZ(vec2 uv){
  float d=textureLod(uDepth,uv,0.).r;
  return uClip.x*uClip.y/(uClip.y-d*(uClip.y-uClip.x));
}
vec3 atPixel(vec2 uv){
  float z=viewZ(uv);
  return vec3((2.*uv-1.)*vec2(uSize.x/uSize.y,1.)*z/uProj,-z);
}
vec3 shorterStep(vec3 a,vec3 b){return dot(a,a)<dot(b,b)?a:b;}
vec3 normalOf(vec3 dx,vec3 dy){
  vec3 v=cross(dx,dy);
  return v*inversesqrt(max(1.e-26,dot(v,v)));
}
void main(){
  vec2 pixel=1./uSize;
  vec2 uv=(floor(vUV*uSize)+.5)*pixel;
  vec3 p=atPixel(uv);
  float z=-p.z;
  if(z>=36.){frag=vec4(0.,0.,0.,1.);return;}
  vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
  vec3 n=normalOf(shorterStep(atPixel(uv+dx)-p,p-atPixel(uv-dx)),
                  shorterStep(atPixel(uv+dy)-p,p-atPixel(uv-dy)));
  // Sample rings at uniform radial intervals. The sample's projected
  // area grows linearly with radius. Limit grazing foreshortening at edges.
  float metres=2.*z/(uProj*uSize.y);
  float reach=min(2.75,.315*uSize.y*metres);
  float rotation=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+.618034*uFrame);
  vec2 axis=vec2(cos(rotation*6.2831853),sin(rotation*6.2831853));
  mat2 turn=mat2(-.73736888,.67549029,-.67549029,-.73736888);
  int count=uQuality>2.5?20:uQuality>1.5?14:10;
  vec3 sum=vec3(0.);
  float total=0.;
  for(int k=0;k<20;k++){
    if(k>=count)break;
    float radius=(float(k)+.61)*reach/float(count);
    vec2 st=uv+round(axis*(radius/metres))*pixel;
    axis=turn*axis;
    if(max(abs(st.x-.5),abs(st.y-.5))>.498)continue;
    vec3 q=atPixel(st);
    vec3 d=q-p;
    float r2=dot(d,d);
    if(r2>10.24||r2<.0004)continue;
    float inv=inversesqrt(r2);
    float incoming=(dot(n,d)-(.009+.53*metres))*inv;
    if(incoming<=0.)continue;
    // A thin foreground edge can overlap an unrelated bright background.
    // Reject such taps using depth at the projected segment midpoint.
    float middle=.5*(z-q.z);
    vec2 midUV=(uv*z-st*q.z)/(2.*middle);
    if(viewZ(midUV)<middle-max(.045,metres*3.))continue;
    vec3 ex=atPixel(st+dx)-q,ey=atPixel(st+dy)-q;
    if(max(abs(ex.z),abs(ey.z))>metres*6.)continue;
    vec3 m=normalOf(ex,ey);
    float outgoing=max(0.,-dot(m,d)*inv);
    float area=2.*reach*radius/float(count)*q.z*q.z/(z*z*max(.32,m.z));
    float w=min(.16,area*incoming*outgoing/(r2+.024))*(1.-smoothstep(4.,10.24,r2));
    vec3 source=decodeColor(textureLod(uMain,st,0.).rgb);
    sum+=w*min(source,vec3(3.));
    total+=w;
  }
  // Clamp the visible form factor. Alpha holds a logarithmic depth guide
  // for upsampling without colour bleeding across nearby silhouettes.
  vec3 radiance=sum/max(1.,total)*(1.-smoothstep(20.,36.,z));
  frag=vec4(encodeColor(radiance),log2(1.+z)/5.25);
}
