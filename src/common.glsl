precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;
precision highp sampler2DShadow;

uniform float uTime, uDay, uDusk, uLamps, uWet, uRain, uCloud, uMist, uQuality;
uniform vec3 uSun, uMoon, uLight, uKey, uFill, uHaze, uEye;
uniform vec2 uSize;
uniform mat4 uInvVP, uVP, uLightVP;
uniform sampler2D uMoonTex,uNoise;
uniform sampler2D uCloudPrevious,uCloudNext;
uniform float uCloudBlend;
uniform vec2 uWindDelta;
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
const float PI = 3.14159265359;
float sat(float a){ return clamp(a,0.,1.); }
vec3 sq(vec3 a){return a*a;}
float hash(vec2 p){
  vec3 d=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  d+=dot(d,d.yzx+33.33);
  return fract((d.x+d.y)*d.z);
}
float noise(vec2 p){return texture(uNoise,p).r;}
vec3 worldPos(vec2 uv,float d){
  vec4 p=uInvVP*vec4(uv*2.-1.,d*2.-1.,1.);
  return p.xyz/p.w;
}
vec3 horizon(vec3 V){
  float forward=pow(max(dot(V,uSun),0.),8.);
  return uHaze+vec3(1.,.46,.16)*forward*uDusk*(1.-uCloud)*.315;
}
vec3 air(vec3 col,vec3 p,vec3 view,float dist){
  float haze=mix(.00354,.00588,uDusk)+uRain*.012+uMist*.034;
  float factor=(.52+.48*exp(-max(p.y,0.)*.079))*haze*max(0.,dist-3.4);
  float mixAir=1.-exp(-factor*(.678+dist*.0046));
  vec3 fog=horizon(-view);
  return mix(col,fog,mixAir);
}
// A bounded encoding lets all passes run with 8-bit color attachments.
vec3 encodeColor(vec3 x){ x=max(vec3(0.),x); return sqrt(x/(1.+x)); }
vec3 decodeColor(vec3 x){ x*=x; return x/max(1.-x,vec3(.008)); }
