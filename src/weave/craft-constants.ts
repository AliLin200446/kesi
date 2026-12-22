/**
 * Craft facts used by the simulator. Every number that claims to describe
 * real kesi lives here, with its source or a TODO. Nothing else in the code
 * base should hard-code a craft fact.
 */

/**
 * Design rows per warp, per unit of image aspect:
 *   rows = warps × (imageHeight / imageWidth) × ROW_RATIO
 * A value below 1 makes each cell taller than it is wide.
 *
 * Source: the project brief ("经细纬粗", 0.62).
 * TODO: verify. Published descriptions of Song–Qing kesi usually give weft
 * densities well above warp densities (weft packed tightly enough to hide
 * the warp), which would point to a value ABOVE 1 if one design row is one
 * pick, or near 1 if one design row is one shuttle round trip (two picks).
 * One measured piece, a Qing hanging panel (Chen Yang, 故宫学刊 2014,
 * dpm.org.cn): warp 22/cm and weft 46/cm on average. At two
 * picks per row that gives about 1.05, so cells here are taller than in that
 * piece. Kept at the brief's value (it sets the proportions of every
 * picture); it is a live GUI parameter ("纬粗比").
 */
export const ROW_RATIO_DEFAULT = 0.62;

/** Range offered in the GUI for ROW_RATIO. */
export const ROW_RATIO_RANGE: [number, number] = [0.3, 2.0];

/** Default number of prepared weft colours (色线). From the brief. */
export const PALETTE_SIZE_DEFAULT = 12;
export const PALETTE_SIZE_RANGE: [number, number] = [4, 32];

/** Grid limits. Performance budget from the brief, not a craft fact. */
export const MAX_WARPS = 480;
export const MAX_ROWS = 300;
export const DEFAULT_WARPS = 480;

/**
 * Shortest slit (in rows) that is COUNTED and labelled. Every row in which a
 * warp gap is a colour boundary is a physical slit regardless (it lets light
 * through); this only filters the statistics. Default 1, range 1–3 (SPEC
 * §6.3, decision C5). Source: reference V7 shows short 1–3 row holes along
 * every contour (kesi-reference §2); v1's 3 missed 47% of slit cells.
 */
export const SLIT_MIN_RUN_DEFAULT = 1;

/**
 * Warp density of fine kesi, warps per centimetre. Used only for
 * physical-size and "real speed" read-outs.
 * Sources: one Qing panel averages 22/cm (Chen Yang, 故宫学刊 2014), the
 * Dingling dragon robe has 20/cm (Chen Juanjuan, 缂丝; both on dpm.org.cn). 24 is a little finer than both.
 * TODO: verify against more pieces.
 */
export const WARPS_PER_CM = 24;

/**
 * Weft picks rendered per design row. The brief defines one row segment as
 * "one shuttle's round trip" (一个梭子的一次往返), and a round trip is two
 * picks: out and back. Each pick alternates over/under the warps relative
 * to the previous pick (plain weave).
 * Source: the brief's definition. With ROW_RATIO 0.62 this gives
 * 2 × 0.62 ≈ 1.24 picks per warp pitch, i.e. weft denser than warp, which
 * is the right direction for weft-faced tapestry. TODO: verify the actual
 * ratio against measured pieces.
 */
export const PICKS_PER_ROW_DEFAULT = 2;

/**
 * Fine wefts drawn per design row, for the look only (Phase 7a, B1). Real
 * kesi packs many fine picks into what the drawing shows as one cell; one
 * thick tube per row read as "rebar". Rendering only: WeaveState, the
 * contract and every count (picks = segments × PICKS_PER_ROW_DEFAULT) are
 * unchanged. Even, so picks pair into round trips inside a row.
 * Visual choice, not measured. TODO: verify against a real picks-per-cm.
 */
export const VISUAL_WEFTS_PER_ROW = 6;

/**
 * Raw (undegummed) silk warp colour, sRGB. Off-white, slightly yellow.
 * TODO: verify; chosen by eye.
 */
export const WARP_COLOR_SRGB: [number, number, number] = [0.86, 0.82, 0.71];

/**
 * Visible width of an open slit, in warp pitches. A slit opens because the
 * two warps either side are not bound together; how far it gapes depends on
 * tension and length.
 * TODO: verify; chosen by eye. Real slits range from hairline to clearly
 * open on long vertical edges.
 */
export const SLIT_WIDTH_DEFAULT = 0.22;

/**
 * Joining (搭梭) defaults: rows between joins along a slit, and the slit
 * length above which threshold mode joins.
 * One measured piece has a join every 6–8 passes (Chen Yang 2014);
 * 6 rows are 12 passes, so joins here are sparser. The length is a
 * placeholder. TODO: verify against weavers' practice.
 */
export const JOIN_INTERVAL_DEFAULT = 6;
export const MAX_SLIT_LENGTH_DEFAULT = 12;

// ---- Phase 4: qiang / outline (codex) ----

/** Transition-band width in warp pitches. TODO: verify; demo tuning, not a measured craft fact. */
export const QIANG_BAND_WIDTH_DEFAULT = 12;
/** Base horizontal tooth length in warp pitches. TODO: verify against woven samples. */
export const QIANG_TOOTH_LENGTH_DEFAULT = 3;
/** Strict CIE76 pair-distance ceiling. TODO: verify; perceptual demo heuristic. */
export const QIANG_MAX_DELTA_E_DEFAULT = 30;
/** Vertical outline width in warps. Source: Phase 4 brief allows one or two warps; TODO: verify practice. */
export const OUTLINE_WIDTH_DEFAULT: 1 | 2 = 1;
/** Inclusive CIE76 outline threshold. TODO: verify; separates strong edges in the demo. */
export const OUTLINE_MIN_DELTA_E_DEFAULT = 30;

// ---- v2: region scheduling (docs/REGION-SCHEDULING.md §3) ----

/** Max fell-height difference between neighbouring warps, in rows. TODO: verify (ask a weaver; kesi-reference §10). */
export const RISE_MAX_DEFAULT = 6;
/** A pocket narrower than this (warps) is hard to beat into. TODO: verify (depends on the comb's tooth width). */
export const POCKET_MIN_W_DEFAULT = 3;
/** Max depth (rows) of such a narrow pocket. TODO: verify. */
export const POCKET_MAX_D_DEFAULT = 4;

// ---- v2: palette (SPEC §5.1, decision C1) ----

/** Colours on the drawing palette by default: one per shuttle hanging above the loom. Design choice, not a craft fact. */
export const DRAW_PALETTE_SIZE = 12;
/** Max colours from the expert thread rack, and for image import. Design choice (C1). */
export const MAX_PALETTE_SIZE = 32;

// ---- v2: techniques recorded in phase 2, woven from phase 3 ----

/** 掼: warp pitches per shading step. TODO: verify (kesi-reference §10 asks the weaver about 掼 width). */
export const GUAN_STEP_WIDTH_DEFAULT = 2;
/** 结: width of the contour band, in warps. TODO: verify (结 is 待核实, SPEC §3). */
export const JIE_BAND_WIDTH_DEFAULT = 2;

/** Design choice (not a craft fact): 掼 levels offered when 掼 is first applied; V5 shows three bands inside the outline. */
export const GUAN_LEVELS_DEFAULT = 3;

// ---- v2 phase 3: 戗 subtypes (CONTRACT §9). Lengths in warp pitches, rows in design rows. ----

/** 木梳戗: rows between comb teeth. TODO: verify (V5 shows evenly spaced teeth; spacing estimated). */
export const MUSHU_PITCH_DEFAULT = 2;
/** 凤尾戗: rows a stroke's root spans; the tip is one row. TODO: verify (estimated from V5). */
export const FENGWEI_ROOT_ROWS_DEFAULT = 3;
/** 凤尾戗: chance that a root position starts a stroke. TODO: verify (estimated from V5's stroke spacing). */
export const FENGWEI_DENSITY_DEFAULT = 0.35;
/** 长短戗 long tooth = this × band width (short tooth = tooth length). TODO: verify (CONTRACT §9; teeth reach half the band each way). */
export const QIANG_LONG_PER_BAND = 0.5;
/** 凤尾戗 shortest stroke = this × tooth length. TODO: verify (chosen so the default 3 gives CONTRACT §9's old default 6). */
export const FENGWEI_MIN_PER_TOOTH = 2;
/** 凤尾戗 longest stroke = this × band width. TODO: verify (chosen so the default 12 gives CONTRACT §9's old default 30). */
export const FENGWEI_MAX_PER_BAND = 2.5;

/**
 * Thread tails on the back (SPEC §8.3). Lengths in warp pitches. A cut
 * tail is roughly 1–2 cm; with historical warp densities that would be
 * dozens of pitches, too long to read at demo grid sizes.
 * TODO: verify; visual choices, not measured.
 */
export const TAIL_LEN_MIN = 4;
export const TAIL_LEN_MAX = 13;
/** Tail thread width in warp pitches (a loose weft, thinner than a beaten pick). TODO: verify; chosen by eye. */
export const TAIL_WIDTH = 0.42;
/** How far behind the cloth surface tails lie, warp pitches; and how far their middle lifts off. TODO: verify; chosen by eye. */
export const TAIL_DEPTH = 0.18;
export const TAIL_LIFT = 0.08;
/**
 * Shape of a tail, all hashed per tail from its seed. Visual choices, TODO: verify
 * against the backs of real pieces:
 * - direction: away from the segment (the anchor is its left end, so to the
 *   left), spread over ±TAIL_ANGLE_SPREAD/2 rad; turned back into the cloth
 *   when it would leave it;
 * - anchor height: the middle of the first / last pick of the row (2 picks per row);
 * - curl amplitude (fraction of the length) and cycles over the length;
 * - sag: how far the end drops under gravity, fraction of the length;
 * - width jitter: ± fraction of TAIL_WIDTH.
 */
export const TAIL_ANGLE_SPREAD = 1.8;
export const TAIL_CURL_AMP: [number, number] = [0.03, 0.15];
export const TAIL_CURL_CYCLES: [number, number] = [0.4, 1.8];
export const TAIL_SAG: [number, number] = [0.15, 0.6];
export const TAIL_WIDTH_JITTER = 0.15;
/**
 * Default LOD cap: tails drawn as ribbons; the rest only feed the fuzz layer.
 * Chosen so a 480×300 noise drawing (worst case) stays well under 16 ms on an
 * M3 Pro; most drawings have far fewer tails. Not a craft value.
 */
export const TAIL_CAP_DEFAULT = 20000;
