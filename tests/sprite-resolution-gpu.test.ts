import { expect, it } from 'vitest';
import { SPRITE_VS, SPRITE_FS } from '../src/engine/render/shaders';
import { resolveSpriteResolution, spriteResolutionSampleBounds, type SpriteResolutionIndex } from '../src/engine/render/sprite-resolution';
const { chromium } = await import('playwright');
const { platform } = await import('node:' + 'process');
const { Buffer } = await import('node:' + 'buffer');
const { downsampleAtlas, guardAtlasCells } = await import('../scripts/' + 'pack-sprite-resolution.mjs');

it('WebGL sampling clamps fractional cells without changing source UVs or erasing narrow tips', async () => {
  // Real tight-prop geometry: 17px wide, 33px row pitch, eight rows. A quarter
  // variant has 4x66 texels and the first cell ends at fractional texel 8.25.
  // Both cells have the authored two-source-pixel alpha gutter. A simple
  // half-texel inset still samples a texel containing the next green pose.
  const source = { width: 17, height: 264, rgba: Buffer.alloc(17 * 264 * 4) };
  for (let row = 0; row < 8; row++) for (let y = 2; y < 31; y++) for (let x = 2; x < 15; x++) {
    const at = ((row * 33 + y) * source.width + x) * 4;
    source.rgba[at + (row === 0 ? 0 : 1)] = 255; source.rgba[at + 3] = 255;
  }
  // An alpha=1 tip must survive the packer even when it lands on an unsafe
  // perimeter texel. The source data and the guard audit never mutate it.
  source.rgba.set([255, 0, 0, 1], (2 * 17 + 1) * 4);
  const output = downsampleAtlas(source, .25), snapshot = Buffer.from(output.rgba);
  const guard = guardAtlasCells(output, 17, 264, Array.from({ length: 8 }, (_, row) => [0, row * 33, 17, 33]));
  expect(output.rgba.equals(snapshot)).toBe(true); expect(guard.unsafePixels).toBeGreaterThan(0);
  const hash = 'a'.repeat(64), index = { version: 1, manifestSha256: hash, generatorSha256: hash, pngCodecSha256: hash, indexSha256: hash,
    images: { 'prop.png': { width: 17, height: 264, sha256: hash, layoutSha256: hash, variants: {
      lowest: { image: 'resolution/lowest/prop.png', width: 4, height: 66, sha256: hash, scale: .25, scaleX: 4 / 17, scaleY: .25, baseLevelOnly: true, guard },
      low: { image: 'resolution/low/prop.png', width: 9, height: 132, sha256: hash, scale: .5, scaleX: 9 / 17, scaleY: .5, baseLevelOnly: true,
        guard: { texels: 1, clearedPixels: 0, removedAlpha: 0, unsafePixels: 0, unsafeAlpha: 0, linearSafe: true } },
    } } } } as SpriteResolutionIndex;
  const bounds = spriteResolutionSampleBounds([0, 0, 17, 33], resolveSpriteResolution(index, 'prop.png', 'lowest'));
  expect(bounds).toEqual([.5 / 4, .5 / 66, 3.5 / 4, 7.5 / 66]);
  const browser = await chromium.launch({ channel: platform === 'win32' ? 'msedge' : undefined, headless: true,
    args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage();
    const result = await page.evaluate(({ vs, fs, bytes, width, height }) => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
      const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, preserveDrawingBuffer: true });
      if (!gl) throw Error('WebGL2 unavailable');
      function shader(type: number, source: string) {
        const shader = gl!.createShader(type)!; gl!.shaderSource(shader, source); gl!.compileShader(shader);
        if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) throw Error(gl!.getShaderInfoLog(shader) ?? 'Shader compile failed');
        return shader;
      }
      const texture = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(bytes));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const secondaryTexture = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, secondaryTexture);
      // At four texels per screen pixel the blue mip, not red base, should be sampled.
      for (let mip = 0; mip <= 2; mip++) {
        const mw = 512 >> mip, mh = 64 >> mip;
        const level = new Uint8Array(mw * mh * 4);
        for (let pos = 0; pos < level.length; pos += 4) { level[pos + mip] = 255; level[pos + 3] = 255; }
        gl.texImage2D(gl.TEXTURE_2D, mip, gl.RGBA, mw, mh, 0, gl.RGBA, gl.UNSIGNED_BYTE, level);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.activeTexture(gl.TEXTURE0);
      const buffer = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, 0, .5, 0, .5, 1, -.5, 0, .5, 1, -.5, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.vertexAttrib4f(1, 0, 0, 0, 2); gl.vertexAttrib4f(2, 0, 0, 1, 33 / 264); // original source UVs
      gl.vertexAttrib4f(3, 1, 1, 1, 1); gl.vertexAttrib4f(4, 2, 0, .5, 1); gl.vertexAttrib4f(5, .5, 0, 0, 0);
      const vertex = shader(gl.VERTEX_SHADER, vs);
      function draw(fragment: string) {
        const fragmentShader = shader(gl!.FRAGMENT_SHADER, fragment), program = gl!.createProgram()!;
        gl!.attachShader(program, vertex); gl!.attachShader(program, fragmentShader); gl!.linkProgram(program);
        if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) throw Error(gl!.getProgramInfoLog(program) ?? 'Shader link failed');
        gl!.useProgram(program); gl!.uniformMatrix4fv(gl!.getUniformLocation(program, 'uViewProj'), false,
          new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
        gl!.uniform3f(gl!.getUniformLocation(program, 'uCamRight'), 1, 0, 0); gl!.uniform3f(gl!.getUniformLocation(program, 'uCamFwd'), 0, 0, 1);
        gl!.uniform1i(gl!.getUniformLocation(program, 'uTex'), 0);
        gl!.uniform1i(gl!.getUniformLocation(program, 'uTex1'), 1);
        gl!.clearColor(0, 0, 0, 0); gl!.clear(gl!.COLOR_BUFFER_BIT); gl!.drawArrays(gl!.TRIANGLES, 0, 6);
        const pixels = new Uint8Array(128 * 128 * 4); gl!.readPixels(0, 0, 128, 128, gl!.RGBA, gl!.UNSIGNED_BYTE, pixels);
        let green = 0, red = 0, blue = 0, opaque = 0;
        for (let p = 0; p < pixels.length; p += 4) if (pixels[p + 3]) {
          opaque++; green = Math.max(green, pixels[p + 1]); red = Math.max(red, pixels[p]); blue = Math.max(blue, pixels[p + 2]);
        }
        gl!.deleteProgram(program); gl!.deleteShader(fragmentShader); return { green, red, blue, opaque };
      }
      const control = draw(`#version 300 es
precision highp float; in vec2 vUV; out vec4 outColor; uniform sampler2D uTex;
void main(){vec4 c=texture(uTex,vUV);if(c.a<.42)discard;outColor=vec4(c.rgb,1.);}`);
      const production = draw(fs);
      gl.vertexAttrib4f(3, 1, 1, 1, .5);
      const faded = draw(fs);
      gl.vertexAttrib4f(3, 1, 1, 1, 1);
      gl.vertexAttrib4f(5, .5, 0, 1, 0);
      const secondary = draw(fs), error = gl.getError();
      gl.deleteShader(vertex); gl.deleteBuffer(buffer); gl.deleteTexture(texture); gl.deleteTexture(secondaryTexture);
      return { control, production, faded, secondary, error };
    }, { vs: SPRITE_VS, fs: SPRITE_FS, bytes: [...output.rgba], width: output.width, height: output.height });
    expect(result.error).toBe(0); expect(result.control.green).toBeGreaterThan(0);
    expect(result.production.opaque).toBeGreaterThan(0); expect(result.production.red).toBeGreaterThan(200);
    expect(result.production.green, 'the adjacent green pose must never leak into this red cell').toBe(0);
    expect(result.faded.opaque).toBeGreaterThan(0);
    expect(result.faded.opaque).toBeLessThan(result.production.opaque);
    expect(result.secondary.blue).toBeGreaterThan(200);
    expect(result.secondary.red).toBe(0);
  } finally { await browser.close(); }
}, 120000);
