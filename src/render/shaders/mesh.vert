#version 300 es
// Loom parts, shuttles, the comb: plain meshes placed by a model matrix.
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;
uniform vec3 uGrainScale;
out vec3 vPos;
out vec3 vN;
out vec3 vObj;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vPos = w.xyz;
  vN = normalize(uNormalMat * aNrm);
  vObj = aPos * uGrainScale;
  gl_Position = uViewProj * w;
}
