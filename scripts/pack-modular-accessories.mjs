// Mechanical, lossless extraction of the user-authorized AI accessory atlas.
// node scripts/pack-modular-accessories.mjs [--source generated/modular-accessories-UUID.png]
// node scripts/pack-modular-accessories.mjs --self-test
// --analyze-only validates in memory and writes nothing. --self-test alone also writes nothing.
// Writes ONLY assets/sprites/modular-accessories/{accessory_*.png,*.json,index.json,packing-report.json}
// and screenshots/directional-review/modular-accessories-catalog.png.
// Never paints, rotates, mirrors, cleans alpha, generates poses, infers body/hand
// anchors, edits receipts/manifests/plans, or runs the separate roster reviewer.
// Prefer main's cleaned atlas when present; record the immutable raw hash and
// verify the existing cleanup receipt. This packer never performs cleanup.
// Every selected input RGBA pixel (even faint noise/hidden RGB) survives at 1:1.
// The threshold is used ONLY to measure layout/root candidates, never to cut ink.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
// Reuse the existing side-effect-free, strict PNG codec; do not duplicate or
// invoke the weapon packer, retained models, renderer, or any painting pipeline.
import { decodePNG, encodePNG } from './pack-modular-weapons.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INPUT = 'art-source/directional-sprites/generated';
const CLEANED = 'art-source/directional-sprites/cleaned';
const CLEANUP_REPORT = CLEANED + '/cleanup-report.json';
const OUTPUT = 'assets/sprites/modular-accessories';
const CATALOG = 'screenshots/directional-review/modular-accessories-catalog.png';
const DIRECTIONS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
const SCHEMA = 'modular-accessory-packing-v1';
const THRESHOLD = 16, PADDING = 2, REFERENCE_ACTOR_HEIGHT = 2.2;
// These are conservative size proposals, NOT measured body proportions or
// approvals. A single world-units-per-source-pixel value is used for all views.
const ITEMS = [
  { name: 'pouch', slot: 'waist', slots: ['waist'], root: 'upper-strap-band', heightRatio: .13 },
  { name: 'satchel', slot: 'back', slots: ['back', 'waist'], root: 'upper-strap-band', heightRatio: .18 },
  { name: 'scarf', slot: 'chest', slots: ['neck', 'shoulder', 'chest'], root: 'center', heightRatio: .19 },
  { name: 'pauldron', slot: 'shoulder', slots: ['shoulder'], root: 'center', heightRatio: .13 },
  { name: 'bracer', slot: 'hands', slots: ['hands_left', 'hands_right'], pairSlots: ['hands_left', 'hands_right'], root: 'center', heightRatio: .11 },
  { name: 'boot', slot: 'feet', slots: ['feet_left', 'feet_right'], pairSlots: ['feet_left', 'feet_right'], root: 'center', heightRatio: .14 },
  { name: 'collar', slot: 'neck', slots: ['neck'], root: 'center', heightRatio: .12 },
  { name: 'pendant', slot: 'chest', slots: ['neck', 'chest', 'core'], root: 'upper-chain-band', heightRatio: .075 },
];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const slash = value => value.replaceAll('\\', '/');
const json = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));

export function sourcePaths(specified, cleanedPresent) {
  const supplied = slash(specified);
  const source = /^(generated|cleaned)\//.test(supplied) ? 'art-source/directional-sprites/' + supplied : supplied;
  assert.match(source, /^art-source\/directional-sprites\/(generated|cleaned)\/modular-accessories-[0-9a-f-]{36}\.png$/i, 'Only a generated/cleaned accessory atlas is in scope');
  const rawSource = INPUT + '/' + path.basename(source), cleanedSource = CLEANED + '/' + path.basename(source);
  assert.ok(!source.startsWith(CLEANED + '/') || cleanedPresent, 'Explicit cleaned accessory source is missing');
  return { rawSource, cleanedSource, source: cleanedPresent ? cleanedSource : rawSource, usingCleaned: cleanedPresent };
}
export function cleanupEntryFor(report, paths, rawSha256, selectedSha256) {
  const entries = (report.files ?? []).filter(entry => entry.asset === paths.source);
  assert.equal(entries.length, 1, 'Need one existing cleanup receipt for the cleaned accessory atlas');
  const entry = entries[0];
  assert.equal(entry.source, paths.rawSource, 'Cleanup raw source mismatch');
  assert.equal(entry.sourceSha256, rawSha256, 'Cleanup raw source hash mismatch');
  assert.equal(entry.sha256, selectedSha256, 'Cleaned accessory hash does not match cleanup receipt');
  assert.equal(entry.recipe?.removeSyntheticChroma, true, 'Expected the main-approved remove-synthetic-chroma recipe');
  return entry;
}

function optionsFrom(args) {
  const options = { selfTest: false, analyzeOnly: false };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--self-test') options.selfTest = true;
    else if (args[i] === '--analyze-only') options.analyzeOnly = true;
    else if (args[i] === '--help') options.help = true;
    else if (args[i] === '--source') {
      assert.ok(args[i + 1] && !args[i + 1].startsWith('--'), '--source needs a value');
      options.source = args[++i];
    } else throw Error('Unknown option: ' + args[i]);
  }
  options.testOnly = options.selfTest && !options.source && !options.analyzeOnly;
  return options;
}
function inside(relative) {
  assert.ok(!path.isAbsolute(relative) && !path.win32.isAbsolute(relative), 'Expected project-relative path');
  assert.equal(path.posix.normalize(relative), relative, 'Noncanonical path');
  assert.ok(!relative.includes('\\') && relative !== '.' && !relative.startsWith('../'), 'Unsafe path');
  const full = path.resolve(ROOT, relative), delta = path.relative(ROOT, full);
  assert.ok(delta && delta !== '..' && !delta.startsWith('..' + path.sep) && !path.isAbsolute(delta), 'Path escapes project');
  return full;
}
async function noLinks(full) {
  for (let at = full; ; at = path.dirname(at)) {
    try { assert.ok(!(await fs.lstat(at)).isSymbolicLink(), 'Symlink/junction is not an input/output: ' + at); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (at === ROOT) break;
    assert.notEqual(path.dirname(at), at, 'Path outside project');
  }
}
async function atomicWrite(relative, bytes) {
  assert.ok(relative === CATALOG || relative.startsWith(OUTPUT + '/'), 'Output outside accessory scope');
  const full = inside(relative); await noLinks(full);
  await fs.mkdir(path.dirname(full), { recursive: true });
  const temporary = path.join(path.dirname(full), '.accessory-' + randomUUID() + '.tmp');
  try { await fs.writeFile(temporary, bytes, { flag: 'wx' }); await fs.rename(temporary, full); }
  finally { await fs.rm(temporary, { force: true }); }
}
function runs(projection) {
  const result = [];
  for (let at = 0; at < projection.length;) {
    if (!projection[at]) { at++; continue; }
    const start = at; let pixels = 0;
    while (at < projection.length && projection[at]) pixels += projection[at++];
    result.push({ start, end: at, extent: at - start, pixels });
  }
  return result;
}
function projections(image, rect = [0, 0, image.width, image.height], threshold = THRESHOLD) {
  const [sx, sy, w, h] = rect, rows = Array(h).fill(0), columns = Array(w).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (image.rgba[((sy + y) * image.width + sx + x) * 4 + 3] > threshold) { rows[y]++; columns[x]++; }
  return { rows, columns };
}
function measureAxis(projection) {
  const rawBands = runs(projection), minExtent = Math.max(4, Math.floor(projection.length / 100));
  const bands = rawBands.filter(b => b.extent >= minExtent);
  const cuts = [0, ...bands.slice(1).map((b, i) => Math.floor((bands[i].end + b.start) / 2)), projection.length];
  return { rawBands, majorBands: bands, minorBands: rawBands.filter(b => b.extent < minExtent), minExtent, cuts };
}
function ink(image, rect, threshold = 0) {
  const [sx, sy, w, h] = rect;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, pixels = 0, partial = 0, alphaSum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = image.rgba[((sy + y) * image.width + sx + x) * 4 + 3];
    if (a <= threshold) continue;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    pixels++; alphaSum += a; if (a < 255) partial++;
  }
  return { pixels, partialAlphaPixels: partial, alphaSum, bounds: pixels ? [x0, y0, x1 + 1, y1 + 1] : null };
}
function sourceCell(layout, column, row) {
  const x = layout.x.cuts[column], y = layout.y.cuts[row];
  return [x, y, layout.x.cuts[column + 1] - x, layout.y.cuts[row + 1] - y];
}
export function analyzeLayout(image) {
  const projected = projections(image), x = measureAxis(projected.columns), y = measureAxis(projected.rows);
  assert.equal(x.majorBands.length, 8, `Actual accessory ink columns: ${x.majorBands.length}, expected 8; no invented grid`);
  assert.equal(y.majorBands.length, 8, `Actual accessory ink rows: ${y.majorBands.length}, expected 8; no invented views`);
  assert.ok(!projected.rows[0] && !projected.rows.at(-1) && !projected.columns[0] && !projected.columns.at(-1), 'Main ink reaches source edge; cannot certify complete objects');
  for (const axis of [x, y]) for (let i = 1; i < axis.cuts.length - 1; i++) {
    const projection = axis === x ? projected.columns : projected.rows, cut = axis.cuts[i];
    assert.ok(!projection[cut - 1] && !projection[cut], 'Main ink crosses an automatic cut; needs source review');
  }
  const layout = { width: image.width, height: image.height, thresholdForMeasurementOnly: THRESHOLD,
    projectedInkRows: projected.rows, projectedInkColumns: projected.columns,
    nonzeroAlphaProjections: projections(image, undefined, 0), x, y, observedRows: y.majorBands.length, observedColumns: x.majorBands.length,
    rowsPerColumn: [], columnsPerRow: [], cells: [] };
  for (let col = 0; col < 8; col++) {
    const rect = [x.cuts[col], 0, x.cuts[col + 1] - x.cuts[col], image.height];
    const count = measureAxis(projections(image, rect).rows).majorBands.length;
    assert.equal(count, 8, `Column ${col + 1} has ${count} actual row bands`); layout.rowsPerColumn.push(count);
  }
  for (let row = 0; row < 8; row++) {
    const rect = [0, y.cuts[row], image.width, y.cuts[row + 1] - y.cuts[row]];
    // Use the full-image axis extent to avoid changing band classification just
    // because a single strip is short. Every item still needs its own core ink.
    const p = projections(image, rect), count = measureAxis(p.columns).majorBands.length;
    assert.equal(count, 8, `Row ${row + 1} has ${count} actual column bands`); layout.columnsPerRow.push(count);
    for (let col = 0; col < 8; col++) {
      const sourceRect = sourceCell(layout, col, row), all = ink(image, sourceRect), core = ink(image, sourceRect, THRESHOLD);
      assert.ok(core.pixels, `Blank accessory cell row ${row + 1}, column ${col + 1}`);
      layout.cells.push({ row, column: col, direction: DIRECTIONS[row], item: ITEMS[col].name, sourceRect, allAlpha: all, core });
    }
  }
  return layout;
}
function cropBytes(image, rect) {
  const [x, y, w, h] = rect, bytes = Buffer.alloc(w * h * 4);
  for (let row = 0; row < h; row++) {
    const start = ((y + row) * image.width + x) * 4;
    image.rgba.copy(bytes, row * w * 4, start, start + w * 4);
  }
  return bytes;
}
function visibleFingerprint(image, cell, mirrored = false) {
  const [sx, sy] = cell.sourceRect, [x0, y0, x1, y1] = cell.core.bounds, w = x1 - x0, h = y1 - y0;
  const bytes = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const source = ((sy + y0 + y) * image.width + sx + x0 + x) * 4;
    if (image.rgba[source + 3] <= THRESHOLD) continue;
    image.rgba.copy(bytes, (y * w + (mirrored ? w - 1 - x : x)) * 4, source, source + 4);
  }
  return hash(Buffer.concat([Buffer.from(`${w}:${h}:`), bytes]));
}
function rootCandidate(image, cell, method) {
  const [x0, y0, x1, y1] = cell.core.bounds;
  if (method === 'center') return { px: [(x0 + x1) / 2, (y0 + y1) / 2], method: 'visible-core bounding center (may lie in a transparent hole)' };
  const [sx, sy] = cell.sourceRect, bandEnd = y0 + Math.max(2, Math.ceil((y1 - y0) * .10));
  let weight = 0, weightedX = 0;
  for (let y = y0; y < bandEnd; y++) for (let x = x0; x < x1; x++) {
    const a = image.rgba[((sy + y) * image.width + sx + x) * 4 + 3];
    if (a <= THRESHOLD) continue; weight += a; weightedX += (x + .5) * a;
  }
  assert.ok(weight, 'No upper strap/chain band ink');
  return { px: [weightedX / weight, (y0 + bandEnd) / 2],
    method: method + ': alpha-weighted X in top 10% of visible core, band mid-Y; provisional art-only root', band: [y0, bandEnd] };
}
export function verifyExactCopy(source, packed, views) {
  const reconstructed = Buffer.alloc(source.rgba.length), coverage = new Uint8Array(source.width * source.height);
  for (const view of views) {
    const [sx, sy, w, h] = view.sourceRect, [dx, dy] = view.packedSourceRect;
    assert.equal(view.sourcePixelScale, 1, 'Every row must use the same lossless unit scale');
    for (let y = 0; y < h; y++) {
      const from = ((dy + y) * packed.width + dx) * 4, to = ((sy + y) * source.width + sx) * 4;
      assert.ok(packed.rgba.subarray(from, from + w * 4).equals(source.rgba.subarray(to, to + w * 4)), 'Packed crop changed original RGBA');
      packed.rgba.copy(reconstructed, to, from, from + w * 4);
      for (let x = 0; x < w; x++) { const p = (sy + y) * source.width + sx + x; assert.equal(coverage[p], 0, 'Overlapping source crop'); coverage[p] = 1; }
    }
  }
  return { reconstructed, coverage };
}
export function packAccessories(image, layout = analyzeLayout(image)) {
  const prepared = [], reconstructed = Buffer.alloc(image.rgba.length), coverage = new Uint8Array(image.width * image.height);
  for (let column = 0; column < ITEMS.length; column++) {
    const spec = ITEMS[column], id = 'accessory_' + spec.name;
    const cells = layout.cells.filter(c => c.column === column).sort((a, b) => a.row - b.row);
    const frameWidth = Math.max(...cells.map(c => c.sourceRect[2])) + PADDING * 2;
    const frameHeight = Math.max(...cells.map(c => c.sourceRect[3])) + PADDING * 2;
    const packed = { width: frameWidth, height: frameHeight * 8, rgba: Buffer.alloc(frameWidth * frameHeight * 8 * 4) };
    const maxCoreHeight = Math.max(...cells.map(c => c.core.bounds[3] - c.core.bounds[1]));
    const unitsPerPixel = REFERENCE_ACTOR_HEIGHT * spec.heightRatio / maxCoreHeight;
    const views = cells.map(cell => {
      const [sx, sy, w, h] = cell.sourceRect, row = cell.row;
      const dx = PADDING + Math.floor((frameWidth - PADDING * 2 - w) / 2);
      const dy = row * frameHeight + PADDING + Math.floor((frameHeight - PADDING * 2 - h) / 2);
      for (let y = 0; y < h; y++) {
        const start = ((sy + y) * image.width + sx) * 4;
        image.rgba.copy(packed.rgba, ((dy + y) * packed.width + dx) * 4, start, start + w * 4);
      }
      const root = rootCandidate(image, cell, spec.root), gripPx = [dx + root.px[0], dy - row * frameHeight + root.px[1]];
      const grip = { x: gripPx[0] / frameWidth, y: gripPx[1] / frameHeight, rotation: 0 };
      assert.ok([grip.x, grip.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1));
      const all = ink(packed, [0, row * frameHeight, frameWidth, frameHeight]);
      assert.equal(all.pixels, cell.allAlpha.pixels, 'Lost nonzero-alpha pixels');
      assert.equal(all.alphaSum, cell.allAlpha.alphaSum, 'Changed original alpha');
      assert.ok(all.bounds[0] >= PADDING && all.bounds[1] >= PADDING && all.bounds[2] <= frameWidth - PADDING && all.bounds[3] <= frameHeight - PADDING, 'Packed ink clipped into padding');
      return { direction: DIRECTIONS[row], row, frame: 0, sourceColumn: column, sourceRect: cell.sourceRect,
        sourcePixelScale: 1, packedSourceRect: [dx, dy, w, h], frameRect: [0, row * frameHeight, frameWidth, frameHeight],
        sourceInk: cell.allAlpha, measuredCore: cell.core, packedInk: all, cropRgbaSha256: hash(cropBytes(image, cell.sourceRect)),
        visiblePoseSha256: visibleFingerprint(image, cell), mirroredVisiblePoseSha256: visibleFingerprint(image, cell, true),
        sourceRootPx: [sx + root.px[0], sy + root.px[1]], rootInSourceCellPx: root.px, rootMeasurement: root,
        gripPx, pivot: [grip.x, grip.y], grip, rootSemanticApproval: 'pending', bodyAnchorProvided: false,
        visibleCoreWorldHeight: (cell.core.bounds[3] - cell.core.bounds[1]) * unitsPerPixel };
    });
    const duplicatePairs = [];
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++)
      if (views[a].visiblePoseSha256 === views[b].visiblePoseSha256 || views[a].mirroredVisiblePoseSha256 === views[b].visiblePoseSha256)
        duplicatePairs.push([DIRECTIONS[a], DIRECTIONS[b]]);
    assert.equal(duplicatePairs.length, 0, `${id}: duplicate/mirrored core views ${JSON.stringify(duplicatePairs)}; no fake eight-way coverage`);
    const png = encodePNG(packed), decoded = decodePNG(png);
    assert.ok(decoded.rgba.equals(packed.rgba), 'RGBA PNG round trip changed channels');
    const proof = verifyExactCopy(image, decoded, views);
    for (let p = 0; p < coverage.length; p++) if (proof.coverage[p]) {
      assert.equal(coverage[p], 0); coverage[p] = 1; proof.reconstructed.copy(reconstructed, p * 4, p * 4, p * 4 + 4);
    }
    const manifest = { frameWidth, frameHeight, worldHeight: frameHeight * unitsPerPixel, worldWidth: frameWidth * unitsPerPixel,
      pivot: [.5, .5], mirror: false, fullFrame: false, jointLayer: true, attachmentFamily: 'accessory_' + spec.name, directionOrder: DIRECTIONS,
      animations: { idle: { image: `modular-accessories/${id}.png`, frames: 1, fps: 1, loop: true,
        rows: 8, directions: 8, frameWidth, frameHeight, grips: views.map(v => [v.grip]) } } };
    const metadata = { schema: SCHEMA, version: 1, id, kind: 'accessory', item: spec.name, sourceColumn: column, sourceColumnNumber: column + 1,
      image: manifest.animations.idle.image, sha256: hash(png), width: packed.width, height: packed.height,
      frameWidth, frameHeight, frames: 1, rows: 8, directions: 8, directionOrder: DIRECTIONS, mirror: false, fullFrame: false,
      sourcePixelScale: 1, uniformScaleAllViews: true, alphaMode: 'original straight RGBA bytes; no thresholding or cleanup',
      worldHeight: manifest.worldHeight, worldWidth: manifest.worldWidth,
      sizeCalibration: { status: 'provisional', referenceActorHeight: REFERENCE_ACTOR_HEIGHT, maximumVisibleHeightRatio: spec.heightRatio,
        maxMeasuredCoreHeightPx: maxCoreHeight, worldUnitsPerSourcePixel: unitsPerPixel,
        basis: 'Largest alpha>16 core height across all eight views; whole-frame worldHeight includes transparent padding. Same world scale for every row.' },
      suggestedLayer: spec.pairSlots ? undefined : { id, slot: spec.slot, kind: 'accessory', showWhenUnarmed: true },
      suggestedLayers: (spec.pairSlots ?? [spec.slot]).map(slot => ({ id, slot, kind: 'accessory', showWhenUnarmed: true })),
      logicalInventorySlot: spec.slot, candidateBodySlots: spec.slots,
      requiredBodySlots: spec.pairSlots ?? [spec.slot], bodyAnchors: null, bodyAnchorsInferred: false, rootMethod: spec.root,
      gripVerified: false, artReviewStatus: 'pending', runtimeReady: false, selected: false,
      pixelChecks: { distinctCoreViews: new Set(views.map(v => v.visiblePoseSha256)).size, duplicateOrMirroredViewPairs: duplicatePairs,
        nativeCropRgbaExact: true, everyNonzeroAlphaPixelRetained: true, noGeneratedPoses: true,
        semanticFacingApproval: false, anatomyAndMaterialReview: 'Main visual inspection required; no anatomy detector/cropping was used' },
      views, manifest };
    prepared.push({ png, rgba: packed.rgba, metadata });
  }
  assert.ok(coverage.every(n => n === 1), 'Some original source pixels were omitted');
  assert.ok(reconstructed.equals(image.rgba), 'Full atlas RGBA reconstruction failed');
  return { prepared, proof: { originalRgbaSha256: hash(image.rgba), reconstructedRgbaSha256: hash(reconstructed),
    sourcePixels: image.width * image.height, copiedSourcePixels: coverage.length, allSourceRgbaPixelsCopiedExactlyOnce: true,
    nonzeroAlpha: ink(image, [0, 0, image.width, image.height]), sourcePixelsRescaled: 0, newPaintedPixels: 0,
    alphaPixelsChanged: 0, anatomyPixelsTrimmed: 0, transparentPaddingOnly: true } };
}

async function engineSchema(prepared) {
  // Bundle the real TypeScript validator entirely in memory. No Vite server,
  // dev-server interference, generated source file, or dependency cache writes.
  const { build } = await import('vite');
  const inputs = ['src/engine/render/sprites.ts', 'src/engine/render/direction.ts', 'src/engine/math.ts'];
  const before = await Promise.all(inputs.map(async asset => ({ asset, sha256: hash(await fs.readFile(inside(asset))) })));
  const built = await build({ root: ROOT, configFile: false, publicDir: false, logLevel: 'silent',
    build: { write: false, copyPublicDir: false, minify: false,
      lib: { entry: inside(inputs[0]), formats: ['es'], fileName: 'accessory-schema' } } });
  const chunks = (Array.isArray(built) ? built : [built]).flatMap(output => output.output);
  const entryChunk = chunks.find(chunk => chunk.type === 'chunk' && chunk.isEntry);
  assert.ok(entryChunk && chunks.filter(chunk => chunk.type === 'chunk').length === 1, 'Schema must bundle to one in-memory module');
  const { validateSheet } = await import('data:text/javascript;base64,' + Buffer.from(entryChunk.code).toString('base64'));
  for (const item of prepared) {
    const m = item.metadata, entry = m.manifest;
    validateSheet(m.id + '/idle', entry.animations.idle, entry, m.width, m.height);
    assert.ok(entry.jointLayer && !entry.fullFrame && !entry.mirror);
    assert.ok(entry.worldHeight > 0 && entry.worldHeight < REFERENCE_ACTOR_HEIGHT);
  }
  for (const input of before) assert.equal(hash(await fs.readFile(inside(input.asset))), input.sha256, 'Schema changed during validation; rerun');
  return { validator: 'src/engine/render/sprites.ts:validateSheet', entries: prepared.length, inputs: before,
    scope: 'Actual clip/row/direction/grip schema. Not body anchors, inventory activation, per-species fit or live rendering approval.' };
}
async function makeCatalog(prepared, sourceName) {
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
  try {
    const page = await browser.newPage();
    const result = await page.evaluate(async ({ items, sourceName, directions }) => {
      const images = [];
      for (const item of items) {
        const image = new Image(); image.src = 'data:image/png;base64,' + item.png; await image.decode(); images.push(image);
        if (image.width !== item.metadata.width || image.height !== item.metadata.height) throw Error('Native PNG dimensions changed');
      }
      const maxW = Math.max(...items.map(i => i.metadata.frameWidth)), maxH = Math.max(...items.map(i => i.metadata.frameHeight));
      const cellW = Math.max(170, maxW + 12), cellH = maxH + 12, left = 68, top = 114;
      const canvas = document.createElement('canvas'); canvas.width = left + 8 * cellW + 12; canvas.height = top + 8 * cellH + 66;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#10151d'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 23px sans-serif'; ctx.fillText('Modular accessories - eight-view CANDIDATE catalog', 16, 29);
      ctx.font = '14px monospace'; ctx.fillStyle = '#d5dce8'; ctx.fillText(sourceName, 16, 52);
      ctx.font = '13px sans-serif'; ctx.fillText('Exact source pixels at 1:1. Cyan + = provisional accessory-only root. No body anchors, rotation, mirroring or alpha cleanup.', 16, 74);
      const nativeChecks = [];
      for (let col = 0; col < items.length; col++) {
        const { metadata: m, rgba } = items[col], image = images[col], x = left + col * cellW;
        ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText(`C${col + 1} ${m.item}`, x + 5, 94);
        ctx.font = '11px sans-serif'; ctx.fillStyle = '#c8d3e2'; ctx.fillText(`${m.logicalInventorySlot}${m.pairable ? ' pair' : ''} | max ${(m.sizeCalibration.maximumVisibleHeightRatio * 100).toFixed(1)}% actor`, x + 5, 109);
        const probe = document.createElement('canvas'); probe.width = image.width; probe.height = image.height;
        const p = probe.getContext('2d', { willReadFrequently: true }); p.drawImage(image, 0, 0);
        const decoded = p.getImageData(0, 0, probe.width, probe.height).data;
        const original = Uint8Array.from(atob(rgba), c => c.charCodeAt(0)); let alphaMismatches = 0, opaqueRgbMismatches = 0;
        for (let at = 0; at < original.length; at += 4) {
          if (decoded[at + 3] !== original[at + 3]) alphaMismatches++;
          if (original[at + 3] === 255 && [0, 1, 2].some(c => decoded[at + c] !== original[at + c])) opaqueRgbMismatches++;
        }
        if (alphaMismatches || opaqueRgbMismatches) throw Error('Native preview decode differs: ' + m.id);
        nativeChecks.push({ id: m.id, decoded: true, alphaMismatches, opaqueRgbMismatches });
        for (let row = 0; row < 8; row++) {
          const y = top + row * cellH, ox = x + Math.floor((cellW - m.frameWidth) / 2), oy = y + Math.floor((cellH - m.frameHeight) / 2);
          for (let cy = 0; cy < cellH; cy += 12) for (let cx = 0; cx < cellW; cx += 12) {
            ctx.fillStyle = ((cx / 12 + cy / 12) & 1) ? '#29303a' : '#353e49'; ctx.fillRect(x + cx, y + cy, Math.min(12, cellW - cx), Math.min(12, cellH - cy));
          }
          ctx.imageSmoothingEnabled = false; ctx.drawImage(image, 0, row * m.frameHeight, m.frameWidth, m.frameHeight, ox, oy, m.frameWidth, m.frameHeight);
          const grip = m.views[row].gripPx, gx = ox + grip[0], gy = oy + grip[1];
          ctx.strokeStyle = '#53efff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(gx - 5, gy); ctx.lineTo(gx + 5, gy); ctx.moveTo(gx, gy - 5); ctx.lineTo(gx, gy + 5); ctx.stroke();
          ctx.strokeStyle = '#0d1725'; ctx.strokeRect(x + .5, y + .5, cellW - 1, cellH - 1);
        }
      }
      ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif';
      for (let row = 0; row < 8; row++) ctx.fillText(directions[row], 16, top + row * cellH + cellH / 2);
      ctx.font = '13px sans-serif'; ctx.fillStyle = '#e5d7b1';
      ctx.fillText(items.every(i => i.metadata.pixelChecks.semanticFacingApproval)
        ? 'MAIN ART APPROVED: eight angles, materials and complete edges. PENDING authored body anchors, roots, size, species fit and live occlusion.'
        : 'PENDING main review: actual facing, material coherence, complete edges, roots, size, species fit and occlusion.', 16, canvas.height - 42);
      ctx.fillStyle = '#ccd7e7'; ctx.fillText('Static accessory views only (one frame each). No gait, anatomy, all-90 slot coverage or release approval is certified here.', 16, canvas.height - 20);
      return { png: canvas.toDataURL('image/png').split(',')[1], width: canvas.width, height: canvas.height, nativeChecks };
    }, { items: prepared.map(i => ({ png: i.png.toString('base64'), rgba: i.rgba.toString('base64'), metadata: i.metadata })), sourceName, directions: DIRECTIONS });
    return { ...result, png: Buffer.from(result.png, 'base64') };
  } finally { await browser.close(); }
}

export async function selfTest() {
  const fixture = (columns = 8, rows = 8) => {
    const size = 32, image = { width: size * columns, height: size * rows, rgba: Buffer.alloc(size * columns * size * rows * 4) };
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) for (let y = 6; y < 25; y++) for (let x = 7; x < 24; x++) {
      const p = ((r * size + y) * image.width + c * size + x) * 4;
      image.rgba.set([20 + r * 25, 10 + c * 20, (x * 7 + y * 3) % 256, (x + y) % 3 === 0 ? 73 : 255], p);
    }
    image.rgba.set([31, 19, 7, 1], 0); // outer faint alpha is retained, not declared a ninth view
    image.rgba.set([41, 17, 9, 0], 4); // even hidden RGB must survive
    return image;
  };
  const image = fixture(), result = packAccessories(decodePNG(encodePNG(image, [0, 1, 2, 3, 4])));
  assert.equal(result.prepared.length, 8); assert.ok(result.proof.allSourceRgbaPixelsCopiedExactlyOnce);
  assert.equal(result.proof.originalRgbaSha256, hash(image.rgba));
  for (const item of result.prepared) {
    assert.equal(item.metadata.pixelChecks.distinctCoreViews, 8);
    assert.ok(item.metadata.views.every(v => v.sourcePixelScale === 1));
    const base = item.metadata.sizeCalibration.worldUnitsPerSourcePixel;
    for (const v of item.metadata.views) assert.equal(v.visibleCoreWorldHeight, (v.measuredCore.bounds[3] - v.measuredCore.bounds[1]) * base);
  }
  assert.throws(() => analyzeLayout(fixture(8, 7)), /Actual accessory ink rows: 7/);
  assert.throws(() => analyzeLayout(fixture(9, 8)), /Actual accessory ink columns: 9/);
  const blank = fixture();
  for (let y = 3 * 32; y < 4 * 32; y++) blank.rgba.fill(0, (y * blank.width + 2 * 32) * 4, (y * blank.width + 3 * 32) * 4);
  assert.throws(() => analyzeLayout(blank), /actual row bands|actual column bands|Blank accessory/);
  const edge = fixture(); edge.rgba[3] = 255;
  assert.throws(() => analyzeLayout(edge), /source edge/);
  const duplicate = fixture();
  for (let y = 0; y < 32; y++) duplicate.rgba.copy(duplicate.rgba, ((y + 32) * duplicate.width) * 4, (y * duplicate.width) * 4, (y * duplicate.width + 32) * 4);
  assert.throws(() => packAccessories(duplicate), /duplicate\/mirrored core views/);
  const mirror = fixture();
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const from = (y * mirror.width + x) * 4, to = ((y + 32) * mirror.width + 31 - x) * 4;
    mirror.rgba.copy(mirror.rgba, to, from, from + 4);
  }
  assert.throws(() => packAccessories(mirror), /duplicate\/mirrored core views/);
  const first = result.prepared[0], corrupt = decodePNG(first.png), rect = first.metadata.views[0].packedSourceRect;
  corrupt.rgba[(rect[1] * corrupt.width + rect[0]) * 4 + 3] ^= 1;
  assert.throws(() => verifyExactCopy(image, corrupt, first.metadata.views), /changed original RGBA/);
  assert.throws(() => inside('../manifest.json'), /Unsafe path/);
  assert.throws(() => inside('assets/../manifest.json'), /Noncanonical path/);
  const name = 'modular-accessories-3a9c5a53-52ca-45d4-a44a-901ae00bf0e7.png';
  const preferred = sourcePaths('generated/' + name, true);
  assert.equal(preferred.source, CLEANED + '/' + name);
  assert.equal(sourcePaths('generated/' + name, false).source, INPUT + '/' + name);
  assert.equal(sourcePaths('cleaned/' + name, true).rawSource, INPUT + '/' + name);
  assert.throws(() => sourcePaths('cleaned/' + name, false), /missing/);
  const cleanup = { source: preferred.rawSource, asset: preferred.source, sourceSha256: 'raw', sha256: 'clean', recipe: { removeSyntheticChroma: true } };
  assert.deepEqual(cleanupEntryFor({ files: [cleanup] }, preferred, 'raw', 'clean'), cleanup);
  assert.throws(() => cleanupEntryFor({ files: [cleanup] }, preferred, 'changed', 'clean'), /raw source hash mismatch/);
  assert.throws(() => cleanupEntryFor({ files: [cleanup] }, preferred, 'raw', 'changed'), /does not match cleanup receipt/);
  await engineSchema(result.prepared);
  const native = await makeCatalog(result.prepared, 'synthetic RGBA fixtures - NOT production art');
  assert.equal(native.nativeChecks.length, 8); // kept in memory; never publish fixture catalog
  console.log('PASS accessory self-test: exact RGBA/all filters/partial alpha/hidden RGB, full-source reconstruction, fixed per-item scale, real engine schema/native PNG decode; cleaned preference/raw fallback and cleanup hash provenance; missing/extra grid, blank cell, edge clip, repeated/mirrored view, alpha corruption and path-escape rejection. No files written.');
}

async function pack(options) {
  let source;
  if (options.source) {
    source = options.source;
  } else {
    await noLinks(inside(INPUT));
    const choices = (await fs.readdir(inside(INPUT))).filter(name => /^modular-accessories-[0-9a-f-]{36}\.png$/i.test(name));
    assert.equal(choices.length, 1, 'Choose --source explicitly when zero/multiple accessory atlases exist'); source = INPUT + '/' + choices[0];
  }
  // Validate the explicit input before resolving or touching its filesystem path.
  const candidate = sourcePaths(source, true), cleanedPath = inside(candidate.cleanedSource);
  await noLinks(cleanedPath);
  let cleanedPresent;
  try { assert.ok((await fs.stat(cleanedPath)).isFile(), 'Cleaned accessory source is not a file'); cleanedPresent = true; }
  catch (error) { if (error.code !== 'ENOENT') throw error; cleanedPresent = false; }
  const paths = sourcePaths(source, cleanedPresent); source = paths.source;
  const receiptPath = 'art-source/directional-sprites/receipt-parts/' + path.basename(source, '.png') + '.json';
  await noLinks(inside(source)); await noLinks(inside(paths.rawSource)); await noLinks(inside(receiptPath));
  const sourceBytes = await fs.readFile(inside(source)), rawBytes = await fs.readFile(inside(paths.rawSource)), receiptBytes = await fs.readFile(inside(receiptPath));
  const sourceSha256 = hash(sourceBytes), receiptSha256 = hash(receiptBytes), receipt = json(receiptBytes);
  const rawSourceSha256 = hash(rawBytes);
  assert.ok([paths.rawSource, paths.cleanedSource].includes(receipt.asset), 'Receipt asset does not match this raw/cleaned source family'); assert.equal(receipt.id, 'modular-accessories');
  assert.equal(receipt.kind, 'equipment-art'); assert.equal(receipt.columns, 8); assert.equal(receipt.rows, 8);
  let cleanup = null;
  if (paths.usingCleaned) {
    await noLinks(inside(CLEANUP_REPORT));
    const bytes = await fs.readFile(inside(CLEANUP_REPORT)), entry = cleanupEntryFor(json(bytes), paths, rawSourceSha256, sourceSha256);
    cleanup = { report: CLEANUP_REPORT, reportSha256AtRead: hash(bytes), entry };
  }
  const image = decodePNG(sourceBytes), rawImage = decodePNG(rawBytes);
  assert.deepEqual([image.width, image.height], [rawImage.width, rawImage.height], 'Accessory cleanup changed source geometry; explicit calibration required');
  const layout = analyzeLayout(image), { prepared, proof } = packAccessories(image, layout);
  proof.inputSource = source;
  proof.comparedAgainst = 'Selected input RGBA, not the pre-cleanup raw atlas';
  // Main's full-resolution packed boot review superseded the downsized catalog
  // concern: E points RIGHT. Approval belongs only to this exact source family.
  const reviewed = rawSourceSha256 === '0e649e34253f84caf1180db0125810d274cbb1f6c95ac2c1d7d8f7db99705783'
    && sourceSha256 === '19ab3077974b9d7c6c7d82790163fa9f1d9486f84c0d6234256a2360a9761a4b';
  for (const item of prepared) {
    const m = item.metadata;
    if (reviewed) {
      m.artReviewStatus = 'main-approved-material-angle-complete-edges';
      m.pixelChecks.semanticFacingApproval = true;
      m.pixelChecks.anatomyAndMaterialReview = 'Main personally approved full catalog material, angle and complete edges; packed boot E/right confirmed at full eight-row resolution.';
      m.artReview = { authority: 'User/main personal visual review', materialAndAngleApproved: true,
        completeEdgesApproved: true, rootAndLiveFitApproved: false,
        supersedes: 'Earlier downsized-catalog boot E-row misread retracted; no boot repair required.' };
    }
    if (m.item === 'boot' || m.item === 'bracer') {
      m.manifest.pairable = reviewed; m.pairable = reviewed;
      m.pairingReview = { genericIndividualPropApproved: reviewed, requiredBodySlots: m.requiredBodySlots,
        bodyAnchorsProvided: false, productionPairFitApproved: false, mirroringPermitted: false,
        activation: 'Pairable declares prop capability only. Engine inventory gate still requires two distinct authored limb anchors; roots, scale and live fit remain provisional.' };
    }
  }
  const schema = await engineSchema(prepared), catalog = await makeCatalog(prepared, (paths.usingCleaned ? 'cleaned/' : 'generated/') + path.basename(source));
  const generatedAt = new Date().toISOString();
  const provenance = { method: 'Byte-for-byte native RGBA cell extraction of the AI-painted atlas. Full measured cells retained; transparent padding added. No retained-model bakes, new painted pixels or pose generation.',
    source, sourceSha256, rawSource: paths.rawSource, rawSourceSha256, usingCleaned: paths.usingCleaned, cleanup,
    receiptPath, receiptSha256, receiptId: receipt.id, sourceReviewStatus: receipt.reviewStatus ?? null,
    sourceSelected: receipt.selected ?? null, sourceDimensions: [image.width, image.height], sourcePixelScale: 1,
    note: 'Receipt remains untouched. Exact source family has main material/angle/edge approval; body anchors, roots, size and live fit remain provisional. No runtime manifest/inventory/body anchors were changed.' };
  for (const item of prepared) item.metadata.provenance = provenance;
  const candidateSlots = [...new Set(ITEMS.flatMap(s => s.slots))].sort();
  const index = { schema: SCHEMA, version: 1, generatedAt, selected: false, reviewStatus: reviewed ? 'art-approved-live-fit-pending' : 'pending', provenance,
    attachments: Object.fromEntries(prepared.map(i => [i.metadata.id, i.metadata.manifest])),
    suggestedEquipmentLayers: Object.fromEntries(prepared.map(i => [i.metadata.id, i.metadata.suggestedLayers])),
    blockedAttachments: {},
    integration: { activation: 'Main only after catalog/root/size/species/occlusion review. This sidecar is not selected or merged into the runtime manifest.',
      anchors: 'Use main-authored per-direction/per-frame body slots; grips/pivots here are accessory-local normalized coordinates, never guessed hands.',
      static: 'One independent authored accessory frame per view; body gait/animation remains independent. No duplicate gait frames are invented.',
      layerFormat: 'suggestedEquipmentLayers maps attachment ID to layer[]; boots and bracers require two separate feet_left/right or hands_left/right slots. No reflected artwork.',
      pairing: 'pairable=true is reviewed individual-prop capability, not body fit certification. Engine requires both distinct authored anchors; no production anchors supplied.',
      species: 'Collar proposes neck, pendant also core. No jaw/head/weapon artwork, species fit, production pair fit or all-90 coverage is supplied by this atlas.' } };
  const report = { schema: SCHEMA, version: 1, generatedAt, analyzeOnly: options.analyzeOnly, provenance, layout, exactPixelProof: proof,
    coordinates: { origin: 'top-left pixel corners', sourceRect: '[x,y,width,height] in original atlas', frameRect: '[x,y,width,height] in packed atlas',
      gripPx: 'within one packed direction frame, NOT whole atlas', pivotAndGrip: 'normalized [0,1] within one direction frame',
      sourceRootPx: 'absolute original atlas pixels', rootInSourceCellPx: 'relative to complete source cell', rotation: '0 radians; no rotation or guessed anatomy',
      scale: 'sourcePixelScale is exactly 1 in all rows; worldHeight/worldWidth include frame padding' },
    engineSchema: schema, nativePreview: { width: catalog.width, height: catalog.height, checks: catalog.nativeChecks },
    catalog: CATALOG, coverage: { items: prepared.length, views: prepared.length * 8, rows: 8, columns: 8, authoredFramesPerView: 1,
      candidateSlotNames: candidateSlots, absentAtlasSlots: ['weapon', 'head', 'jaw'], rosterCoverageApproved: false },
    warnings: [reviewed ? 'Main approved exact source material/angles/complete edges. Roots, sizes, body anchors, species and live fit still pending.' : 'New source art/facing requires fresh main review; no prior approval is transferred by filename.',
      'Boot E/right was confirmed at full packed resolution; prior catalog-downsizing concern retracted. Both boot and bracer pair capability require two distinct actual body anchors before inventory use; no mirrors or anatomy anchors are generated.',
      paths.usingCleaned ? 'Main-approved cleaned input copied exactly, including remaining alpha/fringes. Cleanup/raw hashes and recipe are recorded; this packer performs no cleanup or anatomical trimming.'
        : 'Raw input low-alpha noise and colored fringes are retained. This packer performs no alpha cleanup or anatomical trimming.',
      'Distinct pixel hashes do not certify semantic angles, consistent shape/material, anatomy absence or appropriate per-species fit.',
      'Root candidates are measured accessory-local center/top-band proposals, not verified physical sockets or body coordinates.'],
    attachments: Object.fromEntries(prepared.map(i => [i.metadata.id, i.metadata])), runtimeManifestModified: false,
    sourcesModified: false, outputsWritten: !options.analyzeOnly };
  // Fail closed on concurrent source/receipt/schema edits; production remains read-only.
  assert.equal(hash(await fs.readFile(inside(source))), sourceSha256, 'Source changed; rerun before publication');
  assert.equal(hash(await fs.readFile(inside(paths.rawSource))), rawSourceSha256, 'Raw source changed; rerun before publication');
  assert.equal(hash(await fs.readFile(inside(receiptPath))), receiptSha256, 'Receipt changed; rerun before publication');
  if (cleanup) assert.deepEqual(cleanupEntryFor(json(await fs.readFile(inside(CLEANUP_REPORT))), paths, rawSourceSha256, sourceSha256), cleanup.entry, 'Accessory cleanup entry changed; rerun');
  for (const input of schema.inputs) assert.equal(hash(await fs.readFile(inside(input.asset))), input.sha256, 'Schema changed; rerun before publication');
  if (!options.analyzeOnly) {
    for (const item of prepared) {
      await atomicWrite(OUTPUT + '/' + item.metadata.id + '.png', item.png);
      await atomicWrite(OUTPUT + '/' + item.metadata.id + '.json', JSON.stringify(item.metadata, null, 2) + '\n');
    }
    await atomicWrite(OUTPUT + '/index.json', JSON.stringify(index, null, 2) + '\n');
    await atomicWrite(OUTPUT + '/packing-report.json', JSON.stringify(report, null, 2) + '\n');
    await atomicWrite(CATALOG, catalog.png);
    for (const item of prepared) assert.equal(hash(await fs.readFile(inside(OUTPUT + '/' + item.metadata.id + '.png'))), item.metadata.sha256, 'Written PNG hash mismatch');
    assert.equal(hash(await fs.readFile(inside(source))), sourceSha256, 'Source changed during publication');
    assert.equal(hash(await fs.readFile(inside(paths.rawSource))), rawSourceSha256, 'Raw source changed during publication');
    assert.equal(hash(await fs.readFile(inside(receiptPath))), receiptSha256, 'Receipt changed during publication');
  }
  console.log(JSON.stringify({ pass: true, schema: SCHEMA, source, sourceSha256, rawSource: paths.rawSource, rawSourceSha256,
    usingCleaned: paths.usingCleaned, observedColumns: layout.observedColumns, observedRows: layout.observedRows,
    items: prepared.length, views: prepared.length * 8, sourcePixelsCopiedExactlyOnce: proof.sourcePixels,
    fixedScale: 1, alphaPixelsChanged: 0, engineEntriesValidated: schema.entries, nativePngsDecoded: catalog.nativeChecks.length,
    output: options.analyzeOnly ? null : OUTPUT, catalog: options.analyzeOnly ? null : CATALOG,
    materialAngleEdgesApproved: reviewed, bodyRootsAndLiveFitApproved: false, runtimeManifestModified: false }, null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = optionsFrom(process.argv.slice(2));
    if (options.help) console.log('Usage: node scripts/pack-modular-accessories.mjs [--source generated/modular-accessories-UUID.png | cleaned/modular-accessories-UUID.png] [--analyze-only] | --self-test\nPrefers existing cleaned input with verified raw/cleanup hashes. Lossless 8 items x 8 directions, accessory-only provisional roots/sizes, one QA catalog; no manifest/receipt/source writes.');
    else { if (options.selfTest) await selfTest(); if (!options.testOnly) await pack(options); }
  } catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; }
}
