// Append after common.glsl. The packed light count is zero outside q3.
const int practicalCapacity=6;
const float practicalNear=.125;
uniform int uPracticalCount;
uniform sampler2D uPracticalAtlas;
uniform vec4 uPracticalSources[practicalCapacity]; // position, radiant intensity
uniform vec4 uPracticalOptics[practicalCapacity];  // inverse range squared, kind, fade, aperture radius
uniform vec4 uPracticalTiles[practicalCapacity];   // viewport origin, projection scale, depth scale
uniform vec4 uPracticalAtlasSize;                  // atlas texel size, viewport fraction

const vec2 practicalDisk[8]=vec2[8](
  vec2(.34,.24),vec2(-.47,.18),vec2(.08,-.58),vec2(.21,.69),
  vec2(-.80,-.22),vec2(.81,-.29),vec2(-.44,.82),vec2(.42,-.86)
);

vec3 practicalColor(float kind){
  return mix(vec3(1.,.535,.205),vec3(.81,1.,.87),kind);
}

float practicalBeam(vec3 delta,float intensity,vec4 optics,out vec3 L){
  float depth=-delta.y;
  float distance2=dot(delta,delta);
  float edge=1.-distance2*optics.x;
  float outer=mix(.43,.35,optics.y);
  if(depth<=practicalNear||edge<=0.||depth*depth<=outer*outer*distance2)return 0.;
  L=-delta*inversesqrt(distance2);
  float cone=smoothstep(outer,mix(.82,.73,optics.y),L.y);
  // Finite-source softening near the fixture and inverse-square falloff beyond it.
  float attenuation=intensity/(distance2+.48+.37*intensity);
  return optics.z*cone*edge*edge*attenuation*smoothstep(practicalNear,.25,depth);
}

vec2 practicalUV(vec3 delta,vec4 tile,float invDepth){
  // Downward camera with world -Z pointing up in the image.
  vec2 uv=vec2(.5)+vec2(delta.x,-delta.z)*(tile.z*invDepth);
  vec2 margin=10.5*uPracticalAtlasSize.xy;
  return tile.xy+clamp(uv*uPracticalAtlasSize.zw,margin,uPracticalAtlasSize.zw-margin);
}

float practicalCompare(vec2 center,float ref,vec2 offset,vec2 slope){
  return pcf(uPracticalAtlas,center+offset*uPracticalAtlasSize.xy,ref+dot(slope,offset),1./uPracticalAtlasSize.xy);
}

float practicalDepth(float depth,float scale){
  return scale*(1./practicalNear-1./max(practicalNear,depth));
}

float practicalBlocker(vec2 uv,vec2 offset,vec2 slope,float depth,float scale,float gap){
  // Thresholds in metres, projected into the perspective depth buffer.
  float ref=practicalDepth(depth-gap,scale);
  return 1.-practicalCompare(uv,ref,offset,slope);
}

float practicalSurfaceShadow(vec3 delta,vec3 N,vec4 tile,float nl,float apparentRadius){
  float depth=-delta.y,invDepth=1./depth;
  vec2 uv=practicalUV(delta,tile,invDepth);
  float metresPerTexel=(depth*uPracticalAtlasSize.x)/(tile.z*uPracticalAtlasSize.z);
  float bias=.004+(.006+.44*metresPerTexel)*(1.-nl);
  float receiver=depth-bias;
  float ref=practicalDepth(receiver,tile.w);
  // Inverse depth on the receiver plane is linear in projected XY. Limit
  // the slope at grazing angles, where the shading normal is less reliable.
  vec2 slope=vec2(N.x,-N.z)*(tile.w*metresPerTexel*invDepth/max(.19*length(delta),-dot(N,delta)));
  float centre=practicalCompare(uv,ref,vec2(0.),slope);

  // Four comparison thresholds estimate the separation behind a blocker.
  // This keeps contact edges tight using only the comparison sampler.
  float search=clamp(.85+.32*apparentRadius/metresPerTexel,1.1,4.1);
  float gap=.18*practicalBlocker(uv,vec2(.56,.27)*search,slope,receiver,tile.w,.09)
           +.44*practicalBlocker(uv,vec2(-.73,.36)*search,slope,receiver,tile.w,.40)
           +.86*practicalBlocker(uv,vec2(-.23,-.91)*search,slope,receiver,tile.w,1.05)
           +1.68*practicalBlocker(uv,vec2(.46,-.32)*search,slope,receiver,tile.w,2.30);
  float radius=clamp(.58+apparentRadius*gap/(max(depth-gap,.24)*metresPerTexel),.58,9.5);
  if(radius<=.61)return centre;
  float lit=centre*2.;
  for(int j=0;j<8;j++)lit+=practicalCompare(uv,ref,practicalDisk[j]*radius,slope);
  return mix(centre,lit*.1,smoothstep(.61,1.2,radius));
}

// Add to linear surface color. N and V are unit vectors, base is linear albedo.
vec3 lampDirect(vec3 p,vec3 N,vec3 V,float rough,vec3 base,out vec2 covered){
  covered=vec2(0.);
  vec3 sum=vec3(0.);
  float nv=max(.035,dot(N,V));
  float alpha=max(.028,rough*rough);
  for(int i=0;i<practicalCapacity;i++){
    if(i>=uPracticalCount)break;
    vec4 source=uPracticalSources[i],optics=uPracticalOptics[i];
    vec3 delta=p-source.xyz,L;
    float energy=practicalBeam(delta,source.w,optics,L);
    if(energy<.0001)continue;
    // Shadowed direct lighting progressively replaces the blurred lamp field
    // inside the cone. The weight also follows the cache residency fade.
    covered+=energy*vec2((1.-optics.y)*.556,optics.y*.725);
    float nl=dot(N,L);
    if(nl<=0.)continue;
    float aperture=optics.w;
    float shadow=practicalSurfaceShadow(delta,N,uPracticalTiles[i],nl,aperture);
    if(shadow<=0.)continue;

    vec3 H=V+L;
    H*=inversesqrt(max(1.e-5,dot(H,H)));
    float nh=sat(dot(N,H)),f=1.-sat(dot(V,H));
    float a2=min(1.,alpha*alpha+aperture*aperture/dot(delta,delta));
    float d=1.+nh*nh*(a2-1.);
    float D=a2/(PI*d*d);
    float gv=nl*sqrt(nv*nv*(1.-a2)+a2);
    float gl=nv*sqrt(nl*nl*(1.-a2)+a2);
    float F=.038+.962*f*f*f*f*f;
    float spec=min(.48,F*D*.5/max(.002,gv+gl));
    sum+=practicalColor(optics.y)*(energy*nl*shadow)*(base*(.962/PI)+spec);
  }
  return sum*uLamps*1.38;
}

// Incident light with a mild forward phase. The caller applies density,
// extinction and the ray step; viewDir points from the eye toward the sample.
void cameraLampMediumOne(int i,vec3 p,vec3 viewDir,inout vec3 sum){
  vec4 source=uPracticalSources[i],optics=uPracticalOptics[i];
  vec3 delta=p-source.xyz,L;
  float energy=practicalBeam(delta,source.w,optics,L);
  if(energy<.00025)return;
  vec4 tile=uPracticalTiles[i];
  float invDepth=-1./delta.y;
  vec2 uv=practicalUV(delta,tile,invDepth);
  float depth=practicalDepth(-delta.y-.012,tile.w);
  float visible=testDepth(uPracticalAtlas,vec3(uv,depth));
  float forward=max(0.,dot(viewDir,L));
  forward*=forward;
  sum+=practicalColor(optics.y)*(energy*visible*(.38+.62*forward*forward));
}
vec3 lampMedium(vec3 p,vec3 viewDir){
  vec3 sum=vec3(0.);
#ifdef CAMERA_SCATTERING
  if(uPracticalCount>0)cameraLampMediumOne(0,p,viewDir,sum);
  if(uPracticalCount>1)cameraLampMediumOne(1,p,viewDir,sum);
  if(uPracticalCount>2)cameraLampMediumOne(2,p,viewDir,sum);
  if(uPracticalCount>3)cameraLampMediumOne(3,p,viewDir,sum);
  if(uPracticalCount>4)cameraLampMediumOne(4,p,viewDir,sum);
  if(uPracticalCount>5)cameraLampMediumOne(5,p,viewDir,sum);
#else
  for(int i=0;i<practicalCapacity;i++){
    if(i>=uPracticalCount)break;
    cameraLampMediumOne(i,p,viewDir,sum);
  }
#endif
  return sum;
}
