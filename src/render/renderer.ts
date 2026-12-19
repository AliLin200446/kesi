import vert from './shaders/fullscreen.vert?raw';
import flatFrag from './shaders/flat.frag?raw';
import { program, texture, uniforms } from './gl';
import type { WeaveState } from '../weave/state';
import type { RGBAImage } from '../weave/resample';
import type { Camera } from '../interact/camera';

export interface ViewOptions {
  showGrid: boolean;
  showSlits: boolean;
  sourceMix: number;
  hoverRow: number;
}

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private u: Record<string, WebGLUniformLocation>;
  private vao: WebGLVertexArrayObject;
  private stateTex: WebGLTexture;
  private paletteTex: WebGLTexture;
  private sourceTex: WebGLTexture;
  private grid: [number, number] = [1, 1];
  private cellAspect = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.prog = program(gl, vert, flatFrag, 'flat');
    this.u = uniforms(gl, this.prog);
    this.vao = gl.createVertexArray()!;
    this.stateTex = texture(gl, gl.NEAREST);
    this.paletteTex = texture(gl, gl.NEAREST);
    this.sourceTex = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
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
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, img.width, img.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength));
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  render(cam: Camera, view: ViewOptions): void {
    const gl = this.gl;
    const { width, height } = this.canvas;
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.stateTex);
    gl.uniform1i(this.u.uState, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.uniform1i(this.u.uPalette, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(this.u.uSource, 2);

    gl.uniform2f(this.u.uGrid, this.grid[0], this.grid[1]);
    gl.uniform1f(this.u.uCellAspect, this.cellAspect);
    gl.uniform2f(this.u.uCenter, cam.cx, cam.cy);
    gl.uniform1f(this.u.uScale, cam.scale);
    gl.uniform2f(this.u.uViewport, width, height);
    gl.uniform1f(this.u.uShowGrid, view.showGrid ? 1 : 0);
    gl.uniform1f(this.u.uShowSlits, view.showSlits ? 1 : 0);
    gl.uniform1f(this.u.uSourceMix, view.sourceMix);
    gl.uniform1i(this.u.uHoverRow, view.hoverRow);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
