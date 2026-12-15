// Camera leg. The output is premultiplied in-scattering plus transmission.
in vec2 vUV;
out vec4 frag;
uniform sampler2D uDepth,uDither;
void main(){
  float d=textureLod(uDepth,vUV,0.).x;
  vec3 vector=worldPos(vUV,d)-uEye;
  float z=max(.0001,length(vector));
  float blue=texelFetch(uDither,ivec2(gl_FragCoord.xy)&127,0).r;
  float h=fract(blue+.618033989*uFrame);
  vec4 mist=integrateAir(uEye,vector/z,z,d>.999999,h,false);
  frag=vec4(encodeColor(mist.rgb),mist.a);
}
