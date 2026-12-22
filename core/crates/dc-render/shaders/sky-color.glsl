vec3 skyColor(vec3 ray, vec3 lightDir) {
  vec3 horizon = vec3(0.60, 0.69, 0.80);
  vec3 zenith = vec3(0.24, 0.43, 0.67);
  vec3 lowHaze = vec3(0.43, 0.54, 0.68);
  vec3 sky = mix(lowHaze, horizon, smoothstep(-0.5, 0.0, ray.y));
  sky = mix(sky, zenith, smoothstep(0.0, 0.6, ray.y));
  float glow = pow(max(dot(ray, normalize(lightDir)), 0.0), 12.0);
  return sky + vec3(0.28, 0.17, 0.08) * glow;
}
