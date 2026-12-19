#version 300 es
// Cloth renderer. Everything is derived from the Weave State texture:
//   cell (warp w, row r) -> palette colour, flags, segment, woven
//   row r is woven as uPicksPerRow picks; pick p goes over warp w when
//   (w + p) is odd and under it otherwise (plain weave, weft-faced).
// Geometry is a height field built from those rules; normals are analytic;
// sheen is a two-lobe Kajiya-Kay model with the tangent along the weft.
//
// Output is linear in the thread colour:  radiance = thread * A + B.
// uPass 1 renders A and B over one periodic unit (2 warps x 2 picks) into a
// small target that is mip-averaged to give the far-field (sub-pixel)
// response, so far and near views come from the same model.
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D uState;   // RGBA8UI: R palette idx, G flags, B segment idx, A woven
uniform sampler2D uPalette;  // SRGB8_ALPHA8, 32 x 1
uniform sampler2D uSource;   // the drawing, top row first
uniform sampler2D uFarA;     // far-field response (mip chain), see uPass 1
uniform sampler2D uFarB;

uniform int uPass;           // 0 = screen, 1 = far-field unit
uniform int uMode;           // 0 = flat cells, 1 = silk
uniform vec2 uGrid;          // (warps, rows)
uniform float uCellAspect;   // cell height / cell width
uniform vec2 uCenter;        // view centre, warp-pitch units
uniform float uScale;        // device px per warp pitch
uniform vec2 uViewport;      // device px
uniform float uFarLod;
uniform float uFarDecode;

uniform vec3 uLightDir;      // towards the light; z towards the viewer
uniform vec3 uLightColor;
uniform float uAmbient;
uniform float uSheen;
uniform float uSheenShift;
uniform float uExposure;

uniform float uPicksPerRow;
uniform float uFibers;       // filaments across one pick
uniform float uRelief;
uniform float uWeftFill;     // fraction of the pick height the weft fills
uniform float uTwist;        // fibre angle against the weft axis (slope)
uniform float uDyeJitter;
uniform vec3 uWarpColor;     // linear

uniform float uShowGrid;
uniform float uShowSlits;
uniform float uSourceMix;
uniform int uHoverRow;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outB;

const float PI = 3.14159265;
const uint FLAG_SLIT_LEFT = 4u;
const uint FLAG_SLIT_RIGHT = 8u;
const vec3 BG = vec3(0.0012, 0.0012, 0.0014);
const vec3 GAP = vec3(0.004, 0.0035, 0.003); // seen through the cloth: the dark loom behind
const vec3 SLIT_MARK = vec3(0.95, 0.10, 0.06);

// ---------- utilities ----------
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float hash2(uint a, uint b) { return float(pcg(a ^ pcg(b + 0x9e3779b9u))) * (1.0 / 4294967295.0); }

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// Soft shoulder above 0.75 so sheen peaks roll off instead of clipping.
vec3 tonemap(vec3 x) {
  const float k = 0.75;
  vec3 over = max(x - k, 0.0);
  return min(x, vec3(k)) + (1.0 - k) * (1.0 - exp(-over / (1.0 - k)));
}

// Rotate a linear RGB colour about the grey axis (small hue shift).
vec3 hueRotate(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

// ---------- state ----------
bool insideCloth(vec2 cellF) {
  return all(greaterThanEqual(cellF, vec2(0.0))) && all(lessThan(cellF, uGrid));
}

// Thread colour of a cell with per-pass dye variation: one shuttle pass
// (row, segment) is one length of thread, so it gets one random offset.
vec3 threadColor(uvec4 s, int row) {
  vec3 c = texelFetch(uPalette, ivec2(int(s.r), 0), 0).rgb;
  if (uMode == 0) return c;
  float h1 = hash2(uint(row) * 2u, s.b) - 0.5;
  float h2 = hash2(uint(row) * 2u + 1u, s.b) - 0.5;
  c *= 1.0 + 0.9 * uDyeJitter * h1;
  return max(hueRotate(c, 0.6 * uDyeJitter * h2), 0.0);
}

// ---------- silk ----------
struct Shade { vec3 A; vec3 B; };

float kk(vec3 T, vec3 H, float e) {
  float th = dot(T, H);
  return pow(sqrt(max(1.0 - th * th, 0.0)), e);
}

// Shading at a point in cell coordinates. `weft` = is there a weft here
// (woven). `detail` in 0..1 fades the filament structure out when a
// filament is under ~2 px.
Shade silk(vec2 cellF, bool weft, float detail) {
  float ppr = uPicksPerRow;
  float row = floor(cellF.y);
  float pf = fract(cellF.y) * ppr;
  float k = floor(pf);
  float v = fract(pf);
  float pick = row * ppr + k;
  float pickH = uCellAspect / ppr;          // physical pick height, warp units

  // Warp coordinate: warp centres at integers.
  float s = cellF.x - 0.5;
  float phase = PI * (s + pick + 1.0);      // cos = +1 on top of an over-warp

  // --- weft: elliptic cylinder across the pick, undulating along x ---
  float rz = uRelief * 0.5 * pickH;
  float u = (2.0 * v - 1.0) / uWeftFill;
  float prof2 = 1.0 - u * u;
  float prof = sqrt(max(prof2, 0.0));
  float und = 0.8 + 0.2 * cos(phase);
  float hWeft = weft && prof2 > 0.0 ? rz * prof * und : -1.0;
  float profC = max(prof, 0.08);
  float dWdv = rz * und * (-u / profC) * (2.0 / uWeftFill);
  float dWdx = rz * prof * (-0.2 * PI * sin(phase));

  // Filaments: small round ridges across the pick, each with its own tone.
  float ff = v * uFibers;
  float fi = floor(ff);
  float fl = 2.0 * fract(ff) - 1.0;
  float fprof = sqrt(max(1.0 - fl * fl, 0.0));
  float fAmp = 0.025 * rz * detail;
  hWeft += fAmp * fprof;
  dWdv += fAmp * (-fl / max(fprof, 0.15)) * 2.0 * uFibers;
  float fh = hash2(uint(fi) + 17u, uint(pick) + 101u);
  float fiberTone = mix(1.0, 0.86 + 0.28 * fh, detail);

  // --- warp: thin cylinder, sits lower than the weft crown ---
  float ds = s - floor(s + 0.5);
  float rw = 0.3;
  float wq = 1.0 - (ds * ds) / (rw * rw);
  float rwz = weft ? 0.24 * rz : 0.5 * rz;
  float hWarp = wq > 0.0 ? rwz * sqrt(wq) : -1.0;

  vec3 L = uLightDir;
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);
  Shade o;

  if (hWeft >= hWarp && hWeft > 0.0) {
    vec3 N = normalize(vec3(-dWdx, -dWdv / pickH, 1.0));
    vec3 T = normalize(vec3(1.0, uTwist, dWdx));
    T = normalize(T - N * dot(T, N));
    float ao = mix(0.45, 1.0, prof) * mix(0.82, 1.0, und);
    float nl = dot(N, L);
    float diff = max(nl, 0.0);
    float shadow = smoothstep(-0.15, 0.25, nl);
    // Two lobes (triangular silk cross-section): a near-white primary
    // and a thread-coloured secondary shifted further along the normal.
    float jit = (fh - 0.5) * 0.25 * detail;
    vec3 T1 = normalize(T + N * (-0.35 * uSheenShift + jit));
    vec3 T2 = normalize(T + N * (uSheenShift + jit));
    float s1 = kk(T1, H, 220.0) * shadow;
    float s2 = kk(T2, H, 28.0) * shadow;
    float aoS = sqrt(ao);
    o.A = uLightColor * (fiberTone * ao * (uAmbient + diff) + uSheen * aoS * (0.5 * s1 + 0.5 * s2));
    o.B = uLightColor * uSheen * aoS * 0.5 * s1;
  } else if (hWarp > 0.0) {
    // Raw silk: matte, cylindrical along y.
    float dHdx = -rwz * (ds / (rw * rw)) / max(sqrt(wq), 0.12);
    vec3 N = normalize(vec3(-dHdx, 0.0, 1.0));
    float ao = weft ? 0.35 : 0.9;
    o.A = vec3(0.0);
    o.B = uWarpColor * uLightColor * ao * (uAmbient + max(dot(N, L), 0.0));
  } else {
    o.A = vec3(0.0);
    o.B = GAP;
  }
  return o;
}

// Full radiance of one sample point on screen.
vec3 sampleCloth(vec2 cellF, float detail) {
  if (!insideCloth(cellF)) return BG;
  ivec2 c = ivec2(cellF);
  uvec4 st = texelFetch(uState, c, 0);
  vec3 thread = threadColor(st, c.y);
  if (uMode == 0) return st.a == 0u ? mix(BG, thread, 0.15) : thread;
  Shade sh = silk(cellF, st.a != 0u, detail);
  return thread * sh.A + sh.B;
}

// Far field: average thread colour over the footprint times the averaged
// response of the periodic unit.
vec3 farCloth(vec2 cellF, vec2 footprint, bool filtered) {
  vec3 FA = textureLod(uFarA, vec2(0.5), uFarLod).rgb * uFarDecode;
  vec3 FB = textureLod(uFarB, vec2(0.5), uFarLod).rgb * uFarDecode;
  int n = filtered ? 4 : 1;
  vec3 acc = vec3(0.0);
  for (int j = 0; j < n; j++) {
    for (int i = 0; i < n; i++) {
      vec2 o = filtered ? ((vec2(float(i), float(j)) + 0.5) / 4.0 - 0.5) * footprint : vec2(0.0);
      vec2 p = cellF + o;
      if (!insideCloth(p)) { acc += BG; continue; }
      ivec2 c = ivec2(p);
      uvec4 st = texelFetch(uState, c, 0);
      vec3 thread = threadColor(st, c.y);
      acc += uMode == 0 ? thread : thread * FA + FB;
    }
  }
  return acc / float(n * n);
}

void main() {
  if (uPass == 1) {
    // One periodic unit: 2 warps x 2 picks, filaments fully resolved.
    vec2 t = gl_FragCoord.xy / uViewport;                 // 0..1
    vec2 cellF = vec2(t.x * 2.0, t.y * 2.0 / uPicksPerRow);
    Shade sh = silk(cellF, true, 1.0);
    outColor = vec4(sh.A / uFarDecode, 1.0);
    outB = vec4(sh.B / uFarDecode, 1.0);
    return;
  }

  vec2 p = (gl_FragCoord.xy - 0.5 * uViewport) / uScale + uCenter;
  vec2 cellF = vec2(p.x, p.y / uCellAspect);
  vec2 cellPx = vec2(uScale, uScale * uCellAspect);
  float pickPx = cellPx.y / uPicksPerRow;
  vec2 footprint = 1.0 / cellPx;                           // one pixel, in cells

  vec3 col;
  if (uMode == 0) {
    col = farCloth(cellF, footprint, min(cellPx.x, cellPx.y) < 2.0);
  } else {
    // How much thread structure the screen can resolve.
    float t = smoothstep(1.5, 5.0, min(cellPx.x, pickPx));
    float detail = smoothstep(1.5, 3.0, pickPx * uWeftFill / uFibers);
    vec3 far = t < 1.0 ? farCloth(cellF, footprint, min(cellPx.x, cellPx.y) < 2.0) : vec3(0.0);
    vec3 near = vec3(0.0);
    if (t > 0.0) {
      if (pickPx < 10.0) {
        // 2x2 rotated-grid supersampling in the transition band.
        near += sampleCloth(cellF + vec2(-0.125, -0.375) * footprint, detail);
        near += sampleCloth(cellF + vec2(0.375, -0.125) * footprint, detail);
        near += sampleCloth(cellF + vec2(0.125, 0.375) * footprint, detail);
        near += sampleCloth(cellF + vec2(-0.375, 0.125) * footprint, detail);
        near *= 0.25;
      } else {
        near = sampleCloth(cellF, detail);
      }
    }
    col = mix(far, near, t);
  }

  if (insideCloth(cellF)) {
    ivec2 c = ivec2(cellF);
    uvec4 s = texelFetch(uState, c, 0);
    vec2 f = fract(cellF);
    vec2 dEdge = min(f, 1.0 - f) * cellPx;

    if (uSourceMix > 0.0) {
      vec2 uv = cellF / uGrid;
      col = mix(col, texture(uSource, vec2(uv.x, 1.0 - uv.y)).rgb, uSourceMix);
    }
    if (uShowGrid > 0.5) {
      float fade = smoothstep(5.0, 14.0, min(cellPx.x, cellPx.y));
      float line = 1.0 - smoothstep(0.0, 1.0, min(dEdge.x, dEdge.y));
      col = mix(col, vec3(0.0), line * fade * 0.45);
    }
    if (uShowSlits > 0.5) {
      float halfW = max(1.5, cellPx.x * 0.12);
      float right = (s.g & FLAG_SLIT_RIGHT) != 0u ? 1.0 - smoothstep(halfW - 1.0, halfW, (1.0 - f.x) * cellPx.x) : 0.0;
      float left = (s.g & FLAG_SLIT_LEFT) != 0u ? 1.0 - smoothstep(halfW - 1.0, halfW, f.x * cellPx.x) : 0.0;
      col = mix(col, SLIT_MARK, max(left, right));
    }
    if (c.y == uHoverRow) col = mix(col, vec3(1.0), 0.08);
  }

  outColor = vec4(toSrgb(tonemap(col * uExposure)), 1.0);
}
