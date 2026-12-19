#version 300 es
// Phase 1: every cell is a flat patch of its palette colour. All appearance
// is read from the Weave State texture; nothing here is image-space.
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D uState;   // RGBA8UI: R palette idx, G flags, B segment idx, A woven
uniform sampler2D uPalette;  // SRGB8_ALPHA8, N x 1 (sampled as linear)
uniform sampler2D uSource;   // the drawing, SRGB8_ALPHA8, top row first

uniform vec2 uGrid;          // (warps, rows)
uniform float uCellAspect;   // cell height / cell width
uniform vec2 uCenter;        // view centre, in warp-pitch units
uniform float uScale;        // device px per warp pitch
uniform vec2 uViewport;      // device px
uniform float uShowGrid;
uniform float uShowSlits;
uniform float uSourceMix;
uniform int uHoverRow;

out vec4 outColor;

const uint FLAG_SLIT_LEFT = 4u;
const uint FLAG_SLIT_RIGHT = 8u;
const vec3 BG = vec3(0.0012, 0.0012, 0.0014);
const vec3 SLIT_MARK = vec3(0.95, 0.10, 0.06);

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// Colour of the cloth at a point in cell coordinates (x = warp, y = row).
vec3 cellColor(vec2 cellF, out bool inside) {
  inside = all(greaterThanEqual(cellF, vec2(0.0))) && all(lessThan(cellF, uGrid));
  if (!inside) return BG;
  ivec2 c = ivec2(cellF);
  uvec4 s = texelFetch(uState, c, 0);
  vec3 col = texelFetch(uPalette, ivec2(int(s.r), 0), 0).rgb;
  if (s.a == 0u) col = mix(BG, col, 0.15);
  return col;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uViewport) / uScale + uCenter;
  vec2 cellF = vec2(p.x, p.y / uCellAspect);
  vec2 cellPx = vec2(uScale, uScale * uCellAspect); // on-screen cell size

  bool inside;
  vec3 col;
  if (min(cellPx.x, cellPx.y) < 2.0) {
    // Zoomed out past ~2 px per cell: box-filter 4x4 sub-samples over the
    // pixel footprint so the grid does not alias into moire.
    vec2 footprint = 1.0 / cellPx;
    col = vec3(0.0);
    bool anyInside = false;
    for (int j = 0; j < 4; j++) {
      for (int i = 0; i < 4; i++) {
        vec2 o = (vec2(float(i), float(j)) + 0.5) / 4.0 - 0.5;
        bool ins;
        col += cellColor(cellF + o * footprint, ins);
        anyInside = anyInside || ins;
      }
    }
    col /= 16.0;
    inside = anyInside;
  } else {
    col = cellColor(cellF, inside);
  }

  if (inside) {
    ivec2 c = ivec2(clamp(cellF, vec2(0.0), uGrid - 1.0));
    uvec4 s = texelFetch(uState, c, 0);
    vec2 f = fract(cellF);
    vec2 dEdge = min(f, 1.0 - f) * cellPx; // px to nearest cell edge

    if (uSourceMix > 0.0) {
      vec2 uv = cellF / uGrid;
      vec3 src = texture(uSource, vec2(uv.x, 1.0 - uv.y)).rgb;
      col = mix(col, src, uSourceMix);
    }

    if (uShowGrid > 0.5) {
      float fade = smoothstep(5.0, 14.0, min(cellPx.x, cellPx.y));
      float line = 1.0 - smoothstep(0.0, 1.0, min(dEdge.x, dEdge.y));
      col = mix(col, vec3(0.0), line * fade * 0.45);
    }

    if (uShowSlits > 0.5) {
      // Mark slit gaps. Width: at least ~1.5 px, so they stay visible zoomed out.
      float halfW = max(1.5, cellPx.x * 0.12);
      float right = (s.g & FLAG_SLIT_RIGHT) != 0u ? 1.0 - smoothstep(halfW - 1.0, halfW, (1.0 - f.x) * cellPx.x) : 0.0;
      float left = (s.g & FLAG_SLIT_LEFT) != 0u ? 1.0 - smoothstep(halfW - 1.0, halfW, f.x * cellPx.x) : 0.0;
      col = mix(col, SLIT_MARK, max(left, right));
    }

    if (c.y == uHoverRow) col = mix(col, vec3(1.0), 0.10);
  }

  outColor = vec4(toSrgb(col), 1.0);
}
