#version 300 es
// Cloth mesh: a grid over uv ∈ [0,1]², placed on the (possibly bent) cloth
// surface. Mirrors clothSurface() in src/interact/orbit.ts. Geometry only
// carries the outline, the bend and a gentle ripple (SPEC §8.1); every
// thread is drawn by cloth.frag from the Weave State.
precision highp float;

layout(location = 0) in vec2 aUV;

uniform mat4 uViewProj;
uniform vec2 uGrid;         // (warps, rows)
uniform float uCellAspect;
uniform float uBend;        // 0 flat .. 1 half a cylinder
uniform float uWave;        // 0 .. 1
uniform int uPass;          // 1 = far-field unit: a full-screen triangle
// On the loom (Phase 7b, placement.ts): loom-local basis and origin in world,
// the wrapped length round the cloth beam and its radius. uLoomOn = 0: off.
uniform int uLoomOn;
uniform vec3 uBX, uBY, uBZ, uBO;
uniform float uWrapLen, uBeamR;

out vec2 vCell;             // (warp, row) coordinates
out vec3 vPos;              // world
out vec3 vT;                // d pos / d warp
out vec3 vB;                // d pos / d physical y
out vec3 vN;

const float PI = 3.14159265;

// clothLocal() in placement.ts: the first rows curve round the cloth beam.
vec3 onLoom(vec2 uv) {
  float W = uGrid.x;
  float s = uv.y * uGrid.y * uCellAspect;
  vec3 l = vec3((uv.x - 0.5) * W, s, 0.0);
  if (s < uWrapLen) {
    float phi = (uWrapLen - s) / uBeamR;
    l = vec3(l.x, uWrapLen - uBeamR * sin(phi), -uBeamR * (1.0 - cos(phi)));
  }
  return uBO + l.x * uBX + l.y * uBY + l.z * uBZ;
}

vec3 surf(vec2 uv) {
  if (uLoomOn == 1) return onLoom(uv);
  float W = uGrid.x;
  float H = uGrid.y * uCellAspect;
  vec3 p = vec3((uv.x - 0.5) * W, (uv.y - 0.5) * H, 0.0);
  if (uBend > 1e-4) {
    float R = W / (uBend * PI);
    float th = p.x / R;
    p.x = R * sin(th);
    p.z = R * (cos(th) - 1.0);
  }
  p.z += uWave * 0.01 * W * sin(3.0 * PI * uv.x + 1.0) * sin(2.0 * PI * uv.y);
  return p;
}

void main() {
  if (uPass == 1) {
    vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
    vCell = vec2(0.0); vPos = vec3(0.0);
    vT = vec3(1.0, 0.0, 0.0); vB = vec3(0.0, 1.0, 0.0); vN = vec3(0.0, 0.0, 1.0);
    return;
  }
  vec3 p = surf(aUV);
  float e = 1.0 / 2048.0;
  vec3 du = surf(aUV + vec2(e, 0.0)) - surf(aUV - vec2(e, 0.0));
  vec3 dv = surf(aUV + vec2(0.0, e)) - surf(aUV - vec2(0.0, e));
  vT = du;
  vB = dv;
  vN = cross(du, dv);
  vPos = p;
  vCell = aUV * uGrid;
  gl_Position = uViewProj * vec4(p, 1.0);
}
