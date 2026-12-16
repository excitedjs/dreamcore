uniform sampler3D uSunBounce;
uniform float uSunPhase,uBounceGain;
float skyWorld(vec3 p){
  return sat(1.-length(max(vec3(0.),abs(p-vec3(0.,12.,0.))-vec3(78.5,11.5,78.5)))/3.5);
}
vec4 probe(vec3 pos){
  vec3 uvw=(pos+vec3(82.,.085,82.))/vec3(164.,25.5,164.);
  vec4 gi=textureLod(uIrr,uvw,0.);
  gi.yzw*=gi.yzw;
  gi.zw=gi.zw/max(vec2(.038),1.-gi.zw);
  return mix(vec4(.84,.053,0.,0.),gi,skyWorld(pos));
}
// Nine coloured, ray-traced diffuse fields. Clamp within each 24-layer time
// slice so a roof cell can never filter into the next slice's ground floor.
vec3 bouncedSun(vec3 pos,vec3 normal){
  vec3 st=(pos+vec3(82.,0.,82.))/vec3(164.,25.5,164.);
  st=clamp(st,vec3(.5/96.,.5/24.,.5/96.),vec3(95.5/96.,23.5/24.,95.5/96.));
  float phase=floor(uSunPhase);
  vec3 a=textureLod(uSunBounce,vec3(st.x,(phase+st.y)/9.,st.z),0.).rgb;
  vec3 b=textureLod(uSunBounce,vec3(st.x,(min(phase+1.,8.)+st.y)/9.,st.z),0.).rgb;
  return mix(a*a,b*b,fract(uSunPhase))*(.391-.152*normal.y)*skyWorld(pos)*uBounceGain;
}
// The room remains visible through the pane. Exterior radiance is gathered
// once from the outward ray, with a separate normal and reflectance per pixel.
vec3 windowInterior(vec3 room,float recess,float emission,float fres){
  float on=smoothstep(.121,.985,uLamps*1.23+emission*.426-.274);
  vec3 behind=room*(uFill*.706+vec3(.101,.122,.141)*uDay);
  behind+=(room*.813+vec3(.231,.158,.083))*vec3(1.39,.889,.429)*on*emission;
  return behind*(1.-.66*fres)*recess+vec3(.024,.021,.016)*uDay;
}
