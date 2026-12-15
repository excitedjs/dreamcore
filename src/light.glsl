in vec2 vUV;
uniform sampler2D uMain,uDepth,uFog;
uniform sampler2D uShadow;
uniform sampler3D uIrr;
// A second integration follows the occluded lamp field, preserving warm
// sodium light separately from the cooler fluorescent shop lights.
vec3 lampFog(vec2 uv){
  if(uLamps<.015)return vec3(0.);
  vec3 view=worldPos(uv,textureLod(uDepth,uv,0.).r)-uEye;
  float distance=length(view);
  float count=uQuality<.5?8.:uQuality>2.5?48.:uQuality>1.5?24.:16.;
  float stride=min(distance,52.)/count;
  vec3 extent=vec3(164.,25.5,164.);
  vec3 eye=(uEye+vec3(82.,.085,82.))/extent;
  vec3 dir=view/(max(.01,distance)*extent);
  vec2 glow=vec2(0.);
  float start=fract(52.982*fract(dot(gl_FragCoord.yx,vec2(.06711056,.00583715))));
  start=fract(start+.61803399*uFrame);
  for(int i=0;i<48;i++){
    if(float(i)>=count)break;
    float t=(float(i)+start)*stride;
    vec3 q=eye+dir*t;
    if(any(greaterThan(abs(q-.5),vec3(.5))))continue;
    vec2 sampleLight=textureLod(uIrr,q,0.).zw;
    vec2 energy=sampleLight*sampleLight;
    energy=min(vec2(2.1),energy/max(vec2(.12),1.-energy));
    glow+=energy*smoothstep(vec2(.014),vec2(.379),energy)*exp(-t*(.028+.031*uMist));
  }
  vec3 color=vec3(1.,.518,.186)*glow.x+vec3(.61,.919,.856)*glow.y;
  return color*stride*uLamps*(.019+.038*uRain+.066*uMist);
}
out vec4 frag;
// Integrate direct light along the visible portion of a camera ray. Terrain,
// trees, wires and roofs occlude individual samples in the sun's depth field.
float shafts(vec2 v){
  if(uCloud>.978||uSun.y<=.0)return 0.;
  float d=textureLod(uDepth,v,0.).r;
  vec3 ray=worldPos(v,d)-uEye;
  float total=length(ray);
  vec3 dir=ray/max(total,.01);
  float phase=clamp(dot(dir,uSun),-1.,1.);
  float forward=.071+.211*pow(max(.0,phase),3.)+.718*pow(max(.0,phase),14.);
  float march=min(62.,total);
  vec3 p0=(uLightVP*vec4(uEye,1.)).xyz*.5+.5;
  vec3 delta=(uLightVP*vec4(dir,0.)).xyz*.5;
  float stride=march/(uQuality<.5?8.:uQuality<1.5?16.:uQuality<2.5?24.:56.);
  float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float optical=0.;
  offset=fract(offset+.61803399*uFrame);
  for(int i=0;i<56;i++){
    float dist=(float(i)+offset)*stride;
    if(dist>=march)break;
    vec3 sc=p0+delta*dist;
    if(max(abs(sc.x-.5),abs(sc.y-.5))>=.498)break;
    float sun=testDepth(uShadow,sc);
    float height=max(0.,uEye.y+dist*dir.y);
    float sigma=exp(-height*.069-dist*.016);
    optical+=sun*sigma;
  }
  float column=optical*stride*.0315;
  return clamp(sunTransmission(uEye)*column*forward*1.37*(1.-uCloud*.86)*uDay*smoothstep(.0,.07,uSun.y),0.,1.);
}
void main(){
  vec2 v=vUV,d=vec2(uQuality>.5?1.345:2.66)/uSize;
  vec3 lit=vec3(0.);
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
    vec3 c=decodeColor(texture(uMain,v+vec2(x,y)*d).rgb);
    float luma=dot(c,vec3(.25,.611,.139));
    float level=uQuality>.5?mix(.293,.844,uDay):.79;
    lit+=min(vec3(13.),c)*smoothstep(level,level*2.08,luma);
  }
  if(uQuality<.5)frag=vec4(encodeColor(lit/9.+lampFog(v)),shafts(v));
  else{
    float trans=textureLod(uFog,v,0.).a;
    frag=vec4(encodeColor(lit*(.046+.065*trans)),0.);
  }
}
