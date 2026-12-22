uniform highp sampler2DArray uMaterialAlbedo;
uniform highp sampler2DArray uMaterialSurface;
// RGB is the linear albedo calibration, W is the packed layer plus one.
uniform vec4 uMaterialParams[15];
// XY is repeats per metre and Z is tangent-space relief strength.
uniform vec3 uMaterialRepeat[15];

const int ASPHALT = 0;
const int PAVERS = 2;
const int GRASS = 8;
const int DIRT = 9;
const int WHITE_TILE = 14;

bool materialReady(int index) {
  return uMaterialParams[index].w > 0.0;
}

bool insidePaletteEdge(vec2 p, vec2 from, vec2 to) {
  vec2 edge = to - from;
  vec2 rel = p - from;
  return edge.x * rel.y - edge.y * rel.x <= 0.002 * length(edge);
}

bool isMappedGround(vec3 color, vec3 face) {
  // The survey blends grass, dry soil and rock before applying a common
  // brightness factor. Their chromaticity triangle rejects most foliage.
  float energy = dot(color, vec3(1.0));
  if (face.y <= 0.48 || energy < 0.75 || energy > 1.35) return false;
  vec2 chroma = color.rg / energy;
  const vec2 grass = vec2(0.235, 0.365) / 0.795;
  const vec2 dry = vec2(0.46, 0.43) / 1.18;
  const vec2 rock = vec2(0.44, 0.43) / 1.28;
  return insidePaletteEdge(chroma, grass, dry) && insidePaletteEdge(chroma, dry, rock) &&
    insidePaletteEdge(chroma, rock, grass);
}

int housingMaterial(vec3 color) {
  // The planner varies the luminance of these shell tones per building.
  // Match both chromaticity and the plausible brightness band so trim,
  // windows, branches and sills keep their own finishes.
  const vec3 tones[7] = vec3[7](
    vec3(163, 89, 65), vec3(140, 146, 139), vec3(166, 126, 100),
    vec3(214, 200, 169), vec3(206, 174, 122), vec3(221, 220, 208),
    vec3(212, 158, 148)
  );
  const int finishes[7] = int[7](6, 5, 5, 3, 3, WHITE_TILE, 12);
  float energy = dot(color, vec3(1.0));
  vec3 chroma = color / max(energy, 0.01);
  float best = 0.00018;
  int material = -1;
  for (int i = 0; i < 7; ++i) {
    float calibration = dot(tones[i], vec3(1.0));
    float shade = 255.0 * energy / calibration;
    vec3 error = chroma - tones[i] / calibration;
    float distance = dot(error, error);
    if (shade > 0.86 && shade < 1.10 && distance < best) {
      best = distance;
      material = finishes[i];
    }
  }
  return material;
}

struct MappedMaterial {
  vec3 gain;
  vec2 tilt;
  float roughness;
};

MappedMaterial sampleMaterial(int index, vec2 metres, vec2 mx, vec2 my, float patchBlend, float nearWeight) {
  vec4 params = uMaterialParams[index];
  vec3 repeat = uMaterialRepeat[index];
  vec3 coord = vec3(metres * repeat.xy, params.w - 1.0);
  vec2 gx = mx * repeat.xy;
  vec2 gy = my * repeat.xy;
  vec3 color = textureGrad(uMaterialAlbedo, coord, gx, gy).rgb;
  vec4 data = vec4(vec2(128.0 / 255.0), 0.89, 0.5);
  if (nearWeight > 0.0) {
    data = textureGrad(uMaterialSurface, coord, gx, gy);
  }
  // Cross-fade two phases of irregular ground maps using a much larger wear
  // field. Keep masonry and paving phase fixed to preserve the bond.
  if (patchBlend > 0.0) {
    coord.xy += vec2(0.367, 0.613);
    color = mix(color, textureGrad(uMaterialAlbedo, coord, gx, gy).rgb, patchBlend);
    if (nearWeight > 0.0) {
      data = mix(data, textureGrad(uMaterialSurface, coord, gx, gy), patchBlend);
    }
  }
  vec3 gain = clamp(color * params.rgb, 0.20, 2.8);
  if (index == WHITE_TILE) {
    // The legacy white-tile housing tones down the printed brown bands.
    float brightness = dot(gain, vec3(0.2126, 0.7152, 0.0722));
    gain = mix(vec3(brightness), gain, 0.42);
  }
  gain *= 1.0 + nearWeight * (data.a - 0.5) * 0.20;
  // The authored data stores XY only. Its green axis points up the image,
  // while increasing projected V goes down. Blue is roughness.
  vec2 tilt = (data.rg - 128.0 / 255.0) * vec2(2.0, -2.0) * repeat.z * nearWeight;
  return MappedMaterial(gain, tilt, clamp(data.b, 0.56, 0.98));
}

MappedMaterial mixMaterials(MappedMaterial a, MappedMaterial b, float weight) {
  return MappedMaterial(mix(a.gain, b.gain, weight), mix(a.tilt, b.tilt, weight), mix(a.roughness, b.roughness, weight));
}

vec3 mappedNormal(vec3 face, vec3 normal, vec3 uAxis, vec3 vAxis, vec2 tilt) {
  vec3 tangent = normalize(uAxis - face * dot(uAxis, face));
  vec3 bitangent = normalize(vAxis - face * dot(vAxis, face) - tangent * dot(vAxis, tangent));
  return normalize(normal + tangent * tilt.x + bitangent * tilt.y);
}

void textureMaterial(
  int index, bool wall, vec3 p, vec3 dx, vec3 dy, vec3 face, float pixel, float dist,
  inout vec3 albedo, inout vec3 normal, inout float roughness
) {
  vec3 uAxis = wall ? normalize(vec3(face.z, 0.0, -face.x)) : vec3(1.0, 0.0, 0.0);
  vec3 vAxis = wall ? vec3(0.0, -1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec2 uv = vec2(dot(p, uAxis), dot(p, vAxis));
  vec2 mx = vec2(dot(dx, uAxis), dot(dx, vAxis));
  vec2 my = vec2(dot(dy, uAxis), dot(dy, vAxis));
  float nearWeight = 1.0 - smoothstep(30.0, 62.0, dist);
  MappedMaterial value = MappedMaterial(vec3(1.0), vec2(0.0), roughness);
  if (index == GRASS) {
    float soilPatch = surfaceNoise(p.xz + 15.72, 0.46, pixel);
    float heightAndSlope = max(smoothstep(12.0, 48.0, p.y), smoothstep(0.03, 0.27, 1.0 - face.y));
    float bare = smoothstep(0.26, 0.76, 0.32 * heightAndSlope + 0.68 * soilPatch);
    MappedMaterial grass = value;
    MappedMaterial soil = value;
    if (bare < 1.0 && materialReady(GRASS)) {
      grass = sampleMaterial(GRASS, uv, mx, my, 0.0, nearWeight);
    }
    if (bare > 0.0 && materialReady(DIRT)) {
      soil = sampleMaterial(DIRT, uv, mx, my, 0.0, nearWeight);
      albedo = mix(albedo, srgbToLinear(vec3(0.39, 0.335, 0.248)), 0.44 * bare);
    }
    value = mixMaterials(grass, soil, bare);
  } else {
    float blend = index == ASPHALT
      ? smoothstep(0.30, 0.70, surfaceNoise(p.xz + 9.5, 0.115, pixel))
      : 0.0;
    value = sampleMaterial(index, uv, mx, my, blend, nearWeight);
  }
  float contrast = index == GRASS ? 0.72 : index == WHITE_TILE ? 0.46 : 0.85;
  albedo *= mix(vec3(1.0), value.gain, contrast);
  normal = mappedNormal(face, normal, uAxis, vAxis, value.tilt);
  roughness = mix(roughness, value.roughness, 0.58 * nearWeight);
}
