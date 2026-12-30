// Scope-limited packing of one AI-edited pose. Original sources and all other
// actors/poses remain intact. Reproducible from the fixed pre-repair release.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { decodePNG, encodePNG } from './pack-modular-weapons.mjs';
import { cleanBookAlpha } from './book-cover-art.mjs';
const base = 'art-source/book-cover-sprites', baseline = 'v0.25.0';
const json = p => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const oldBytes = p => execFileSync('git', ['show', `${baseline}:${p}`], { maxBuffer: 32 * 1024 * 1024 });
const oldJSON = p => JSON.parse(oldBytes(p).toString('utf8').replace(/^\uFEFF/, ''));
const save = (p, v) => writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const originalAsset = base + '/generated/repairs/christian-south-heavy-windup.png';
const raw = readFileSync(originalAsset), source = decodePNG(raw);
assert.equal(source.width, source.height, 'Fixed square source canvas required');
const cleaned = cleanBookAlpha(source, { padding: 0 }).image;
const edit = json(base + '/generated/repairs/christian-south-heavy-windup-prompt.json');
const pose = { width: 128, height: 128, rgba: Buffer.alloc(128 * 128 * 4) };
// Uniform canvas-to-canvas reduction only; no body bounding-box resizing.
for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
  const sx = Math.floor((x + .5) * source.width / 128), sy = Math.floor((y + .5) * source.height / 128);
  cleaned.rgba.copy(pose.rgba, (y * 128 + x) * 4, (sy * source.width + sx) * 4, (sy * source.width + sx + 1) * 4);
}
const packing = oldJSON(base + '/packing-report.json');
const rec = packing.images.find(r => r.id === 'christian-combat');
const cell = rec.cells.find(c => c.row === 0 && c.column === 3);
const bodyPath = 'assets/sprites/' + rec.image;
const body = decodePNG(oldBytes(bodyPath));
const selectedPath = base + '/cleaned/christian-combat.png';
const selected = decodePNG(oldBytes(selectedPath));
const [a, , , d, tx, ty] = cell.sourceToFrame;
assert(Math.abs(a - 1) < 1e-8 && Math.abs(d - 1) < 1e-8);
const [gx, gy, gw, gh] = cell.gridRect;
for (let y = gy; y < gy + gh; y++) for (let x = gx; x < gx + gw; x++) {
  const px = Math.floor((x + .5) * a + tx), py = Math.floor((y + .5) * d + ty);
  const to = (y * selected.width + x) * 4;
  if (px >= 0 && px < 128 && py >= 0 && py < 128) pose.rgba.copy(selected.rgba, to, (py * 128 + px) * 4, (py * 128 + px + 1) * 4);
  else selected.rgba.fill(0, to, to + 4);
}
// Repack from the selected source through its existing physical affine.
for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
  const sx = Math.floor((x + .5 - tx) / a), sy = Math.floor((y + .5 - ty) / d);
  const to = (y * body.width + 384 + x) * 4;
  if (sx >= gx && sx < gx + gw && sy >= gy && sy < gy + gh) selected.rgba.copy(body.rgba, to, (sy * selected.width + sx) * 4, (sy * selected.width + sx + 1) * 4);
  else body.rgba.fill(0, to, to + 4);
}
const png = encodePNG(body, [0, 1, 2, 3, 4]), selectedPng = encodePNG(selected, [0, 1, 2, 3, 4]);
for (const [path, bytes] of [[bodyPath, png], [selectedPath, selectedPng]]) assert(
  [hash(oldBytes(path)), hash(bytes)].includes(hash(readFileSync(path))),
  'Other artwork edits are present; refusing to replace ' + path + ' with the fixed scoped repair.');
writeFileSync(bodyPath, png); writeFileSync(selectedPath, selectedPng);
const selectedHash = hash(selectedPng); rec.sha256 = hash(png); rec.sources[0].sha256 = selectedHash;
for (const c of rec.cells) if (c.sourceAsset === selectedPath) c.sourceSha256 = selectedHash;
let l = gx + gw, t = gy + gh, r = gx - 1, b = gy - 1;
for (let y = gy; y < gy + gh; y++) for (let x = gx; x < gx + gw; x++) if (selected.rgba[(y * selected.width + x) * 4 + 3] > 8) {
  l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
}
assert(r >= l && b >= t); cell.inkRect = [l, t, r - l + 1, b - t + 1];
cell.supportRect = cell.sourceRect = [l - 2, t - 2, r - l + 5, b - t + 5];
const cut = (im, [x, y, w, h]) => {
  const out = Buffer.alloc(w * h * 4);
  for (let py = 0; py < h; py++) im.rgba.copy(out, py * w * 4, ((y + py) * im.width + x) * 4, ((y + py) * im.width + x + w) * 4);
  return out;
};
cell.pixelSha256 = hash(cut(body, [384, 0, 128, 128])); cell.sourcePixelSha256 = hash(cut(selected, cell.sourceRect));
cell.inkPixels = cell.coreInkPixels = cell.discardedLowAlphaPixels = 0;
for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
  const alpha = body.rgba[(y * body.width + 384 + x) * 4 + 3];
  if (alpha) cell.inkPixels++; if (alpha > 32) cell.coreInkPixels++;
}
const receipts = oldJSON(base + '/generated-files.json');
receipts.files.find(f => f.id === 'christian-combat').sha256 = selectedHash;
receipts.selectedHeavyRepair = { ...edit, release: '0.26.0', originalAsset, originalSha256: hash(raw),
  selectedAsset: selectedPath, selectedSha256: selectedHash, parentSelectedSha256: hash(oldBytes(selectedPath)),
  target: { image: rec.image, row: 0, column: 3, direction: 'S', animation: 'heavy', frame: 0 },
  sourceCanvas: [source.width, source.height], canvasScale: 128 / source.width,
  sourceToSelected: [128 / source.width, 0, 0, 128 / source.width, -tx, -ty],
  approvedBy: 'MAIN', reviewStatus: 'approved',
  review: 'MAIN inspected the original three-arm front windup, AI-edited two-arm pose, and final native contact sheet. Both cream sleeves end in clasped overhead hands; no front chest arm. Only this pose is selected; original immutable artwork and all other runtime body pixels remain unchanged.' };
save(base + '/generated-files.json', receipts); packing.generatedFilesSha256 = hash(readFileSync(base + '/generated-files.json'));
const registration = oldJSON(base + '/equipment-registration.json');
const reg = registration.records.find(r => r.id === rec.id); reg.bodySha256 = rec.sha256;
const point = reg.cells.find(c => c.row === 0 && c.column === 3);
point.box = [(l * a + tx) / 128, (t * d + ty) / 128, (r - l + 1) * a / 128, (b - t + 1) * d / 128];
point.weapon = { x: 57 / 128, y: 30 / 128, rotation: 2.67, behind: false };
point.offhand = { x: 65 / 128, y: 31 / 128, rotation: 2.67, behind: false };
point.review = 'MAIN: two independent painted overhead palms in repaired S windup; no chest arm. Native coordinates inspected before GPU fit.';
const manifest = json('assets/sprites/manifest.json');
for (const slot of Object.keys(manifest.characters.christian.animations.heavy.anchors)) manifest.characters.christian.animations.heavy.anchors[slot][0][0] = point[slot];
manifest.characters.christian.provenance.heavyAnatomyRepair = { release: '0.26.0', source: base + '/generated-files.json#selectedHeavyRepair' };
const garments = oldJSON(base + '/garment-mask-report.json'), maskRec = garments.records.find(r => r.id === rec.id);
const maskPath = 'assets/sprites/' + maskRec.image, mask = decodePNG(oldBytes(maskPath));
const maskCell = maskRec.cells.find(c => c.row === 0 && c.column === 3), oldCount = maskCell.selectedPixels;
let top = 128, bottom = -1, left = 128, right = -1, protectedBefore = 0, protectedAfter = 0;
const before = decodePNG(oldBytes(bodyPath));
for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
  const at = (y * body.width + 384 + x) * 4;
  if (body.rgba[at + 3] > 32) { top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x); }
  if (before.rgba[at + 3] && !mask.rgba[at + 3]) protectedBefore++;
  mask.rgba.fill(0, at, at + 4);
}
const bodyHeight = 128 * rec.normalizedIdleBodyHeight, center = (left + right) / 2;
maskCell.selectedPixels = 0; maskCell.standing = bottom - top > bodyHeight * .62; maskCell.protectedHeadUntil = top + bodyHeight * .34;
for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
  const at = (y * body.width + 384 + x) * 4, [red, green, blue, alpha] = body.rgba.subarray(at, at + 4);
  if (!alpha) continue;
  const warm = red > 90 && red > green * 1.13 && green > blue * 1.12, hair = Math.min(red, green, blue) > 130 && Math.max(red, green, blue) - Math.min(red, green, blue) < 40 || Math.max(red, green, blue) < 35;
  const fabric = maskCell.standing && y >= maskCell.protectedHeadUntil && y <= Math.min(bottom - 2, top + bodyHeight * .87) && Math.abs(x - center) < bodyHeight * .24;
  if (fabric && !warm && !(green > red * 1.08 && green > blue * 1.08) && !hair) { mask.rgba.set([255, 255, 255, alpha], at); maskCell.selectedPixels++; } else protectedAfter++;
}
const maskPng = encodePNG(mask, [0, 1, 2, 3, 4]); writeFileSync(maskPath, maskPng);
maskRec.sha256 = hash(maskPng); maskRec.bodySha256 = rec.sha256;
maskRec.selectedPixels += maskCell.selectedPixels - oldCount; maskRec.protectedPixels += protectedAfter - protectedBefore;
save(base + '/packing-report.json', packing); save(base + '/equipment-registration.json', registration);
save(base + '/garment-mask-report.json', garments); save('assets/sprites/manifest.json', manifest);
console.log('Packed one AI-repaired S heavy wind-up with two registered palms; preserved the other 95 combat poses and every other identity.');
