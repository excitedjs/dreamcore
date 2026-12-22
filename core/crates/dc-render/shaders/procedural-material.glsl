struct SurfaceDetail {
  vec3 color;
  float relief;
  float roughness;
  float reflectance;
};

vec2 materialHash(vec2 cell) {
  vec3 q = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 19.19);
  return fract((q.xx + q.yz) * q.zy);
}

float surfaceNoise(vec2 p, float rate, float pixel) {
  float footprint = pixel * rate;
  if (footprint >= 0.9) return 0.5;
  vec2 cell = floor(p * rate);
  vec2 t = fract(p * rate);
  t = t * t * (3.0 - 2.0 * t);
  float a = materialHash(cell).x;
  float b = materialHash(cell + vec2(1.0, 0.0)).x;
  float c = materialHash(cell + vec2(0.0, 1.0)).x;
  float d = materialHash(cell + vec2(1.0)).x;
  float signal = mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
  return mix(signal, 0.5, smoothstep(0.25, 0.9, footprint));
}

float asphaltCrack(vec2 p, float pixel, float width) {
  if (pixel >= 0.075) return 0.0;
  // The two nearest jittered cells meet at a crack. Approximate its pixel coverage.
  const float pitch = 0.94;
  vec2 grid = p / pitch;
  vec2 cell = floor(grid);
  vec2 local = fract(grid);
  float nearest = 9.0;
  float second = 9.0;
  for (int y = -1; y <= 1; ++y) {
    for (int x = -1; x <= 1; ++x) {
      vec2 offset = vec2(x, y);
      vec2 delta = offset + 0.12 + 0.76 * materialHash(cell + offset) - local;
      float d = dot(delta, delta);
      second = min(second, max(nearest, d));
      nearest = min(nearest, d);
    }
  }
  float edge = 0.5 * pitch * (sqrt(second) - sqrt(nearest));
  float aa = max(0.001, pixel * 0.42);
  float coverage = 1.0 - smoothstep(max(0.0, width - aa), width + aa, edge);
  return coverage * min(1.0, 1.4 * width / aa) * (1.0 - smoothstep(0.025, 0.075, pixel));
}

SurfaceDetail asphaltDetail(vec3 color, vec2 p, float pixel, bool mapped) {
  float age = surfaceNoise(p, 0.32, pixel);
  float stain = surfaceNoise(p + vec2(11.7, 4.3), 1.15, pixel);
  vec3 binder = mix(vec3(0.354, 0.353, 0.348), vec3(0.475, 0.451, 0.420), age);
  binder += 0.52 * (color - vec3(0.235, 0.235, 0.245));
  float repairs = smoothstep(0.55, 0.77, 0.58 * stain + 0.42 * age);
  if (mapped) return SurfaceDetail(binder * (1.0 - 0.13 * repairs), 0.0, 0.89, 0.029);

  float aggregate = surfaceNoise(p, 8.4, pixel);
  float grit = surfaceNoise(p + 1.07, 33.0, pixel);
  vec2 irregular = vec2(stain - 0.5, age - 0.5) * 0.38;
  irregular += 0.09 * (vec2(aggregate, surfaceNoise(p.yx + 2.1, 7.6, pixel)) - 0.5);
  float cracking = asphaltCrack(p + irregular, pixel, 0.0022 + 0.0044 * aggregate);
  cracking *= smoothstep(0.39, 0.70, age * 0.55 + stain * 0.45);
  binder *= 1.0 + 0.28 * (aggregate - 0.5) + 0.22 * (grit - 0.5) - 0.18 * repairs - 0.31 * cracking;
  float relief = 0.0025 * (aggregate - 0.5) + 0.0020 * (grit - 0.5) - 0.0021 * cracking;
  return SurfaceDetail(binder, relief, 0.89, 0.029);
}

SurfaceDetail groundDetail(vec3 color, vec2 p, float pixel) {
  float cover = surfaceNoise(p, 0.29, pixel);
  float patches = surfaceNoise(p + 15.72, 1.6, pixel);
  float grit = surfaceNoise(p, 18.0, pixel);
  float soil = smoothstep(0.47, 0.80, cover * 0.65 + patches * 0.35);
  vec3 grass = mix(color, vec3(dot(color, vec3(0.23, 0.67, 0.10))), 0.22);
  vec3 dirt = mix(grass, vec3(0.415, 0.372, 0.298), 0.58);
  vec3 weathered = mix(grass, dirt, soil);
  weathered *= 0.93 + 0.16 * cover + 0.20 * (patches - 0.5) + 0.14 * (grit - 0.5);
  return SurfaceDetail(weathered, 0.007 * (patches - 0.5) + 0.004 * (grit - 0.5), 0.96, 0.014);
}

SurfaceDetail paverDetail(vec3 color, vec2 p, float pixel, bool mapped) {
  float wear = 0.94 + 0.12 * surfaceNoise(p, 0.7, pixel);
  if (mapped) return SurfaceDetail(color * wear, 0.0, 0.87, 0.022);

  vec2 grid = p / 0.30;
  vec2 edge = (0.5 - abs(fract(grid) - 0.5)) * 0.30;
  float aa = max(0.001, 0.5 * pixel);
  float seam = (1.0 - smoothstep(0.002, 0.006 + aa, min(edge.x, edge.y))) * min(1.0, 0.008 / aa);
  float mottling = (materialHash(floor(grid)).x - 0.5) * (1.0 - smoothstep(0.05, 0.15, pixel));
  return SurfaceDetail(color * wear * (1.0 + 0.16 * mottling - 0.30 * seam), -0.003 * seam, 0.87, 0.022);
}

SurfaceDetail facadeDetail(vec3 color, vec3 p, vec3 normal, float pixel, bool mapped) {
  vec2 uv = vec2(dot(p.xz, normalize(vec2(normal.z, -normal.x))), p.y);
  float plaster = surfaceNoise(uv, 1.25, pixel);
  float pores = mapped ? 0.5 : surfaceNoise(uv + 7.35, 34.0, pixel);
  float finish = 0.94 + 0.20 * (plaster - 0.5) + 0.18 * (pores - 0.5);
  float relief = 0.0036 * (pores - 0.5);

  float sill = abs(fract((uv.y - 0.26) / 2.85) - 0.5);
  float runoff = surfaceNoise(uv * vec2(1.7, 0.20) + 4.11, 2.1, pixel * 1.7);
  float band = 1.0 - smoothstep(0.014, 0.11, sill);
  finish -= 0.045 * band + 0.12 * band * runoff + 0.08 * smoothstep(0.50, 0.82, runoff);

  // Mid-value shell colors carry locally staggered masonry; pale walls keep a plaster finish.
  float masonry = mapped ? 0.0 :
    (1.0 - smoothstep(0.66, 0.75, color.r)) * (1.0 - smoothstep(0.030, 0.080, pixel));
  if (masonry > 0.0) {
    vec2 brick = uv / vec2(0.245, 0.074);
    brick.x += 0.5 * mod(floor(brick.y), 2.0);
    vec2 cell = floor(brick);
    vec2 edge = (0.5 - abs(fract(brick) - 0.5)) * vec2(0.245, 0.074);
    float aa = max(0.001, 0.48 * pixel);
    float joint = 1.0 - smoothstep(0.002, 0.006 + aa, min(edge.x, edge.y) + 0.005 * (pores - 0.5));
    joint *= min(1.0, 0.007 / aa);
    finish += masonry * (0.18 * (materialHash(cell).x - 0.5) - 0.24 * joint);
    relief -= 0.0037 * masonry * joint;
  }
  vec3 wall = mix(color, vec3(0.55, 0.50, 0.43), 0.09 + 0.10 * (1.0 - plaster));
  return SurfaceDetail(wall * finish, relief, 0.86, 0.017);
}

bool isMasonry(vec3 color) {
  return max(color.r, color.g) > 0.42 && color.g - color.r < 0.038;
}

bool isDarkGlazing(vec3 color) {
  float high = max(color.r, max(color.g, color.b));
  float low = min(color.r, min(color.g, color.b));
  return high > 0.125 && high < 0.178 && high - low < 0.072;
}

bool isRoad(vec3 color, vec3 face) {
  const vec3 roadMain = vec3(0.235, 0.235, 0.245);
  const vec3 roadLocal = vec3(0.285, 0.285, 0.295);
  return face.y > 0.45 && min(length(color - roadMain), length(color - roadLocal)) < 0.005;
}

bool isGround(vec3 color, vec3 face) {
  return face.y > 0.48 && color.r < 0.51 && color.g - color.b > 0.065 && color.r - color.b > 0.025;
}

vec3 reliefNormal(vec3 normal, vec3 dx, vec3 dy, float heightDx, float heightDy) {
  vec3 sx = cross(dy, normal);
  vec3 sy = cross(normal, dx);
  float det = dot(dx, sx);
  if (abs(det) < 1e-9) return normal;
  vec3 gradient = (sx * heightDx + sy * heightDy) / det;
  return normalize(normal - gradient * min(1.0, 0.40 / max(length(gradient), 1e-5)));
}
