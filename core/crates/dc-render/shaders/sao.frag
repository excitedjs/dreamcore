uniform ivec2 uAoSize;
out vec4 outColor;

const int SAMPLE_COUNT = 16;
const float RADIUS = 3.2;
const mat2 SPIRAL = mat2(-0.737369, 0.675490, -0.675490, -0.737369);

bool inside(ivec2 pixel, ivec2 size) {
  return all(greaterThanEqual(pixel, ivec2(0))) && all(lessThan(pixel, size));
}

vec3 neighborDelta(ivec2 pixel, ivec2 size, vec3 center) {
  if (inside(pixel, size)) {
    float depth = texelFetch(uSceneDepth, pixel, 0).r;
    if (depth < 1.0) {
      vec4 point = unprojectDepth(pixel, size, depth);
      return point.xyz / point.w - center;
    }
  }
  return vec3(1e5);
}

vec3 surfaceDerivative(ivec2 pixel, ivec2 axis, ivec2 size, vec3 center) {
  vec3 forward = neighborDelta(pixel + axis, size, center);
  vec3 backward = -neighborDelta(pixel - axis, size, center);
  return dot(forward, forward) < dot(backward, backward) ? forward : backward;
}

float obscurance(ivec2 pixel, ivec2 size) {
  float depth = texelFetch(uSceneDepth, pixel, 0).r;
  if (depth >= 1.0) return 1.0;

  vec4 point = unprojectDepth(pixel, size, depth);
  vec3 center = point.xyz / point.w;
  vec2 radiusPixels = min(vec2(64.0), uProjectionScale * vec2(size) * (abs(point.w) * RADIUS));
  if (max(radiusPixels.x, radiusPixels.y) < 2.0) return 1.0;

  vec3 dx = surfaceDerivative(pixel, ivec2(1, 0), size, center);
  vec3 dy = surfaceDerivative(pixel, ivec2(0, 1), size, center);
  vec3 crossProduct = cross(dx, dy);
  if (max(dot(dx, dx), dot(dy, dy)) > RADIUS * RADIUS || dot(crossProduct, crossProduct) < 1e-12) {
    return 1.0;
  }
  vec3 normal = normalize(crossProduct);
  float bias = max(0.035, 0.22 * pixelFootprint(point, size));

  float phase = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 dir = vec2(cos(phase), sin(phase));
  float blocked = 0.0;
  for (int i = 0; i < SAMPLE_COUNT; ++i) {
    float t = (float(i) + 0.5) / float(SAMPLE_COUNT);
    ivec2 offset = ivec2(round(dir * mix(vec2(1.0), radiusPixels, t * t)));
    dir = SPIRAL * dir;
    if (all(equal(offset, ivec2(0)))) continue;

    vec3 delta = neighborDelta(pixel + offset, size, center);
    float distanceSq = dot(delta, delta);
    float falloff = max(0.0, 1.0 - distanceSq / (RADIUS * RADIUS));
    // Reject samples across a silhouette if they are outside the local sphere.
    float elevation = (dot(normal, delta) - bias) * inversesqrt(distanceSq + 0.01);
    blocked += max(0.0, elevation - 0.06) * falloff * falloff;
  }

  return exp(-6.0 * blocked / float(SAMPLE_COUNT));
}

void main() {
  ivec2 size = textureSize(uSceneDepth, 0);
  ivec2 pixel = depthAnchor(ivec2(gl_FragCoord.xy), uAoSize, size);
  outColor = vec4(obscurance(pixel, size), 0.0, 0.0, 1.0);
}
