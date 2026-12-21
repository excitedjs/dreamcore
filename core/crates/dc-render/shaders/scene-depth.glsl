precision highp float;
precision highp int;

uniform highp sampler2D uSceneDepth;
uniform mat4 uInvCameraVP;
uniform vec2 uProjectionScale;

ivec2 depthAnchor(ivec2 aoPixel, ivec2 aoSize, ivec2 sceneSize) {
  return ((aoPixel * 2 + 1) * sceneSize) / (aoSize * 2);
}

vec4 unprojectDepth(ivec2 pixel, ivec2 size, float depth) {
  vec2 uv = (vec2(pixel) + 0.5) / vec2(size);
  return uInvCameraVP * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
}

float pixelFootprint(vec4 point, ivec2 size) {
  return 1.0 / max(abs(point.w) * uProjectionScale.y * float(size.y), 0.00001);
}
