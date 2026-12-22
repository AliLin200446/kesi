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

**Recording the 30 s tour:** in Chrome, open https://kesi.alilinlab.com/?tour=1 in a window whose page area is exactly 1920×1080 (DevTools device toolbar set to 1920×1080, or full screen on a 1080p display), start recording, then reload; it plays by itself (about 30 s after the first screen appears) and stops on the finished screen. Keep the real mouse outside the page while it plays; mouse and keys do nothing until you reload without `?tour=1`.

**The long tour, `?tour=long` (`src/tour/long.ts`):** the whole piece in 166 s with English captions, for the submission video. Behind a dark cover (about 4 s, cut it) it weaves the cloth quickly, shows it finished, held to the light and with its record, then goes back to the first screen and makes the same cloth in real time: draw, choose, one edge woven three ways (slit, 长短戗, 搭梭) held to the light, weave, turn over, record. It ends by logging whether the cloth is the one shown first. No name or address on screen. Same recording rules as above.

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
| G | flags: bits 0–1 technique (flat / outline / qiang / joined), bit 2 slit-left, bit 3 slit-right, bit 4 join-left, bit 5 join-right |
| B | **segment index within the row** (low 8 bits). See note below. |
| A | woven (255) / not woven (0) |

Deviation from the brief: the brief puts the weaving order / row number in
B. The row is already the texel's y coordinate, and 300 rows don't fit in
8 bits, so B carries the segment (shuttle pass) index instead. It drives the
per-pass dye jitter `hash(row, segment)`.

### Slit rule

The gap between warp `w` and `w+1` is a slit in row `r` when the two cells
differ (v2, SPEC §6.3): one row is enough. Staircase steps on slanted or
curved edges, level changes inside 掼 and 戗 tooth tips all count, so a
stepped contour becomes a dotted line of short slits, as reference V7 shows.
Horizontal boundaries never make slits. `slitMinRun` (default 1, range 1–3)
only filters which slits are counted; light passes through every slit cell.
v1 required 3 rows and missed 47% of slit cells on the test pattern.

### Join rule (搭梭)

On a slit run of rows `[a, b)`, joins sit at rows `a + k·interval`
(k ≥ 1, below `b`). A join row is no longer open: both cells get a join bit
and the Joined technique, and the slit bit is cleared. So a long slit
becomes a chain of short ones. Mode `all` joins every slit; mode
`threshold` joins only slits longer than `maxSlitLength`. Tested in
`join.test.ts`.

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
  palette as well. (Fixed in Phase 3: quantisation is cached.)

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
  (cell state 0) the warp shows at full height; a laid cell (state 1) has a
  loose weft with the warp showing between picks.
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

### Phase 3 — done
- **Segment ends.** The shader reads the left and right neighbours. Where
  the colour changes, or at the selvedge or an unwoven neighbour, the weft
  turns. Picks of one round trip meet in a **U-turn** (a semicircular tube
  whose filaments follow the bend). At a left end the last pick of a row
  U-turns up into the next row when that row's colour ends in the same
  column. Otherwise a pick gets a rounded cap.
- **Direction of travel.** Even picks go right, odd picks come back left.
  The tangent and filament order follow the thread through each turn, so the
  shifted-tangent sheen stays continuous round the U. As a side effect,
  highlights alternate pick by pick, as on real cloth.
- **Slits.** On a slit boundary the turn stops short and leaves an open gap
  `slitWidth` wide (default 0.22 warp pitch). On a short boundary that is
  not a slit, the wefts pack tight (0.04 gap). Warps stay at fixed spacing,
  and at the turn corners the wrapped warp shows.
- **Joins (搭梭).** On even picks of a join row, the left colour crosses the
  boundary and wraps the right cell's warp with a cap. The right colour
  starts after it. Odd picks turn normally with a tight gap.
- **Backlight (逆光, "held against the light").** Front light dims to 15%
  and a warm light shines from behind. Transmission: open slit 1.0,
  selvedge or unwoven 1.0, joined boundary (搭梭) 0.22, between picks 0.05. Every
  other colour boundary is an open slit (v2: one row is enough). Silk is
  translucent (0.16 at its thin edges, falling off with thickness) and
  tinted by the thread; warp transmits 0.18. Slits read as bright incised
  lines ("对光如刻痕"). The far field mixes each slit in by its width, so
  slits still glow when sub-pixel. The toggle fades over about 0.2 s.
- **Flip (翻面).** The cloth turns about its vertical centre line (squash,
  plus normals rotated by the turning angle, about 0.9 s). The back is the
  mirror image with over/under swapped. Thread tails (线尾) appear only on
  the back, where a colour patch starts (cell below differs) or ends (cell
  above differs) at a segment's left end. Each is 3 short fraying strands,
  drawn when filaments are resolvable.
- k-means is cached per (grid, colours, seed), so technique changes
  (slits, joins) rebuild in about 1 ms.
- **Performance** (2048×1536): 0.9 ms close up, 2.0–2.6 ms at fit, 3.2 ms
  worst case (transition band), front or back lit.

### Known issues (Phase 3)
- Tails are drawn only inside their own cell, so strands never cross into a
  neighbouring cell.
- A one-cell-wide segment squeezes its left and right turns into one cell
  and they meet at the midpoint. That's acceptable at normal zoom but slightly
  lumpy up close.
- Turns at the right end into the next row (odd `picksPerRow`) are capped,
  not U-turned.
- Flat mode ignores backlight and flip turning; it stays a plain reference.
- Transmission values and the 0.04 tight gap are chosen by eye.

### Phase 4 — integrated on `v2-integration` (not on main)
The two Phase 4 branches have been merged. Codex wrote `phase4-qiang-outline`: the rules in `qiang.ts` and `outline.ts`, with their tests. Claude wrote `phase4-integration`: the pipeline, image input, panel and HUD. Both were checked by an independent review subagent (see `docs/HANDOFF.md`).

- **Pipeline order:** quantise → 戗 → 勾 → shuttle passes → slits → joins.
  - Qiang gets the Lab value each cell had before quantisation, plus the palette in Lab.
  - Outline is traced on the **original** contours and then laid over the qiang result in the darkest thread, so the qiang teeth do not get outlined.
- **Qiang does not reduce slits.** It splits long slits into many short ones, because every tooth tip is a turn-back next to the other colour. The longest slit gets shorter; the slit count usually goes up. This matches the pinholes in reference V7.
- **Fallback:** if a qiang band is too narrow to hold one full period, it stays flat. The HUD reports those cells as *qiang fallback*.
- **Defaults** come from `craft-constants.ts`. All of them are marked TODO: verify.
- **Comb (木梳戗) is hidden from the panel.** Its two tooth banks leave a full-height slit at every bank seam, so it does not behave like the 木梳戗 in V5. It will be rewritten in v2 phase 3.
- **Panel limits:** the qiang band width is capped at 16 warps. At 40 warps, a rebuild took about 1.8 s.
- **Errors:** a build error now shows a toast and keeps the last cloth on screen. Decoding errors and weaving errors are reported separately.
- **Image input:** drop an image anywhere, or use 画稿 → "open image…". It is downscaled so its long side is at most 1600 px, then flattened onto white. A 3000×1200 image weaves in about 110 ms.

### v2
The UX is being rewritten as draw → choose techniques → weave → export. The spec is in `docs/SPEC.md`. Supporting documents:
- craft reference: `docs/kesi-reference.md`
- region scheduling design: `docs/REGION-SCHEDULING.md`
- data contract: `docs/CONTRACT.md` (code-level types in `src/contracts/`)
- collaboration rules: `AGENTS.md`

#### v2 Phase 2 — draw and 九宫格
Three stages: ① 画 draw (canvas on the warps, 12 shuttles, demo cloud, image drafts to ≤ 32 colours), ② 技 technique (select a region or boundary, 九宫格 cards with previews made by the real rules), ③ 织 weave (the silk renderer). Keys 1 / 2 / 3.

#### v2 Phase 3 — the rules
- Woven: 勾, 掼 (`src/weave/guan.ts`), 长短戗 / 木梳戗 / 凤尾戗 (`src/weave/qiang-boundary.ts`), slit / join per boundary. Order: 掼 → 戗 → 勾, so 勾 > 戗 > 掼 > 平缂.
- Recorded, not woven yet (after the MVP, SPEC §11.1): 结, 包心戗, 虚实戗, 合花戗.
- Every row counts as a slit; stats follow SPEC §6.6 (picks = segments × 2, slits ≥ slitMinRun, slit cells, longest).
- Cell state in the texture's A channel: unwoven / laid / beaten. The weave panel's progress slider previews it row by row; the region scheduler comes in phase 4.
- Hand-computed tests: `src/weave/phase3.test.ts`.

#### v2 Phase 4 — 3D cloth and region scheduling
- The weave stage is 3D: `cloth.vert` lays a mesh on a gently bent cloth (bend and ripple in expert → 视图). Drag to orbit, right/shift drag to pan, zoom towards the pointer down to single threads, double-click to refit. `cloth.frag` keeps the thread model and shades it per pixel in the local frame. 翻面 orbits half a turn to the back. No parallax occlusion mapping yet.
- P0-01: where a pick passes under a warp, the warp is drawn in front of it (occlusion swaps, not just height). Laid picks show the whole crossing; beaten picks show a short lens where the neighbouring picks close over it.
- Region scheduling (`src/weave/schedule.ts`, `runs.ts`): greedy and deterministic, hard rules H1–H4, tolerances S1/S2 in expert → 分区推进. The four examples of REGION-SCHEDULING §6 are tests. Play / scrub / speed, 分区 vs 逐行, one caption for why the shuttle moved, progress bars for the largest regions.
- Frame time (M3 Pro, 3840×2160 drawing buffer, GPU time measured with a readback): 9.5 ms fitted, 3–4 ms zoomed in, at a grazing angle, or backlit.

#### v2 Phase 5 — thread tails on the back
- `src/weave/tails.ts`: two tails per shuttle run (CONTRACT §4.4), anchored at the left end of the run's first and last segment. Length, direction, curl and sag come from the tail's seed (visual choices).
- `tails.vert/frag`: one instanced silk ribbon per tail, lying just behind the cloth, depth-tested against it, at least 1.5 px wide and faded by its true width.
- LOD (expert → 背面线头): a cap on ribbons; the tails beyond it, and all tails once ribbons are thinner than a pixel, are drawn as a fuzz layer whose density and colour are splatted from the tails themselves.
- Tails that would leave the cloth are turned back onto it. The HUD counts runs and tails. Tails, ribbons and fuzz alike, appear with their run while weaving (the fuzz is updated incrementally per step). Tails are built only in the weave stage.
- Frame time (noise drawing, 18 542 tails, 1728×1670 buffer): 7.5 ms with tails, 3.1 ms without.

#### v2 Phase 6 — annotations and export
- Annotations (`src/ui/annotations.ts`): while weaving, a thin leader line and a few bilingual words at the cell where a scheduler event happens (new shuttle, cut + tail, waits for the block below, slit, join, qiang, outline, guan). At most 3 at a time, one per kind, fading after ~2 s.
- Export (weave panel → 输出): front, back and backlit PNG at 1080p or 4K; the data card (counts only); a 24 s mp4 (orbit → backlight → turn over to the tails). Every export renders the finished cloth at a fixed size, frame by frame in virtual time, then restores the weaving position.
- Video encoding: WebCodecs H.264 muxed with [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8 (MPL-2.0, pinned). Chrome only. Measured on an M3 Pro: 1080p in 5 s (73 MB), 4K in 15 s (122 MB).

#### v2 Phase 7a — drawing tools and the silk surface

- **① 画:** icon tools 画笔 / 油漆桶 / 橡皮 / 吸管 (keys B / G / E / I; hover for the tip). Brush size 1–40 warps across, default 6, set by the slider, `[` `]`, or ⌥/Alt + scroll; a circle at the cursor shows the size and colour. The paint bucket previews the area it would fill, in its colour. Strokes stamp overlapping discs along every coalesced pointer sample, and a one-cell line stays 4-connected, so fast strokes never break. A line above the canvas says what the current tool does.
- **Update (UX brief, step 1, 2026-12-20):** the ① panel now shows only the threads (shuttles), 画笔 brush and 填充 fill (B / G), the brush size and undo / redo. There is no eraser: in kesi nothing is rubbed out, a cell only takes another thread, and the ground is a thread too (shuttle #0). Under 更多 (more): the picker (I), the thread rack, demo / blank / image. No numbers are shown in ①; one line of guidance fades in at the top centre. The canvas has a faint woven texture (staggered over/under picks when zoomed in, a weft grain at normal zoom), keyed to the cells, a few % in amplitude.
- **UX brief, step 2 (2026-12-20) — visual language and the first screen:**
  - *Colour:* interface colours come from the thread dyes, greyed (moon-white wall, ink, slate indigo, one madder accent). The 12 default threads are low-saturation dye colours — indigo, madder, ochre, moon white, dark green — and the ground is a quiet slate, at least 18.9 ΔE2000 from every thread (every pair at least 15). This is an aesthetic choice; the interface does not call it a traditional palette.
  - *Space:* the cloth hangs like a picture, centred a little above the middle with room all round. Panels sit at the edges and fade out when the pointer is away, coming back as it nears (not on touch screens).
  - *Type:* Noto Serif SC for Chinese; Cormorant Garamond, upright, for English titles and copy (12 px and up); panel labels, parameters and numbers stay in IBM Plex Mono 300. Each stage's Chinese title stands vertically beside the cloth with its English across.
  - *Motion:* stage changes, panels, hints and toasts fade (400–600 ms); nothing pops. Reduced-motion is respected.
  - *First screen = idle:* the loom weaves the sample cloud on its own (the paced weave of about 34 s, then the finished cloth rests 5 s and it starts again), with the vertical title 缂丝：通经断纬, one line on what you can do, and 开始 / Begin (or Enter). After 90 s with no input (pointer, wheel, keys) it returns here, with everything the last visitor changed back at its default; for the last 10 s the scene dims and asks 还在吗？ / Still there?, and any input cancels. Weaving in progress, an export, or an open file dialog count as someone being there. Hidden parts of the interface cannot take keyboard focus (`inert`); Tab brings receded panels back. `?idle=0` opens at ①.
  - *Steps:* the top bar shows the three steps (done / current / next); at the bottom, 下一步 says what comes next, and each step can be skipped with defaults (① the sample pattern, ② default techniques; both undoable).
- **UX brief, step 3 (2026-12-20) — 织, weaving:**
  - *It weaves itself:* ③ opens on the loom and starts at the first pass — never on the finished cloth. Pacing (`src/loom/pacing.ts`): the first 4 passes slow and whole (shuttle, shed, comb); then faster; at the first slit, the first change of shuttle, the first wait for the block below and the first of each chosen technique it slows for about a second and names the moment; the whole weave is solved to last about 34 s. 加速到完成 / finish now does the rest in 2.5 s. Touching the progress, speed or order controls hands the weaving to them.
  - *Warps and cloth:* above the fell the warps stand bare, taut and shining (a narrow highlight along each thread); below it the woven cloth; the fell rises as it weaves.
  - *View bar:* at the bottom, what the cloth shows now (正面 · 顺光, plus 标缝 / 转光 when on); click it for the four switches, which put themselves away when not in use.
  - *Finish:* the camera steps back, 你的缂丝织好了 / Your kesi is woven fades in with the weaving record card (织造凭证) and a seal in its corner. The seal stands in for the author's name seal, to come (`src/ui/seal.ts`). Saving the image or the card, sharing and weaving again are quiet secondary buttons.
  - *Hanging scroll:* exported images can be mounted as a hanging scroll (立轴装裱: 绫 border, 引首 with the title and seal, staves) — off by default; the mount is drawn in flat colours, not woven.
- **UX brief, step 4 (2026-12-20) — 织法, guided:**
  - *One question at a time:* ② highlights one place on the cloth (the rest dims) and asks about it: first a colour region — 这一块用什么织法？ / How should this part be woven? — then a boundary — 交界留缝，还是搭梭？. 上一处 / 下一处 walk through the places (the motif regions, largest first, the ground left as it is, alternating with their boundaries, longest first; at most 4 of each); clicking anywhere on the cloth asks about that place instead. 全部用默认、跳过 at the bottom skips it all (undoable).
  - *Large pictures, side by side:* for each choice the sample cloud is woven by the real build (`buildFromDrawing`, `src/weave/guide.ts`) and shown big; clicking a picture uses it for the highlighted place. Regions: 平缂 or 掼 (whole cloud). Boundaries: 留缝, 搭梭, 勾, 长短戗, 木梳戗, 凤尾戗 (one close-up of the cloud's edge, the same window for all six, centred where the join rule closes slits; open slits drawn as gaps, joins as stitches across them). The previews are woven at the default cloth size (240 × 150). The cloud's edge is curved, so its slits are mostly 1–2 rows long; at the default join interval (6) 搭梭 closes only the longest — the 搭梭 note says so rather than the picture pretending otherwise.
  - *Only what is woven:* 结, 包心戗, 虚实戗 and 合花戗 are not offered (the contract still has them; their rules come later). One choice per boundary (a 勾 or one 戗); band, tooth, outline width, 掼 levels and colours, and the slit / join default for the other boundaries sit under 细调 / fine-tune.
- **Copy and information pass (2026-12-20):**
  - *English only:* the interface is in English. Kesi terms stay in Chinese with pinyin and, where needed, a short gloss: 缂丝 kesi, 通经断纬 tongjing duanwei, 平缂 pingke, 掼 guàn, 勾 gōu, 留缝 slit, 搭梭 dasuo, 长短戗 / 木梳戗 / 凤尾戗 qiang. The vertical title keeps 缂丝 with *kesi*; every other title runs across. Older notes above quote the bilingual labels of their time.
  - *Data only with `?debug=1`:* the stats (warps, rows, picks, segments, slits, cells, runs, tails, technique cells, build time), the cursor read-out, the drawing name, the speed and step counts and the schedule captions are kept in code but shown only with `?debug=1` (`src/ui/debug.ts` sets `html.debug`). Visitors see one progress bar with no numbers.
  - *Weaving notes:* one to three words at key moments (Shuttle change, Thread cut, Waiting for the block below, Slit, 搭梭 dasuo, 戗 qiang, 勾 gōu, 掼 guàn), no colour names or counts.
  - *Record card:* colours, shuttles, slits, thread tails and the techniques used. No dev metrics.
  - *Sample swatch for boundaries:* the 留缝 / 搭梭 / 勾 / 戗 pictures in ② come from a small sample (48×22, indigo and madder, one straight vertical boundary) woven by the same `buildFromDrawing`; captioned "Sample swatch". The sample cloud and the join interval are unchanged, so on the visitor's own drawing 搭梭 shows exactly as woven. Open slits are drawn as light gaps (an opening), joins as the two wefts crossing it.
- **② and ③ layout pass (2026-12-21):**
  - *② cloth + leader line + choices:* on wide screens the cloth fills the left ~65% and the choices are a right column (35%, `GUIDE_COLUMN`) set off by one fine rule. The place asked about stays lit and the rest dims; a fine leader line runs from it (`targetAnchor` in `src/weave/guide.ts`: a region's cell 5 in from its edge (on large blocks, near the middle of an edge), a boundary's longest straight vertical run) through a 3× magnifier to the question's label ("This block" / "This boundary"). The other places are small dots; clicking one, or Previous / Next, fades the line and magnifier out and back in at the new place (`src/ui/guide-overlay.ts`). The magnifier copies the WebGL canvas in the same task as the render, so it shows the cloth as woven. Clicking a choice weaves it into the cloth at once, with no confirmation (each choice is undoable; Undo sits in the column). The pictures stay, captioned as samples: the cloth is the real result. Narrow screens keep the stacked layout without line or magnifier.
  - *③ panel as an album leaf:* 通经断纬 tongjing duanwei stands as a vertical spine; three groups (View, Weaving, Keep) under small headings, set apart by fine rules, no boxes. Every option is a line of text; the chosen one has a small vermilion dot, hover a fine underline. Exclusive pairs read "On the loom | Off the loom". Pause / Resume (Weave again at the end) in words; speed and progress are fine lines with a small round thumb, no numbers. "Each block waits only for the cloth beneath it." fades in only for By block. Ink and pale ink on a pale moon-white leaf; no patterns. Exports follow the current view (the scene select is gone); the size is a quiet "1080p | 4K" line.
- **Launch details (2026-12-21):** where the boundary dots crowd (a small ring inside a block), they are nudged apart (`spreadDots` in `src/ui/guide-overlay.ts`), deterministic, and never onto the ring of the place being asked about. A turn-over still under way gives way to the finished screen's camera move (it used to go on turning after it).
- **Submission pass, phase A (2026-12-21; older notes above describe the state before it):**
  - *No author in the build:* nothing that is served names the author, on any address. `npm run build` ends with `scripts/check-anon.mjs`, which fails the build if a name, a personal GitHub link, an author tag or a source map turns up in `dist/`. The submission address is therefore the same deployment under a neutral name; there is no separate "anonymous mode". The tour's closing address is `location.hostname`, and none on localhost or `*.vercel.app`. When the author's name seal arrives (`src/ui/seal.ts`) it must not go into the submission build.
  - *First screen:* opens on the finished cloth (2.5 s from the front, then held to the light, turning slowly), then the loom weaves it, the cloth comes off, and so on. Two lines say what warp and weft are and what is particular to kesi. The lamp behind the cloth is stronger here than in ③ (visual choice). `?tour=1` still opens on the loom at work.
  - *Panels* fade after 20 s without any input and come back with any input; never while ② is asking. On the finished screen they show only while the pointer or a tap is near them.
  - *①:* with the sample untouched there is one way on, "Use this pattern"; once it is changed, "Use the sample" and "Next: choose how it is woven". Every thread's name stands under it.
  - *Framing off the loom* (`offFit`, `turnTo`): the step bar, view bar, panel and record card each keep their room, and turning over turns the cloth in place. On phones the loom stands above the panel or the card.
  - *Touch:* with a coarse pointer every button, thread, slider and dot has a target of at least 44 px; the 96-thread rack scrolls sideways; hints do not mention keys. On phones Expert sits under the steps, and is not shown in ②. Held sideways, a phone shows the first and finished screens side by side and asks to be turned upright for ①②③.
- **Submission pass, phase B — exhibition mode (2026-12-21):** `?kiosk=1` and an offline package, `npm run build:kiosk` → `dist-kiosk/`. How to run it, what differs and how it recovers: [docs/KIOSK.md](docs/KIOSK.md).
  - *Entry:* the page now loads `src/boot.ts`, which checks WebGL2 and then loads `main.ts`. Without WebGL2, or after 3 restarts in 3 minutes, a recording of the piece plays instead, on any address, and says that it is one. A lost graphics context restarts the page.
  - *Fonts* are shipped with the piece (`src/assets/fonts`, SIL OFL; Noto Serif SC cut down to the characters used). Nothing is loaded from other servers. After adding a Chinese character to the source (also in a comment), run `node scripts/fetch-fonts.mjs`; the build fails if one is missing (`scripts/check-offline.mjs`).
- **`?tour=1`, the 30 s tour for a screen recording (`src/tour/`):** a soft drawn cursor with a faint ripple on each click drives the real interface with synthetic events, each step at a fixed time from the start, so every play is the same: the first screen weaving itself → Begin → ① a thread, `]` three times, a gold stalk up from the bottom edge, fill the red curl → ② 掼 on the cloud, 长短戗 on the next boundary, the next boundary's dot, the 搭梭 sample → ③ the first passes slowly on the loom, Finish now ("Slit" at the stalk, then 戗 and 掼 as they are woven), Follow the shuttle → Off the loom, an orbit, Hold to the light, Turn over → the finished screen and the record card, with kesi.alilinlab.com in the corner. While it plays, real mouse, touch and key input is ignored (`src/tour/guard.ts`, imported first), the system cursor is hidden, and idle and "Still there?" are off. It stops on the last frame; no loop. A step that runs late logs `tour: the N s mark was reached … late`; the end logs `tour: done in … s`.
- **Silk (rendering only):** each design row is drawn as 6 fine wefts (`VISUAL_WEFTS_PER_ROW`; counts still use 2 picks per row), the weft relief is 37.5 % of before, the Kajiya-Kay lobes are broad and soft, diffuse uses wrap lighting, and a faint grazing sheen is added. Every fine weft gets its own thickness (±10 %), height and dye difference, and a few catch a stray-fibre glint. Beaten wefts pack against each other (a soft crease, not a gap). The cloth is flat (bend and ripple default 0; still in the expert panel).

#### v2 Phase 7b — the loom

- **③ 织 opens on the loom (织机上).** A walnut loom built from boxes and cylinders (`src/loom/geometry.ts`): cloth beam at the front, warp beam at the back, side rails, legs, a heddle rod and a rack bar above. The cloth lies tilted on the loom (`LOOM_TILT` 28°) and its first rows roll round the cloth beam. Only beaten weft is cloth on the loom; the weft being laid is drawn as a thread behind its shuttle.
- **Warps:** one instanced ribbon per warp, from that warp's own fell (its beaten height) to the warp beam: translucent raw silk, a Kajiya-Kay highlight along the thread, light shining through it against the light. Near the fell odd and even warps part (the shed), widest a little above the fell and closing further up; the shed opens a little wider than a shuttle is thick.
- **Shuttles:** one bamboo shuttle per thread run (C7), hollow in the middle with a pirn of its colour showing through the slot, hanging in a row on the rack bar (at most 48 hooks; later runs take the hook of a run that is done). When its run weaves, it drops to the fell, passes out and back through the shed in its own colour area trailing its weft, the comb (木梳) beats the weft down, and it goes back to the rack. Successive passes of the same run stay down. At up to 4 steps/s every pass is shown in full; faster, each shuttle just slides from one end of its segment to the other. The speed slider now runs 0.5–2000 steps/s.
- **Light and camera:** a warm, low evening light from the left (转光 still turns it), a procedural out-of-focus room behind (no image), the weaver's view in front of the loom looking a little down; drag to orbit, scroll to zoom. 跟随梭子 follows the shuttle in the shed. 逆光 puts the light behind the loom (a bright window through the warps).
- **下机 off the loom:** the cloth unrolls from the beam and rises to the flat off-loom view while the loom drops away (1.6 s); everything of the earlier stages works there (turn over, backlight, slit marks, hover). 翻面 on the loom takes the cloth off first.
- **Exports:** a 织机上 / 下机 choice. On the loom, front and backlit stills show the finished cloth on the loom (a back still is always off the loom); the 24 s video weaves the whole cloth on the loom in 19 s with a slow drift, then takes it off.
- **A modelled loom:** binary glTF can replace the procedural loom: `?loom=/models/loom.glb` (same-origin path) or `kesi.loadLoom(url)` in the console. Meshes, node transforms and base colours are read (no textures); a material named rope/cord gets rope shading; the model is fitted to the cloth width. If it fails, the procedural loom stays.
- **Visual choices (not measured; TODO: verify against a real loom):** the tilt, beam radii, shuttle length (0.2 × cloth width), shed size, the timings of a pass (drop 15 %, out and back to 72 %, beat to 88 %), the light colour and direction. The cloth is shown face up so you can watch the picture grow; which side faces the weaver on a real kesi loom is not yet checked against a source (TODO: verify) — a presentation choice.
