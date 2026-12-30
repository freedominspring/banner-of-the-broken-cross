// Existing equipment PNG crops + AUTHORIZED retained WEAPON-ONLY mesh renders.
// Never render character bodies; never modify/copy the model archive or manifests.
// Canonical geometry/material/UV bytes are filtered in memory, not recreated.
//
// node scripts/pack-modular-weapons.mjs --self-test
// node scripts/pack-modular-weapons.mjs --analyze-only
// node scripts/pack-modular-weapons.mjs
// node scripts/pack-modular-weapons.mjs --legacy-grunt-projection
// node scripts/pack-modular-weapons.mjs --qa-catalog
// node scripts/pack-modular-weapons.mjs --qa-offhand
// Optional: --generic-only | --canonical-only, --styles sword,pistol,
// --action idle --frame 0 --root <project>.
// Default: 14 generic styles + separate offhand + canonical layers/defaults for
// ALL 90 identities. Canonical weapons render eight real views of idle sample 0.
// --analyze-only writes the provenance/report, not runtime PNG/JSON sidecars.
// --self-test alone uses only OS-temp fixtures (including a native Windows RGBA check).
// --legacy-grunt-projection ONLY writes legacy-orc-grunt-projection.json in the
// provenance directory. It never renders/replaces a body or activates anchors.
// The 4x8 equipment bake has no Orc Grunt body; its projected bone tracks must
// NOT be passed off as anchors for the different 128px painted grunt atlases.
// --qa-catalog is READ-ONLY for all inputs: native RGBA contacts (plus light
// previews) and independent geometry/archive QA are the only project writes,
// under the user-requested screens/directional-review/weapon-* paths.
// A disputed subpixel mesh edge is checked against a fresh original weapon-only
// renderer reference in OS-temp. It must match EVERY frame RGBA byte; missing
// core pixels or different source pixels still fail closed. No pixel repair.
// --qa-offhand is an alias for final catalog/registration QA. The earlier
// narrow-bar roll proposal was superseded; this mode never runs a roll sweep.
//
// Writes ONLY assets/sprites/modular-weapons/{*.png,*.json,index.json} and
// art-source/directional-sprites/modular-weapons/{packing-report,legacy-orc-grunt-projection}.json.
// Original manifests, equipment, archived meshes/actions and character art are read-only.
// Grip = projected archived WEAPON BONE ORIGIN, NOT the crop/bounding-box center.
// The old equipment bake overrides every idle weapon's palette with sword-idle,
// including firearms; do not substitute the newer idle_gun pose!
// Bow's weapon bone is separated from its non-held chest quiver. Knives/shields
// get independent hand_L layers. Body anchors/occlusion stay main-pipeline owned.
// Authorized paired-dagger correction: the original thin hand_L bar is replaced
// with EACH SAME-IDENTITY primary dagger's original geometry, rigidly translated
// from its real weapon socket to the real hand_L socket and reweighted there.
// Geometry shape, normals, materials/UVs and handedness are never changed.
//
// JSON schema modular-weapon-packing-v1: per-view gripPx/pivot are relative to
// that row's uniform tight frame (NOT absolute atlas coordinates). Pixels use a
// top-left origin. Angles are radians, clockwise positive. Mapping to new 2D hands:
// dst = handPx + scale * R(targetAngle - baseAngleRadians) * (srcPx - gripPx).
// No AI-body anchors, scale calibration, hand masks or render ordering are guessed.

import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const STYLES = ['short', 'sword', 'maul', 'staff', 'spear', 'bow', 'knives', 'oil', 'pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'energy'];
const DIRECTIONS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
const GUNS = new Set(['pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'energy']);
const REPORT = 'art-source/directional-sprites/modular-weapons/packing-report.json';
const GRUNT_REPORT = 'art-source/directional-sprites/modular-weapons/legacy-orc-grunt-projection.json';
const OUTPUT = 'assets/sprites/modular-weapons';
const WEAPON_QA = 'screens/directional-review';
const SCHEMA = 'modular-weapon-packing-v1';
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const digest = data => createHash('sha256').update(data).digest('hex');
const close = (a, b, epsilon = 1e-5) => Math.abs(a - b) <= epsilon;

function optionsFrom(args) {
  const options = { root: path.resolve(here, '..'), styles: STYLES, action: 'idle', frame: 0, analyzeOnly: false, selfTest: false, canonical: true, generic: true };
  let explicitRun = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--self-test') options.selfTest = true;
    else if (arg === '--legacy-grunt-projection') { options.legacyGruntProjection = true; explicitRun = true; }
    else if (arg === '--qa-catalog') { options.qaCatalog = true; explicitRun = true; }
    else if (arg === '--qa-offhand') { options.qaOffhand = true; explicitRun = true; }
    else if (arg === '--generic-only') { options.canonical = false; explicitRun = true; }
    else if (arg === '--canonical-only') { options.generic = false; explicitRun = true; }
    else if (arg === '--analyze-only') { options.analyzeOnly = true; explicitRun = true; }
    else if (arg === '--help') options.help = true;
    else if (['--root', '--styles', '--action', '--frame'].includes(arg)) {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw Error(`Missing value for ${arg}`);
      const value = args[++i]; explicitRun = true;
      if (arg === '--root') options.root = path.resolve(value);
      if (arg === '--styles') options.styles = [...new Set(value.split(',').filter(Boolean))];
      if (arg === '--action') options.action = value;
      if (arg === '--frame') options.frame = Number(value);
    } else throw Error(`Unknown option ${arg}`);
  }
  assert.ok(options.styles.length && options.styles.every(style => STYLES.includes(style)), 'Only the original 14 weapon styles are accepted');
  assert.match(options.action, /^[a-z][a-z0-9_]*$/, 'Unsafe action');
  assert.ok(Number.isInteger(options.frame) && options.frame >= 0 && options.frame < 4, '--frame must select an existing sample 0..3');
  assert.ok(options.canonical || options.generic, 'Choose generic, canonical, or both');
  assert.ok([options.qaCatalog, options.qaOffhand, options.legacyGruntProjection].filter(Boolean).length <= 1, 'Choose one diagnostic mode');
  options.testOnly = options.selfTest && !explicitRun;
  return options;
}

function inside(root, relative) {
  assert.ok(typeof relative === 'string' && relative && !path.isAbsolute(relative) && !path.win32.isAbsolute(relative), 'Expected project-relative path');
  const absolute = path.resolve(root, relative.replaceAll('\\', '/')), delta = path.relative(root, absolute);
  assert.ok(delta && delta !== '..' && !delta.startsWith(`..${path.sep}`) && !path.isAbsolute(delta), `Path escapes project: ${relative}`);
  return absolute;
}

async function noLinks(root, full) {
  for (let cursor = full; ; cursor = path.dirname(cursor)) {
    try { assert.ok(!(await fs.lstat(cursor)).isSymbolicLink(), `Symlink/junction is not an input/output: ${cursor}`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (cursor === root) break;
    assert.notEqual(path.dirname(cursor), cursor, 'Path outside expected root');
  }
}

async function writeAtomic(root, relative, bytes) {
  const full = inside(root, relative);
  const qaOutput = new RegExp('^' + WEAPON_QA + '/weapon-(catalog-(offhand-)?[0-9]{2}(-light)?\\.png|geometry-consistency\\.json|offhand-assessment\\.json)$').test(relative);
  assert.ok((relative.startsWith(OUTPUT + '/') || relative === REPORT || relative === GRUNT_REPORT || qaOutput) && path.posix.normalize(relative) === relative && !relative.includes('\\'), 'Output outside modular-weapon scope');
  await noLinks(root, full);
  await fs.mkdir(path.dirname(full), { recursive: true });
  const incoming = path.join(path.dirname(full), `.weapon-${randomUUID()}.tmp`);
  try { await fs.writeFile(incoming, bytes, { flag: 'wx' }); await fs.rename(incoming, full); }
  finally { await fs.rm(incoming, { force: true }); }
}

// Strict, noninterlaced 8-bit RGBA PNG codec. Native source bytes survive intact,
// including partial alpha and RGB under transparent pixels inside each crop.
// All scanline filters and chunk CRCs are checked; unsupported formats fail closed.
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let value = i; for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ value >>> 1 : value >>> 1;
  return value >>> 0;
});
function crc32(bytes) { let crc = 0xffffffff; for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ crc >>> 8; return (crc ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const result = Buffer.alloc(data.length + 12); result.writeUInt32BE(data.length); result.write(type, 4, 4, 'ascii'); data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, result.length - 4)), result.length - 4); return result;
}
function paeth(a, b, c) { const p = a + b - c, da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c); return da <= db && da <= dc ? a : db <= dc ? b : c; }

export function decodePNG(bytes) {
  assert.ok(bytes.subarray(0, 8).equals(PNG_SIGNATURE), 'Invalid PNG signature');
  let width, height, ended = false, idatSeen = false, idatClosed = false, at = 8;
  const compressed = [];
  while (at < bytes.length) {
    assert.ok(at + 12 <= bytes.length, 'Truncated PNG chunk');
    const length = bytes.readUInt32BE(at), end = at + 12 + length;
    assert.ok(end <= bytes.length, 'Truncated PNG chunk data');
    const type = bytes.toString('ascii', at + 4, at + 8), data = bytes.subarray(at + 8, end - 4);
    assert.equal(crc32(bytes.subarray(at + 4, end - 4)), bytes.readUInt32BE(end - 4), `Bad PNG CRC: ${type}`);
    if (at === 8) assert.equal(type, 'IHDR', 'PNG must start with IHDR');
    if (type === 'IHDR') {
      assert.equal(at, 8, 'Repeated PNG header'); assert.equal(length, 13);
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      assert.ok(width && height && width <= 16384 && height <= 16384 && width * height <= 16 * 1024 * 1024, 'Unsafe PNG dimensions');
      assert.deepEqual([...data.subarray(8)], [8, 6, 0, 0, 0], 'Expected noninterlaced 8-bit RGBA PNG');
    } else if (type === 'IDAT') {
      assert.ok(!idatClosed, 'Nonconsecutive PNG image chunks'); idatSeen = true; compressed.push(data);
    } else if (type === 'IEND') {
      assert.equal(length, 0); assert.ok(idatSeen, 'PNG has no image data'); assert.equal(end, bytes.length, 'Bytes after PNG end'); ended = true;
    } else {
      assert.ok(type[0] >= 'a' && type[0] <= 'z' || type === 'PLTE', `Unsupported critical PNG chunk ${type}`);
      assert.notEqual(type, 'acTL', 'Animated source PNG is unsupported');
      if (idatSeen) idatClosed = true;
    }
    at = end;
  }
  assert.ok(ended, 'PNG has no IEND');
  const stride = width * 4, raw = inflateSync(Buffer.concat(compressed), { maxOutputLength: (stride + 1) * height });
  assert.equal(raw.length, (stride + 1) * height, 'Invalid PNG scanline size');
  const rgba = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]; assert.ok(filter <= 4, `Unsupported PNG filter ${filter}`);
    for (let x = 0; x < stride; x++) {
      const index = y * stride + x, a = x >= 4 ? rgba[index - 4] : 0, b = y ? rgba[index - stride] : 0, c = y && x >= 4 ? rgba[index - stride - 4] : 0;
      const predictor = [0, a, b, Math.floor((a + b) / 2), paeth(a, b, c)][filter];
      rgba[index] = (raw[y * (stride + 1) + x + 1] + predictor) & 255;
    }
  }
  return { width, height, rgba };
}

export function encodePNG({ width, height, rgba }, filters = [0]) {
  assert.ok(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0 && rgba.length === width * height * 4, 'Invalid RGBA image');
  const stride = width * 4, raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const filter = filters[y % filters.length]; assert.ok(Number.isInteger(filter) && filter >= 0 && filter <= 4, 'Invalid PNG filter');
    raw[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const index = y * stride + x, a = x >= 4 ? rgba[index - 4] : 0, b = y ? rgba[index - stride] : 0, c = y && x >= 4 ? rgba[index - stride - 4] : 0;
      raw[y * (stride + 1) + x + 1] = (rgba[index] - [0, a, b, Math.floor((a + b) / 2), paeth(a, b, c)][filter]) & 255;
    }
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function cellInk(image, frameWidth, frameHeight, column, row) {
  let x0 = frameWidth, y0 = frameHeight, x1 = -1, y1 = -1, inkPixels = 0, opaquePixels = 0;
  for (let y = 0; y < frameHeight; y++) for (let x = 0; x < frameWidth; x++) {
    const alpha = image.rgba[((row * frameHeight + y) * image.width + column * frameWidth + x) * 4 + 3];
    if (!alpha) continue;
    inkPixels++; if (alpha === 255) opaquePixels++;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  assert.ok(inkPixels > 0, `Empty weapon cell row ${row}, frame ${column}`);
  assert.ok(x0 > 0 && y0 > 0 && x1 < frameWidth - 1 && y1 < frameHeight - 1, `Weapon ink touches full-frame edge in row ${row}, frame ${column}; cannot certify unclipped crop`);
  assert.ok(inkPixels < frameWidth * frameHeight * .8, `Opaque/non-weapon source in row ${row}`);
  return { bounds: [x0, y0, x1 + 1, y1 + 1], inkPixels, opaquePixels };
}

export function packCells(image, frameWidth, frameHeight, sourceFrame, projectedViews, padding = 2) {
  assert.equal(image.height, frameHeight * 8, 'Expected exactly eight source rows');
  assert.equal(image.width % frameWidth, 0, 'Invalid source column pitch');
  assert.ok(sourceFrame >= 0 && sourceFrame < image.width / frameWidth, 'Source frame outside PNG');
  assert.equal(projectedViews.length, 8);
  const ink = projectedViews.map((_, row) => cellInk(image, frameWidth, frameHeight, sourceFrame, row));
  const crops = ink.map((cell, row) => {
    const grip = projectedViews[row].gripSourcePx;
    assert.ok(grip.every(Number.isFinite) && grip[0] >= 0 && grip[0] < frameWidth && grip[1] >= 0 && grip[1] < frameHeight, 'Projected bone grip lies outside original viewport');
    // A true bone/socket origin may be just outside visible ink. Include its
    // transparent position; never move the anchor into the ink/bbox center.
    return [Math.min(cell.bounds[0], Math.floor(grip[0])), Math.min(cell.bounds[1], Math.floor(grip[1])),
      Math.min(frameWidth, Math.max(cell.bounds[2], Math.ceil(grip[0]) + 1)), Math.min(frameHeight, Math.max(cell.bounds[3], Math.ceil(grip[1]) + 1))];
  });
  const width = Math.max(...crops.map(bounds => bounds[2] - bounds[0])) + padding * 2;
  const height = Math.max(...crops.map(bounds => bounds[3] - bounds[1])) + padding * 2;
  const output = { width, height: height * 8, rgba: Buffer.alloc(width * height * 8 * 4) };
  const views = projectedViews.map((projection, row) => {
    const { inkPixels, opaquePixels } = ink[row], bounds = crops[row], [x0, y0, x1, y1] = bounds, w = x1 - x0, h = y1 - y0;
    const sourceRect = [sourceFrame * frameWidth + x0, row * frameHeight + y0, w, h];
    const cropBytes = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      const from = ((sourceRect[1] + y) * image.width + sourceRect[0]) * 4, to = ((row * height + padding + y) * width + padding) * 4;
      image.rgba.copy(output.rgba, to, from, from + w * 4); image.rgba.copy(cropBytes, y * w * 4, from, from + w * 4);
    }
    const gripPx = projection.gripSourcePx.map((value, axis) => value - bounds[axis] + padding);
    return { direction: DIRECTIONS[row], row, frame: 0, sourceFrame, sourceRect, sourceInkBounds: ink[row].bounds, sourceCropBounds: bounds,
      rect: [0, row * height, width, height], packedInkRect: [padding, row * height + padding, w, h],
      inkPixels, opaqueCoverage: opaquePixels / (frameWidth * frameHeight), pixelSha256: digest(cropBytes),
      ...projection, gripPx, pivot: [gripPx[0] / width, gripPx[1] / height],
      secondaryAnchors: (projection.secondaryAnchors ?? []).map(anchor => ({ ...anchor,
        px: anchor.sourcePx.map((value, axis) => value - bounds[axis] + padding) })) };
  });
  // Verify every copied channel and all padding after serialization, not just palette membership.
  const png = encodePNG(output), decoded = decodePNG(png); assert.deepEqual(decoded.rgba, output.rgba, 'RGBA PNG round trip changed channels');
  for (const view of views) {
    const [sx, sy, w, h] = view.sourceRect;
    for (let y = 0; y < h; y++) {
      const src = ((sy + y) * image.width + sx) * 4, dst = ((view.row * height + padding + y) * width + padding) * 4;
      assert.ok(image.rgba.subarray(src, src + w * 4).equals(decoded.rgba.subarray(dst, dst + w * 4)), 'Crop changed source RGBA');
    }
  }
  return { png, width, height: height * 8, frameWidth: width, frameHeight: height, views, rgba: output.rgba };
}

// Float32 math matches src/engine/{math.ts,render/models.ts}; no rendering involved.
const identity = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function multiply(a, b) {
  const out = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let value = 0; for (let k = 0; k < 4; k++) value += a[k * 4 + j] * b[i * 4 + k]; out[i * 4 + j] = value; }
  return out;
}
function transform(m, p) { return [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]); }
// A single source-space rigid roll; never a per-view billboard, width stretch,
// mirrored row, vertex rewrite or rotation around a bounding-box center.
function restGripRoll(origin, radians) {
  assert.ok(origin.length === 3 && origin.every(Number.isFinite) && Number.isFinite(radians));
  const out = identity(), c = Math.cos(radians), s = Math.sin(radians);
  out[0] = out[10] = c; out[2] = -s; out[8] = s;
  const rotated = transform(out, origin);
  for (let axis = 0; axis < 3; axis++) out[12 + axis] = origin[axis] - rotated[axis];
  return out;
}
function rolledPalette(palette, jointIndex, restTransform) {
  return { globals: palette.globals, skin: palette.skin.map((matrix, index) => index === jointIndex ? multiply(matrix, restTransform) : matrix) };
}
function compose(p) {
  const [tx, ty, tz, x, y, z, w, sx, sy, sz] = p, x2 = x + x, y2 = y + y, z2 = z + z;
  return new Float32Array([(1 - y * y2 - z * z2) * sx, (x * y2 + w * z2) * sx, (x * z2 - w * y2) * sx, 0,
    (x * y2 - w * z2) * sy, (1 - x * x2 - z * z2) * sy, (y * z2 + w * x2) * sy, 0,
    (x * z2 + w * y2) * sz, (y * z2 - w * x2) * sz, (1 - x * x2 - y * y2) * sz, 0, tx, ty, tz, 1]);
}
function samplePose(clip, count, phase) {
  assert.ok(clip.frames >= 2 && clip.samples.length === clip.frames * count * 10 && clip.samples.every(Number.isFinite), 'Invalid archived animation samples');
  const f = phase * (clip.frames - 1), a = Math.floor(f) * count * 10, b = Math.min(clip.frames - 1, Math.floor(f) + 1) * count * 10, t = f % 1;
  const pose = new Float32Array(count * 10);
  for (let n = 0; n < count; n++) {
    const o = n * 10;
    for (const k of [0, 1, 2, 7, 8, 9]) pose[o + k] = clip.samples[a + o + k] + (clip.samples[b + o + k] - clip.samples[a + o + k]) * t;
    let dot = 0; for (let k = 3; k < 7; k++) dot += clip.samples[a + o + k] * clip.samples[b + o + k];
    const sign = dot < 0 ? -1 : 1; dot = Math.min(1, Math.abs(dot));
    const angle = Math.acos(dot), sin = Math.sin(angle), wa = sin > .001 ? Math.sin((1 - t) * angle) / sin : 1 - t, wb = (sin > .001 ? Math.sin(t * angle) / sin : t) * sign;
    let length = 0;
    for (let k = 3; k < 7; k++) { const value = clip.samples[a + o + k] * wa + clip.samples[b + o + k] * wb; pose[o + k] = value; length += value * value; }
    const inv = 1 / (Math.sqrt(length) || 1); for (let k = 3; k < 7; k++) pose[o + k] *= inv;
  }
  return pose;
}
function palettes(meta, pose) {
  const globals = [], skin = [];
  for (let i = 0; i < meta.bones.length; i++) {
    const bone = meta.bones[i]; assert.ok(Number.isInteger(bone.parent) && bone.parent >= -1 && bone.parent < i && bone.inverseBind.length === 16 && bone.inverseBind.every(Number.isFinite), 'Invalid archived skeleton');
    const local = compose(pose.subarray(i * 10, i * 10 + 10));
    globals[i] = bone.parent < 0 ? local : multiply(globals[bone.parent], local);
    skin[i] = multiply(globals[i], new Float32Array(bone.inverseBind));
  }
  return { globals, skin };
}
function inverseOrigin(m) {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  assert.ok(Math.abs(det) > 1e-9, 'Singular inverse bind');
  const x = -m[12], y = -m[13], z = -m[14];
  return [((e * i - f * h) * x + (c * h - b * i) * y + (b * f - c * e) * z) / det,
    ((f * g - d * i) * x + (a * i - c * g) * y + (c * d - a * f) * z) / det,
    ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d) * z) / det];
}
function camera(worldHeight = 3.6) {
  const eye = [0, 4.4, 8], center = [0, 1.25, 0], dz = eye.map((v, i) => v - center[i]), length = Math.hypot(...dz), z = dz.map(v => v / length);
  const x = [1, 0, 0], y = [0, z[2], -z[1]], view = identity();
  for (let col = 0; col < 3; col++) { view[col * 4] = x[col]; view[col * 4 + 1] = y[col]; view[col * 4 + 2] = z[col]; }
  view[12] = -eye[0]; view[13] = -y.reduce((sum, v, i) => sum + v * eye[i], 0); view[14] = -z.reduce((sum, v, i) => sum + v * eye[i], 0);
  const ortho = identity(); ortho[0] = ortho[5] = 2 / worldHeight; ortho[10] = -2 / 30; ortho[14] = -1;
  return multiply(ortho, view);
}
function actorMatrix(row, height = 2.2) { const out = identity(), yaw = -row * Math.PI / 4, scale = height / 1.963; out[0] = out[10] = Math.cos(yaw) * scale; out[2] = -Math.sin(yaw) * scale; out[8] = Math.sin(yaw) * scale; out[5] = scale; return out; }
function projectPoint(vp, model, point, fw, fh) { const p = transform(vp, transform(model, point)); return [(1 + p[0]) * fw / 2, (1 - p[1]) * fh / 2]; }

function modelHeader(bytes) {
  assert.ok(bytes.length >= 16 && bytes.readUInt32LE(0) === 0x31443342 && [1, 2].includes(bytes.readUInt32LE(4)), 'Unsupported archived B3D');
  const size = bytes.readUInt32LE(8), count = bytes.readUInt32LE(12), stride = bytes.readUInt32LE(4) === 2 ? 56 : 48;
  assert.ok(size > 0 && size <= 1048576 && size % 4 === 0 && count >= 3 && count % 3 === 0, 'Invalid archived mesh header');
  assert.equal(bytes.length, 16 + size + count * stride, 'Truncated archived mesh');
  const meta = JSON.parse(bytes.toString('utf8', 16, 16 + size)); assert.equal(meta.vertices, count);
  return { meta, vertices: bytes.subarray(16 + size), stride, count };
}

function weaponGeometry(model, bodyMeta, primaryBone = 'weapon') {
  assert.equal(model.meta.bones.map(b => b.name).join('|'), bodyMeta.bones.map(b => b.name).join('|'), 'Weapon/source pose skeleton mismatch');
  for (let i = 0; i < bodyMeta.bones.length; i++) assert.ok(model.meta.bones[i].inverseBind.every((v, k) => close(v, bodyMeta.bones[i].inverseBind[k], 1e-4)), 'Weapon bind differs from original bake body palette');
  const joints = new Map(), vertices = [];
  for (let v = 0; v < model.count; v++) {
    const at = v * model.stride, p = [0, 4, 8].map(offset => model.vertices.readFloatLE(at + offset)); assert.ok(p.every(Number.isFinite));
    const weights = [], indices = [];
    for (let k = 0; k < 4; k++) {
      const joint = model.vertices[at + 28 + k], weight = model.vertices[at + 32 + k]; assert.ok(joint < bodyMeta.bones.length);
      indices.push(joint); weights.push(weight / 255);
      if (weight) { const name = bodyMeta.bones[joint].name; assert.ok(['weapon', 'hand_L', 'chest'].includes(name), `Non-equipment body joint ${name} in weapon-only mesh`); joints.set(name, (joints.get(name) ?? 0) + 1); }
    }
    assert.equal(Math.round(weights.reduce((sum, value) => sum + value, 0) * 255), 255, 'Unnormalized archived weapon weights');
    vertices.push({ p, indices, weights });
  }
  assert.ok(joints.has(primaryBone), `Weapon mesh has no primary grip joint ${primaryBone}`);
  return { vertices, joints: [...joints].map(([bone, weightedVertices]) => ({ bone, weightedVertices })) };
}

// Projection-only occupancy test, NOT a render: no colors/pixels are generated.
// Thin blade tips can extend several pixels past the last covered pixel center,
// so raw vertex bounds alone cannot certify (or reject) the old PNG alignment.
// The retained SwiftShader bakes verify on a 1/16px subpixel grid. This is a
// checked contract of these inputs, not an assumption about other renderers.
function projectedOccupancy(points, width, height) {
  const coverage = new Uint8Array(width * height), definite = new Uint8Array(width * height), bounds = [width, height, -1, -1];
  const cross = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  for (let triangle = 0; triangle < points.length; triangle += 3) {
    const p = points.slice(triangle, triangle + 3).map(point => point.map(value => Math.round(value * 16) / 16)), area = cross(p[0], p[1], ...p[2]);
    if (Math.abs(area) < 1e-9) continue;
    const sign = Math.sign(area);
    const lo = [0, 1].map(axis => Math.max(0, Math.floor(Math.min(...p.map(v => v[axis])))));
    const hi = [0, 1].map(axis => Math.min((axis ? height : width) - 1, Math.ceil(Math.max(...p.map(v => v[axis])))));
    for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) {
      const edges = p.map((a, i) => sign * cross(a, p[(i + 1) % 3], x + .5, y + .5));
      if (edges.some(edge => edge < 0)) continue;
      coverage[y * width + x] = 1;
      if (edges.every(edge => edge > 0)) definite[y * width + x] = 1;
      bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y); bounds[2] = Math.max(bounds[2], x + 1); bounds[3] = Math.max(bounds[3], y + 1);
    }
  }
  assert.ok(bounds[2] >= 0, 'Projected weapon has no covered pixel centers');
  // Pixel centers exactly on a quantized edge can obey different half-open
  // edge ownership rules. Certify the strict interior AND the inclusive union;
  // don't invent a tolerance or misdiagnose edge ties as pose/anchor drift.
  return { coverage, definite, bounds };
}

function projections(bodyMeta, palette, geometry, fw, fh, style, { joint = 'weapon', height = 2.2, worldHeight = 3.6 } = {}) {
  const vp = camera(worldHeight), primary = bodyMeta.bones.findIndex(b => b.name === joint); assert.ok(primary >= 0, `No archived ${joint} bone; grip cannot be derived`);
  const restOrigin = inverseOrigin(bodyMeta.bones[primary].inverseBind), forward = GUNS.has(style) ? -1 : 1;
  return DIRECTIONS.map((_, row) => {
    const model = actorMatrix(row, height), project = p => projectPoint(vp, model, p, fw, fh);
    const gripSourcePx = project(transform(palette.globals[primary], [0, 0, 0]));
    const basis = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(axis => {
      const point = project(transform(palette.skin[primary], restOrigin.map((value, i) => value + axis[i])));
      return point.map((value, i) => value - gripSourcePx[i]);
    });
    const axisPx = basis[1].map(value => value * forward), axisLengthPx = Math.hypot(...axisPx);
    assert.ok(axisLengthPx > .25, `Weapon axis is end-on/undefined in row ${row}; cannot derive a stable 2D angle`);
    const bound = [Infinity, Infinity, -Infinity, -Infinity], points = [];
    for (const vertex of geometry.vertices) {
      const posed = [0, 0, 0];
      for (let k = 0; k < 4; k++) if (vertex.weights[k]) {
        const p = transform(palette.skin[vertex.indices[k]], vertex.p);
        for (let i = 0; i < 3; i++) posed[i] += p[i] * vertex.weights[k];
      }
      const p = project(posed);
      points.push(p);
      for (let i = 0; i < 2; i++) { bound[i] = Math.min(bound[i], p[i]); bound[i + 2] = Math.max(bound[i + 2], p[i]); }
    }
    const secondaryAnchors = geometry.joints.filter(part => part.bone !== joint).map(joint => {
      const index = bodyMeta.bones.findIndex(b => b.name === joint.bone);
      return { bone: joint.bone, sourcePx: project(transform(palette.globals[index], [0, 0, 0])), method: 'archived animated bone origin' };
    });
    const occupancy = projectedOccupancy(points, fw, fh);
    const record = { yawRadians: -row * Math.PI / 4, gripSourcePx, gripBone: joint, gripMethod: `archived animated ${joint} bone origin; recorded camera/model scale`,
      projectedGeometryBounds: bound, projectedRasterBounds: occupancy.bounds, axisPx, axisLengthPx, axisUnit: axisPx.map(value => value / axisLengthPx),
      baseAngleRadians: Math.atan2(axisPx[1], axisPx[0]), neutralAxisRest: [0, forward, 0],
      projectionBasisPx: { x: basis[0], y: basis[1], z: basis[2] }, secondaryAnchors };
    Object.defineProperty(record, '_coverage', { value: occupancy.coverage });
    Object.defineProperty(record, '_definite', { value: occupancy.definite });
    Object.defineProperty(record, '_points', { value: points });
    return record;
  });
}

// QA catalog only: source pixels are loaded/copied by native System.Drawing.
// No renderer, body bake, recoloring, grip marks or artwork edits are involved.
const nativeCatalog = String.raw`param([string]$Root,[string]$Plan,[string]$Out)
$ErrorActionPreference='Stop'
$nativeModules=[IO.Path]::Combine($PSHOME,'Modules')
$env:PSModulePath=$nativeModules+';'+$env:PSModulePath
Import-Module ([IO.Path]::Combine($nativeModules,'Microsoft.PowerShell.Utility','Microsoft.PowerShell.Utility.psd1')) -ErrorAction Stop
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class WeaponContactPixels {
 public static byte[] Read(Bitmap bitmap) {
  var bytes=new byte[checked(bitmap.Width*bitmap.Height*4)];
  var bits=bitmap.LockBits(new Rectangle(0,0,bitmap.Width,bitmap.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try {for(int y=0;y<bitmap.Height;y++)Marshal.Copy(IntPtr.Add(bits.Scan0,y*bits.Stride),bytes,y*bitmap.Width*4,bitmap.Width*4);}
  finally{bitmap.UnlockBits(bits);}return bytes;
 }
 public static void Write(Bitmap bitmap,byte[] bytes) {
  var bits=bitmap.LockBits(new Rectangle(0,0,bitmap.Width,bitmap.Height),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
  try {for(int y=0;y<bitmap.Height;y++)Marshal.Copy(bytes,y*bitmap.Width*4,IntPtr.Add(bits.Scan0,y*bits.Stride),bitmap.Width*4);}
  finally{bitmap.UnlockBits(bits);}
 }
 public static void Copy(byte[] source,int sourceWidth,int sourceHeight,byte[] target,int targetWidth,int targetHeight,int row,int fw,int fh,int dx,int dy,int zoom) {
  if(sourceWidth!=fw || sourceHeight!=fh*8 || row<0 || row>7 || zoom<1 || zoom>3 || dx<0 || dy<0 || dx+fw*zoom>targetWidth || dy+fh*zoom>targetHeight)throw new Exception("Unsafe catalog copy bounds");
  for(int y=0;y<fh;y++)for(int x=0;x<fw;x++)for(int yy=0;yy<zoom;yy++)for(int xx=0;xx<zoom;xx++) {
   int src=((row*fh+y)*sourceWidth+x)*4,dst=((dy+y*zoom+yy)*targetWidth+dx+x*zoom+xx)*4;
   Buffer.BlockCopy(source,src,target,dst,4);
  }
 }
}
'@
$pages=Get-Content -LiteralPath $Plan -Raw | ConvertFrom-Json
$font=[Drawing.Font]::new('Segoe UI',11,[Drawing.FontStyle]::Regular)
$small=[Drawing.Font]::new('Segoe UI',9,[Drawing.FontStyle]::Regular)
$brush=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,31,42,57))
try {foreach($page in $pages) {
 $bitmap=[Drawing.Bitmap]::new([int]$page.width,[int]$page.height,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
 try {
  $g=[Drawing.Graphics]::FromImage($bitmap)
  try {
   $g.Clear([Drawing.Color]::FromArgb(255,238,241,245))
   $g.DrawString(('ACTUAL WEAPON LAYERS / page '+$page.number+' / '+$page.layers.Count+' layers x 8 views'),$font,$brush,12,8)
   $g.DrawString('Integer zoom only; exact source RGBA. No painted marks on weapon pixels. Light preview is separate.',$small,$brush,12,29)
   for($r=0;$r -lt $page.layers.Count;$r++) {
    $layer=$page.layers[$r];$top=76+$r*264
    $g.DrawString($layer.label,$font,$brush,12,$top+8)
    $g.DrawString($layer.detail,$small,$brush,12,$top+32)
    $g.DrawString($layer.id,$small,$brush,12,$top+58)
    foreach($view in $layer.catalogViews) {
     $g.DrawString($view.direction,$font,$brush,[int]$view.slotX+4,$top+2)
     $g.DrawString($view.gripLabel,$small,$brush,[int]$view.slotX+4,$top+244)
    }
   }
  } finally {$g.Dispose()}
  $target=[WeaponContactPixels]::Read($bitmap)
  foreach($layer in $page.layers) {
   $source=[Drawing.Bitmap]::new([IO.Path]::Combine($Root,$layer.source.Replace('/',[IO.Path]::DirectorySeparatorChar)))
   try {
    $bytes=[WeaponContactPixels]::Read($source)
    foreach($view in $layer.catalogViews){[WeaponContactPixels]::Copy($bytes,$source.Width,$source.Height,$target,$bitmap.Width,$bitmap.Height,[int]$view.row,[int]$layer.frameWidth,[int]$layer.frameHeight,[int]$view.x,[int]$view.y,[int]$layer.zoom)}
   }finally{$source.Dispose()}
  }
  [WeaponContactPixels]::Write($bitmap,$target)
  $bitmap.Save([IO.Path]::Combine($Out,$page.file),[Drawing.Imaging.ImageFormat]::Png)
  $light=[Drawing.Bitmap]::new($bitmap.Width,$bitmap.Height,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  try {
   $g=[Drawing.Graphics]::FromImage($light)
   try {$g.Clear([Drawing.Color]::White);$g.DrawImageUnscaled($bitmap,0,0)}finally{$g.Dispose()}
   $light.Save([IO.Path]::Combine($Out,$page.lightFile),[Drawing.Imaging.ImageFormat]::Png)
  }finally{$light.Dispose()}
 }finally{$bitmap.Dispose()}
 Write-Output ('NATIVE_CATALOG_OK '+$page.file)
}}finally{$font.Dispose();$small.Dispose();$brush.Dispose()}
`;

export async function weaponCatalog({ root = path.resolve(here, '..') } = {}) {
  root=path.resolve(root);
  const snapshots=new Map(), cached=new Map();
  const read=async relative=>{
    const full=inside(root,relative);await noLinks(root,full);
    if(cached.has(relative))return cached.get(relative);
    const bytes=await fs.readFile(full), sha256=digest(bytes);snapshots.set(relative,sha256);cached.set(relative,bytes);return bytes;
  };
  const json=async relative=>JSON.parse((await read(relative)).toString('utf8').replace(/^\uFEFF/,''));
  const [index,archive,roster]=await Promise.all([json(`${OUTPUT}/index.json`),json('art/characters/model-archive.json'),json('assets/models/manifest.json')]);
  await read('docs/3d-model-archive.md');
  assert.equal(Object.keys(index.attachments).length,63,'Catalog must include all 63 actual layers');
  assert.equal(archive.files.length,211,'Retained archive ledger must cover 211 files');
  const report={schema:'modular-weapon-geometry-qa-v1',version:1,generatedAt:new Date().toISOString(),
    method:'Read-only native System.Drawing RGBA copies of actual PNGs; integer pixel replication only. Independent retained mesh/pose projection math. Subpixel boundary disputes require exact-RGBA original weapon-only renderer references; no art replacement or painted pixels.',
    directionOrder:DIRECTIONS,archive:{ledger:'art/characters/model-archive.json',files:[],failures:[]},layers:[],failures:[],warnings:[],catalogs:[],
    activation:'Diagnostic only; no manifest/plan/art changes or approvals. Current Orc Grunt keeps all painted art including its held cleaver; canonical layer is NOT activated.',
    qaLimitations:'Geometry, pixel copying, grip math and preservation checks are mechanical. Human weapon silhouette/style and final AI-body anchor/occlusion QA remain required.'};
  const archived=new Map(archive.files.map(file=>[file.path,file]));
  await read('scripts/catalogue-model-archive.mjs');
  const official=spawnSync(process.execPath,[inside(root,'scripts/catalogue-model-archive.mjs'),'--check'],{cwd:root,shell:false,windowsHide:true,encoding:'utf8',timeout:60000});
  report.archive.officialChecker={command:'node scripts/catalogue-model-archive.mjs --check',exitCode:official.status,stdout:official.stdout?.trim(),stderr:official.stderr?.trim()};
  if(official.status!==0)report.archive.failures.push({category:'catalogue-structure-or-baseline',message:official.error?.message??official.stderr});
  // Stream the editable library rather than allocating/copying 758 MB of art.
  for(const file of archive.files){
    const full=inside(root,file.path);await noLinks(root,full);const before=await fs.stat(full),hash=createHash('sha256');let bytes=0;
    for await(const chunk of createReadStream(full)){hash.update(chunk);bytes+=chunk.length;}
    const sha256=hash.digest('hex'),after=await fs.stat(full),pass=bytes===file.bytes&&sha256===file.sha256&&before.size===after.size&&before.mtimeMs===after.mtimeMs;
    report.archive.files.push({asset:file.path,bytes,sha256,expectedSha256:file.sha256,pass,mtimeUnchanged:before.mtimeMs===after.mtimeMs,mtimeMs:after.mtimeMs});
    if(!pass)report.archive.failures.push(file.path);
  }
  console.log(`Archive ledger: ${report.archive.files.length-report.archive.failures.length}/211 exact file hashes.`);
  const models=new Map(),libraries=new Map(),entries=[],rasterChecks=[];
  const model=async relative=>{if(!models.has(relative))models.set(relative,modelHeader(await read(relative)));return models.get(relative);};
  const library=async relative=>{if(!libraries.has(relative))libraries.set(relative,await json(relative));return libraries.get(relative);};
  for(const id of Object.keys(index.attachments).sort((a,b)=>Number(a.startsWith('signature_'))-Number(b.startsWith('signature_'))||a.localeCompare(b))){
    const result={id,status:'failed',failures:[],views:[]};report.layers.push(result);
    try {
      const meta=await json(`${OUTPUT}/${id}.json`),source=`assets/sprites/${meta.image}`,png=await read(source),image=decodePNG(png);
      assert.equal(meta.id,id);assert.equal(meta.sha256,digest(png));assert.equal(image.width,meta.frameWidth);assert.equal(image.height,meta.frameHeight*8);
      assert.equal(meta.views.length,8);assert.deepEqual(meta.directionOrder,DIRECTIONS);assert.equal(meta.frames,1);assert.equal(meta.mirror,false);
      assert.deepEqual(index.attachments[id],meta.manifest,'Index/sidecar attachment metadata differs');
      // Diagnostic failures must not hide actual layers from the visual catalog.
      // Once the PNG/metadata shape is safe, include it even if projection QA fails.
      entries.push({meta,image});
      assert.ok(meta.gripVerified&&meta.rigidSingleGrip&&meta.runtimeReady);
      assert.ok(close(meta.worldWidth/meta.frameWidth,meta.worldHeight/meta.frameHeight,1e-9),'Anisotropic weapon world scale');
      const provenance=meta.provenance,mesh=await model(provenance.mesh);
      Object.assign(result,{style:meta.style,character:meta.character??null,source,sourceSha256:digest(png),frameWidth:meta.frameWidth,frameHeight:meta.frameHeight,
        worldWidth:meta.worldWidth,worldHeight:meta.worldHeight,primaryGripBone:meta.primaryGripBone,exactVertexPayloadSha256:provenance.selection?.vertexPayloadSha256??null,
        ...(provenance.rebind?{rigidPrimaryRebind:provenance.rebind}:{}),bodyTrianglesRendered:0});
      const sourceEntry=meta.character?roster.characters[meta.character]:roster.attachments['weapon_'+meta.style];
      assert.ok(sourceEntry,'Source identity/style is absent from the retained roster');
      assert.equal(provenance.mesh,'assets/models/'+sourceEntry.mesh);assert.equal(mesh.meta.id,meta.character??'weapon_'+meta.style);
      if(meta.character)assert.ok(id==='signature_'+meta.character+'_weapon'||id==='signature_'+meta.character+'_weapon_offhand');
      const authoredSource=await read(meta.source);assert.equal(digest(authoredSource),meta.sourceSha256,'Authored source hash changed');
      assert.equal(digest(await read(provenance.mesh)),provenance.meshSha256);assert.equal(provenance.meshSha256,archived.get(provenance.mesh)?.sha256);
      const clip=await library(provenance.clipSource);assert.equal(digest(await read(provenance.clipSource)),provenance.clipSha256);assert.equal(provenance.clipSha256,archived.get(provenance.clipSource)?.sha256);
      const body=provenance.poseModel?await model(provenance.poseModel):mesh;
      if(provenance.poseModel)assert.equal(digest(await read(provenance.poseModel)),provenance.poseModelSha256);
      if(provenance.texture)assert.equal(digest(await read(provenance.texture)),provenance.textureSha256);
      let weapon=mesh,isolatedPart;
      if(provenance.selection){
        const prefix=id.replace(/_offhand$/,'');
        const parts=provenance.rebind?rebindPrimaryDagger(extractJointParts(mesh,prefix),mesh,prefix):extractJointParts(mesh,prefix);
        const part=parts.find(part=>part.id===id);assert.ok(part,'Missing same-identity isolated joint part');
        if(provenance.rebind)assert.deepEqual({...part.rebind,sourceMeshSha256:provenance.meshSha256},provenance.rebind,'Same-identity primary-to-left rigid registration differs');
        assert.deepEqual(part.selection,provenance.selection,'Exact original face/UV/weight payload differs');weapon=part.model;isolatedPart=part;
      }
      assert.equal(clip.bones.join('|'),body.meta.bones.map(bone=>bone.name).join('|'));
      const p=meta.projection,worldHeight=p.tile*p.worldUnitsPerPixel;
      assert.ok(close(meta.worldWidth/meta.frameWidth,p.worldUnitsPerPixel,1e-9));
      if(provenance.renderer&&!close(p.worldHeight,worldHeight,1e-8))report.warnings.push({id,category:'baseline-frustum-label',message:'projection.worldHeight labels the original 3.6 baseline; actual expanded frustum is renderer.worldHeight / tile*worldUnitsPerPixel. Runtime world dimensions and recomputed grips use the correct value.',baseline:p.worldHeight,actual:worldHeight});
      if(provenance.renderer)assert.ok(close(provenance.renderer.worldHeight,worldHeight,1e-8));
      const palette=palettes(body.meta,samplePose(clip.clips[meta.sourceAction],body.meta.bones.length,p.samplePhase));
      const geometry=weaponGeometry(weapon,body.meta,meta.primaryGripBone),views=projections(body.meta,palette,geometry,p.tile,p.tile,meta.style,{joint:meta.primaryGripBone,height:p.referenceActorHeight,worldHeight});
      let maxGripError=0,maxAxisError=0,outsideTotal=0,missingTotal=0;
      for(let row=0;row<8;row++){
        const v=meta.views[row],predicted=views[row],ink=cellInk(image,meta.frameWidth,meta.frameHeight,0,row),[sx,sy,w,h]=v.packedInkRect;
        assert.equal(v.direction,DIRECTIONS[row]);assert.deepEqual(v.rect,[0,row*meta.frameHeight,meta.frameWidth,meta.frameHeight]);
        const crop=Buffer.alloc(w*h*4);for(let y=0;y<h;y++)image.rgba.copy(crop,y*w*4,((sy+y)*image.width+sx)*4,((sy+y)*image.width+sx+w)*4);
        assert.equal(digest(crop),v.pixelSha256,'Packed source-crop pixels changed');assert.equal(ink.inkPixels,v.inkPixels);
        if(!provenance.selection){
          const original=decodePNG(authoredSource),[ox,oy,ow,oh]=v.sourceRect;assert.equal(ow,w);assert.equal(oh,h);
          for(let y=0;y<h;y++)assert.ok(original.rgba.subarray(((oy+y)*original.width+ox)*4,((oy+y)*original.width+ox+w)*4).equals(crop.subarray(y*w*4,(y+1)*w*4)),'Generic crop differs from retained equipment PNG');
        }
        const gripError=Math.max(...v.gripSourcePx.map((value,axis)=>Math.abs(value-predicted.gripSourcePx[axis]))),axisError=Math.max(...v.axisPx.map((value,axis)=>Math.abs(value-predicted.axisPx[axis])));
        maxGripError=Math.max(maxGripError,gripError);maxAxisError=Math.max(maxAxisError,axisError);assert.ok(gripError<.001&&axisError<.001,'Independent archived grip/axis projection mismatch');
        assert.ok(v.pivot.every((value,axis)=>close(value,v.gripPx[axis]/(axis?meta.frameHeight:meta.frameWidth),1e-9)));
        assert.ok(v.gripPx.every((value,axis)=>close(value,v.gripSourcePx[axis]-v.sourceCropBounds[axis]+2,1e-8)));
        assert.ok(close(v.baseAngleRadians,Math.atan2(v.axisPx[1],v.axisPx[0]),1e-8));
        assert.ok(v.pivot.every(value=>value>=0&&value<=1));
        assert.deepEqual(meta.manifest.animations.idle.grips[row],[{x:v.pivot[0],y:v.pivot[1],rotation:v.baseAngleRadians}]);
        let outside=0,missing=0;const missingExamples=[];
        for(let y=0;y<p.tile;y++)for(let x=0;x<p.tile;x++){
          const px=x-v.sourceCropBounds[0]+2,py=row*meta.frameHeight+y-v.sourceCropBounds[1]+2;
          const visible=px>=0&&px<meta.frameWidth&&py>=row*meta.frameHeight&&py<(row+1)*meta.frameHeight&&image.rgba[(py*image.width+px)*4+3]>0;
          if(visible&&!predicted._coverage[y*p.tile+x])outside++;
          if(!visible&&predicted._definite[y*p.tile+x]){
            missing++;
            if(missingExamples.length<8){
              // Independent quantized triangle interior margin at the disputed
              // pixel; preserve the failure, never silently add missing pixels.
              let unionMargin=0;
              for(let t=0;t<predicted._points.length;t+=3){
                const q=predicted._points.slice(t,t+3).map(point=>point.map(value=>Math.round(value*16)/16));
                const edge=(a,b)=>((b[0]-a[0])*(y+.5-a[1])-(b[1]-a[1])*(x+.5-a[0]));
                const area=(q[1][0]-q[0][0])*(q[2][1]-q[0][1])-(q[1][1]-q[0][1])*(q[2][0]-q[0][0]);
                if(Math.abs(area)<1e-9)continue;
                const margins=q.map((a,k)=>edge(a,q[(k+1)%3])*Math.sign(area)/Math.hypot(q[(k+1)%3][0]-a[0],q[(k+1)%3][1]-a[1]));
                if(margins.every(value=>value>0))unionMargin=Math.max(unionMargin,Math.min(...margins));
              }
              missingExamples.push({sourcePixel:[x,y],packedFramePixel:[px,py-row*meta.frameHeight],maximumUnionInteriorMarginPx:unionMargin});
            }
          }
        }
        outsideTotal+=outside;missingTotal+=missing;
        result.views.push({direction:DIRECTIONS[row],inkPixels:ink.inkPixels,inkBounds:ink.bounds,gripPx:v.gripPx,baseAngleRadians:v.baseAngleRadians,gripProjectionErrorPx:gripError,axisProjectionErrorPx:axisError,outsideProjectedCoveragePixels:outside,missingDefiniteGeometryPixels:missing,missingExamples});
      }
      assert.equal(outsideTotal,0,'Weapon ink outside retained projected geometry');
      if(missingTotal){
        const examples=result.views.flatMap(view=>view.missingExamples);
        // This is NOT an art/coverage tolerance: retain the CPU discrepancy and
        // require independent, byte-identical renderer proof of every source
        // frame. Only an edge inside the measured half-subpixel uncertainty can
        // use that proof; any missing core geometry remains a hard failure.
        const bits=provenance.renderer?.subpixelBits;assert.equal(bits,4,'Unmeasured rasterizer subpixel precision');
        const halfSubpixelDiagonal=Math.SQRT2/(2*2**bits);
        assert.ok(isolatedPart&&meta.sourceAction==='idle'&&meta.sourceFrame===0&&p.samplePhase===0&&examples.length===missingTotal);
        assert.ok(examples.every(example=>example.maximumUnionInteriorMarginPx>0&&example.maximumUnionInteriorMarginPx<halfSubpixelDiagonal),'Missing core weapon geometry');
        rasterChecks.push({result,meta,image,views,palette,geometry,body,viewport:{tile:p.tile,worldHeight},
          spec:{...isolatedPart,source:provenance.mesh,character:meta.character,style:meta.style,clips:p.library,height:p.referenceActorHeight}});
        result.rasterBoundaryDiagnostic={nominalCpuMissingPixels:missingTotal,halfSubpixelDiagonalPx:halfSubpixelDiagonal,status:'awaiting exact original renderer reference'};
      }
      Object.assign(result,{status:missingTotal?'pending-raster-verification':'passed',style:meta.style,character:meta.character??null,source,sourceSha256:digest(png),frameWidth:meta.frameWidth,frameHeight:meta.frameHeight,
        worldWidth:meta.worldWidth,worldHeight:meta.worldHeight,primaryGripBone:meta.primaryGripBone,exactVertexPayloadSha256:provenance.selection?.vertexPayloadSha256??null,maxGripProjectionErrorPx:maxGripError,maxAxisProjectionErrorPx:maxAxisError,bodyTrianglesRendered:0});
    }catch(error){result.failures.push(error.message);report.failures.push({id,message:error.message});}
  }
  if(rasterChecks.length){
    for(const file of ['src/engine/math.ts','src/engine/render/models.ts','src/engine/render/renderer.ts','src/engine/render/shaders.ts'])await read(file);
    const readArchived=async relative=>{const bytes=await read(relative);assert.equal(digest(bytes),archived.get(relative)?.sha256);return bytes;};
    const groups=new Map();for(const check of rasterChecks){const key=JSON.stringify(check.viewport);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(check);}
    for(const group of groups.values()){
      try{
        const rendered=await renderJointLayers(group.map(check=>check.spec),{root,readArchived,roster,viewport:group[0].viewport});
        for(const output of rendered){
          const check=group.find(check=>check.spec.id===output.spec.id),{result,meta,image,views}=check;
          try{
            for(let row=0;row<8;row++)assert.ok(views[row].gripSourcePx.every((value,axis)=>close(value,output.result.gpuGrips[row][axis],.001)));
            const reference=packCells(output.image,output.result.tile,output.result.tile,0,views);
            assert.equal(reference.frameWidth,meta.frameWidth);assert.equal(reference.frameHeight,meta.frameHeight);
            assert.ok(reference.rgba.equals(image.rgba),'Actual original renderer reference differs from published weapon RGBA');
            Object.assign(result.rasterBoundaryDiagnostic,{status:'resolved by exact original renderer reference',referenceFrameRgbaSha256:digest(reference.rgba),
              publishedFrameRgbaSha256:digest(image.rgba),rawRenderSha256:output.rawSha256,sourceMeshSha256:meta.provenance.meshSha256,renderer:output.rendererInfo,
              sourceFramesByteIdentical:8,referenceBodyTrianglesRendered:0,nominalCpuDiscrepancyRetained:true});
            result.status='passed';
          }catch(error){result.status='failed';result.failures.push(error.message);report.failures.push({id:meta.id,message:error.message});}
        }
      }catch(error){for(const check of group){check.result.status='failed';check.result.failures.push(error.message);report.failures.push({id:check.meta.id,message:error.message});}}
    }
  }
  const passed=report.layers.filter(layer=>layer.status==='passed').length;
  console.log(`Weapon geometry: ${passed}/63 passed; ${report.failures.length} failures. Catalog includes ${entries.length} actual layers; ${rasterChecks.length} disputed edges checked by exact original weapon-only renderer references.`);
  const tempParent=path.resolve(os.tmpdir()),temp=await fs.mkdtemp(path.join(tempParent,'weapon-catalog-'));
  try {
    const pages=[];for(let first=0;first<entries.length;first+=9){
      const number=pages.length+1,file=`weapon-catalog-${String(number).padStart(2,'0')}.png`,lightFile=file.replace('.png','-light.png');
      const page={number,file,lightFile,width:1856,height:76+Math.min(9,entries.length-first)*264+12,layers:[]};
      for(const [r,entry]of entries.slice(first,first+9).entries()){
        const m=entry.meta,zoom=m.frameWidth<=88&&m.frameHeight<=107?2:1;
        const catalogViews=m.views.map((v,row)=>({row,direction:DIRECTIONS[row],slotX:320+row*192,x:320+row*192+Math.floor((192-m.frameWidth*zoom)/2),y:76+r*264+24+Math.floor((214-m.frameHeight*zoom)/2),gripLabel:`grip ${v.gripPx.map(value=>value.toFixed(1)).join(',')}`}));
        page.layers.push({id:m.id,source:`assets/sprites/${m.image}`,frameWidth:m.frameWidth,frameHeight:m.frameHeight,zoom,
          label:`${m.character??'Generic'} / ${m.style}${m.primaryGripBone==='hand_L'?' / offhand':''}`,detail:`${m.frameWidth}x${m.frameHeight}px / ${zoom}x pixel zoom / ${m.primaryGripBone}`,catalogViews});
      }pages.push(page);
    }
    await fs.writeFile(path.join(temp,'plan.json'),JSON.stringify(pages));await fs.writeFile(path.join(temp,'catalog.ps1'),nativeCatalog);
    if(pages.length){
      const native=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',path.join(temp,'catalog.ps1'),'-Root',root,'-Plan',path.join(temp,'plan.json'),'-Out',temp],{windowsHide:true,shell:false,encoding:'utf8',timeout:60000});
      assert.equal(native.status,0,native.error?.message??native.stderr);
    }
    const catalogOutputs=[];
    for(const page of pages){
      const png=await fs.readFile(path.join(temp,page.file)),copy=decodePNG(png);assert.equal(copy.width,page.width);assert.equal(copy.height,page.height);
      for(const layer of page.layers){
        const image=entries.find(entry=>entry.meta.id===layer.id).image;
        for(const view of layer.catalogViews)for(let y=0;y<layer.frameHeight;y++){
          const expected=Buffer.alloc(layer.frameWidth*layer.zoom*4);
          for(let x=0;x<layer.frameWidth;x++)for(let z=0;z<layer.zoom;z++)image.rgba.copy(expected,(x*layer.zoom+z)*4,((view.row*layer.frameHeight+y)*image.width+x)*4,((view.row*layer.frameHeight+y)*image.width+x+1)*4);
          for(let z=0;z<layer.zoom;z++){const start=((view.y+y*layer.zoom+z)*copy.width+view.x)*4;assert.ok(copy.rgba.subarray(start,start+expected.length).equals(expected),`Native contact RGBA mismatch ${layer.id}/${view.direction}/${y}`);}
        }
      }
      const light=await fs.readFile(path.join(temp,page.lightFile));decodePNG(light);
      report.catalogs.push({...page,file:`${WEAPON_QA}/${page.file}`,lightFile:`${WEAPON_QA}/${page.lightFile}`,sha256:digest(png),lightSha256:digest(light),sourceRgbaByteForByte:true,previewMethod:'Native source-over on white; light preview only, exact RGBA page is authoritative'});
      catalogOutputs.push([`${WEAPON_QA}/${page.file}`,png],[`${WEAPON_QA}/${page.lightFile}`,light]);
    }
    for(const [relative,sha256]of snapshots)assert.equal(digest(await fs.readFile(inside(root,relative))),sha256,`Input changed during catalog QA: ${relative}`);
    for(const file of report.archive.files){const stat=await fs.stat(inside(root,file.asset));assert.equal(stat.size,file.bytes);assert.equal(stat.mtimeMs,file.mtimeMs,'Archived file modified during QA');}
    report.inputs=[...snapshots].map(([asset,sha256])=>({asset,sha256}));
    report.summary={layers:report.layers.length,passed,failed:report.failures.length,catalogedLayers:entries.length,views:entries.length*8,pages:pages.length,exactRgbaCopies:entries.length*8,
      archiveFiles:211,archivePassed:211-report.archive.failures.length,bodyTrianglesRendered:0,referenceRenderedWeaponViews:rasterChecks.length*8,newPublishedWeaponPixels:0,newPaintedWeaponPixels:0,baselineFrustumLabelWarnings:report.warnings.length};
    for(const [relative,bytes]of catalogOutputs)await writeAtomic(root,relative,bytes);
    await writeAtomic(root,`${WEAPON_QA}/weapon-geometry-consistency.json`,JSON.stringify(report,null,2)+'\n');
    const offhands=report.layers.filter(layer=>layer.id.endsWith('_offhand'));
    if(offhands.some(layer=>layer.rigidPrimaryRebind)){
      await writeAtomic(root,`${WEAPON_QA}/weapon-offhand-assessment.json`,JSON.stringify({schema:'modular-weapon-offhand-assessment-v2',version:2,generatedAt:report.generatedAt,
        status:report.failures.length||report.archive.failures.length?'failed':'final same-identity primary-to-left registration verified',
        method:'Original same-identity primary dagger geometry rigidly registered from original weapon bone rest socket to actual hand_L socket, then posed/skinned at hand_L. Translation only: no reflection, scaling, painting, body triangles or primary PNG copying.',
        supersedes:'Previous narrow-bar roll proposals and weapon-catalog-offhand-*.png are obsolete QA-only experiments. Final current layers are in weapon-catalog-01 through 07.',
        layers:offhands,catalogs:report.catalogs.map(page=>({file:page.file,lightFile:page.lightFile,sha256:page.sha256})),
        summary:{layers:offhands.length,reboundDaggers:offhands.filter(layer=>layer.rigidPrimaryRebind).length,shieldUnchanged:1,
          failed:offhands.filter(layer=>layer.status!=='passed').length,archiveFilesPassed:report.summary.archivePassed,bodyTrianglesRendered:0,paintedPixels:0},
        manifestChanged:false,archiveChanged:false},null,2)+'\n');
    }
    console.log(`Catalog: ${pages.length} exact RGBA pages + light previews, ${entries.length*8} copied views; ${WEAPON_QA}/weapon-geometry-consistency.json`);
    return {report,exitCode:report.failures.length||report.archive.failures.length?1:0};
  }finally{
    assert.ok(path.dirname(temp)===tempParent&&/^weapon-catalog-[a-zA-Z0-9]+$/.test(path.basename(temp)));
    assert.ok(!(await fs.lstat(temp)).isSymbolicLink());await fs.rm(temp,{recursive:true,force:false,maxRetries:3,retryDelay:100});
  }
}

// Final offhand QA alias. The earlier narrow-bar roll experiment has been
// superseded by user-authorized same-identity primary-dagger registration.
// No roll sweep is run; final PNGs, independent grips and provenance are checked.
export async function offhandAssessment(options = {}) {
  return weaponCatalog(options);
}

// Projection-only handoff for the explicit Orc Grunt legacy-art exception.
// Existing painted art is NOT the retained equipment bake and must not acquire
// unrelated bone coordinates. No GPU, rasterization or artwork writes occur.
export async function legacyGruntProjection({ root = path.resolve(here, '..') } = {}) {
  root = path.resolve(root);
  const snapshots = new Map();
  const read = async relative => {
    const full = inside(root, relative); await noLinks(root, full); const data = await fs.readFile(full);
    const sha256 = digest(data);
    if (snapshots.has(relative)) assert.equal(snapshots.get(relative), sha256, `Legacy projection input changed: ${relative}`);
    snapshots.set(relative, sha256); return data;
  };
  const json = async relative => JSON.parse((await read(relative)).toString('utf8').replace(/^\uFEFF/, ''));
  const roster = await json('assets/models/manifest.json'), archive = await json('art/characters/model-archive.json');
  const archived = new Map(archive.files.map(file => [file.path, file.sha256]));
  const readArchived = async relative => {
    const bytes = await read(relative); assert.equal(digest(bytes), archived.get(relative), `Retained archive hash mismatch: ${relative}`); return bytes;
  };
  assert.equal(snapshots.get('assets/models/manifest.json'), archived.get('assets/models/manifest.json'));
  const id = 'orc_grunt', entry = roster.characters[id]; assert.equal(entry.rig, 'humanoid');
  const sourceModel = 'assets/models/' + entry.mesh, model = modelHeader(await readArchived(sourceModel));
  assert.equal(model.meta.id, id);
  const bake = await json('art-source/sprite-refresh/equipment-bake.json');
  const code = (await read('scripts/bake-equipment-sprites.mjs')).toString('utf8');
  for (const fragment of ['tile=96,frames=4,H=3.6', 'eye=[0,4.4,8],center=[0,1.25,0]', '-dir*Math.PI/4', 'height:2.2,unarmed:true', "gun?'humanoid-unarmed':'humanoid-sword'", 'frame/(frames-1)', 'draw.palette=palette']) {
    assert.ok(code.includes(fragment), `Equipment bake contract changed: ${fragment}`);
  }
  const manifestFile = inside(root, 'assets/sprites/manifest.json'); await noLinks(root, manifestFile);
  const current = JSON.parse((await fs.readFile(manifestFile)).toString('utf8').replace(/^\uFEFF/, '')).characters[id];
  assert.ok(current, 'Current same-identity Orc Grunt art is required');
  const currentDefinitionSha256 = digest(JSON.stringify(current)), currentImages = [];
  for (const [action, animation] of Object.entries(current.animations)) {
    const source = 'assets/sprites/' + animation.image, image = decodePNG(await read(source));
    const frameWidth = animation.frameWidth ?? current.frameWidth, frameHeight = animation.frameHeight ?? current.frameHeight;
    currentImages.push({ action, source, sha256: snapshots.get(source), width: image.width, height: image.height,
      frameWidth, frameHeight, frames: animation.frames, rows: image.height / frameHeight,
      weaponFreeCertified: false, projectionMatchesCurrentArt: false });
  }
  const existingBakes = bake.characters.filter(record => record.id === id && record.weapon === false);
  for (const receipt of existingBakes) {
    const source = 'assets/sprites/' + receipt.image;
    assert.equal(digest(await read(source)), receipt.sha256, 'Existing grunt bake receipt/hash mismatch');
  }
  // Equipment bake action inventory, reconstructed from immutable receipts,
  // not from the painted grunt's unrelated timing or frame counts.
  const actions = [...new Set(bake.characters.filter(record => record.id === 'christian' && !record.weapon).map(record => record.action))];
  assert.ok(actions.includes('idle') && actions.includes('run') && actions.includes('light1') && actions.includes('heavy'));
  const tracks = {}, tile = 96, height = 2.2, vp = camera(), ground = transform(vp, [0, 0, 0]);
  for (const action of actions) {
    const libraryId = ['shoot', 'reload'].includes(action) ? 'humanoid-unarmed' : 'humanoid-sword';
    const libraryPath = 'assets/models/' + roster.clips[libraryId], library = JSON.parse((await readArchived(libraryPath)).toString('utf8'));
    assert.equal(library.bones.join('|'), model.meta.bones.map(bone => bone.name).join('|'));
    const clip = library.clips[action]; assert.ok(clip, `Missing retained ${action} pose`);
    const anchors = { weapon: Array.from({ length: 8 }, () => []), offhand: Array.from({ length: 8 }, () => []) }, measurements = [];
    for (let frame = 0; frame < 4; frame++) {
      const phase = frame / 3, palette = palettes(model.meta, samplePose(clip, model.meta.bones.length, phase));
      for (let row = 0; row < 8; row++) for (const [slot, bone] of [['weapon', 'weapon'], ['offhand', 'hand_L']]) {
        const index = model.meta.bones.findIndex(value => value.name === bone); assert.ok(index >= 0);
        const actor = actorMatrix(row, height), origin = inverseOrigin(model.meta.bones[index].inverseBind);
        const grip = projectPoint(vp, actor, transform(palette.globals[index], [0, 0, 0]), tile, tile);
        const end = projectPoint(vp, actor, transform(palette.skin[index], origin.map((v, axis) => v + (axis === 1 ? 1 : 0))), tile, tile);
        const axis = end.map((v, k) => v - grip[k]), rotation = Math.atan2(axis[1], axis[0]);
        assert.ok(grip.every(Number.isFinite) && Math.hypot(...axis) > .25, `${action}/${row}/${frame}/${bone}: unstable projected joint axis`);
        anchors[slot][row].push({ x: grip[0] / tile, y: grip[1] / tile, rotation });
        measurements.push({ row, direction: DIRECTIONS[row], frame, phase, slot, bone, gripPx: grip, axisPx: axis });
      }
    }
    tracks[action] = { frames: 4, directions: 8, frameWidth: tile, frameHeight: tile, library: libraryId, clipSource: libraryPath,
      clipSha256: snapshots.get(libraryPath), sourcePhases: [0, 1 / 3, 2 / 3, 1], anchors, measurements,
      normalizedInBounds: Object.values(anchors).every(rows => rows.every(row => row.every(anchor => [anchor.x, anchor.y].every(v => v >= 0 && v <= 1)))) };
  }
  const report = { schema: 'legacy-orc-grunt-projection-v1', version: 1, generatedAt: new Date().toISOString(), character: id,
    status: existingBakes.length ? 'matching-bake-requires-body-and-weapon-removal-validation' : 'no-matching-retained-weapon-free-body',
    runtimeReady: false, manifestPatch: null,
    exception: { identity: id, legacyCurrentArtAllowed: true, newCharacterBodyBakeAllowed: false,
      permittedChanges: ['accessories', 'occlusion masks'], heldWeaponLayerAllowed: false,
      activationCondition: 'A separately verified isolated weapon mask and measured physical-hand anchors on the CURRENT painted art; these model projections do not satisfy this condition.',
      scope: 'Explicit user exception for Orc Grunt ONLY; retain ALL current painted art, including its baked cleaver. Do not propagate to any other identity or mix character art sources within an animation.',
      reason: 'User requested temporary retention of current Orc Grunt sprites after two AI combat-body outputs were unavailable.' },
    existingBodyBakes: existingBakes, equipmentBakeBodyIdentities: [...new Set(bake.characters.filter(record => !record.weapon).map(record => record.id))],
    currentDefinitionSha256, currentImages,
    incompatibleCurrentArt: 'Current 128px painted grunt sheets contain a held cleaver and have different frame counts/poses. These 96px 4-frame bone projections are NOT measured current-art anchors. Do not overlay a second weapon or certify a weapon-free body from this report.',
    projectionReference: { sourceModel, sourceModelSha256: snapshots.get(sourceModel), cameraEye: [0, 4.4, 8], cameraCenter: [0, 1.25, 0],
      frameWidth: tile, frameHeight: tile, worldHeight: 3.6, referenceActorHeight: height, directionOrder: DIRECTIONS,
      pivot: [.5, (1 - ground[1]) / 2], angleUnit: 'radians clockwise from +X', origin: 'normalized frame top-left',
      method: 'Animated weapon/hand_L joint origins and projected rest +Y axis from retained bake poses; projection math only, zero character-body rendering.' },
    tracks, missingForActivation: ['A verified isolated cleaver mask and physical-hand measurements on the current painted body. No new character-body bake is authorized; model projection tracks cannot be substituted for those measurements.',
      'Same-identity waist/storage anchors and per-view hand occlusion QA. No waist anchors or reconstructed covered pixels are invented.'],
    weaponIndex: `${OUTPUT}/index.json`, signatureAttachment: 'signature_orc_grunt_weapon', signatureRuntimeActivationAllowed: false,
    generatedCharacterBodyPixels: 0, artworkFilesChanged: 0, inputs: [...snapshots].map(([asset, sha256]) => ({ asset, sha256 })) };
  for (const [relative, sha256] of snapshots) assert.equal(digest(await fs.readFile(inside(root, relative))), sha256, `Input changed before projection publication: ${relative}`);
  const latest = JSON.parse((await fs.readFile(manifestFile)).toString('utf8').replace(/^\uFEFF/, '')).characters[id];
  assert.equal(digest(JSON.stringify(latest)), currentDefinitionSha256, 'Current grunt definition changed during projection analysis');
  await writeAtomic(root, GRUNT_REPORT, JSON.stringify(report, null, 2) + '\n');
  console.log(`Grunt projection reference: ${actions.length} actions x 4 frames x 8 directions. Existing grunt body bakes: ${existingBakes.length}. Runtime activation prohibited: ${report.status}. No artwork rendered or changed.`);
  return report;
}

// The exported B3D alpha channel is an equipment/material tag, not PNG alpha.
// Reject ambiguous faces instead of letting sleeves, hands or body parts leak.
export function extractJointParts(model, prefix) {
  const groups = new Map(), ranges = new Map();
  const equipmentTag = 64;
  for (let triangle = 0; triangle < model.count / 3; triangle++) {
    const vertices = [0, 1, 2].map(corner => {
      const at = (triangle * 3 + corner) * model.stride, joints = [];
      for (let k = 0; k < 4; k++) if (model.vertices[at + 32 + k]) joints.push({ bone: model.meta.bones[model.vertices[at + 28 + k]]?.name, weight: model.vertices[at + 32 + k] });
      return { tag: model.vertices[at + 27], joints };
    });
    const tagged = vertices.every(v => v.tag === equipmentTag);
    const mentionsWeapon = vertices.some(v => v.joints.some(j => j.bone === 'weapon'));
    assert.ok(!vertices.some(v => v.tag === equipmentTag) || tagged, 'Mixed equipment/body tags in one triangle');
    if (!tagged) { assert.ok(!mentionsWeapon, 'Untagged weapon-weighted triangle needs manual review'); continue; }
    const bone = vertices[0].joints[0]?.bone;
    assert.ok(['weapon', 'hand_L'].includes(bone) && vertices.every(v => v.joints.length === 1 && v.joints[0].bone === bone && v.joints[0].weight === 255), 'Equipment face has mixed/unsupported skin joints; no body geometry may be rendered');
    if (!groups.has(bone)) { groups.set(bone, []); ranges.set(bone, []); }
    groups.get(bone).push(model.vertices.subarray(triangle * 3 * model.stride, (triangle + 1) * 3 * model.stride));
    const intervals = ranges.get(bone), last = intervals.at(-1);
    if (last && last[1] === triangle) last[1]++; else intervals.push([triangle, triangle + 1]);
  }
  assert.ok(groups.has('weapon'), 'Canonical armed identity has no isolated primary weapon');
  return [...groups].map(([joint, spans]) => {
    const id = joint === 'weapon' ? prefix : prefix + '_offhand', vertices = Buffer.concat(spans), count = vertices.length / model.stride;
    const bounds = [Array(3).fill(Infinity), Array(3).fill(-Infinity)];
    for (let v = 0; v < count; v++) for (let axis = 0; axis < 3; axis++) {
      const p = vertices.readFloatLE(v * model.stride + axis * 4); assert.ok(Number.isFinite(p));
      bounds[0][axis] = Math.min(bounds[0][axis], p); bounds[1][axis] = Math.max(bounds[1][axis], p);
    }
    const meta = { ...model.meta, id, vertices: count, bounds }, encoded = Buffer.from(JSON.stringify(meta)), size = Math.ceil(encoded.length / 4) * 4;
    const bytes = Buffer.alloc(16 + size + vertices.length, 32);
    bytes.writeUInt32LE(0x31443342); bytes.writeUInt32LE(model.stride === 56 ? 2 : 1, 4); bytes.writeUInt32LE(size, 8); bytes.writeUInt32LE(count, 12); encoded.copy(bytes, 16); vertices.copy(bytes, 16 + size);
    return { id, joint, model: { meta, vertices, count, stride: model.stride }, bytes,
      selection: { equipmentTag, joint, rigidWeight: 255, triangles: count / 3, sourceTriangles: model.count / 3,
        triangleRanges: ranges.get(joint), vertexPayloadSha256: digest(vertices), bodyTrianglesRendered: 0 } };
  });
}

// User-authorized same-identity secondary dagger. Translation is a proper rigid
// registration (determinant +1): preserve original blade-facing rest orientation
// while replacing its source socket by the real left-hand root. Subsequent pose
// skinning uses hand_L, NOT the primary weapon's animated palette or a bbox grip.
export function rebindPrimaryDagger(parts, model, prefix) {
  const primary = parts.find(part => part.joint === 'weapon'), oldSecondary = parts.find(part => part.joint === 'hand_L');
  assert.ok(primary && oldSecondary, 'Paired dagger requires original primary and secondary parts');
  const sourceIndex = model.meta.bones.findIndex(bone => bone.name === 'weapon'), targetIndex = model.meta.bones.findIndex(bone => bone.name === 'hand_L');
  assert.ok(sourceIndex >= 0 && targetIndex >= 0);
  const sourceGrip = inverseOrigin(model.meta.bones[sourceIndex].inverseBind), targetGrip = inverseOrigin(model.meta.bones[targetIndex].inverseBind);
  const matrix = identity(); for (let axis = 0; axis < 3; axis++) matrix[12 + axis] = targetGrip[axis] - sourceGrip[axis];
  assert.ok(transform(matrix, sourceGrip).every((value, axis) => close(value, targetGrip[axis], 1e-6)), 'Rigid registration misses hand_L root');
  const vertices = Buffer.from(primary.model.vertices), stride = primary.model.stride, bounds = [Array(3).fill(Infinity), Array(3).fill(-Infinity)];
  for (let v = 0; v < primary.model.count; v++) {
    const at = v * stride, point = transform(matrix, [0, 4, 8].map(offset => vertices.readFloatLE(at + offset)));
    for (let axis = 0; axis < 3; axis++) { vertices.writeFloatLE(point[axis], at + axis * 4); bounds[0][axis] = Math.min(bounds[0][axis], point[axis]); bounds[1][axis] = Math.max(bounds[1][axis], point[axis]); }
    assert.equal(vertices[at + 32], 255); assert.equal(vertices[at + 28], sourceIndex);
    vertices[at + 28] = targetIndex;
    // Normals, material/color/alpha tag, UVs and remaining payload byte-for-byte.
    assert.ok(vertices.subarray(at + 12, at + 28).equals(primary.model.vertices.subarray(at + 12, at + 28)));
    assert.ok(vertices.subarray(at + 29, at + stride).equals(primary.model.vertices.subarray(at + 29, at + stride)));
    const relativeSource = [0, 4, 8].map((offset, axis) => primary.model.vertices.readFloatLE(at + offset) - sourceGrip[axis]);
    const relativeTarget = [0, 4, 8].map((offset, axis) => vertices.readFloatLE(at + offset) - targetGrip[axis]);
    assert.ok(relativeSource.every((value, axis) => close(value, relativeTarget[axis], 2e-6)), 'Rebind distorted original dagger geometry');
  }
  const id = prefix + '_offhand', meta = { ...primary.model.meta, id, vertices: primary.model.count, bounds }, encoded = Buffer.from(JSON.stringify(meta)), size = Math.ceil(encoded.length / 4) * 4;
  const bytes = Buffer.alloc(16 + size + vertices.length, 32);
  bytes.writeUInt32LE(0x31443342); bytes.writeUInt32LE(stride === 56 ? 2 : 1, 4); bytes.writeUInt32LE(size, 8); bytes.writeUInt32LE(primary.model.count, 12); encoded.copy(bytes, 16); vertices.copy(bytes, 16 + size);
  const rebind = { method: 'user-authorized same-identity retained primary dagger, rigid rest-socket translation then hand_L pose skinning',
    primarySource: primary.id, primarySourceJoint: 'weapon', secondaryRoot: 'hand_L', sourceMeshIdentity: model.meta.id,
    sourceGripRest: sourceGrip, secondaryGripRest: targetGrip, sourceToSecondaryRestColumnMajor: Array.from(matrix),
    sourceVertexPayloadSha256: primary.selection.vertexPayloadSha256, derivedVertexPayloadSha256: digest(vertices),
    sourceTriangleRanges: primary.selection.triangleRanges, sourceTriangles: primary.selection.triangles,
    replacedWireVertexPayloadSha256: oldSecondary.selection.vertexPayloadSha256,
    geometryShapePreserved: true, normalsMaterialsUvsPreserved: true, determinant: 1, mirror: false, scale: 1, bodyTrianglesRendered: 0 };
  return parts.map(part => part.joint !== 'hand_L' ? part : { id, joint: 'hand_L', model: { meta, vertices, count: primary.model.count, stride }, bytes, rebind,
    selection: { ...primary.selection, joint: 'hand_L', vertexPayloadSha256: digest(vertices) } });
}

function manifestEntry(metadata) {
  const grips = metadata.views.map(view => [{ x: view.pivot[0], y: view.pivot[1], rotation: view.baseAngleRadians }]);
  assert.ok(grips.length === 8 && grips.every(row => row.length === 1 && [row[0].x, row[0].y].every(v => Number.isFinite(v) && v >= 0 && v <= 1) && Number.isFinite(row[0].rotation)), 'Invalid normalized engine grip track');
  return { frameWidth: metadata.frameWidth, frameHeight: metadata.frameHeight, worldWidth: metadata.worldWidth, worldHeight: metadata.worldHeight,
    pivot: [.5, .5], directionOrder: DIRECTIONS, mirror: false, fullFrame: false, jointLayer: true, attachmentFamily: metadata.style,
    animations: { idle: { image: metadata.image, frames: 1, fps: 1, loop: true, directions: 8,
      frameWidth: metadata.frameWidth, frameHeight: metadata.frameHeight, grips } } };
}

async function renderJointLayers(specs, { root, readArchived, roster, viewport }) {
  if (!specs.length) return [];
  const { createServer } = await import('vite'), { chromium } = await import('playwright');
  const tempParent = path.resolve(os.tmpdir()), temp = await fs.mkdtemp(path.join(tempParent, 'weapon-only-render-'));
  let server, browser;
  try {
    // Own ephemeral normal-project Vite transform server; no app startup, build,
    // project cache writes, or dependency on another agent's dev-server process.
    server = await createServer({ configFile: false, root, publicDir: false, cacheDir: path.join(temp, 'vite-cache'), logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, strictPort: false, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
    await server.listen();
    const address = server.httpServer.address(); assert.ok(address && typeof address === 'object');
    const base = `http://127.0.0.1:${address.port}`;
    const routes = new Map(), fixture = { format: 1, texture: 'texture.png', characters: {}, clips: {} };
    routes.set('/__weapon__/texture.png', { body: await readArchived('assets/models/' + roster.texture), contentType: 'image/png' });
    for (const spec of specs) {
      fixture.characters[spec.id] = { mesh: spec.id + '.b3d', clips: spec.clips, height: spec.height, rig: 'humanoid', weapon: spec.style, vertices: spec.model.count };
      routes.set('/__weapon__/' + spec.id + '.b3d', { body: spec.bytes, contentType: 'application/octet-stream' });
      if (!fixture.clips[spec.clips]) {
        const file = roster.clips[spec.clips]; assert.ok(file, `No retained clip library ${spec.clips}`);
        fixture.clips[spec.clips] = file;
        routes.set('/__weapon__/' + file, { body: await readArchived('assets/models/' + file), contentType: 'application/json' });
      }
    }
    routes.set('/__weapon__/manifest.json', { body: JSON.stringify(fixture), contentType: 'application/json' });
    browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined,
      args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const page = await browser.newPage(); page.setDefaultTimeout(120000);
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      assert.equal(url.origin, base, 'Offline weapon renderer must not access external origins');
      if (url.pathname === '/__weapon_preview__') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><canvas id="bake"></canvas>' });
      const response = routes.get(url.pathname);
      if (response) return route.fulfill(response);
      // Only project code/module transforms may pass through; never full models.
      assert.ok(!url.pathname.includes('.b3d') && !url.pathname.startsWith('/models/'), 'Unfiltered model request was blocked');
      return route.continue();
    });
    await page.goto(base + '/__weapon_preview__');
    const rendererInfo = await page.evaluate(async ({ tile, worldHeight: H }) => {
      const { Renderer } = await import('/src/engine/render/renderer.ts');
      const { ModelLibrary, sampleClip, skinPalette, skinnedPoint } = await import('/src/engine/render/models.ts');
      const { mat4, lookAt, mul, project } = await import('/src/engine/math.ts');
      const canvas = document.querySelector('canvas'); canvas.width = canvas.height = tile;
      const renderer = new Renderer(canvas), gl = renderer.gl, models = new ModelLibrary(gl);
      await models.load('/__weapon__/manifest.json'); renderer.models = models;
      const target = gl.createFramebuffer(), texture = gl.createTexture(), depth = gl.createRenderbuffer();
      gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tile, tile, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, tile, tile);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete weapon-only RGBA framebuffer');
      const eye = [0, 4.4, 8], view = lookAt(mat4(), eye, [0, 1.25, 0]), ortho = mat4();
      ortho[0] = ortho[5] = 2 / H; ortho[10] = -2 / 30; ortho[14] = -1;
      const vp = mul(mat4(), ortho, view), raw = new Uint8Array(tile * tile * 4);
      const scene = { sunDir: [-.4, .8, .3], sunCol: [.7, .66, .6], skyCol: [.65, .68, .75], groundCol: [.32, .27, .22], fogCol: [0, 0, 0], fogDensity: 0, fogHeight: 0, library: false };
      window.renderWeaponOnly = spec => {
        const output = document.createElement('canvas'); output.width = tile; output.height = tile * 8;
        const ctx = output.getContext('2d'), gpuGrips = [], gpuAxes = [];
        for (let row = 0; row < 8; row++) {
          models.clear(); models.begin(0);
          models.actor(1, spec.id, 'idle', -row * Math.PI / 4, 0, 0, 0, undefined, 0, 1, 0, { height: spec.height, phase: 0 });
          if (models.draws.length !== 1 || models.draws[0].mesh.count !== spec.vertices) throw Error('Weapon-only draw invariant violated');
          const draw = models.draws[0], meta = draw.mesh.meta, library = models.clips.get(spec.clips), n = meta.bones.length;
          const pose = new Float32Array(n * 10), palette = new Float32Array(n * 16), globals = new Float32Array(n * 16);
          sampleClip(pose, library.clips.idle, 0, n, 0); skinPalette(meta, pose, palette, globals); draw.palette = palette;
          const index = meta.bones.findIndex(bone => bone.name === spec.joint);
          if (spec.restTransform) {
            if (spec.joint !== 'hand_L' || spec.restTransform.length !== 16 || !spec.restTransform.every(Number.isFinite)) throw Error('Invalid offhand QA transform');
            const before = skinnedPoint(spec.restOrigin, palette, index, draw.matrix);
            const matrix = mul(mat4(), palette.subarray(index * 16, (index + 1) * 16), new Float32Array(spec.restTransform));
            palette.set(matrix, index * 16);
            const after = skinnedPoint(spec.restOrigin, palette, index, draw.matrix);
            if (Math.hypot(...after.map((value, axis) => value - before[axis])) > .00001) throw Error('QA roll moved the original grip root');
          }
          const gripWorld = skinnedPoint(spec.restOrigin, palette, index, draw.matrix);
          const axisWorld = skinnedPoint(spec.restOrigin.map((value, axis) => value + (axis === 1 ? spec.forward : 0)), palette, index, draw.matrix);
          const point = p => { const q = project(vp, ...p); return [(q[0] + 1) * tile / 2, (1 - q[1]) * tile / 2]; };
          const grip = point(gripWorld), end = point(axisWorld); gpuGrips.push(grip); gpuAxes.push(end.map((value, axis) => value - grip[axis]));
          gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.disable(gl.SCISSOR_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          renderer.render(vp, eye, [1, 0, 0], [0, 1, 0], [0, 0, -1], scene, { x: 0, y: 0, w: tile, h: tile, clear: false });
          if (renderer.stats.draws !== 1) throw Error('Non-weapon scene draw detected');
          gl.readPixels(0, 0, tile, tile, gl.RGBA, gl.UNSIGNED_BYTE, raw);
          const flipped = new Uint8ClampedArray(raw.length);
          for (let y = 0; y < tile; y++) flipped.set(raw.subarray((tile - 1 - y) * tile * 4, (tile - y) * tile * 4), y * tile * 4);
          ctx.putImageData(new ImageData(flipped, tile, tile), 0, row * tile);
        }
        const error = gl.getError(); if (error) throw Error('Weapon-only GL error ' + error);
        return { png: output.toDataURL('image/png').split(',')[1], gpuGrips, gpuAxes, tile, worldHeight: H, bodyTrianglesRendered: 0 };
      };
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return { renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), subpixelBits: gl.getParameter(gl.SUBPIXEL_BITS), tile, worldHeight: H, filteredMeshCount: models.assets.size };
    }, viewport);
    const rendered = [];
    for (const spec of specs) {
      const jointIndex = spec.model.meta.bones.findIndex(bone => bone.name === spec.joint), restOrigin = inverseOrigin(spec.model.meta.bones[jointIndex].inverseBind);
      const result = await page.evaluate(spec => window.renderWeaponOnly(spec), { id: spec.id, height: spec.height, joint: spec.joint, vertices: spec.model.count, clips: spec.clips, restOrigin, forward: GUNS.has(spec.style) ? -1 : 1, restTransform: spec.restTransform });
      rendered.push({ spec, image: decodePNG(Buffer.from(result.png, 'base64')), rawSha256: digest(Buffer.from(result.png, 'base64')), result, rendererInfo });
      console.log(`RENDER ${spec.id}: ${spec.selection.triangles} isolated ${spec.joint} triangles, zero body triangles`);
    }
    return rendered;
  } finally {
    // Never close another agent's server/browser. Cleanup is scoped to this run.
    try { if (browser) await browser.close(); } finally {
      try { if (server) await server.close(); } finally {
        assert.ok(path.dirname(temp) === tempParent && /^weapon-only-render-[a-zA-Z0-9]+$/.test(path.basename(temp)));
        assert.ok(!(await fs.lstat(temp)).isSymbolicLink() && path.dirname(await fs.realpath(temp)) === await fs.realpath(tempParent));
        await fs.rm(temp, { recursive: true, force: false, maxRetries: 3, retryDelay: 100 });
      }
    }
  }
}

async function canonicalAndSplitWeapons({ root, roster, read, readArchived, snapshots, options, report }) {
  const specs = [], defaults = {}, loadouts = {};
  const characters = Object.entries(roster.characters);
  assert.equal(characters.length, 90, 'Canonical defaults require the complete 90-identity retained roster');
  const addSource = async (entry, prefix, character, style) => {
    assert.match(prefix, /^[a-z][a-z0-9_]*$/, 'Unsafe layer identity');
    const source = 'assets/models/' + entry.mesh, model = modelHeader(await readArchived(source));
    assert.equal(model.meta.id, character ?? 'weapon_' + style);
    const originalParts = extractJointParts(model, prefix), parts = style === 'knives' ? rebindPrimaryDagger(originalParts, model, prefix) : originalParts;
    for (const part of parts) specs.push({ ...part, source, character, style, clips: entry.clips, height: character ? entry.height : 2.2 });
    return parts;
  };
  const layer = part => ({ id: part.id, slot: part.joint === 'weapon' ? 'weapon' : 'offhand', kind: 'weapon', showWhenUnarmed: false });
  if (options.canonical) for (const [id, entry] of characters) {
    if (entry.weapon === 'none') { defaults[id] = { canonicalWeapon: 'none', jointAttachment: null, equipmentLayers: [], requiredBodySlots: [], manifestPatch: { equipmentLayers: [] }, clearFields: ['jointAttachment'] }; continue; }
    assert.equal(entry.rig, 'humanoid', `Armed non-humanoid ${id} needs authored joint calibration; no humanoid substitution`);
    const parts = await addSource(entry, `signature_${id}_weapon`, id, entry.weapon), primary = parts.find(part => part.joint === 'weapon');
    const equipmentLayers = parts.map(layer);
    defaults[id] = { canonicalWeapon: entry.weapon, jointAttachment: primary.id, equipmentLayers,
      requiredBodySlots: [...new Set(['weapon', 'waist', ...equipmentLayers.map(item => item.slot)])],
      manifestPatch: { jointAttachment: primary.id, equipmentLayers }, clearFields: [],
      note: 'Defaults only; activate after same-identity AI body/hand anchors are approved. Engine stows the primary to waist for idle/ready/run. No anchors were guessed.' };
  }
  if (options.generic) for (const style of options.styles.filter(style => ['bow', 'knives'].includes(style))) {
    const parts = await addSource(roster.attachments['weapon_' + style], 'weapon_' + style, null, style);
    loadouts[style] = { jointAttachment: 'weapon_' + style, equipmentLayers: parts.map(layer), requiredBodySlots: [...new Set(['weapon', 'waist', ...parts.map(part => layer(part).slot)])] };
  }
  // Hash all project code used to render. Main-owned files are never edited.
  for (const file of ['src/engine/math.ts', 'src/engine/render/models.ts', 'src/engine/render/renderer.ts', 'src/engine/render/shaders.ts']) await read(file);
  // Measure all retained weapon vertices BEFORE rendering. Expand camera extent
  // and pixel resolution together: never shrink long weapons to fit a fixed
  // full-body viewport, and never accept clipped tips. Pixel/world scale stays
  // exactly 256 / 3.6 for every canonical identity and all eight real views.
  const inputs = new Map(), initialTile = 256, initialWorldHeight = 3.6, overflow = [];
  let requiredHalf = initialTile / 2;
  for (const spec of specs) {
    const libraryPath = 'assets/models/' + roster.clips[spec.clips];
    const library = JSON.parse((await readArchived(libraryPath)).toString('utf8'));
    assert.equal(library.bones.join('|'), spec.model.meta.bones.map(bone => bone.name).join('|'));
    const palette = palettes(spec.model.meta, samplePose(library.clips.idle, spec.model.meta.bones.length, 0));
    const geometry = weaponGeometry(spec.model, spec.model.meta, spec.joint);
    const initialViews = projections(spec.model.meta, palette, geometry, initialTile, initialTile, spec.style, { joint: spec.joint, height: spec.height });
    for (const [row, view] of initialViews.entries()) {
      const extent = Math.max(...view.projectedGeometryBounds.map(value => Math.abs(value - initialTile / 2)), ...view.gripSourcePx.map(value => Math.abs(value - initialTile / 2)));
      requiredHalf = Math.max(requiredHalf, extent + 8);
      if (extent + 8 > initialTile / 2) overflow.push({ id: spec.id, direction: DIRECTIONS[row], bounds: view.projectedGeometryBounds,
        grip: view.gripSourcePx, requiredMarginPx: 8, beyondInitialMarginPx: extent + 8 - initialTile / 2 });
    }
    inputs.set(spec.id, { libraryPath, palette, geometry });
  }
  const tile = Math.ceil(requiredHalf) * 2, viewport = { tile, worldHeight: tile * initialWorldHeight / initialTile };
  assert.ok(tile <= 1024, `Unexpectedly large weapon-only viewport ${tile}px; manual source review required`);
  report.weaponViewport = { initial: { tile: initialTile, worldHeight: initialWorldHeight }, selected: viewport, overflow,
    method: 'Expand viewport and resolution equally from measured geometry+bone roots; unchanged camera center, actor height and world units per pixel.' };
  if (overflow.length) console.log(`Viewport ${initialTile}->${tile}px at unchanged world scale; ${overflow.length} measured view extents required expansion. First: ${JSON.stringify(overflow[0])}`);
  const outputs = await renderJointLayers(specs, { root, readArchived, roster, viewport }), prepared = [];
  for (const output of outputs) {
    const { spec, image, result, rendererInfo } = output, { libraryPath, palette, geometry } = inputs.get(spec.id);
    const views = projections(spec.model.meta, palette, geometry, result.tile, result.tile, spec.style, { joint: spec.joint, height: spec.height, worldHeight: result.worldHeight });
    for (let row = 0; row < 8; row++) {
      assert.ok(views[row].gripSourcePx.every((value, axis) => close(value, result.gpuGrips[row][axis], .001)), `${spec.id}/${DIRECTIONS[row]}: independent bone projection mismatch`);
      assert.ok(views[row].axisPx.every((value, axis) => close(value, result.gpuAxes[row][axis], .001)), `${spec.id}/${DIRECTIONS[row]}: independent axis projection mismatch`);
    }
    let packed;
    try { packed = packCells(image, result.tile, result.tile, 0, views); }
    catch (error) { throw Error(`${spec.id}: ${error.message}`, { cause: error }); }
    const metadata = { schema: SCHEMA, version: 1, id: spec.id, character: spec.character, style: spec.style, kind: 'weapon',
      image: `modular-weapons/${spec.id}.png`, sha256: digest(packed.png), source: spec.source, sourceSha256: snapshots.get(spec.source),
      sourceAction: 'idle', sourceFrame: 0, width: packed.width, height: packed.height, frameWidth: packed.frameWidth, frameHeight: packed.frameHeight,
      frames: 1, rows: 8, directions: 8, directionOrder: DIRECTIONS, mirror: false, fullFrame: false,
      worldWidth: packed.frameWidth * result.worldHeight / result.tile, worldHeight: packed.frameHeight * result.worldHeight / result.tile,
      primaryGripBone: spec.joint, gripVerified: true, rigidSingleGrip: true, runtimeReady: true, views: packed.views,
      sourceSkinJoints: geometry.joints, requiredAnchors: [spec.joint], requiredBodySlot: spec.joint === 'weapon' ? 'weapon' : 'offhand',
      projection: { ...report.projection, tile: result.tile, worldHeight: result.worldHeight, worldUnitsPerPixel: result.worldHeight / result.tile,
        referenceActorHeight: spec.height, modelScale: spec.height / 1.963, library: spec.clips, action: 'idle', sourceFrame: 0, samplePhase: 0,
        note: 'Independent Node and project-renderer animated bone/axis projections agree within .001px. Only filtered equipment triangles were sent to the renderer.' },
      coordinates: report.coordinates,
      provenance: { method: spec.rebind ? 'User-authorized OFFLINE WEAPON-ONLY render of same-identity original primary dagger geometry rigidly registered/reweighted to actual hand_L; no body triangles, painting, mirroring or shape change.' : 'User-authorized OFFLINE WEAPON-ONLY render of unchanged retained geometry/materials/UVs; not AI; not a character-body bake.',
        archive: 'art/characters/model-archive.json', mesh: spec.source, meshSha256: snapshots.get(spec.source), clipSource: libraryPath, clipSha256: snapshots.get(libraryPath),
        texture: 'assets/models/' + roster.texture, textureSha256: snapshots.get('assets/models/' + roster.texture),
        selection: spec.selection, ...(spec.rebind ? { rebind: { ...spec.rebind, sourceMeshSha256: snapshots.get(spec.source) } } : {}), renderer: rendererInfo, rawRenderSha256: output.rawSha256,
        limitations: 'Same-identity AI-body anchors, hand occlusion and visibility remain the main pipeline responsibility. Secondary parts require an independently authored offhand anchor.' } };
    metadata.manifest = manifestEntry(metadata); prepared.push({ id: spec.id, png: packed.png, metadata });
  }
  return { prepared, defaults, loadouts };
}

async function validateEngineSchema(root, prepared, index, read) {
  // Use the engine's real validator, not a second interpretation of its schema.
  // SSR transforms only; no app startup, character rendering or project cache.
  await read('src/engine/render/sprites.ts'); await read('src/engine/render/direction.ts');
  const { createServer } = await import('vite');
  const parent = path.resolve(os.tmpdir()), temp = await fs.mkdtemp(path.join(parent, 'weapon-schema-'));
  let server;
  try {
    server = await createServer({ root, configFile: false, publicDir: false, cacheDir: path.join(temp, 'vite-cache'), logLevel: 'error',
      server: { watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
    const { validateSheet } = await server.ssrLoadModule('/src/engine/render/sprites.ts');
    for (const item of prepared) {
      const entry = item.metadata.manifest;
      assert.ok(entry.jointLayer && entry.fullFrame === false && Number.isFinite(entry.worldHeight) && entry.worldHeight > 0);
      validateSheet(item.id + '/idle', entry.animations.idle, entry, item.metadata.width, item.metadata.height);
    }
    for (const [id, value] of Object.entries(index.characterDefaults)) {
      if (value.canonicalWeapon === 'none') {
        assert.equal(value.jointAttachment, null); assert.equal(value.equipmentLayers.length, 0); continue;
      }
      assert.ok(index.attachments[value.jointAttachment]?.jointLayer, `${id}: unresolved signature default`);
      for (const layer of value.equipmentLayers) assert.ok(index.attachments[layer.id]?.jointLayer, `${id}: unresolved independent joint layer`);
    }
    for (const [style, value] of Object.entries(index.genericLoadouts)) for (const layer of value.equipmentLayers) {
      assert.ok(index.attachments[layer.id]?.jointLayer, `${style}: unresolved generic joint layer`);
    }
    return { validator: 'src/engine/render/sprites.ts:validateSheet', attachments: prepared.length,
      characterDefaultsResolved: Object.keys(index.characterDefaults).length, genericLoadoutsResolved: Object.keys(index.genericLoadouts).length };
  } finally {
    try { if (server) await server.close(); } finally {
      assert.ok(path.dirname(temp) === parent && /^weapon-schema-[a-zA-Z0-9]+$/.test(path.basename(temp)));
      assert.ok(!(await fs.lstat(temp)).isSymbolicLink() && path.dirname(await fs.realpath(temp)) === await fs.realpath(parent));
      await fs.rm(temp, { recursive: true, force: false, maxRetries: 3, retryDelay: 100 });
    }
  }
}

export async function packWeapons(options) {
  options = { root: path.resolve(here, '..'), styles: STYLES, action: 'idle', frame: 0, analyzeOnly: false, canonical: true, generic: true, ...options };
  if (options.canonical || options.generic && options.styles.some(style => ['bow', 'knives'].includes(style))) {
    assert.ok(options.action === 'idle' && options.frame === 0, 'Canonical/split layers currently use authored idle sample 0 only');
  }
  const root = path.resolve(options.root), snapshots = new Map();
  const read = async relative => {
    const full = inside(root, relative); await noLinks(root, full); const bytes = await fs.readFile(full); const sha256 = digest(bytes);
    if (snapshots.has(relative)) assert.equal(snapshots.get(relative), sha256, `Input changed during analysis: ${relative}`);
    snapshots.set(relative, sha256); return bytes;
  };
  const json = async relative => JSON.parse((await read(relative)).toString('utf8').replace(/^\uFEFF/, ''));
  const [roster, bake, bakeScript, archive] = await Promise.all([json('assets/models/manifest.json'), json('art-source/sprite-refresh/equipment-bake.json'), read('scripts/bake-equipment-sprites.mjs'), json('art/characters/model-archive.json')]);
  const archivedFiles = new Map(archive.files.map(file => [file.path, file.sha256]));
  const readArchived = async relative => {
    const bytes = await read(relative); assert.equal(digest(bytes), archivedFiles.get(relative), `Retained archive hash mismatch: ${relative}`); return bytes;
  };
  assert.equal(snapshots.get('assets/models/manifest.json'), archivedFiles.get('assets/models/manifest.json'), 'Retained model manifest hash mismatch');
  const code = bakeScript.toString('utf8');
  // Refuse silent drift of the hard-coded reconstruction below. No eval/source execution.
  for (const fragment of ['tile=96,frames=4,H=3.6', 'eye=[0,4.4,8],center=[0,1.25,0]', "weapon?'christian':id", '-dir*Math.PI/4', 'height:2.2,attachment:id', "gun?'humanoid-unarmed':'humanoid-sword'", 'frame/(frames-1)', 'draw.palette=palette']) assert.ok(code.includes(fragment), `Original bake contract changed (${fragment}); grip projection needs review`);
  const body = modelHeader(await readArchived('assets/models/' + roster.characters.christian.mesh));
  const libraryId = ['shoot', 'reload'].includes(options.action) ? 'humanoid-unarmed' : 'humanoid-sword';
  const library = JSON.parse((await readArchived('assets/models/' + roster.clips[libraryId])).toString('utf8'));
  assert.equal(library.bones.join('|'), body.meta.bones.map(b => b.name).join('|'), 'Original bake clip/body skeleton mismatch');
  const clip = library.clips[options.action]; assert.ok(clip, `Archived bake has no action ${options.action}`);
  const palette = palettes(body.meta, samplePose(clip, body.meta.bones.length, options.frame / 3));
  const vp = camera(), ground = transform(vp, [0, 0, 0]), groundPivot = [.5, (1 - ground[1]) / 2];
  const report = { schema: SCHEMA, version: 1, generatedAt: new Date().toISOString(), analyzeOnly: options.analyzeOnly,
    method: 'Lossless RGBA crops of original single-joint equipment PNGs plus user-authorized retained WEAPON-ONLY renders for canonical and multipart equipment. No character bodies, archive edits, invented geometry or painted pixels.',
    coordinates: { origin: 'top-left pixel corners', angleUnit: 'radians', clockwisePositive: true,
      mapping: 'handPx + scale * R(targetAngle - baseAngleRadians) * (srcPx - gripPx)', pivotSpace: 'normalized within individual direction frame, not whole atlas' },
    projection: { cameraEye: [0, 4.4, 8], cameraCenter: [0, 1.25, 0], worldHeight: 3.6, tile: 96, referenceActorHeight: 2.2,
      naturalHumanoidHeight: 1.963, modelScale: 2.2 / 1.963, sourceGroundPivot: groundPivot, worldUnitsPerPixel: 3.6 / 96, subpixelGridPx: 1 / 16,
      library: libraryId, action: options.action, sourceFrame: options.frame, samplePhase: options.frame / 3,
      note: 'Source idle firearms were baked with sword-idle palette, not idle_gun. Every PNG ink pixel must lie in projected triangle coverage; every strict-interior projected pixel must exist in the PNG. Exact subpixel edge ties are reported, not treated as missing art. No new rendered pixels.' },
    directionOrder: DIRECTIONS, attachments: {}, failures: [], warnings: [] };
  const prepared = [], genericLoadouts = {};
  for (const style of options.generic ? options.styles.filter(style => !['bow', 'knives'].includes(style)) : []) {
    const id = 'weapon_' + style;
    try {
      assert.ok(STYLES.includes(style), `Unsupported weapon style ${style}`);
      const receipt = bake.characters.find(record => record.id === id && record.action === options.action && record.weapon === true);
      assert.ok(receipt && receipt.image === `equipment/${id}-${options.action}.png`, `Missing original weapon-only bake receipt ${id}/${options.action}`);
      const fw = receipt.tile, fh = receipt.tile;
      assert.ok(fw === 96 && receipt.frames === 4 && receipt.directions === 8, 'Original bake requires 4 columns x 8 directions at 96px');
      assert.ok(close(receipt.worldHeight, 3.6) && receipt.pivot.every((v, i) => close(v, groundPivot[i])), 'Original bake camera/ground pivot does not match receipt');
      const source = 'assets/sprites/' + receipt.image, sourceBytes = await read(source), sourceSha256 = digest(sourceBytes);
      assert.equal(receipt.sha256, sourceSha256, 'Original equipment-bake receipt/hash mismatch');
      const image = decodePNG(sourceBytes); assert.equal(image.width, fw * 4); assert.equal(image.height, fh * 8);
      const modelPath = 'assets/models/' + roster.attachments[id].mesh, model = modelHeader(await readArchived(modelPath)); assert.equal(model.meta.id, id);
      const geometry = weaponGeometry(model, body.meta), views = projections(body.meta, palette, geometry, fw, fh, style);
      const packed = packCells(image, fw, fh, options.frame, views);
      for (const view of packed.views) {
        const error = Math.max(...view.sourceInkBounds.map((bound, i) => Math.abs(bound - view.projectedRasterBounds[i])));
        view.projectionBoundsErrorPx = error;
        view.projectionGeometryBoundsErrorPx = Math.max(...view.sourceInkBounds.map((bound, i) => Math.abs(bound - view.projectedGeometryBounds[i])));
        let outsideInkPixels = 0, missingDefinitePixels = 0, projectedPixels = 0, unusedPossiblePixels = 0, ambiguousEdgePixels = 0;
        const outsideExamples = [];
        for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
          const ink = image.rgba[((view.row * fh + y) * image.width + options.frame * fw + x) * 4 + 3] > 0;
          const predicted = views[view.row]._coverage[y * fw + x] > 0;
          const definite = views[view.row]._definite[y * fw + x] > 0;
          if (predicted) projectedPixels++;
          if (predicted && !definite) ambiguousEdgePixels++;
          if (ink && !predicted) { outsideInkPixels++; if (outsideExamples.length < 8) outsideExamples.push([x, y]); }
          if (!ink && predicted) unusedPossiblePixels++;
          if (!ink && definite) missingDefinitePixels++;
        }
        view.projectionCoverage = { projectedPixels, outsideInkPixels, missingDefinitePixels, unusedPossiblePixels, ambiguousEdgePixels, subpixelBits: 4, outsideExamples };
        assert.ok(outsideInkPixels === 0 && missingDefinitePixels === 0, `${id}/${view.direction}: original projection disagrees with PNG (raster bounds ${error}px, outside ink ${outsideInkPixels}, missing strict-interior pixels ${missingDefinitePixels}); grip not certified`);
        assert.ok(view.gripPx.every(Number.isFinite) && view.pivot.every(Number.isFinite));
      }
      const multipart = geometry.joints.length > 1;
      assert.ok(!multipart, `${id}: multipart equipment must use separate joint render path`);
      const metadata = { schema: SCHEMA, version: 1, id, style, kind: 'weapon', image: `modular-weapons/${id}.png`,
        sha256: digest(packed.png), source, sourceSha256, sourceAction: options.action, sourceFrame: options.frame,
        width: packed.width, height: packed.height, frameWidth: packed.frameWidth, frameHeight: packed.frameHeight, frames: 1, rows: 8, directions: 8,
        worldWidth: packed.frameWidth * 3.6 / 96, worldHeight: packed.frameHeight * 3.6 / 96,
        directionOrder: DIRECTIONS, mirror: false, fullFrame: false, gripVerified: true, primaryGripBone: 'weapon',
        rigidSingleGrip: !multipart, runtimeReady: !multipart, sourceSkinJoints: geometry.joints,
        requiredAnchors: geometry.joints.map(joint => joint.bone), views: packed.views, coordinates: report.coordinates, projection: report.projection,
        provenance: { method: 'Lossless byte-for-byte RGBA crop of existing weapon-only equipment PNG. No new rendered or painted pixels.', equipmentBake: 'art-source/sprite-refresh/equipment-bake.json', archive: 'art/characters/model-archive.json',
          mesh: modelPath, meshSha256: snapshots.get(modelPath), poseModel: 'assets/models/' + roster.characters.christian.mesh,
          poseModelSha256: snapshots.get('assets/models/' + roster.characters.christian.mesh), clipSource: 'assets/models/' + roster.clips[libraryId], clipSha256: snapshots.get('assets/models/' + roster.clips[libraryId]),
          limitations: multipart ? 'Composite contains independently skinned equipment. Do NOT rotate the entire atlas around the primary hand. Separate/re-anchor secondary parts; no missing/occluded pixels were invented.' : 'New AI-body grip, scale and hand-occlusion calibration remain the character pipeline responsibility.' } };
      metadata.manifest = manifestEntry(metadata);
      report.attachments[id] = metadata; prepared.push({ id, png: packed.png, metadata });
      genericLoadouts[style] = { jointAttachment: id, equipmentLayers: [{ id, slot: 'weapon', kind: 'weapon', showWhenUnarmed: false }], requiredBodySlots: ['weapon', 'waist'] };
      if (multipart) report.warnings.push({ id, category: 'multipart-equipment', bones: metadata.requiredAnchors, message: metadata.provenance.limitations });
      console.log(`PASS ${id}: ${packed.frameWidth}x${packed.frameHeight} x8; grip verified${multipart ? '; MULTIPART, not single-grip runtime ready' : ''}`);
    } catch (error) { report.failures.push({ id, message: error.message }); console.error(`FAIL ${id}: ${error.message}`); }
  }
  let characterDefaults = {};
  try {
    const result = await canonicalAndSplitWeapons({ root, roster, read, readArchived, snapshots, options, report });
    characterDefaults = result.defaults; Object.assign(genericLoadouts, result.loadouts);
    for (const item of result.prepared) { assert.ok(!report.attachments[item.id], 'Duplicate weapon output id'); report.attachments[item.id] = item.metadata; prepared.push(item); }
  } catch (error) { report.failures.push({ stage: 'canonical-or-split-weapon-render', message: error.stack ?? error.message }); console.error(`FAIL weapon-only render: ${error.stack ?? error.message}`); }
  report.characterDefaults = characterDefaults;
  report.defaultsComplete = options.canonical && Object.keys(characterDefaults).length === 90 && !report.failures.length;
  const index = { schema: SCHEMA, version: 1, generatedAt: report.generatedAt,
    attachments: Object.fromEntries(prepared.map(item => [item.id, item.metadata.manifest])), characterDefaults, genericLoadouts,
    defaultsComplete: report.defaultsComplete,
    integration: { activation: 'Main ingester only, after same-identity AI body anchors and occlusion QA; no manifest was changed.',
      unarmedDefaults: 'Apply manifestPatch then delete clearFields. Null jointAttachment is index metadata only, never a manifest value.',
      replacement: 'Replace the full weapon equipmentLayers loadout when inventory changes; replacing only the primary leaves a canonical shield/paired offhand behind.',
      anchors: 'Primary requires weapon and waist (engine stows idle/ready/run); secondary requires offhand. Per-frame body anchors are not supplied or inferred.' } };
  try { report.engineSchema = await validateEngineSchema(root, prepared, index, read); }
  catch (error) { report.failures.push({ stage: 'engine-schema', message: error.message }); }
  report.defaultsComplete = index.defaultsComplete = report.defaultsComplete && !report.failures.length;
  // Ensure all inputs are still the exact versions whose projection was tested.
  for (const [relative, sha256] of snapshots) assert.equal(digest(await fs.readFile(inside(root, relative))), sha256, `Input changed before publication: ${relative}`);
  report.inputs = [...snapshots].map(([asset, sha256]) => ({ asset, sha256 }));
  report.summary = { requestedGenericStyles: options.generic ? options.styles.length : 0, packed: prepared.length, failed: report.failures.length,
    singleGripReady: prepared.filter(item => item.metadata.runtimeReady).length, multipartNeedsAnchors: report.warnings.length,
    canonicalDefaults: Object.keys(characterDefaults).length, canonicalArmed: Object.values(characterDefaults).filter(item => item.canonicalWeapon !== 'none').length,
    canonicalUnarmed: Object.values(characterDefaults).filter(item => item.canonicalWeapon === 'none').length,
    canonicalLayers: prepared.filter(item => item.metadata.character).length,
    weaponOnlyRenderedLayers: prepared.filter(item => item.metadata.provenance.selection).length,
    frames: prepared.length * 8, bodyTrianglesRendered: 0, sourcePixelsRescaled: 0, newPaintedPixels: 0 };
  // Fail the batch closed: never replace a valid runtime set with a partially verified one.
  if (!options.analyzeOnly && !report.failures.length) {
    for (const item of prepared) {
      await writeAtomic(root, `${OUTPUT}/${item.id}.png`, item.png);
      await writeAtomic(root, `${OUTPUT}/${item.id}.json`, JSON.stringify(item.metadata, null, 2) + '\n');
    }
    await writeAtomic(root, `${OUTPUT}/index.json`, JSON.stringify(index, null, 2) + '\n');
  }
  report.runtimeWritten = !options.analyzeOnly && !report.failures.length;
  await writeAtomic(root, REPORT, JSON.stringify(report, null, 2) + '\n');
  console.log(`Weapons: ${prepared.length} layers / ${report.summary.frames} views verified; ${report.summary.canonicalDefaults}/90 defaults; ${report.failures.length} failures. ${options.analyzeOnly ? 'Analysis only.' : report.runtimeWritten ? 'Runtime sidecars and index written.' : 'No runtime files written.'}`);
  return { report, exitCode: report.failures.length ? 1 : 0 };
}

export async function selfTest() {
  const rollOrigin = [-.52, .91, .07];
  for (const radians of [0, Math.PI / 4, Math.PI / 2, Math.PI]) {
    const roll = restGripRoll(rollOrigin, radians), rotatedOrigin = transform(roll, rollOrigin);
    assert.ok(rotatedOrigin.every((value, axis) => close(value, rollOrigin[axis], 1e-6)), 'Rigid roll displaced grip');
    const alongBlade = transform(roll, rollOrigin.map((value, axis) => value + (axis === 1 ? .4 : 0)));
    assert.ok(alongBlade.every((value, axis) => close(value, rollOrigin[axis] + (axis === 1 ? .4 : 0), 1e-6)), 'Roll tilted/stretched blade long axis');
    for (const point of [[.03, .4, .02], [-.02, -.07, -.01]]) {
      const rotated = transform(roll, point.map((value, axis) => value + rollOrigin[axis]));
      assert.ok(close(Math.hypot(...point), Math.hypot(...rotated.map((value, axis) => value - rollOrigin[axis])), 1e-6), 'Nonrigid roll');
    }
  }
  // Asymmetric dummy RGBA rectangles; never project art or a fake weapon/body.
  const fw = 24, fh = 28, image = { width: fw * 4, height: fh * 8, rgba: Buffer.alloc(fw * 4 * fh * 8 * 4) };
  for (let row = 0; row < 8; row++) for (let column = 0; column < 4; column++) for (let y = 6; y < 20; y++) for (let x = 4; x < 10 + row % 3; x++) {
    const at = ((row * fh + y) * image.width + column * fw + x) * 4;
    image.rgba.set([30 + row * 17, 51 + column * 9, 170, x === 4 ? 37 : 255], at);
  }
  // Nonzero RGB with alpha zero must also survive inside the crop.
  image.rgba.set([7, 11, 19, 0], ((12 * image.width) + 2 * fw + 7) * 4);
  const snapshot = Buffer.from(image.rgba), source = encodePNG(image, [0, 1, 2, 3, 4]);
  assert.deepEqual(decodePNG(source).rgba, image.rgba, 'All five PNG filters must round-trip');
  const corrupt = Buffer.from(source); corrupt[corrupt.length - 1] ^= 1; assert.throws(() => decodePNG(corrupt), /CRC/);
  assert.throws(() => decodePNG(source.subarray(0, source.length - 5)), /Truncated/);
  const projected = DIRECTIONS.map((_, row) => ({ gripSourcePx: [5.25 + row / 10, 15.75], baseAngleRadians: -.7, secondaryAnchors: [] }));
  const packed = packCells(decodePNG(source), fw, fh, 2, projected);
  assert.deepEqual(image.rgba, snapshot, 'Packing must not edit source');
  assert.equal(packed.views.length, 8); assert.equal(packed.frameWidth, 12); assert.equal(packed.frameHeight, 18);
  assert.ok(!close(packed.views[0].gripPx[0], packed.frameWidth / 2), 'Grip must not become bbox center');
  assert.ok(close(packed.views[0].gripPx[0], 3.25) && close(packed.views[0].gripPx[1], 11.75));
  const outside = projected.map(view => ({ ...view, gripSourcePx: [fw - .1, fh - .1] }));
  const expanded = packCells(decodePNG(source), fw, fh, 2, outside);
  assert.ok(expanded.views.every(view => view.sourceCropBounds[2] <= fw && view.sourceCropBounds[3] <= fh && view.pivot.every(v => v >= 0 && v <= 1)), 'True grip outside ink must stay valid without reading beyond source');
  const engine = manifestEntry({ ...packed, worldWidth: 1, worldHeight: 1, style: 'fixture', image: 'fixture.png' });
  assert.ok(engine.jointLayer && !engine.fullFrame && engine.animations.idle.grips.length === 8);
  assert.deepEqual([...packed.rgba.subarray(((12 - 6 + 2) * packed.width + 7 - 4 + 2) * 4, ((12 - 6 + 2) * packed.width + 7 - 4 + 2) * 4 + 4)], [7, 11, 19, 0], 'Transparent RGB inside selected crop is preserved');
  const bad = { ...image, rgba: Buffer.from(image.rgba) }; bad.rgba.fill(0, 0, image.width * fh * 4);
  assert.throws(() => packCells(bad, fw, fh, 2, projected), /Empty/);
  const clipped = { ...image, rgba: Buffer.from(image.rgba) }; clipped.rgba[((10 * image.width) + 2 * fw) * 4 + 3] = 1;
  assert.throws(() => packCells(clipped, fw, fh, 2, projected), /edge/);
  const occupancy = projectedOccupancy([[1, 1], [5, 1], [1, 5]], 8, 8);
  assert.equal(occupancy.definite[2 * 8 + 2], 1, 'Strict triangle interior is mandatory');
  assert.equal(occupancy.coverage[2 * 8 + 3], 1, 'Exact subpixel edge may be covered');
  assert.equal(occupancy.definite[2 * 8 + 3], 0, 'Exact edge is not a fabricated interior');
  assert.equal(occupancy.coverage[5 * 8 + 5], 0, 'Outside triangle cannot be accepted');
  const vp = camera(), ground = transform(vp, [0, 0, 0]); assert.ok(close((1 - ground[1]) / 2, .8230793476104736));
  // Mechanical face-group fixture: never retained/project artwork. Distinct
  // complete payloads prove that UV/material bytes survive extraction unchanged.
  const stride = 56, vertices = Buffer.alloc(9 * stride), bones = ['chest', 'weapon', 'hand_L'].map((name,index) => {
    const inverseBind=Array.from(identity());inverseBind[12]=-index;return { name,inverseBind };
  });
  for (let triangle = 0; triangle < 3; triangle++) for (let corner = 0; corner < 3; corner++) {
    const at = (triangle * 3 + corner) * stride;
    vertices.fill(15 + triangle, at, at + stride);
    for (let axis = 0; axis < 3; axis++) vertices.writeFloatLE(triangle + corner / 3 + axis, at + axis * 4);
    vertices[at + 27] = triangle ? 64 : 255;
    vertices.fill(0, at + 28, at + 36); vertices[at + 28] = triangle; vertices[at + 32] = 255;
  }
  const fixture = { meta: { id: 'fixture', vertices: 9, bones }, vertices, count: 9, stride };
  const parts = extractJointParts(fixture, 'fixture_weapon');
  assert.deepEqual(parts.map(part => [part.joint, part.model.count]), [['weapon', 3], ['hand_L', 3]]);
  for (const [index, part] of parts.entries()) {
    const original = vertices.subarray((index + 1) * 3 * stride, (index + 2) * 3 * stride);
    assert.deepEqual(part.model.vertices, original); assert.deepEqual(modelHeader(part.bytes).vertices, original);
    assert.equal(part.selection.bodyTrianglesRendered, 0); assert.equal(part.selection.triangles, 1);
  }
  const rebound = rebindPrimaryDagger(parts, fixture, 'fixture_weapon'), left = rebound.find(part => part.joint === 'hand_L');
  assert.strictEqual(rebound[0],parts[0],'Primary part must be untouched');
  assert.equal(left.model.count,parts[0].model.count);assert.equal(left.rebind.primarySource,parts[0].id);
  assert.deepEqual(left.rebind.sourceToSecondaryRestColumnMajor.slice(12,15),[1,0,0]);
  assert.equal(left.model.vertices[28],2);assert.equal(left.model.vertices.readFloatLE(0),parts[0].model.vertices.readFloatLE(0)+1);
  assert.ok(left.model.vertices.subarray(12,28).equals(parts[0].model.vertices.subarray(12,28)),'Normal/material payload must survive rebind');
  assert.ok(left.model.vertices.subarray(29,stride).equals(parts[0].model.vertices.subarray(29,stride)),'UV/material/weights must survive rebind');
  const mixedTags = { ...fixture, vertices: Buffer.from(vertices) }; mixedTags.vertices[3 * stride + 27] = 255;
  assert.throws(() => extractJointParts(mixedTags, 'fixture'), /Mixed equipment/);
  const mixedSkin = { ...fixture, vertices: Buffer.from(vertices) }; mixedSkin.vertices[3 * stride + 32] = 200;
  assert.throws(() => extractJointParts(mixedSkin, 'fixture'), /mixed\/unsupported/);
  const untagged = { ...fixture, vertices: Buffer.from(vertices) };
  for (let corner = 0; corner < 3; corner++) untagged.vertices[(3 + corner) * stride + 27] = 255;
  assert.throws(() => extractJointParts(untagged, 'fixture'), /Untagged weapon/);
  const tempParent = path.resolve(os.tmpdir()), temp = await fs.mkdtemp(path.join(tempParent, 'modular-weapon-fixture-'));
  try {
    await fs.writeFile(path.join(temp, 'packed.png'), packed.png);
    // Native System.Drawing decodes the generated PNG independently. GetPixel
    // avoids premultiplied-alpha canvas changes; compare complete opaque/partial
    // pixels and transparent alpha. RGB under alpha zero is codec-tested above.
    if (process.platform === 'win32') {
      const native = String.raw`param([string]$Root)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$bitmap=[Drawing.Bitmap]::new([IO.Path]::Combine($Root,'packed.png'))
try {
 $output=[IO.MemoryStream]::new()
 for($y=0;$y -lt $bitmap.Height;$y++){for($x=0;$x -lt $bitmap.Width;$x++){
  $c=$bitmap.GetPixel($x,$y);$output.WriteByte($c.R);$output.WriteByte($c.G);$output.WriteByte($c.B);$output.WriteByte($c.A)
 }}
 [IO.File]::WriteAllBytes([IO.Path]::Combine($Root,'native.rgba'),$output.ToArray())
}finally{$bitmap.Dispose()}
`;
      await fs.writeFile(path.join(temp, 'verify.ps1'), native);
      const result = spawnSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', path.join(temp, 'verify.ps1'), '-Root', temp], { windowsHide: true, shell: false, encoding: 'utf8', timeout: 30000 });
      assert.equal(result.status, 0, result.error?.message ?? result.stderr);
      const decoded = await fs.readFile(path.join(temp, 'native.rgba')); assert.equal(decoded.length, packed.rgba.length);
      for (let at = 0; at < decoded.length; at += 4) {
        assert.equal(decoded[at + 3], packed.rgba[at + 3], 'Native alpha differs');
        if (decoded[at + 3]) assert.ok(decoded.subarray(at, at + 4).equals(packed.rgba.subarray(at, at + 4)), 'Native RGBA differs');
      }
    }
  } finally {
    assert.ok(path.dirname(temp) === tempParent && /^modular-weapon-fixture-[a-zA-Z0-9]+$/.test(path.basename(temp)));
    assert.ok(!(await fs.lstat(temp)).isSymbolicLink() && path.dirname(await fs.realpath(temp)) === await fs.realpath(tempParent));
    await fs.rm(temp, { recursive: true, force: false });
  }
  console.log('PASS mechanical fixtures: native RGBA, partial alpha, all filters, exact crops, noncentral/outside-ink grips, eight views, empty/clipped/CRC rejection; exact equipment-only vertex/UV bytes, mixed-tag/skin rejection, original camera pivot; OS-temp cleaned.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = optionsFrom(process.argv.slice(2));
    if (options.help) console.log('Usage: node scripts/pack-modular-weapons.mjs [--self-test] [--analyze-only] [--generic-only | --canonical-only] [--styles sword,pistol] [--action idle] [--frame 0] [--root project]\nOr: --qa-catalog (existing 63-layer PNG contacts + read-only archive/geometry QA only; screens/directional-review/weapon-*).\nOr: --qa-offhand (alias for final eight-view catalog/registration QA; no roll sweep or runtime writes).\nOr: --legacy-grunt-projection (projection/reference and exception record only; never activates/replaces body art).\nDefault: 14 generic styles (separate offhand), canonical weapon-only layers and explicit defaults for all 90 identities. No manifests/archive/character art are modified. Canonical/split rendering requires idle frame 0.');
    else {
      if (options.selfTest) await selfTest();
      if (options.qaCatalog) process.exitCode = (await weaponCatalog(options)).exitCode;
      else if (options.qaOffhand) process.exitCode = (await offhandAssessment(options)).exitCode;
      else if (options.legacyGruntProjection) await legacyGruntProjection(options);
      else if (!options.testOnly) process.exitCode = (await packWeapons(options)).exitCode;
    }
  } catch (error) { console.error(error.stack ?? error.message); process.exitCode = 2; }
}
