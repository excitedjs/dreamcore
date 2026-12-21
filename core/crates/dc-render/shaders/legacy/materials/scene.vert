invariant gl_Position;
in vec3 position, normal, tint, params;
in vec2 uv,corner;
in float aVisibility;
uniform mat4 projectionMatrix,modelViewMatrix,modelMatrix;
uniform vec3 uDistrict;
uniform float uTime,uRain;
out vec3 vPosition,vNormal,vColor;
out vec2 vUv;
out vec4 vEdge;
out float vVisibility;
flat out vec3 vParams;
void main(){
  vec3 p=position;
  vec3 windP=position+modelMatrix[3].xyz+vec3(uDistrict.x,0.,uDistrict.y);
  float code=params.y;
  // The path datum quad is a secondary-ray proxy. Shade the water on
  // the visible bed so that the brick and silt remain visible through it.
  if(code==24.){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  if(code==4.||code==5.||code==8.||code==15.){
    float power=code==8.?.088:code==4.?.046:code==15.?.027*(1.-uv.y):.023;
    if(code==4.&&params.x== -1.)power*=params.z;
    p.xz+=windOffset(windP,power,uTime,uRain);
  }
  if(code==21.)p.xz+=windOffset(windP,leafPower(params.z,uv.y),uTime,uRain);
  if(code==16.){
    float x=corner.x,t=corner.y;
    float phase=uTime*1.73+params.z*.438-t*.851+x*.546;
    float gust=sin(phase)+.312*sin(phase*2.74+x*3.32);
    float sail=t*(.48+.52*t);
    float flutter=.029*sin(params.z+uTime*3.26-1.42*t+x*7.47);
    p.xz+=vec2(.048,.097)*(gust+.719*uRain)*sail+normal.xz*flutter*sail;
    p.y+=sail*(.012*gust*gust+.009*sin(4.52*x+phase));
  }
  vPosition=p+modelMatrix[3].xyz; vNormal=normal; vColor=tint; vUv=uv; vParams=params;
  vEdge=vec4(corner,abs(corner));
  vVisibility=aVisibility;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
