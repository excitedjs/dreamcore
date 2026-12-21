#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uScene;
out vec4 outColor;

void main() {
  outColor = texture(uScene, vUV);
}
