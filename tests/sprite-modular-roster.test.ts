// Ingestion-safe: npx vitest run tests/sprite-modular-roster.test.ts
// All-90 release gate: SPRITE_REQUIRE_MODULAR=1 (also activates when every
// identity has slots and at least one real joint asset exists). Fixtures below
// test runtime capability, not authored-art or semantic-facing approval.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DIRS } from '../src/engine/render/direction';
import { SpriteLibrary, resolveAnim, type ManifestChar, type ManifestAnimation,
  type SpriteAnchor, type SpriteLayerOptions, type SpriteSink } from '../src/engine/render/sprites';

const { readFileSync, existsSync } = await import('node:' + 'fs');
const { inflateSync } = await import('node:' + 'zlib');
const { createHash } = await import('node:' + 'crypto');
const { Buffer: Bytes } = await import('node:' + 'buffer');
const { env } = await import('node:' + 'process');
interface Manifest { characters: Record<string, ManifestChar>; attachments?: Record<string, ManifestChar> }
interface Raster { width: number; height: number; data: Uint8ClampedArray }
const readJSON = (path: string) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const manifest = readJSON('assets/sprites/manifest.json') as Manifest;
const retained = readJSON('assets/models/manifest.json') as { characters: Record<string, { rig: string; weapon: string }> };
const ids = Object.keys(manifest.characters).sort();
const legacyClip = (name: string) => /(?:_equipped|_weapon_.+)$|old[_-]equipped/i.test(name);
const legacyBody = (image: string) => /(?:^|[/\\])(?:equipment|old[_-]equipped|equipped[_-]bodies)(?:[/\\]|$)|_equipped(?:[./_-]|$)/i.test(image);
const rowsOf = (a: ManifestAnimation) => a.rows ?? a.directions ?? 8;
const newBody = (c: ManifestChar) => Object.values(c.animations).some(a => a.image.startsWith('directional/'));
const strictBodyPixels = env.SPRITE_REQUIRE_BODY_PIXELS === '1' || ids.every(id => id === 'orc_grunt' || newBody(manifest.characters[id]));
const declared = (c: ManifestChar) => !!(Object.keys(c.equipmentSlots ?? {}).length || c.equipmentLayers?.length
  || c.jointAttachment || Object.values(c.animations).some(a => Object.keys(a.anchors ?? {}).length));
const strict = env.SPRITE_REQUIRE_MODULAR === '1' || ids.every(id => declared(manifest.characters[id]))
  && Object.values(manifest.attachments ?? {}).some(c => c.jointLayer);
const imagePath = (src: string) => decodeURIComponent(new URL(src).pathname).replace(/^\/sprites\//, '');
function pngBytes(path: string) {
  expect(path, 'asset path must stay within assets/sprites').not.toMatch(/(^[/\\]|(?:^|[/\\])\.\.(?:[/\\]|$))/);
  const bytes = readFileSync('assets/sprites/' + path);
  expect([...bytes.subarray(0, 8)], path).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  return bytes;
}
function pngSize(path: string): [number, number] {
  const b = pngBytes(path); return [b.readUInt32BE(16), b.readUInt32BE(20)];
}
// Runtime-packed bodies are RGBA8; also handle 8-bit grayscale/RGB/palette
// masks so tests do not mistake a lossless mask encoding for an artwork defect.
function decodePNG(path: string): Raster {
  const b = pngBytes(path), width = b.readUInt32BE(16), height = b.readUInt32BE(20), type = b[25];
  expect(b[24], path + ': pixel decoder needs eight-bit samples').toBe(8);
  expect([b[26], b[27], b[28]], path + ': unsupported compression/filter/interlace').toEqual([0, 0, 0]);
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type];
  expect(channels, path + ': unsupported PNG color type').toBeTruthy();
  const chunks = []; let palette: any, transparency: any, ended = false;
  for (let at = 8; at < b.length;) {
    const length = b.readUInt32BE(at), name = b.toString('ascii', at + 4, at + 8);
    expect(at + length + 12, path + ': truncated PNG').toBeLessThanOrEqual(b.length);
    const data = b.subarray(at + 8, at + 8 + length);
    if (name === 'IDAT') chunks.push(data);
    if (name === 'PLTE') palette = data;
    if (name === 'tRNS') transparency = data;
    at += length + 12; if (name === 'IEND') { ended = true; break; }
  }
  expect(ended, path + ': missing IEND').toBe(true);
  const raw = inflateSync(Bytes.concat(chunks)), stride = width * channels, scan = Bytes.alloc(stride * height);
  expect(raw.length, path + ': decoded size').toBe((stride + 1) * height);
  const paeth = (a: number, c: number, d: number) => {
    const p = a + c - d, da = Math.abs(p - a), dc = Math.abs(p - c), dd = Math.abs(p - d);
    return da <= dc && da <= dd ? a : dc <= dd ? c : d;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]; expect(filter, path + ': PNG filter').toBeLessThanOrEqual(4);
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x, left = x >= channels ? scan[at - channels] : 0;
      const up = y ? scan[at - stride] : 0, corner = y && x >= channels ? scan[at - stride - channels] : 0;
      scan[at] = (raw[y * (stride + 1) + x + 1] + [0, left, up, Math.floor((left + up) / 2), paeth(left, up, corner)][filter]) & 255;
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) {
    const at = pixel * channels, out = pixel * 4;
    if (type === 3) {
      const index = scan[at]; expect(palette?.length ?? 0, path + ': palette entry').toBeGreaterThan(index * 3 + 2);
      data.set(palette.subarray(index * 3, index * 3 + 3), out); data[out + 3] = transparency?.[index] ?? 255;
    } else {
      data[out] = scan[at]; data[out + 1] = type === 0 || type === 4 ? scan[at] : scan[at + 1];
      data[out + 2] = type === 0 || type === 4 ? scan[at] : scan[at + 2];
      data[out + 3] = type === 6 ? scan[at + 3] : type === 4 ? scan[at + 1] : 255;
      if (transparency && (type === 0 ? scan[at] === transparency.readUInt16BE(0)
        : type === 2 && [0, 1, 2].every(c => scan[at + c] === transparency.readUInt16BE(c * 2)))) data[out + 3] = 0;
    }
  }
  return { width, height, data };
}
type TestImage = HTMLImageElement & { path: string };
type PixelCanvas = HTMLCanvasElement & { pixels?: Uint8ClampedArray };
function canvasStub(raster: (path: string) => Raster) {
  vi.stubGlobal('document', { createElement: () => {
    let source: TestImage;
    const canvas = { width: 0, height: 0, pixels: undefined as Uint8ClampedArray | undefined,
      getContext: () => ({ drawImage(image: TestImage) { source = image; }, clearRect() {},
        getImageData: () => ({ data: new Uint8ClampedArray(raster(source.path).data) }),
        putImageData(image: ImageData) { canvas.pixels = new Uint8ClampedArray(image.data); } }) };
    return canvas;
  } });
}
async function load(data: Manifest, fake = new Map<string, Raster>(), required = ids) {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => data }));
  vi.stubGlobal('Image', class {
    width = 0; height = 0; src = '';
    get path() { return imagePath(this.src); }
    async decode() { const r = fake.get(this.path), size = r ? [r.width, r.height] : pngSize(this.path); [this.width, this.height] = size; }
  });
  const make = vi.fn((_source: TexImageSource) => ({}) as WebGLTexture);
  const lib = new SpriteLibrary(make); await lib.load('http://fixture.test/sprites/manifest.json', required);
  return { lib, make };
}
function emit(lib: SpriteLibrary, camera: number) {
  const calls: Parameters<SpriteSink['sprite']>[] = [];
  lib.emit({ sprite: (...args) => { calls.push(args); } }, camera * Math.PI / 4, [0, 2, -12], 'qa-camera-' + camera);
  expect(calls.every(call => call.slice(1).every(Number.isFinite)), 'finite attachment transforms').toBe(true);
  return calls;
}
const protectedRaster = (index: number): Raster => ({ width: 4, height: 2, data: new Uint8ClampedArray([
  // Known fixture face, eyes and hair: mask alpha must stay zero here.
  80 + index, 120, 90, 255, 20, 15, 10, 255, 245, 240, 230, 220, 70, 40, 20, 255,
  80, 70, 60, 255, 90, 80, 70, 180, 60, 50, 40, 80, 33, 44, 55, 0,
]) });
const maskRaster: Raster = { width: 4, height: 2, data: new Uint8ClampedArray([
  255, 255, 255, 0, 255, 255, 255, 0, 255, 255, 255, 0, 255, 255, 255, 0,
  0, 0, 0, 255, 255, 0, 0, 128, 0, 255, 0, 64, 255, 255, 255, 0,
]) };
const hostileRecolor = (pixels: Uint8ClampedArray) => {
  for (let at = 0; at < pixels.length; at += 4) pixels.set([250, 1, 180, 0], at);
};
function verifyMaskedPixels(base: Raster, mask: Raster, output: Uint8ClampedArray, label: string, requireClothing = true) {
  expect(output.length, label).toBe(base.data.length);
  let protectedVisible = 0, recoloredVisible = 0, alphaMismatch = 0, protectedMismatch = 0, blendMismatch = 0;
  const expectedByte = new Uint8ClampedArray(1);
  for (let at = 0; at < output.length; at += 4) {
    const coverage = mask.data[at + 3] / 255;
    if (output[at + 3] !== base.data[at + 3]) alphaMismatch++;
    if (!coverage && base.data[at + 3] > 8) protectedVisible++;
    if (coverage && base.data[at + 3] > 8) recoloredVisible++;
    for (let channel = 0; channel < 3; channel++) {
      expectedByte[0] = base.data[at + channel] + ([250, 1, 180][channel] - base.data[at + channel]) * coverage;
      if (output[at + channel] !== expectedByte[0]) blendMismatch++;
      if (!coverage && output[at + channel] !== base.data[at + channel]) protectedMismatch++;
    }
  }
  expect({ alphaMismatch, protectedMismatch, blendMismatch }, label).toEqual({ alphaMismatch: 0, protectedMismatch: 0, blendMismatch: 0 });
  expect(protectedVisible, label + ': whole-body masks cannot protect identity').toBeGreaterThan(0);
  if (requireClothing) expect(recoloredVisible, label + ': mask must affect visible material, not only padding').toBeGreaterThan(0);
}
function clipRects(c: ManifestChar, a: ManifestAnimation) {
  const fw = a.frameWidth ?? c.frameWidth, fh = a.frameHeight ?? c.frameHeight;
  return Array.from({ length: rowsOf(a) }, (_, row) => Array.from({ length: a.frames }, (_, frame) =>
    a.frameRects?.[row]?.[frame] ?? [((a.sourceColumn ?? a.columnOffset ?? 0) + frame) * fw,
      ((a.sourceRow ?? a.rowOffset ?? 0) + row) * fh, fw, fh]));
}
function crop(raster: Raster, rect: number[]): Raster {
  const [x, y, width, height] = rect; expect(rect.every(Number.isInteger), 'pixel crop must have integer bounds').toBe(true);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) data.set(raster.data.subarray(((y + row) * raster.width + x) * 4,
    ((y + row) * raster.width + x + width) * 4), row * width * 4);
  return { width, height, data };
}
function visiblePose(raster: Raster, mirror = false) {
  let l = raster.width, r = -1, t = raster.height, b = -1;
  for (let y = 0; y < raster.height; y++) for (let x = 0; x < raster.width; x++) if (raster.data[(y * raster.width + x) * 4 + 3] > 8) {
    l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
  }
  expect(r >= l && b >= t, 'selected body frame must contain visible identity pixels').toBe(true);
  const hash = createHash('sha256').update(`${r - l + 1}:${b - t + 1}:`);
  for (let y = t; y <= b; y++) {
    const line = new Uint8Array((r - l + 1) * 4);
    for (let column = l; column <= r; column++) {
      const x = mirror ? r - (column - l) : column, at = (y * raster.width + x) * 4;
      if (raster.data[at + 3] > 8) line.set(raster.data.subarray(at, at + 4), (column - l) * 4);
    }
    hash.update(line);
  }
  return hash.digest('hex') as string;
}
afterEach(() => vi.unstubAllGlobals());

describe('universal modular capability on the actual retained roster', () => {
  let lib: SpriteLibrary;
  beforeAll(async () => {
    expect(Object.keys(retained.characters)).toHaveLength(90);
    expect(ids).toHaveLength(91); expect(ids).toEqual([...Object.keys(retained.characters),'shipwrecked_soul'].sort());
    const bodies: Record<string, ManifestChar> = {}, fake = new Map<string, Raster>();
    for (const [index, id] of ids.entries()) {
      const c = structuredClone(manifest.characters[id]), humanoid = id === 'shipwrecked_soul' || retained.characters[id].rig === 'humanoid';
      const slots: Record<string, SpriteAnchor | SpriteAnchor[]> = { qa_accessory: DIRS.map((_, row) => ({ x: .2 + row * .07, y: .3, behind: row >= 3 && row <= 5 })) };
      if (humanoid) { slots.qa_hand = DIRS.map((_, row) => ({ x: .25 + row * .05, y: .55, rotation: row * .1 })); slots.qa_storage = { x: .3, y: .7, behind: true }; }
      c.equipmentSlots = slots; c.attachmentAliases = undefined; c.jointAttachment = humanoid ? 'qa_prop' : undefined;
      // This capability fixture supplies ONLY qa_prop. Real loadout/family
      // references copied from an ingested character belong to the separate
      // actual-manifest audit, not this deliberately hostile sentinel fixture.
      c.jointLoadouts = undefined; c.jointAnimations = undefined;
      c.equipmentLayers = [{ id: 'qa_prop', slot: humanoid ? 'qa_hand' : 'qa_accessory', kind: humanoid ? 'weapon' : 'accessory',
        stowedSlot: humanoid ? 'qa_storage' : undefined }];
      // Hostile migration aliases and distinct sentinel bodies must stay unused.
      for (const action of ['idle', 'run']) {
        const original = c.animations[resolveAnim(n => !!c.animations[n], action, c.animationAliases)];
        const path = 'qa-old-' + index + '-' + action + '.png', [width, height] = pngSize(original.image);
        fake.set(path, { width, height, data: new Uint8ClampedArray() });
        c.animations[action + '_equipped'] = { ...original, image: path };
        c.animationAliases = { ...c.animationAliases, [action + '_unarmed']: action + '_equipped' };
      }
      bodies[id] = c;
    }
    fake.set('qa-prop.png', { width: 4, height: 64, data: new Uint8ClampedArray() });
    const prop: ManifestChar = { jointLayer: true, frameWidth: 4, frameHeight: 8, worldHeight: .4, grip: { x: .4, y: .7 },
      directionOrder: [...DIRS], animations: { idle: { image: 'qa-prop.png', frames: 1, rows: 8 } } };
    ({ lib } = await load({ characters: bodies, attachments: { qa_prop: prop } }, fake));
  });
  it.each(ids)('%s keeps its own canonical body with anatomy-appropriate fixture layers in every camera', id => {
    const c = lib.get(id), humanoid = id === 'shipwrecked_soul' || retained.characters[id].rig === 'humanoid';
    for (const action of ['idle', 'run']) {
      lib.clear(); lib.begin(0); lib.actor(1, id, action, .3, 0, 0, 0);
      const body = lib.draws[0], child = lib.draws[1];
      expect(body.id, id).toBe(id); expect(body.character, id).toBe(c);
      expect(legacyClip(body.anim), id + '/' + action).toBe(false);
      expect(body.sheet, id + ': body must remain owned by this identity').toBe(c.anims.get(body.anim));
      expect((body.sheet.img as TestImage).path, id + ': sentinel equipped body selected').not.toMatch(/^qa-old-/);
      expect(child.jointTo, id).toBe(body); expect(child.attachmentTo, id).toBeUndefined();
      expect(child.layer?.slot, id).toBe(humanoid ? 'qa_storage' : 'qa_accessory');
      const frame = body.frame;
      for (let camera = 0; camera < 8; camera++) expect(emit(lib, camera), id + ': camera ' + camera).toHaveLength(2);
      expect(body.frame, id + ': cameras must not advance gait').toBe(frame);
      lib.begin(.1); lib.actor(1, id, action, .3, 0, 0, .1, undefined, 0, 1, 0, { unarmed: true });
      expect(lib.draws, id + ': unarmed keeps species accessories but removes hand weapons').toHaveLength(humanoid ? 1 : 2);
      expect(lib.draws[0].id).toBe(id); expect(legacyClip(lib.draws[0].anim)).toBe(false);
    }
  });
});

describe('masked palette identity preservation for every real roster ID', () => {
  it.each(ids)('%s preserves known face/eyes/hair and all alpha under hostile recoloring', async id => {
    const index = ids.indexOf(id), image = 'qa-face-' + index + '.png', mask = 'qa-mask.png';
    const base = protectedRaster(index), before = new Uint8ClampedArray(base.data), fake = new Map([[image, base], [mask, maskRaster]]);
    const c: ManifestChar = { frameWidth: 4, frameHeight: 2, equipmentSlots: { species_accessory: { x: .5, y: .6 } },
      animations: { idle: { image, frames: 1, rows: 1, recolorMask: mask }, run: { image, frames: 1, rows: 1, recolorMask: mask } } };
    const { lib, make } = await load({ characters: Object.fromEntries(ids.map(other => [other, c])) }, fake);
    canvasStub(path => fake.get(path)!);
    const recolor = vi.fn(hostileRecolor), skinId = lib.skin(id, 'qa-cloth', recolor);
    expect(make).not.toHaveBeenCalled(); expect(recolor).not.toHaveBeenCalled();
    const skin = lib.get(skinId), idle = skin.anims.get('idle')!, run = skin.anims.get('run')!;
    expect(idle.tex).toBe(run.tex); expect(recolor).toHaveBeenCalledTimes(1);
    const output = (make.mock.calls[0][0] as PixelCanvas).pixels!;
    verifyMaskedPixels(base, maskRaster, output, id);
    expect([...output.subarray(0, 16)], id + ': known face/eyes/hair must remain byte-identical').toEqual([...before.subarray(0, 16)]);
    expect([...base.data], id + ': canonical source must not be mutated').toEqual([...before]);
    expect(skin.equipmentSlots).toEqual(lib.get(id).equipmentSlots); expect(idle.img).toBe(lib.get(id).anims.get('idle')!.img);
    lib.dispose();
  });
});

describe('pixel audit negative controls', () => {
  it('ignores hidden RGB and translation, but detects mirrored and genuinely changed poses', () => {
    const make = (offset: number, mirror = false) => {
      const r: Raster = { width: 8, height: 4, data: new Uint8ClampedArray(128) };
      r.data.set([255, 80, 20, 0], 0); // Invisible padding is not identity.
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++)
        r.data.set([30 + (mirror ? 1 - x : x) * 50, 40 + y * 30, 60, 255], ((1 + y) * 8 + x + offset) * 4);
      return r;
    };
    const original = make(1), shifted = make(4), mirrored = make(1, true);
    expect(visiblePose(original)).toBe(visiblePose(shifted));
    expect(visiblePose(original, true)).toBe(visiblePose(mirrored));
    shifted.data[0] = 0; expect(visiblePose(original)).toBe(visiblePose(shifted));
    shifted.data[(1 * 8 + 4) * 4]++; expect(visiblePose(original)).not.toBe(visiblePose(shifted));
    expect(() => visiblePose({ width: 1, height: 1, data: new Uint8ClampedArray(4) })).toThrow();
  });
  it('rejects a recolored face, altered alpha, all-transparent masks and whole-body masks', () => {
    const base = protectedRaster(0), output = new Uint8ClampedArray(base.data);
    expect(() => verifyMaskedPixels(base, maskRaster, output, 'no recoloring')).toThrow();
    for (const coverage of [0, 255]) {
      const mask = { ...maskRaster, data: new Uint8ClampedArray(maskRaster.data) };
      for (let at = 3; at < mask.data.length; at += 4) mask.data[at] = coverage;
      const result = new Uint8ClampedArray(base.data); if (coverage) { hostileRecolor(result); for (let at = 3; at < result.length; at += 4) result[at] = base.data[at]; }
      expect(() => verifyMaskedPixels(base, mask, result, 'invalid mask')).toThrow();
    }
    hostileRecolor(output); expect(() => verifyMaskedPixels(base, maskRaster, output, 'face/alpha corruption')).toThrow();
  });
  it('decodes a current real atlas without inventing alpha or dimensions', () => {
    const path = manifest.characters[ids[0]].animations.idle.image, raster = decodePNG(path);
    expect([raster.width, raster.height]).toEqual(pngSize(path));
    let visible = 0, transparent = 0;
    for (let at = 3; at < raster.data.length; at += 4) { if (raster.data[at] > 8) visible++; if (!raster.data[at]) transparent++; }
    expect(visible).toBeGreaterThan(0); expect(transparent).toBeGreaterThan(0);
  });
});

describe('optional modular manifest ingestion audit', () => {
  it('validates supplied layers and all per-pose slot coverage without requiring absent metadata yet', async () => {
    const { lib } = await load(manifest), pending: string[] = [], coverage: Record<string, { identities: number; modular: number; slots: string[] }> = {};
    const legacyPixels = new Set(Object.values(manifest.characters).flatMap(c => Object.values(c.animations)
      .filter(a => legacyBody(a.image)).map(a => a.image)));
    for (const id of ids) {
      const source = manifest.characters[id], c = lib.get(id), rig = id === 'shipwrecked_soul' ? 'humanoid' : retained.characters[id].rig;
      const group = coverage[rig] ??= { identities: 0, modular: 0, slots: [] }; group.identities++;
      if (!declared(source)) { pending.push(id); continue; }
      group.modular++;
      const slotNames = new Set([...Object.keys(source.equipmentSlots ?? {}), ...Object.values(source.animations).flatMap(a => Object.keys(a.anchors ?? {}))]);
      group.slots = [...new Set([...group.slots, ...slotNames])].sort();
      expect(slotNames.size, id + ': modular identity needs authored slots').toBeGreaterThan(0);
      const usableSlots = [...slotNames].filter(slot => {
        const fallback = source.equipmentSlots?.[slot];
        return (Array.isArray(fallback) ? fallback.some(Boolean) : !!fallback)
          || Object.values(source.animations).some(a => a.anchors?.[slot]?.some(row => row.some(Boolean)));
      });
      expect(usableSlots.length, id + ': all-null anchors cannot establish modular slot coverage').toBeGreaterThan(0);
      const actions = new Set(['idle', 'ready', 'run', ...Object.entries(c.aliases).filter(([n, target]) => !legacyClip(n) && !legacyClip(target) && !n.endsWith('_unarmed')).map(([n]) => n),
        ...Object.values(c.jointAnimations ?? {}).flatMap(a => Object.keys(a))]);
      for (const action of actions) {
        const plain = lib.animation(c, action), sheet = c.anims.get(plain)!;
        expect(legacyClip(plain) || legacyBody(source.animations[plain].image) || legacyPixels.has(source.animations[plain].image), id + '/' + action + ': retained equipped body selected').toBe(false);
        const referenced = [source.jointAttachment, ...Object.values(source.attachmentAliases ?? {}), ...(source.equipmentLayers ?? []).map(layer => layer.id)]
          .filter((name): name is string => !!name).map(name => source.attachmentAliases?.[name] ?? name)
          .filter(name => manifest.attachments?.[name]?.jointLayer);
        const gearChoices = [undefined, ...new Set(referenced)];
        for (const attachment of gearChoices) {
          const explicit: SpriteLayerOptions[] | undefined = attachment && rig !== 'humanoid'
            ? [{ id: attachment, slot: [...slotNames][0], kind: 'accessory' }] : undefined;
          lib.clear(); lib.begin(0); lib.actor(1, id, action, 0, 0, 0, 0, undefined, 0, 1, 0, { attachment: explicit ? undefined : attachment, layers: explicit });
          const body = lib.draws[0];
          expect(body.id, id).toBe(id); expect(body.character, id).toBe(c); expect(c.anims.get(body.anim)).toBe(body.sheet);
          expect(legacyClip(body.anim) || legacyPixels.has(source.animations[body.anim].image), id + ': equipment must not select retained body pixels').toBe(false);
          if (body.anim !== plain) {
            const weapon = lib.draws.find(draw => draw.jointTo && (draw.layer?.kind ?? 'weapon') === 'weapon');
            const family = weapon && (weapon.character.attachmentFamily ?? weapon.id);
            const permitted = Object.values(family ? c.jointAnimations?.[family] ?? {} : {}).map(clip =>
              resolveAnim(name => c.anims.has(name) && !legacyClip(name), clip,
                Object.fromEntries(Object.entries(c.aliases).filter(([key, target]) => !legacyClip(key) && !legacyClip(target)))));
            expect(permitted, id + ': only an explicit same-identity family map may change the painted pose').toContain(body.anim);
          }
          // Every frame/direction is sampled, including null/occluded anchors.
          for (let frame = 0; frame < body.sheet.frames; frame++) {
            body.frame = frame;
            for (let camera = 0; camera < 8; camera++) expect(() => emit(lib, camera), id + '/' + body.anim + '/' + frame + ': camera ' + camera).not.toThrow();
          }
        }
        if (strict && ['idle', 'ready', 'run'].includes(action)) {
          expect(rowsOf(source.animations[plain]), id + ': modular release needs eight real body rows').toBe(8);
          expect(c.mirror).toBe(false); expect([...c.order].sort()).toEqual([...DIRS].sort());
        }
        expect(sheet, id + '/' + action).toBeTruthy();
      }
    }
    console.log('SPRITE_MODULAR_ROSTER_COVERAGE ' + JSON.stringify({ roster: ids.length, strict, pendingIdentities: pending, byRig: coverage,
      note: 'Declared slot names are open-ended. Fixture capability is not authored-art approval. Masks cannot automatically certify semantic face placement.' }));
    if (strict) expect(pending, 'all 90 identities must have species-appropriate modular metadata').toEqual([]);
    lib.dispose();
  }, 120000);

  // The final strict all-roster audit measured ~145s: it fingerprints every
  // selected direction/pose and byte-checks every hostile recolor, including
  // the larger book-cover viewports. Allow a bounded 240s without dropping any
  // identity, atlas, clip, mask, pixel-protection or strict-coverage assertion.
  it('checks selected body identity/direction/pose pixels and every declared recolor mask', async () => {
    const { lib, make } = await load(manifest), owners = new Map<string, string>(); let checked = 0, checkedBodies = 0;
    const atlases = new Map<string, { id: string; source: ManifestChar; name: string; a: ManifestAnimation }[]>();
    const paintedIds: string[] = [], regionKeys = new Set<string>();
    for (const id of ids) {
      const source = manifest.characters[id];
      if (!declared(source) && !newBody(source) && !Object.values(source.animations).some(a => a.recolorMask)) continue;
      if (newBody(source)) paintedIds.push(id);
      const selected = new Set(['idle', 'run'].map(name => lib.animation(lib.get(id), name)));
      const paintedAliases = Object.fromEntries(Object.entries(source.animationAliases ?? {}).filter(([key, value]) => !legacyClip(key) && !legacyClip(value)));
      for (const family of Object.values(source.jointAnimations ?? {})) for (const clip of Object.values(family))
        selected.add(resolveAnim(n => !!source.animations[n] && !legacyClip(n), clip, paintedAliases));
      // All explicitly masked canonical clips, never retained equipped bakes.
      for (const [name, a] of Object.entries(source.animations)) if (!legacyClip(name) && (a.recolorMask || a.image.startsWith('directional/'))) selected.add(name);
      for (const name of selected) {
        const a = source.animations[name];
        expect(legacyBody(a.image), id + '/' + name).toBe(false);
        const regionKey = id + ':' + JSON.stringify([a.image, clipRects(source, a), a.recolorMask ?? null]);
        if (regionKeys.has(regionKey)) continue; regionKeys.add(regionKey);
        const entries = atlases.get(a.image) ?? []; entries.push({ id, source, name, a }); atlases.set(a.image, entries);
      }
    }
    for (const [image, entries] of atlases) {
      const base = decodePNG(image);
      for (const { id, source, name, a } of entries) {
        const rects = clipRects(source, a), normal: string[][] = [], mirrored: string[][] = [];
        for (const [row, frames] of rects.entries()) {
          const poses = frames.map(rect => crop(base, rect)); normal.push(poses.map(pose => visiblePose(pose))); mirrored.push(poses.map(pose => visiblePose(pose, true)));
          if (/^(idle|run)(?:_unarmed)?$/.test(name)) {
            expect(new Set(normal[row]).size, id + '/' + name + ': static, translated or duplicated animation poses').toBe(a.frames);
            expect(a.frames, id + '/' + name + ': authored animation needs more than one pose').toBeGreaterThan(1);
          }
        }
        const signatures = new Set<string>();
        for (let row = 0; row < normal.length; row++) {
          const signature = [...normal[row]].sort().join(':'), mirrorSignature = [...mirrored[row]].sort().join(':');
          expect(signatures.has(signature), id + '/' + name + ': duplicate/mirrored direction ' + row).toBe(false);
          signatures.add(signature); signatures.add(mirrorSignature);
        }
        const fingerprint = createHash('sha256').update(normal.map(row => [...row].sort().join(':')).sort().join('|')).digest('hex');
        expect(owners.get(fingerprint) ?? id, id + ': another identity owns this body').toBe(id); owners.set(fingerprint, id); checkedBodies++;
        if (!a.recolorMask) continue;
        const mask = decodePNG(a.recolorMask), rasters = new Map([[a.image, base], [a.recolorMask, mask]]);
        expect([mask.width, mask.height], id + '/' + name + ': mask atlas geometry').toEqual([base.width, base.height]);
        canvasStub(path => rasters.get(path) ?? decodePNG(path));
        const skinId = lib.skin(id, 'qa-mask-' + checked, hostileRecolor), before = make.mock.calls.length;
        void lib.get(skinId).anims.get(name)!.tex;
        const output = (make.mock.calls[before][0] as PixelCanvas).pixels!;
        verifyMaskedPixels(base, mask, output, id + '/' + name);
        for (const [row, frames] of rects.entries()) for (const [frame, rect] of frames.entries())
          // Conservative death/fall masks may intentionally protect the entire
          // pose. Atlas-level positive clothing coverage remains mandatory.
          verifyMaskedPixels(crop(base, rect), crop(mask, rect), crop({ ...base, data: output }, rect).data, id + '/' + name + '/' + row + '/' + frame, false);
        checked++;
        lib.chars.delete(skinId); make.mockClear();
      }
    }
    console.log('SPRITE_MODULAR_MASK_COVERAGE ' + JSON.stringify({ checkedBodyClips: checkedBodies, checkedBodyAtlases: atlases.size,
      newPaintedIdentities: paintedIds.length, checkedMaskedClips: checked, strictBodyPixels,
      note: 'Only body pixels establish identity, never shared gear. Byte-exact outside-mask/alpha protection; semantic face-mask placement needs authored review.' }));
    if (strictBodyPixels) {
      expect(paintedIds, 'All 90 painted identities, including the new original Mission Three NPC, require independent pixel audits').toHaveLength(90);
      expect(paintedIds).not.toContain('orc_grunt');
      expect(checkedBodies).toBeGreaterThanOrEqual(178);
    }
    lib.dispose();
  }, Math.min(600000, Math.max(240000, Number(env.BARBELO_SPRITE_AUDIT_TIMEOUT_MS) || 240000)));
});

describe('generated garment assets before modular manifest attachment', () => {
  it('audits every actual mask, source hash, protected head/skin policy and hostile recolor without depending on equipment ingestion', async () => {
    const reportPath = 'art-source/directional-sprites/garment-mask-report.json';
    if (!existsSync(reportPath)) {
      expect(strictBodyPixels, 'Strict body ingestion needs the garment-mask report').toBe(false); return;
    }
    const report = readJSON(reportPath), packing = readJSON('art-source/directional-sprites/packing-report.json');
    expect(report.schema).toBe('garment-mask-v1');
    const bookPath = 'art-source/book-cover-sprites/packing-report.json';
    if (existsSync(bookPath)) {
      const book = readJSON(bookPath), masks = readJSON('art-source/book-cover-sprites/garment-mask-report.json');
      expect(book.schema).toBe('book-cover-sprites-v1'); expect(masks.schema).toBe('garment-mask-v1');
      const replace = (records: any[], current: any[]) => {
        let replaced = 0;
        const selected = records.map(r => {
          if (!['christian', 'natalie'].includes(r.character)) return r;
          const matches = current.filter(p => p.id === r.id && p.character === r.character);
          expect(matches, r.id + ': exactly one required current book-cover record').toHaveLength(1);
          replaced++; return matches[0];
        });
        expect(replaced, 'Only the two locomotion/combat pairs overlay historical receipts').toBe(4);
        return selected;
      };
      // Replace exactly four current atlases in memory. Historical evidence and
      // the all-roster hash/pixel/count assertions below remain unchanged.
      packing.images = replace(packing.images, book.images);
      report.records = replace(report.records, masks.records);
    }
    const expected = packing.images.filter((r: any) => retained.characters[r.character].rig === 'humanoid');
    expect(report.records.map((r: any) => r.id).sort(), 'Every packed humanoid atlas needs its own mask')
      .toEqual(expected.map((r: any) => r.id).sort());
    const atlasOwners = new Set<string>(), characters = new Set<string>();
    let checkedCells = 0, intentionalProtectedPoses = 0, maskedPixels = 0, attachedClips = 0;
    for (const record of report.records) {
      const label = record.id, packed = expected.find((r: any) => r.id === record.id);
      expect(packed, label).toBeTruthy(); expect(record.character, label).toBe(packed.character);
      expect(retained.characters[record.character].rig, label).toBe('humanoid');
      expect(atlasOwners.has(record.image), label + ': no mask substituted between identities').toBe(false); atlasOwners.add(record.image);
      expect(record.bodyImage, label + ': exact source atlas').toBe(packed.image);
      expect(createHash('sha256').update(pngBytes(record.bodyImage)).digest('hex'), label + ': original body hash').toBe(record.bodySha256);
      expect(record.bodySha256, label + ': current packed body receipt').toBe(packed.sha256);
      expect(createHash('sha256').update(pngBytes(record.image)).digest('hex'), label + ': mask provenance hash').toBe(record.sha256);
      const base = decodePNG(record.bodyImage), mask = decodePNG(record.image);
      expect([mask.width, mask.height], label + ': mask geometry').toEqual([base.width, base.height]);
      const fw = packed.frameWidth, fh = packed.frameHeight, columns = packed.layout.columns;
      expect([base.width, base.height], label + ': whole original grid').toEqual([fw * columns, fh * 8]);
      expect(record.cells, label + ': all direction/pose mask cells').toHaveLength(columns * 8);
      const bodyHeight = packed.normalizedIdleBodyHeight * fh; expect(Number.isFinite(bodyHeight) && bodyHeight > 0, label).toBe(true);
      let selected = 0, protectedPixels = 0, coverageOutsideBody = 0, neutralRgbMismatch = 0, exposedMaterialMismatch = 0;
      for (let at = 0; at < base.data.length; at += 4) {
        const a = base.data[at + 3], ma = mask.data[at + 3];
        if (ma > a) coverageOutsideBody++;
        if (ma) { selected++; if (mask.data[at] !== 255 || mask.data[at + 1] !== 255 || mask.data[at + 2] !== 255) neutralRgbMismatch++; }
        else if (a) protectedPixels++;
        // Fully opaque samples avoid browser premultiplication roundoff at
        // antialiased edges while independently enforcing the packer's exposed
        // skin, neutral bright hair and near-black eye/material exclusions.
        if (ma && a === 255) {
          const r = base.data[at], g = base.data[at + 1], b = base.data[at + 2];
          if (r > 90 && r > g * 1.13 && g > b * 1.12
            || g > r * 1.08 && g > b * 1.08
            || Math.min(r, g, b) > 130 && Math.max(r, g, b) - Math.min(r, g, b) < 40
            || Math.max(r, g, b) < 35) exposedMaterialMismatch++;
        }
      }
      expect(coverageOutsideBody, label + ': mask cannot invent/expand alpha').toBe(0);
      expect(neutralRgbMismatch, label + ': neutral control mask').toBe(0);
      expect(exposedMaterialMismatch, label + ': exposed skin, bright hair and near-black identity material must remain protected').toBe(0);
      expect(selected, label + ': declared selected count').toBe(record.selectedPixels);
      expect(protectedPixels, label + ': declared protected count').toBe(record.protectedPixels);
      const cellKeys = new Set<string>();
      for (const cell of record.cells) {
        const key = cell.row + '/' + cell.column; expect(cellKeys.has(key), label + ': duplicate pose coverage').toBe(false); cellKeys.add(key);
        expect(cell.row >= 0 && cell.row < 8 && cell.column >= 0 && cell.column < columns, label + '/' + key).toBe(true);
        const rect = [cell.column * fw, cell.row * fh, fw, fh], pose = crop(base, rect), region = crop(mask, rect);
        let top = fh, bottom = -1, left = fw, right = -1, count = 0, forbidden = 0;
        for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) if (pose.data[(y * fw + x) * 4 + 3] > 32) {
          top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
        }
        const headUntil = top + bodyHeight * .34, center = (left + right) / 2;
        expect(cell.protectedHeadUntil, label + '/' + key + ': independently measured head protection').toBeCloseTo(headUntil, 6);
        expect(cell.standing, label + '/' + key + ': no standing-body crop of a lying pose').toBe(bottom - top > bodyHeight * .62);
        for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
          const at = (y * fw + x) * 4; if (!region.data[at + 3]) continue; count++;
          if (!cell.standing || y < headUntil || y > Math.min(bottom - 2, top + bodyHeight * .87) || Math.abs(x - center) >= bodyHeight * .24) forbidden++;
        }
        expect(forbidden, label + '/' + key + ': head/peripheral hands/lying body must remain protected').toBe(0);
        expect(count, label + '/' + key + ': actual selected mask pixels').toBe(cell.selectedPixels);
        if (!count) intentionalProtectedPoses++; checkedCells++;
      }
      const char: ManifestChar = { frameWidth: fw, frameHeight: fh, directionOrder: [...DIRS], animations: {
        idle: { image: record.bodyImage, frames: columns, rows: 8, recolorMask: record.image } } };
      // The actual runtime compositor is tested against real pixels, with only
      // a temporary in-memory mask reference while main's manifest is pending.
      const { lib, make } = await load({ characters: { [record.character]: char } }, new Map(), [record.character]);
      canvasStub(path => path === record.bodyImage ? base : path === record.image ? mask : decodePNG(path));
      const skin = lib.get(lib.skin(record.character, 'qa-generated-garment', hostileRecolor)); void skin.anims.get('idle')!.tex;
      const output = (make.mock.calls[0][0] as PixelCanvas).pixels!;
      verifyMaskedPixels(base, mask, output, label);
      for (const cell of record.cells) {
        const rect = [cell.column * fw, cell.row * fh, fw, fh];
        verifyMaskedPixels(crop(base, rect), crop(mask, rect), crop({ ...base, data: output }, rect).data, label + '/' + cell.row + '/' + cell.column, false);
      }
      attachedClips += Object.values(manifest.characters[record.character].animations).filter(a => a.image === record.bodyImage && a.recolorMask === record.image).length;
      maskedPixels += selected; characters.add(record.character); lib.dispose();
    }
    console.log('SPRITE_GENERATED_GARMENT_PIXEL_COVERAGE ' + JSON.stringify({ maskAtlases: report.records.length, identities: characters.size,
      checkedCells, intentionalProtectedPoses, maskedPixels, attachedManifestClips: attachedClips, strictBodyPixels,
      note: 'Original body/alpha, protected upper-head region, peripheral hands and conservative all-protected poses checked. Semantic face placement still requires main visual review; temporary test references are not runtime ingestion.' }));
    if (strictBodyPixels) { expect(characters.size).toBe(84); expect(report.records).toHaveLength(116); }
  }, Math.min(600000, Math.max(240000, Number(env.BARBELO_SPRITE_AUDIT_TIMEOUT_MS) || 240000)));
});
