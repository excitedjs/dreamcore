in vec3 vPosition,vNormal;
in vec3 vChannel;
layout(location=0) out vec4 frag;
layout(location=1) out vec4 receiver;

void main(){
  vec3 dx=dFdx(vPosition),dy=dFdy(vPosition);
  float pixel=max(.55,fwidth(vChannel.x)*.53);
  vec2 local=abs(vPosition.xz);
  if(max(local.x,local.y)<uDistrict.z-23.)discard;
  vec3 n=normalize(vNormal);
  vec3 toTerrain=vPosition-uEye;
  float distanceToEye=length(toTerrain);
  vec3 ray=toTerrain/distanceToEye;
  vec3 lit=regionalGround(vPosition,n,dx,dy,sunTransmission(vPosition));

  // Linear signed coordinates carry a narrow channel between samples on
  // opposite banks. The unsigned distance rejects sign changes at divides.
  float shore=abs(vChannel.x)-vChannel.y;
  float water=(1.-smoothstep(-pixel,pixel,shore))*(1.-smoothstep(78.,134.,vChannel.z));
  if(water>0.)lit=mix(lit,regionalWater(-ray),water);
  vec3 color=terrainAir(lit,vPosition,distanceToEye);
  // The atmosphere fully hides the finite mesh edge. Use the very same
  // sky radiance so the cutoff is invisible even when viewed from above.
  float edge=smoothstep(1550.,1960.,distanceToEye);
  if(edge>0.)color=mix(color,skyRadiance(uEye,ray),edge);
  frag=vec4(encodeColor(color),0.);
  // Receiver kind zero, with a separate tag for terrain already aerially shaded.
  receiver=vec4(0.,0.,0.,8./255.);
}
