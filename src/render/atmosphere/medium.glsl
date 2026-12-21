uniform sampler3D uCloudVolume;
uniform sampler2D uShadow,uNearShadow;
uniform mat4 uNearVP;
uniform vec3 uNearCenter;
uniform float uShaftGain;
float aerosolPhase(float c,float g){
  float a=max(.0001,1.+g*g-2.*g*c);
  return (1.-g*g)*inversesqrt(a)/a;
}
float airmass(vec3 p,vec3 advect){
  // Damp cool air gathers in low areas. Large patches drift together and
  // finer curls follow a sheared wind towards the end of the avenue.
  float y=max(0.,p.y);
  if(uDistrict.z>0.)p.xz=mod(p.xz+uDistrict.xy+576.,1152.)-576.;
  vec3 q=p+advect*(1.+.27*min(y*.19,1.));
  vec2 a=textureLod(uCloudVolume,q*vec3(.0071,.016,.0071),0.).rg;
  float c=a.x+.32*(a.y-.5);
  if(uQuality>1.5){
    vec2 b=textureLod(uCloudVolume,q.zxy*vec3(.023,.019,.043)+vec3(.127,.823,.53)+.16*advect.zxy*.016,0.).rg;
    c+=.291*(b.x-.5)+.189*(b.y-.5);
  }
  float banks=smoothstep(.338,.792,c);
  float profile=exp(-y*.109);
  float low=exp(-y*.32)*smoothstep(.325,.816,c);
  float dry=(.00165+.00125*uDusk+.0013*uCloud)*(.309+.691*profile)*(.764+.568*banks);
  float rain=uRain*(.0072+.0062*profile);
  float mist=uMist*(.0051+.015*profile+low*.0304)*(.563+.973*banks);
  return (dry+rain+mist)*uHazeGain;
}
float shadowAt(vec3 fp,vec3 np,float dist){
  float direct=1.;
  if(max(abs(np.x-.5),abs(np.y-.5))<.489&&dist<17.95){
    if(uQuality>2.5)direct=pcf(uNearShadow,np.xy,np.z,vec2(textureSize(uNearShadow,0)));
    else direct=testDepth(uNearShadow,np);
  }
  else if(max(abs(fp.x-.5),abs(fp.y-.5))<.499)direct=testDepth(uShadow,fp);
  return direct;
}
vec3 lampsInAir(vec4 irr,vec3 p,vec3 dir,int i,float dist){
  vec2 e=irr.zw*irr.zw;
  e=min(vec2(2.),e/max(vec2(.12),1.-e));
  vec3 field=vec3(1.,.508,.148)*e.x+vec3(.592,.918,.812)*e.y;
  // Attenuate the indirect term around a fixture more quickly than the
  // directional cone. Avoid tinting a whole fog bank with distant sodium.
  float glow=smoothstep(.036,.437,max(e.x,e.y));
  vec3 result=field*(.826+.411*uRain)*glow;
  if(uPracticalCount>0&&dist<35.&&(i&1)==0)result+=lampMedium(p,dir)*2.887;
  return result*exp(-.029*dist)*uLamps/(1.+.48*uRain+.773*uMist);
}
// Apply the medium once on each segment, from eye to surface and from
// the reflective surface to the first hit (or sky) along the outgoing ray.
vec4 integrateAir(vec3 origin,vec3 dir,float z,bool sky,float h,bool reflected){
  float leg=length(origin-uEye);
  bool terrainCamera=uTerrainHorizon>.5&&!reflected;
  float reach=min(z,(sky||terrainCamera)?91.:129.);
  float c=clamp(dot(dir,uLight),-1.,1.);
  float scatter=.624*aerosolPhase(c,.676)+.263*aerosolPhase(c,.27)+.113*aerosolPhase(c,-.192);
  // Forward Mie lobe, with a weak wide-angle contribution from dust.
  float phase=(.06+.145*scatter)*(1.+.25*uDusk+.616*uMist);
  vec3 beam=uKey*phase*uShaftGain*sunTransmission(origin+dir*min(16.,reach*.35));
  vec3 farO=(uLightVP*vec4(origin,1.)).xyz*.5+.5;
  vec3 farD=(uLightVP*vec4(dir,0.)).xyz*.5;
  vec3 nearO=(uNearVP*vec4(origin,1.)).xyz*.5+.5;
  vec3 nearD=(uNearVP*vec4(dir,0.)).xyz*.5;
  vec3 drift=uTime*vec3(-.356,-.0061,.134)*(1.+.64*uRain);
  float trans=1.,from=0.;
  vec3 gather=vec3(0.);
  float steps=reflected?(uQuality>2.5?24.:12.):(uQuality>2.5?62.:uQuality>1.5?39.:22.);
  steps=ceil(steps*mix(.46,1.,smoothstep(1.2,33.,reach)));
  vec3 ambient=uHaze*(.753+.167*uCloud);
  for(int i=0;i<62;i++){
    if(float(i)>=steps||trans<.009)break;
    float f=(float(i)+1.)/steps;
    float to=reach*(.28+.72*f)*f;
    float t=mix(from,to,h);
    vec3 p=origin+dir*t;
    float density=airmass(p,drift);
    vec3 st=(p+vec3(82.,.085,82.))/vec3(164.,25.5,164.);
    vec4 irr=vec4(1.,0.,0.,0.);
    if(all(lessThan(abs(st-.5),vec3(.5))))irr=textureLod(uIrr,st,0.);
    float light=shadowAt(farO+farD*t,nearO+nearD*t,t+leg);
    float ventilation=smoothstep(.023,.68,irr.x);
    // Enclosed rooms contain dust, but admit little outdoor fog. Sunlight
    // through an opening remains visible where the shadow ray clears the wall.
    float dust=(1.-ventilation)*(.0062+.0024*uDusk);
    float rays=smoothstep(.42,.908,c)*exp(-max(0.,p.y-8.)*.19)*(.0012+.0018*uDusk);
    float sigma=density*mix(.254,1.,ventilation)+(dust+rays)*light*smoothstep(.001,.096,uSun.y)*(1.-.83*uRain)*uHazeGain;
    float pass=exp(-sigma*(to-from));
    vec3 source=ambient*(.106+.894*ventilation)+beam*light*(1.+.47*(1.-ventilation));
    if(uLamps>.01&&t<64.)source+=lampsInAir(irr,p,dir,i,t);
    gather+=source*(trans*(1.-pass));
    trans*=pass;
    from=to;
  }
  if(z>reach&&!sky&&!terrainCamera){
    float tail=exp(-(.0042+.016*uRain+.019*uMist)*(z-reach)*uHazeGain);
    gather+=horizon(dir)*(trans*(1.-tail));
    trans*=tail;
  }
  return vec4(gather,trans);
}
