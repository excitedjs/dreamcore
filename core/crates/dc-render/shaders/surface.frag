#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vColor;
in vec3 vWorld;
in vec3 vSunClip;
in float vWater;
uniform vec3 uLightDir;
uniform float uSunIntensity;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform highp sampler2D uSunShadow;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAmbient;

float sunVisibility() {
  if (any(greaterThanEqual(abs(vSunClip), vec3(1.0)))) {
    return 1.0;
  }
  vec3 coord = vSunClip * 0.5 + 0.5;
  vec2 texel = 1.0 / vec2(textureSize(uSunShadow, 0));
  float depth = coord.z - 0.00004;
  float lit = 0.0;
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      float caster = textureLod(uSunShadow, coord.xy + vec2(x, y) * texel, 0.0).r;
      lit += step(depth, caster);
    }
  }
  // Fade out near the edges of the single shadow map.
  vec2 border = min(coord.xy, 1.0 - coord.xy);
  float weight = smoothstep(0.0, 0.04, min(border.x, border.y));
  return mix(1.0, lit / 9.0, weight);
}

void main() {
  vec3 n = normalize(vNormal);
  float d = max(dot(n, normalize(uLightDir)), 0.0);
  float sky = 0.5 + 0.5 * n.y;
  float sun = d > 0.0 ? d * sunVisibility() * uSunIntensity : 0.0;
  float ambient = 0.30 + 0.16 * sky;
  vec3 lit = vColor * (ambient + 0.58 * sun);
  // Camera-distance atmospheric fog so orbiting never fogs nearby geometry.
  float dist = length(vWorld - uCamPos);
  float fog = smoothstep(210.0, 480.0, dist);
  lit = mix(lit, uFogColor, fog);
  // A mixed shoreline triangle can cover both wet and dry terrain.
  float water = smoothstep(0.56, 0.94, vWater);
  outColor = vec4(lit, water);
  outAmbient = vec4(vColor * ambient * (1.0 - fog), water > 0.0 ? 1.0 - fog : 0.0);
}
