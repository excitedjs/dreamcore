// Linear columns are horizon (also used for scene fog), zenith and low haze.
uniform mat3 uSkyPalette;
uniform float uSkyGlow;
uniform vec3 uLightDir;

vec3 skyColor(vec3 ray) {
  vec3 horizon = uSkyPalette[0];
  vec3 zenith = uSkyPalette[1];
  vec3 lowHaze = uSkyPalette[2];
  vec3 sky = mix(lowHaze, horizon, smoothstep(-0.5, 0.0, ray.y));
  sky = mix(sky, zenith, smoothstep(0.0, 0.6, ray.y));
  float glow = uSkyGlow * pow(max(dot(ray, normalize(uLightDir)), 0.0), 12.0);
  return sky + vec3(0.23, 0.14, 0.063) * glow;
}
