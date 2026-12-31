import { afterAll, describe, expect, it, vi } from 'vitest';
import { DIRS } from '../src/engine/render/direction';
import { SpriteLibrary, spriteFrame, validateSheet, type AnimSheet, type ManifestChar,
  type SpritePoseOptions } from '../src/engine/render/sprites';
import { skinsFor } from '../src/game/meta/skins';
import { BACKUP_KEY, SAVE_KEY, SAVE_SLOTS_KEY, SAVE_VERSION, exportProfile, importProfile,
  newProfile } from '../src/game/meta/save';
import { rollItem } from '../src/game/meta/loot';
import { Rng } from '../src/engine/math';

// A fixed pre-art release, never HEAD: committing the new art must not turn
// preservation tests into a comparison of the new release against itself.
const BASELINE = '1eeffe49ec2054882b9daa982c7dabacfa5eab78'; // v0.23.0
const ROOT = 'art-source/book-cover-sprites/';
const IDS = ['christian', 'natalie'] as const;
const KINDS = ['locomotion', 'combat', 'dodge', 'vision'] as const;
const JOBS = IDS.flatMap(character => KINDS.map(kind => ({ id: `${character}-${kind}`, character, kind })));
const ARTWORK_JOBS = [...JOBS, ...IDS.map(character => ({ id: `${character}-se`, character, kind: 'se' })),
  { id: 'christian-weapon', character: 'christian', kind: 'weapon' }];
const FAMILIES = ['short', 'sword', 'maul', 'staff', 'spear', 'bow', 'knives', 'oil',
  'pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'energy'];
const GRIDS = { locomotion: [10, 8], combat: [12, 8], dodge: [6, 8], vision: [6, 3] } as const;
const CLIPS = {
  locomotion: [['idle', 2, 0], ['run', 6, 2], ['talk', 2, 8]],
  // Authored source meaning changed; playback/contact clocks did not.
  combat: [['light1', 3, 0], ['heavy', 3, 3], ['block', 1, 6], ['ranged', 2, 7], ['hit', 1, 9], ['death', 2, 10]],
  dodge: [['dodge', 6, 0]],
  vision: [['swim', 6, 0], ['struggle', 6, 0], ['cough', 6, 0]],
} as const;
const { readFileSync, existsSync } = await import('node:' + 'fs');
const { execFileSync } = await import('node:' + 'child_process');
const { createHash } = await import('node:' + 'crypto');
const pngModule = '../scripts/pack-modular-weapons.mjs';
const { decodePNG } = await import(pngModule);
const readJSON = (path: string) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const originalBytes = (path: string) => execFileSync('git', ['show', `${BASELINE}:${path}`], { maxBuffer: 32 * 1024 * 1024 });
const originalJSON = (path: string) => JSON.parse(originalBytes(path).toString('utf8').replace(/^\uFEFF/, ''));
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const asset = (image: string) => 'assets/sprites/' + image;
type Manifest = { characters: Record<string, ManifestChar & { provenance?: any }>; attachments: Record<string, ManifestChar> };
const manifest = readJSON('assets/sprites/manifest.json') as Manifest;
const baseline = originalJSON('assets/sprites/manifest.json') as Manifest;
const models = originalJSON('assets/models/manifest.json');
// Missing new receipts fail the dedicated tests below; no ingestion opt-out.
const packing = existsSync(ROOT + 'packing-report.json') ? readJSON(ROOT + 'packing-report.json') : { images: [] };
const artwork = existsSync(ROOT + 'generated-files.json') ? readJSON(ROOT + 'generated-files.json') : { files: [] };
const garments = existsSync(ROOT + 'garment-mask-report.json') ? readJSON(ROOT + 'garment-mask-report.json') : { records: [] };
const registration = existsSync(ROOT + 'equipment-registration.json') ? readJSON(ROOT + 'equipment-registration.json') : { records: [] };
const recordFor = (id: string) => {
  const records = packing.images.filter((r: any) => r.id === id);
  expect(records, id + ': exactly one current source record').toHaveLength(1);
  return records[0];
};
const receiptFor = (id: string) => {
  const records = artwork.files.filter((r: any) => r.id === id);
  expect(records, id + ': exactly one artwork receipt').toHaveLength(1);
  return records[0];
};
const clipsOf = (rec: any): any[] => {
  expect(Array.isArray(rec.layout.clips), rec.id + ': explicit clip array, including singleton dodge').toBe(true);
  return rec.layout.clips;
};
const sourcePath = (source: any): string => source.asset ?? source.path;
const imageFor = (character: string, kind: string) => kind === 'vision'
  ? `refresh/${character}_vision.png` : `directional/${character}-${kind}.png`;
const rowsOf = (a: any) => a.rows ?? a.directions ?? 8;
function pngSize(bytes: Uint8Array): [number, number] {
  const b = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  return [b.getUint32(16), b.getUint32(20)];
}
function rectangle(rect: number[], width: number, height: number, label: string) {
  expect(rect, label).toHaveLength(4);
  expect(rect.every(Number.isInteger), label + ': integer source pixels').toBe(true);
  const [x, y, w, h] = rect;
  expect(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height, label + ': uncropped source bounds').toBe(true);
}
function playback(s: Pick<AnimSheet, 'frames' | 'fps' | 'loop' | 'hitFrame' | 'strideLength' | 'footContacts'>) {
  return [s.frames, s.fps, s.loop, s.hitFrame, s.strideLength, s.footContacts];
}

async function load(data: Manifest, original = false) {
  const dimensions = new Map<string, [number, number]>();
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({
    characters: Object.fromEntries(IDS.map(id => [id, data.characters[id]])), attachments: data.attachments,
  }) }));
  vi.stubGlobal('Image', class {
    width = 0; height = 0; src = '';
    async decode() {
      const image = decodeURIComponent(new URL(this.src).pathname).replace(/^\/sprites\//, '');
      if (!dimensions.has(image)) dimensions.set(image, pngSize(original ? originalBytes(asset(image)) : readFileSync(asset(image))));
      [this.width, this.height] = dimensions.get(image)!;
    }
  });
  const lib = new SpriteLibrary(() => { throw new Error('Identity/timing resolution must not upload or repaint a texture'); });
  try { await lib.load('http://book.test/sprites/manifest.json', IDS); return lib; }
  catch (error) { lib.dispose(); throw error; }
  finally { vi.unstubAllGlobals(); }
}
let libraries: Promise<{ current: SpriteLibrary; old: SpriteLibrary }> | undefined;
const runtime = () => libraries ??= (async () => {
  // Global browser stubs must be installed and removed sequentially.
  const current = await load(manifest);
  try { return { current, old: await load(baseline, true) }; }
  catch (error) { current.dispose(); throw error; }
})();
afterAll(async () => { if (libraries) await libraries.then(({ current, old }) => { current.dispose(); old.dispose(); }, () => {}); });

describe('book-cover artwork provenance and source geometry', () => {
  it('requires eight body atlases, eleven source receipts and the intact historical provenance chain', () => {
    expect(execFileSync('git', ['rev-parse', 'v0.23.0^{commit}'], { encoding: 'utf8' }).trim()).toBe(BASELINE);
    expect(packing.schema).toBe('book-cover-sprites-v1');
    expect(artwork.schema).toBe('book-cover-artwork-v1'); expect(garments.schema).toBe('garment-mask-v1');
    expect(registration.schema).toBe('book-cover-equipment-v1');
    const expected = JOBS.map(r => r.id).sort();
    expect(packing.images.map((r: any) => r.id).sort()).toEqual(expected);
    expect(registration.records.map((r: any) => r.id).sort()).toEqual(expected);
    expect(artwork.files.map((r: any) => r.id).sort()).toEqual(ARTWORK_JOBS.map(r => r.id).sort());
    expect(packing.images).toHaveLength(8); expect(artwork.files).toHaveLength(11);
    if (packing.generatedFilesSha256 !== undefined)
      expect(packing.generatedFilesSha256, 'packing is bound to the current artwork receipt').toBe(hash(readFileSync(ROOT + 'generated-files.json')));
    const reference = ROOT + 'book-cover-reference.png';
    expect(existsSync(reference), 'immutable book-cover identity reference').toBe(true); pngSize(readFileSync(reference));
    for (const id of IDS) {
      const c = manifest.characters[id];
      expect(c.provenance?.bookCoverSprites).toMatchObject({ generator: 'Built-in ChatGPT Images', release: '0.23.1',
        sources: ROOT + 'generated-files.json', packing: ROOT + 'packing-report.json', garments: ROOT + 'garment-mask-report.json',
        registration: ROOT + 'equipment-registration.json', reference });
      expect(c.provenance.bookCoverSprites.artwork).toEqual(expect.any(String));
      expect(c.provenance.bookCoverSprites.artwork.trim().length).toBeGreaterThan(0);
      for (const [key, value] of Object.entries(baseline.characters[id].provenance ?? {}))
        expect(c.provenance[key], id + ': immutable historical provenance ' + key).toEqual(value);
    }
    for (const path of ['art-source/directional-sprites/packing-report.json', 'art-source/directional-sprites/generated-files.json',
      'art-source/directional-sprites/garment-mask-report.json', 'art-source/directional-sprites/visual-review.json',
      'art-source/directional-sprites/hero-clean-body-integration.json', 'art-source/directional-sprites/npc-clean-body-integration.json',
      'art-source/dodge-sprites/packing-report.json', 'art-source/dodge-sprites/generated-files.json', 'art-source/dodge-sprites/garment-mask-report.json'])
      expect(readJSON(path), path + ': historical receipt is not a current-art receipt').toEqual(originalJSON(path));
  });

  it.each(ARTWORK_JOBS)('$id retains its approved original AI artwork and actual prompt', job => {
    const receipt = receiptFor(job.id);
    expect([receipt.character, receipt.kind]).toEqual([job.character, job.kind]);
    expect(receipt.generator).toBe('Built-in ChatGPT Images');
    expect(receipt.reviewStatus, job.id + ': independent human identity/facing approval').toBe('approved');
    expect(receipt.prompt, job.id + ': actual imagegen prompt receipt').toEqual(expect.any(String));
    expect(receipt.prompt.trim().length).toBeGreaterThan(0);
    if (job.kind === 'weapon' && artwork.selectedSwordRepair) {
      const repair = artwork.selectedSwordRepair;
      expect(receipt.originalAsset).toBe(ROOT + 'generated/christian-weapon-transparent.png');
      expect([repair.originalAsset, repair.sourceGenerationFile, repair.prompt])
        .toEqual([receipt.originalAsset, receipt.sourceGenerationFile, receipt.editPrompt]);
      expect(receipt.editPrompt).toEqual(expect.any(String)); expect(receipt.editPrompt.trim().length).toBeGreaterThan(0);
      expect(receipt.parentOriginalAsset).toBe(ROOT + 'generated/christian-weapon.png');
      expect(hash(readFileSync(receipt.parentOriginalAsset)), 'immutable initial sword source retained after alpha edit').toBe(receipt.parentOriginalSha256);
      expect(receipt.parentGenerationFile).toEqual(expect.any(String)); expect(receipt.parentGenerationFile.trim().length).toBeGreaterThan(0);
      expect(receipt.parentGenerationFile).not.toBe(receipt.sourceGenerationFile);
    } else expect(receipt.originalAsset).toBe(ROOT + 'generated/' + job.id + '.png');
    expect(receipt.asset).toBe(ROOT + 'cleaned/' + job.id + '.png');
    expect(hash(readFileSync(receipt.originalAsset)), job.id + ': immutable AI original').toBe(receipt.originalSha256);
    const selected = readFileSync(receipt.asset);
    expect(hash(selected), job.id + ': selected source hash').toBe(receipt.sha256);
    expect(pngSize(selected)).toEqual([receipt.width, receipt.height]);
    expect(receipt.originalSha256).toMatch(/^[a-f0-9]{64}$/); expect(receipt.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it.each(JOBS)('$id binds original AI artwork, whole-source calibration and every packed cell', job => {
    const rec = recordFor(job.id), receipt = receiptFor(job.id);
    expect([rec.character, rec.kind, receipt.character, receipt.kind]).toEqual([job.character, job.kind, job.character, job.kind]);
    expect(hash(readFileSync(receipt.originalAsset)), job.id + ': immutable AI original').toBe(receipt.originalSha256);
    expect(hash(readFileSync(receipt.asset)), job.id + ': selected source hash').toBe(receipt.sha256);
    expect(rec.image).toBe(imageFor(job.character, job.kind));
    expect(rec.pivot).toEqual([.5, .921875]);
    expect([rec.layout.columns, rec.layout.rows]).toEqual([...GRIDS[job.kind]]);
    if (job.kind !== 'vision') expect(rec.layout.directionOrder).toEqual([...DIRS]);
    expect(clipsOf(rec).map(c => [c.name, c.frames, c.startColumn])).toEqual(CLIPS[job.kind].map(c => [...c]));
    if (job.kind === 'vision') expect(clipsOf(rec).map(c => c.sourceRow)).toEqual([0, 1, 2]);
    const bytes = readFileSync(asset(rec.image));
    expect(hash(bytes), job.id + ': selected runtime bytes').toBe(rec.sha256);
    expect(pngSize(bytes)).toEqual([rec.frameWidth * rec.layout.columns, rec.frameHeight * rec.layout.rows]);
    for (const fraction of [rec.normalizedIdleBodyHeight, rec.normalizedStandingBodyHeight])
      expect(Number.isFinite(fraction) && fraction > 0 && fraction < 1, job.id + ': physical calibration').toBe(true);
    const idle = recordFor(`${job.character}-locomotion`);
    expect([rec.frameWidth, rec.frameHeight, rec.normalizedIdleBodyHeight, rec.normalizedStandingBodyHeight],
      job.id + ': shared physical identity scale across actions').toEqual([idle.frameWidth, idle.frameHeight, idle.normalizedIdleBodyHeight, idle.normalizedIdleBodyHeight]);
    const repair = job.kind === 'vision' ? undefined : receiptFor(`${job.character}-se`);
    expect(rec.sources.map(sourcePath).sort(), job.id + ': only its own authored bodies and SE repair').toEqual(
      [receipt.asset, ...(repair ? [repair.asset] : [])].sort());
    const sources = new Map<string, any>(), scales = new Map<string, number>();
    for (const source of rec.sources) {
      const path = sourcePath(source);
      expect(typeof path === 'string' && path.startsWith(ROOT), job.id + ': source remains in dedicated provenance').toBe(true);
      expect(sources.has(path), job.id + ': unique source').toBe(false); sources.set(path, source);
      const original = readFileSync(path);
      expect(hash(original), path + ': unchanged selected source').toBe(source.sha256);
      expect(pngSize(original), path + ': original dimensions').toEqual([source.width, source.height]);
      expect(Number.isFinite(source.bodyHeight) && source.bodyHeight > 0, path + ': one physical source calibration').toBe(true);
    }
    expect(sources.get(receipt.asset)?.sha256, job.id + ': approved selected source is actually packed').toBe(receipt.sha256);
    expect(rec.cells).toHaveLength(rec.layout.rows * rec.layout.columns);
    const cells = new Set<string>();
    for (const cell of rec.cells) {
      const key = cell.row + '/' + cell.column;
      expect(cells.has(key), job.id + ': duplicate cell ' + key).toBe(false); cells.add(key);
      expect(Number.isInteger(cell.row) && cell.row >= 0 && cell.row < rec.layout.rows
        && Number.isInteger(cell.column) && cell.column >= 0 && cell.column < rec.layout.columns, job.id + '/' + key).toBe(true);
      const path = cell.sourceAsset ?? sourcePath(rec.sources[cell.sourceIndex]), source = sources.get(path);
      expect(source, job.id + '/' + key + ': exact original source owner').toBeTruthy();
      expect(cell.sourceSha256).toBe(source.sha256);
      const repaired = job.kind !== 'vision' && cell.row === 7;
      expect([cell.sourceIndex, cell.sourceAsset, cell.sourceRow, cell.sourceColumn], job.id + '/' + key + ': authored view/action ownership')
        .toEqual([repaired ? 1 : 0, repaired ? repair!.asset : receipt.asset,
          repaired ? ['locomotion', 'combat', 'dodge'].indexOf(job.kind) : cell.row, cell.column]);
      expect(cell.direction).toBe(job.kind === 'vision' ? 'story' : DIRS[cell.row]);
      expect(cell.packedRect).toEqual([cell.column * rec.frameWidth, cell.row * rec.frameHeight, rec.frameWidth, rec.frameHeight]);
      rectangle(cell.sourceRect, source.width, source.height, job.id + '/' + key + '/source');
      rectangle(cell.inkRect, source.width, source.height, job.id + '/' + key + '/ink');
      expect(cell.sourcePivot).toHaveLength(2); expect(cell.sourcePivot.every(Number.isFinite)).toBe(true);
      const matrix = cell.sourceToFrame as number[];
      expect(matrix).toHaveLength(6); expect(matrix.every(Number.isFinite)).toBe(true);
      expect([matrix[1], matrix[2]]).toEqual([0, 0]); expect(matrix[0]).toBeGreaterThan(0);
      expect(matrix[3], job.id + ': no anisotropic scaling or mirroring').toBeCloseTo(matrix[0], 10);
      expect(cell.effectiveScale).toBeCloseTo(matrix[0], 10);
      expect(source.bodyHeight * cell.effectiveScale, job.id + ': one source-to-physical calibration')
        .toBeCloseTo(rec.normalizedIdleBodyHeight * rec.frameHeight, 6);
      if (!scales.has(path)) scales.set(path, cell.effectiveScale);
      expect(cell.effectiveScale, job.id + ': no per-pose/direction resizing').toBeCloseTo(scales.get(path)!, 10);
      expect(matrix[0] * cell.sourcePivot[0] + matrix[4], job.id + '/' + key + ': root X').toBeCloseTo(rec.pivot[0] * rec.frameWidth, 6);
      expect(matrix[3] * cell.sourcePivot[1] + matrix[5], job.id + '/' + key + ': ground Y').toBeCloseTo(rec.pivot[1] * rec.frameHeight, 6);
    }
  });

  it.each(JOBS)('$id has new visible body poses, not renamed or repadded old artwork', job => {
    const rec = recordFor(job.id), raster = decodePNG(readFileSync(asset(rec.image)));
    const old = decodePNG(originalBytes(asset(rec.image)));
    const fingerprints = (image: any, fw: number, fh: number) => {
      const all: string[] = [], rows: string[][] = [];
      for (let row = 0; row < rec.layout.rows; row++) {
        const poses: string[] = [];
        for (let column = 0; column < rec.layout.columns; column++) {
          const x = column * fw, y = row * fh;
          let l = x + fw, r = x - 1, t = y + fh, b = y - 1;
          for (let py = y; py < y + fh; py++) for (let px = x; px < x + fw; px++) if (image.rgba[(py * image.width + px) * 4 + 3] > 8) {
            l = Math.min(l, px); r = Math.max(r, px); t = Math.min(t, py); b = Math.max(b, py);
          }
          expect(r >= l && b >= t, job.id + '/' + row + '/' + column + ': visible complete pose').toBe(true);
          const digest = createHash('sha256').update(`${r - l + 1}:${b - t + 1}:`);
          for (let py = t; py <= b; py++) {
            const line = new Uint8Array((r - l + 1) * 4);
            for (let px = l; px <= r; px++) {
              const at = (py * image.width + px) * 4;
              if (image.rgba[at + 3] > 8) line.set(image.rgba.subarray(at, at + 4), (px - l) * 4);
            }
            digest.update(line);
          }
          const pose = digest.digest('hex'); poses.push(pose); all.push(pose);
        }
        rows.push(poses);
      }
      return { all, rows };
    };
    const before = fingerprints(old, old.width / rec.layout.columns, old.height / rec.layout.rows);
    const current = fingerprints(raster, rec.frameWidth, rec.frameHeight), oldPoses = new Set(before.all);
    expect(current.all.some(pose => oldPoses.has(pose)), job.id + ': actual body pixels must change').toBe(false);
    for (const row of current.rows) expect(new Set(row).size, job.id + ': genuine motion poses').toBeGreaterThan(1);
    if (job.kind !== 'vision') expect(new Set(current.rows.map(row => [...new Set(row)].sort().join(':'))).size,
      job.id + ': eight distinct authored views').toBe(8);
    // Pixel evidence cannot establish semantic facing or identity; source review
    // above is a separate mandatory receipt, not an automatic consequence here.
  });
});

describe('book-cover bodies across production action, equipment and skin routes', () => {
  it.each(IDS)('%s stows equipment at the painted belt, not at thigh height', id => {
    const rec = registration.records.find((r: any) => r.id === `${id}-locomotion`);
    expect(rec).toBeTruthy();
    for (const cell of rec.cells) {
      const [, top, , height] = cell.box;
      for (const slot of ['waist', 'weapon_waist', 'offhand_waist']) {
        expect((cell[slot].y - top) / height).toBeCloseTo(id === 'christian' ? .52 : .48, 10);
      }
      expect(cell.weapon_waist.rotation).toBeCloseTo(Math.PI * .35, 10);
      expect(cell.offhand_waist.rotation).toBeCloseTo(Math.PI * .35, 10);
    }
  });

  it.each(JOBS)('$id uses the current source-bound per-pose registration for every equipment slot', job => {
    const body = recordFor(job.id), c = manifest.characters[job.character];
    const records = registration.records.filter((r: any) => r.id === job.id);
    expect(records).toHaveLength(1); const rec = records[0];
    expect([rec.character, rec.kind, rec.bodySha256]).toEqual([job.character, job.kind, body.sha256]);
    expect(rec.cells).toHaveLength(body.layout.columns * body.layout.rows);
    const slots = [...new Set([...Object.keys(c.equipmentSlots ?? {}), 'weapon', 'offhand'])];
    const cells = new Map<string, any>();
    for (const cell of rec.cells) {
      const key = cell.row + '/' + cell.column;
      expect(cells.has(key), job.id + ': duplicate registration ' + key).toBe(false); cells.set(key, cell);
      const source = body.cells.find((p: any) => p.row === cell.row && p.column === cell.column);
      expect(source, job.id + ': exact packed cell ' + key).toBeTruthy();
      const [scale, , , sy, tx, ty] = source.sourceToFrame, [x, y, w, h] = source.inkRect;
      const box = [(scale * x + tx) / body.frameWidth, (sy * y + ty) / body.frameHeight,
        scale * w / body.frameWidth, sy * h / body.frameHeight];
      expect(cell.box).toHaveLength(4);
      for (let i = 0; i < 4; i++) expect(cell.box[i], job.id + '/' + key + ': current source silhouette').toBeCloseTo(box[i], 10);
      for (const slot of slots) {
        expect(Object.hasOwn(cell, slot), job.id + '/' + key + '/' + slot + ': explicit occlusion or current anchor').toBe(true);
        const point = cell[slot];
        if (point !== null) {
          expect([point.x, point.y, point.rotation].every(Number.isFinite)).toBe(true);
          expect(point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1, job.id + '/' + key + '/' + slot).toBe(true);
        }
      }
    }
    for (const clip of clipsOf(body)) {
      const a = c.animations[clip.name];
      for (const slot of slots) {
        const expected = Array.from({ length: job.kind === 'vision' ? 1 : 8 }, (_, row) =>
          Array.from({ length: clip.frames }, (_, frame) => cells.get(
            (job.kind === 'vision' ? clip.sourceRow : row) + '/' + (clip.startColumn + frame))[slot]));
        expect(a.anchors?.[slot], job.id + '/' + clip.name + '/' + slot + ': clip-local source registration').toEqual(expected);
        if (job.kind === 'locomotion' && clip.name === 'idle')
          expect(c.equipmentSlots?.[slot], job.id + '/' + slot + ': fallback uses the same new idle body')
            .toEqual(expected.map(row => row[0]));
      }
    }
  });

  it.each(IDS)('%s roll mask preserves original alpha, skin/hair and the reviewed pose-local garment region', id => {
    const packed = recordFor(`${id}-dodge`), records = garments.dodgeRecords?.filter((r: any) => r.id === packed.id);
    expect(records).toHaveLength(1); const rec = records[0];
    const body = decodePNG(readFileSync(asset(rec.bodyImage))), mask = decodePNG(readFileSync(asset(rec.image)));
    expect([rec.character, rec.bodyImage, rec.bodySha256]).toEqual([id, packed.image, packed.sha256]);
    expect([mask.width, mask.height]).toEqual([body.width, body.height]);
    expect(hash(readFileSync(asset(rec.bodyImage)))).toBe(rec.bodySha256);
    expect(hash(readFileSync(asset(rec.image)))).toBe(rec.sha256);
    expect(rec.cells).toHaveLength(48);
    const ranges = [[.48, .80], [.18, .36], [.35, .60], [.20, .35], [.48, .70], [.36, .77]];
    const seen = new Set<string>(); let selected = 0, protectedPixels = 0;
    const fw = packed.frameWidth, fh = packed.frameHeight, bodyHeight = fh * packed.normalizedIdleBodyHeight;
    for (const cell of rec.cells) {
      const key = cell.row + '/' + cell.column; expect(seen.has(key)).toBe(false); seen.add(key);
      const source = packed.cells.find((p: any) => p.row === cell.row && p.column === cell.column);
      expect(source, id + '/' + key + ': current pose, not standing-body crop').toBeTruthy();
      const [scale, , , sy, tx, ty] = source.sourceToFrame, [ix, iy, iw, ih] = source.inkRect;
      const [l, t, w, h] = [ix * scale + tx, iy * sy + ty, iw * scale, ih * sy];
      const [start, end] = ranges[cell.column];
      const region = { x: [l + w * .37, l + w * .63], y: [t + h * start, t + h * end] };
      for (const axis of ['x', 'y'] as const) for (let i = 0; i < 2; i++)
        expect(cell.region[axis][i], id + '/' + key + ': source-bound garment region').toBeCloseTo(region[axis][i], 6);
      let top = fh, bottom = -1, count = 0, forbidden = 0;
      for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
        const at = ((cell.row * fh + y) * body.width + cell.column * fw + x) * 4;
        const a = body.rgba[at + 3], ma = mask.rgba[at + 3];
        if (a > 32) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
        if (!ma) { if (a) protectedPixels++; continue; }
        count++; selected++;
        if (ma !== a || mask.rgba[at] !== 255 || mask.rgba[at + 1] !== 255 || mask.rgba[at + 2] !== 255
          || x < region.x[0] - 1e-6 || x > region.x[1] + 1e-6 || y < region.y[0] - 1e-6 || y > region.y[1] + 1e-6) forbidden++;
        if (a === 255) {
          const r = body.rgba[at], g = body.rgba[at + 1], b = body.rgba[at + 2];
          if (r > 90 && r > g * 1.13 && g > b * 1.12 || g > r * 1.08 && g > b * 1.08
            || Math.min(r, g, b) > 130 && Math.max(r, g, b) - Math.min(r, g, b) < 40
            || Math.max(r, g, b) < 35) forbidden++;
        }
      }
      expect(forbidden, id + '/' + key + ': neutral original-alpha mask, no exposed identity recolor').toBe(0);
      expect(cell.protectedHeadUntil).toBeCloseTo(top + bodyHeight * .34, 6);
      expect(cell.standing).toBe(bottom - top > bodyHeight * .62);
      expect(count, id + '/' + key + ': measured garment coverage').toBe(cell.selectedPixels);
    }
    expect([selected, protectedPixels]).toEqual([rec.selectedPixels, rec.protectedPixels]);
    expect(selected).toBeGreaterThan(0); expect(protectedPixels).toBeGreaterThan(0);
  });

  it.each(IDS)('%s preserves every alias and selects its own reviewed body for every loadout and skin', async id => {
    const { current, old } = await runtime(), c = current.get(id), original = old.get(id);
    expect(manifest.characters[id].animationAliases).toEqual(baseline.characters[id].animationAliases);
    for (const key of ['jointAttachment', 'attachmentAliases', 'jointLoadouts', 'equipmentLayers', 'jointAnimations'] as const)
      expect(manifest.characters[id][key], id + ': retained equipment behavior').toEqual(baseline.characters[id][key]);
    expect(c.jointAttachment).toBe(`signature_${id}_weapon`);
    const images = new Set(JOBS.filter(job => job.character === id).map(job => recordFor(job.id).image));
    for (const [name, a] of Object.entries(manifest.characters[id].animations))
      expect(images.has(a.image), id + '/' + name + ': even inactive legacy descriptors must use the new character').toBe(true);
    const recolor = vi.fn();
    const variants = [c, ...skinsFor(id).map(skin => current.get(current.skin(id, skin.id, recolor)))];
    const actions = [...new Set([...Object.keys(original.anims), ...Object.keys(original.aliases), ...Object.keys(c.anims), ...Object.keys(c.aliases), 'aim', 'shoot', 'reload'])];
    const selections: SpritePoseOptions[] = [{}, { unarmed: true }, { attachment: c.jointAttachment }, { attachment: c.jointAttachment, unarmed: true },
      ...FAMILIES.flatMap(family => [{ attachment: `weapon_${family}` }, { attachment: `weapon_${family}`, unarmed: true }])];
    for (const action of actions) for (const options of selections) {
      const oldName = old.animation(original, action, options), expected = original.anims.get(oldName)!;
      for (const variant of variants) {
        const name = current.animation(variant, action, options), sheet = variant.anims.get(name)!;
        expect(name, id + '/' + action + ': original production alias route').toBe(oldName);
        expect(playback(sheet), id + '/' + action + ': original contact/gait/playback clock').toEqual(playback(expected));
        expect(sheet.img, variant.id + ': skins preserve the same original body image').toBe(c.anims.get(name)!.img);
        expect(images.has(decodeURIComponent(new URL(sheet.img!.src).pathname).replace(/^\/sprites\//, '')), variant.id + '/' + action).toBe(true);
        current.begin(0); current.actor(1, variant.id, action, 0, 0, 0, 0, undefined, 0, 1, 0, { ...options, phase: .38 });
        expect([current.draws[0].id, current.draws[0].anim]).toEqual([variant.id, oldName]);
        expect(current.draws[0].sheet).toBe(sheet);
        for (const prop of current.draws.slice(1)) expect(prop.jointTo, id + ': independent gear keeps the same body').toBe(current.draws[0]);
      }
    }
    expect(recolor, 'route resolution is lazy and does not repaint a face').not.toHaveBeenCalled();
  });

  it.each(IDS)('%s retains native clip layout, physical height, peaceful vision timing and reviewed masks', id => {
    const c = manifest.characters[id];
    expect(c.directionOrder).toEqual([...DIRS]); expect(c.mirror ?? false).toBe(false);
    for (const kind of KINDS) {
      const rec = recordFor(`${id}-${kind}`);
      for (const [name, frames, column] of CLIPS[kind]) {
        const a = c.animations[name], original = baseline.characters[id].animations[name];
        expect(a.image).toBe(rec.image); expect(a.frames).toBe(frames);
        expect([a.frameWidth, a.frameHeight, a.pivot]).toEqual([rec.frameWidth, rec.frameHeight, rec.pivot]);
        expect([a.sourceColumn ?? a.columnOffset ?? 0, a.sourceRow ?? a.rowOffset ?? 0]).toEqual([column, kind === 'vision' ? ['swim', 'struggle', 'cough'].indexOf(name) : 0]);
        expect([a.fps, a.loop, a.hitFrame, a.strideLength, a.footContacts])
          .toEqual([original.fps, original.loop, original.hitFrame, original.strideLength, original.footContacts]);
        const [w, h] = pngSize(readFileSync(asset(a.image)));
        expect(() => validateSheet(id + '/' + name, a, c, w, h)).not.toThrow();
        const fraction = kind === 'dodge' ? rec.normalizedStandingBodyHeight : rec.normalizedIdleBodyHeight;
        expect(a.worldHeight! * fraction, id + '/' + name + ': scale-1 character height').toBeCloseTo(models.characters[id].height, 6);
        if (kind === 'vision') {
          expect(rowsOf(a)).toBe(1); expect(a.mirrorFacing).toBe(original.mirrorFacing);
        } else {
          expect(rowsOf(a)).toBe(8); expect(a.mirrorFacing ?? false).toBe(false);
          expect(a.recolorMask).toBe(`garment-masks/${id}-${kind}.png`);
          expect(pngSize(readFileSync(asset(a.recolorMask!)))).toEqual([w, h]);
          const slots = [...new Set([...Object.keys(original.anchors ?? {}), ...Object.keys(c.equipmentSlots ?? {})])];
          for (const slot of slots) {
            const track = a.anchors?.[slot];
            expect(track, id + '/' + name + '/' + slot + ': current per-pose registration is required').toHaveLength(8);
            for (const row of track!) {
              expect(row, id + '/' + name + '/' + slot + ': all clip frames registered').toHaveLength(frames);
              for (const point of row) if (point !== null)
                expect([point.x, point.y, point.rotation ?? 0].every(Number.isFinite), id + '/' + name + '/' + slot).toBe(true);
            }
          }
        }
      }
    }
    const expectedMasks = IDS.flatMap(character => ['locomotion', 'combat'].map(kind => `${character}-${kind}`)).sort();
    const canonicalMasks = garments.records;
    expect(canonicalMasks.map((r: any) => r.id).sort()).toEqual(expectedMasks);
    const dodgeMasks = garments.dodgeRecords;
    expect(dodgeMasks?.map((r: any) => r.id).sort()).toEqual(IDS.map(character => `${character}-dodge`).sort());
    for (const rec of [...canonicalMasks, ...dodgeMasks]) {
      const body = recordFor(rec.id);
      expect([rec.character, rec.bodyImage, rec.bodySha256]).toEqual([body.character, body.image, body.sha256]);
      expect(hash(readFileSync(asset(rec.bodyImage)))).toBe(rec.bodySha256);
      expect(hash(readFileSync(asset(rec.image)))).toBe(rec.sha256);
      expect(rec.cells).toHaveLength(body.layout.columns * 8);
    }
  });

  it.each(IDS)('%s keeps travelled-distance gait and combat contact sampling identical to v0.23.0', async id => {
    const { current, old } = await runtime(); current.clear(); old.clear();
    expect(current.get(id).strideLength).toBe(old.get(id).strideLength);
    expect(current.get(id).footContacts).toEqual(old.get(id).footContacts);
    const samples: { z: number; action?: string; options?: SpritePoseOptions; dt?: number }[] = [
      { z: 0 }, { z: .24 }, { z: .54, options: { attachment: 'weapon_knives' } },
      { z: .82, options: { unarmed: true } }, { z: .82 }, { z: .82, action: 'idle' },
      { z: 1.14, options: { skin: skinsFor(id)[0].id, recolor: () => {} } }, { z: .92 },
      { z: 1.25, options: { freeze: true } }, { z: 1.47 }, { z: 100 }, { z: 100.22 },
      { z: 100.44, dt: 0 }, { z: 100.66 },
    ];
    for (const [index, sample] of samples.entries()) {
      for (const lib of [old, current]) {
        lib.begin(index * .1, sample.dt ?? .1);
        lib.actor(42, id, sample.action ?? 'run', 0, 0, 0, sample.z, undefined, 0, 1, 0, sample.options);
        // Two co-op draws must share a phase rather than consume distance twice.
        lib.actor(42, id, sample.action ?? 'run', 0, 0, 0, sample.z, undefined, 0, 1, 0, sample.options);
      }
      expect(current.draws.map(d => [d.id, d.anim, d.frame]), id + ': movement sample ' + index)
        .toEqual(old.draws.map(d => [d.id, d.anim, d.frame]));
    }
    for (const action of ['light1', 'light2', 'heavy', 'ranged', 'cast', 'parry', 'finisher', 'dodge']) {
      const c = current.get(id), o = old.get(id), sheet = c.anims.get(current.animation(c, action))!, original = o.anims.get(old.animation(o, action))!;
      for (const phase of [0, .10, .30, .379, .38, .43, .479, .48, .75, 1])
        expect(spriteFrame(sheet, 999, phase, true), id + '/' + action + ': contact phase ' + phase).toBe(spriteFrame(original, 999, phase, true));
      for (const time of [0, .05, .10, .25, .55, 1, 10])
        expect(spriteFrame(sheet, time), id + '/' + action + ': elapsed ' + time).toBe(spriteFrame(original, time));
    }
  });
});

describe('book-cover refresh changes presentation only', () => {
  it('keeps the other 88 actor descriptors and every other attachment unchanged', () => {
    expect(Object.keys(manifest.characters).sort()).toEqual([...Object.keys(baseline.characters),'shipwrecked_soul'].sort());
    expect(Object.keys(manifest.characters)).toHaveLength(91);
    const others = Object.keys(baseline.characters).filter(id => !(IDS as readonly string[]).includes(id));
    expect(others).toHaveLength(88);
    for (const id of others) expect(manifest.characters[id], id + ': exact original actor descriptor').toEqual(baseline.characters[id]);
    expect(Object.keys(manifest.attachments).sort()).toEqual(Object.keys(baseline.attachments).sort());
    for (const [id, a] of Object.entries(baseline.attachments)) if (id !== 'signature_christian_weapon')
      expect(manifest.attachments[id], id + ': no other attachment changes').toEqual(a);
  });

  it('preserves all tracked sprite assets outside the eight selected sheets, their masks and Christian signature art', () => {
    const allowed = new Set(['assets/sprites/manifest.json', ...JOBS.map(job => asset(imageFor(job.character, job.kind))),
      ...IDS.flatMap(id => ['locomotion', 'combat', 'dodge'].map(kind => asset(`garment-masks/${id}-${kind}.png`))),
      ...Object.values(baseline.attachments.signature_christian_weapon.animations).map(a => asset(a.image))]);
    const tree = execFileSync('git', ['ls-tree', '-r', '-z', BASELINE, '--', 'assets/sprites'], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
    let checked = 0;
    for (const entry of tree.split('\0').filter(Boolean)) {
      const [metadata, path] = entry.split('\t'), blob = metadata.split(' ')[2];
      if (allowed.has(path)) continue;
      expect(existsSync(path), path + ': retained sprite asset').toBe(true);
      const bytes = readFileSync(path);
      const actual = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
      expect(actual, path + ': byte-identical retained asset').toBe(blob); checked++;
    }
    expect(checked, 'complete preserved asset inventory').toBeGreaterThan(400);
  });

  it('preserves gameplay statistics in the tagged book-cover refresh', () => {
    expect(readJSON('assets/models/manifest.json'), 'original physical actor/equipment statistics').toEqual(models);
    // Scope the source comparison to the art patch. Later releases are free
    // to change balance under their own regression tests and release notes.
    for (const path of ['src/game/data/heroes.ts', 'src/game/data/weapons.ts', 'src/game/data/talents.ts',
      'src/game/render/model-motion.ts', 'src/game/meta/loot.ts', 'src/game/meta/mods.ts', 'src/game/meta/progression.ts',
      'src/game/meta/skins.ts', 'src/game/meta/combat-loadout.ts']) {
      const refreshed = execFileSync('git', ['show', `v0.23.1:${path}`], { encoding: 'utf8' });
      expect(refreshed.replace(/\r\n/g, '\n'), `${path}: unchanged by the cover refresh`)
        .toBe(originalBytes(path).toString('utf8').replace(/\r\n/g, '\n'));
    }
  });

  it('preserves current save keys, inventory ownership and save compatibility', () => {
    expect([SAVE_KEY, BACKUP_KEY, SAVE_SLOTS_KEY, SAVE_VERSION]).toEqual(['barbelo.profile', 'barbelo.profile.bak', 'barbelo.save-slots.v1', 4]);
    const profile = newProfile(1728000000000); profile.profileId = 'book-cover-save-regression'; profile.silver = 817;
    profile.skins = IDS.flatMap(id => skinsFor(id).map(skin => skin.id));
    for (const [index, id] of IDS.entries()) {
      Object.assign(profile.heroes[id], { level: 9 + index, xp: 83, silver: 47 + index, skin: skinsFor(id)[0].id });
      const item = { ...rollItem(new Rng(73 + index), 12, { slot: 'attunement' }), owner: id };
      profile.stash.push(item); profile.equipped[id].attunement = item.uid;
    }
    profile.campaign = { completed: [1], rewarded: ['christian:manuscript'], checkpoints: { 1: { scene: 2, beat: 3 } } };
    const code = exportProfile(profile); expect(code.startsWith('BARBELO1.')).toBe(true);
    const restored = importProfile(code)!; expect(restored).not.toBeNull();
    for (const key of ['profileId', 'heroes', 'stash', 'equipped', 'skins', 'campaign', 'silver'] as const)
      expect(restored[key], key + ': same character IDs, skin IDs, currency and owned item UIDs').toEqual(profile[key]);
  });

  it('retains all 211 original 3D assets, sources, actions and licenses', () => {
    const path = 'art/characters/model-archive.json', current = readJSON(path), original = originalJSON(path);
    // v0.27 adds this exact voice-credit block to the shared license generator,
    // not to the model artwork or its existing licenses. The generated notice
    // adds only that exact provenance text. No other notice/script drift is allowed.
    const licensePath = 'scripts/licenses.mjs';
    const voiceCreditBlock = [
      "if (fs.existsSync('assets/audio/voices/cast.json')) {",
      "  const voiceCredit = 'assets/audio/voices/CREDITS-VOICE.md';",
      "  if (!fs.existsSync(voiceCredit)) errors.push('Recorded dialogue is missing model/casting provenance');",
      "  else out += '\\nSynthetic recorded dialogue\\n---------------------------\\n' + fs.readFileSync(voiceCredit, 'utf8') + '\\n';",
      '}', '',
    ].join('\n');
    expect(readFileSync(licensePath, 'utf8').replace(/\r\n/g, '\n').replace(voiceCreditBlock, ''))
      .toBe(originalBytes(licensePath).toString('utf8').replace(/\r\n/g, '\n'));
    const noticesPath = 'THIRD_PARTY_LICENSES.txt';
    const generatedVoiceCredit = '\nSynthetic recorded dialogue\n---------------------------\n'
      + readFileSync('assets/audio/voices/CREDITS-VOICE.md', 'utf8') + '\n';
    expect(readFileSync(noticesPath, 'utf8').replace(generatedVoiceCredit, '').replace(/\r\n/g, '\n'))
      .toBe(originalBytes(noticesPath).toString('utf8').replace(/\r\n/g, '\n'));
    // The public release removed one 141-byte PNG text chunk from exactly
    // these images. Prove every other byte still matches the fixed baseline.
    const cleaned = ['art/characters/roster-preview.png',
      ...['amara', 'aseel', 'bard', 'christian', 'edmund', 'kayfa', 'natalie', 'stone', 'walter', 'wayward']
        .map(id => 'assets/models/portraits/' + id + '.png')];
    for (const image of cleaned) {
      const before = originalBytes(image);
      const offset = 141;
      expect(before.readUInt32BE(offset) + 12).toBe(141);
      expect(before.toString('ascii', offset + 4, offset + 8)).toBe('tEXt');
      const after = Buffer.concat([before.subarray(0, offset), before.subarray(offset + 141)]);
      expect(readFileSync(image).equals(after), image).toBe(true);
      const record = current.files.find((file: any) => file.path === image);
      expect(record.bytes).toBe(after.length);
      expect(record.sha256).toBe(createHash('sha256').update(after).digest('hex'));
    }
    // The historical catalogue hashed CRLF checkouts. The archive now
    // records the exact LF blobs from Git, with checkout format pinned.
    const manifestFiles = ['art', 'runtime'].map(key => {
      const ref = current.manifests[key], old = original.manifests[key];
      const lf = readFileSync(ref.path, 'utf8');
      expect(lf).toBe(originalBytes(old.path).toString('utf8').replace(/\r\n/g, '\n'));
      const crlf = lf.replace(/\n/g, '\r\n');
      expect(old).toEqual({ path: ref.path, bytes: Buffer.byteLength(crlf),
        sha256: createHash('sha256').update(crlf).digest('hex') });
      expect(ref).toEqual({ path: old.path, bytes: Buffer.byteLength(lf),
        sha256: createHash('sha256').update(lf).digest('hex') });
      return ref.path;
    });
    const reviewedPaths = new Set([licensePath, noticesPath, ...cleaned, ...manifestFiles]);
    const originalFile = (file: any) => original.files.find((item: any) => item.path === file.path);
    expect({
      ...current,
      manifests: { ...current.manifests, art: original.manifests.art, runtime: original.manifests.runtime },
      counts: { ...current.counts, bytes: current.counts.bytes - current.files
        .filter((file: any) => reviewedPaths.has(file.path))
        .reduce((difference: number, file: any) => difference + file.bytes - originalFile(file).bytes, 0) },
      files: current.files.map((file: any) => reviewedPaths.has(file.path)
        ? { ...file, bytes: originalFile(file).bytes, sha256: originalFile(file).sha256 } : file),
    }).toEqual(original);
    expect(current.files).toHaveLength(211);
    execFileSync('node', ['scripts/catalogue-model-archive.mjs', '--check'], { maxBuffer: 4 * 1024 * 1024 });
  }, 120000);
});
