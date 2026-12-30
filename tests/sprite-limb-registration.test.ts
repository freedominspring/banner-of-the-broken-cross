// Reviewed source-point fixtures only. No production limb inference or writes.
import { describe, expect, it } from 'vitest';
const { buildReviewedSlotPolicy } = await import('../scripts/' + 'register-sprite-limbs.mjs');
const { DIRECTIONS } = await import('../scripts/' + 'apply-modular-equipment.mjs');

function fixture(rig = 'humanoid') {
  const digest = 'a'.repeat(64), asset = 'source/reviewed.png', image = 'directional/reviewed.png';
  const a = (sourceColumn: number, frames: number) => ({ image, sourceColumn, frames, directions: 8,
    frameWidth: 64, frameHeight: 64 });
  const manifest: any = { characters: { reviewed: { frameWidth: 64, frameHeight: 64,
    animations: { idle: a(0, 2), run: a(2, 6) } } } };
  const source: any = { character: 'reviewed', sourceAsset: asset, assetSha256: digest,
    reviewStatus: 'approved', sourceToPackingOffset: [2, 2], cells: [] };
  const rec: any = { character: 'reviewed', image, frameWidth: 64, frameHeight: 64,
    source: asset, sourceSha256: digest, sources: [{ asset, sha256: digest }],
    layout: { directionOrder: DIRECTIONS, rows: 8 }, cells: [] };
  for (let row = 0; row < 8; row++) for (let column = 0; column < 8; column++) {
    const sourceRow = 7 - row, sourceColumn = column + 5, x = sourceColumn * 100, y = sourceRow * 100;
    const point = (dx: number, dy: number) => ({ point: [x + dx, y + dy], rotation: .2 + column / 10,
      behind: row >= 3 && row <= 5, scale: .9 });
    source.cells.push({ sourceRow, sourceColumn, sourceRect: [x, y, 100, 100], slots: rig === 'humanoid'
      ? { feet_left: point(25, 80 - column), feet_right: point(65, 78 + column) }
      : { core: point(50, 50), ...(rig === 'instrument' ? {} : { neck: point(40, 30) }) } });
    rec.cells.push({ row, column, sourceRow, sourceColumn, sourceAsset: asset,
      sourceToFrame: [.5, 0, 0, .5, -x * .5, -y * .5] });
  }
  const inputs: any = { manifest, packing: { schema: 'directional-sprite-packing-v1', images: [rec] },
    roster: { characters: { reviewed: { rig } } }, registrations: { schema: 'sprite-slot-registration-v1', sources: [source] } };
  return { inputs, source, rec, manifest, build: (policy: any = {}) => buildReviewedSlotPolicy({ ...inputs, policy }) };
}

describe('optional reviewed source-slot policy', () => {
  it('converts true source addresses, columns 5..12, padding and FINAL affine without modifying inputs', () => {
    const f = fixture(), before = JSON.stringify(f.inputs), { policy, report } = f.build();
    const a = policy.characters.reviewed.anchors;
    expect(a.idle.feet_left).toHaveLength(8); expect(a.run.feet_left[0]).toHaveLength(6);
    expect(a.run.feet_left[0][0]).toEqual({ x: 13.5 / 64, y: 40 / 64, rotation: .4, behind: false, scale: .9 });
    expect(a.run.feet_right[7][5].x).toBeCloseTo(33.5 / 64);
    expect(a.run.feet_left[3][0].behind).toBe(true);
    expect(report.converted).toBe(128); expect(report.incomplete).toEqual([]);
    expect(report.characters.reviewed.pairs.boots.available).toBe(true);
    expect(policy.characters.reviewed.equipmentSlots.feet_left[0]).toEqual(a.idle.feet_left[0][0]);
    expect(JSON.stringify(f.inputs)).toBe(before); expect(policy.characters.reviewed.equipmentLayers).toBeUndefined();
  });
  it('keeps actual authored occlusion, never substitutes the other visible limb', () => {
    const f = fixture(); f.source.cells[0].slots.feet_right = { hidden: true, reason: 'rear ankle fully occluded' };
    const { policy } = f.build(), anchors = policy.characters.reviewed.anchors.idle;
    expect(anchors.feet_right[0][0]).toBeNull(); expect(anchors.feet_left[0][0]).not.toBeNull();
    expect(policy.characters.reviewed.equipmentSlots.feet_right[0]).toBeNull();
  });
  it('does not emit an incomplete track or enable a pair that would skate via static idle fallback', () => {
    const f = fixture(); delete f.source.cells[2].slots.feet_left;
    const { policy, report } = f.build();
    expect(policy.characters.reviewed.anchors.run.feet_left).toBeUndefined();
    expect(report.incomplete).toContainEqual({ character: 'reviewed', clip: 'run', slot: 'feet_left', missing: [{ row: 0, frame: 0 }] });
    expect(report.characters.reviewed.pairs.boots).toMatchObject({ available: false, missingClips: ['run'] });
    expect(policy.characters.reviewed.equipmentSlots.feet_left).toEqual([null]);
    expect(policy.characters.reviewed.equipmentSlots.feet_right).toEqual([null]);
    expect(policy.characters.reviewed.jointAttachment).toBeUndefined();
  });
  it('does not transfer points to retained story art; pairs remain limited until that pose is reviewed', () => {
    const f = fixture(); f.manifest.characters.reviewed.animations.swim = { image: 'legacy/swim.png', frames: 2, directions: 1 };
    const { policy, report } = f.build();
    expect(policy.characters.reviewed.anchors.swim).toBeUndefined();
    expect(report.characters.reviewed.pairs.boots.missingClips).toEqual(['swim']);
    expect(policy.characters.reviewed.equipmentSlots.feet_left).toEqual([null]);
  });
  it('merges already reviewed tracks, unrelated weapons/hide rules and masks without overwriting authoring', () => {
    const f = fixture(), base: any = f.build().policy;
    base.characters.reviewed.anchors.run.feet_left[0][0] = { x: .2, y: .8, behind: true };
    base.characters.reviewed.hideAnimations = { signature: ['idle'] };
    base.characters.reviewed.jointAttachment = 'signature';
    base.pairable = { accessory_boot: true };
    const before = JSON.stringify(base), { policy } = f.build(base);
    expect(policy.characters.reviewed.anchors.run.feet_left[0][0]).toEqual({ x: .2, y: .8, behind: true });
    expect(policy.characters.reviewed.hideAnimations).toEqual({ signature: ['idle'] });
    expect(policy.characters.reviewed.jointAttachment).toBe('signature'); expect(policy.pairable.accessory_boot).toBe(true);
    expect(JSON.stringify(base)).toBe(before);
  });
  it.each(['hound', 'serpent', 'bird', 'instrument'])('supports real %s core/neck points without invented humanoid limbs', rig => {
    const f = fixture(rig), { policy } = f.build();
    expect(policy.characters.reviewed.anchors.run.core[0][0]).toMatchObject({ x: 26 / 64, y: 26 / 64 });
    expect(Object.keys(policy.characters.reviewed.anchors.run).sort()).toEqual(rig === 'instrument' ? ['core'] : ['core', 'neck']);
    expect(policy.characters.reviewed.equipmentSlots).toBeUndefined();
    f.source.cells[0].slots.feet_left = { point: [510, 720], rotation: 0, behind: false };
    expect(() => f.build()).toThrow('fake humanoid');
  });
  it('requires review, exact asset hashes, explicit point/angle/depth and source coordinates', () => {
    let f = fixture(); f.source.reviewStatus = 'pending'; expect(() => f.build()).toThrow('art QA');
    f = fixture(); f.source.assetSha256 = 'b'.repeat(64); expect(() => f.build()).toThrow('stale/different');
    f = fixture(); delete f.source.sourceToPackingOffset; expect(() => f.build()).toThrow('padding offset');
    f = fixture(); delete f.source.cells[0].slots.feet_left.rotation; expect(() => f.build()).toThrow('angle and depth');
    f = fixture(); delete f.source.cells[0].slots.feet_left.behind; expect(() => f.build()).toThrow('angle and depth');
    f = fixture(); f.source.cells[0].slots.feet_left.point = [0, 0]; expect(() => f.build()).toThrow('outside');
    f = fixture(); f.source.cells[0].slots.feet_left = null; expect(() => f.build()).toThrow('not occlusion');
    f = fixture(); f.source.cells[0].slots.feet_left = { hidden: true }; expect(() => f.build()).toThrow('review reason');
  });
  it('rejects duplicated source/cell addresses, missing affine or mirrored calibration', () => {
    let f = fixture(); f.inputs.registrations.sources.push(f.source); expect(() => f.build()).toThrow('Duplicate source slot');
    f = fixture(); f.source.cells.push(f.source.cells[0]); expect(() => f.build()).toThrow('Duplicate source cell');
    f = fixture(); delete f.rec.cells[0].sourceToFrame; expect(() => f.build()).toThrow('sourceToFrame');
    f = fixture(); f.rec.cells[0].sourceToFrame[0] *= -1; expect(() => f.build()).toThrow('unmirrored');
    f = fixture(); f.rec.cells.push(f.rec.cells[0]); expect(() => f.build()).toThrow('Ambiguous final packed');
  });
  it('never enables a duplicated or wholly hidden pair as two actual limbs', () => {
    const f = fixture(); for (const cell of f.source.cells) cell.slots.feet_right = structuredClone(cell.slots.feet_left);
    expect(f.build().report.characters.reviewed.pairs.boots).toMatchObject({ available: false, distinctIdleLimbs: false });
    for (const cell of f.source.cells) for (const slot of ['feet_left', 'feet_right']) cell.slots[slot] = { hidden: true, reason: 'ankles beneath opaque robe' };
    expect(f.build().policy.characters.reviewed.equipmentSlots.feet_left).toEqual([null]);
  });
  it('does nothing when no source points are supplied; weapon work does not depend on limb authoring', () => {
    const f = fixture(); f.inputs.registrations.sources = [];
    const base = { characters: { reviewed: { jointAttachment: 'signature' } } };
    const { policy, report } = f.build(base);
    expect(policy).toEqual({ ...base, schema: 'modular-equipment-policy-v1' });
    expect(report.converted).toBe(0); expect(report.characters).toEqual({});
  });
});
