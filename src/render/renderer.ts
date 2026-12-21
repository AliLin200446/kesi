import vert from './shaders/cloth.vert?raw';
import clothFrag from './shaders/cloth.frag?raw';
import tailsVert from './shaders/tails.vert?raw';
import tailsFrag from './shaders/tails.frag?raw';
import { TAIL_DEPTH, TAIL_WIDTH } from '../weave/craft-constants';
import { TAIL_FLOATS } from '../weave/tails';
import { program, texture, uniforms } from './gl';
import type { WeaveState } from '../weave/state';
import type { RGBAImage } from '../weave/resample';
import type { Camera } from '../interact/camera';
import { orbitFrame, type Orbit, type Surface } from '../interact/orbit';
import { srgbToLinear } from '../weave/color';
import { loomBasis, type LoomDims } from '../loom/placement';

export interface ViewOptions {
  showGrid: boolean;
  showSlits: boolean;
  sourceMix: number;
  hoverRow: number;
  /** Draw stage: palette index the fill preview shows (hilite value 64), -1 none. */
  fillPreview?: number;
  /** ② guide: dim everything outside the highlighted place (hilite > 0.75). */
  spotlight?: boolean;
}

export interface SilkParams {
  mode: 'silk' | 'flat' | 'draft';
  lightAzimuth: number; // degrees, 0 = from +x (right), 90 = from the top of the cloth
  lightElevation: number; // degrees above the cloth plane
  lightIntensity: number;
  ambient: number;
  sheen: number;
  sheenShift: number;
  exposure: number;
  picksPerRow: number;
  fibers: number;
  relief: number;
  weftFill: number;
  twist: number; // degrees
  dyeJitter: number;
  warpColor: [number, number, number]; // sRGB
  slitWidth: number; // warp pitches
  backlight: number; // 0 front-lit .. 1 held against the light
  backIntensity: number;
}

/** 3D view of the weave stage: orbit camera and the cloth's bend. */
export interface View3D {
  orbit: Orbit;
  surface: Surface;
  /** Tails appear once the weaving step reaches theirs (Infinity: all). */
  stepK?: number;
  showTails?: boolean;
  /** On the loom (Phase 7b): placement, world light, and the scene drawn around the cloth. */
  loom?: LoomView;
}

export interface LoomView {
  dims: LoomDims;
  m: number; // 0 on the loom .. 1 off (then the plain off-loom path is used)
  light: [number, number, number]; // world, towards the light
  lightColor: [number, number, number];
  ambient: number;
  /** Drawn after the clear, before the cloth. */
  background?: () => void;
  /** Drawn after the cloth. */
  after?: () => void;
}

/** Ribbon segments per tail: keep in step with SEG in tails.vert. */
const TAIL_SEG = 16;

/** Mesh resolution (quads per side): enough for a smooth bend. */
const MESH_N = 96;

/** Size of the far-field unit target (2 warps × 2 picks). */
const FAR_SIZE = 128;

/** Fixed texture unit per sampler uniform (see the constructor). */
export const SAMPLER_UNITS: [string, number][] = [
  ['uState', 0], ['uPalette', 1], ['uSource', 2], ['uFarA', 3], ['uFarB', 4], ['uHilite', 5],
  ['uFuzzAll', 6], ['uFuzzRest', 8],
];

/** Unit used for uploads and mipmap generation, never sampled. */
const SCRATCH_UNIT = 7;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation>;
  private vao: WebGLVertexArrayObject;
  private stateTex: WebGLTexture;
  private paletteTex: WebGLTexture;
  private sourceTex: WebGLTexture;
  private hiliteTex: WebGLTexture;
  private farA: WebGLTexture;
  private farB: WebGLTexture;
  private farFbo: WebGLFramebuffer;
  private farDecode: number;
  private fuzzAll: WebGLTexture;
  private fuzzRest: WebGLTexture;
  private tailProg: WebGLProgram;
  private tu: Record<string, WebGLUniformLocation>;
  private tailVao: WebGLVertexArrayObject;
  private tailBuf: WebGLBuffer;
  private tailStepBuf: WebGLBuffer;
  private tailCount = 0;
  private grid: [number, number] = [1, 1];
  private cellAspect = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.prog = program(gl, vert, clothFrag, 'cloth');
    this.u = uniforms(gl, this.prog);
    // Give every sampler its own texture unit up front. Left at the default
    // (unit 0), the usampler uState and the sampler2D uFarA/uFarB collide on
    // the very first draw: GL_INVALID_OPERATION drops the far-field pass, the
    // far-field averages stay black, and the fitted first screen renders dark
    // until something triggers a redraw.
    gl.useProgram(this.prog);
    SAMPLER_UNITS.forEach(([name, unit]) => {
      if (this.u[name]) gl.uniform1i(this.u[name], unit);
    });
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const uv = new Float32Array((MESH_N + 1) * (MESH_N + 1) * 2);
    for (let j = 0, k = 0; j <= MESH_N; j++)
      for (let i = 0; i <= MESH_N; i++) {
        uv[k++] = i / MESH_N;
        uv[k++] = j / MESH_N;
      }
    const idx = new Uint16Array(MESH_N * MESH_N * 6);
    for (let j = 0, k = 0; j < MESH_N; j++)
      for (let i = 0; i < MESH_N; i++) {
        const a = j * (MESH_N + 1) + i, b = a + 1, c = a + MESH_N + 1, d = c + 1;
        idx.set([a, b, d, a, d, c], k); // counter-clockwise seen from +z: the face
        k += 6;
      }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT); // creation binds; keep it off sampled units
    this.stateTex = texture(gl, gl.NEAREST);
    this.paletteTex = texture(gl, gl.NEAREST);
    this.sourceTex = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
    this.hiliteTex = texture(gl, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
    this.fuzzAll = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.generateMipmap(gl.TEXTURE_2D);
    this.fuzzRest = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.generateMipmap(gl.TEXTURE_2D);

    // Tail ribbons: per-instance shape (aA, aB, aC) and appearance step.
    this.tailProg = program(gl, tailsVert, tailsFrag, 'tails');
    this.tu = uniforms(gl, this.tailProg);
    gl.useProgram(this.tailProg);
    if (this.tu.uPalette) gl.uniform1i(this.tu.uPalette, 1);
    this.tailVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.tailVao);
    this.tailBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tailBuf);
    for (let a = 0; a < 3; a++) {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 4, gl.FLOAT, false, TAIL_FLOATS * 4, a * 16);
      gl.vertexAttribDivisor(a, 1);
    }
    this.tailStepBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tailStepBuf);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 4, 0);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
    gl.useProgram(this.prog);

    // Far-field targets: half float when renderable, else RGBA8 with a /4 encoding.
    const halfFloat = !!gl.getExtension('EXT_color_buffer_float');
    this.farDecode = halfFloat ? 1 : 4;
    const mk = () => {
      const t = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
      if (halfFloat) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, FAR_SIZE, FAR_SIZE, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, FAR_SIZE, FAR_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return t;
    };
    this.farA = mk();
    this.farB = mk();
    this.farFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.farFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.farA, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.farB, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`far-field framebuffer incomplete: 0x${status.toString(16)}`);
  }

  uploadState(s: WeaveState, packed: Uint8Array): void {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.stateTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, s.warps, s.rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, packed);

    const pal = new Uint8Array(32 * 4);
    for (let i = 0; i < s.paletteSize; i++) {
      pal.set(s.palette.subarray(i * 3, i * 3 + 3), i * 4);
      pal[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, 32, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, pal);

    this.grid = [s.warps, s.rows];
    this.cellAspect = s.cellAspect;
  }

  /** Highlight mask, one byte per cell (255 selected, 128 hovered, 0 none). */
  uploadHilite(mask: Uint8Array, warps: number, rows: number): void {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.hiliteTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, warps, rows, 0, gl.RED, gl.UNSIGNED_BYTE, mask);
  }

  /** Tail ribbons: TAIL_FLOATS per tail (tailInstances), and each one's appearance step. */
  uploadTails(inst: Float32Array, steps: Float32Array): void {
    const gl = this.gl;
    this.tailCount = inst.length / TAIL_FLOATS;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tailBuf);
    gl.bufferData(gl.ARRAY_BUFFER, inst.length ? inst : new Float32Array(TAIL_FLOATS), gl.STATIC_DRAW);
    this.uploadTailSteps(steps);
  }

  uploadTailSteps(steps: Float32Array): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tailStepBuf);
    gl.bufferData(gl.ARRAY_BUFFER, steps.length ? steps : new Float32Array(1), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** Fuzz layer, RGBA8 per cell (packFuzz): all tails, and those beyond the cap. */
  uploadFuzz(all: Uint8Array, rest: Uint8Array, warps: number, rows: number): void {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
    for (const [t, d] of [[this.fuzzAll, all], [this.fuzzRest, rest]] as const) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, warps, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  uploadSource(img: RGBAImage): void {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, img.width, img.height, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength),
    );
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  private setCommon(silk: SilkParams): void {
    const gl = this.gl;
    const u = this.u;
    const li = silk.lightIntensity;
    gl.uniform3f(u.uLightColor, li, li * 0.97, li * 0.92);
    gl.uniform1f(u.uAmbient, silk.ambient);
    gl.uniform1f(u.uSheen, silk.sheen);
    gl.uniform1f(u.uSheenShift, silk.sheenShift);
    gl.uniform1f(u.uExposure, silk.exposure);
    gl.uniform1f(u.uPicksPerRow, silk.picksPerRow);
    gl.uniform1f(u.uFibers, silk.fibers);
    gl.uniform1f(u.uRelief, silk.relief);
    gl.uniform1f(u.uWeftFill, silk.weftFill);
    gl.uniform1f(u.uTwist, Math.tan((silk.twist * Math.PI) / 180));
    gl.uniform1f(u.uDyeJitter, silk.dyeJitter);
    gl.uniform3f(u.uWarpColor, ...(silk.warpColor.map(srgbToLinear) as [number, number, number]));
    gl.uniform1f(u.uSlitWidth, silk.slitWidth);
    gl.uniform1f(u.uBacklight, silk.backlight);
    const bi = silk.backIntensity;
    gl.uniform3f(u.uBackColor, bi, bi * 0.93, bi * 0.8);
    gl.uniform1i(u.uMode, silk.mode === 'silk' ? 1 : silk.mode === 'draft' ? 2 : 0);
    gl.uniform1f(u.uCellAspect, this.cellAspect);
    gl.uniform1f(u.uFarDecode, this.farDecode);
  }

  render(cam: Camera, view: ViewOptions, silk: SilkParams, v3?: View3D, clear: [number, number, number] = [0.0155, 0.0155, 0.018]): void {
    const gl = this.gl;
    const u = this.u;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    this.setCommon(silk);
    const { width, height } = this.canvas;

    // Light is set relative to the viewer (azimuth / elevation in the view),
    // as in the 2D stages, so turning the cloth over keeps it lit from the
    // front; the backlight toggle puts the light behind.
    const az = (silk.lightAzimuth * Math.PI) / 180;
    const el = (silk.lightElevation * Math.PI) / 180;
    const Lc: [number, number, number] = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
    const W = this.grid[0], H = this.grid[1] * this.cellAspect;
    let viewProj: Float32Array, Lw: number[], farV: number[], eye: number[];
    const loom = v3?.loom && v3.loom.m < 1 ? v3.loom : undefined;
    gl.uniform1i(u.uLoomOn, loom ? 1 : 0);
    gl.uniform1i(u.uHideUnbeaten, loom && loom.m < 0.5 ? 1 : 0);
    if (v3 && loom) {
      // On the loom: the light is fixed in the room; shade in the cloth's frame.
      const fr = orbitFrame(v3.orbit, width / height);
      viewProj = fr.viewProj;
      eye = fr.eye;
      // As the cloth comes off, the room light hands over to the off-loom
      // light (viewer-relative), so nothing jumps when the loom path ends.
      const k = loom.m * loom.m;
      const Lo = [0, 1, 2].map((i) => fr.right[i] * Lc[0] + fr.up[i] * Lc[1] + fr.back[i] * Lc[2]);
      const Lm = [0, 1, 2].map((i) => loom.light[i] + (Lo[i] - loom.light[i]) * k);
      const ln = Math.hypot(Lm[0], Lm[1], Lm[2]) || 1;
      Lw = Lm.map((x) => x / ln);
      const B = loomBasis(loom.dims, loom.m);
      gl.uniform3f(u.uBX, ...B.X);
      gl.uniform3f(u.uBY, ...B.Y);
      gl.uniform3f(u.uBZ, ...B.Z);
      gl.uniform3f(u.uBO, ...B.O);
      gl.uniform1f(u.uWrapLen, loom.dims.wrapLen * (1 - loom.m));
      gl.uniform1f(u.uBeamR, loom.dims.clothBeamR);
      const loc = (v: number[]) => [B.X, B.Y, B.Z].map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]);
      const lv = loc(fr.back);
      const side = lv[2] >= 0 ? 1 : -1;
      farV = [lv[0], lv[1], Math.max(0.05, lv[2] * side)];
      const ll = loc(Lw);
      gl.uniform3f(u.uFarL, ll[0], ll[1], ll[2] * side);
      const li = silk.lightIntensity, offC = [li, li * 0.97, li * 0.92];
      gl.uniform3f(u.uLightColor, ...(loom.lightColor.map((c, i) => c + (offC[i] - c) * k) as [number, number, number]));
      gl.uniform1f(u.uAmbient, loom.ambient + (silk.ambient - loom.ambient) * k);
      gl.uniform1f(u.uBend, 0);
      gl.uniform1f(u.uWave, 0);
      gl.uniform1i(u.uOrtho, 0);
    } else if (v3) {
      const fr = orbitFrame(v3.orbit, width / height);
      viewProj = fr.viewProj;
      Lw = [0, 1, 2].map((i) => fr.right[i] * Lc[0] + fr.up[i] * Lc[1] + fr.back[i] * Lc[2]);
      eye = fr.eye;
      const side = fr.back[2] >= 0 ? 1 : -1;
      farV = [fr.back[0], fr.back[1], Math.max(0.05, fr.back[2] * side)];
      gl.uniform3f(u.uFarL, Lw[0], Lw[1], Lw[2] * side);
      gl.uniform1f(u.uBend, v3.surface.bend);
      gl.uniform1f(u.uWave, v3.surface.wave);
      gl.uniform1i(u.uOrtho, 0);
    } else {
      // 2D: orthographic, same mapping as the 2D camera (centre, px per warp).
      const sx = (2 * cam.scale) / width, sy = (2 * cam.scale) / height;
      viewProj = new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, -1e-3, 0, sx * (W / 2 - cam.cx), sy * (H / 2 - cam.cy), 0, 1]);
      Lw = Lc;
      eye = [0, 0, 1e6];
      farV = [0, 0, 1];
      gl.uniform3f(u.uFarL, Lc[0], Lc[1], Lc[2]);
      gl.uniform1f(u.uBend, 0);
      gl.uniform1f(u.uWave, 0);
      gl.uniform1i(u.uOrtho, 1);
    }
    const fl = Math.hypot(farV[0], farV[1], farV[2]);
    gl.uniform3f(u.uFarV, farV[0] / fl, farV[1] / fl, farV[2] / fl);
    gl.uniform3f(u.uLightDir, Lw[0], Lw[1], Lw[2]);
    gl.uniform3f(u.uCamPos, eye[0], eye[1], eye[2]);
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform2f(u.uGrid, this.grid[0], this.grid[1]);

    // Bind every sampler's texture before ANY draw. Uploads and texture
    // creation leave arbitrary textures on whatever unit was active, and a
    // float texture on uState's unit (or a uint one on a sampler2D's unit) is
    // GL_INVALID_OPERATION, which silently drops the draw.
    const texOf: Record<string, WebGLTexture | null> = {
      uState: this.stateTex, uPalette: this.paletteTex, uSource: this.sourceTex, uHilite: this.hiliteTex,
      uFuzzAll: this.fuzzAll, uFuzzRest: this.fuzzRest,
      // Pass 1 writes the far textures, so they must not be bound while it runs.
      uFarA: null, uFarB: null,
    };
    const bindAll = () => {
      for (const [name, unit] of SAMPLER_UNITS) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texOf[name]);
      }
    };
    bindAll();

    // Pass 1: far-field response of one periodic unit, then mip-average it.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.farFbo);
    gl.viewport(0, 0, FAR_SIZE, FAR_SIZE);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1i(u.uPass, 1);
    gl.uniform2f(u.uViewport, FAR_SIZE, FAR_SIZE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0 + SCRATCH_UNIT);
    for (const t of [this.farA, this.farB]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);

    // Pass 0: the cloth mesh.
    gl.viewport(0, 0, width, height);
    gl.clearColor(clear[0], clear[1], clear[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (v3?.loom?.background) {
      v3.loom.background();
      gl.useProgram(this.prog);
      gl.bindVertexArray(this.vao);
    }
    gl.enable(gl.DEPTH_TEST);
    texOf.uFarA = this.farA;
    texOf.uFarB = this.farB;
    bindAll();

    gl.uniform1i(u.uPass, 0);
    gl.uniform1f(u.uFarLod, Math.log2(FAR_SIZE));
    gl.uniform2f(u.uViewport, width, height);
    gl.uniform1f(u.uShowGrid, view.showGrid ? 1 : 0);
    gl.uniform1f(u.uShowSlits, view.showSlits ? 1 : 0);
    gl.uniform1f(u.uSourceMix, view.sourceMix);
    gl.uniform1i(u.uHoverRow, view.hoverRow);
    gl.uniform1i(u.uFillIdx, view.fillPreview ?? -1);
    gl.uniform1i(u.uSpot, view.spotlight ? 1 : 0);
    const tails = !!v3 && !loom && v3.showTails !== false && this.tailCount > 0;
    gl.uniform1f(u.uTailWidth, TAIL_WIDTH);
    gl.uniform1f(u.uTailsDrawn, tails ? 1 : 0);
    gl.uniform1f(u.uFuzzOn, !!v3 && v3.showTails !== false ? 1 : 0);
    gl.uniform1f(u.uPxScale, v3 ? height / (2 * Math.tan(v3.orbit.fov / 2)) : 1);
    // Both faces: on the loom the back can show past the cloth beam.
    gl.drawElements(gl.TRIANGLES, MESH_N * MESH_N * 6, gl.UNSIGNED_SHORT, 0);
    if (v3?.loom?.after) {
      gl.bindVertexArray(null);
      v3.loom.after();
    }

    // Tail ribbons behind the cloth: depth-tested against it, blended.
    if (tails && v3) {
      const t = this.tu;
      gl.useProgram(this.tailProg);
      gl.bindVertexArray(this.tailVao);
      gl.uniformMatrix4fv(t.uViewProj, false, viewProj);
      gl.uniform2f(t.uGrid, this.grid[0], this.grid[1]);
      gl.uniform1f(t.uCellAspect, this.cellAspect);
      gl.uniform1f(t.uBend, v3.surface.bend);
      gl.uniform1f(t.uWave, v3.surface.wave);
      gl.uniform3f(t.uCamPos, eye[0], eye[1], eye[2]);
      gl.uniform1f(t.uPxScale, height / (2 * Math.tan(v3.orbit.fov / 2)));
      const k = v3.stepK ?? Infinity;
      gl.uniform1f(t.uStepK, Number.isFinite(k) ? k : 1e30);
      gl.uniform1f(t.uDepth, TAIL_DEPTH);
      gl.uniform3f(t.uLightDir, Lw[0], Lw[1], Lw[2]);
      const li = silk.lightIntensity;
      gl.uniform3f(t.uLightColor, li, li * 0.97, li * 0.92);
      gl.uniform1f(t.uAmbient, silk.ambient);
      gl.uniform1f(t.uSheen, silk.sheen);
      gl.uniform1f(t.uBacklight, silk.backlight);
      const bi = silk.backIntensity;
      gl.uniform3f(t.uBackColor, bi, bi * 0.93, bi * 0.8);
      gl.uniform1f(t.uExposure, silk.exposure);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (TAIL_SEG + 1) * 2, this.tailCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    }
    gl.disable(gl.DEPTH_TEST);
  }
}
