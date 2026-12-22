uniform highp sampler2D uRayTree;
uniform int uRayNodeCount;

const float SCENE_RAY_DISTANCE = 260.0;

struct SceneRayHit {
  float t;
  int boxId;
  vec3 normal;
};

vec4 rayTexel(int index, int width) {
  return texelFetch(uRayTree, ivec2(index % width, index / width), 0);
}

vec3 hitBoxNormal(vec3 point, vec3 lo, vec3 hi) {
  vec3 toLo = abs(point - lo);
  vec3 toHi = abs(hi - point);
  vec3 face = min(toLo, toHi);
  int axis = face.x <= face.y && face.x <= face.z ? 0 : (face.y <= face.z ? 1 : 2);
  vec3 normal = vec3(0.0);
  normal[axis] = toLo[axis] <= toHi[axis] ? -1.0 : 1.0;
  return normal;
}

SceneRayHit raytrace_scene(vec3 origin, vec3 dir) {
  SceneRayHit hit = SceneRayHit(SCENE_RAY_DISTANCE, -1, vec3(0.0));
  if (uRayNodeCount == 0) return hit;

  // Match the median tree's maximum of eight splits for 256 boxes.
  int stack[9];
  stack[0] = 0;
  int pending = 1;
  int width = textureSize(uRayTree, 0).x;
  bvec3 parallel = equal(dir, vec3(0.0));
  vec3 invDir = 1.0 / mix(dir, vec3(1.0), parallel);

  for (int i = 0; i < uRayNodeCount && pending > 0; ++i) {
    int index = stack[--pending];
    vec4 lo = rayTexel(2 * index, width);
    vec4 hi = rayTexel(2 * index + 1, width);
    vec3 outside = max(lo.xyz - origin, origin - hi.xyz);
    if (any(greaterThan(mix(vec3(0.0), outside, parallel), vec3(0.0)))) continue;

    vec3 a = (lo.xyz - origin) * invDir;
    vec3 b = (hi.xyz - origin) * invDir;
    vec3 front = mix(min(a, b), vec3(-1e30), parallel);
    vec3 back = mix(max(a, b), vec3(1e30), parallel);
    float enter = max(front.x, max(front.y, front.z));
    float exit = min(back.x, min(back.y, back.z));
    if (exit < max(0.0, enter) || enter > hit.t) continue;

    if (lo.w < 0.0) {
      int boxId = int(-lo.w) - 1;
      float t = enter >= 0.0 ? enter : exit;
      if (t < hit.t || (t == hit.t && boxId < hit.boxId)) {
        hit = SceneRayHit(t, boxId, hitBoxNormal(origin + t * dir, lo.xyz, hi.xyz));
      }
    } else {
      stack[pending++] = int(hi.w);
      stack[pending++] = int(lo.w);
    }
  }
  return hit;
}

vec3 shadeSceneRay(SceneRayHit hit) {
  float tint = float((hit.boxId * 13) % 7) / 6.0;
  vec3 albedo = srgbToLinear(mix(vec3(0.69, 0.46, 0.31), vec3(0.36, 0.48, 0.59), tint));
  float direct = max(dot(hit.normal, normalize(uLightDir)), 0.0) * uSkyGlow;
  vec3 ambient = vec3(0.36) + 0.30 * skyColor(hit.normal);
  return albedo * (ambient + 0.40 * direct);
}
