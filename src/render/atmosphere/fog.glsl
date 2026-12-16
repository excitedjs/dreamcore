// Camera leg. The output is premultiplied in-scattering plus transmission.
in vec2 vUV;
out vec4 frag;
uniform sampler2D uDepth,uDither;
// Interpolate a coarse blue-noise field so neighbouring rays do not jump to
// unrelated depths. The existing temporal pass accumulates the frame offset
// when history is available; uFrame is zero when it is not.
float airJitter(vec2 pixel){
  vec2 p=pixel*.25-.5, f=fract(p);
  f=f*f*(3.-2.*f);
  ivec2 q=ivec2(floor(p));
  float a=texelFetch(uDither,q&127,0).r;
  float b=texelFetch(uDither,(q+ivec2(1,0))&127,0).r;
  float c=texelFetch(uDither,(q+ivec2(0,1))&127,0).r;
  float d=texelFetch(uDither,(q+ivec2(1,1))&127,0).r;
  return .5+.55*(fract(mix(mix(a,b,f.x),mix(c,d,f.x),f.y)+.618033989*uFrame)-.5);
}
void main(){
  float d=textureLod(uDepth,vUV,0.).x;
  vec3 vector=worldPos(vUV,d)-uEye;
  float z=max(.0001,length(vector));
  float h=airJitter(gl_FragCoord.xy);
  vec4 mist=integrateAir(uEye,vector/z,z,d>.999999,h,false);
  frag=vec4(encodeColor(mist.rgb),mist.a);
}
