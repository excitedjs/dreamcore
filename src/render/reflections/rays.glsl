out vec4 frag;
uniform vec2 uRaySize,uClip;
uniform sampler2D uMain,uDepth,uSurface;
float cameraDistance(vec2 uv){
  float depth=textureLod(uDepth,uv,0.).x;
  return uClip.x*uClip.y/(uClip.y-depth*(uClip.y-uClip.x));
}
// A small depth-field ray marcher for the low setting and for rays whose
// traversal budget ran out before the nearest surface was established.
vec4 screenHit(vec3 origin,vec3 d,float jitter,out float travel){
  float stride=.093,t=.068+jitter*stride;
  float prev=0.,last=0.;
  travel=0.;
  for(int i=0;i<23;i++){
    vec4 clip=uVP*vec4(origin+d*t,1.);
    if(clip.w<=uClip.x)break;
    vec2 uv=.5+.5*clip.xy/clip.w;
    if(max(abs(uv.x-.5),abs(uv.y-.5))>.498)break;
    float delta=clip.w-cameraDistance(uv);
    if(prev<0.&&delta>=0.&&delta<.13+stride*1.72){
      float lo=last,hi=t;
      for(int j=0;j<5;j++){
        float mid=.5*(lo+hi);
        vec4 q=uVP*vec4(origin+d*mid,1.);
        vec2 st=.5+.5*q.xy/q.w;
        if(q.w>=cameraDistance(st)){
          hi=mid;
          uv=st;
        }else lo=mid;
      }
      vec2 fade=1.-smoothstep(vec2(.421),vec2(.497),abs(uv-.5));
      travel=hi;
      return vec4(decodeColor(textureLod(uMain,uv,0.).rgb),fade.x*fade.y);
    }
    prev=delta;last=t;
    t+=stride;
    stride*=1.253;
  }
  return vec4(0.);
}
vec3 environmentRay(vec3 origin,vec3 d){
  float floorWeight=1.-smoothstep(-.147,.009,d.y);
  vec3 terrain=uFill*vec3(.14,.127,.112)+vec3(.011,.009,.008)*uLamps;
  if(floorWeight>.999)return terrain;
  return mix(skyRadiance(origin,d),terrain,floorWeight);
}
vec3 reflectedRadiance(vec3 origin,vec3 dir,float eyeRange,float rough,float jitter){
  float travel=0.;
  bool skyHit=true;
  vec3 incoming;
  #ifdef WORLD_RAYS
  RayHit hit;
  bool complete;
  float cone=1.09/uRaySize.y+.013*rough*rough;
  if(traceGeometry(origin,dir,eyeRange,cone,hit,complete)){
    travel=hit.t;
    skyHit=false;
    incoming=shadeHit(hit,origin+dir*hit.t,dir);
  }else if(complete){
    incoming=environmentRay(origin,dir);
  }else{
  #endif
    vec4 screen=screenHit(origin,dir,jitter,travel);
    skyHit=screen.a<.004;
    incoming=screen.rgb;
    if(screen.a<.999)incoming=mix(environmentRay(origin,dir),incoming,screen.a);
  #ifdef WORLD_RAYS
  }
  #endif
  // Camera geometry is fog-free. The full-resolution composite handles
  // the eye leg separately, after adding this radiance.
  if(skyHit)travel=91.;
  #ifdef WORLD_RAYS
  if(uQuality>1.5){
    vec4 mediumLight=integrateAir(origin,dir,travel,skyHit,jitter,true);
    return incoming*mediumLight.a+mediumLight.rgb;
  }
  #endif
  return air(incoming,origin+dir*travel*.5,-dir,travel);
}
const ivec2 offsets[8]=ivec2[8](
  ivec2(-1,0),ivec2(1,0),ivec2(0,-1),ivec2(0,1),
  ivec2(-1,-1),ivec2(1,1),ivec2(-1,1),ivec2(1,-1)
);
void main(){
  ivec2 basePixel=rayPixel(ivec2(gl_FragCoord.xy),ivec2(uRaySize));
  ivec2 pixel=basePixel;
  vec4 extra=texelFetch(uSurface,pixel,0);
  if(rayTag(extra)==0){
    // A thin railing or bottle may fall between the subsampled ray centres.
    // Record the offset so the full resolution pass never borrows across it.
    for(int i=0;i<8;i++){
      ivec2 q=clamp(basePixel+offsets[i],ivec2(0),ivec2(uSize)-1);
      vec4 candidate=texelFetch(uSurface,q,0);
      if(rayTag(candidate)!=0){extra=candidate;pixel=q;break;}
    }
  }
  if(rayTag(extra)==0){
    frag=vec4(0.);
    return;
  }
  vec2 uv=(vec2(pixel)+.5)/uSize;
  vec3 p=worldPos(uv,texelFetch(uDepth,pixel,0).r);
  vec3 incoming=p-uEye;
  float eyeRange=length(incoming);
  incoming/=max(.0001,eyeRange);
  vec3 normal=rayNormal(extra);
  if(dot(incoming,normal)>0.)normal=-normal;
  vec3 dir=reflect(incoming,normal);
  // A bounded cone around the specular ray. The film sequence rotates the
  // samples without making the lower settings sparkle on stationary frames.
  float jitter=fract(hash(gl_FragCoord.xy)+.61803399*uFrame);
  float angle=6.28318530718*fract(hash(gl_FragCoord.yx+13.123)+.381966*uFrame);
  float spread=extra.z*extra.z*.189*sqrt(jitter);
  vec3 tangent=normalize(cross(dir,abs(dir.y)<.922?vec3(0.,1.,0.):vec3(1.,0.,0.)));
  dir=normalize(dir+spread*(cos(angle)*tangent+sin(angle)*cross(dir,tangent)));
  dir=normalize(dir+normal*max(.0,.001-dot(dir,normal)));
  int kind=rayKind(extra);
  if(kind==ROAD)p=atWaterline(p,-incoming,float(rayTag(extra)>>3)*WATER_STEP);
  if(kind==ROAD||kind==POOL){
    normal=vec3(0.,1.,0.);
    dir.y=max(.001,dir.y);
    dir=normalize(dir);
  }
  float bias=clamp(.0037+.000006*eyeRange*eyeRange,.0037,.063);
  vec3 color=reflectedRadiance(p+normal*bias,dir,eyeRange,extra.z,jitter);
  ivec2 delta=pixel-basePixel;
  frag=vec4(encodeColor(color),float(5+delta.x+3*delta.y)/255.);
}
