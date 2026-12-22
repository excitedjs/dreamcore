uniform float uRain;
uniform float uTime;

vec2 rainHash(vec2 cell) {
  vec3 p = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.xx + p.yz) * p.zy);
}

float rainLayer(vec2 pixel, vec2 cellSize, float fallRate, float seed, float width, float streakLength) {
  // Positive scroll in this coordinate system moves streaks down the screen.
  float x = (pixel.x + 0.14 * pixel.y) / cellSize.x;
  float column = floor(x) + seed;
  float stagger = fract(52.9829189 * fract(column * 0.103146));
  vec2 grid = vec2(x, pixel.y / cellSize.y + uTime * fallRate + stagger);
  vec2 cell = floor(grid);
  // Keep the hash periodic across the host's 16-second animation wrap.
  vec2 random = rainHash(vec2(column, mod(cell.y, fallRate * 16.0)));
  vec2 local = fract(grid) * cellSize;
  vec2 center = mix(vec2(0.17, 0.32), vec2(0.83, 0.68), random) * cellSize;
  float span = streakLength * mix(0.78, 1.18, random.x);
  float along = (local.y - center.y) / span + 0.5;
  float tail = smoothstep(0.0, 0.14, along) * (1.0 - smoothstep(0.28, 1.0, along));
  float line = 1.0 - smoothstep(0.16, width, abs(local.x - center.x));
  float threshold = fract(random.x + 1.618 * random.y);
  float coverage = smoothstep(threshold - 0.08, threshold + 0.08, 0.84 * uRain);
  return tail * line * coverage;
}

float rainOpacity(vec2 pixel) {
  float farStreaks = rainLayer(pixel, vec2(11.0, 52.0), 10.0, 27.0, 0.95, 14.0);
  float nearStreaks = rainLayer(pixel, vec2(18.0, 76.0), 14.0, 103.0, 1.35, 24.0);
  return uRain * (0.13 * farStreaks + 0.23 * nearStreaks);
}
