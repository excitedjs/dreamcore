#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
uniform mat4 uVP;
out vec3 vNormal;
out vec3 vColor;
out vec3 vWorld;
void main() {
  vWorld = aPos;
  vNormal = aNormal;
  vColor = aColor;
  gl_Position = uVP * vec4(aPos, 1.0);
}
