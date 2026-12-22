const float EXPOSURE = 1.24;
const float SATURATION = 0.82;
const float FILM_GRAIN = 0.008;

vec3 filmGrade(vec3 radiance, vec2 uv, vec2 pixel) {
  vec3 c = max(radiance * EXPOSURE, vec3(0.0));
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, SATURATION);

  // A filmic shoulder protects lit plaster and haze while the toe retains grit in shade.
  c = clamp((c * (2.04 * c + 0.162)) / (c * (2.04 * c + 0.75) + 0.228), 0.0, 1.0);
  c = linearToSrgb(c);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.055);
  c = mix(vec3(0.018, 0.022, 0.025), vec3(0.983, 0.978, 0.960), c);

  vec2 frame = 2.0 * uv - 1.0;
  c *= 1.0 - 0.052 * smoothstep(0.38, 2.0, dot(frame, frame));
  float grain = fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))) - 0.5;
  return clamp(c + grain * FILM_GRAIN, 0.0, 1.0);
}
