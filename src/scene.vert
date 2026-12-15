in vec3 position, normal, tint, params;
in vec2 uv,corner;
in float aVisibility;
uniform mat4 projectionMatrix,modelViewMatrix;
uniform float uTime,uRain;
out vec3 vPosition,vNormal,vColor;
out vec2 vUv;
out vec4 vEdge;
out float vVisibility;
flat out vec3 vParams;
void main(){
  vec3 p=position;
  float code=params.y;
  if(code==4.||code==5.||code==8.||code==15.){
    float breeze=sin(dot(position.xz,vec2(.54,.34))+uTime*1.72)+.382*sin(uTime*2.61-position.z);
    float power=code==8.?.088:code==4.?.046:code==15.?.027*(1.-uv.y):.023;
    if(code==4.&&params.x== -1.)power*=params.z;
    if(code==4.&&params.x== -3.)power=(params.z>3.5?.12:.052)*clamp((1.-uv.y)*1.32,0.,1.);
    p.xz+=vec2(.72,.52)*power*(breeze+uRain*.63)*(1.+.57*uRain);
  }
  if(code==16.){
    float x=corner.x,t=corner.y;
    float phase=uTime*1.73+params.z*.438-t*.851+x*.546;
    float gust=sin(phase)+.312*sin(phase*2.74+x*3.32);
    float sail=t*(.48+.52*t);
    float flutter=.029*sin(params.z+uTime*3.26-1.42*t+x*7.47);
    p.xz+=vec2(.048,.097)*(gust+.719*uRain)*sail+normal.xz*flutter*sail;
    p.y+=sail*(.012*gust*gust+.009*sin(4.52*x+phase));
  }
  vPosition=p; vNormal=normal; vColor=tint; vUv=uv; vParams=params;
  vEdge=vec4(corner,abs(corner));
  vVisibility=aVisibility;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
