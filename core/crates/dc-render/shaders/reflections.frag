uniform highp sampler2D uScene;
uniform mat4 uCameraVP;
uniform vec3 uEye;
uniform int uRaySteps;
uniform float uRayDistance;
out vec4 outColor;

vec3 screenPoint(vec4 clip) {
  return 0.5 + 0.5 * clip.xyz / clip.w;
}

bool behindOpaque(vec3 screen, ivec2 size, out float depth) {
  if (any(lessThan(screen.xy, vec2(0.0))) || any(greaterThanEqual(screen.xy, vec2(1.0)))) {
    depth = 1.0;
    return false;
  }
  ivec2 pixel = ivec2(screen.xy * vec2(size));
  depth = texelFetch(uSceneDepth, pixel, 0).r;
  return screen.z >= depth && depth < 1.0 && texelFetch(uScene, pixel, 0).a < 0.03;
}

vec4 traceReflection(vec3 origin, vec3 direction, ivec2 size) {
  vec4 clipOrigin = uCameraVP * vec4(origin, 1.0);
  vec4 clipDirection = uCameraVP * vec4(direction, 0.0);
  float previous = 0.0;
  bool wasBehind = false;
  for (int i = 1; i <= uRaySteps; ++i) {
    float phase = float(i) / float(uRaySteps);
    float t = 0.20 + uRayDistance * phase * phase;
    vec4 clip = clipOrigin + t * clipDirection;
    if (clip.w <= 0.0 || any(greaterThanEqual(abs(clip.xyz), vec3(clip.w)))) break;

    float depth;
    bool behind = behindOpaque(screenPoint(clip), size, depth);
    if (behind && !wasBehind) {
      float low = previous;
      float high = t;
      for (int j = 0; j < 4; ++j) {
        float middle = 0.5 * (low + high);
        if (behindOpaque(screenPoint(clipOrigin + middle * clipDirection), size, depth)) {
          high = middle;
        } else {
          low = middle;
        }
      }

      vec3 hit = screenPoint(clipOrigin + high * clipDirection);
      ivec2 pixel = ivec2(hit.xy * vec2(size));
      depth = texelFetch(uSceneDepth, pixel, 0).r;
      vec4 samplePoint = unprojectDepth(pixel, size, depth);
      vec3 samplePosition = samplePoint.xyz / samplePoint.w;
      float thickness = clamp(0.24 + 1.6 * pixelFootprint(samplePoint, size), 0.28, 1.4);
      // A depth crossing at a silhouette can jump to unrelated foreground geometry.
      if (length(samplePosition - (origin + high * direction)) < thickness) {
        vec2 border = min(hit.xy, 1.0 - hit.xy);
        float edge = smoothstep(0.0, 0.065, min(border.x, border.y));
        float distanceFade = 1.0 - smoothstep(0.7 * uRayDistance, uRayDistance, high);
        return vec4(texelFetch(uScene, pixel, 0).rgb, edge * distanceFade);
      }
    }
    wasBehind = behind;
    previous = t;
  }
  return vec4(0.0);
}

void main() {
  ivec2 size = textureSize(uSceneDepth, 0);
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  if (texelFetch(uScene, pixel, 0).a == 0.0) {
    outColor = vec4(0.0);
    return;
  }

  float depth = texelFetch(uSceneDepth, pixel, 0).r;
  vec4 point = unprojectDepth(pixel, size, depth);
  vec3 surface = point.xyz / point.w;
  vec4 nearPoint = unprojectDepth(pixel, size, 0.0);
  vec3 incident = normalize(surface - nearPoint.xyz / nearPoint.w);

  vec2 xz = (surface + uEye).xz;
  vec2 ripples = vec2(sin(dot(xz, vec2(1.48, 0.86))), sin(dot(xz, vec2(-0.79, 1.18))));
  vec3 normal = normalize(vec3(0.016 * ripples.x, 1.0, 0.016 * ripples.y));
  vec3 ray = reflect(incident, normal);
  vec3 origin = surface + vec3(0.0, 0.12, 0.0);
  vec4 hit = traceReflection(origin, ray, size);
  vec3 fallback = skyColor(ray);
  if (uRayNodeCount > 0 && hit.a < 1.0) {
    SceneRayHit sceneHit = raytrace_scene(origin + uEye, ray);
    if (sceneHit.boxId >= 0) {
      float visibility = 1.0 - smoothstep(0.72 * SCENE_RAY_DISTANCE, SCENE_RAY_DISTANCE, sceneHit.t);
      fallback = mix(fallback, shadeSceneRay(sceneHit), visibility);
    }
  }
  vec3 reflected = mix(fallback, hit.rgb, hit.a);
  float cosTheta = clamp(dot(-incident, normal), 0.0, 1.0);
  float fresnel = 0.075 + 0.85 * pow(1.0 - cosTheta, 5.0);
  outColor = vec4(reflected, fresnel);
}
