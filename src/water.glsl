uniform sampler2D uNoise;
// Metres in world space. Shared by the ray going down into the water and
// the reflected ray going back into the district, so both follow one normal.
vec3 surfaceWave(vec2 p,float distance){
  float t=uTime;
  float gust=textureLod(uNoise,p*vec2(.023,.011)+t*vec2(.0064,-.0024),0.).r;
  float chop=mix(.28,1.13,smoothstep(.33,.715,gust))+.63*uRain;
  float a=dot(p,vec2(2.12,4.63))-t*3.33;
  float b=dot(p,vec2(8.27,-3.197))-t*4.32;
  float c=dot(p,vec2(-5.7,13.91))-t*5.127;
  vec2 n=.0062*cos(a)*vec2(.411,.911)+.0048*cos(b)*vec2(.93,-.36)+.0033*cos(c+.37*sin(b))*vec2(-.383,.925);
  vec2 swell=vec2(textureLod(uNoise,p*.163+t*.016,0.).x,textureLod(uNoise,p.yx*.251-t*.013,0.).x)-.5;
  vec2 ripple=vec2(textureLod(uNoise,p*.721+t*.021,0.).x,textureLod(uNoise,p.yx*.694-t*.029,0.).x)-.5;
  n+=.024*swell+.014*ripple*(1.-.77*smoothstep(8.,32.,distance));
  return normalize(vec3(n.x*chop,1.,n.y*chop));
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

vec3 waterNormal(vec2 xy,float z,float gloss,bool pool){
  float t=uTime;
  vec2 slope;
  if(pool){
    vec3 n=surfaceWave(xy,z);
    slope=n.xz/n.y;
  }else{
    vec2 wave=vec2(textureLod(uNoise,xy*.172+t*.015,0.).r,textureLod(uNoise,xy.yx*.259-t*.018,0.).r)-.5;
    vec2 tiny=vec2(textureLod(uNoise,xy*.753,0.).r,textureLod(uNoise,xy.yx*1.842,0.).r)-.5;
    slope=wave*.0037+tiny*mix(.057,.0068,gloss);
  }
  if(uRain>.004&&z<42.)slope+=.056*uRain*(raindrop(xy*2.41)+raindrop(xy*3.31+17.13));
  return normalize(vec3(slope.x,1.,slope.y));
}
