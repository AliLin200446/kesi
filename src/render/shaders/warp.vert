#version 300 es
// Warps on the loom (Phase 7b): one instance per warp, a ribbon facing the
// eye along the warp's path from its fell up to the warp beam. Near the fell
// odd and even warps part (the shed), most a little above the fell, closing
// further up (placement.ts shedOffset). uStraight draws one straight thread
// between two loom-local points instead (the weft behind a shuttle).
precision highp float;
layout(location = 0) in vec3 aWarp;   // loom-local x, fell (loom-local y), +1 / -1 (which half of the shed)

uniform mat4 uViewProj;
uniform vec3 uBX, uBY, uBZ, uBO;      // loom-local basis and origin in world
uniform vec3 uCamPos;
uniform float uYTop, uShedMax, uShedAt, uOpen, uParity, uHalfW, uPxScale;
uniform int uStraight;
uniform vec3 uA, uB;

out vec3 vT;
out vec3 vPos;
out float vAcross;
out float vCover;
out float vAlong;

const int SEG = 48;

vec3 world(vec3 l) { return uBO + l.x * uBX + l.y * uBY + l.z * uBZ; }
vec3 pathL(float t) {
  if (uStraight == 1) return mix(uA, uB, t);
  float fell = aWarp.y;
  float s = t * t * (uYTop - fell);    // denser near the fell, where the shed bends
  float q = s / uShedAt;
  float sh = uShedMax * uOpen * q * exp(1.0 - q);
  float sgn = aWarp.z * (uParity > 0.5 ? -1.0 : 1.0);
  return vec3(aWarp.x, fell + s, sgn * sh);
}

void main() {
  int i = gl_VertexID >> 1;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  float t = float(i) / float(SEG);
  vec3 p = world(pathL(t));
  vec3 T = normalize(world(pathL(min(1.0, t + 0.01))) - world(pathL(max(0.0, t - 0.01))));
  vec3 toEye = uCamPos - p;
  float dist = length(toEye);
  vec3 S = normalize(cross(T, toEye));
  // At least ~0.75 px wide; thinner threads fade by coverage instead of aliasing.
  float h = max(uHalfW, 0.75 * dist / uPxScale);
  vCover = uHalfW / h;
  vec3 P = p + S * side * h;
  vAcross = side;
  vT = T;
  vPos = P;
  vAlong = t;
  gl_Position = uViewProj * vec4(P, 1.0);
}
