import vert from './shaders/fullscreen.vert?raw';
import clothFrag from './shaders/cloth.frag?raw';
import { program, texture, uniforms } from './gl';
import type { WeaveState } from '../weave/state';
import type { RGBAImage } from '../weave/resample';
import type { Camera } from '../interact/camera';
import { srgbToLinear } from '../weave/color';

export interface ViewOptions {
  showGrid: boolean;
  showSlits: boolean;
  sourceMix: number;
  hoverRow: number;
}

export interface SilkParams {
  mode: 'silk' | 'flat';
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
  flipTheta: number; // radians: 0 face, PI back
}

/** Size of the far-field unit target (2 warps × 2 picks). */
const FAR_SIZE = 128;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation>;
  private vao: WebGLVertexArrayObject;
  private stateTex: WebGLTexture;
  private paletteTex: WebGLTexture;
  private sourceTex: WebGLTexture;
  private farA: WebGLTexture;
  private farB: WebGLTexture;
  private farFbo: WebGLFramebuffer;
  private farDecode: number;
  private grid: [number, number] = [1, 1];
  private cellAspect = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.prog = program(gl, vert, clothFrag, 'cloth');
    this.u = uniforms(gl, this.prog);
    this.vao = gl.createVertexArray()!;
    this.stateTex = texture(gl, gl.NEAREST);
    this.paletteTex = texture(gl, gl.NEAREST);
    this.sourceTex = texture(gl, gl.LINEAR_MIPMAP_LINEAR);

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

  uploadSource(img: RGBAImage): void {
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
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
    const az = (silk.lightAzimuth * Math.PI) / 180;
    const el = (silk.lightElevation * Math.PI) / 180;
    gl.uniform3f(u.uLightDir, Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el));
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
    gl.uniform1f(u.uFlipTheta, silk.flipTheta);
    gl.uniform1i(u.uMode, silk.mode === 'silk' ? 1 : 0);
    gl.uniform1f(u.uCellAspect, this.cellAspect);
    gl.uniform1f(u.uFarDecode, this.farDecode);
  }

  render(cam: Camera, view: ViewOptions, silk: SilkParams): void {
    const gl = this.gl;
    const u = this.u;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    this.setCommon(silk);

    // Pass 1: far-field response of one periodic unit, then mip-average it.
    // Unbind the far textures first so they are not sampled while written.
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.farFbo);
    gl.viewport(0, 0, FAR_SIZE, FAR_SIZE);
    gl.uniform1i(u.uPass, 1);
    gl.uniform2f(u.uViewport, FAR_SIZE, FAR_SIZE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const t of [this.farA, this.farB]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    // Pass 0: the screen.
    const { width, height } = this.canvas;
    gl.viewport(0, 0, width, height);
    const bind = (unit: number, tex: WebGLTexture, name: string) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u[name], unit);
    };
    bind(0, this.stateTex, 'uState');
    bind(1, this.paletteTex, 'uPalette');
    bind(2, this.sourceTex, 'uSource');
    bind(3, this.farA, 'uFarA');
    bind(4, this.farB, 'uFarB');

    gl.uniform1i(u.uPass, 0);
    gl.uniform1f(u.uFarLod, Math.log2(FAR_SIZE));
    gl.uniform2f(u.uGrid, this.grid[0], this.grid[1]);
    gl.uniform2f(u.uCenter, cam.cx, cam.cy);
    gl.uniform1f(u.uScale, cam.scale);
    gl.uniform2f(u.uViewport, width, height);
    gl.uniform1f(u.uShowGrid, view.showGrid ? 1 : 0);
    gl.uniform1f(u.uShowSlits, view.showSlits ? 1 : 0);
    gl.uniform1f(u.uSourceMix, view.sourceMix);
    gl.uniform1i(u.uHoverRow, view.hoverRow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
