in vec3 position, normal, tint, params;
in vec2 uv;
uniform mat4 projectionMatrix,modelViewMatrix;
uniform float uTime,uRain;
out vec3 vPosition,vNormal,vColor;
out vec2 vUv;
flat out vec3 vParams;
void main(){
  vec3 p=position;
  float code=params.y;
  if(code==4.||code==5.||code==8.){
    float breeze=sin(dot(position.xz,vec2(.54,.34))+uTime*1.72)+.382*sin(uTime*2.61-position.z);
    float power=code==8.?.088:code==4.?.042:.023;
    p.xz+=vec2(.72,.52)*power*(breeze+uRain*.63)*(1.+.57*uRain);
  }
  vPosition=p; vNormal=normal; vColor=tint; vUv=uv; vParams=params;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
