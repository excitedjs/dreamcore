in vec2 vUV;
out vec4 frag;
uniform sampler2D uMain,uDepth,uAO,uBloom,uReflection,uFog;
uniform sampler2D uPrevious,uWaterDepth;
uniform mat4 uWaterVP;
uniform float uWeight,uNightGain;
uniform vec2 uClip,uAOsize;
uniform float uShowAO,uReflect;
float linearZ(float d){
  return uClip.x*uClip.y/(uClip.y-d*(uClip.y-uClip.x));
}
// Bilateral reconstruction. Preserve a sharp silhouette between a nearby
// branch or wire and an entirely different column of air behind it.
vec3 scatterAir(vec3 color,vec2 uv,float z){
  ivec2 dim=textureSize(uFog,0);
  vec2 p=uv*vec2(dim)-.5,frac=fract(p);
  vec3 radiance=vec3(0.),broad=vec3(0.);
  float norm=0.,trans=0.,total=0.,extent=0.;
  for(int y=0;y<=1;y++)for(int x=0;x<=1;x++){
    ivec2 k=clamp(ivec2(floor(p))+ivec2(x,y),ivec2(0),dim-ivec2(1));
    vec2 st=(vec2(k)+.5)/vec2(dim);
    float neighbor=linearZ(textureLod(uDepth,st,0.).r);
    float dz=neighbor-z;
    float bilinear=(x==0?1.-frac.x:frac.x)*(y==0?1.-frac.y:frac.y);
    float diff=abs(dz)/(.074+.048*z);
    float w=bilinear/(1.+diff*diff);
    vec4 fog=texelFetch(uFog,k,0);
    vec3 light=decodeColor(fog.rgb);
    radiance+=w*light;trans+=w*fog.a;norm+=w;
    broad+=bilinear*light;total+=bilinear*fog.a;
    extent+=bilinear*min(91.,neighbor);
  }
  float k=smoothstep(.00014,.026,norm);
  vec3 filtered=(radiance+trans*color)/max(.000001,norm);
  // Extremely thin silhouettes may have no matching low-res taps.
  float fraction=min(1.,z/max(.1,extent));
  float path=1.-pow(max(.005,total),fraction);
  vec3 estimate=color*(1.-path)+broad*min(1.,path/max(.0001,1.-total));
  return mix(estimate,filtered,k);
}
float obscurance(vec2 uv,float z){
  float strength=0.,weight=.0001;
  #ifdef FAST
  for(int a=0;a<=1;a++)for(int b=0;b<=1;b++){
    vec2 tap=uv+(vec2(a,b)-.5)/uAOsize;
  #else
  for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){
    vec2 tap=uv+vec2(a,b)/uAOsize;
  #endif
    vec4 s=texture(uAO,tap);
    float diff=abs(round((s.g*128.-.5*s.b)*2.)*.5+s.b*.5-z);
    float w=exp(-diff*8./(1.+z*.046))/(1.+.49*float(a*a+b*b));
    strength+=(1.-s.r*s.a)*w;
    weight+=w;
  }
  return 1.-strength/weight;
}
// Trace a reflection ray against the current frame's depth field. Refine a hit
// by binary search. Rays that leave the camera frustum use the mirrored view.
vec4 traceRay(vec3 origin,vec3 dir,float jitter,out float hitDistance){
  hitDistance=0.;
  float stepSize=uQuality>2.5?.055:.115;
  float distance=(uQuality>2.5?.067:.131)+jitter*stepSize;
  float prev=.0;
  float offset=.0;
  #ifdef FAST
  const int steps=14;
  #else
  int steps=uQuality>2.5?49:27;
  #endif
  for(int i=0;i<steps;i++){
    vec4 clip=uVP*vec4(origin+dir*distance,1.);
    vec2 uv=.5+.5*clip.xy/clip.w;
    if(min(uv.x,uv.y)<.002||max(uv.x,uv.y)>.998||clip.w<.01)break;
    float sceneDepth=linearZ(textureLod(uDepth,uv,0.).x);
    float dz=clip.w-sceneDepth;
    if(dz>=.0 && dz<.19+stepSize*2.16&&prev<0.){
      float lo=offset,hi=distance;
      for(int j=0;j<6;j++){
        float mid=(lo+hi)*.5;
        vec4 q=uVP*vec4(origin+dir*mid,1.);
        vec2 t=q.xy/q.w*.5+.5;
        if(q.w>linearZ(textureLod(uDepth,t,0.).x)){hi=mid;uv=t;}else lo=mid;
      }
      hitDistance=hi;
      vec2 fade=1.-smoothstep(vec2(.351),vec2(.5),abs(uv-.5));
      return vec4(decodeColor(textureLod(uMain,uv,0.).rgb),fade.x*fade.y*.76);
    }
    prev=dz;
    offset=distance;
    distance+=stepSize;
    #ifdef FAST
    stepSize*=1.39;
    #else
    stepSize*=uQuality>2.5?1.13:1.213;
    #endif
  }
  return vec4(0.);
}
vec2 raindrop(vec2 p){
  vec2 cell=floor(p),xy=fract(p);
  float h=hash(cell);
  vec2 delta=xy-.26-.48*vec2(fract(h*317.04),fract(h*102.84));
  float age=fract(uTime*1.142+17.*h);
  float d=length(delta);
  float wave=sin((d-.25*age)*128.)*(1.-smoothstep(.017,.094,abs(d-.25*age)));
  return delta/(d+.01)*wave*(1.-age)*smoothstep(0.,.13,age);
}
vec3 reflectWater(vec3 diffuse,vec3 p,float micro,float z){
  vec3 ray=normalize(p-uEye);
  bool pool=micro>.9;
  float gloss=pool?1.:clamp(micro/.68,0.,1.);
  vec2 xy=p.xz;
  float j=fract(hash(floor(vUV*uSize))+.61803399*uFrame);
  float t=uTime;
  vec2 wave=vec2(textureLod(uNoise,xy*.172+t*.015,0.).r,textureLod(uNoise,xy.yx*.259-t*.018,0.).r)-.5;
  vec2 tiny=vec2(textureLod(uNoise,xy*.753,0.).r,textureLod(uNoise,xy.yx*1.842,0.).r)-.5;
  vec2 shift=wave*.0037+tiny*mix(.057,.0068,gloss);
  if(pool)shift=surfaceWave(xy,z).xz;
  if(uRain>.004&&z<42.)shift+=.056*uRain*(raindrop(xy*2.41)+raindrop(xy*3.31+17.13));
  vec3 N=normalize(vec3(shift.x,1.,shift.y));
  vec3 dir=reflect(ray,N);
  vec2 baseUV=vec2(vUV.x,1.-vUV.y);
  vec2 uv=baseUV+shift;
  // A reflected camera supplies geometry that is behind the viewer. Project
  // the wave ray into that depth map and intersect twice for parallax.
  if(uQuality>1.5){
    vec4 start=uWaterVP*vec4(p,1.),delta=uWaterVP*vec4(dir,0.);
    uv=baseUV;
    for(int i=0;i<2;i++){
      float depth=linearZ(textureLod(uWaterDepth,uv,0.).r);
      float travel=clamp((depth-start.w)/max(.1,delta.w),0.,112.);
      vec4 reflectPoint=start+delta*travel;
      vec2 lookup=reflectPoint.xy/max(.024,reflectPoint.w)*.5+.5;
      uv=mix(uv,lookup,i==0?.891:.721);
    }
    vec2 spill=abs(uv-.5);
    uv=mix(uv,baseUV, smoothstep(.482,.526,max(spill.x,spill.y)));
  }
  float roughLevel=pool?.124+1.26*length(shift):.12+4.42*(1.-gloss)+uRain*.692;
  float lod=uQuality>1.5?min(4.25,roughLevel*min(1.,z*.243+.19)):0.;
  vec3 mirror=decodeColor(textureLod(uReflection,uv,lod).rgb);
  float confidence=0.,hitDistance=0.;
  if(gloss>.28&&z<48.){
    vec4 hit=traceRay(p+vec3(0.,pool?.018:.029,0.),dir,j,hitDistance);
    confidence=hit.a*(1.-smoothstep(.25,2.31,lod))*(pool?.752:.862);
    mirror=mix(mirror,hit.rgb,confidence);
  }
  #ifndef FAST
  if(gloss>.038){
    float sceneZ=textureLod(uWaterDepth,uv,0.).r;
    float start=(uWaterVP*vec4(p,1.)).w;
    float projected=(uWaterVP*vec4(dir,0.)).w;
    float range=clamp((linearZ(sceneZ)-start)/max(.06,projected),0.,154.);
    bool sky=sceneZ>.999999;
    // A miss sees sky. Only ground-level haze lies in front of that sky.
    float leg=mix(sky?91.:range,hitDistance,confidence);
    if(uQuality>1.5){
      vec4 mist=integrateAir(p,dir,leg,sky,j,true);
      mirror=mirror*mist.a+mist.rgb;
    }else{
      mirror=air(mirror,p+dir*leg*.5,-dir,leg);
    }
  }
  #endif
  float f=pow(1.-sat(-dot(ray,N)),5.);
  float reflectivity=gloss*(pool?.052+.904*f:.096+.801*f);
  vec3 surface=mix(diffuse,mirror,reflectivity);
  return surface;
}
vec3 grade(vec3 c){
  // Soft highlight shoulder, warm black point and a restrained cyan shadow grade.
  float y=dot(c,vec3(.22,.694,.086));
  c=mix(vec3(y),c,1.09);
  // Night adjustment is strongest on dark surfaces. Keep lamp cores stable.
  float dim=(1.-uDay)*(1.-smoothstep(.046,.49,y));
  c*=mix(.994,1.014,uDay)*mix(1.,uNightGain,dim);
  c=max(c,vec3(0.));
  c=clamp((c*(2.2*c+.137))/(c*(2.12*c+.67)+.201),0.,1.);
  c=pow(c,vec3(.473,.474,.471));
  c=mix(c,c*c*(3.-2.*c),.176);
  vec3 black=mix(vec3(.018,.024,.033),vec3(.027,.045,.051),uDay);
  c=mix(black,vec3(1.,.991,.964),c);
  return c;
}
void main(){
  vec2 uv=vUV;
  vec4 layer=texture(uMain,uv);
  float depth=texture(uDepth,uv).r,z=linearZ(depth);
  vec3 color=decodeColor(layer.rgb);
  if(depth<.999999){
    if(uReflect>.5&&layer.a>.006)color=reflectWater(color,worldPos(uv,depth),layer.a,z);
    if(uShowAO>.5&&z<83.)color*=obscurance(uv,z);
  }
  if(uQuality>2.5){
    vec4 fog=texelFetch(uFog,ivec2(gl_FragCoord.xy),0);
    color=color*fog.a+decodeColor(fog.rgb);
  }else if(uQuality>.5)color=scatterAir(color,uv,z);
  vec4 bloom=texture(uBloom,uv);
  color+=decodeColor(bloom.rgb)*(uQuality>.5?.109+.313*uLamps:.081+.143*uLamps);
  color+=bloom.a*mix(vec3(.161,.156,.136),vec3(.347,.168,.072),uDusk);
  vec2 d=uv-.5;
  color*=1.-.419*dot(d,d);
  color=grade(color);
  if(uWeight>0.){
    vec3 previous=textureLod(uPrevious,uv,0.).rgb;
    // Leave a shorter history on moving water and wind-blown areas.
    float weight=layer.a>.01?min(.62,uWeight):uWeight;
    color=mix(color,previous,weight);
  }
  frag=vec4(color,.111*log2(z+1.));
}
