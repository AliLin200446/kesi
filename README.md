# KESI 缂丝 — 通经断纬的实时织造模拟器

A real-time simulator of kesi (缂丝) tapestry weaving: continuous warp,
discontinuous weft. The demo simulates the weaving rules themselves.
Every visual feature (slits, colour mixing, sheen) must come from the weave
state, never from an image-space filter.

```
npm install
npm run dev      # http://localhost:5260
npm test         # vitest: slit detection, segments, grid size
npm run typecheck
```

Vite + TypeScript + raw WebGL2 / GLSL ES 3.00, lil-gui. No backend.

## Layout

| folder | role |
| --- | --- |
| `src/weave/` | Weave State and the weaving plan. Pure TS, unit tested. |
| `src/weave/craft-constants.ts` | Every craft fact, each with its source or `TODO: verify`. |
| `src/render/` | GL wrapper, renderer, `shaders/` (`cloth.frag`, imported as `?raw`). |
| `src/interact/` | Camera (wheel zoom about the cursor, drag pan, pinch, double-click to fit). |
| `src/ui/` | HUD read-outs, palette strip, styles. |

### Pipeline

画稿 (RGBA) → area-filter resample in linear light onto `warps × rows`
(`rows = warps × aspect × rowRatio`, clamped to 480 × 300 by shrinking warps)
→ k-means in CIE Lab (k-means++ seeding, seeded RNG, palette sorted dark to
light) → colour grid → shuttle passes per row → slits.

### State texture (RGBA8UI, one texel per cell, row 0 = bottom)

| ch | content |
| --- | --- |
| R | palette index |
| G | flags: bits 0–1 technique (flat / outline / qiang / joined), bit 2 slit-left, bit 3 slit-right |
| B | **segment index within the row** (low 8 bits). See note below. |
| A | woven (255) / not woven (0) |

Deviation from the brief: the brief puts the weaving order / row number in
B. The row is already the texel's y coordinate, and 300 rows don't fit in
8 bits, so B carries the segment (shuttle pass) index instead. Phase 2 needs
it to drive the per-pass dye jitter `hash(row, segment)`.

### Slit rule

The gap between warp `w` and `w+1` is a colour boundary in row `r` when the
two cells differ. It is a visible slit only where the same gap stays a
boundary for at least `slitMinRun` consecutive rows. Horizontal boundaries
never make slits. A stepped diagonal that shifts its turning warp every row
or two doesn't make slits either. See `src/weave/plan.ts` and
`plan.test.ts`, which checks this on small hand-drawn grids.

## Status

### Phase 1 — done
- Weave State (`color`, `flags`, `woven`, `segmentIndex`, per-row segments).
- Procedural 画稿 (`test-pattern.ts`, original, no external image). It has
  a framed border (long vertical slits, no horizontal ones), a straight stem,
  a sky with horizontal colour bands, a horizontal ground gradient and
  two-tone radial petals (both 戗 candidates later), and diagonal mountains
  and a round sun (short stepped runs).
- Resample, Lab k-means, segments, slit detection and slit flags.
- Flat render: one palette colour per cell from the state texture, with a
  4×4 box filter below 2 px per cell (no moiré zoomed out), a grid overlay,
  a slit overlay, the 画稿 overlay to check alignment, and a hover-row
  highlight.
- HUD: grid size, total shuttle passes, mean and max per row, slit count and
  longest slit, estimated physical size, build timings. Hovering shows the
  shuttles in that row. Palette strip shows % of cells per colour on hover.
- Default build (480 warps, 0.62, 12 colours): 480 × 186 cells, 2,139
  shuttle passes, 11.5 mean and 25 max per row, 57 slits (frame 170–174
  rows, stem 29–42 rows). Build takes about 60 ms.

### Known issues / open questions
- **`ROW_RATIO = 0.62` (经细纬粗) needs a source.** Real kesi packs the weft
  much denser than the warp. Since Phase 2 renders each row as 2 picks (one
  round trip), 0.62 works out to about 1.24 picks per warp pitch, which is
  the right direction. The real figure still needs a source. See
  `craft-constants.ts`.
- `WARPS_PER_CM` and `SLIT_MIN_RUN_DEFAULT` are marked `TODO: verify`.
- k-means runs on the main thread (about 50 ms at 480 × 186 × 12). That's
  fine now; move it to a worker if image input makes it slow.
- Rebuilding re-runs k-means, so changing `slitMinRun` alone recomputes the
  palette as well. It's cheap and deterministic, but wasteful.

### Phase 2 — done
Silk rendering, all from the state texture (`src/render/shaders/cloth.frag`):
- **Picks.** Each design row is woven as `picksPerRow` picks (default 2,
  because the brief defines a segment as one shuttle round trip, out and
  back). Pick `p` passes over warp `w` when `(w + p)` is odd, so
  neighbouring picks alternate (plain weave).
- **Weft.** An elliptic cylinder across the pick (`sqrt(1-u²)`) that
  undulates along x: higher over a warp, lower under it. Filaments are small
  ridges across the pick, each with its own tone, and they fade out below
  about 2 px.
- **Warp.** A raw-silk cylinder, matte, lower than the weft crown, so it
  only shows as slivers between picks. Where a cell is unwoven
  (`woven = 0`) the warp shows at full height, ready for Phase 5.
- **Normals.** Analytic derivatives of that height field.
- **Sheen.** Two-lobe Kajiya-Kay with the tangent along the weft, tilted by
  the undulation and by `twist`. The primary lobe is sharp and half-tinted;
  the secondary is broad, thread-coloured, and shifted along the normal by
  `sheenShift`. A small per-filament jitter on the shift adds sparkle.
  Light controls: azimuth, elevation, auto-rotate, intensity, ambient,
  exposure, sheen.
- **Dye jitter.** `hash(row, segment)` gives every shuttle pass its own
  small lightness and hue offset, about the grey axis in linear RGB.
- **Colour pipeline.** Linear light throughout, a soft highlight shoulder,
  sRGB out.
- **Multi-scale without moiré.** Radiance is linear in the thread colour,
  `L = thread·A + B`. A pre-pass renders A and B over one periodic unit
  (2 warps × 2 picks, 128², RGBA16F) and mip-averages it to 1×1, giving the
  exact far-field response of the same model. Below about 1.5 px per pick
  the screen uses `avg(thread)·A_far + B_far`, with a 4×4 box filter under
  2 px per cell. Between about 1.5 and 5 px it blends into the full shading
  with 2×2 rotated-grid supersampling. So the far view is the average of the
  near view, not a separate look.
- **Flat mode** (`渲染 render: flat`) is kept for comparison.
- **Performance** (2048×1536 canvas, about 1.5× 1080p, GPU time incl.
  sync): 0.7 ms close up, 1.7 ms at fit, 2.0 ms worst case (transition band).

### Known issues (Phase 2)
- Segment ends are not modelled yet: wefts of neighbouring colours just
  meet. U-turns around the boundary warp and the open slit come in Phase 3.
- With light near the sheen angle (default azimuth 62°) the far view picks
  up a grey haze over dark colours. That's the averaged primary lobe and is
  physically plausible for silk, but worth tuning by eye for the video.
- Sheen exponents (220 / 28) and the warp height are chosen by eye.
- The B channel holds the segment index mod 256. Rows with more than 256
  segments would repeat jitter values (current max is 25).

### Next: Phase 3
Slits (the weft U-turns around the boundary warp and a gap opens),
joins (搭梭), backlight mode (light through the slits), and the flip side.
