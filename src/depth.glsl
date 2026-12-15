in vec2 vUv;
flat in vec3 vParams;
uniform sampler2D uAtlas,uLeaf;
out vec4 frag;
void main(){
  if(vParams.x< -2.5){
    if(texture(uLeaf,vUv).a<.413) discard;
  }else if(vParams.x< -1.5 && texture(uAtlas,vUv).a<.413)discard;
  frag=vec4(1.);
}
