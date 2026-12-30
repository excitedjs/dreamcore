in vec2 vUv;
flat in vec3 vParams;
uniform sampler2D uAtlas;
layout(location=0) out vec4 frag;
#ifdef RECEIVER_TARGET
layout(location=1) out vec4 receiver;
#endif
void main(){
  if(vParams.x< -1.5 && texture(uAtlas,vUv).a<.413)discard;
  if(vParams.y>25.5 && vParams.y<26.5 && texture(uAtlas,proxyFoliageUV(vUv)).a<.35)discard;
  frag=vec4(1.);
  #ifdef RECEIVER_TARGET
  receiver=vec4(0.);
  #endif
}
