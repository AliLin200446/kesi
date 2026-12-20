/**
 * Draws the loom scene around the cloth (Phase 7b, B2): background, loom
 * parts, shuttles, the comb, the warps and the weft behind a shuttle. The
 * cloth itself is drawn by Renderer (cloth.vert places it on the loom).
 * Shares the WebGL context; called from Renderer.render's hooks.
 */
import { program, uniforms } from './gl';
import { TONE } from './loom-glsl';
import bgFrag from './shaders/bg.frag?raw';
import fullVert from './shaders/fullscreen.vert?raw';
import meshFrag from './shaders/mesh.frag?raw';
import meshVert from './shaders/mesh.vert?raw';
import warpFrag from './shaders/warp.frag?raw';
import warpVert from './shaders/warp.vert?raw';
import type { LoomAsset, Material, Mesh } from '../loom/geometry';
import { loomBasis, type LoomDims, type V3 } from '../loom/placement';

const WARP_SEG = 48; // keep in step with SEG in warp.vert
/** Raw silk warp half width, warp pitches (the cloth shader's WARP_R). */
const WARP_HALF = 0.3;
/** Weft half width behind a shuttle: one fine weft (visual). */
const WEFT_HALF = 0.14;

interface GpuMesh { vao: WebGLVertexArrayObject; count: number; bufs: WebGLBuffer[] }

export interface MeshDraw {
  mesh: Mesh;
  model: Float32Array;
  mat: number; // 0 wood, 1 dark wood, 2 rope, 3 bamboo, 4 thread
  color: V3;
  grain: V3;
  alpha?: number;
}

export interface LoomSceneFrame {
  viewProj: Float32Array;
  eye: V3;
  pxScale: number; // px per world unit at distance 1
  yaw: number;
  pitch: number;
  dims: LoomDims;
  /** View blend: 0 on the loom .. 1 off. */
  m: number;
  light: V3;
  lightColor: V3;
  ambient: number;
  exposure: number;
  warpColor: V3; // linear
  parity: number;
  open: number;
  /** Extra draws: shuttles, pirns, the comb (world placed). */
  draws: MeshDraw[];
  /** Weft lengths behind shuttles: loom-local endpoints, linear colour. */
  wefts: { a: V3; b: V3; color: V3 }[];
  clear: V3; // sRGB of the plain background
  /** 0..1: the light behind the loom (a bright window seen through the warps). */
  backlight: number;
}

const MAT: Record<Material, number> = { wood: 0, woodDark: 1, rope: 2 };

export class LoomRenderer {
  private meshProg: WebGLProgram;
  private mu: Record<string, WebGLUniformLocation>;
  private warpProg: WebGLProgram;
  private wu: Record<string, WebGLUniformLocation>;
  private bgProg: WebGLProgram;
  private bu: Record<string, WebGLUniformLocation>;
  private warpVao: WebGLVertexArrayObject;
  private warpBuf: WebGLBuffer;
  private warpCount = 0;
  private meshes = new Map<Mesh, GpuMesh>();
  private asset: LoomAsset | null = null;

  constructor(private gl: WebGL2RenderingContext) {
    const tone = (s: string) => s.replace('//TONE', TONE);
    this.meshProg = program(gl, meshVert, tone(meshFrag), 'mesh');
    this.mu = uniforms(gl, this.meshProg);
    this.warpProg = program(gl, warpVert, tone(warpFrag), 'warp');
    this.wu = uniforms(gl, this.warpProg);
    this.bgProg = program(gl, fullVert, tone(bgFrag), 'bg');
    this.bu = uniforms(gl, this.bgProg);
    this.warpVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.warpVao);
    this.warpBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.warpBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
  }

  setAsset(a: LoomAsset): void {
    // Free the buffers of meshes the old asset used and the new one does not.
    const keep = new Set(a.parts.map((p) => p.mesh));
    for (const p of this.asset?.parts ?? []) {
      const g = this.meshes.get(p.mesh);
      if (g && !keep.has(p.mesh)) {
        for (const b of g.bufs) this.gl.deleteBuffer(b);
        this.gl.deleteVertexArray(g.vao);
        this.meshes.delete(p.mesh);
      }
    }
    this.asset = a;
  }

  /** Per warp: fell in rows (beaten height); laid out as (x, fell y, ±1) in loom-local units. */
  uploadWarps(d: LoomDims, fellRows: Float32Array): void {
    const gl = this.gl;
    const n = fellRows.length;
    const data = new Float32Array(n * 3);
    for (let w = 0; w < n; w++) {
      data[w * 3] = w + 0.5 - d.W / 2;
      data[w * 3 + 1] = fellRows[w] * d.cellAspect;
      data[w * 3 + 2] = w % 2 === 0 ? 1 : -1;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.warpBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    this.warpCount = n;
  }

  private gpu(mesh: Mesh): GpuMesh {
    let g = this.meshes.get(mesh);
    if (g) return g;
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const bufs: WebGLBuffer[] = [];
    for (const [loc, data] of [[0, mesh.pos], [1, mesh.nrm]] as [number, Float32Array][]) {
      const b = gl.createBuffer()!;
      bufs.push(b);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    }
    const ib = gl.createBuffer()!;
    bufs.push(ib);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    g = { vao, count: mesh.idx.length, bufs };
    this.meshes.set(mesh, g);
    return g;
  }

  /** Before the cloth: the background (fades to the plain clear colour off the loom). */
  background(f: LoomSceneFrame, width: number, height: number): void {
    const gl = this.gl, u = this.bu;
    gl.useProgram(this.bgProg);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform2f(u.uViewport, width, height);
    gl.uniform1f(u.uYaw, f.yaw);
    gl.uniform1f(u.uPitch, f.pitch);
    gl.uniform1f(u.uExposure, f.exposure);
    gl.uniform1f(u.uFade, 1 - f.m);
    gl.uniform1f(u.uBack, f.backlight);
    gl.uniform3f(u.uClear, ...f.clear);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
  }

  /** After the cloth: loom parts, shuttles and comb, then the threads (blended). */
  scene(f: LoomSceneFrame): void {
    const gl = this.gl;
    const fade = 1 - f.m;
    if (fade <= 0.001) return;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    // Meshes. The loom slides down and away as the cloth comes off it.
    const u = this.mu;
    gl.useProgram(this.meshProg);
    gl.uniformMatrix4fv(u.uViewProj, false, f.viewProj);
    gl.uniform3f(u.uLightDir, ...f.light);
    gl.uniform3f(u.uLightColor, ...f.lightColor);
    gl.uniform3f(u.uCamPos, ...f.eye);
    gl.uniform1f(u.uAmbient, f.ambient);
    gl.uniform1f(u.uExposure, f.exposure);
    const away: V3 = [0, -f.m * 0.9 * f.dims.W, -f.m * 0.4 * f.dims.W];
    const draw = (d: MeshDraw, shift: V3) => {
      const g = this.gpu(d.mesh);
      const m = d.model.slice();
      m[12] += shift[0];
      m[13] += shift[1];
      m[14] += shift[2];
      gl.uniformMatrix4fv(u.uModel, false, m);
      gl.uniformMatrix3fv(u.uNormalMat, false, normalMatrix(m));
      gl.uniform3f(u.uGrainScale, ...d.grain);
      gl.uniform3f(u.uColor, ...d.color);
      gl.uniform3f(u.uAxis, m[0], m[1], m[2]);
      gl.uniform1i(u.uMat, d.mat);
      gl.uniform1f(u.uAlpha, (d.alpha ?? 1) * fade);
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    };
    if (this.asset) for (const p of this.asset.parts) draw({ mesh: p.mesh, model: p.model, mat: MAT[p.material], color: p.color, grain: p.grainScale }, away);
    for (const d of f.draws) draw(d, away);

    // Threads: warps from their fells to the warp beam, then the wefts.
    const w = this.wu;
    const B = loomBasis(f.dims, f.m);
    gl.useProgram(this.warpProg);
    gl.uniformMatrix4fv(w.uViewProj, false, f.viewProj);
    gl.uniform3f(w.uBX, ...B.X);
    gl.uniform3f(w.uBY, ...B.Y);
    gl.uniform3f(w.uBZ, ...B.Z);
    gl.uniform3f(w.uBO, ...B.O);
    gl.uniform3f(w.uCamPos, ...f.eye);
    gl.uniform1f(w.uYTop, f.dims.H + f.dims.warpUp);
    gl.uniform1f(w.uShedMax, f.dims.shedMax);
    gl.uniform1f(w.uShedAt, f.dims.shedAt);
    gl.uniform1f(w.uOpen, f.open);
    gl.uniform1f(w.uParity, f.parity);
    gl.uniform1f(w.uPxScale, f.pxScale);
    gl.uniform3f(w.uLightDir, ...f.light);
    gl.uniform3f(w.uLightColor, ...f.lightColor);
    gl.uniform1f(w.uAmbient, f.ambient);
    gl.uniform1f(w.uExposure, f.exposure);
    gl.depthMask(false);
    gl.bindVertexArray(this.warpVao);
    if (this.warpCount) {
      gl.uniform1i(w.uStraight, 0);
      gl.uniform1f(w.uHalfW, WARP_HALF);
      gl.uniform3f(w.uColor, ...f.warpColor);
      gl.uniform1f(w.uAlpha, 0.85 * fade);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (WARP_SEG + 1) * 2, this.warpCount);
    }
    gl.uniform1i(w.uStraight, 1);
    gl.uniform1f(w.uHalfW, WEFT_HALF);
    gl.uniform1f(w.uAlpha, 0.95 * fade);
    for (const wf of f.wefts) {
      gl.uniform3f(w.uA, ...wf.a);
      gl.uniform3f(w.uB, ...wf.b);
      gl.uniform3f(w.uColor, ...wf.color);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (WARP_SEG + 1) * 2, 1);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}

/** Inverse-transpose of the upper 3×3 of a column-major 4×4 (normals under non-uniform scale). */
export function normalMatrix(m: Float32Array): Float32Array {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C || 1;
  // inverse = adj / det; inverse-transpose = cofactor / det (column-major).
  return new Float32Array([
    A / det, B / det, C / det,
    -(b * i - c * h) / det, (a * i - c * g) / det, -(a * h - b * g) / det,
    (b * f - c * e) / det, -(a * f - c * d) / det, (a * e - b * d) / det,
  ]);
}
