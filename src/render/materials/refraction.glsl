// The pool changes depth along its long axis, matching the painted marks.
// Intersect a refracted ray with this profile and clip to the four side walls.
float poolDepth(float z){
  return 1.2+.6*smoothstep(32.,41.2,-z)+1.7*smoothstep(41.,50.7,-z);
}
float caustics(vec2 uv,float time){
  vec2 a=floor(uv),b=fract(uv);
  float first=8.,second=8.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    vec2 o=vec2(i,j);
    float h=hash(a+o);
    vec2 pt=o+.5+.348*sin(vec2(h*331.,h*879.)+vec2(.86,1.12)*time);
    vec2 r=pt-b;float d=dot(r,r);
    second=min(second,max(first,d));
    first=min(first,d);
  }
  return 1.-smoothstep(.0,.153,second-first);
}
vec3 basin(vec3 p,vec3 V,float dist,float pixel,float shadow,vec3 localLight){
  vec3 n=surfaceWave(p.xz,dist);
  vec3 ray=refract(-V,n,1./1.333);
  vec2 direction=ray.xz/max(.25,-ray.y);
  float depth=poolDepth(p.z);
  for(int i=0;i<3;i++)depth=poolDepth(p.z+direction.y*depth);
  vec2 edge=mix(vec2(36.,-53.),vec2(54.,-28.),step(vec2(0.),direction));
  vec2 bound=abs(edge-p.xz)/max(abs(direction),vec2(.00001));
  bool side=min(bound.x,bound.y)<depth;
  depth=min(depth,min(bound.x,bound.y));
  vec2 point=p.xz+direction*depth;
  vec2 st=side?vec2(bound.x<bound.y?point.y:point.x,depth):point;
  // A dark T at both ends of each swimming lane, seen at the real depth.
  float lane=abs(mod(point.x-36.,3.)-1.5);
  float end=min(point.y+53.,-28.-point.y);
  float soft=clamp(pixel*.56,.003,.059);
  float line=(1.-smoothstep(.087-soft,.087+soft,lane))*smoothstep(1.43,1.53,end);
  float mark=(1.-smoothstep(.096-soft,.096+soft,abs(end-1.48)))*(1.-smoothstep(.385,.411,lane));
  float stripe=side?1.-smoothstep(.09,.113,lane):max(line,mark);
  vec2 grid=abs(fract(st*6.)-.5);
  float seam=smoothstep(.452,.493,max(grid.x,grid.y))*(1.-smoothstep(.031,.098,pixel));
  vec3 pig=textureLod(uMaps,vec3(st/3.611,14.),max(0.,log2(max(.02,pixel*224.)))).rgb*uScale[14];
  vec3 tile=mix(vec3(.386,.636,.593),vec3(.038,.123,.166),stripe)*mix(vec3(1.),pig,.296)*(1.-seam*.23);
  vec3 lamp=refract(-uLight,vec3(0.,1.,0.),1./1.333);
  vec2 source=point+lamp.xz*depth/min(-.1,lamp.y);
  vec2 causticSpace=source*2.15+.214*sin(source.yx*4.33+uTime*.472);
  float bright=caustics(causticSpace,uTime);
  if(uQuality>1.5)bright+=.47*caustics(causticSpace.yx*1.41,-uTime*.758);
  float path=depth*(1./max(.28,-ray.y)+1./max(.41,-lamp.y));
  vec3 trans=exp(-vec3(.601,.194,.126)*path);
  float contrast=(1.-smoothstep(.041,.17,pixel))*(1.-uRain*.69);
  vec3 direct=uKey*shadow*(.187+.288*bright*contrast);
  vec3 bottom=tile*(uFill*.775+direct)*(side?.617:1.);
  vec3 scatter=vec3(.009,.157,.208)*(uFill+uKey*.116*shadow)+localLight*(.003+.048*uLamps);
  return bottom*trans+scatter*(1.-trans);
}