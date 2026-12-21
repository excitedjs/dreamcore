#version 300 es
precision highp float;
in vec2 vUV;
uniform mat3 uRayBasis;
uniform vec3 uLightDir;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAmbient;

void main() {
  vec2 ndc = 2.0 * vUV - 1.0;
  vec3 ray = normalize(uRayBasis * vec3(ndc, 1.0));

  vec3 horizon = vec3(0.60, 0.69, 0.80);
  vec3 zenith = vec3(0.24, 0.43, 0.67);
  vec3 lowHaze = vec3(0.43, 0.54, 0.68);
  vec3 sky = mix(lowHaze, horizon, smoothstep(-0.5, 0.0, ray.y));
  sky = mix(sky, zenith, smoothstep(0.0, 0.6, ray.y));
  float glow = pow(max(dot(ray, normalize(uLightDir)), 0.0), 12.0);
  sky += vec3(0.28, 0.17, 0.08) * glow;
  outColor = vec4(sky, 1.0);
  outAmbient = vec4(0.0);
}
