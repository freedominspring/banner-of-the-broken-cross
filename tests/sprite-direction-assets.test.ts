// During ingestion: npx vitest run tests/sprite-direction-assets.test.ts
// Release gate: set SPRITE_REQUIRE_EIGHT_WAY=1 before running the same command.
import { describe, expect, it } from 'vitest';
import { DIRS, rowFor } from '../src/engine/render/direction';
import { DEFAULT_WORLD_H, resolveAnim, validateSheet, type ManifestAnimation, type ManifestChar } from '../src/engine/render/sprites';
import { HERO_IDS } from '../src/game/data/heroes';
import { ENEMIES } from '../src/game/data/enemies';

// This project intentionally compiles tests without Node ambient types.
const { readFileSync } = await import('node:' + 'fs');
const { inflateSync } = await import('node:' + 'zlib');
const { createHash } = await import('node:' + 'crypto');
const { Buffer: Bytes } = await import('node:' + 'buffer');
const { env } = await import('node:' + 'process');
const { execFileSync } = await import('node:' + 'child_process');
const readJSON = (path: string) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const manifest = readJSON('assets/sprites/manifest.json') as { characters: Record<string, ManifestChar> };
const preserved = readJSON('assets/models/manifest.json');
const ids = Object.keys(manifest.characters).sort();
// Explicit human-approved temporary artwork exception, NOT a general opt-out.
// The retained grunt has eight real old painted rows with implicit DIRS. Keep
// its original pixel bytes; modular metadata is still required by the later gate.
const retainedGrunt = manifest.characters.orc_grunt?.animations.idle.image === 'orc_grunt/idle.png'
  && manifest.characters.orc_grunt?.animations.run.image === 'orc_grunt/run.png';
const rowsOf = (a: ManifestAnimation) => a.rows ?? a.directions ?? 8;
const category = (id: string) => (HERO_IDS as readonly string[]).includes(id) ? 'heroes'
  : ['thorn_bound', 'leviathan', 'sparrow'].includes(id) ? 'storm'
  : id in ENEMIES || /^masked_eight_/.test(id) ? 'hordeEnemies' : 'storyAndArchive';
const coverageOf = (c: ManifestChar, a: ManifestAnimation) => rowsOf(a) === 1
  ? a.mirrorFacing ? 'singleViewMirrored' : 'singleViewFixed'
  : c.mirror ? 'mirroredDirectional' : 'eightAuthoredRows';
const resolve = (c: ManifestChar, name: string) => resolveAnim(n => Object.hasOwn(c.animations, n), name, c.animationAliases);
// Once every canonical pair declares eight authored views, the final gate
// activates automatically. The environment flag also checks partial ingestion.
const strictEightWay = env.SPRITE_REQUIRE_EIGHT_WAY === '1' || ids.every(id => {
  const c = manifest.characters[id];
  return !c.mirror && ['idle', 'run'].every(name => {
    const clip = c.animations[resolve(c, name)]; return clip && rowsOf(clip) === 8;
  });
});
const metrics = (id: string, c: ManifestChar, a: ManifestAnimation) => ({
  pivot: a.pivot ?? c.pivot ?? [.5, .92],
  height: a.worldHeight ?? c.worldHeight ?? DEFAULT_WORLD_H[id] ?? 2.3,
  aspect: c.worldWidth === undefined ? (a.frameWidth ?? c.frameWidth) / (a.frameHeight ?? c.frameHeight)
    : c.worldWidth / (a.worldHeight ?? c.worldHeight ?? DEFAULT_WORLD_H[id] ?? 2.3),
});
const dimensions = new Map<string, [number, number]>();
function pngSize(image: string): [number, number] {
  if (!dimensions.has(image)) {
    const b = readFileSync('assets/sprites/' + image);
    expect([...b.subarray(0, 8)], image).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(b.toString('ascii', 12, 16), image).toBe('IHDR');
    dimensions.set(image, [b.readUInt32BE(16), b.readUInt32BE(20)]);
  }
  return dimensions.get(image)!;
}

// Dependency-free decoder for the authored RGBA8 PNG sheets. Decode one image
// at a time, so an enlarged roster does not retain gigabytes of pixel buffers.
function pixels(image: string) {
  const b = readFileSync('assets/sprites/' + image), [width, height] = pngSize(image);
  expect([b[24], b[25], b[26], b[27], b[28]], image + ': expected noninterlaced RGBA8 PNG').toEqual([8, 6, 0, 0, 0]);
  const compressed = [];
  let ended = false;
  for (let offset = 8; offset < b.length;) {
    const length = b.readUInt32BE(offset), type = b.toString('ascii', offset + 4, offset + 8);
    expect(offset + length + 12, image + ': truncated PNG chunk').toBeLessThanOrEqual(b.length);
    if (type === 'IDAT') compressed.push(b.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
    if (type === 'IEND') { ended = true; break; }
  }
  expect(ended, image + ': missing IEND').toBe(true);
  const raw = inflateSync(Bytes.concat(compressed)), stride = width * 4;
  expect(raw.length, image + ': decoded size').toBe((stride + 1) * height);
  const rgba = Bytes.alloc(stride * height);
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c, da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c);
    return da <= db && da <= dc ? a : db <= dc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error(image + ': invalid PNG filter ' + filter);
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x, left = x >= 4 ? rgba[at - 4] : 0;
      const up = y ? rgba[at - stride] : 0, corner = y && x >= 4 ? rgba[at - stride - 4] : 0;
      rgba[at] = (raw[y * (stride + 1) + 1 + x] +
        [0, left, up, Math.floor((left + up) / 2), paeth(left, up, corner)][filter]) & 255;
    }
  }
  // Hidden RGB is irrelevant: transparent padding cannot make fake views unique.
  for (let at = 0; at < rgba.length; at += 4) if (!rgba[at + 3]) rgba.fill(0, at, at + 3);
  return { width, height, rgba };
}

interface Cell { hash: string; poseHash: string; ink: number }
function cell(image: ReturnType<typeof pixels>, rect: readonly number[]): Cell {
  const [x, y, w, h] = rect;
  expect(rect.every(Number.isInteger), 'pixel audit requires integer frame rectangles').toBe(true);
  const hash = createHash('sha256').update(w + ':' + h + ':');
  let ink = 0, minX = x + w, maxX = x - 1, minY = y + h, maxY = y - 1;
  for (let py = y; py < y + h; py++) {
    const start = (py * image.width + x) * 4, line = image.rgba.subarray(start, start + w * 4);
    hash.update(line);
    for (let px = 3; px < line.length; px += 4) if (line[px] > 8) {
      ink++; minX = Math.min(minX, x + (px - 3) / 4); maxX = Math.max(maxX, x + (px - 3) / 4);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
  }
  // Translating an otherwise identical cutout is not a new animation pose.
  const pose = createHash('sha256').update((maxX - minX + 1) + ':' + (maxY - minY + 1) + ':');
  for (let py = minY; py <= maxY; py++) pose.update(image.rgba.subarray((py * image.width + minX) * 4, (py * image.width + maxX + 1) * 4));
  return { hash: hash.digest('hex'), poseHash: pose.digest('hex'), ink };
}

describe('complete roster identity and directional assets', () => {
  it('limits the approved retained-art exception to byte-identical Orc Grunt assets', () => {
    if (!retainedGrunt) return;
    // The full directional/equipment manifest exceeds Node's 1 MiB default.
    const baseline = JSON.parse(execFileSync('git', ['show', 'HEAD:assets/sprites/manifest.json'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })).characters.orc_grunt;
    const oldImages = new Set<string>(Object.values(baseline.animations).map((a: any) => a.image));
    const currentImages = new Set(Object.values(manifest.characters.orc_grunt.animations).map(a => a.image));
    expect([...currentImages].sort(), 'Grunt exception cannot introduce or substitute artwork').toEqual([...oldImages].sort());
    for (const image of currentImages) {
      const original = execFileSync('git', ['show', 'HEAD:assets/sprites/' + image], { maxBuffer: 32 * 1024 * 1024 });
      expect(createHash('sha256').update(readFileSync('assets/sprites/' + image)).digest('hex'), image + ': preserve approved original grunt pixels')
        .toBe(createHash('sha256').update(original).digest('hex'));
    }
  });
  it('keeps all 90 preserved identities and resolves actions within the same identity', () => {
    expect(Object.keys(preserved.characters)).toHaveLength(90);
    expect(ids).toHaveLength(91);
    expect(ids).toEqual([...Object.keys(preserved.characters),'shipwrecked_soul'].sort());
    const owners = new Map<string, string>();
    for (const id of ids) {
      const c = manifest.characters[id];
      expect((c as any).procedural, id).not.toBe(true);
      for (const action of ['idle', 'run', ...Object.keys(c.animationAliases ?? {})]) {
        const clip = resolve(c, action);
        expect(clip, id + '/' + action + ': missing same-id action').toBeTruthy();
        expect(c.animations[clip], id + '/' + action).toBeTruthy();
      }
      expect(resolve(c, 'run'), id + ': running cannot fall back to idle').not.toBe(resolve(c, 'idle'));
      for (const [name, a] of Object.entries(c.animations)) {
        // A shared atlas is allowed, but two identities cannot claim the same cells.
        const region = JSON.stringify([a.image, a.frames, rowsOf(a), a.frameWidth ?? c.frameWidth,
          a.frameHeight ?? c.frameHeight, a.sourceRow ?? a.rowOffset ?? 0,
          a.sourceColumn ?? a.columnOffset ?? 0, a.frameRects ?? null]);
        expect(owners.get(region) ?? id, id + '/' + name + ': another identity owns these pixels').toBe(id);
        owners.set(region, id);
      }
    }
  });

  it('validates every clip, effective directionOrder, and all eight selected rows', () => {
    for (const id of ids) {
      const c = manifest.characters[id];
      for (const [name, a] of Object.entries(c.animations)) {
        const label = id + '/' + name, [w, h] = pngSize(a.image);
        expect(() => validateSheet(label, a, c, w, h), label).not.toThrow();
        if (a.rows !== undefined && a.directions !== undefined) expect(a.rows, label).toBe(a.directions);
        const rows = rowsOf(a), order = c.directionOrder ?? DIRS;
        if (rows > 1) {
          expect(new Set(order).size, label + ': duplicate direction names').toBe(order.length);
          expect(order.every(d => (DIRS as readonly string[]).includes(d)), label).toBe(true);
          const selected = DIRS.map((_, i) => rowFor(i, order, !!c.mirror, rows)[0]);
          expect(selected.every(r => r >= 0 && r < rows), label).toBe(true);
          expect(new Set(selected).size, label).toBe(c.mirror ? 5 : 8);
          if (!c.mirror) expect([...order].sort(), label).toEqual([...DIRS].sort());
        }
      }
    }
  });

  it('matches normalized idle/run framing within each art family', () => {
    for (const id of ids) {
      const c = manifest.characters[id];
      const actions = [...Object.keys(c.animations), ...Object.keys(c.animationAliases ?? {})];
      const families = new Set(actions.filter(n => /^(idle|run)(_|$)/.test(n)).map(n => n.replace(/^(idle|run)/, '')));
      for (const family of families) {
        const idle = resolve(c, 'idle' + family), run = resolve(c, 'run' + family);
        expect(idle && run, id + family + ': incomplete idle/run family').toBeTruthy();
        const a = c.animations[idle], b = c.animations[run];
        const left = metrics(id, c, a), right = metrics(id, c, b);
        expect(left.pivot, id + family + ': normalized pivot').toEqual(right.pivot);
        expect(left.height, id + family + ': world height').toBeCloseTo(right.height, 6);
        expect(left.aspect, id + family + ': normalized aspect').toBeCloseTo(right.aspect, 6);
        if (c.worldWidth === undefined) {
          const aspects = (clip: ManifestAnimation) => clip.frameRects?.flat().map(rect => rect[2] / rect[3])
            ?? [(clip.frameWidth ?? c.frameWidth) / (clip.frameHeight ?? c.frameHeight)];
          for (const aspect of [...aspects(a), ...aspects(b)]) expect(aspect, id + family + ': frame rectangle aspect').toBeCloseTo(left.aspect, 6);
        }
        expect(rowsOf(a), id + family + ': direction coverage').toBe(rowsOf(b));
        expect(a.mirrorFacing ?? false, id + family + ': mirrored facing').toBe(b.mirrorFacing ?? false);
      }
    }
  });

  it('checks visible direction and animation pixels, with an opt-in all-90 release gate', () => {
    const byImage = new Map<string, { id: string; name: string; c: ManifestChar; a: ManifestAnimation }[]>();
    const coverage: Record<string, Record<string, number>> = {};
    const pending: string[] = [], implicitOrders = new Set<string>(), pixelGaps: string[] = [];
    for (const id of ids) {
      const c = manifest.characters[id], group = coverage[category(id)] ??= {};
      for (const name of ['idle', 'run', 'idle_unarmed', 'run_unarmed']) {
        const clip = resolve(c, name);
        if (!clip) continue;
        const a = c.animations[clip], label = id + '/' + name, kind = coverageOf(c, a);
        group[kind] = (group[kind] ?? 0) + 1;
        if (rowsOf(a) !== 8 || c.mirror) pending.push(label);
        if (rowsOf(a) === 8 && !c.directionOrder) implicitOrders.add(id);
        if (strictEightWay) {
          expect(rowsOf(a), label + ': release requires eight authored rows').toBe(8);
          expect(c.mirror ?? false, label + ': mirrored directions are not eight authored views').toBe(false);
          if (!(id === 'orc_grunt' && retainedGrunt)) expect(c.directionOrder, label + ': release requires explicit directionOrder').toBeTruthy();
        }
        const entries = byImage.get(a.image) ?? [];
        entries.push({ id, name, c, a }); byImage.set(a.image, entries);
      }
    }
    const clipOwners = new Map<string, string>(), actionPixels = new Map<string, string>();
    for (const [path, entries] of byImage) {
      const image = pixels(path);
      for (const { id, name, c, a } of entries) {
        const label = id + '/' + name, hashes: string[][] = [], poses: string[][] = [];
        for (let row = 0; row < rowsOf(a); row++) {
          const frames: string[] = [], poseFrames: string[] = [];
          for (let f = 0; f < a.frames; f++) {
            const fw = a.frameWidth ?? c.frameWidth, fh = a.frameHeight ?? c.frameHeight;
            const rect = a.frameRects?.[row]?.[f] ?? [((a.sourceColumn ?? a.columnOffset ?? 0) + f) * fw,
              ((a.sourceRow ?? a.rowOffset ?? 0) + row) * fh, fw, fh];
            const sample = cell(image, rect);
            expect(sample.ink, label + ': empty direction ' + row + ', frame ' + f).toBeGreaterThan(0);
            frames.push(sample.hash);
            poseFrames.push(sample.poseHash);
          }
          hashes.push(frames);
          poses.push(poseFrames);
          if (new Set(poseFrames).size < 2) pixelGaps.push(label + ': static/translation-only direction ' + row);
        }
        const rowHashes = poses.map(r => [...new Set(r)].sort().join(','));
        if (rowsOf(a) > 1 && new Set(rowHashes).size < rowsOf(a)) pixelGaps.push(label + ': repeated direction rows');
        const fingerprint = rowHashes.sort().join('|');
        expect(clipOwners.get(fingerprint) ?? id, label + ': duplicate identity artwork').toBe(id);
        clipOwners.set(fingerprint, id);
        actionPixels.set(label, hashes.map(r => r.join(',')).join('|'));
      }
    }
    for (const id of ids) for (const suffix of ['', '_unarmed']) {
      const idle = actionPixels.get(id + '/idle' + suffix), run = actionPixels.get(id + '/run' + suffix);
      if (idle && run && idle === run) pixelGaps.push(id + suffix + ': identical idle/run pixels');
    }
    console.log('SPRITE_DIRECTION_ASSET_COVERAGE ' + JSON.stringify({ roster: ids.length, strictEightWay,
      byCategoryAndAction: coverage, pendingEightWayClips: pending.length, identitiesUsingImplicitOrder: implicitOrders.size,
      pixelGaps, retainedArtExceptions: retainedGrunt ? ['orc_grunt: original painted art, implicit DIRS; not newly AI-painted'] : [],
      newPaintedCanonicalIdentities: ids.filter(id => manifest.characters[id].animations[resolve(manifest.characters[id], 'idle')].image.startsWith('directional/')).length,
      note: 'Distinct pixels detect duplicate rows/poses; they cannot prove semantic facing or artistic identity.' }));
    // Coverage may be incomplete during ingestion, but declared views and
    // animation poses must already contain distinct visible artwork.
    expect(pixelGaps, 'distinct direction rows and animation poses').toEqual([]);
  }, 120000);
});
