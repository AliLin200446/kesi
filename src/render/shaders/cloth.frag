#version 300 es
// Cloth renderer. Everything is derived from the Weave State texture:
//   cell (warp w, row r) -> palette colour, flags, segment, cell state
//   row r is woven as uPicksPerRow picks; pick p goes over warp w when
//   (w + p) is odd and under it otherwise (plain weave, weft-faced).
//   At the end of a segment (colour change, selvedge, unwoven neighbour)
//   the weft turns: a U-turn into its partner pick of the same round trip,
//   or a rounded cap. Where the boundary is a slit, the turn stops short and
//   leaves an open gap. A join (搭梭) closes the gap: on even picks the
//   left colour crosses over and wraps the right cell's warp.
// Geometry is a height field built from those rules; normals are analytic;
// sheen is a two-lobe Kajiya-Kay model along the local fibre direction.
//
// 3D (SPEC §8.1): cloth.vert lays a mesh on the bent cloth surface; this
// shader works in cloth coordinates (vCell) and shades in the local frame
// (T along the weft, B along the warp, N out of the visible face), so the
// thread model is the same flat model as before, lit and viewed per pixel.
//
// Output is linear in the thread colour:  radiance = thread * A + B.
// uPass 1 renders A and B over one periodic unit (2 warps x 2 picks) into a
// small target that is mip-averaged to give the far-field (sub-pixel)
// response, so far and near views come from the same model.
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D uState;   // RGBA8UI: R palette idx, G flags, B segment idx, A cell state (0 unwoven, 1 laid, 2 beaten)
uniform sampler2D uPalette;  // SRGB8_ALPHA8, 32 x 1
uniform sampler2D uSource;   // the drawing, top row first
uniform sampler2D uFarA;     // far-field response (mip chain), see uPass 1
uniform sampler2D uFarB;
uniform sampler2D uHilite;   // R8: 1 = selected, 0.5 = hovered region/boundary cells
uniform sampler2D uFuzzAll;  // RGBA8 per cell: tail colour × coverage, coverage (all tails)
uniform sampler2D uFuzzRest; // same, tails beyond the LOD cap
uniform float uTailWidth;    // mean tail width, warp pitches
uniform float uTailsDrawn;   // 1 when ribbons are drawn (3D), else 0
uniform float uFuzzOn;       // tails shown at all
uniform float uPxScale;      // px per world unit at distance 1 (as tails.vert)

uniform int uPass;           // 0 = screen, 1 = far-field unit
uniform int uMode;           // 0 = flat cells, 1 = silk, 2 = draft (drawing on the warps)
uniform vec2 uGrid;          // (warps, rows)
uniform float uCellAspect;   // cell height / cell width
uniform vec2 uViewport;      // device px (pass 1)
uniform vec3 uCamPos;        // world
uniform int uOrtho;          // 1 = 2D stages: orthographic, viewer along +z
uniform vec3 uFarL;          // pass 1: light and view in the local frame at the cloth centre
uniform vec3 uFarV;
uniform float uFarLod;
uniform float uFarDecode;

uniform vec3 uLightDir;      // towards the light, world
uniform vec3 uLightColor;
uniform float uAmbient;
uniform float uSheen;
uniform float uSheenShift;
uniform float uExposure;
uniform float uBacklight;    // 0 = front lit, 1 = held against the light
uniform vec3 uBackColor;     // light behind the cloth (radiance)

uniform float uPicksPerRow;
uniform float uFibers;       // filaments across one pick
uniform float uRelief;
uniform float uWeftFill;     // fraction of the pick height the weft fills
uniform float uTwist;        // fibre angle against the weft axis (slope)
uniform float uDyeJitter;
uniform vec3 uWarpColor;     // linear
uniform float uSlitWidth;    // open slit gap, warp pitches

uniform float uShowGrid;
uniform float uShowSlits;
uniform float uSourceMix;
uniform int uHoverRow;
uniform int uHideUnbeaten;    // on the loom: only beaten weft is cloth; laid weft is drawn as a thread, bare warp as warps
uniform int uFillIdx;          // draw stage: fill preview colour (hilite 0.25), -1 none
uniform int uSpot;             // ② guide: 1 = dim all but the selected cells

in vec2 vCell;
in vec3 vPos;
in vec3 vT;
in vec3 vB;
in vec3 vN;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outB;

const float PI = 3.14159265;
const uint FLAG_SLIT_LEFT = 4u;
const uint FLAG_SLIT_RIGHT = 8u;
const uint FLAG_JOIN_LEFT = 16u;
const uint FLAG_JOIN_RIGHT = 32u;
const vec3 BG = vec3(0.0012, 0.0012, 0.0014);
const vec3 GAP = vec3(0.004, 0.0035, 0.003); // seen through the cloth: the dark loom behind
const vec3 SLIT_MARK = vec3(0.95, 0.10, 0.06);
const float WARP_R = 0.3;      // warp half-width, warp pitches
const float CLOSED_GAP = 0.04; // a joined boundary (搭梭): wefts packed against the shared warp
const float SILK_TRANS = 0.16; // weft transmission at its thinnest (backlight)

// Gap kinds: what is seen where there is no weft.
const int GAP_CLOSED = 0;  // closed by a join (搭梭): the two colours share a warp
const int GAP_SLIT = 1;    // open slit
const int GAP_OPEN = 2;    // selvedge / unwoven: nothing but warp
const int GAP_SEAM = 3;    // between two picks

// Per pixel: light and view in the local frame, which face is seen, px per warp.
vec3 gL = vec3(0.0, 0.0, 1.0);
vec3 gV = vec3(0.0, 0.0, 1.0);
bool gBack = false;
float gPx = 1.0;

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

vec3 hueRotate(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

vec3 rotY(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

bool backSide() { return gBack; }

// ---------- state ----------
bool insideCloth(vec2 cellF) {
  return all(greaterThanEqual(cellF, vec2(0.0))) && all(lessThan(cellF, uGrid));
}

// One shuttle pass (row, segment) is one length of thread: one dye offset.
vec3 threadColor(uvec4 s, int row) {
  vec3 c = texelFetch(uPalette, ivec2(int(s.r), 0), 0).rgb;
  if (uMode == 0) return c;
  float h1 = hash2(uint(row) * 2u, s.b) - 0.5;
  float h2 = hash2(uint(row) * 2u + 1u, s.b) - 0.5;
  c *= 1.0 + 0.9 * uDyeJitter * h1;
  return max(hueRotate(c, 0.6 * uDyeJitter * h2), 0.0);
}

// ---------- one pick in one cell ----------
// How the weft ends at a side of the cell.
const int END_NONE = 0;    // continues into the neighbour
const int END_CAP = 1;     // rounded turn
const int END_U_UP = 2;    // U-turn into the pick above (same round trip)
const int END_U_DOWN = 3;  // U-turn into the pick below

struct Pick {
  bool weft;       // is there weft at all (woven)
  float xL, xR;    // weft extent, cell-local x
  int endL, endR;
  int gapL, gapR;  // what lies beyond each end
};

Pick continuing(bool weft) {
  Pick p;
  p.weft = weft;
  p.xL = -1.0;
  p.xR = 2.0;
  p.endL = END_NONE;
  p.endR = END_NONE;
  p.gapL = GAP_CLOSED;
  p.gapR = GAP_CLOSED;
  return p;
}

// Picks of one row pair up into round trips: (0,1) turn at the right end,
// (1,2) at the left end, and so on. A pick with no partner gets a cap.
int turnRight(int k, int ppr) {
  if (k % 2 == 0) return k + 1 < ppr ? END_U_UP : END_CAP;
  return END_U_DOWN;
}
int turnLeft(int k, int ppr) {
  if (k % 2 == 1) return k + 1 < ppr ? END_U_UP : END_CAP;
  return k > 0 ? END_U_DOWN : END_CAP;
}

// Cell state in the A channel (CONTRACT §5.1): 0 unwoven, 1 laid (weft in,
// not yet beaten), 2 beaten. A laid weft lies loose: it fills less of its
// pick height, so the warp shows between picks. Visual choice, not measured.
const uint CELL_LAID = 1u;
const float LAID_FILL = 0.55;
const float UNDER_SHOW_BEATEN = 0.12;  // P0-01, see silk(); smaller since Phase 7a's fine wefts
float gFill = 1.0;   // set per sample in sampleCloth
uint gSeg = 0u;
float gIrreg = 1.0; // 0 in the far-field unit pass: its two picks must give the average weft, not two random ones      // segment index of the sample (one shuttle pass): seeds per-weft irregularity

// ---------- silk ----------
struct Shade { vec3 A; vec3 B; };

float kk(vec3 T, vec3 H, float e) {
  float th = dot(T, H);
  return pow(sqrt(max(1.0 - th * th, 0.0)), e);
}

Shade gapShade(int kind) {
  float trans = kind == GAP_SLIT || kind == GAP_OPEN ? 1.0 : kind == GAP_CLOSED ? 0.22 : 0.05;
  Shade o;
  o.A = vec3(0.0);
  o.B = GAP * (1.0 - 0.85 * uBacklight) + uBacklight * trans * uBackColor;
  return o;
}

// Shading happens in the local frame (gL, gV are expressed in it), so
// cloth-space vectors need no change. On the back the frame's N points out of
// the back face, which mirrors it: that is the old "mirror for the back".
vec3 toView(vec3 v) { return v; }

// Shading of one pick at a point. `detail` (0..1) fades filaments out when
// one is under ~2 px.
Shade silk(vec2 cellF, Pick pk, float detail) {
  int ppr = int(uPicksPerRow);
  float row = floor(cellF.y);
  float pf = fract(cellF.y) * uPicksPerRow;
  float k = floor(pf);
  float v = fract(pf);
  float pick = row * uPicksPerRow + k;
  float pickH = uCellAspect / uPicksPerRow;  // physical pick height, warp units
  float fx = fract(cellF.x);
  float y = (v - 0.5) * pickH;                // from the pick's centre line

  // Undulation: over a warp the weft rides high. The back side sees the
  // other face, so over and under swap.
  float s = cellF.x - 0.5;
  float flip = backSide() ? 1.0 : 0.0;
  float phase = PI * (s + pick + 1.0 + flip);
  float und = 0.8 + 0.2 * cos(phase);
  float dund = -0.2 * PI * sin(phase);

  // Each fine weft is its own length of reeled silk: thickness ±10 %,
  // height ±15 %, and a small dye difference. Visual choices, TODO: verify.
  uint pid = uint(pick) * 2654435761u;
  float jThick = hash2(pid, gSeg + 11u) - 0.5;
  float jHeight = hash2(pid, gSeg + 23u) - 0.5;
  float jVal = hash2(pid, gSeg + 37u) - 0.5;
  float jHue = hash2(pid, gSeg + 41u) - 0.5;
  float jFuzz = hash2(pid, gSeg + 53u);

  // --- weft tube: find the across-coordinate a in [-1, 1] ---
  float rz = uRelief * 0.5 * pickH * (1.0 + 0.3 * jHeight * gIrreg);
  float tr = 0.5 * pickH * uWeftFill * gFill * (1.0 + 0.2 * jThick * gIrreg);  // tube half-width
  float Rc = 0.5 * pickH;                     // U-turn centre-line radius
  bool inWeft = pk.weft && fx >= pk.xL && fx <= pk.xR;
  // Direction of travel: even picks go right, odd picks come back left.
  // Tangent and the filament order follow the thread through its turns,
  // so the sheen (which depends on the tangent's sense) stays continuous.
  float dir = mod(pick, 2.0) < 0.5 ? 1.0 : -1.0;
  float a = dir * y / tr;                       // across-coordinate, -1..1
  vec2 gdir = vec2(0.0, dir);                 // direction of increasing a
  vec2 t2 = vec2(dir, 0.0);                     // along the thread

  bool straight = true;  // not in a turn: the tube runs on beside its neighbours
  if (inWeft) {
    float split = pk.endL != END_NONE && pk.endR != END_NONE ? 0.5 * (pk.xL + pk.xR)
                : pk.endR != END_NONE ? -1.0 : 2.0;
    int end = fx >= split ? pk.endR : pk.endL;
    float dirX = fx >= split ? 1.0 : -1.0;    // +1 at the right end
    float tip = fx >= split ? pk.xR : pk.xL;
    if (end == END_CAP) {
      float cx = tip - dirX * tr;
      if ((fx - cx) * dirX > 0.0) {
        straight = false;
        float sy = y >= 0.0 ? 1.0 : -1.0;
        vec2 q = vec2(fx - cx, y);
        float r = length(q);
        a = dir * sy * r / tr;
        gdir = dir * sy * q / max(r, 1e-4);
        t2 = -vec2(-gdir.y, gdir.x);
      }
    } else if (end == END_U_UP || end == END_U_DOWN) {
      float ys = end == END_U_UP ? Rc : -Rc;  // seam with the partner pick
      float cx = tip - dirX * (Rc + tr);
      if ((fx - cx) * dirX > 0.0) {
        straight = false;
        // The outer edge of the U is one edge of the thread: a = -1 when
        // the lower pick travels right (right-hand turns), +1 otherwise.
        float lowerPick = end == END_U_UP ? pick : pick - 1.0;
        float sg = mod(lowerPick, 2.0) < 0.5 ? -1.0 : 1.0;
        vec2 q = vec2(fx - cx, y - ys);
        float r = length(q);
        a = sg * (r - Rc) / tr;
        gdir = sg * q / max(r, 1e-4);
        float side = y - ys >= 0.0 ? 1.0 : -1.0;
        t2 = vec2(-gdir.y, gdir.x) * (-dir * sg * side);
      }
    }
  }
  // Beaten, the fine wefts are packed: along a straight run each touches the
  // next, so the seam between two is a soft crease, never open to the loom.
  if (inWeft && straight && gFill > 0.99) a = clamp(a, -0.88, 0.88);
  float prof2 = 1.0 - a * a;
  float prof = sqrt(max(prof2, 0.0));
  float profC = max(prof, 0.08);

  // Filaments: small ridges across the tube, each with its own tone.
  float ff = (clamp(a, -1.0, 1.0) * 0.5 + 0.5) * uFibers;
  float fi = floor(ff);
  float fl = 2.0 * fract(ff) - 1.0;
  float fprof = sqrt(max(1.0 - fl * fl, 0.0));
  float fAmp = 0.025 * rz * detail;
  float fh = hash2(uint(fi) + 17u, uint(pick) + 101u);
  float fiberTone = mix(1.0, 0.86 + 0.28 * fh, detail);

  float hWeft = inWeft && prof2 > 0.0 ? rz * prof * und + fAmp * fprof : -1.0;
  float dHda = rz * und * (-a / profC) + fAmp * (-fl / max(fprof, 0.15)) * uFibers;
  vec2 grad = (dHda / tr) * gdir + vec2(rz * prof * dund, 0.0);

  // --- warp: thin cylinder, sits lower than the weft crown ---
  float ds = s - floor(s + 0.5);
  float wq = 1.0 - (ds * ds) / (WARP_R * WARP_R);
  // Warp bumps scale with the fine weft (smaller than Phase 6): tried at
  // Phase 6 size, the crossings read as dark basket-weave patches.
  float rwz = pk.weft ? 0.24 * rz : 0.5 * rz;
  float hWarp = wq > 0.0 ? rwz * sqrt(wq) : -1.0;

  vec3 L = gL;
  vec3 V = gV;
  vec3 H = normalize(L + V);
  float front = 1.0 - 0.85 * uBacklight;
  Shade o;

  // P0-01 (VIDEO-ANALYSIS): plain weave means this pick passes UNDER every
  // other warp. There the warp really is in front of the weft: occlusion
  // swaps, not just the height. How much of that warp shows depends on how
  // hard the weft is beaten: the neighbouring picks (which go over this warp)
  // close over it. Laid: the warp shows across the whole pick; beaten: a
  // short stretch. UNDER_SHOW_BEATEN is a visual choice (TODO: verify).
  float wn = floor(s + 0.5);
  bool under = mod(wn + pick + 1.0 + flip, 2.0) > 0.5;
  float loose = clamp((1.0 - gFill) / (1.0 - LAID_FILL), 0.0, 1.0);
  float showY = 0.5 * pickH * mix(UNDER_SHOW_BEATEN, 1.0, loose);
  // The visible stretch is a lens: the neighbouring picks bulge over the
  // warp, so it narrows towards its ends and darkens where it dives under.
  float ey = abs(y) / max(showY, 1e-4);
  float lens = sqrt(max(1.0 - ey * ey, 0.0));
  // Beaten, the neighbouring weft also wraps the warp's sides: narrower.
  // 0.55 (width) and 0.35 (end shading) are visual choices, TODO: verify.
  bool warpOver = inWeft && under && abs(ds) < WARP_R * mix(0.55, 1.0, loose) * lens && ey < 1.0;

  if (warpOver) {
    float rwo = 0.5 * rz;
    float dHdx = -rwo * (ds / (WARP_R * WARP_R)) / max(sqrt(wq), 0.12);
    float dHdy = rwo * (y / max(showY * showY, 1e-4)) * (-1.0) / max(lens, 0.15);
    vec3 N = toView(normalize(vec3(-dHdx, -dHdy * 0.35, 1.0)));
    // Light, not a hole: the warp is raw silk lying just under the surface.
    float ao = mix(0.78, 0.88, loose) * mix(0.65, 1.0, lens);
    o.A = vec3(0.0);
    o.B = front * uWarpColor * uLightColor * ao * (uAmbient + max(dot(N, L), 0.0))
        + uBacklight * 0.18 * (1.0 - 0.6 * sqrt(wq)) * uWarpColor * uBackColor;
  } else if (hWeft >= hWarp && hWeft > 0.0) {
    vec3 N = normalize(vec3(-grad, 1.0));
    float tw = atan(uTwist);
    vec2 tt = vec2(t2.x * cos(tw) - t2.y * sin(tw), t2.x * sin(tw) + t2.y * cos(tw));
    vec3 T = vec3(tt, dot(grad, tt));
    T = normalize(T - N * dot(T, N));
    N = toView(N);
    T = toView(T);
    float ao = mix(0.62, 1.0, prof) * mix(0.88, 1.0, und);
    float nl = dot(N, L);
    // Wrap lighting: light reaches round the soft, translucent fibres, so
    // the side away from the light is not dead. WRAP is a visual choice.
    const float WRAP = 0.45;
    float diff = max((nl + WRAP) / (1.0 + WRAP), 0.0);
    float shadow = smoothstep(-0.35, 0.2, nl);
    // Two Kajiya-Kay lobes (triangular silk cross-section), both wide and
    // soft: a half-tinted primary and a thread-coloured secondary shifted
    // along the normal. Low exponents give the broad band that flows along
    // the weft as the view moves. Exponents are visual choices.
    float jit = (fh - 0.5) * 0.25 * detail;
    vec3 T1 = normalize(T + N * (-0.35 * uSheenShift + jit));
    vec3 T2 = normalize(T + N * (uSheenShift + jit));
    float s1 = kk(T1, H, 48.0) * shadow;
    float s2 = kk(T2, H, 10.0) * shadow;
    float aoS = sqrt(ao);
    // Grazing sheen: a faint lift where the face turns away from the eye.
    float NV = max(dot(N, V), 0.0);
    float graze = pow(1.0 - NV, 4.0) * smoothstep(-0.2, 0.3, nl);
    // Dye difference between fine wefts (value and a slight hue lean).
    // 1.5 and 0.6 are visual choices, TODO: verify against dyed silk.
    vec3 dye = (1.0 + 1.5 * uDyeJitter * jVal * gIrreg) * (1.0 + 0.6 * uDyeJitter * jHue * gIrreg * vec3(1.0, 0.0, -1.0));
    // Backlight: silk is translucent, most at the thin edges of a pick.
    float trans = SILK_TRANS * exp(-2.2 * prof * und) * fiberTone;
    o.A = front * uLightColor * (dye * fiberTone * ao * (uAmbient + diff) + uSheen * aoS * (0.32 * s1 + 0.45 * s2) + 0.25 * uSheen * graze)
        + uBacklight * trans * uBackColor;
    o.B = front * uLightColor * uSheen * (aoS * 0.3 * s1 + 0.08 * graze);
    // A few stray fibres catch the light at a weft's edge (毛羽): short
    // broken glints, not a stripe. 0.93 / 0.03 / 0.6 warps: visual, TODO: verify.
    float glint = step(0.8, hash2(pid + uint(floor(cellF.x / 0.6)), gSeg + 61u));
    float halo = step(0.93, jFuzz) * glint * smoothstep(0.75, 1.0, abs(a)) * detail * gIrreg;
    o.B += front * uLightColor * 0.03 * halo;
  } else if (hWarp > 0.0) {
    // Raw silk: matte, cylindrical along y.
    float dHdx = -rwz * (ds / (WARP_R * WARP_R)) / max(sqrt(wq), 0.12);
    vec3 N = toView(normalize(vec3(-dHdx, 0.0, 1.0)));
    float ao = pk.weft ? 0.35 : 0.9;
    o.A = vec3(0.0);
    o.B = front * uWarpColor * uLightColor * ao * (uAmbient + max(dot(N, L), 0.0))
        + uBacklight * 0.18 * (1.0 - 0.6 * sqrt(wq)) * uWarpColor * uBackColor;
  } else {
    int kind = !pk.weft ? GAP_OPEN : fx < pk.xL ? pk.gapL : fx > pk.xR ? pk.gapR : GAP_SEAM;
    o = gapShade(kind);
  }
  return o;
}

// ---------- back side: fuzz of thread tails ----------
// Tails themselves are ribbons (tails.vert), drawn from the shuttle runs.
// Here: the tails beyond the LOD cap (uFuzzRest), and, once ribbons get
// thinner than a pixel, all tails (uFuzzAll), as a noisy layer whose
// density and colour come from where the tails lie (src/weave/tails.ts).
// The fuzz textures already hold only the tails there at the current step
// (FuzzTimeline in tails.ts), so no cell-state test here.
vec3 fuzz(vec2 cellF, vec2 cellPx, vec3 col) {
  vec2 uv = cellF / uGrid;
  float wpx = uTailWidth * uPxScale / max(distance(uCamPos, vPos), 1e-3); // as tails.vert
  float strips = smoothstep(0.3, 1.0, wpx) * uTailsDrawn;
  vec4 all = texture(uFuzzAll, uv);
  vec4 rest = texture(uFuzzRest, uv);
  vec4 f = all * (1.0 - strips) + rest * strips;
  if (f.a <= 0.0) return col;
  // Fibre noise: short strands (8 per warp across, 3 per row along the
  // weft), only once a pixel is smaller than a strand.
  vec2 q = floor(cellF * vec2(8.0, 3.0));
  float n = hash2(uint(q.x) * 7919u + 13u, uint(q.y) * 104729u + 7u);
  float a = f.a * mix(1.0, 0.4 + 1.2 * n, 0.7 * smoothstep(4.0, 16.0, cellPx.x));
  vec3 thread = f.rgb / f.a;
  // Scattered fibres: half-Lambert, no sheen.
  float front = 1.0 - 0.85 * uBacklight;
  vec3 fc = front * uLightColor * thread * (uAmbient + 0.5 + 0.5 * gL.z) * 0.8
          + uBacklight * 0.08 * thread * uBackColor;
  return mix(col, fc, clamp(a, 0.0, 1.0));
}

// Does the segment containing cell cc (colour col) also turn at its left
// end in this same column? Then the shuttle carries on into that row.
bool leftEndHere(ivec2 cc, uint col) {
  if (cc.y < 0 || cc.y >= int(uGrid.y)) return false;
  uvec4 s = texelFetch(uState, cc, 0);
  if (s.a == 0u || s.r != col) return false;
  if (cc.x == 0) return true;
  uvec4 l = texelFetch(uState, cc - ivec2(1, 0), 0);
  return l.a == 0u || l.r != col;
}

// ---------- full radiance of one screen sample ----------
vec3 sampleCloth(vec2 cellF, float detail) {
  if (!insideCloth(cellF)) return BG;
  ivec2 c = ivec2(cellF);
  uvec4 st = texelFetch(uState, c, 0);
  vec3 thread = threadColor(st, c.y);
  if (uMode == 0) return st.a == 0u ? mix(BG, thread, 0.15) : thread;

  int W = int(uGrid.x);
  uvec4 sl = c.x > 0 ? texelFetch(uState, c - ivec2(1, 0), 0) : uvec4(255u, 0u, 0u, 0u);
  uvec4 sr = c.x + 1 < W ? texelFetch(uState, c + ivec2(1, 0), 0) : uvec4(255u, 0u, 0u, 0u);
  bool woven = st.a != 0u;
  gFill = st.a == CELL_LAID ? LAID_FILL : 1.0;
  gSeg = st.b;
  bool endL = sl.a == 0u || sl.r != st.r;
  bool endR = sr.a == 0u || sr.r != st.r;
  int ppr = int(uPicksPerRow);
  int k = int(fract(cellF.y) * uPicksPerRow);
  bool even = k % 2 == 0;
  // A join (搭梭) crosses once per design row, as WeaveState records it: on
  // the first fine weft only, whatever the visual wefts per row.
  bool cross = k == 0;
  float fx = fract(cellF.x);
  float halfSlit = 0.5 * uSlitWidth;
  float halfClosed = 0.5 * CLOSED_GAP;
  float wrapTip = 0.5 + WARP_R + 0.12;      // weft wrapped round this cell's warp

  Pick pk = continuing(woven);
  if (woven && endR) {
    bool selv = sr.a == 0u;
    bool join = (st.g & FLAG_JOIN_RIGHT) != 0u;
    // Every colour boundary in a row is a physical slit unless a join closes
    // it (SPEC §6.3): there is no "short boundary packed tight" case.
    bool slit = (st.g & FLAG_SLIT_RIGHT) != 0u || !join;
    if (!(join && cross)) {                  // the crossing pick of a join
      pk.xR = selv ? wrapTip : 1.0 - (slit ? halfSlit : halfClosed);
      pk.endR = join ? END_CAP : turnRight(k, ppr);
      pk.gapR = selv ? GAP_OPEN : slit ? GAP_SLIT : GAP_CLOSED;
    }
  }
  if (woven && endL) {
    bool selv = sl.a == 0u;
    bool join = (st.g & FLAG_JOIN_LEFT) != 0u;
    bool slit = (st.g & FLAG_SLIT_LEFT) != 0u || !join;
    if (join && cross) {
      // 搭梭: the left colour wraps this cell's warp on this pick.
      if (fx < wrapTip + halfClosed) {
        Pick ip = continuing(true);
        ip.xR = wrapTip;
        ip.endR = END_CAP;
        ip.gapR = GAP_CLOSED;
        gSeg = sl.b; // the left colour's thread
        Shade sh = silk(cellF, ip, detail);
        return threadColor(sl, c.y) * sh.A + sh.B;
      }
      pk.xL = wrapTip + CLOSED_GAP;
      pk.endL = END_CAP;
      pk.gapL = GAP_CLOSED;
    } else {
      pk.xL = selv ? 1.0 - wrapTip : (slit ? halfSlit : halfClosed);
      pk.endL = join ? END_CAP : turnLeft(k, ppr);
      // The last pick of a row turns up into the next row, and the first
      // pick turns down from the previous one, when that row ends here too.
      if (!join && pk.endL == END_CAP && !selv) {
        if (k == ppr - 1 && k % 2 == 1 && leftEndHere(c + ivec2(0, 1), st.r)) pk.endL = END_U_UP;
        else if (k == 0 && leftEndHere(c - ivec2(0, 1), st.r)) pk.endL = END_U_DOWN;
      }
      pk.gapL = selv ? GAP_OPEN : slit ? GAP_SLIT : GAP_CLOSED;
    }
  }
  Shade sh = silk(cellF, pk, detail);
  vec3 col = thread * sh.A + sh.B;
  return col;
}

// Far field: average thread colour over the footprint times the averaged
// response of the periodic unit, with open slits mixed in by their width
// so they stay visible (and glow against the light) when sub-pixel.
vec3 farCloth(vec2 cellF, vec2 footprint, bool filtered) {
  vec3 FA = textureLod(uFarA, vec2(0.5), uFarLod).rgb * uFarDecode;
  vec3 FB = textureLod(uFarB, vec2(0.5), uFarLod).rgb * uFarDecode;
  vec3 slitRad = gapShade(GAP_SLIT).B;
  // Bare warp seen from afar: round warps cover 2·WARP_R of each pitch, open
  // gap between them. A rough average of the near-field warp shading.
  vec3 warpRad = uWarpColor * (uLightColor * (uAmbient + 0.6 * max(gL.z, 0.0)) + uBacklight * 0.12 * uBackColor);
  vec3 bare = mix(gapShade(GAP_OPEN).B, warpRad, 2.0 * WARP_R);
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
      // Cell state (CONTRACT §5.1) reaches the far field too: unwoven cells
      // are bare warp, laid cells are part weft, part warp showing through.
      if (uMode == 0) {
        acc += st.a == 0u ? mix(BG, thread, 0.15) : st.a == CELL_LAID ? mix(thread, uWarpColor, 1.0 - LAID_FILL) : thread;
        continue;
      }
      if (st.a == 0u) { acc += bare; continue; }
      float gf = 0.5 * uSlitWidth * (float((st.g & FLAG_SLIT_LEFT) != 0u) + float((st.g & FLAG_SLIT_RIGHT) != 0u));
      vec3 woven = mix(thread * FA + FB, slitRad, gf);
      acc += st.a == CELL_LAID ? mix(bare, woven, LAID_FILL) : woven;
    }
  }
  return acc / float(n * n);
}

// Selection / hover overlay (UI state, not cloth): a tint inside the
// highlighted cells and a line along the outer border of the set.
float hl(ivec2 c) {
  if (c.x < 0 || c.y < 0 || c.x >= int(uGrid.x) || c.y >= int(uGrid.y)) return 0.0;
  return texelFetch(uHilite, c, 0).r;
}
vec3 hilite(vec3 col, ivec2 c, vec2 f, vec2 cellPx) {
  float h = hl(c);
  // ② guide: a spotlight on the place being asked about; the rest greys and dims.
  if (uSpot == 1 && h < 0.75) col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), 0.55) * 0.42;
  if (h <= 0.0) return col;
  if (h > 0.75 && h < 0.9) return col; // spotlight band (210): lit as it is, no tint, no line
  if (uFillIdx >= 0 && h < 0.4) {
    // Fill preview: the area the bucket would fill, in its colour, outlined.
    vec3 fc = texelFetch(uPalette, ivec2(uFillIdx, 0), 0).rgb;
    col = mix(col, fc, 0.6);
    float e = 0.0, lw = 1.5;
    if (hl(c - ivec2(1, 0)) < h) e = max(e, 1.0 - smoothstep(lw - 1.0, lw, f.x * cellPx.x));
    if (hl(c + ivec2(1, 0)) < h) e = max(e, 1.0 - smoothstep(lw - 1.0, lw, (1.0 - f.x) * cellPx.x));
    if (hl(c - ivec2(0, 1)) < h) e = max(e, 1.0 - smoothstep(lw - 1.0, lw, f.y * cellPx.y));
    if (hl(c + ivec2(0, 1)) < h) e = max(e, 1.0 - smoothstep(lw - 1.0, lw, (1.0 - f.y) * cellPx.y));
    return mix(col, vec3(0.08, 0.07, 0.06), 0.85 * e);
  }
  vec3 HL = h > 0.75 ? vec3(1.0, 0.78, 0.28) : vec3(1.0);
  col = mix(col, HL, h > 0.75 ? 0.10 : 0.08);
  float lw = 1.6;
  float e = 0.0;
  if (hl(c - ivec2(1, 0)) < h) e = max(e, 1.0 - smoothstep(lw - 1.0, lw, f.x * cellPx.x));
  if (hl(c + ivec2(1, 0)) < h) e = max(e, 1.0 - smoothstep(lw - 1.0, lw, (1.0 - f.x) * cellPx.x));
  if (hl(c - ivec2(0, 1)) < h) e = max(e, 1.0 - smoothstep(lw - 1.0, lw, f.y * cellPx.y));
  if (hl(c + ivec2(0, 1)) < h) e = max(e, 1.0 - smoothstep(lw - 1.0, lw, (1.0 - f.y) * cellPx.y));
  return mix(col, HL, 0.9 * e);
}

void main() {
  if (uPass == 1) {
    // One periodic unit: 2 warps x 2 picks, filaments fully resolved.
    vec2 t = gl_FragCoord.xy / uViewport;
    vec2 cellF = vec2(t.x * 2.0, t.y * 2.0 / uPicksPerRow);
    gL = uFarL;
    gV = uFarV;
    gIrreg = 0.0;
    Shade sh = silk(cellF, continuing(true), 1.0);
    outColor = vec4(sh.A / uFarDecode, 1.0);
    outB = vec4(sh.B / uFarDecode, 1.0);
    return;
  }

  vec2 cellF = vCell;
  if (uHideUnbeaten == 1 && insideCloth(cellF) && texelFetch(uState, ivec2(cellF), 0).a != 2u) discard;
  // Pixel footprint in cells, per axis (the cloth may be seen at an angle).
  vec2 dx = dFdx(cellF), dy = dFdy(cellF);
  vec2 footprint = max(vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))), vec2(1e-4));
  vec2 cellPx = 1.0 / footprint;
  float pickPx = cellPx.y / uPicksPerRow;
  gPx = cellPx.x;

  // Local frame: T along the weft, B along the warp, N out of the face seen.
  gBack = !gl_FrontFacing;
  vec3 Tw = normalize(vT), Bw = normalize(vB), Nw = normalize(vN);
  vec3 Ns = gBack ? -Nw : Nw;
  vec3 Vw = uOrtho == 1 ? vec3(0.0, 0.0, 1.0) : normalize(uCamPos - vPos);
  gV = vec3(dot(Vw, Tw), dot(Vw, Bw), max(dot(Vw, Ns), 0.02));
  gV = normalize(gV);
  gL = vec3(dot(uLightDir, Tw), dot(uLightDir, Bw), dot(uLightDir, Ns));

  vec3 col;
  if (uMode == 2) {
    // Draft: the drawing as thread colours with a faint woven hand (below).
    // No sheen, no tonemap.
    // Wall colour around the canvas (#ebe8e1, the CSS --wall), already sRGB.
    if (!insideCloth(cellF)) { outColor = vec4(0.922, 0.910, 0.882, 1.0); return; }
    ivec2 c = ivec2(cellF);
    uvec4 st = texelFetch(uState, c, 0);
    vec3 thread = texelFetch(uPalette, ivec2(int(st.r), 0), 0).rgb;
    vec2 f = fract(cellF);
    // A faint woven hand, so drawing feels like cloth, not pixels. Kesi is
    // weft-faced: packed picks cover the warps, which show as soft vertical
    // ribs. All of it is keyed to (warp, row, pick), so it holds still as
    // you draw; no lines at cell edges (they read as graph paper).
    //  - rib: each warp a gentle rounded ridge (fades in from ~3 px a warp);
    //  - picks: two rounded wefts per row, each with its own slight tone
    //    (hand-spun, hand-beaten), fading in from ~2 px a pick;
    //  - row and warp tone differences, visible at any zoom.
    // Amplitudes are visual choices (a few %), small so colours stay true;
    // each profile is blended to its own mean when unresolved, so the
    // brightness does not step with zoom.
    float pickF = fract(f.y * 2.0);
    float pickI = floor(f.y * 2.0);
    // Two picks per row here on purpose (a calm drawing surface); the silk
    // render uses uPicksPerRow. vis: px per warp and px per pick.
    float vis = smoothstep(3.0, 7.0, min(cellPx.x, 0.5 * cellPx.y) * 1.6);
    // Each pick goes over one warp and under the next, the next pick the
    // other way round: the pick bulges where it crosses over a warp, so the
    // crests stagger from pick to pick (a brick-like weave, not a grid).
    float par = mod(float(c.x) + pickI + 2.0 * float(c.y), 2.0);
    float crest = 0.5 + 0.5 * cos(6.2831853 * (f.x - 0.5 + 0.5 * par));
    float across = sin(3.14159265 * pickF);                 // rounded weft
    float shade = (0.86 + 0.08 * across + 0.06 * crest * across) / 0.9300; // mean ≈ 1
    float tonePick = hash2(uint(c.y) * 2u + uint(pickI), 0x5eedu) - 0.5;
    float toneRow = hash2(uint(c.y), 0x7a1eu) - 0.5;
    float toneWarp = hash2(uint(c.x), 0xa11u) - 0.5;
    col = thread * mix(1.0, shade * (1.0 + 0.03 * tonePick), vis);
    // Zero-mean tones, faded out below ~1 px a cell so nothing shimmers far out.
    col *= 1.0 + 0.035 * toneRow * smoothstep(0.75, 1.5, cellPx.y) + 0.015 * toneWarp * smoothstep(0.75, 1.5, cellPx.x);
    col = hilite(col, c, f, cellPx);
    outColor = vec4(toSrgb(col), 1.0);
    return;
  } else if (uMode == 0) {
    col = farCloth(cellF, footprint, min(cellPx.x, cellPx.y) < 2.0);
  } else {
    float t = smoothstep(1.5, 5.0, min(cellPx.x, pickPx));
    float detail = smoothstep(1.5, 3.0, pickPx * uWeftFill / uFibers);
    vec3 far = t < 1.0 ? farCloth(cellF, footprint, min(cellPx.x, cellPx.y) < 2.0) : vec3(0.0);
    vec3 near = vec3(0.0);
    if (t > 0.0) {
      if (pickPx < 10.0 || cellPx.x < 10.0) {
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
    // Bare warp (unwoven) is a fine periodic grating: below ~10 px per warp
    // the 4 samples alias into moiré, so keep its filtered average longer.
    if (insideCloth(cellF) && texelFetch(uState, ivec2(cellF), 0).a == 0u) {
      float tb = smoothstep(4.0, 10.0, cellPx.x);
      if (tb < 1.0) col = mix(farCloth(cellF, footprint, true), col, tb);
    }
  }
  if (uFuzzOn > 0.5 && backSide() && insideCloth(cellF)) col = fuzz(cellF, cellPx, col);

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
    col = hilite(col, c, f, cellPx);
  }

  outColor = vec4(toSrgb(tonemap(col * uExposure)), 1.0);
}
