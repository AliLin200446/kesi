/**
 * Loom geometry (Phase 7b, B2): simple procedural meshes (boxes, cylinders,
 * a lathed shuttle, a comb), and the loading interface for a detailed model
 * later. No textures: wood grain and thread are shaded procedurally.
 *
 * A LoomAsset is a list of parts in world units (the m = 0 loom placement of
 * placement.ts). `proceduralLoom` builds one from LoomDims; `parseGlb` reads
 * a binary glTF (positions, normals, indices, node transforms, base colour)
 * and `fitGlbToLoom` scales it to the cloth, so a modelled loom can replace
 * the procedural one without touching the renderer.
 */
import { loomLayout, toWorld, type LoomDims, type V3 } from './placement';

export interface Mesh {
  pos: Float32Array;
  nrm: Float32Array;
  idx: Uint32Array;
}

export type Material = 'wood' | 'woodDark' | 'rope';

export interface LoomPart {
  mesh: Mesh;
  /** Column-major 4×4, object → world. */
  model: Float32Array;
  material: Material;
  /** Linear RGB; for glTF parts the base colour. */
  color: V3;
  /** Object-space scale used for the grain frequency (world units per object unit). */
  grainScale: V3;
}

export interface LoomAsset {
  parts: LoomPart[];
}

/** Where a loom comes from. The procedural loom is the default. */
export type LoomSource = { kind: 'procedural' } | { kind: 'glb'; url: string };

// ---------- primitive meshes ----------

/** Unit cube [-0.5, 0.5]³ with flat normals. */
export function boxMesh(): Mesh {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  const faces: [V3, V3, V3][] = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  ];
  for (const [n, u, v] of faces) {
    const b = pos.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      for (let i = 0; i < 3; i++) pos.push(0.5 * n[i] + 0.5 * su * u[i] + 0.5 * sv * v[i]);
      nrm.push(...n);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx) };
}

/** Cylinder along x, radius 1, from x = -0.5 to 0.5, with caps. */
export function cylinderMesh(seg = 32): Mesh {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    pos.push(-0.5, c, s, 0.5, c, s);
    nrm.push(0, c, s, 0, c, s);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  for (const side of [-1, 1]) {
    const centre = pos.length / 3;
    pos.push(0.5 * side, 0, 0);
    nrm.push(side, 0, 0);
    const b = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(0.5 * side, Math.cos(a), Math.sin(a));
      nrm.push(side, 0, 0);
    }
    for (let i = 0; i < seg; i++) side > 0 ? idx.push(centre, b + i, b + i + 1) : idx.push(centre, b + i + 1, b + i);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx) };
}

/**
 * Bamboo shuttle body: length 1 along x (−0.5 .. 0.5), pointed at both ends,
 * elliptical section (radius 1 across z, 0.6 in y), with an open slot on the
 * +y side through which the thread on the pirn shows. Drawn double-sided.
 */
export const SHUTTLE_SLOT = { t0: 0.24, t1: 0.76, halfAngle: 0.95 } as const;
export function shuttleMesh(nt = 48, na = 24): Mesh {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  const prof = (t: number) => Math.pow(Math.sin(Math.PI * t), 0.75);
  for (let i = 0; i <= nt; i++) {
    const t = i / nt, r = prof(t);
    const dr = (prof(Math.min(1, t + 1e-3)) - prof(Math.max(0, t - 1e-3))) / 2e-3;
    for (let j = 0; j <= na; j++) {
      const a = (j / na) * Math.PI * 2;
      const cz = Math.cos(a), cy = Math.sin(a);
      pos.push(t - 0.5, 0.6 * r * cy, r * cz);
      // Normal of the elliptical lathe, tilted by the profile slope.
      const n: V3 = [-dr * 0.6, cy / 0.6, cz];
      const l = Math.hypot(...n) || 1;
      nrm.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
  for (let i = 0; i < nt; i++)
    for (let j = 0; j < na; j++) {
      const t = (i + 0.5) / nt, a = ((j + 0.5) / na) * Math.PI * 2;
      // Slot: skip the faces on the +y side of the middle part.
      const dTop = Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2)));
      if (t > SHUTTLE_SLOT.t0 && t < SHUTTLE_SLOT.t1 && dTop < SHUTTLE_SLOT.halfAngle) continue;
      const a0 = i * (na + 1) + j, a1 = a0 + 1, b0 = a0 + na + 1, b1 = b0 + 1;
      idx.push(a0, b0, b1, a0, b1, a1);
    }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx) };
}

/** Comb (木梳): a spine across x and teeth pointing down −y. Unit width, height 1 (teeth 0.7), depth 1. */
export function combMesh(teeth = 18): Mesh {
  const parts: [V3, V3][] = [[[0, 0.15, 0], [1, 0.3, 1]]];
  for (let i = 0; i < teeth; i++) {
    const x = -0.48 + (0.96 * (i + 0.5)) / teeth;
    parts.push([[x, -0.35, 0], [0.4 / teeth, 0.7, 0.55]]);
  }
  return mergeBoxes(parts);
}

function mergeBoxes(parts: [V3, V3][]): Mesh {
  const box = boxMesh();
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const [c, s] of parts) {
    const b = pos.length / 3;
    for (let i = 0; i < box.pos.length; i += 3) {
      pos.push(c[0] + box.pos[i] * s[0], c[1] + box.pos[i + 1] * s[1], c[2] + box.pos[i + 2] * s[2]);
      nrm.push(box.nrm[i], box.nrm[i + 1], box.nrm[i + 2]);
    }
    for (const k of box.idx) idx.push(b + k);
  }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint32Array(idx) };
}

// ---------- matrices ----------

/** Column-major model matrix from three (scaled) axes and a position. */
export function frameMatrix(ax: V3, ay: V3, az: V3, p: V3): Float32Array {
  return new Float32Array([...ax, 0, ...ay, 0, ...az, 0, ...p, 1]);
}
const scale = (v: V3, s: number): V3 => [v[0] * s, v[1] * s, v[2] * s];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);

/** A box from point a to point b (its long axis), with cross-section w (along `side`) × h. */
function beamBetween(a: V3, b: V3, w: number, h: number, side: V3): Float32Array {
  const d = sub(b, a), L = len(d);
  const ax = scale(d, 1 / L);
  // az = ax × side, ay = az × ax (orthonormal).
  const cz: V3 = [ax[1] * side[2] - ax[2] * side[1], ax[2] * side[0] - ax[0] * side[2], ax[0] * side[1] - ax[1] * side[0]];
  const nz = scale(cz, 1 / (len(cz) || 1));
  const ny: V3 = [nz[1] * ax[2] - nz[2] * ax[1], nz[2] * ax[0] - nz[0] * ax[2], nz[0] * ax[1] - nz[1] * ax[0]];
  const mid = scale([a[0] + b[0], a[1] + b[1], a[2] + b[2]], 0.5);
  return frameMatrix(scale(ax, L), scale(ny, w), scale(nz, h), mid);
}

// ---------- the procedural loom ----------

/** Walnut, linear RGB (sRGB ≈ #5a3522 / #3a2216). Visual choice. */
export const WALNUT: V3 = [0.1, 0.037, 0.016];
export const WALNUT_DARK: V3 = [0.045, 0.016, 0.008];
export const ROPE: V3 = [0.55, 0.38, 0.06];

// Shared unit meshes: every procedural loom reuses them (no new GPU buffers per cloth size).
let unitBox: Mesh | null = null, unitCyl: Mesh | null = null;
export function proceduralLoom(d: LoomDims): LoomAsset {
  const lay = loomLayout(d);
  const box = (unitBox ??= boxMesh()), cyl = (unitCyl ??= cylinderMesh());
  const parts: LoomPart[] = [];
  const W = d.W;
  const add = (mesh: Mesh, model: Float32Array, material: Material, color: V3, grain: V3) => parts.push({ mesh, model, material, color, grainScale: grain });
  const railW = 0.045 * W, railH = 0.06 * W;
  const beamLen = 2 * lay.railX + railW;

  // Beams across: cloth beam (front, low) and warp beam (back, high).
  for (const [c, r] of [[lay.clothBeam, d.clothBeamR], [lay.warpBeam, d.warpBeamR]] as [V3, number][])
    add(cyl, frameMatrix([beamLen, 0, 0], [0, r, 0], [0, 0, r], c), 'wood', WALNUT, [beamLen, r, r]);
  // Heddle rod over the warps, a little above the shed.
  const heddle = toWorld(d, 0, [0, d.H + 0.3 * d.warpUp, 0.03 * W]);
  add(cyl, frameMatrix([2 * lay.railX, 0, 0], [0, 0.012 * W, 0], [0, 0, 0.012 * W], heddle), 'woodDark', WALNUT_DARK, [2 * lay.railX, 1, 1]);

  // Side rails along the warp, under the beams; legs down to the floor.
  const zRail = -Math.max(d.clothBeamR, d.warpBeamR) - railH / 2;
  for (const sx of [-1, 1]) {
    const x = sx * lay.railX;
    const a = toWorld(d, 0, [x, -0.1 * W, zRail]);
    const b = toWorld(d, 0, [x, d.H + d.warpUp + 0.12 * W, zRail]);
    add(box, beamBetween(a, b, railH, railW, [1, 0, 0]), 'wood', WALNUT, [len(sub(b, a)), railH, railW]);
    for (const p of [a, b]) {
      const top: V3 = [x, p[1], p[2]], bot: V3 = [x, lay.floorY, p[2]];
      add(box, beamBetween(bot, top, railW, railW, [1, 0, 0]), 'wood', WALNUT, [top[1] - bot[1], railW, railW]);
    }
    // Rack uprights: from the rail at the front third up past the bar.
    const foot = toWorld(d, 0, [x, 0.72 * d.H, zRail]);
    const head: V3 = [x, lay.barY + 0.16 * W, lay.barZ];
    add(box, beamBetween([x, foot[1], lay.barZ], head, railW * 0.9, railW * 0.9, [1, 0, 0]), 'wood', WALNUT, [head[1] - foot[1], railW, railW]);
    // Scrolled end blocks of the crest (a plain block stands in for the carving).
    add(box, frameMatrix([railW * 1.6, 0, 0], [0, railW * 1.4, 0], [0, 0, railW * 1.6], [x + sx * railW * 0.4, lay.barY + 0.2 * W, lay.barZ]), 'woodDark', WALNUT_DARK, [1, 1, 1]);
  }
  // Floor stretchers between the legs.
  for (const p of [lay.clothBeam, lay.warpBeam]) {
    const y = lay.floorY + 0.12 * W;
    add(box, frameMatrix([2 * lay.railX, 0, 0], [0, railW, 0], [0, 0, railW], [0, y, p[2]]), 'wood', WALNUT, [2 * lay.railX, railW, railW]);
  }
  // The shuttle rack bar and the crest above it.
  add(box, frameMatrix([2 * lay.barHalf + railW, 0, 0], [0, 0.03 * W, 0], [0, 0, 0.035 * W], [0, lay.barY, lay.barZ]), 'wood', WALNUT, [2 * lay.barHalf, 0.03 * W, 0.035 * W]);
  add(box, frameMatrix([2 * lay.railX + 2 * railW, 0, 0], [0, 0.04 * W, 0], [0, 0, 0.05 * W], [0, lay.barY + 0.16 * W, lay.barZ]), 'wood', WALNUT, [2 * lay.railX, 0.04 * W, 0.05 * W]);
  // Cords from the crest down to the heddle rod (yellow, as in the reference).
  for (const sx of [-0.25, 0.25]) {
    const a: V3 = [sx * W, lay.barY + 0.14 * W, lay.barZ], b: V3 = [sx * W, heddle[1], heddle[2]];
    add(box, beamBetween(a, b, 0.006 * W, 0.006 * W, [1, 0, 0]), 'rope', ROPE, [1, 1, 1]);
  }
  return { parts };
}

// ---------- glTF (binary) ----------

/**
 * Minimal GLB reader for a modelled loom: every mesh primitive (TRIANGLES)
 * with POSITION, optional NORMAL and indices, placed by its node's matrix or
 * TRS (no animation, skins or textures). Material: base colour factor; a
 * material named like "rope" or "cord" gets the rope shading, else wood.
 */
export function parseGlb(buf: ArrayBuffer): LoomAsset {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file');
  let off = 12, json: any = null, bin: DataView | null = null;
  while (off < buf.byteLength) {
    const clen = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const body = new DataView(buf, off + 8, clen);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, clen)));
    else if (type === 0x004e4942) bin = body;
    off += 8 + clen;
  }
  if (!json || !bin) throw new Error('GLB without JSON or BIN chunk');
  const accessor = (i: number): Float32Array | Uint32Array => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const comps = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as Record<string, number>)[a.type];
    const n = a.count * comps, base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const stride = v.byteStride ?? 0;
    const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
    const out = a.componentType === 5126 ? new Float32Array(n) : new Uint32Array(n);
    for (let e = 0; e < a.count; e++)
      for (let c = 0; c < comps; c++) {
        const p = base + e * (stride || comps * size) + c * size;
        out[e * comps + c] = a.componentType === 5126 ? bin!.getFloat32(p, true) : a.componentType === 5125 ? bin!.getUint32(p, true) : a.componentType === 5123 ? bin!.getUint16(p, true) : bin!.getUint8(p);
      }
    return out;
  };
  const parts: LoomPart[] = [];
  const visit = (ni: number, parent: Float32Array) => {
    const node = json.nodes[ni];
    const m = mul4(parent, nodeMatrix(node));
    if (node.mesh !== undefined)
      for (const prim of json.meshes[node.mesh].primitives) {
        if ((prim.mode ?? 4) !== 4) continue;
        const pos = accessor(prim.attributes.POSITION) as Float32Array;
        const idx = prim.indices !== undefined ? Uint32Array.from(accessor(prim.indices)) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
        const nrm = prim.attributes.NORMAL !== undefined ? (accessor(prim.attributes.NORMAL) as Float32Array) : flatNormals(pos, idx);
        const mat = prim.material !== undefined ? json.materials?.[prim.material] : undefined;
        const f = mat?.pbrMetallicRoughness?.baseColorFactor ?? [0.1, 0.037, 0.016, 1];
        const rope = /rope|cord/i.test(mat?.name ?? '');
        parts.push({ mesh: { pos, nrm, idx }, model: m, material: rope ? 'rope' : 'wood', color: [f[0], f[1], f[2]], grainScale: [1, 1, 1] });
      }
    for (const c of node.children ?? []) visit(c, m);
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const roots: number[] = scene?.nodes ?? json.nodes.map((_: unknown, i: number) => i);
  for (const r of roots) visit(r, identity());
  return { parts };
}

/** Scale and centre a parsed loom so its width (x extent) is the procedural loom's. */
export function fitGlbToLoom(a: LoomAsset, d: LoomDims): LoomAsset {
  let lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of a.parts)
    for (let i = 0; i < p.mesh.pos.length; i += 3) {
      const w = xf(p.model, [p.mesh.pos[i], p.mesh.pos[i + 1], p.mesh.pos[i + 2]]);
      lo = lo.map((v, k) => Math.min(v, w[k])) as V3;
      hi = hi.map((v, k) => Math.max(v, w[k])) as V3;
    }
  const lay = loomLayout(d);
  const s = (2 * lay.railX) / Math.max(1e-6, hi[0] - lo[0]);
  const c: V3 = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  const fit = new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -c[0] * s, lay.floorY - c[1] * s, -c[2] * s, 1]);
  return { parts: a.parts.map((p) => ({ ...p, model: mul4(fit, p.model), grainScale: [s, s, s] })) };
}

/** Load a loom: the procedural one, or a GLB fitted to the cloth. */
export async function loadLoom(src: LoomSource, d: LoomDims): Promise<LoomAsset> {
  if (src.kind === 'procedural') return proceduralLoom(d);
  const res = await fetch(src.url);
  if (!res.ok) throw new Error(`loom model: HTTP ${res.status}`);
  return fitGlbToLoom(parseGlb(await res.arrayBuffer()), d);
}

function identity(): Float32Array {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
export function mul4(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function nodeMatrix(n: any): Float32Array {
  if (n.matrix) return new Float32Array(n.matrix);
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return new Float32Array([
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ]);
}
export function xf(m: Float32Array, p: V3): V3 {
  return [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]) as V3;
}
function flatNormals(pos: Float32Array, idx: Uint32Array): Float32Array {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]].map((k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]] as V3);
    const u = sub(b, a), v = sub(c, a);
    const f: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const k of [idx[i], idx[i + 1], idx[i + 2]]) for (let j = 0; j < 3; j++) n[k * 3 + j] += f[j];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}
