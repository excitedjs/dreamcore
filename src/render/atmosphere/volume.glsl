// View-independent transport through a 1.65 km layer of cumulus. The three
// integrated moments are stored separately and relit at the current solar time.
in vec2 vUV;
out vec4 frag;
uniform highp sampler3D uCloudVolume;
uniform sampler2D uDither;
uniform vec3 uCloudSun;
uniform float uCloudTime,uCoverage;
uniform int uCloudSteps;

vec2 field(vec3 x){return textureLod(uCloudVolume,x,0.).rg;}
float layerShape(float h){
  float foot=1.-smoothstep(-.01,.182,h);
  float top=smoothstep(.25,.99,h);
  return .29*foot+.317*top*top;
}
float roughField(vec3 p,float h){
  vec2 g=field(p);
  return .848*g.r+.152*g.g-layerShape(h);
}
float density(vec3 p,float h,float threshold){
  float n=roughField(p,h);
  if(n<threshold-.169)return 0.;
  vec2 f=field(p*3.393+vec3(.1,.2,uCloudTime*.00047));
  float ridge=(f.r-.5)*.299+(f.g-.54)*.158;
  vec2 fine=field(p.yzx*8.761+vec3(f.x*.021,f.y*.03,f.x*.017));
  float m=n+ridge+(fine.y-.53)*.078+(fine.x-.5)*.096;
  return smoothstep(threshold-.011,threshold+.093,m)*smoothstep(.0,.078,h);
}
float incident(vec3 p,float h,float threshold){
  // Expanding steps along the light ray approximate optical thickness in
  // neighbouring towers, rather than using a constant edge highlight.
  vec3 dir=uCloudSun*vec3(.159,.132,.159);
  dir.xz=mat2(.836,.5487,-.5487,.836)*dir.xz;
  float dh=uCloudSun.y/1.65;
  float edge=threshold+.007;
  float dist=.065,ds=.126,tau=0.;
  for(int i=0;i<5;i++){
    float y=h+dh*dist;
    if(y>=1.03)break;
    float d=roughField(p+dir*dist,y);
    tau+=smoothstep(edge-.025,edge+.217,d)*ds;
    dist+=ds;ds*=1.84;
  }
  return .887*exp(-6.54*tau)+.113*exp(-.932*tau);
}
void main(){
  vec2 c=(vUV-.5)/.483;
  float high=1.-dot(c,c);
  if(high<-.06){frag=vec4(0.);return;}
  vec3 dir=vec3(c.x,0.,c.y)*sqrt(1.+high)+vec3(0.,high,0.);
  float y=max(.055,high);
  // Curved shells keep finite ray lengths near the horizon.
  float nearD=2.26/(sqrt(y*y+.00036)+y);
  float farD=5.56/(sqrt(y*y+.000875)+y);
  farD=min(farD,nearD+8.);
  int num=int(float(uCloudSteps)*mix(1.86,1.,smoothstep(.08,.62,y)));
  float stepKm=(farD-nearD)/float(num);
  float flight=uCloudTime*.0075;
  vec3 wind=vec3(flight,.0,-flight*.42);
  vec3 delta=dir*stepKm;
  // Interleaved sampling prevents a distant layer turning into visible rings.
  float jitter=texelFetch(uDither,ivec2(gl_FragCoord.xy)&127,0).r;
  vec3 p=dir*(nearD+(.075+.85*jitter)*stepKm);
  float T=1.,sun=0.,ambient=0.;
  vec3 shift=vec3(.114,.341,.498);
  float limit=mix(.659,.372,uCoverage);
  for(int i=0;i<184;i++){
    if(i>=num||T<.008)break;
    float h=clamp((p.y+dot(p.xz,p.xz)*.0000785-1.13)/1.65,.0,1.);
    vec3 wp=p+wind+vec3(.168*h,.0,0.);
    wp.xz=mat2(.836,.5487,-.5487,.836)*wp.xz;
    vec3 pos=wp*vec3(.159,.132,.159)+shift;
    vec2 regional=field(wp*.058);
    pos+=.028*vec3(regional.g-.5,regional.r-.5,regional.g-.5);
    float threshold=limit-.346*(regional.r-.484);
    float d=density(pos,h,threshold);
    if(d>.0001){
      float part=1.-exp(-d*stepKm*9.43);
      float e=incident(pos,h,threshold);
      float a=T*part;
      sun+=a*pow(e,1.43)*(.82+.18*(1.-exp(-4.6*d)));
      ambient+=a*clamp(.163+h*.87+.086*e,.0,1.);
      T*=1.-part;
    }
    p+=delta;
  }
  // A second, high and thin wind-sheared layer.
  vec3 uv=dir*(6.2/(y+.145))+wind*2.556;
  uv.x+=.58*uv.z;
  uv.z+=.45*uv.x+1.6*field(uv*.048).r;
  vec2 veil=field(uv*vec3(.018,.046,.069)+.33);
  float fine=field(uv*vec3(.043,.091,.193)+.118*veil.x).r;
  float silk=smoothstep(.5,.895,veil.x*.73+fine*.197+veil.y*.122);
  frag=vec4(1.-T,sun,ambient,silk);
}
