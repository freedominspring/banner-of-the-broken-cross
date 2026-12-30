import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpriteLibrary, frameUV, type SpriteManifest, type SpritePoseOptions } from '../src/engine/render/sprites';
import { DIRS } from '../src/engine/render/direction';
import { spriteResolutionIndexPayload, type SpriteResolutionIndex } from '../src/engine/render/sprite-resolution';
const { createHash, webcrypto } = await import('node:' + 'crypto');
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
afterEach(() => vi.unstubAllGlobals());
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(r => { resolve = r; });
  return { promise, resolve };
}
function fixture() {
  const anchor = { x: .75, y: .4, rotation: .2 }, anchors = { weapon: Array.from({ length: 8 }, () => Array.from({ length: 3 }, () => anchor)) };
  const manifest: SpriteManifest = { characters: { hero: { frameWidth: 32, frameHeight: 32, unarmed: true,
    strideLength: 2, footContacts: [0, .5], equipmentSlots: { weapon: anchor }, equipmentLayers: [{ id: 'blade', slot: 'weapon', showWhenUnarmed: true }],
    animations: { idle: { image: 'body.png', recolorMask: 'mask.png', frames: 3, fps: 6, anchors },
      run: { image: 'body.png', recolorMask: 'mask.png', frames: 3, fps: 12, anchors } },
  } }, attachments: { blade: { frameWidth: 8, frameHeight: 16, jointLayer: true, grip: { x: .5, y: .5 },
    animations: { idle: { image: 'blade.png', frames: 1 } }, animationAliases: { run: 'idle' } } } };
  const manifestText = JSON.stringify(manifest), dimensions = { 'body.png': [96, 256], 'mask.png': [96, 256], 'blade.png': [8, 128] };
  const index = { version: 1, manifestSha256: sha(manifestText), generatorSha256: 'a'.repeat(64), pngCodecSha256: 'b'.repeat(64),
    indexSha256: '', images: Object.fromEntries(Object.entries(dimensions).map(([image, [width, height]]) => [image, {
      width, height, sha256: 'c'.repeat(64), layoutSha256: 'd'.repeat(64),
      variants: Object.fromEntries((['lowest', 'low'] as const).map(level => {
        const scale = level === 'lowest' ? .25 : .5, w = Math.round(width * scale), h = Math.round(height * scale);
        return [level, { image: `resolution/${level}/${image}`, width: w, height: h, scale, scaleX: w / width, scaleY: h / height,
          sha256: 'e'.repeat(64), baseLevelOnly: true,
          guard: { texels: 1, clearedPixels: 0, removedAlpha: 0, unsafePixels: 0, unsafeAlpha: 0, linearSafe: true } }];
      })),
    }])) } as SpriteResolutionIndex;
  const rehash = () => { index.indexSha256 = sha(spriteResolutionIndexPayload(index)); }; rehash();
  let indexStatus = 200, decodeHook = async (_image: MockImage) => {};
  const requested: MockImage[] = [], canvases: any[] = [];
  class MockImage {
    private value = ''; private cancel?: (e: Error) => void;
    naturalWidth = 0; naturalHeight = 0;
    get width() { return this.naturalWidth; } get height() { return this.naturalHeight; }
    get src() { return this.value; }
    set src(value: string) {
      this.value = value;
      if (!value) { this.cancel?.(Error('decode cancelled')); return; }
      const name = value.split('/').at(-1)! as keyof typeof dimensions, dims = dimensions[name];
      const scale = value.includes('/resolution/lowest/') ? .25 : value.includes('/resolution/low/') ? .5 : 1;
      if (!dims) throw Error('Unexpected test image: ' + value);
      this.naturalWidth = Math.round(dims[0] * scale); this.naturalHeight = Math.round(dims[1] * scale);
    }
    removeAttribute(name: string) { if (name === 'src') this.src = ''; }
    decode() {
      requested.push(this);
      return new Promise<void>((resolve, reject) => { this.cancel = reject; Promise.resolve(decodeHook(this)).then(resolve, reject); });
    }
  }
  const fetch = vi.fn(async (url: string | URL) => String(url).endsWith('/resolution/index.json')
    ? { ok: indexStatus === 200, status: indexStatus, json: async () => index }
    : { ok: true, status: 200, text: async () => manifestText, json: async () => manifest });
  vi.stubGlobal('fetch', fetch); vi.stubGlobal('Image', MockImage); vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('document', { createElement: () => {
    const canvas: any = { width: 0, height: 0 }; let drawn: MockImage | undefined;
    const g = { drawImage: (image: MockImage) => { drawn = image; }, clearRect() {},
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        expect([w, h]).toEqual([canvas.width, canvas.height]);
        const pixels = new Uint8ClampedArray(w * h * 4), mask = drawn?.src.endsWith('mask.png');
        for (let at = 0; at < pixels.length; at += 4) pixels.set(mask ? [255, 255, 255, 128] : [70, 80, 90, 255], at);
        return { data: pixels };
      }, putImageData: (data: { data: Uint8ClampedArray }) => { canvas.pixels = data.data; } };
    canvas.getContext = () => g; canvases.push(canvas); return canvas;
  } });
  let serial = 0; const make = vi.fn((_source: TexImageSource, _baseOnly?: boolean) => ({ serial: ++serial }) as unknown as WebGLTexture);
  const release = vi.fn(), lib = new SpriteLibrary(make, release);
  return { lib, make, release, fetch, requested, canvases, manifest, index, rehash,
    decode: (hook: typeof decodeHook) => { decodeHook = hook; }, status: (status: number) => { indexStatus = status; } };
}
describe('live sprite resolution source transactions', () => {
  it('loads real smaller dimensions, masks and equipment while retaining virtual sheet geometry/UVs and lazy uploads', async () => {
    const f = fixture(); await f.lib.load('http://fixture.test/sprites/manifest.json', ['hero'], { resolution: 'lowest' });
    expect(f.lib.ready).toBe(true); expect(f.lib.resolution).toBe('lowest'); expect(f.lib.progress).toEqual({ loaded: 3, total: 3 });
    expect(f.requested.map(image => image.src)).toEqual([
      'http://fixture.test/sprites/resolution/lowest/body.png', 'http://fixture.test/sprites/resolution/lowest/blade.png', 'http://fixture.test/sprites/resolution/lowest/mask.png',
    ]);
    expect(f.make).not.toHaveBeenCalled();
    const c = f.lib.get('hero'), sheet = c.anims.get('idle')!, run = c.anims.get('run')!;
    expect([sheet.img!.naturalWidth, sheet.img!.naturalHeight, sheet.w, sheet.h, sheet.fw, sheet.fh]).toEqual([24, 64, 96, 256, 32, 32]);
    expect(sheet.img).toBe(run.img); expect(sheet.recolorMask!.naturalWidth).toBe(24);
    expect(frameUV(sheet, 0, 0, DIRS, false, 1)).toEqual([1 / 3, 0, 2 / 3, 1 / 8]);
    expect(sheet.anchors).toEqual(f.manifest.characters.hero.animations.idle.anchors);
    void sheet.tex; expect(f.make).toHaveBeenCalledWith(sheet.img, true);
    f.lib.dispose();
  });
  it('keeps frozen gait/action/directions and equipment registration across live skin/image changes', async () => {
    const f = fixture(); await f.lib.load(undefined, ['hero'], { resolution: 'lowest' });
    const recolor = vi.fn((pixels: Uint8Array) => { for (let at = 0; at < pixels.length; at += 4) pixels[at] = 250; });
    const options: SpritePoseOptions = { skin: 'custom', recolor, token: 'held', freeze: false };
    const actor = (z: number, freeze = false) => f.lib.actor(7, 'hero', 'run', 0, 0, 0, z, undefined, 0, 1, 0, { ...options, freeze });
    const emit = () => { const calls: any[][] = []; f.lib.emit({ sprite: (...args) => { calls.push(args); } }, 0, [0, 2, -10]); return calls; };
    f.lib.begin(0); actor(0); f.lib.begin(.1); actor(.1); emit();
    f.lib.begin(.1, 0); actor(.1, true); const beforeDraws = emit(), oldSheet = f.lib.get('hero').anims.get('run')!;
    const motion = (f.lib as any).motions.get(7), snapshot = structuredClone({ gait: motion.gait, time: motion.time, token: motion.token, frame: motion.frame, directions: motion.directions });
    expect(f.lib.chars.has('hero@custom')).toBe(true); expect(f.canvases[0].width).toBe(24); expect(f.canvases[0].height).toBe(64);
    expect(f.canvases[0].pixels.slice(0, 4)).toEqual(new Uint8ClampedArray([160, 80, 90, 255]));
    await f.lib.setResolution('low');
    expect(f.lib.get('hero').anims.get('run')).toBe(oldSheet); expect(f.lib.chars.has('hero@custom')).toBe(false);
    expect((f.lib as any).motions.get(7)).toBe(motion); expect({ gait: motion.gait, time: motion.time, token: motion.token, frame: motion.frame, directions: motion.directions }).toEqual(snapshot);
    f.lib.begin(.1, 0); actor(.1, true); const afterDraws = emit();
    expect(afterDraws.map(call => call.slice(1))).toEqual(beforeDraws.map(call => call.slice(1)));
    expect(afterDraws).toHaveLength(2); expect(f.lib.draws[0].id).toBe('hero@custom'); expect(f.lib.draws[1].id).toBe('blade');
    expect(f.canvases.at(-1).width).toBe(48); expect(f.canvases.at(-1).height).toBe(128);
    expect(motion.gait).toBe(snapshot.gait); expect(motion.frame).toBe(snapshot.frame);
    await f.lib.setResolution('original'); void oldSheet.tex; expect(f.make).toHaveBeenLastCalledWith(oldSheet.img, false);
    f.lib.dispose();
  });
  it('commits only the newest of two overlapping requests, never late staged images', async () => {
    const f = fixture(); await f.lib.load(undefined, ['hero'], { resolution: 'lowest' });
    const sheet = f.lib.get('hero').anims.get('idle')!; void sheet.tex; const gate = deferred();
    f.decode(async image => { if (image.src.includes('/resolution/low/')) await gate.promise; });
    const first = f.lib.setResolution('low'); await vi.waitFor(() => expect(f.requested.filter(i => i.src.includes('/resolution/low/'))).toHaveLength(3));
    expect(sheet.img!.naturalWidth).toBe(24); expect(f.release).not.toHaveBeenCalled();
    await f.lib.setResolution('original'); const active = sheet.img;
    expect(active!.naturalWidth).toBe(96); expect(f.lib.resolution).toBe('original'); expect(f.release).toHaveBeenCalledOnce();
    gate.resolve(); await first; expect(sheet.img).toBe(active); expect(f.lib.resolutionError).toBe('');
    f.lib.dispose();
  });
  it('reverting to the active level cancels a stage without redecoding or deleting active textures', async () => {
    const f = fixture(); await f.lib.load(undefined, ['hero'], { resolution: 'lowest' });
    const sheet = f.lib.get('hero').anims.get('idle')!, oldImage = sheet.img, oldTexture = sheet.tex, gate = deferred();
    f.decode(async image => { if (image.src.includes('/resolution/low/')) await gate.promise; });
    const staging = f.lib.setResolution('low'); await vi.waitFor(() => expect(f.requested.filter(i => i.src.includes('/resolution/low/'))).toHaveLength(3));
    const requests = f.requested.length; await f.lib.setResolution('lowest'); gate.resolve(); await staging;
    expect(f.lib.resolution).toBe('lowest'); expect(sheet.img).toBe(oldImage); expect(sheet.tex).toBe(oldTexture);
    expect(f.requested).toHaveLength(requests); expect(f.release).not.toHaveBeenCalled(); f.lib.dispose();
  });
  it('retains every old image/mask/texture after a partial staging failure, and permits a successful retry', async () => {
    const f = fixture(); await f.lib.load(undefined, ['hero'], { resolution: 'lowest' });
    const sheet = f.lib.get('hero').anims.get('idle')!, oldImage = sheet.img, oldMask = sheet.recolorMask, oldTexture = sheet.tex;
    f.decode(async image => { if (image.src.includes('/resolution/low/') && image.src.endsWith('mask.png')) throw Error('mask unavailable'); });
    await expect(f.lib.setResolution('low')).rejects.toThrow('mask unavailable');
    expect(f.lib.ready).toBe(true); expect(f.lib.resolution).toBe('lowest'); expect(f.lib.resolutionError).toContain('mask unavailable');
    expect(sheet.img).toBe(oldImage); expect(sheet.recolorMask).toBe(oldMask); expect(sheet.tex).toBe(oldTexture); expect(f.release).not.toHaveBeenCalled();
    f.decode(async () => {}); await f.lib.setResolution('low'); expect(sheet.img!.naturalWidth).toBe(48); expect(sheet.recolorMask!.naturalWidth).toBe(48);
    expect(f.lib.resolutionError).toBe(''); expect(f.release).toHaveBeenCalledOnce(); f.lib.dispose();
  });
  it('disposes mid-stage, aborts pending decodes and never republishes actors or textures', async () => {
    const f = fixture(); await f.lib.load(undefined, ['hero'], { resolution: 'lowest' });
    void f.lib.get('hero').anims.get('idle')!.tex; const gate = deferred();
    f.decode(async image => { if (image.src.includes('/resolution/low/')) await gate.promise; });
    const staging = f.lib.setResolution('low'); await vi.waitFor(() => expect(f.requested.filter(i => i.src.includes('/resolution/low/'))).toHaveLength(3));
    const pending = f.requested.filter(i => i.src.includes('/resolution/low/')); f.lib.dispose();
    await expect(staging).resolves.toBeUndefined(); gate.resolve();
    expect(pending.every(image => image.src === '')).toBe(true); expect(f.lib.ready).toBe(false); expect(f.lib.chars.size).toBe(0); expect(f.lib.attachments.size).toBe(0);
    expect(f.release).toHaveBeenCalledOnce(); expect(f.make).toHaveBeenCalledOnce();
  });
  it('rejects incorrect natural dimensions atomically and still validates grids against original dimensions', async () => {
    const f = fixture(); await f.lib.load(undefined, ['hero'], { resolution: 'lowest' });
    const oldImage = f.lib.get('hero').anims.get('idle')!.img;
    f.decode(async image => { if (image.src.endsWith('/resolution/low/body.png')) image.naturalWidth++; });
    await expect(f.lib.setResolution('low')).rejects.toThrow('expected 48x128'); expect(f.lib.get('hero').anims.get('idle')!.img).toBe(oldImage); f.lib.dispose();
    const g = fixture(), entry = g.index.images['body.png']; entry.width = 32;
    for (const level of ['lowest', 'low'] as const) { const v = entry.variants[level]; v.width = Math.round(entry.width * v.scale); v.scaleX = v.width / entry.width; }
    g.rehash(); g.decode(async image => { if (image.src.endsWith('/resolution/lowest/body.png')) image.naturalWidth = 8; });
    await expect(g.lib.load(undefined, ['hero'], { resolution: 'lowest' })).rejects.toThrow('frame grid outside atlas');
    expect(g.lib.ready).toBe(false); expect(g.make).not.toHaveBeenCalled(); g.lib.dispose();
  });
  it.each(['missing', 'checksum', 'stale', 'entry'] as const)('rejects %s sidecars before decoding reduced art', async failure => {
    const f = fixture();
    if (failure === 'missing') f.status(404);
    if (failure === 'checksum') f.index.indexSha256 = '0'.repeat(64);
    if (failure === 'stale') { f.index.manifestSha256 = '0'.repeat(64); f.rehash(); }
    if (failure === 'entry') { delete f.index.images['blade.png']; f.rehash(); }
    await expect(f.lib.load(undefined, ['hero'], { resolution: 'lowest' })).rejects.toThrow();
    expect(f.lib.ready).toBe(false); expect(f.make).not.toHaveBeenCalled();
    if (failure !== 'entry') expect(f.requested).toHaveLength(0);
    f.lib.dispose();
  });
});
