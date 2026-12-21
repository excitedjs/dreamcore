in vec2 vUV;
out vec4 frag;
uniform sampler2D uMain,uDepth,uAO,uBloom,uFog;
uniform sampler2D uPrevious,uSurface,uRays;
uniform float uWeight,uNightGain,uHistoryDepth;
uniform vec2 uClip,uAOsize;
uniform float uShowAO,uReflect;
#ifndef FAST
uniform sampler2D uLocalGI;
uniform float uIndirectGain;
vec3 diffuseExchange(vec2 uv,float z,vec3 base){
  ivec2 dims=textureSize(uLocalGI,0);
  vec2 p=uv*vec2(dims)-.5;
  ivec2 center=ivec2(round(p));
  vec3 flux=vec3(0.);
  float weight=.12;
  float guide=log2(1.+z)/5.25;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    ivec2 k=clamp(center+ivec2(x,y),ivec2(0),dims-1);
    vec4 tap=texelFetch(uLocalGI,k,0);
    vec2 d=vec2(k)-p;
    float dz=(tap.a-guide)*125.;
    float w=exp2(-1.05*dot(d,d)-dz*dz);
    flux+=decodeColor(tap.rgb)*w;
    weight+=w;
  }
  // Estimate receiver colour from the existing diffuse pass. Limit
  // reflectance, including on emitters and wet specular highlights.
  vec3 rho=clamp(.83*sqrt(max(base,vec3(0.))),.075,.58);
  return flux*rho/weight;
}
#endif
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
    float dz=uTerrainHorizon>.5?min(91.,neighbor)-min(91.,z):neighbor-z;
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
// Upsample the one-bounce radiance with the actual receiver at each tap.
// Ignore an adjacent wall, a differently oriented pane or the far side of
// a railing even if a bilinear filter would give that tap a large weight.
vec3 resolveRay(vec3 color,vec2 uv,float z,float amount){
  vec4 extra=texelFetch(uSurface,ivec2(gl_FragCoord.xy),0);
  int kind=rayKind(extra);
  if(kind==0)return color;
  vec3 normal=rayNormal(extra);
  ivec2 dims=textureSize(uRays,0);
  vec2 q=uv*vec2(dims)-.5;
  ivec2 corner=ivec2(floor(q));
  vec2 f=fract(q);
  vec3 sum=vec3(0.);
  float weight=0.;
  bool level=kind==ROAD||kind==POOL;
  for(int i=0;i<4;i++){
    ivec2 offset=ivec2(i&1,i>>1);
    ivec2 k=clamp(corner+offset,ivec2(0),dims-1);
    vec4 tap=texelFetch(uRays,k,0);
    int code=int(tap.a*255.+.5)-1;
    if(code<0)continue;
    ivec2 anchor=rayPixel(k,dims)+ivec2(code%3-1,code/3-1);
    vec4 surface=texelFetch(uSurface,anchor,0);
    if(rayKind(surface)!=kind)continue;
    float agreement=dot(normal,rayNormal(surface));
    if(agreement<.74)continue;
    float tapZ=linearZ(texelFetch(uDepth,anchor,0).x);
    float dz=abs(tapZ-z)/(.032+z*(level?.092:.026));
    float dn=max(.0,1.-agreement)*(level?256.:26.);
    vec2 axis=1.-abs(f-vec2(offset));
    float w=max(.002,axis.x*axis.y)/(1.+dz*dz+dn*dn);
    sum+=decodeColor(tap.rgb)*w;
    weight+=w;
  }
  if(weight<.0001)return color;
  vec3 light=sum/weight;
  amount*=smoothstep(.0001,.018,weight);
  if(level)return mix(color,light,amount);
  if(kind==WINDOW)return color+vec3(.894,.984,1.)*light*amount;
  if(kind==BOTTLE)return color+vec3(.932,1.,.949)*light*amount;
  return color+light*amount;
}
vec3 grade(vec3 c){
  // 1990s natural Chinese summer documentary film print: restrained saturation,
  // gentle shadow lift, soft midtone contrast, subtle warm paper highlights & cool-slate shadows.
  float y=dot(c,vec3(.22,.694,.086));
  c=mix(vec3(y),c,mix(.80,.73,uDay));
  // Night adjustment is strongest on dark surfaces. Keep lamp cores stable.
  float dim=(1.-uDay)*(1.-smoothstep(.046,.49,y));
  c*=mix(.985,1.005,uDay)*mix(1.,uNightGain,dim);
  c=max(c,vec3(0.));
  c=clamp((c*(2.04*c+.162))/(c*(2.04*c+.75)+.228),0.,1.);
  c=pow(c,vec3(.486,.484,.478));
  c=mix(c,c*c*(3.-2.*c),.065);
  vec3 black=mix(vec3(.024,.029,.035),vec3(.044,.050,.052),uDay);
  vec3 white=mix(vec3(.955,.948,.920),vec3(.960,.948,.910),uDay);
  c=mix(black,white,c);
  return c;
}
void main(){
  vec2 uv=vUV;
  vec4 layer=texture(uMain,uv);
  float depth=texture(uDepth,uv).r,z=linearZ(depth);
  vec3 color=decodeColor(layer.rgb);
  if(depth<.999999){
    #ifndef FAST
    if(uIndirectGain>0.&&z<36.)color+=uIndirectGain*diffuseExchange(uv,z,color);
    #endif
    if(uReflect>.5&&layer.a>.006)color=resolveRay(color,uv,z,layer.a);
    if(uShowAO>.5&&z<83.)color*=obscurance(uv,z);
    // Fade only the outermost proxy ring into the lower sky so distant mountain ridges
    // and hillside towns stay crisp and legible instead of disappearing into a near fog wall.
    if(uTerrainHorizon>.5){
      if(z>60.&&rayTag(texelFetch(uSurface,ivec2(gl_FragCoord.xy),0))!=8){
        vec3 p=worldPos(uv,depth);
        color=terrainAir(color,p,length(p-uEye));
      }
    }else if(uDistrict.z>0.&&z>70.){
      vec3 p=worldPos(uv,depth);
      float reach=length(p.xz-uEye.xz);
      float fade=max(smoothstep(.66,.98,reach/uDistrict.z),
                     smoothstep(.84,1.,max(abs(p.x),abs(p.z))/uDistrict.z));
      fade*=mix(1.,.74,smoothstep(16.,58.,p.y));
      color=mix(color,horizon(normalize(p-uEye)),fade);
    }
  }
  if(uQuality>2.5){
    vec4 fog=texelFetch(uFog,ivec2(gl_FragCoord.xy),0);
    color=color*fog.a+decodeColor(fog.rgb);
  }else if(uQuality>.5)color=scatterAir(color,uv,z);
  else if(depth<.999999){
    vec3 p=worldPos(uv,depth);
    float dist=length(p-uEye);
    if(uTerrainHorizon>.5){
      float nearFog=1.-smoothstep(480.,1800.,dist);
      color=mix(color,air(color,p,normalize(uEye-p),min(91.,dist)),nearFog);
    }else color=air(color,p,normalize(uEye-p),dist);
  }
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
  frag=vec4(color,uHistoryDepth*log2(z+1.));
}
