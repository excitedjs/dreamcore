// The canal bed disappears rapidly in silt. Use the same wind- and
// rain-driven surface as the reflected ray, independent of the canal pose.
vec3 basin(vec3 p,vec3 V,float dist,float pixel,float shadow,vec3 localLight){
  vec3 n=waterNormal(p.xz,dist,1.,true);
  vec3 ray=refract(-V,n,1./1.333);
  float lengthInWater=1.16/max(.35,-ray.y);
  vec2 bed=p.xz+ray.xz*lengthInWater;
  float silt=field(bed*.095)*.7+field(bed*.31)*.3;
  vec3 transmittance=exp(-vec3(2.46,1.88,2.18)*lengthInWater);
  vec3 bottom=mix(vec3(.083,.070,.041),vec3(.19,.146,.084),silt);
  vec3 scatter=mix(vec3(.026,.078,.066),vec3(.068,.098,.072),silt);
  vec3 diffuse=mix(scatter,bottom,transmittance);
  float glitter=pow(max(0.,dot(reflect(-V,n),uLight)),680.)*(1.-smoothstep(.06,.21,pixel));
  return diffuse*(uFill*.74+uKey*.19*shadow+localLight*.15)+uKey*shadow*glitter*.86;
}
