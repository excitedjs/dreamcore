// A circular low-pass at each scale. Expand in linear light, retaining the
// compact core of a fluorescent tube and the wider halo around a bright sun.
in vec2 vUV;
uniform sampler2D uImage,uFine;
uniform float uSpread;
out vec4 frag;
vec3 ring(vec2 v){return decodeColor(textureLod(uImage,v,0.).rgb);}
void main(){
  vec2 px=1./vec2(textureSize(uImage,0));
  vec2 a=px*vec2(.931,.392),b=px*vec2(-.392,.931);
  vec3 inner=ring(vUV)*4.;
  inner+=ring(vUV+a)+ring(vUV-a)+ring(vUV+b)+ring(vUV-b);
  a=px*vec2(.575,1.61);b=px*vec2(-1.61,.575);
  vec3 outer=ring(vUV+a)+ring(vUV-a)+ring(vUV+b)+ring(vUV-b);
  vec3 glow=.096*inner+.058*outer;
  if(uSpread>0.){
    vec3 fine=decodeColor(textureLod(uFine,vUV,0.).rgb);
    glow=mix(fine,glow,uSpread);
  }
  frag=vec4(encodeColor(glow),0.);
}