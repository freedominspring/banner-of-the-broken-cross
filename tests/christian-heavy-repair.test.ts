import { describe, expect, it } from 'vitest';
const { readFileSync } = await import('node:' + 'fs');
const { execFileSync } = await import('node:' + 'child_process');
const { createHash } = await import('node:' + 'crypto');
const { decodePNG } = await import('../scripts/' + 'pack-modular-weapons.mjs');
const root = 'art-source/book-cover-sprites/';
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const baseline = (p: string) => execFileSync('git', ['show', 'v0.25.0:' + p], { maxBuffer: 32 * 1024 * 1024 });
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
describe('Christian heavy wind-up anatomy repair', () => {
  it('binds the reviewed correction to its immutable AI output, prompt and selected source', () => {
    const receipts = json(root + 'generated-files.json'), repair = receipts.selectedHeavyRepair;
    expect(repair).toMatchObject({ generator: 'Built-in ChatGPT Images', release: '0.26.0', approvedBy: 'MAIN', reviewStatus: 'approved',
      target: { row: 0, column: 3, animation: 'heavy', frame: 0, direction: 'S' } });
    expect(repair.prompt).toContain('exactly TWO arms');
    expect(hash(readFileSync(repair.originalAsset))).toBe(repair.originalSha256);
    expect(hash(readFileSync(repair.selectedAsset))).toBe(repair.selectedSha256);
    expect(hash(baseline(repair.selectedAsset))).toBe(repair.parentSelectedSha256);
    for (const f of receipts.files) expect(hash(readFileSync(f.originalAsset))).toBe(f.originalSha256);
  });
  it('changes exactly one combat body cell, keeping the other 95 poses byte-identical', () => {
    const path = 'assets/sprites/directional/christian-combat.png';
    const current = decodePNG(readFileSync(path)), before = decodePNG(baseline(path));
    expect([current.width, current.height]).toEqual([before.width, before.height]);
    let changed = 0;
    for (let y = 0; y < current.height; y++) for (let x = 0; x < current.width; x++) {
      const at = (y * current.width + x) * 4;
      const same = current.rgba.subarray(at, at + 4).equals(before.rgba.subarray(at, at + 4));
      if (y < 128 && x >= 384 && x < 512) { if (!same) changed++; }
      else if (!same) throw Error(`Unrelated pose changed at ${x},${y}`);
    }
    expect(changed).toBeGreaterThan(100);
  });
  it('keeps contact clocks and registers two independent real overhead palms, not the removed chest fist', () => {
    const manifest = json('assets/sprites/manifest.json'), old = JSON.parse(baseline('assets/sprites/manifest.json').toString());
    const heavy = manifest.characters.christian.animations.heavy, before = old.characters.christian.animations.heavy;
    expect([heavy.frames, heavy.fps, heavy.hitFrame, heavy.loop, heavy.pivot, heavy.worldHeight]).toEqual([before.frames, before.fps, before.hitFrame, before.loop, before.pivot, before.worldHeight]);
    expect(heavy.anchors.weapon[0][0].y).toBeLessThan(.3); expect(heavy.anchors.offhand[0][0].y).toBeLessThan(.3);
    expect(Math.abs(heavy.anchors.weapon[0][0].x - heavy.anchors.offhand[0][0].x)).toBeGreaterThan(.04);
    for (const id of Object.keys(old.characters)) if (id !== 'christian') expect(manifest.characters[id]).toEqual(old.characters[id]);
    for (const name of Object.keys(before.anchors)) for (let row = 0; row < 8; row++) for (let frame = 0; frame < 3; frame++) if (row || frame) expect(heavy.anchors[name][row][frame]).toEqual(before.anchors[name][row][frame]);
  });
});
