in vec2 vUV;
out vec4 frag;
uniform sampler2D uMain,uDepth,uAO,uBloom,uReflection;
uniform sampler2D uPrevious;
uniform float uWeight,uNightGain;
uniform vec2 uClip,uAOsize;
uniform float uShowAO,uReflect;
float linearZ(float d){
  return uClip.x*uClip.y/(uClip.y-d*(uClip.y-uClip.x));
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
    vec3 s=texture(uAO,tap).rgb;
    float diff=abs(round((s.g*128.-.5*s.b)*2.)*.5+s.b*.5-z);
    float w=exp(-diff*8./(1.+z*.046))/(1.+.49*float(a*a+b*b));
    strength+=(1.-s.r)*w;
    weight+=w;
  }
  return 1.-strength/weight;
}
// Trace a reflection ray against the current frame's depth field. Refine a hit
// by binary search. Rays that leave the camera frustum use the mirrored view.
vec4 traceRay(vec3 origin,vec3 dir,float jitter){
  float stepSize=.115;
  float distance=.131+jitter*stepSize;
  float prev=.0;
  float offset=.0;
  #ifdef FAST
  const int steps=14;
  #else
  const int steps=27;
  #endif
  for(int i=0;i<steps;i++){
    vec4 clip=uVP*vec4(origin+dir*distance,1.);
    vec2 uv=.5+.5*clip.xy/clip.w;
    if(min(uv.x,uv.y)<.002||max(uv.x,uv.y)>.998||clip.w<.01)break;
    float sceneDepth=linearZ(textureLod(uDepth,uv,0.).x);
    float dz=clip.w-sceneDepth;
    if(dz>=.0 && dz<.27+stepSize*2.5&&prev<0.){
      float lo=offset,hi=distance;
      for(int j=0;j<5;j++){
        float mid=(lo+hi)*.5;
        vec4 q=uVP*vec4(origin+dir*mid,1.);
        vec2 t=q.xy/q.w*.5+.5;
        if(q.w>linearZ(textureLod(uDepth,t,0.).x)){hi=mid;uv=t;}else lo=mid;
      }
      vec2 fade=1.-smoothstep(vec2(.351),vec2(.5),abs(uv-.5));
      return vec4(decodeColor(textureLod(uMain,uv,0.).rgb),fade.x*fade.y*.76);
    }
    prev=dz;
    offset=distance;
    distance+=stepSize;
    #ifdef FAST
    stepSize*=1.39;
    #else
    stepSize*=1.213;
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
  float j=hash(floor(vUV*uSize));
  float t=uTime;
  vec2 wave=vec2(noise(xy*.172+t*.015),noise(xy.yx*.259-t*.018))-.5;
  vec2 tiny=vec2(noise(xy*.753),noise(xy.yx*1.842))-.5;
  vec2 shift=wave*(pool?.054:.0025)+tiny*(pool?.017:mix(.031,.0048,gloss));
  if(uRain>.004 && z<42.)shift+=.059*uRain*(raindrop(xy*2.41)+raindrop(xy*3.31+17.13));
  vec3 N=normalize(vec3(shift.x,1.,shift.y));
  vec3 dir=reflect(ray,N);
  vec2 uv=vec2(vUV.x,1.-vUV.y)+shift;
  vec3 mirror=decodeColor(texture(uReflection,uv).rgb);
  if(gloss>.28&&z<48.){
    vec4 hit=traceRay(p+vec3(0.,.044,0.),dir,j);
    mirror=mix(mirror,hit.rgb,hit.a);
  }
  float f=pow(1.-sat(-dot(ray,N)),4.5);
  float reflectivity=gloss*(pool?.223+.723*f:.142+.76*f);
  return mix(diffuse,mirror,reflectivity);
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
  vec4 bloom=texture(uBloom,uv);
  color+=decodeColor(bloom.rgb)*(.081+.143*uLamps);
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
