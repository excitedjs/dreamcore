#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
uniform mat4 uVP;
uniform mat4 uLightVP;
out vec3 vNormal;
out vec3 vColor;
out vec3 vWorld;
out vec3 vSunClip;
out float vWater;
flat out int vPaver;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  // dc_geo::Vertex reserves the red sign bit for the water tag.
  vWater = float((floatBitsToUint(aColor.r) & 0x80000000u) != 0u);
  // Sidewalk tops use the green sign bit. All vertices of a top share the tag.
  vPaver = int((floatBitsToUint(aColor.g) & 0x80000000u) != 0u);
  vColor = vec3(abs(aColor.rg), aColor.b);
  vSunClip = (uLightVP * vec4(aPos, 1.0)).xyz;
  gl_Position = uVP * vec4(aPos, 1.0);
}
