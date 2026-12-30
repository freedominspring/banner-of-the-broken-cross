// Optional, side-effect-free authoring helper. Never reads/writes artwork,
// receipts or manifests, detects anatomy, borrows weapon grips, or mirrors art.
// Import buildReviewedSlotPolicy after FINAL body packing/integration. Missing
// limb coverage disables only that paired accessory, never weapon integration.
//
// Input registrations (sprite-slot-registration-v1):
// {sources:[{character,sourceAsset,assetSha256,reviewStatus:'approved',
//   sourceToPackingOffset:[0,0],cells:[{sourceRow,sourceColumn,sourceRect:[x,y,w,h],
//     slots:{feet_left:{point:[globalX,globalY],rotation:0,behind:false},
//       feet_right:{hidden:true,reason:'fully occluded'}}}]}]}
// Points/sourceRect are ORIGINAL global source pixels, before padding; the
// offset is added ONCE before the packer's exact sourceToFrame matrix. The hash
// binds sourceAsset (the actual cleaned/padded packing input), not another PNG.
// Left/right are anatomical labels explicitly reviewed on THAT source pose.
// Visible points require authored angle/depth; hidden points require a reason.
// A missing point is incomplete authoring, never synthesized as occlusion.
import assert from 'node:assert/strict';
import { DIRECTIONS, sourceGripAnchor } from './apply-modular-equipment.mjs';

export const LIMB_PAIRS = { bracers: ['hands_left', 'hands_right'], boots: ['feet_left', 'feet_right'] };
const LIMBS = Object.values(LIMB_PAIRS).flat();
const LEGACY = /(?:_equipped|_weapon_.+)$/;
const key = (character, asset) => JSON.stringify([character, asset]);
const address = (row, column) => `${row}:${column}`;
const rowsOf = a => a.rows ?? a.directions ?? 8;
const trackValid = (track, rows, frames) => Array.isArray(track) && track.length === rows
  && track.every(row => Array.isArray(row) && row.length === frames && row.every(anchor => anchor === null
    || anchor && [anchor.x, anchor.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
      && (anchor.rotation === undefined || Number.isFinite(anchor.rotation))
      && (anchor.behind === undefined || typeof anchor.behind === 'boolean')
      && (anchor.scale === undefined || Number.isFinite(anchor.scale) && anchor.scale > 0)));

export function buildReviewedSlotPolicy({ manifest, packing, roster, registrations, policy = {} }) {
  assert.equal(packing.schema, 'directional-sprite-packing-v1');
  assert.equal(registrations.schema, 'sprite-slot-registration-v1');
  assert.ok(Array.isArray(registrations.sources), 'Missing source slot registrations');
  if (policy.schema !== undefined) assert.equal(policy.schema, 'modular-equipment-policy-v1');
  const result = structuredClone(policy); result.schema = 'modular-equipment-policy-v1'; result.characters ??= {};
  const report = { schema: 'sprite-slot-policy-report-v1', converted: 0, incomplete: [], characters: {},
    notes: ['Source points are explicitly reviewed; no anatomical coordinates are inferred.',
      'Incomplete paired tracks do not activate inventory pairs or block weapon integration.'] };
  const sources = new Map(), requested = new Map();
  for (const source of registrations.sources) {
    assert.equal(source.reviewStatus, 'approved', 'Source limb registration needs art QA approval');
    assert.ok(manifest.characters[source.character], 'Unknown source slot identity');
    const species = roster.characters[source.character]?.rig;
    assert.ok(['humanoid', 'hound', 'serpent', 'bird', 'instrument'].includes(species), 'Unknown source slot species');
    assert.ok(typeof source.sourceAsset === 'string' && source.sourceAsset, 'Missing exact source asset');
    assert.match(source.assetSha256 ?? '', /^[a-f0-9]{64}$/, 'Missing packing-input hash');
    const offset = source.sourceToPackingOffset;
    assert.ok(Array.isArray(offset) && offset.length === 2 && offset.every(n => Number.isInteger(n) && n >= 0), 'Explicit source padding offset required');
    assert.ok(Array.isArray(source.cells) && source.cells.length, 'Missing authored source cells');
    const sourceKey = key(source.character, source.sourceAsset);
    assert.ok(!sources.has(sourceKey), 'Duplicate source slot registration');
    const cells = new Map(), slots = requested.get(source.character) ?? new Set();
    for (const cell of source.cells) {
      assert.ok([cell.sourceRow, cell.sourceColumn].every(n => Number.isInteger(n) && n >= 0), 'Invalid original source cell address');
      const cellKey = address(cell.sourceRow, cell.sourceColumn);
      assert.ok(!cells.has(cellKey), 'Duplicate source cell registration');
      assert.ok(Array.isArray(cell.sourceRect) && cell.sourceRect.length === 4
        && cell.sourceRect.every(Number.isFinite) && cell.sourceRect[2] > 0 && cell.sourceRect[3] > 0, 'Exact original source rectangle required');
      assert.ok(cell.slots && Object.keys(cell.slots).length, 'Missing explicit source slots');
      for (const [slot, anchor] of Object.entries(cell.slots)) {
        assert.ok(slot === 'core' || slot === 'neck' && species !== 'instrument'
          || LIMBS.includes(slot) && species === 'humanoid', 'No fake humanoid limb or unsupported species slot');
        assert.ok(anchor && typeof anchor === 'object', 'Missing authoring is not occlusion');
        if (anchor.hidden === true) {
          assert.ok(typeof anchor.reason === 'string' && anchor.reason.trim(), 'Explicit occlusion needs a review reason');
          assert.equal(anchor.point, undefined, 'Occluded source slot cannot also claim a point');
        } else {
          assert.ok(anchor.hidden === undefined || anchor.hidden === false, 'Invalid slot occlusion flag');
          assert.ok(Array.isArray(anchor.point) && anchor.point.length === 2 && anchor.point.every(Number.isFinite), 'Reviewed source point required');
          assert.ok(Number.isFinite(anchor.rotation) && typeof anchor.behind === 'boolean', 'Reviewed limb angle and depth required');
          const [x, y, w, h] = cell.sourceRect;
          assert.ok(anchor.point[0] >= x && anchor.point[0] < x + w && anchor.point[1] >= y && anchor.point[1] < y + h,
            'Limb point outside its original source cell');
          assert.ok(anchor.scale === undefined || Number.isFinite(anchor.scale) && anchor.scale > 0, 'Invalid reviewed accessory scale');
        }
        slots.add(slot);
      }
      cells.set(cellKey, cell);
    }
    requested.set(source.character, slots); sources.set(sourceKey, { ...source, cells });
  }

  for (const [id, slots] of requested) {
    const c = manifest.characters[id], character = result.characters[id] ??= {}, anchors = character.anchors ??= {};
    const clips = Object.entries(c.animations).filter(([name]) => !LEGACY.test(name));
    report.characters[id] = { generatedTracks: [], pairs: {} };
    for (const [name, a] of clips) {
      const rows = rowsOf(a), frames = a.frames;
      const matches = packing.images.filter(rec => rec.character === id && rec.image === a.image);
      assert.ok(matches.length <= 1, 'Ambiguous packed body image');
      const packed = matches[0];
      if (packed) {
        assert.deepEqual(packed.layout.directionOrder, DIRECTIONS);
        assert.equal(packed.layout.rows, 8); assert.equal(rows, 8, 'Source slots require actual eight-view body clips');
        assert.equal(a.frameWidth ?? c.frameWidth, packed.frameWidth, 'Active clip differs from final packing');
        assert.equal(a.frameHeight ?? c.frameHeight, packed.frameHeight, 'Active clip differs from final packing');
        assert.equal(a.sourceRow ?? a.rowOffset ?? 0, 0, 'Unsupported packed body row offset');
        assert.equal(a.frameRects, undefined, 'Source slot helper requires regular final packed cells');
      }
      for (const slot of slots) {
        const existing = anchors[name]?.[slot] ?? a.anchors?.[slot];
        if (existing !== undefined) {
          assert.ok(trackValid(existing, rows, frames), 'Invalid existing reviewed slot track');
          (anchors[name] ??= {})[slot] = structuredClone(existing); continue;
        }
        const track = Array.from({ length: rows }, () => Array(frames).fill(null)), missing = [];
        for (let row = 0; row < rows; row++) for (let frame = 0; frame < frames; frame++) {
          const column = (a.sourceColumn ?? a.columnOffset ?? 0) + frame;
          const matches = packed?.cells.filter(cell => cell.row === row && cell.column === column) ?? [];
          assert.ok(matches.length <= 1, 'Ambiguous final packed cell');
          const cell = matches[0], source = cell && sources.get(key(id, cell.sourceAsset));
          const registered = source?.cells.get(address(cell.sourceRow, cell.sourceColumn)), point = registered?.slots[slot];
          if (!point) { missing.push({ row, frame }); continue; }
          const packedSource = packed.sources?.find(s => s.asset === cell.sourceAsset);
          const digest = packedSource?.sha256 ?? (cell.sourceAsset === packed.source ? packed.sourceSha256 : undefined);
          assert.equal(source.assetSha256, digest, 'Source limb review belongs to stale/different artwork');
          track[row][frame] = sourceGripAnchor(cell, { sourceToPackingOffset: source.sourceToPackingOffset, cells: [{
            row: cell.sourceRow, column: cell.sourceColumn, sourceRect: registered.sourceRect, valid: true,
            hidden: point.hidden === true, grip: point.point, rotation: point.rotation, behind: point.behind, scale: point.scale,
          }] }, packed.frameWidth, packed.frameHeight);
        }
        if (missing.length) { report.incomplete.push({ character: id, clip: name, slot, missing }); continue; }
        (anchors[name] ??= {})[slot] = track;
        report.converted += rows * frames; report.characters[id].generatedTracks.push({ clip: name, slot });
      }
    }
    // Do not enable an idle pair and then accidentally fall back to its static
    // viewport coordinates while running, fighting or using retained story art.
    // Partial registration remains useful policy data but inventory is limited
    // until both real limbs have tracks for every surviving concrete body clip.
    for (const [pair, limbs] of Object.entries(LIMB_PAIRS)) if (limbs.some(slot => slots.has(slot))) {
      const missing = clips.filter(([name]) => limbs.some(slot => anchors[name]?.[slot] === undefined)).map(([name]) => name);
      let idleName = 'idle'; const seen = new Set();
      while (c.animationAliases?.[idleName]) {
        assert.ok(!seen.has(idleName), 'Cyclic idle animation alias'); seen.add(idleName); idleName = c.animationAliases[idleName];
      }
      const idle = limbs.map(slot => anchors[idleName]?.[slot]?.map(row => row[0]));
      const distinct = idle.every(Boolean) && idle[0].some((left, row) => {
        const right = idle[1][row]; return left && right && Math.hypot(left.x - right.x, left.y - right.y) > 1e-5;
      });
      const available = !missing.length && !!distinct;
      character.equipmentSlots ??= {};
      for (let i = 0; i < limbs.length; i++) character.equipmentSlots[limbs[i]] = available ? structuredClone(idle[i]) : [null];
      report.characters[id].pairs[pair] = { available, missingClips: missing, distinctIdleLimbs: !!distinct };
    }
  }
  return { policy: result, report };
}
