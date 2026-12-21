in vec3 position, normal, morphNormal, channel;
in float morphHeight, morphRange;
uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;
uniform vec3 uEye;
uniform vec3 uDistrict;
out vec3 vPosition, vNormal;
out vec3 vChannel;

void main(){
  vec3 p=position;
  vec2 local=p.xz+modelMatrix[3].xz;
  vec2 relative=abs(local-uEye.xz);
  float distanceToEye=max(relative.x,relative.y);
  // Blend fine vertices onto their parent triangles before an anchored
  // LOD boundary can move over them. Projection stays perspective-correct.
  float w=step(1.,morphRange)*smoothstep(morphRange-168.,morphRange-80.,distanceToEye);
  p.y=mix(p.y,morphHeight,w);
  vNormal=mix(normal,morphNormal,w);
  vChannel=channel*.125;
  // Overlap the streamed square with the coarse mesh. Put the inner lip
  // below its fine, graded terrain and let the outer lip rise to sampled Y.
  float seam=max(abs(local.x),abs(local.y))-uDistrict.z;
  p.y-=3.*(1.-smoothstep(-27.,5.,seam));
  vPosition=p+modelMatrix[3].xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
