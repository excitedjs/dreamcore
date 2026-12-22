in vec2 vUV;
uniform mat3 uRayBasis;
uniform vec3 uLightDir;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAmbient;

void main() {
  vec2 ndc = 2.0 * vUV - 1.0;
  vec3 ray = normalize(uRayBasis * vec3(ndc, 1.0));

  outColor = vec4(skyColor(ray, uLightDir), 0.0);
  outAmbient = vec4(0.0);
}
