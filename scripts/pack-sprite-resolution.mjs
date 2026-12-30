// Mechanical, deterministic runtime variants. Original artwork/manifest stay read-only.
// node scripts/pack-sprite-resolution.mjs [--analyze | --check] [--root <repo>]
// Regenerate AFTER integrating manifest/source changes. No stored timestamps or random IDs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePNG, encodePNG } from './pack-modular-weapons.mjs';

const LEVELS = { lowest: .25, low: .5 };
const SCRIPT = fileURLToPath(import.meta.url);
const CODEC = fileURLToPath(new URL('./pack-modular-weapons.mjs', import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
export const indexPayload = index => {
  const { indexSha256: _, ...payload } = index;
  return JSON.stringify(canonical(payload));
};
function imagePath(image) {
  assert.ok(typeof image === 'string' && /^[a-zA-Z0-9_./-]+\.png$/.test(image)
    && !image.startsWith('resolution/') && image.split('/').every(p => p && p !== '.' && p !== '..'), 'Unsafe original sprite path: ' + image);
  return image;
}
/** Read current per-clip rows/rectangles, including mixed 16/8-row identities.
 * Masks share their owning clip's exact source-coordinate cell geometry. */
export function collectSpriteLayouts(manifest) {
  assert.ok(manifest.characters && Object.keys(manifest.characters).length, 'Empty sprite manifest');
  const images = new Map();
  for (const [id, character] of Object.entries({ ...manifest.characters, ...manifest.attachments })) {
    for (const [name, animation] of Object.entries(character.animations)) {
      const fw = animation.frameWidth ?? character.frameWidth, fh = animation.frameHeight ?? character.frameHeight;
      const rows = animation.rows ?? animation.directions ?? 8, frames = animation.frames;
      const sr = animation.sourceRow ?? animation.rowOffset ?? 0, sc = animation.sourceColumn ?? animation.columnOffset ?? 0;
      assert.ok([fw, fh, rows, frames].every(n => Number.isInteger(n) && n > 0)
        && [sr, sc].every(n => Number.isInteger(n) && n >= 0), id + '/' + name + ': invalid cell geometry');
      if (animation.frameRects) assert.ok(animation.frameRects.length === rows
        && animation.frameRects.every(r => r.length === frames), id + '/' + name + ': incomplete rectangles');
      const rects = [];
      for (let row = 0; row < rows; row++) for (let frame = 0; frame < frames; frame++) {
        const rect = animation.frameRects?.[row]?.[frame] ?? [(sc + frame) * fw, (sr + row) * fh, fw, fh];
        assert.ok(rect.length === 4 && rect.every(Number.isFinite) && rect[0] >= 0 && rect[1] >= 0
          && rect[2] > 0 && rect[3] > 0, id + '/' + name + ': invalid rectangle');
        rects.push([...rect]);
      }
      for (const image of [animation.image, animation.recolorMask].filter(p => p !== undefined)) {
        imagePath(image);
        const cells = images.get(image) ?? new Map();
        for (const rect of rects) cells.set(rect.join(','), rect);
        images.set(image, cells);
      }
    }
  }
  return new Map([...images].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([image, cells]) => [image, [...cells.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2] || a[3] - b[3])]));
}
/** Exact rational box integration with premultiplied-alpha accumulation, then
 * straight RGBA output. No transparent RGB halos and no per-cell rescaling. */
export function downsampleAtlas(source, scale) {
  assert.ok(Object.values(LEVELS).includes(scale), 'Expected quarter or half resolution');
  const width = Math.max(1, Math.round(source.width * scale)), height = Math.max(1, Math.round(source.height * scale));
  assert.equal(source.rgba.length, source.width * source.height * 4, 'Invalid source RGBA');
  const rgba = Buffer.alloc(width * height * 4), area = source.width * source.height;
  for (let y = 0; y < height; y++) {
    const y0 = y * source.height, y1 = (y + 1) * source.height;
    for (let x = 0; x < width; x++) {
      const x0 = x * source.width, x1 = (x + 1) * source.width;
      let alpha = 0, red = 0, green = 0, blue = 0;
      for (let sy = Math.floor(y0 / height); sy < Math.ceil(y1 / height); sy++) {
        const wy = Math.min((sy + 1) * height, y1) - Math.max(sy * height, y0);
        for (let sx = Math.floor(x0 / width); sx < Math.ceil(x1 / width); sx++) {
          const wx = Math.min((sx + 1) * width, x1) - Math.max(sx * width, x0);
          const at = (sy * source.width + sx) * 4, weight = source.rgba[at + 3] * wx * wy;
          alpha += weight; red += source.rgba[at] * weight; green += source.rgba[at + 1] * weight; blue += source.rgba[at + 2] * weight;
        }
      }
      // Preserve any authored nonzero coverage, including a single faint tip or
      // mask pixel which would otherwise round below one alpha unit.
      const at = (y * width + x) * 4, a = alpha ? Math.max(1, Math.round(alpha / area)) : 0;
      if (a) { rgba[at] = Math.round(red / alpha); rgba[at + 1] = Math.round(green / alpha); rgba[at + 2] = Math.round(blue / alpha); rgba[at + 3] = a; }
    }
  }
  return { width, height, rgba };
}
/** Audit texels whose bilinear support crosses a cell perimeter. Never clear
 * genuine alpha to manufacture a gutter: this would erase narrow prop tips and
 * garment-mask coverage. Tight gutters require a per-frame sampling clamp;
 * whole-atlas mipmaps are NOT safe. Pixel data is left byte-for-byte intact. */
export function guardAtlasCells(image, sourceWidth, sourceHeight, rects) {
  const guarded = Buffer.alloc(image.width * image.height), sx = image.width / sourceWidth, sy = image.height / sourceHeight;
  const clear = (x, y) => { if (x >= 0 && y >= 0 && x < image.width && y < image.height) guarded[y * image.width + x] = 1; };
  for (const [x, y, w, h] of rects) {
    const left = x * sx, right = (x + w) * sx, top = y * sy, bottom = (y + h) * sy;
    // The support of a bilinear texel is one texel from its center, not half.
    for (const edge of [left, right]) for (let xx = Math.max(0, Math.floor(edge - 1.5)); xx <= Math.min(image.width - 1, Math.ceil(edge + .5)); xx++) {
      if (Math.abs(xx + .5 - edge) >= 1 - 1e-9) continue;
      for (let yy = Math.max(0, Math.floor(top - 1.5)); yy <= Math.min(image.height - 1, Math.ceil(bottom + .5)); yy++)
        if (yy + .5 > top - 1 && yy + .5 < bottom + 1) clear(xx, yy);
    }
    for (const edge of [top, bottom]) for (let yy = Math.max(0, Math.floor(edge - 1.5)); yy <= Math.min(image.height - 1, Math.ceil(edge + .5)); yy++) {
      if (Math.abs(yy + .5 - edge) >= 1 - 1e-9) continue;
      for (let xx = Math.max(0, Math.floor(left - 1.5)); xx <= Math.min(image.width - 1, Math.ceil(right + .5)); xx++)
        if (xx + .5 > left - 1 && xx + .5 < right + 1) clear(xx, yy);
    }
  }
  let unsafePixels = 0, unsafeAlpha = 0;
  for (let pixel = 0; pixel < guarded.length; pixel++) if (guarded[pixel]) {
    const a = image.rgba[pixel * 4 + 3];
    if (a) { unsafePixels++; unsafeAlpha += a; }
  }
  return { texels: 1, clearedPixels: 0, removedAlpha: 0, unsafePixels, unsafeAlpha, linearSafe: unsafePixels === 0 };
}
function validateRectangles(image, rects, label) {
  for (const [x, y, w, h] of rects) assert.ok(x + w <= image.width && y + h <= image.height, label + ': cell outside original atlas');
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const [x, y, w, h] = rects[i], [xx, yy, ww, hh] = rects[j];
    assert.ok(Math.min(x + w, xx + ww) <= Math.max(x, xx) || Math.min(y + h, yy + hh) <= Math.max(y, yy),
      label + ': overlapping clip rectangles cannot share cell sampling bounds');
  }
}
function cellHasInk(image, [x, y, w, h], sourceWidth = image.width, sourceHeight = image.height) {
  const sx = image.width / sourceWidth, sy = image.height / sourceHeight;
  for (let yy = Math.max(0, Math.floor(y * sy)); yy < Math.min(image.height, Math.ceil((y + h) * sy)); yy++)
    for (let xx = Math.max(0, Math.floor(x * sx)); xx < Math.min(image.width, Math.ceil((x + w) * sx)); xx++)
      if (image.rgba[(yy * image.width + xx) * 4 + 3]) return true;
  return false;
}
function atomicWrite(file, bytes) {
  if (existsSync(file) && readFileSync(file).equals(bytes)) return false;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file + '.tmp', bytes); renameSync(file + '.tmp', file); return true;
}
/** Only active manifest images and masks; aliases never create redundant PNGs.
 * Identical output PNGs share the first sorted source path within each level. */
export function packSpriteResolution(root, { analyze = false, check = false } = {}) {
  root = path.resolve(root);
  const manifestFile = path.join(root, 'assets/sprites/manifest.json'), manifestBytes = readFileSync(manifestFile);
  const layouts = collectSpriteLayouts(JSON.parse(manifestBytes.toString('utf8').replace(/^\uFEFF/, '')));
  const indexFile = path.join(root, 'assets/sprites/resolution/index.json');
  const provenance = { version: 1, manifestSha256: digest(manifestBytes), generatorSha256: digest(readFileSync(SCRIPT)), pngCodecSha256: digest(readFileSync(CODEC)) };
  if (check) {
    const index = JSON.parse(readFileSync(indexFile, 'utf8'));
    for (const [key, value] of Object.entries(provenance)) assert.equal(index[key], value, 'Stale sprite resolution index: ' + key);
    assert.equal(index.indexSha256, digest(indexPayload(index)), 'Sprite resolution index hash differs');
    assert.deepEqual(Object.keys(index.images).sort(), [...layouts.keys()].sort(), 'Manifest image coverage differs');
    const checked = new Set();
    for (const [image, rects] of layouts) {
      const source = readFileSync(path.join(root, 'assets/sprites', image)), entry = index.images[image];
      assert.equal(entry.sha256, digest(source), image + ': stale source hash');
      assert.equal(entry.layoutSha256, digest(JSON.stringify(rects)), image + ': stale source layout');
      assert.deepEqual([entry.width, entry.height], [source.readUInt32BE(16), source.readUInt32BE(20)], image + ': source dimensions differ');
      for (const [level, scale] of Object.entries(LEVELS)) {
        const v = entry.variants[level];
        assert.ok(v.image.startsWith('resolution/' + level + '/'), image + ': wrong variant level');
        imagePath(v.image.slice(('resolution/' + level + '/').length));
        assert.deepEqual([v.width, v.height, v.scale, v.scaleX, v.scaleY],
          [Math.max(1, Math.round(entry.width * scale)), Math.max(1, Math.round(entry.height * scale)), scale, v.width / entry.width, v.height / entry.height], image + ': invalid variant dimensions/scales');
        assert.equal(v.baseLevelOnly, true, image + ': missing filtering constraint');
        if (checked.has(v.image)) continue;
        const output = readFileSync(path.join(root, 'assets/sprites', v.image));
        assert.equal(v.sha256, digest(output), v.image + ': variant hash differs');
        assert.deepEqual([output.readUInt32BE(16), output.readUInt32BE(20)], [v.width, v.height], v.image + ': variant dimensions differ');
        checked.add(v.image);
      }
    }
    return { checked: layouts.size, outputs: checked.size, indexSha256: index.indexSha256 };
  }
  const images = {}, outputs = new Map(), inputHashes = new Map();
  const summary = { sources: layouts.size, outputs: 0, written: 0, sourceBytes: 0, variantBytes: 0, roundedSources: 0,
    sourceTextureBytes: 0, textureBytes: { lowest: 0, low: 0 }, clearedPixels: 0, unsafePixels: 0, unsafeImages: 0, emptyCells: [] };
  for (const [image, rects] of layouts) {
    const sourceBytes = readFileSync(path.join(root, 'assets/sprites', image)), source = decodePNG(sourceBytes), sha256 = digest(sourceBytes);
    validateRectangles(source, rects, image); inputHashes.set(image, sha256);
    const entry = { width: source.width, height: source.height, sha256, layoutSha256: digest(JSON.stringify(rects)), variants: {} };
    summary.sourceBytes += sourceBytes.length;
    summary.sourceTextureBytes += source.width * source.height * 4;
    if (source.width % 4 || source.height % 4) summary.roundedSources++;
    for (const [level, scale] of Object.entries(LEVELS)) {
      const output = downsampleAtlas(source, scale), guard = guardAtlasCells(output, source.width, source.height, rects);
      const empty = rects.filter(rect => cellHasInk(source, rect) && !cellHasInk(output, rect, source.width, source.height));
      if (empty.length) summary.emptyCells.push({ image, level, rectangles: empty });
      if (guard.unsafePixels) summary.unsafeImages++;
      summary.unsafePixels += guard.unsafePixels;
      summary.textureBytes[level] += output.width * output.height * 4;
      const png = encodePNG(output, [4]), hash = digest(png), key = level + '/' + hash;
      let variantImage = outputs.get(key);
      if (!variantImage) {
        variantImage = `resolution/${level}/${image}`; outputs.set(key, variantImage);
        summary.outputs++; summary.variantBytes += png.length;
        if (!analyze && atomicWrite(path.join(root, 'assets/sprites', variantImage), png)) summary.written++;
      }
      entry.variants[level] = { image: variantImage, width: output.width, height: output.height, sha256: hash,
        scale, scaleX: output.width / source.width, scaleY: output.height / source.height, baseLevelOnly: true, guard };
    }
    images[image] = entry;
  }
  // Refuse to publish an index with erased cells or inputs changed during packing.
  assert.ok(!summary.emptyCells.length, 'Downsampling erases nonempty source cells: ' + JSON.stringify(summary.emptyCells));
  assert.equal(digest(readFileSync(manifestFile)), provenance.manifestSha256, 'Manifest changed during packing; regenerate after integration');
  for (const [image, hash] of inputHashes) assert.equal(digest(readFileSync(path.join(root, 'assets/sprites', image))), hash, image + ': source changed during packing');
  const index = { ...provenance, images };
  index.indexSha256 = digest(indexPayload(index));
  if (!analyze) atomicWrite(indexFile, Buffer.from(JSON.stringify(index, null, 2) + '\n'));
  return { ...summary, indexSha256: index.indexSha256, baseLevelOnly: true };
}
if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT) {
  try {
    const args = process.argv.slice(2), rootAt = args.indexOf('--root');
    assert.ok(args.every((arg, i) => ['--analyze', '--check', '--root'].includes(arg) || i === rootAt + 1 && rootAt >= 0), 'Unknown pack-sprite-resolution argument');
    assert.ok(rootAt < 0 || args[rootAt + 1], '--root needs a directory');
    assert.ok(!(args.includes('--analyze') && args.includes('--check')), 'Choose --analyze OR --check');
    const root = rootAt < 0 ? fileURLToPath(new URL('../', import.meta.url)) : args[rootAt + 1];
    console.log(JSON.stringify(packSpriteResolution(root, { analyze: args.includes('--analyze'), check: args.includes('--check') }), null, 2));
  } catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; }
}
