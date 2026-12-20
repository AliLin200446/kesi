#version 300 es
// Thread tails on the back (SPEC §8.3): one instanced ribbon per tail.
// The centre line mirrors tailPoint() in src/weave/tails.ts; the surface
// mirrors cloth.vert. Ribbons face the camera, are at least ~1.5 px wide
// and fade by their true pixel width, so their average coverage holds at
// every distance; far away they hand over to the fuzz layer in cloth.frag.
precision highp float;

layout(location = 0) in vec4 aA;   // anchor x, anchor y, angle, length
layout(location = 1) in vec4 aB;   // curl amp, curl freq, curl phase, sag
layout(location = 2) in vec4 aC;   // width, lift, colour index, (unused)
layout(location = 3) in float aStep; // weaving step from which the tail is there

uniform mat4 uViewProj;
uniform vec2 uGrid;
uniform float uCellAspect;
uniform float uBend;
uniform float uWave;
uniform vec3 uCamPos;
uniform float uPxScale;    // pixels per world unit at distance 1
uniform float uStepK;
uniform float uDepth;      // TAIL_DEPTH

out vec3 vT;
out vec3 vS;
out vec3 vV;
out vec3 vNb;              // the back's normal (away from the face)
out float vSide;
out float vColor;
out float vAlpha;
out float vEdge;           // intended half-width in pixels
out float vEdgeGeom;       // drawn half-width in pixels (half a pixel wider for the edge ramp)
out float vAlong;          // distance along the tail, warp pitches
out float vTwistVis;       // fibre twist visible (px per thread width)

const float PI = 3.14159265;
const int SEG = 16;        // keep in step with TAIL_SEG in renderer.ts

vec3 surf(vec2 uv) {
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

vec2 curve(float t) {
  vec2 d = vec2(cos(aA.z), sin(aA.z));
  float L = aA.w;
  float curl = L * aB.x * (sin(2.0 * PI * aB.y * t + aB.z) - sin(aB.z));
  return aA.xy + L * t * d + vec2(-d.y, d.x) * curl - vec2(0.0, L * aB.w * t * t);
}

vec3 place(float t) {
  vec2 c = curve(t);
  vec2 uv = c / vec2(uGrid.x, uGrid.y * uCellAspect);
  vec3 p = surf(uv);
  float e = 1.0 / 2048.0;
  vec3 du = surf(uv + vec2(e, 0.0)) - surf(uv - vec2(e, 0.0));
  vec3 dv = surf(uv + vec2(0.0, e)) - surf(uv - vec2(0.0, e));
  vec3 N = normalize(cross(du, dv));
  // Behind the cloth, the middle lifting off a little.
  return p - N * (uDepth + aC.y * 4.0 * t * (1.0 - t));
}

void main() {
  if (aStep > uStepK) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; } // not woven yet: clipped
  int i = gl_VertexID >> 1;
  float side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
  float t = float(i) / float(SEG);
  float dt = 1.0 / float(SEG);
  vec3 p = place(t);
  vec3 T = normalize(place(min(t + dt, 1.0)) - place(max(t - dt, 0.0)));
  vec3 V = normalize(uCamPos - p);
  vec3 S = cross(T, V);
  float sl = length(S);
  S = sl > 1e-5 ? S / sl : normalize(cross(T, vec3(0.0, 0.0, 1.0)));
  float pxPerUnit = uPxScale / max(distance(uCamPos, p), 1e-3);
  float wpx = aC.x * pxPerUnit;
  float halfW = 0.5 * max(aC.x, 1.5 / pxPerUnit);
  // Thin cut end: taper the last 15%.
  halfW *= mix(1.0, 0.55, smoothstep(0.85, 1.0, t));
  // Draw half a pixel wider; the fragment ramp is centred on the intended
  // edge, so the mean coverage across the ribbon equals its intended width.
  float halfG = halfW + 0.5 / pxPerUnit;
  p += S * side * halfG;

  vec2 uv = curve(t) / vec2(uGrid.x, uGrid.y * uCellAspect);
  float e = 1.0 / 2048.0;
  vec3 du = surf(uv + vec2(e, 0.0)) - surf(uv - vec2(e, 0.0));
  vec3 dv = surf(uv + vec2(0.0, e)) - surf(uv - vec2(0.0, e));
  vNb = -normalize(cross(du, dv));
  vT = T; vS = S; vV = V;
  vSide = side;
  vColor = aC.z;
  // Fade with true width (coverage-preserving), and hand over to the fuzz
  // layer as the ribbon gets thinner than a pixel. cloth.frag fuzz() uses the
  // same width measure (uPxScale / distance) and the same ramp.
  vAlpha = min(1.0, wpx / 1.5) * smoothstep(0.3, 1.0, wpx);
  vEdge = halfW * pxPerUnit;
  vEdgeGeom = halfG * pxPerUnit;
  vAlong = t * aA.w;
  vTwistVis = smoothstep(4.0, 12.0, wpx);
  gl_Position = uViewProj * vec4(p, 1.0);
}
