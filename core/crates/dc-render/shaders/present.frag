in vec2 vUV;
uniform highp sampler2D uScene;
uniform highp sampler2D uAmbient;
uniform sampler2D uOcclusion;
uniform highp sampler2D uReflection;
uniform vec3 uFogColor;
out vec4 outColor;

float sampleOcclusion(ivec2 pixel, ivec2 size) {
  float depth = texelFetch(uSceneDepth, pixel, 0).r;
  if (depth >= 1.0) return 1.0;
  vec4 point = unprojectDepth(pixel, size, depth);
  vec3 center = point.xyz / point.w;
  float edge = max(0.15, 2.5 * pixelFootprint(point, size));

  ivec2 aoSize = textureSize(uOcclusion, 0);
  vec2 grid = vUV * vec2(aoSize) - 0.5;
  ivec2 start = ivec2(floor(grid));
  vec2 f = fract(grid);
  float weight = 0.0;
  float blocked = 0.0;
  for (int y = 0; y <= 1; ++y) {
    for (int x = 0; x <= 1; ++x) {
      ivec2 tap = clamp(start + ivec2(x, y), ivec2(0), aoSize - 1);
      ivec2 anchor = depthAnchor(tap, aoSize, size);
      float sampleDepth = texelFetch(uSceneDepth, anchor, 0).r;
      if (sampleDepth >= 1.0) continue;

      vec4 neighbor = unprojectDepth(anchor, size, sampleDepth);
      float distanceToTap = length(neighbor.xyz / neighbor.w - center);
      vec2 bilinear = mix(1.0 - f, f, vec2(x, y));
      float w = bilinear.x * bilinear.y * (1.0 - smoothstep(edge, edge * 1.8, distanceToTap));
      blocked += w * (1.0 - texelFetch(uOcclusion, tap, 0).r);
      weight += w;
    }
  }
  // Fade towards unoccluded if almost none of the taps match this surface.
  return 1.0 - blocked / max(weight, 0.2);
}

float glazingRunoff(ivec2 pixel, ivec2 size) {
  float depth = texelFetch(uSceneDepth, pixel, 0).r;
  vec4 wall = unprojectDepth(pixel, size, depth);
  float footprint = pixelFootprint(wall, size);
  if (footprint > 0.13) return 0.0;
  int stride = int(clamp(round(0.075 / footprint), 1.0, 9.0));
  vec3 center = wall.xyz / wall.w;
  float grime = 0.0;
  for (int i = 1; i <= 2; ++i) {
    ivec2 tap = pixel + ivec2(0, i * stride);
    if (tap.y >= size.y || texelFetch(uAmbient, tap, 0).a < 0.95 || texelFetch(uScene, tap, 0).a > 0.0) continue;
    float tapDepth = texelFetch(uSceneDepth, tap, 0).r;
    vec4 surface = unprojectDepth(tap, size, tapDepth);
    vec3 delta = surface.xyz / surface.w - center;
    if (delta.y > 0.0) {
      grime = max(grime, 1.0 - smoothstep(0.065, 0.23, length(delta)));
    }
  }
  return grime;
}

void main() {
  vec4 scene = texture(uScene, vUV);
  vec4 ambient = texture(uAmbient, vUV);
  if (any(greaterThan(ambient.rgb, vec3(0.0)))) {
    ivec2 size = textureSize(uSceneDepth, 0);
    ivec2 pixel = clamp(ivec2(vUV * vec2(size)), ivec2(0), size - 1);
    float contact = pow(sampleOcclusion(pixel, size), 1.28);
    scene.rgb = max(vec3(0.0), scene.rgb - ambient.rgb * (1.0 - contact));
    if (scene.a == 0.0 && ambient.a > 0.4 && ambient.a < 0.6) {
      scene.rgb *= 1.0 - 0.16 * glazingRunoff(pixel, size);
    }
  }
  if (scene.a > 0.0) {
    vec4 reflection = texture(uReflection, vUV);
    vec3 fogged = mix(uFogColor, reflection.rgb, ambient.a);
    scene.rgb = mix(scene.rgb, fogged, scene.a * reflection.a);
  }
  vec3 display = filmGrade(scene.rgb, vUV, gl_FragCoord.xy);
  if (uRain > 0.0) {
    float pixelScale = 720.0 / float(textureSize(uScene, 0).y);
    float alpha = rainOpacity(gl_FragCoord.xy * pixelScale);
    vec3 rainTint = mix(vec3(0.72, 0.80, 0.88), linearToSrgb(uFogColor), 0.32);
    display = mix(display, max(display, rainTint), alpha);
  }
  outColor = vec4(display, 1.0);
}
