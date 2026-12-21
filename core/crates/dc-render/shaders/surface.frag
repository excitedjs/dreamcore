#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColor;
in vec3 vWorld;
uniform vec3 uLightDir;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float d = max(dot(n, normalize(uLightDir)), 0.0);
  float sky = 0.5 + 0.5 * n.y;
  vec3 lit = vColor * (0.30 + 0.58 * d + 0.16 * sky);
  // Camera-distance atmospheric fog so orbiting never fogs nearby geometry.
  float dist = length(vWorld - uCamPos);
  float fog = smoothstep(210.0, 480.0, dist);
  lit = mix(lit, uFogColor, fog);
  outColor = vec4(lit, 1.0);
}
