in vec2 vUv;
flat in vec3 vParams;
uniform sampler2D uAtlas;
uniform highp sampler2DArray uLeaf;
out vec4 frag;
void main(){
  if(vParams.x< -2.5){
    if(texture(uLeaf,vec3(vUv,vParams.z)).a<.413) discard;
  }else if(vParams.x< -1.5 && texture(uAtlas,vUv).a<.413)discard;
  frag=vec4(1.);
}
