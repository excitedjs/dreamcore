in vec3 vNormal;
in vec3 vColor;
in vec3 vWorld;
in vec3 vSunClip;
in float vWater;
flat in int vPaver;
flat in int vSign;
uniform vec3 uLightDir;
uniform float uSunIntensity;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
uniform float uAmbientScale;
uniform float uWet;
uniform highp sampler2DShadow uSunShadow;
uniform highp sampler2DArray uShopSigns;
uniform int uSignLayers;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAmbient;

float sunVisibility(vec3 dx, vec3 dy) {
  if (any(greaterThanEqual(abs(vSunClip), vec3(1.0)))) {
    return 1.0;
  }
  vec3 coord = vSunClip * 0.5 + 0.5;
  vec2 texel = 1.0 / vec2(textureSize(uSunShadow, 0));
  // Match the receiver plane at each tap to avoid striping on shallow road crowns.
  float det = dx.x * dy.y - dx.y * dy.x;
  vec2 slope = abs(det) > 1e-10
    ? clamp(vec2(dx.z * dy.y - dy.z * dx.y, dx.x * dy.z - dy.x * dx.z) / det, -2.0, 2.0)
    : vec2(0.0);
  float depth = coord.z - 0.00008;
  float lit = 0.0;
  for (int y = 0; y < 2; ++y) {
    for (int x = 0; x < 2; ++x) {
      vec2 delta = (vec2(x, y) - 0.5) * 2.4 * texel;
      lit += texture(uSunShadow, vec3(coord.xy + delta, depth + dot(slope, delta)));
    }
  }
  // Fade out near the edges of the single shadow map.
  vec2 border = min(coord.xy, 1.0 - coord.xy);
  float weight = smoothstep(0.0, 0.04, min(border.x, border.y));
  return mix(1.0, lit * 0.25, weight);
}

void main() {
  if (vSign >= 0) {
    vec3 albedo = srgbToLinear(vec3(0.65, 0.15, 0.11));
    if ((uSignLayers & (1 << vSign)) != 0) {
      albedo = texture(uShopSigns, vec3(vColor.rg, float(vSign))).rgb;
    }
    float lambert = max(dot(normalize(vNormal), normalize(uLightDir)), 0.0);
    float sun = lambert * sunVisibility(dFdx(vSunClip), dFdy(vSunClip)) * uSunIntensity;
    vec3 ambient = albedo * (0.43 * uAmbientScale);
    float fog = smoothstep(uFogRange.x, uFogRange.y, distance(uCamPos, vWorld));
    outColor = vec4(mix(ambient + albedo * (0.20 + 0.48 * sun), uFogColor, fog), 0.0);
    outAmbient = vec4(ambient * (1.0 - fog), 0.0);
    return;
  }
  // A mixed shoreline triangle can cover both wet and dry terrain.
  float water = smoothstep(0.56, 0.94, vWater);
  vec3 face = normalize(vNormal);
  vec3 dx = dFdx(vWorld);
  vec3 dy = dFdy(vWorld);
  float pixel = max(length(dx), length(dy));
  vec3 normalChange = max(abs(dFdx(face)) / max(length(dx), 0.001), abs(dFdy(face)) / max(length(dy), 0.001));
  bool flatWall = abs(face.y) < 0.37 && dot(normalChange, normalChange) < 0.25;
  bool masonry = vPaver == 0 && flatWall && isMasonry(vColor);
  int material = -1;
  SurfaceDetail detail = SurfaceDetail(vColor, 0.0, 0.91, 0.0);
  if (water == 0.0) {
    if (vPaver != 0) {
      material = PAVERS;
      detail = paverDetail(vColor, vWorld.xz, pixel, materialReady(PAVERS));
    } else if (isRoad(vColor, face)) {
      material = ASPHALT;
      detail = asphaltDetail(vColor, vWorld.xz, pixel, materialReady(ASPHALT));
    } else if ((materialReady(GRASS) || materialReady(DIRT)) && isMappedGround(vColor, face)) {
      material = GRASS;
      detail = groundDetail(vColor, vWorld.xz, pixel);
    } else if (isGround(vColor, face)) {
      detail = groundDetail(vColor, vWorld.xz, pixel);
    } else if (masonry) {
      material = housingMaterial(vColor);
      detail = facadeDetail(vColor, vWorld, face, pixel, material >= 0 && materialReady(material));
    }
  }
  vec3 n = reliefNormal(face, dx, dy, dFdx(detail.relief), dFdy(detail.relief));
  vec3 albedo = srgbToLinear(detail.color);

  vec3 toEye = uCamPos - vWorld;
  float dist = length(toEye);
  if (material >= 0 && (materialReady(material) || (material == GRASS && materialReady(DIRT)))) {
    textureMaterial(material, masonry, vWorld, dx, dy, face, pixel, dist, albedo, n, detail.roughness);
  }
  vec3 view = toEye / max(dist, 1e-4);
  vec3 light = normalize(uLightDir);
  float hemi = 0.5 + 0.5 * n.y;
  vec3 ambient = albedo * mix(vec3(0.31, 0.34, 0.37), vec3(0.46, 0.50, 0.56), hemi) * uAmbientScale;
  float lambert = max(dot(n, light), 0.0);
  vec3 shadowDx = dFdx(vSunClip);
  vec3 shadowDy = dFdy(vSunClip);
  float sun = lambert > 0.0 ? lambert * sunVisibility(shadowDx, shadowDy) * uSunIntensity : 0.0;
  vec3 directLight = 0.65 * vec3(1.06, 0.99, 0.89);
  vec3 lit = ambient + albedo * directLight * sun;

  if (water == 0.0) {
    vec3 halfVector = light + view;
    halfVector /= max(length(halfVector), 1e-4);
    float wetUp = uWet * smoothstep(0.18, 0.90, face.y);
    float roughness = max(0.55, detail.roughness - 0.19 * wetUp);
    float gloss = 1.0 - roughness;
    float highlight = pow(max(dot(n, halfVector), 0.0), 4.0 + 34.0 * gloss * gloss);
    float sheen = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 4.0);
    lit += sun * (directLight * detail.reflectance * highlight + uFogColor * 0.09 * wetUp * (0.12 + 0.88 * sheen));
  }
  float fog = smoothstep(uFogRange.x, uFogRange.y, dist);
  lit = mix(lit, uFogColor, fog);
  outColor = vec4(lit, water);
  // Water stores fog transmission. Opaque pixels can tag a façade or its glazing.
  float aux = water > 0.0 ? 1.0 - fog : (masonry ? 0.5 : float(flatWall && isDarkGlazing(vColor)));
  outAmbient = vec4(ambient * (1.0 - fog), aux);
}
