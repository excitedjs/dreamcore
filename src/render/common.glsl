precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;


uniform float uTime, uDay, uDusk, uLamps, uWet, uRain, uCloud, uMist, uQuality;
uniform float uFrame;
uniform float uSeededV3,uTerrainHorizon,uHazeGain;
uniform vec3 uDistrict; // Wrapped tile offset (xz), then active radius. Zero in Dongfeng.
uniform vec3 uSun, uMoon, uLight, uKey, uFill, uHaze, uEye;
uniform vec2 uSize;
uniform mat4 uInvVP, uVP, uLightVP;
uniform sampler2D uMoonTex;
uniform sampler3D uIrr;
uniform sampler2D uCloudPrevious,uCloudNext;
uniform float uCloudBlend;
uniform vec2 uWindDelta;
// The seeded atlas contains a padded branch spray at this reserved rectangle.
// Use the same card-to-atlas mapping in color, pre-depth and shadow passes.
vec2 proxyFoliageUV(vec2 uv){
  return mix(vec2(.36328125,.1953125),vec2(.39453125,.2265625),uv);
}
// Lambert equal-area hemisphere. No meridian cut or polar singularity.
vec2 domeCoord(vec3 dir){
  return .5+.483*dir.xz*inversesqrt(1.+max(.0,dir.y));
}
vec4 cloudsAt(vec3 dir){
  vec3 wind=vec3(.0075,.0,-.00315)*max(.042,dir.y)*.562;
  vec2 uv0=domeCoord(normalize(dir+wind*uWindDelta.x));
  vec2 uv1=domeCoord(normalize(dir+wind*uWindDelta.y));
  return mix(textureLod(uCloudPrevious,uv0,0.),textureLod(uCloudNext,uv1,0.),uCloudBlend);
}
// The hemispherical optical-depth field is projected onto the middle of
// the cloud layer, about 1.5 km above the estate. Use the same projection for
// the visible sky and the source of a directional light anywhere in the world.
vec3 cloudDirection(vec3 origin,vec3 ray){
  vec2 q=(origin.xz*ray.y-origin.y*ray.xz)/1490.;
  return normalize(ray+vec3(q.x,0.,q.y)*smoothstep(.008,.086,ray.y));
}
float sunTransmission(vec3 p){
  if(uSun.y<=.001)return 1.;
  vec3 ray=cloudDirection(p,uSun);
  vec2 shade=cloudsAt(ray).rg;
  if(uQuality>2.5&&shade.x>.018&&shade.x<.987){
    // Filter the solar disc at cloud edges. The cone greatly reduces
    // shimmer in the shadows of thin, moving clouds.
    vec3 up=abs(ray.y)<.999?vec3(0.,1.,0.):vec3(1.,0.,0.);
    vec3 a=normalize(cross(ray,up))*.00424;
    vec3 b=cross(ray,a);
    shade=.36*shade+.16*(cloudsAt(ray+a).rg+cloudsAt(ray-a).rg+
                         cloudsAt(ray+b).rg+cloudsAt(ray-b).rg);
  }
  float block=smoothstep(.023,.991,shade.x);
  // Sky fill is separate. A residual diffuse lobe survives a thin cloud.
  return 1.-block*(.806-.139*shade.y-.127*uCloud);
}
const float PI = 3.14159265359;
float sat(float a){ return clamp(a,0.,1.); }
vec3 sq(vec3 a){return a*a;}
float hash(vec2 p){
  vec3 d=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  d+=dot(d,d.yzx+33.33);
  return fract((d.x+d.y)*d.z);
}
float testDepth(sampler2D map,vec3 sc){
  return step(sc.z,textureLod(map,sc.xy,0.).r);
}
// Manual bilinear PCF. The raw depth is shared with blocker searches in the
// same shader. No implicit texture gradients inside a visibility loop.
float pcf(sampler2D map,vec2 uv,float z,vec2 size){
  vec2 p=uv*size-.5,a=fract(p);
  ivec2 o=ivec2(clamp(floor(p),vec2(0.),size-2.));
  vec4 d=vec4(texelFetch(map,o,0).x,texelFetch(map,o+ivec2(1,0),0).x,
              texelFetch(map,o+ivec2(0,1),0).x,texelFetch(map,o+ivec2(1,1),0).x);
  vec4 vis=step(vec4(z),d);
  return mix(mix(vis.x,vis.y,a.x),mix(vis.z,vis.w,a.x),a.y);
}
vec3 worldPos(vec2 uv,float d){
  vec4 p=uInvVP*vec4(uv*2.-1.,d*2.-1.,1.);
  return p.xyz/p.w;
}
vec3 horizon(vec3 V){
  float forward=pow(max(dot(V,uSun),0.),8.);
  return uHaze+vec3(1.,.61,.32)*forward*uDusk*(1.-uCloud)*.20;
}
vec3 air(vec3 col,vec3 p,vec3 view,float dist){
  float haze=mix(.0025,.0042,uDusk)+uRain*.012+uMist*.034;
  float factor=(.52+.48*exp(-max(p.y,0.)*.079))*haze*max(0.,dist-3.4);
  float mixAir=1.-exp(-factor*(.678+dist*.0046));
  vec3 fog=horizon(-view);
  return mix(col,fog,mixAir);
}
// The volumetric pass covers the first 91 m. Continue through the regional
// aerosol layer analytically, letting higher ridges retain more contrast.
vec3 terrainAir(vec3 color,vec3 p,float dist){
  vec3 ray=(p-uEye)/max(.001,dist);
  float altitude=max(0.,p.y-uEye.y);
  float boundaryLayer=.42+.58*exp(-altitude*.009);
  float density=(.00074+.00103*uCloud+.00094*uDusk)*boundaryLayer
               +.0074*uRain+.013*uMist;
  float transmission=exp(-max(0.,dist-91.)*density*uHazeGain);
  return mix(horizon(ray),color,transmission);
}
// A bounded encoding lets all passes run with 8-bit color attachments.
vec3 encodeColor(vec3 x){ x=max(vec3(0.),x); return sqrt(x/(1.+x)); }
vec3 decodeColor(vec3 x){ x*=x; return x/max(1.-x,vec3(.008)); }
