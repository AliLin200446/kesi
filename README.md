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
| `src/render/` | GL wrapper, renderer, `shaders/*.glsl` (imported as `?raw`). |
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
  much denser than the warp, which suggests rows per warp ≥ 1. This depends
  on whether one design row is one pick or one round trip. Kept as a GUI
  parameter until checked. See `craft-constants.ts`.
- `WARPS_PER_CM` and `SLIT_MIN_RUN_DEFAULT` are marked `TODO: verify`.
- k-means runs on the main thread (about 50 ms at 480 × 186 × 12). That's
  fine now; move it to a worker if image input makes it slow.
- Rebuilding re-runs k-means, so changing `slitMinRun` alone recomputes the
  palette as well. It's cheap and deterministic, but wasteful.

### Next: Phase 2
Silk rendering: weft cylinders over and under alternate warps, analytic
normals, Kajiya-Kay two-lobe sheen along the weft, raw-silk warp, light
controls, `hash(row, segment)` dye jitter.
