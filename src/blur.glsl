in vec2 vUV;
uniform sampler2D uImage;
uniform vec2 uAxis;
out vec4 frag;
void main(){
  vec4 s=texture(uImage,vUV)*.227027;
  s+=(texture(uImage,vUV+1.384615*uAxis)+texture(uImage,vUV-1.384615*uAxis))*.316216;
  s+=(texture(uImage,vUV+3.230769*uAxis)+texture(uImage,vUV-3.230769*uAxis))*.070270;
  frag=s;
}
