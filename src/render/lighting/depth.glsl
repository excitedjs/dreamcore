in vec2 vUv;
flat in vec3 vParams;
uniform sampler2D uAtlas;
uniform highp sampler2DArray uLeaf;
layout(location=0) out vec4 frag;
#ifdef RECEIVER_TARGET
layout(location=1) out vec4 receiver;
#endif
void main(){
  if(vParams.x< -2.5){
    if(texture(uLeaf,vec3(vUv,vParams.z)).a<.413) discard;
  }else if(vParams.x< -1.5 && texture(uAtlas,vUv).a<.413)discard;
  frag=vec4(1.);
  #ifdef RECEIVER_TARGET
  receiver=vec4(0.);
  #endif
}
