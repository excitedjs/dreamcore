// A leaf's root stays attached. The shadow, camera and ray passes all use
// the same world-space gust, including the stronger bend in summer rain.
vec2 windOffset(vec3 p,float power,float clockTime,float rain){
  float breeze=sin(dot(p.xz,vec2(.54,.34))+clockTime*1.72)+.382*sin(clockTime*2.61-p.z);
  return vec2(.72,.52)*power*(breeze+rain*.63)*(1.+.57*rain);
}
float leafPower(float flex,float v){
  return .034*flex*(1.-v);
}
