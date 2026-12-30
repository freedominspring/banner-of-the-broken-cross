// Reviewable metadata integration, NOT an art generator. Importing this module
// never reads or writes files. The CLI is read-only unless --apply --reviewed
// are both explicit. Do not apply until main approves the FINAL packed atlases.
//
// node scripts/apply-modular-equipment.mjs --check
// node scripts/apply-modular-equipment.mjs --check --policy <reviewed-anchors.json>
// node scripts/apply-modular-equipment.mjs --apply --reviewed --policy <...>
//
// Policy (optional, modular-equipment-policy-v1): characters[id] may declare
// species, equipmentSlots, anchors[clip][slot] = row-major Anchor[][],
// hideAnimations[attachmentId] = string[], stowedSlots[attachmentId] = slot,
// and hiddenOffhand=true. Authored
// overrides are final PACKED normalized coordinates. Source primary hands only
// come from selected receipts' gripRegistration, transformed by sourceToFrame.
// pairable[attachmentId] is explicit pair QA; a boot's approved asset flag is
// accepted too. No footwear direction repair or automatic mirroring is needed.
// No wardrobe is invented: inventory layers are coarse gear accents, not an
// exact/full robe replacement or an infinite clothing system. NPC defaults come
// only from reviewed signature loadouts, never accessory-pack suggestions.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, unlinkSync, lstatSync, realpathSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { decodePNG } from './pack-modular-weapons.mjs';

export const DIRECTIONS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
export const GENERIC_WEAPONS = ['short', 'sword', 'maul', 'staff', 'spear', 'bow', 'knives', 'oil', 'pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'energy'].map(s => 'weapon_' + s);
const LEGACY = /(?:_equipped|_weapon_.+)$/;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const copy = value => structuredClone(value);
const rowsOf = a => a.rows ?? a.directions ?? 8;
const fallback = {
  ready: ['idle'], light2: ['light1'], light3: ['light1'], light4: ['light1'], light5: ['light1'], attack: ['light1'],
  cast: ['ranged'], shoot: ['ranged'], aim: ['ranged'], charge: ['heavy'], font: ['ranged'],
  ability1: ['ranged'], ability2: ['ranged'], ultimate: ['ranged', 'heavy'], finisher: ['heavy'], parry: ['block'],
  downed: ['hit'], knockback: ['hit'], reload: ['block', 'idle'],
};
function anchorValid(a) {
  return a === null || !!a && [a.x, a.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1)
    && (a.rotation === undefined || Number.isFinite(a.rotation)) && (a.behind === undefined || typeof a.behind === 'boolean')
    && (a.scale === undefined || Number.isFinite(a.scale) && a.scale > 0);
}
function validTrack(track, rows, frames, label) {
  assert.ok(Array.isArray(track) && track.length === rows && track.every(row => Array.isArray(row)
    && row.length === frames && row.every(anchorValid)), label + ': malformed packed anchor track');
}
export function sourceGripAnchor(cell, registration, frameWidth, frameHeight) {
  assert.ok(cell && Number.isInteger(cell.sourceRow) && Number.isInteger(cell.sourceColumn), 'Missing exact source cell address');
  const matches = registration.cells.filter(g => g.row === cell.sourceRow && g.column === cell.sourceColumn);
  assert.equal(matches.length, 1, 'Missing/ambiguous source grip registration');
  const g = matches[0]; assert.equal(g.valid, true, 'Unregistered source grip; author/review it, never infer a hand');
  if (g.hidden) return null;
  const m = cell.sourceToFrame;
  assert.ok(Array.isArray(m) && m.length === 6 && m.every(Number.isFinite), 'Missing final sourceToFrame calibration');
  const [a, b, c, d, tx, ty] = m;
  assert.ok(a > 0 && d > 0 && Math.abs(b) < 1e-10 && Math.abs(c) < 1e-10 && Math.abs(a - d) < 1e-8,
    'Expected exact uniform unmirrored source calibration');
  assert.ok(g.grip?.length === 2 && g.grip.every(Number.isFinite) && Number.isFinite(g.rotation), 'Invalid source grip/angle');
  const [gx, gy] = g.grip, offset = registration.sourceToPackingOffset ?? [0, 0];
  assert.ok(offset.length===2 && offset.every(v=>Number.isFinite(v)&&v>=0), 'Invalid original-source padding offset');
  if (g.sourceRect) {
    const [x, y, w, h] = g.sourceRect;
    assert.ok(gx >= x && gx < x + w && gy >= y && gy < y + h, 'Grip is outside its registered source cell');
  }
  const anchor = { x: (a * (gx+offset[0]) + c * (gy+offset[1]) + tx) / frameWidth,
    y: (b * (gx+offset[0]) + d * (gy+offset[1]) + ty) / frameHeight,
    rotation: Math.atan2(b * Math.cos(g.rotation) + d * Math.sin(g.rotation), a * Math.cos(g.rotation) + c * Math.sin(g.rotation)),
    behind: g.behind ?? (cell.row >= 3 && cell.row <= 5), ...(g.scale === undefined ? {} : { scale: g.scale }) };
  assert.ok(anchorValid(anchor), 'Packed grip falls outside its final frame'); return anchor;
}
export function sourceOffhandAnchor(cell, registration, frameWidth, frameHeight) {
  const g = registration.cells.find(g => g.row === cell.sourceRow && g.column === cell.sourceColumn);
  if (!g?.valid || g.hidden || !g.gripCandidates || !g.sourceRect) return null;
  const size = Math.min(g.sourceRect[2], g.sourceRect[3]);
  const candidates = g.gripCandidates.filter(candidate => candidate.grip?.length === 2 && candidate.grip.every(Number.isFinite)
    && Number.isFinite(candidate.rotation) && candidate.weight >= 2 && candidate.batonWeight >= 3
    && Number.isFinite(candidate.distance) && candidate.distance <= size * .3
    && Math.hypot(candidate.grip[0] - g.grip[0], candidate.grip[1] - g.grip[1]) >= Math.max(4, size * .1)
    && Math.abs(Math.atan2(Math.sin(candidate.rotation - g.rotation), Math.cos(candidate.rotation - g.rotation))) >= .35);
  // No extra palm, a merged/nearby dot, same-angle baton, or several possible
  // secondary palms means occlusion/ambiguity: hide, never duplicate primary.
  if (candidates.length !== 1) return null;
  return sourceGripAnchor(cell, { ...registration, cells: [{ ...g, ...candidates[0] }] }, frameWidth, frameHeight);
}
function frameRect(c, a, row, frame) {
  const fw = a.frameWidth ?? c.frameWidth, fh = a.frameHeight ?? c.frameHeight;
  return a.frameRects?.[row]?.[frame] ?? [((a.sourceColumn ?? a.columnOffset ?? 0) + frame) * fw,
    ((a.sourceRow ?? a.rowOffset ?? 0) + row) * fh, fw, fh];
}
function measuredBounds(raster, rect) {
  const [x0, y0, w, h] = rect;
  assert.ok(rect.every(Number.isInteger) && w > 0 && h > 0 && x0 >= 0 && y0 >= 0
    && x0 + w <= raster.width && y0 + h <= raster.height, 'Body frame rectangle is outside its PNG');
  let left = w, top = h, right = -1, bottom = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (raster.rgba[((y0 + y) * raster.width + x0 + x) * 4 + 3] > 32) {
    left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }
  assert.ok(right > left && bottom > top, 'Empty body frame cannot supply equipment placement');
  return { left: left / w, top: top / h, width: (right - left) / w, height: (bottom - top) / h };
}
// Storage/core placement proposals follow the measured silhouette of EACH
// actual frame, including its gait/bob. They are not semantic hand/foot joints.
// Paired limb slots and offhands must be independently authored in the policy.
export function boundsSlots(bounds, species, row) {
  const { left: x, top: y, width: w, height: h } = bounds, rear = row >= 3 && row <= 5;
  const at = (dx, dy, behind = false, rotation = 0) => ({ x: x + w * dx, y: y + h * dy, behind, rotation });
  if (species !== 'humanoid') return species === 'instrument' ? { core: at(.5, .5) }
    : { core: at(.5, .55), neck: at(.5, species === 'serpent' ? .3 : .35) };
  const side = Math.sin(row * Math.PI / 4);
  return { waist: at(.5, .64), back: at(.5 - side * .12, .4, !rear), chest: at(.5 + side * .08, .4, rear),
    neck: at(.5, .25, rear), shoulder: at(.68 - side * .12, .32, rear), core: at(.5, .5),
    weapon_waist: at(.28, .67, rear, Math.PI / 2), weapon_back: at(.64-side*.1, .38, !rear, -Math.PI/2),
    offhand_waist: at(.72, .67, rear, Math.PI / 2) };
}
const stowedSlot = family => ['staff','spear','maul','bow','rifle','shotgun','lmg'].includes(family) ? 'weapon_back' : 'weapon_waist';
function resolved(c, name, seen = new Set()) {
  assert.ok(!seen.has(name), 'Cyclic body animation alias: ' + name); seen.add(name);
  const target = c.animationAliases?.[name]; return target ? resolved(c, target, seen) : c.animations[name] ? name : undefined;
}
function cleanBodyRoutes(c, changes) {
  const aliases = c.animationAliases ??= {}, redirects = [];
  for (const name of Object.keys(c.animations)) if (LEGACY.test(name)) { delete c.animations[name]; changes.removedClips.push(name); }
  for (const [name, target] of Object.entries(aliases)) {
    if (LEGACY.test(name)) delete aliases[name];
    else if (LEGACY.test(target)) { delete aliases[name]; redirects.push(name); }
  }
  for (const name of redirects) {
    const bare = name.replace(/_unarmed$/, ''), choices = [bare, ...(fallback[bare] ?? [])];
    const target = choices.flatMap(choice => [choice + '_unarmed', choice]).find(choice => choice !== name && resolved(c, choice));
    assert.ok(target || c.animations[name], 'No painted replacement for legacy body route: ' + name);
    if (target) { aliases[name] = target; changes.redirectedAliases[name] = target; }
  }
  // Resolve every surviving alias now, so deleting a legacy chain cannot
  // silently strand reloads, attacks or retained special story actions.
  for (const name of Object.keys(aliases)) assert.ok(resolved(c, name), 'Unresolved body route after integration: ' + name);
}
function validateActiveBody(c, rec) {
  assert.ok(rec.layout.clips?.length, 'Final packing report lacks clip registration: '+rec.id);
  for(const clip of rec.layout.clips) {
    const a=c.animations[clip.name];
    assert.ok(a && a.image===rec.image, 'Integrate final painted body clips first: '+rec.id+'/'+clip.name);
    assert.equal(a.frames,clip.frames,'Body frame count differs from final pack');
    assert.equal(a.sourceColumn ?? a.columnOffset ?? 0,clip.startColumn,'Body clip column differs from final pack');
    assert.equal(a.frameWidth ?? c.frameWidth,rec.frameWidth,'Body frame width differs from final pack');
    assert.equal(a.frameHeight ?? c.frameHeight,rec.frameHeight,'Body frame height differs from final pack');
    assert.equal(rowsOf(a),8,'Final body requires eight actual views');
    if(c.animationAliases)delete c.animationAliases[clip.name];
  }
}
function canonicalizePaintedAliases(c, records, changes) {
  for(const rec of records)for(const clip of rec.layout.clips) {
    const a=c.animations[clip.name], name=clip.name+'_unarmed', unarmed=c.animations[name];
    // Compare FINAL metadata, including per-pose anchors, masks and authored
    // overrides. A whitelist of timing/draw fields could erase distinct gear
    // registration or skin coverage. Only exact copies of this new pack qualify.
    if(unarmed && unarmed.image===rec.image && isDeepStrictEqual(a,unarmed)) {
      c.animationAliases[name]=clip.name;changes.redirectedAliases[name]=clip.name;
      delete c.animations[name]; changes.deduplicatedUnarmedClips.push(name);
    }
  }
}
export function pruneUnreachableLegacyAttachments(manifest) {
  for(const id of GENERIC_WEAPONS)assert.ok(manifest.attachments?.[id]?.jointLayer,'Cannot prune before all generic weapon routes are joint');
  const reachable=new Set(GENERIC_WEAPONS), queue=[...GENERIC_WEAPONS];
  const refs=c=>{
    const add=id=>{if(id && !reachable.has(id)){reachable.add(id);queue.push(id);}};
    const aliased=id=>id?c.attachmentAliases?.[id] ?? id:undefined;
    for(const id of Object.values(c.attachmentAliases ?? {}))add(id);
    add(aliased(c.jointAttachment));
    for(const layer of c.equipmentLayers ?? [])add(aliased(layer.id));
    for(const layers of Object.values(c.jointLoadouts ?? {}))for(const layer of layers)add(aliased(layer.id));
  };
  for(const c of Object.values(manifest.characters))refs(c);
  while(queue.length){const c=manifest.attachments[queue.pop()];if(c)refs(c);}
  const removed=[];
  for(const [id,c] of Object.entries(manifest.attachments))if(c.fullFrame && !reachable.has(id)){
    delete manifest.attachments[id];removed.push(id);
  }
  return removed.sort();
}

/** Side-effect-free candidate builder. readAsset returns bytes; readRegistration
 * returns parsed JSON. Neither callback is allowed to publish pipeline outputs. */
export function buildModularEquipment({ manifest, weapons, accessories, packing, receipts, roster, masks,
  policy = {}, readAsset, readRegistration, readAccessoryMetadata, expectedRosterCount = 90 }) {
  assert.equal(weapons.schema, 'modular-weapon-packing-v1'); assert.equal(accessories.schema, 'modular-accessory-packing-v1');
  assert.equal(packing.schema, 'directional-sprite-packing-v1');
  if (masks) assert.equal(masks.schema, 'garment-mask-v1');
  if (policy.schema !== undefined) assert.equal(policy.schema, 'modular-equipment-policy-v1');
  const result = copy(manifest), ids = Object.keys(roster.characters).sort();
  assert.equal(ids.length, expectedRosterCount, 'Incomplete canonical roster');
  assert.deepEqual(Object.keys(result.characters).sort(), ids, 'Runtime/canonical identity mismatch');
  const report = { schema: 'modular-equipment-integration-v1', characters: {}, blockers: [], review: [], attachments: [], masks: [],
    replacedLegacyAttachments: [],
    notes: ['Storage/core anchors are per-frame measured-silhouette proposals, requiring visual fit/depth QA.',
      'Inventory gear is a coarse accessory accent, not exact replacement clothing or an infinite wardrobe.',
      'No artwork, generation plans, receipts, combat timing, stats or save fields are modified.'] };
  const bytes = new Map(), rasters = new Map(), registrations = new Map();
  const asset = image => {
    if (!bytes.has(image)) bytes.set(image, readAsset(image)); return bytes.get(image);
  };
  const raster = image => {
    if (!rasters.has(image)) rasters.set(image, decodePNG(asset(image))); return rasters.get(image);
  };
  result.attachments ??= {};
  for (const [kind, source] of [['weapon', weapons], ['accessory', accessories]]) for (const [id, rec] of Object.entries(source.attachments ?? {})) {
    const evidence=rec.manifest?rec:kind==='accessory'?readAccessoryMetadata?.(id):undefined;
    const entry = copy(rec.manifest ?? rec); assert.ok(entry?.jointLayer && !entry.fullFrame, id + ': expected an independent joint layer');
    assert.ok(evidence?.image && evidence.sha256 && hash(asset(evidence.image)) === evidence.sha256, id + ': unverified attachment PNG');
    for (const a of Object.values(entry.animations)) {
      assert.equal(a.image, evidence.image, id + ': report/manifest image mismatch');
      assert.equal(rowsOf(a), 8, id + ': requires eight actual views'); assert.equal(entry.mirror, false, id + ': mirrored art is not eight views');
    }
    if (kind === 'accessory') {
      // Main approved the eight boot directions/material. Pair approval still
      // belongs to an explicit asset flag/policy and two real foot anchors.
      if (id === 'accessory_bracer') entry.pairable = policy.pairable?.[id] ?? true;
      if (id === 'accessory_boot') entry.pairable = policy.pairable?.[id] ?? entry.pairable ?? false;
    }
    if (result.attachments[id]?.fullFrame) report.replacedLegacyAttachments.push(id);
    result.attachments[id] = entry; report.attachments.push(id);
  }
  for (const id of GENERIC_WEAPONS) assert.ok(result.attachments[id]?.jointLayer, 'Missing generic joint weapon: ' + id);
  const genericLoadouts = {};
  for (const id of GENERIC_WEAPONS) {
    const layers = [{ id, slot: 'weapon', kind: 'weapon', stowedSlot: stowedSlot(result.attachments[id].attachmentFamily) }];
    // Only a real independently packed secondary asset opts into another
    // layer. Never use the primary PNG twice to pretend a dual loadout.
    if (weapons.attachments[id + '_offhand']?.manifest?.jointLayer)
      layers.push({ id: id + '_offhand', slot: 'offhand', kind: 'weapon', stowedSlot: 'offhand_waist' });
    genericLoadouts[id] = layers;
  }
  const packedImages = new Map();
  for (const rec of packing.images) {
    assert.ok(ids.includes(rec.character), 'Packed unknown identity: ' + rec.character);
    if (rec.character === 'orc_grunt') continue; // User exception: retain ALL current body art/routes.
    assert.ok(!packedImages.has(rec.image), 'Duplicate packed image record: ' + rec.image); packedImages.set(rec.image, rec);
    assert.equal(hash(asset(rec.image)), rec.sha256, 'Packed body hash mismatch: ' + rec.id);
    assert.deepEqual(rec.layout.directionOrder, DIRECTIONS); assert.equal(rec.layout.rows, 8);
    const receipt = receipts.files.findLast(r => r.id === rec.id && r.selected);
    assert.ok(receipt, 'Missing selected body receipt: ' + rec.id);
    if (receipt.reviewStatus !== 'approved') report.blockers.push('Body visual review pending: ' + rec.id);
  }
  const maskImages = new Map();
  for (const rec of masks?.records ?? []) {
    const body = packedImages.get(rec.bodyImage); assert.ok(body && body.character === rec.character, 'Mask does not belong to packed identity: ' + rec.id);
    assert.equal(rec.bodySha256, body.sha256, 'Mask was made for stale body art: ' + rec.id);
    assert.equal(hash(asset(rec.image)), rec.sha256, 'Mask PNG hash mismatch: ' + rec.id);
    const m = raster(rec.image), b = raster(rec.bodyImage); assert.deepEqual([m.width, m.height], [b.width, b.height], 'Mask must be atlas-sized');
    assert.equal(roster.characters[rec.character].rig, 'humanoid', 'Creature fur/scales are not clothing');
    assert.ok(!maskImages.has(rec.bodyImage), 'Duplicate mask for body image'); maskImages.set(rec.bodyImage, rec); report.masks.push(rec.id);
  }
  for (const id of ids) {
    const c = result.characters[id], authored = policy.characters?.[id] ?? {}, species = authored.species ?? roster.characters[id].rig;
    assert.ok(['humanoid', 'hound', 'serpent', 'bird', 'instrument'].includes(species), 'Unknown species: ' + id);
    const disabledSlots = authored.disabledSlots ?? [];
    assert.ok(Array.isArray(disabledSlots) && disabledSlots.every(slot => typeof slot === 'string' && /^[a-z][a-z0-9_]*$/.test(slot)), 'Invalid disabled equipment slots: ' + id);
    const changes = report.characters[id] = { species, removedClips: [], redirectedAliases: {}, grips: 0, hiddenGrips: 0,
      secondaryGrips: 0, hiddenSecondaryGrips: 0, masks: 0,
      deduplicatedUnarmedClips: [],
      preservedException: id === 'orc_grunt', offhand: undefined };
    const ownPacked = [...packedImages.values()].filter(rec => rec.character === id), combat = ownPacked.find(rec => rec.kind === 'combat');
    if (id !== 'orc_grunt') {
      assert.ok(ownPacked.some(rec => rec.kind === 'locomotion'), 'Final locomotion pack missing: ' + id);
      for(const rec of ownPacked)validateActiveBody(c,rec);
      cleanBodyRoutes(c, changes);
      c.attachmentAliases ??= {};
      for (const weapon of GENERIC_WEAPONS) c.attachmentAliases[weapon] = weapon;
      if (species === 'humanoid') c.jointLoadouts = copy(genericLoadouts);
      for(const layers of Object.values(c.jointLoadouts ?? {}))for(const layer of layers) {
        const hide=authored.hideAnimations?.[layer.id];if(hide)layer.hideAnimations=copy(hide);
        const storage=authored.stowedSlots?.[layer.id];if(storage)layer.stowedSlot=storage;
      }
    }
    // Capability only, not a default costume. Never import the accessory
    // pack's suggestedEquipmentLayers as arbitrary NPC props.
    const existingLayers = c.equipmentLayers ?? [], existingSlots = c.equipmentSlots ?? {};
    for(const slot of Object.keys(existingSlots))assert.ok(species==='humanoid' || !/^(weapon|offhand|hands|feet)(?:_|$)/.test(slot), 'Creature input contains a fake humanoid slot');
    const existingAccessories = existingLayers.filter(l => l.kind === 'accessory');
    const defaults = weapons.characterDefaults?.[id]; assert.ok(defaults?.manifestPatch, 'Missing explicit character default: ' + id);
    const armed = !!defaults.manifestPatch.jointAttachment;
    if (id === 'orc_grunt' || species !== 'humanoid' || !combat) {
      delete c.jointAttachment; c.equipmentLayers = existingAccessories;
      if (armed && id !== 'orc_grunt' && species === 'humanoid' && !combat && c.animations.light1)
        report.blockers.push('Armed body has no final registered combat pack: ' + id);
    } else {
      for (const field of defaults.clearFields ?? []) { assert.equal(field, 'jointAttachment'); delete c[field]; }
      const patch = defaults.manifestPatch;
      assert.ok(Object.keys(patch).every(key => ['jointAttachment', 'equipmentLayers'].includes(key)), 'Unexpected default patch field');
      Object.assign(c, copy(patch)); c.equipmentLayers = [...existingAccessories, ...(c.equipmentLayers ?? []).filter(l => l.kind !== 'accessory')];
      for (const layer of c.equipmentLayers) if ((layer.kind ?? 'weapon') === 'weapon') {
        const previous=existingLayers.find(l=>l.id===layer.id&&l.slot===layer.slot);if(previous)Object.assign(layer,previous);
        assert.ok(result.attachments[layer.id]?.jointLayer, 'Missing canonical layer: ' + layer.id);
        if (layer.slot === 'weapon') layer.stowedSlot = stowedSlot(result.attachments[layer.id].attachmentFamily);
        else if (layer.slot === 'offhand' && id !== 'orc_shieldbearer') layer.stowedSlot = 'offhand_waist';
        const hidden = authored.hideAnimations?.[layer.id]; if (hidden) layer.hideAnimations = copy(hidden);
        const storage = authored.stowedSlots?.[layer.id]; if(storage)layer.stowedSlot=storage;
      }
    }
    if (id !== 'orc_grunt') {
      // Actual inventory callers select the generic joint IDs; signature and
      // accessory layers declare their own referenced IDs. Remove obsolete
      // alternate full-body alias keys AFTER replacing the old loadout, so
      // discarded defaults cannot keep unreachable sheets alive. Preserve
      // actual surviving layer references and ALL retained grunt aliases.
      const layerIds = new Set([...c.equipmentLayers, ...Object.values(c.jointLoadouts ?? {}).flat()].map(l => l.id));
      if (c.jointAttachment) layerIds.add(c.jointAttachment);
      changes.removedAttachmentAliases = [];
      for (const [alias, target] of Object.entries(c.attachmentAliases))
        if (result.attachments[target]?.fullFrame && !layerIds.has(alias)) {
          delete c.attachmentAliases[alias]; changes.removedAttachmentAliases.push(alias);
        }
    }
    const hiddenOffhand = id === 'orc_shieldbearer' || authored.hiddenOffhand === true;
    const needsOffhand = c.equipmentLayers.some(l => l.slot === 'offhand')
      || Object.values(c.jointLoadouts ?? {}).some(layers => layers.some(l => l.slot === 'offhand'));
    c.equipmentSlots = {};
    for (const [name, a] of Object.entries(c.animations)) {
      if (LEGACY.test(name)) continue; // Grunt's legacy art/routes remain intact.
      const rows = rowsOf(a), image = raster(a.image), packed = packedImages.get(a.image);
      const computed = {};
      for (let row = 0; row < rows; row++) for (let frame = 0; frame < a.frames; frame++) {
        const bounds = measuredBounds(image, frameRect(c, a, row, frame));
        for (const [slot, anchor] of Object.entries(boundsSlots(bounds, species, row))) {
          computed[slot] ??= Array.from({ length: rows }, () => Array(a.frames).fill(null)); computed[slot][row][frame] = anchor;
        }
      }
      a.anchors = { ...computed, ...a.anchors };
      if (packed?.kind === 'combat' && species === 'humanoid') {
        const receipt = receipts.files.findLast(r => r.id === packed.id && r.selected);
        const track = Array.from({ length: rows }, () => Array(a.frames).fill(null));
        const offhand = Array.from({ length: rows }, () => Array(a.frames).fill(null));
        for (let row = 0; row < rows; row++) for (let frame = 0; frame < a.frames; frame++) {
          const rect = frameRect(c, a, row, frame);
          const cell = packed.cells.find(cell => cell.row === row && cell.column === (a.sourceColumn ?? a.columnOffset ?? 0) + frame);
          assert.ok(cell, 'No final packed cell for ' + id + '/' + name);
          const registrationPath = authored.gripRegistrations?.[cell.sourceAsset] ?? receipt.gripRegistration;
          assert.ok(registrationPath, 'Missing primary grip registration: ' + id);
          if (!registrations.has(registrationPath)) registrations.set(registrationPath, readRegistration(registrationPath));
          // An override strip must name its own registration; never borrow the
          // base source's row/column or hand merely because indices coincide.
          assert.ok(cell.sourceAsset === packed.source || authored.gripRegistrations?.[cell.sourceAsset], 'Override source needs its own grip registration');
          const reg = registrations.get(registrationPath), source = packed.sources?.find(s => s.asset === cell.sourceAsset);
          if (source) {
            const offset=reg.sourceToPackingOffset ?? [0,0], original=[reg.width,reg.height], padded=[reg.width+offset[0]*2,reg.height+offset[1]*2];
            assert.ok([original,padded].some(size=>size[0]===source.width&&size[1]===source.height), 'Grip registration/source geometry mismatch');
          }
          const anchor = sourceGripAnchor(cell, reg, rect[2], rect[3]);
          track[row][frame] = anchor; if (anchor) changes.grips++; else changes.hiddenGrips++;
          if (needsOffhand && !hiddenOffhand) {
            offhand[row][frame] = sourceOffhandAnchor(cell, reg, rect[2], rect[3]);
            if (offhand[row][frame]) changes.secondaryGrips++; else changes.hiddenSecondaryGrips++;
          }
        }
        a.anchors.weapon = track;
        if (needsOffhand) a.anchors.offhand ??= offhand;
      }
      if (needsOffhand) {
        a.anchors.offhand ??= Array.from({ length: rows }, () => Array(a.frames).fill(null));
        validTrack(a.anchors.offhand, rows, a.frames, id + '/' + name + '/offhand');
      }
      const overrides = authored.anchors?.[name] ?? authored.anchors?.[name.replace(/_unarmed$/, '')];
      if (overrides) for (const [slot, track] of Object.entries(overrides)) {
        assert.ok(species === 'humanoid' || !/^(weapon|offhand|hands|feet)(?:_|$)/.test(slot), 'Do not give creature a fake humanoid joint');
        validTrack(track, rows, a.frames, id + '/' + name + '/' + slot); a.anchors[slot] = copy(track);
      }
      if (hiddenOffhand && needsOffhand) a.anchors.offhand = Array.from({ length: rows }, () => Array(a.frames).fill(null));
      for(const [slot,track] of Object.entries(a.anchors))validTrack(track,rows,a.frames,id+'/'+name+'/'+slot);
      // A rejected visual fit cannot remain advertised as an available socket.
      // Keep other reviewed capability slots, never invent a replacement joint.
      for (const slot of disabledSlots) delete a.anchors[slot];
      const mask = maskImages.get(a.image);
      if (mask && id !== 'orc_grunt' && species === 'humanoid') { a.recolorMask = mask.image; changes.masks++; }
      // Existing masks on retained/special clips are not invented or widened.
    }
    // Anchor overrides/masks are applied before equality checks so distinct
    // peaceful/body clips are retained, not just made unreachable by an alias.
    if(id!=='orc_grunt')canonicalizePaintedAliases(c,ownPacked,changes);
    const idle = c.animations[resolved(c, 'idle')];
    for (const [slot, track] of Object.entries(idle.anchors ?? {})) c.equipmentSlots[slot] = track.map(row => row[0]);
    Object.assign(c.equipmentSlots,copy(existingSlots));
    if (species === 'humanoid' && combat) c.equipmentSlots.weapon ??= [null];
    for (const [slot, anchor] of Object.entries(authored.equipmentSlots ?? {})) {
      assert.ok(species === 'humanoid' || !/^(weapon|offhand|hands|feet)(?:_|$)/.test(slot), 'Do not give creature a fake humanoid slot');
      assert.ok(Array.isArray(anchor) ? [1, 5, 8].includes(anchor.length) && anchor.every(anchorValid) : anchor && anchorValid(anchor), 'Invalid authored default slot');
      c.equipmentSlots[slot] = copy(anchor);
    }
    for (const slot of disabledSlots) delete c.equipmentSlots[slot];
    assert.ok(![...c.equipmentLayers, ...Object.values(c.jointLoadouts ?? {}).flat()].some(layer => disabledSlots.includes(layer.slot) || disabledSlots.includes(layer.stowedSlot)), 'Disabled slot is referenced by a loadout: ' + id);
    if (hiddenOffhand && needsOffhand) { c.equipmentSlots.offhand = [null]; changes.offhand = 'intentionally hidden: inherent painted shield/prop'; }
    else if (needsOffhand) {
      changes.offhand = 'independent authored candidates/overrides only; ambiguous or occluded palms hidden';
      report.review.push(id + ': visually review secondary-hand selection/angles; ' + changes.hiddenSecondaryGrips + ' occluded/ambiguous poses hidden');
    }
    if(species==='humanoid') {
      const pair=(left,right)=>{
        const at=(slot,row)=>{const a=c.equipmentSlots[slot];return Array.isArray(a)?a[a.length===1?0:row]:a;};
        return Array.from({length:8},(_,row)=>row).some(row=>{
          const a=at(left,row),b=at(right,row);return a&&b&&Math.hypot(a.x-b.x,a.y-b.y)>1e-5;
        });
      };
      changes.pairSlots={bracers:pair('hands_left','hands_right'),boots:pair('feet_left','feet_right')};
      if(!changes.pairSlots.bracers || !changes.pairSlots.boots)
        report.review.push(id+': paired gear without separate physical limb slots stays unavailable (bracers='+changes.pairSlots.bracers+', boots='+changes.pairSlots.boots+')');
    }
    if (c.jointAttachment && !authored.hideAnimations?.[c.jointAttachment])
      report.review.push(id + ': review signature sheath against inherent painted props; hideAnimations only for exact baked duplicates');
  }
  report.prunedLegacyAttachments=pruneUnreachableLegacyAttachments(result);
  report.remainingFullFrameAttachments=Object.keys(result.attachments).filter(id=>result.attachments[id].fullFrame).sort();
  report.deduplicatedUnarmedClips=Object.values(report.characters).reduce((n,c)=>n+c.deduplicatedUnarmedClips.length,0);
  report.blockers = [...new Set(report.blockers)]; report.readyToApply = report.blockers.length === 0;
  return { manifest: result, report };
}

export function parseOptions(args) {
  const out = { apply: false, reviewed: false, root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--apply') out.apply = true;
    else if (arg === '--reviewed') out.reviewed = true;
    else if (arg === '--check') out.check = true;
    else if (arg === '--help') out.help = true;
    else if (['--root', '--weapons', '--accessories', '--packing', '--receipts', '--roster', '--masks', '--policy'].includes(arg)) {
      assert.ok(args[i + 1] && !args[i + 1].startsWith('--'), 'Missing value for ' + arg); out[arg.slice(2)] = args[++i];
    } else throw Error('Unknown option: ' + arg);
  }
  assert.ok(!out.apply || !out.check, '--check and --apply are mutually exclusive');
  assert.ok(!out.apply || out.reviewed, 'Manifest writes require BOTH --apply and --reviewed after main approval'); return out;
}
export function inside(root, relative) {
  assert.ok(typeof relative === 'string' && relative && !path.isAbsolute(relative)
    && !/(?:^|[/\\])\.\.(?:[/\\]|$)/.test(relative) && !relative.includes(':'), 'Unsafe input path');
  const full = path.resolve(root, relative), rel = path.relative(root, full);
  assert.ok(rel && !rel.startsWith('..') && !path.isAbsolute(rel), 'Path escapes project'); return full;
}
function main(args) {
  const o = parseOptions(args);
  if (o.help) { console.log('Read-only: node scripts/apply-modular-equipment.mjs --check [--policy reviewed.json]\nWrite only after main signal: --apply --reviewed. Imports never mutate files.'); return; }
  const root = realpathSync(path.resolve(o.root)), snapshots = new Map();
  const read = relative => {
    const file = inside(root, relative);
    for (let current = file; current !== root; current = path.dirname(current)) assert.ok(!lstatSync(current).isSymbolicLink(), 'No linked pipeline inputs');
    const bytes = readFileSync(file), digest = hash(bytes);
    if (snapshots.has(file)) assert.equal(snapshots.get(file), digest, 'Concurrent pipeline input change'); snapshots.set(file, digest); return bytes;
  };
  const json = relative => JSON.parse(read(relative).toString('utf8').replace(/^\uFEFF/, ''));
  const manifestPath = 'assets/sprites/manifest.json', maskPath = o.masks ?? 'art-source/directional-sprites/garment-mask-report.json';
  const accessoryPath=o.accessories ?? 'assets/sprites/modular-accessories/index.json';
  const candidate = buildModularEquipment({ manifest: json(manifestPath),
    weapons: json(o.weapons ?? 'art-source/directional-sprites/modular-weapons/packing-report.json'),
    accessories: json(accessoryPath),
    packing: json(o.packing ?? 'art-source/directional-sprites/packing-report.json'),
    receipts: json(o.receipts ?? 'art-source/directional-sprites/generated-files.json'),
    roster: json(o.roster ?? 'assets/models/manifest.json'),
    masks: existsSync(inside(root, maskPath)) ? json(maskPath) : undefined,
    policy: o.policy ? json(o.policy) : {}, readAsset: image => read('assets/sprites/' + image), readRegistration: json,
    readAccessoryMetadata:id=>{assert.match(id,/^[a-z][a-z0-9_]*$/);return json(path.posix.dirname(accessoryPath.replaceAll('\\','/'))+'/'+id+'.json');} });
  if (o.apply) {
    assert.ok(candidate.report.readyToApply, 'Integration blocked:\n' + candidate.report.blockers.join('\n'));
    for (const [file, digest] of snapshots) assert.equal(hash(readFileSync(file)), digest, 'Input changed before manifest publication: ' + file);
    const target = inside(root, manifestPath), temp = target + '.' + randomUUID() + '.tmp';
    try {
      writeFileSync(temp, JSON.stringify(candidate.manifest, null, 2) + '\n', { flag: 'wx' });
      assert.equal(hash(readFileSync(target)), snapshots.get(target), 'Manifest changed concurrently'); renameSync(temp, target);
    } finally { if (existsSync(temp)) unlinkSync(temp); }
  }
  console.log(JSON.stringify({ ...candidate.report, runtimeManifestModified: o.apply }, null, 2));
  if (!candidate.report.readyToApply) process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; }
}
