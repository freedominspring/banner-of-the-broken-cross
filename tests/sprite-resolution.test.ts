import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultGraphics, GRAPHICS_PRESETS, normalizeGraphics } from '../src/engine/render/graphics';
import { defaultOptions, loadOptions, openSettings, saveOptions } from '../src/game/ui/settings';
import { frameUV, validateSheet, type AnimSheet } from '../src/engine/render/sprites';
import { DIRS } from '../src/engine/render/direction';
import { normalizeSpriteResolution, resolveSpriteResolution, scaledSheetLayout, spriteResolutionIndexPayload,
  spriteResolutionSampleBounds, spriteVariantPath, validateSpriteResolutionImage, validateSpriteResolutionIndex,
  type SpriteResolutionIndex } from '../src/engine/render/sprite-resolution';
const { createHash } = await import('node:' + 'crypto');
const { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } = await import('node:' + 'fs');
const { tmpdir } = await import('node:' + 'os');
const { join } = await import('node:' + 'path');
const { Buffer } = await import('node:' + 'buffer');
const { collectSpriteLayouts, downsampleAtlas, guardAtlasCells, packSpriteResolution, indexPayload } = await import('../scripts/' + 'pack-sprite-resolution.mjs');
const { encodePNG, decodePNG } = await import('../scripts/' + 'pack-modular-weapons.mjs');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const menu = vi.hoisted(() => ({ options: undefined as any, panel: undefined as any }));
vi.mock('../src/game/ui/menu', () => ({ MenuPanel: class {
  closed = false; root = { querySelector: () => null }; refresh = vi.fn();
  constructor(_parent: unknown, options: unknown) { menu.options = options; menu.panel = this; }
  close() { this.closed = true; menu.options.onDispose?.(); }
} }));
afterEach(() => vi.unstubAllGlobals());
function indexFixture(width = 17, height = 120): SpriteResolutionIndex {
  const variants = Object.fromEntries((['lowest', 'low'] as const).map(level => {
    const scale = level === 'lowest' ? .25 : .5, w = Math.round(width * scale), h = Math.round(height * scale);
    return [level, { image: spriteVariantPath('props/pistol.png', level), width: w, height: h, sha256: 'a'.repeat(64),
      scale, scaleX: w / width, scaleY: h / height, baseLevelOnly: true,
      guard: { texels: 1, clearedPixels: 0, removedAlpha: 0, unsafePixels: 3, unsafeAlpha: 40, linearSafe: false } }];
  }));
  const index = { version: 1, manifestSha256: 'b'.repeat(64), generatorSha256: 'c'.repeat(64), pngCodecSha256: 'd'.repeat(64),
    images: { 'props/pistol.png': { width, height, sha256: 'e'.repeat(64), layoutSha256: 'f'.repeat(64), variants } }, indexSha256: '' } as unknown as SpriteResolutionIndex;
  index.indexSha256 = hash(spriteResolutionIndexPayload(index)); return index;
}
describe('sprite resolution source geometry and validation', () => {
  it('defaults missing/invalid new settings to lowest independently of saved filtering/preset fields', () => {
    for (const v of [undefined, null, '', 'ultra', 0, {}]) expect(normalizeSpriteResolution(v)).toBe('lowest');
    for (const [preset, resolution] of Object.entries({ lowest: 'lowest', performance: 'lowest', balanced: 'low', quality: 'original', ultra: 'original' }))
      expect(GRAPHICS_PRESETS[preset as keyof typeof GRAPHICS_PRESETS].spriteResolution).toBe(resolution);
    const saved = { ...defaultOptions(), graphics: { ...normalizeGraphics({ ...GRAPHICS_PRESETS.ultra, showFps: true }) },
      camera: { fov: 89, shoulder: .25, distance: 5 }, fx: { ...defaultOptions().fx, particles: .25, hitstop: false } };
    delete (saved.graphics as any).spriteResolution;
    let raw = JSON.stringify(saved); vi.stubGlobal('localStorage', { getItem: () => raw, setItem: (_key: string, value: string) => { if (_key === 'barbelo.options.v1') raw = value; } });
    const options = loadOptions(); expect(options.graphics).toEqual({ ...saved.graphics, spriteResolution: 'lowest' });
    for (const key of ['input', 'bindings', 'camera', 'fx', 'hud', 'audio', 'subtitles'] as const) expect(options[key]).toEqual(saved[key]);
    options.graphics.spriteResolution = 'low'; saveOptions(options); expect(loadOptions().graphics.spriteResolution).toBe('low');
    expect(defaultGraphics().spriteResolution).toBe('lowest');
  });
  it('validates provenance, missing/invalid entries, variant levels, scales, guards and path traversal', () => {
    const index = indexFixture(); expect(validateSpriteResolutionIndex(index, index.manifestSha256, hash(spriteResolutionIndexPayload(index)))).toBe(index);
    expect(() => validateSpriteResolutionIndex(index, '0'.repeat(64))).toThrow('manifest hash');
    expect(() => validateSpriteResolutionIndex(index, undefined, '0'.repeat(64))).toThrow('payload hash');
    for (const image of ['../x.png', '/x.png', 'resolution/low/x.png', 'a\\x.png', 'https://example.test/x.png', 'a/./x.png'])
      expect(() => spriteVariantPath(image, 'low')).toThrow();
    expect(spriteVariantPath('props/pistol.png', 'original')).toBe('props/pistol.png');
    expect(() => resolveSpriteResolution(index, 'missing.png', 'low')).toThrow('Missing sprite resolution entry');
    for (const mutate of [
      (i: any) => { delete i.images['props/pistol.png'].variants.low; },
      (i: any) => { i.images['props/pistol.png'].width = 0; },
      (i: any) => { i.images['props/pistol.png'].variants.low.width++; },
      (i: any) => { i.images['props/pistol.png'].variants.low.scaleX = .5; },
      (i: any) => { i.images['props/pistol.png'].variants.low.image = 'resolution/lowest/x.png'; },
      (i: any) => { i.images['props/pistol.png'].variants.low.image = 'resolution/low/../x.png'; },
      (i: any) => { i.images['props/pistol.png'].variants.low.sha256 = 'bad'; },
      (i: any) => { i.images['props/pistol.png'].variants.low.guard.removedAlpha = 1; },
      (i: any) => { i.images['props/pistol.png'].variants.low.guard.linearSafe = true; },
    ]) { const invalid = structuredClone(index); mutate(invalid); expect(() => validateSpriteResolutionIndex(invalid)).toThrow(); }
    const noVersion = structuredClone(index); delete noVersion.version; expect(() => validateSpriteResolutionIndex(noVersion)).not.toThrow();
  });
  it('retains nondivisible/tight rectangles and normalized anchors while validating original source dimensions', () => {
    const index = indexFixture(), asset = resolveSpriteResolution(index, 'props/pistol.png', 'lowest');
    expect([asset.width, asset.height, asset.sourceWidth, asset.sourceHeight]).toEqual([4, 30, 17, 120]);
    expect(asset.scaleX).toBe(4 / 17); expect(asset.scaleY).toBe(.25); expect(asset.cellClampRequired).toBe(true);
    const anchors = { weapon: Array.from({ length: 8 }, () => [{ x: .7, y: .3, rotation: .5 }]) };
    const animation = { image: 'props/pistol.png', frames: 1, directions: 8, frameRects: Array.from({ length: 8 }, (_, r) => [[0, r * 15 + .5, 17, 14]] as [number, number, number, number][]), anchors };
    const character = { frameWidth: 17, frameHeight: 15, animations: { idle: animation } };
    const source = validateSheet('pistol/idle', animation, character, asset.sourceWidth, asset.sourceHeight);
    const layout = scaledSheetLayout({ ...source, frameRects: animation.frameRects }, asset, 4, 30);
    expect(layout.anchors).toBe(anchors); expect(layout.frameRects).toBe(animation.frameRects); expect([layout.fw, layout.fh, layout.w, layout.h]).toEqual([17, 15, 17, 120]);
    expect(frameUV(layout as unknown as AnimSheet, 0, 0, DIRS, false, 0)).toEqual([0, .5 / 120, 1, 14.5 / 120]);
    expect(() => validateSheet('pistol/idle', animation, character, asset.width, asset.height)).toThrow('outside atlas');
    expect(() => validateSpriteResolutionImage(asset, 17, 120)).toThrow('expected 4x30');
    const bounds = spriteResolutionSampleBounds([0, 15, 17, 15], asset);
    expect(bounds).toEqual([.5 / 4, 4.5 / 30, 3.5 / 4, 6.5 / 30]);
    expect(() => spriteResolutionSampleBounds([0, 0, 1, 1], asset)).toThrow('no complete reduced texel');
  });
});
describe('settings texture loading status', () => {
  function fixture() {
    const target = Object.assign(new EventTarget(), { innerWidth: 1280, innerHeight: 720 });
    vi.stubGlobal('window', target); vi.stubGlobal('document', new EventTarget()); vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
    const opts = defaultOptions(), apply = vi.fn(), audio = { play: vi.fn() };
    openSettings({} as HTMLElement, { opts, apply, audio: audio as any, onClose: vi.fn() });
    const rows = () => menu.options.tabs[0].items() as any[];
    const emit = (detail: unknown) => target.dispatchEvent(Object.assign(new Event('barbelo-sprite-resolution-status'), { detail }));
    return { opts, apply, audio, rows, emit, panel: menu.panel };
  }
  it('uses separate controls and exact labels, reports progress and restores failures without recursively applying', async () => {
    const f = fixture(); await Promise.resolve();
    expect(f.rows().find(r => r.label === 'Sprite resolution').options.map((o: any) => o.label)).toEqual(['Lowest · quarter resolution', 'Low · half resolution', 'Original · full resolution']);
    expect(f.rows().find(r => r.label === 'Sprite texture loading').body).toBe('Changes load smaller/larger textures without restarting the match.');
    expect(f.rows().find(r => r.label === 'Sprite filtering').get()).toBe('pixel');
    f.rows().find(r => r.label === 'Sprite resolution').set('original'); expect(f.apply).toHaveBeenCalledOnce();
    f.emit({ resolution: 'lowest', message: 'Loading original textures…' });
    expect(f.rows().find(r => r.label === 'Sprite texture loading').body).toBe('Loading original textures…');
    expect(f.opts.graphics.spriteResolution).toBe('original');
    f.emit({ resolution: 'lowest', message: 'Image failed; quarter textures retained.', error: true });
    expect(f.opts.graphics.spriteResolution).toBe('lowest'); expect(f.apply).toHaveBeenCalledOnce(); expect(f.audio.play).toHaveBeenCalledWith('ui.error');
    expect(JSON.parse((localStorage.setItem as any).mock.calls.filter((c: any[]) => c[0] === 'barbelo.options.v1').at(-1)[1]).graphics.spriteResolution).toBe('lowest');
    f.panel.close(); f.panel.refresh.mockClear(); f.emit({ resolution: 'low', message: 'Closed', error: true });
    expect(f.panel.refresh).not.toHaveBeenCalled(); expect(f.opts.graphics.spriteResolution).toBe('lowest');
  });
  it('preset matching includes image resolution', () => {
    const f = fixture(), preset = f.rows().find(r => r.label === 'Graphics preset');
    expect(preset.get()).toBe('lowest'); f.opts.graphics.spriteResolution = 'original'; expect(preset.get()).toBe('custom');
    preset.set('balanced'); expect(f.opts.graphics.spriteResolution).toBe('low'); expect(f.opts.graphics.spriteQuality).toBe('smooth');
    f.panel.close();
  });
});
describe('mechanical sprite resolution packing', () => {
  function narrowProp(rows = 8) {
    const width = 17, height = 15 * rows, rgba = Buffer.alloc(width * height * 4);
    const put = (x: number, y: number, color: number[], alpha = 255) => { const at = (y * width + x) * 4; for (let i = 0; i < 3; i++) rgba[at + i] = color[i]; rgba[at + 3] = alpha; };
    for (let r = 0; r < rows; r++) {
      put(2, r * 15 + 2, [255, 0, 0]); // one-pixel authored tip inside a two-pixel gutter
      put(14, r * 15 + 12, [0, 255, 0], 1); // faint tip/mask coverage
      for (let y = 5; y < 11; y++) put(8, r * 15 + y, [0, 0, 255]); // narrow core
    }
    return { width, height, rgba };
  }
  it('retains narrow tips, cores, and even alpha=1 mask coverage without destructive guards', () => {
    const source = narrowProp(), original = Buffer.from(source.rgba);
    for (const scale of [.25, .5]) {
      const out = downsampleAtlas(source, scale), beforeGuard = Buffer.from(out.rgba);
      const rects = Array.from({ length: 8 }, (_, r) => [0, r * 15, 17, 15]);
      const audit = guardAtlasCells(out, 17, 120, rects);
      expect(out.rgba.equals(beforeGuard)).toBe(true); expect(audit.clearedPixels).toBe(0); expect(audit.removedAlpha).toBe(0);
      if (scale === .25) expect(audit.unsafePixels).toBeGreaterThan(0);
      for (let r = 0; r < 8; r++) for (const [x, y, channel] of [[2, r * 15 + 2, 0], [8, r * 15 + 7, 2], [14, r * 15 + 12, 1]]) {
        const at = (Math.floor(y * out.height / source.height) * out.width + Math.floor(x * out.width / source.width)) * 4;
        expect(out.rgba[at + 3], `row ${r} channel ${channel} at ${scale}`).toBeGreaterThan(0);
        expect(out.rgba[at + channel]).toBeGreaterThan(0);
      }
      expect(decodePNG(encodePNG(out)).rgba.equals(out.rgba)).toBe(true);
    }
    expect(source.rgba.equals(original)).toBe(true);
  });
  it('uses alpha-weighted colors rather than transparent RGB, with exact rational rounded atlas dimensions', () => {
    const source = { width: 4, height: 4, rgba: Buffer.alloc(64, 255) };
    for (let p = 0; p < 16; p++) source.rgba[p * 4 + 3] = 0;
    source.rgba.set([255, 0, 0, 255], 0);
    expect([...downsampleAtlas(source, .25).rgba]).toEqual([255, 0, 0, 16]);
    const out = downsampleAtlas(narrowProp(), .25); expect([out.width, out.height]).toEqual([4, 30]);
  });
  it('packs current mixed row counts, preserves sources, deduplicates bytes, and detects stale/tampered provenance', () => {
    const root = mkdtempSync(join(tmpdir(), 'barbelo-sprite-resolution-'));
    try {
      mkdirSync(join(root, 'assets/sprites'), { recursive: true });
      const original = encodePNG(narrowProp()), manifest = { characters: { hero: { frameWidth: 17, frameHeight: 15, animations: {
        idle: { image: 'prop.png', frames: 1, rows: 8, recolorMask: 'mask.png' },
        combat: { image: 'duplicate.png', frames: 1, rows: 8 },
      } } } };
      for (const image of ['prop.png', 'mask.png', 'duplicate.png']) writeFileSync(join(root, 'assets/sprites', image), original);
      const mf = join(root, 'assets/sprites/manifest.json'); writeFileSync(mf, JSON.stringify(manifest));
      const first = packSpriteResolution(root), file = join(root, 'assets/sprites/resolution/index.json'), indexBytes = readFileSync(file);
      expect(first.sources).toBe(3); expect(first.outputs).toBe(2); expect(first.clearedPixels).toBe(0);
      expect(packSpriteResolution(root).written).toBe(0); expect(readFileSync(file).equals(indexBytes)).toBe(true);
      const index = JSON.parse(indexBytes.toString()) as SpriteResolutionIndex;
      expect(() => validateSpriteResolutionIndex(index, hash(JSON.stringify(manifest)), hash(spriteResolutionIndexPayload(index)))).not.toThrow();
      expect(indexPayload(index)).toBe(spriteResolutionIndexPayload(index)); expect(packSpriteResolution(root, { check: true }).checked).toBe(3);
      for (const image of ['prop.png', 'mask.png', 'duplicate.png']) expect(readFileSync(join(root, 'assets/sprites', image)).equals(original)).toBe(true);
      const next = { ...manifest, characters: { hero: { ...manifest.characters.hero, animations: {
        ...manifest.characters.hero.animations, idle: { image: 'sixteen.png', frames: 1, rows: 16, directionOrder: Array.from({ length: 16 }, (_, i) => 'D' + i) },
      } } } };
      writeFileSync(join(root, 'assets/sprites/sixteen.png'), encodePNG(narrowProp(16))); writeFileSync(mf, JSON.stringify(next));
      expect(collectSpriteLayouts(next).get('sixteen.png')).toHaveLength(16);
      expect(() => packSpriteResolution(root, { check: true })).toThrow('Stale');
      packSpriteResolution(root); const updated = JSON.parse(readFileSync(file, 'utf8'));
      expect(updated.manifestSha256).toBe(hash(JSON.stringify(next))); expect(updated.images['sixteen.png'].height).toBe(240);
      const variant = updated.images['sixteen.png'].variants.low.image;
      writeFileSync(join(root, 'assets/sprites', variant), Buffer.alloc(24)); expect(() => packSpriteResolution(root, { check: true })).toThrow('hash differs');
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});
