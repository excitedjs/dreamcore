#ifndef SECONDARY
in vec2 vUV;
layout(location=0) out vec4 frag;
layout(location=1) out vec4 receiver;
#endif

// Spectral extinction with finite optical path lengths near the horizon.
float airMass(float h){return 1./(max(0.,h)+.027*exp(-max(h,0.)*13.));}
float hg(float mu,float g){
  float d=1.+g*g-2.*g*mu;
  return (1.-g*g)/(d*sqrt(max(.0001,d)));
}
vec3 clearSky(vec3 v,float up,float mu){
  vec3 molecular=vec3(.058,.135,.304);
  vec3 aerosol=vec3(.031,.033,.037)*(1.+uMist*2.+uCloud*.7);
  vec3 sigma=molecular+aerosol;
  vec3 attenuation=exp(-sigma*airMass(up));
  vec3 sunColour=exp(-sigma*min(14.,airMass(uSun.y))*.46);
  float phaseR=.75*(1.+mu*mu);
  float phaseM=.52*hg(mu,.769)+.48*hg(mu,.29);
  vec3 scatter=(molecular*phaseR+aerosol*phaseM)/sigma;
  vec3 scattered=(1.-attenuation)*scatter*sunColour*vec3(.51,1.01,1.68);
  float horizonGlow=exp(-up*4.9);
  vec3 multiple=mix(vec3(.006,.048,.116),vec3(.056,.162,.205),horizonGlow);
  vec3 twilight=mix(vec3(.025,.105,.24),vec3(.89,.47,.29),horizonGlow);
  twilight+=vec3(.62,.34,.16)*pow(sat(mu),12.);
  vec3 colour=mix(scattered+multiple,twilight,uDusk*.836);
  return mix(colour,vec3(.63,.76,.84),horizonGlow*(1.-uDusk)*.31);
}

// Random stellar points in a shell of volume cells. No 2D longitude, repeated
// poles, or coincident stars at the meridian.
vec3 hash33(vec3 p){
  p=fract(p*vec3(.1031,.103,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.xxy+p.yxx)*p.zyx);
}
vec3 stars(vec3 v){
  vec3 p=v*339.,cell=floor(p);
  vec3 h=hash33(cell);
  float s=fract(dot(h,vec3(47.21,71.429,153.11)));
  vec3 delta=fract(p)-(.23+.54*h);
  float point=1.-smoothstep(.03,.24,length(delta));
  vec3 tint=mix(vec3(.54,.72,1.),vec3(1.,.84,.66),h.y);
  return tint*point*smoothstep(.978,.999,s)*(.29+.45*h.z)*smoothstep(.05,.36,v.y);
}
vec3 addMoon(vec3 sky,vec3 v){
  float md=dot(v,uMoon),mr=.0098;
  vec3 up=abs(uMoon.y)<.999?vec3(0.,1.,0.):vec3(1.,0.,0.);
  vec3 right=normalize(cross(uMoon,up));
  vec3 top=cross(right,uMoon);
  vec2 q=vec2(dot(v,right),dot(v,top))/mr;
  float r=length(q);
  #ifdef SECONDARY
  float limb=clamp(110./uSize.y,.026,.5);
  #else
  float limb=max(.001,.5*fwidth(r));
  #endif
  float lunarVis=(1.-smoothstep(.02,.82,uDay))*(1.-smoothstep(.18,.91,uCloud));
  if(md>0. && lunarVis>.001){
    float rim=max(r-1.,0.);
    sky+=vec3(.61,.738,1.)*(.084*exp(-rim*1.42)+.017*exp(-rim*.18))*lunarVis;
    if(r<1.+limb){
      vec3 n=normalize(vec3(q,sqrt(max(0.,1.-r*r))));
      vec2 uv=vec2(.5+atan(n.x,n.z)/(2.*PI),.5-asin(clamp(n.y,-1.,1.))/PI);
      vec3 lunar=textureLod(uMoonTex,uv,clamp(log2(236.*limb),0.,7.)).rgb;
      float shade=.47+.53*sat(dot(n,normalize(vec3(-.58,.42,.88))));
      float albedo=clamp((lunar.g-.59)*2.+.704,.24,1.28)*shade;
      sky=mix(sky,vec3(2.31,2.37,2.46)*albedo,lunarVis*(1.-smoothstep(1.-limb,1.+limb,r)));
    }
  }
  return sky;
}
// The two distant ridgelines are atmospheric scenery. Evaluate a toroidal
// field in metres so a rebase, a mirror ray or a turn across north keeps
// the same silhouette. Wind, rain and fog change its contrast.
uniform vec3 uRange;
float ridgeNoise(vec2 metres,float count){
  vec2 p=metres*(count/18432.);
  vec2 offset=floor(vec2(197.,523.)*uRange.z);
  vec2 a=mod(floor(p),count)+offset,b=mod(floor(p)+1.,count)+offset;
  vec2 f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(a),hash(vec2(b.x,a.y)),f.x),mix(hash(vec2(a.x,b.y)),hash(b),f.x),f.y);
}
vec3 hills(vec3 col,vec3 origin,vec3 v){
  if(uSeededV3>.5||uDistrict.z==0.||v.y>.24||v.y<-.04)return col;
  vec2 base=origin.xz+uRange.xy;
  for(int i=0;i<2;i++){
    bool farHill=i==0;
    float range=farHill?3570.:1570.;
    vec2 point=base+range*v.xz;
    float shape=ridgeNoise(point,14.)*.42+ridgeNoise(point,37.)*.24
        +ridgeNoise(point,121.)*.19+ridgeNoise(point,357.)*.094
        +ridgeNoise(point,916.)*.037+ridgeNoise(point,2700.)*.019;
    float limit=(farHill?.033+.214*shape:.009+.138*shape)-origin.y/range;
    float mask=(1.-smoothstep(limit-.0018,limit+.0018,v.y))*smoothstep(-.015,.024,v.y);
    float layer=smoothstep(-.01,.15,v.y);
    float density=(farHill?.48:.71)*(.6+.4*layer)*(1.-.74*uRain)*(1.-.93*uMist);
    vec3 ridge=horizon(v)*(farHill?vec3(.48,.63,.72):vec3(.26,.46,.48));
    vec3 distant=mix(horizon(v),ridge,density);
    col=mix(col,distant,mask);
  }
  return col;
}
vec3 skyRadiance(vec3 origin,vec3 v){
  float up=max(v.y,0.);
  float mu=clamp(dot(v,uSun),-1.,1.);
  float low=exp(-up*6.38);
  float daylight=uDay*(.58+.42*uDay);
  vec3 night=mix(vec3(.0021,.006,.0175),vec3(.02,.037,.07),low);
  vec3 sunlit=clearSky(v,up,mu);
  float grey=smoothstep(.18,.989,uCloud);
  sunlit=mix(sunlit,vec3(.304,.383,.473)*(.82+.45*low),grey*.84);
  vec3 sky=mix(night,sunlit,daylight);
  sky+=stars(v)*(1.-smoothstep(.0,.25,daylight))*(1.-grey);
  sky=addMoon(sky,v);
  vec3 solar=mix(vec3(1.,.945,.86),vec3(1.,.69,.43),uDusk);
  float disc=smoothstep(.999947,.999968,mu);
  sky+=solar*(17.*disc+.0026/max(.00024,1.00004-mu))*smoothstep(-.013,.025,uSun.y)*(1.-grey);

  vec4 density=cloudsAt(cloudDirection(origin,v));
  float op=density.x;
  float visibility=density.y/max(.001,op);
  float height=density.z/max(.001,op);
  float angle=sat(mu);
  float scatter=hg(mu,.704)*.094+.61*hg(mu,-.174);
  float glow=pow(angle,7.);
  vec3 lit=mix(vec3(1.18,1.166,1.097),vec3(1.20,.79,.53),uDusk);
  vec3 shade=mix(vec3(.126,.195,.317),vec3(.156,.122,.191),uDusk);
  vec3 ambient=shade*(.627+1.09*height)*mix(1.,.698,grey);
  vec3 sun=lit*(.51+.685*height)*(.247+scatter+.46*glow)*(.043+1.09*visibility)*(1.-.913*grey);
  sun+=lit*pow(angle,28.)*visibility*(1.-op)*2.82*(1.-grey);
  vec3 cloudDay=ambient+sun;
  vec3 cloudNight=vec3(.005,.009,.018)*(.58+height*.84+low*.76);
  cloudNight+=vec3(.011,.016,.032)*pow(sat(dot(v,uMoon)),13.)*(1.-grey);
  vec3 clouds=mix(cloudNight,cloudDay,daylight);
  vec3 milk=mix(cloudNight,lit*.898,daylight);
  sky=mix(sky,milk,density.w*(.199+.119*uDusk)*(1.-grey));
  sky=mix(sky,clouds,smoothstep(.015,.987,op));
  sky=mix(sky,mix(vec3(.006,.012,.025),vec3(.206,.261,.34),daylight),grey*.27);
  float distanceFog=exp(-up*(8.32-2.2*grey));
  sky=mix(sky,horizon(v),sat(distanceFog*.884+uMist*.624));
  sky=mix(horizon(v),sky,smoothstep(-.01,.094,v.y));
  return hills(sky,origin,v);
}
#ifndef SECONDARY
void main(){
  vec3 v=normalize(worldPos(vUV,1.)-uEye);
  frag=vec4(encodeColor(skyRadiance(uEye,v)),0.);
  receiver=vec4(0.);
}
#endif
