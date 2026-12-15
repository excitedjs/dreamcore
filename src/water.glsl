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