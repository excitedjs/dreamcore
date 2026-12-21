#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColor;
in vec3 vWorld;
uniform vec3 uLightDir;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float d = max(dot(n, normalize(uLightDir)), 0.0);
  float sky = 0.5 + 0.5 * n.y;
  vec3 lit = vColor * (0.30 + 0.58 * d + 0.16 * sky);
  float dist = length(vWorld.xz);
  float fog = smoothstep(75.0, 165.0, dist);
  lit = mix(lit, vec3(0.60, 0.69, 0.80), fog);
  outColor = vec4(lit, 1.0);
}
