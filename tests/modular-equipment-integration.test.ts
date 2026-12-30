// Candidate integration only: no shared manifest/source/receipt writes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpriteLibrary, resolveAnim, type SpriteSink } from '../src/engine/render/sprites';
import { equippedAccessoryLayers } from '../src/game/render/equipment-layers';
import { newProfile } from '../src/game/meta/save';
const { buildModularEquipment, sourceGripAnchor, sourceOffhandAnchor, boundsSlots, parseOptions, inside,
  pruneUnreachableLegacyAttachments, DIRECTIONS, GENERIC_WEAPONS } = await import('../scripts/' + 'apply-modular-equipment.mjs');
const { encodePNG, decodePNG } = await import('../scripts/' + 'pack-modular-weapons.mjs');
const { createHash } = await import('node:' + 'crypto');
const { Buffer: Bytes } = await import('node:' + 'buffer');
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
afterEach(() => vi.unstubAllGlobals());

function fixture(count = 6) {
  const assets = new Map<string, Uint8Array>(), registrations = new Map<string, any>();
  const png = (image: string, columns = 3, rows = 8, size = 32) => {
    const width = columns * size, height = rows * size, rgba = Bytes.alloc(width * height * 4);
    for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++)
      for (let y = 4 + col % 2; y < size - 2; y++) for (let x = 9; x < size - 9; x++) {
        const at = ((row * size + y) * width + col * size + x) * 4;
        rgba.set([80 + row, 60 + col, 40, 255], at);
      }
    const bytes = encodePNG({ width, height, rgba }); assets.set(image, bytes); return hash(bytes);
  };
  const attachment = (id: string, accessory = false) => {
    const image = 'layers/' + id + '.png', sha256 = png(image, 1);
    return { image, sha256, manifest: { frameWidth: 32, frameHeight: 32, worldHeight: .3, mirror: false,
      jointLayer: true, directionOrder: DIRECTIONS, grip: { x: .5, y: .5 },
      attachmentFamily: accessory ? id : id.replace(/^weapon_/, ''),
      animations: { idle: { image, frames: 1, directions: 8, fps: 1, loop: true } } } };
  };
  const manifest: any = { characters: {}, attachments: { legacy_weapon_short: {
    ...attachment('legacy_weapon_short').manifest, jointLayer: false, fullFrame: true } }, untouched: { saveKey: 'BARBELO1' } };
  const weapons: any = { schema: 'modular-weapon-packing-v1', attachments: {}, characterDefaults: {} };
  for (const id of GENERIC_WEAPONS) weapons.attachments[id] = attachment(id);
  weapons.attachments.weapon_knives_offhand = attachment('weapon_knives_offhand');
  const accessories: any = { schema: 'modular-accessory-packing-v1', attachments: {},
    suggestedEquipmentLayers: { accessory_pouch: { id: 'accessory_pouch', slot: 'waist', kind: 'accessory' } } };
  for (const name of ['pouch', 'satchel', 'scarf', 'pauldron', 'bracer', 'boot', 'collar', 'pendant'])
    accessories.attachments['accessory_' + name] = attachment('accessory_' + name, true);
  const packing: any = { schema: 'directional-sprite-packing-v1', images: [] }, receipts: any = { files: [] };
  const roster: any = { characters: {} }, masks: any = { schema: 'garment-mask-v1', records: [] };
  const ids = ['christian', 'villager', 'orc_grunt', 'orc_shieldbearer', 'gray_hound', 'amara',
    ...Array.from({ length: Math.max(0, count - 6) }, (_, i) => 'fixture_' + i)];
  for (const id of ids) {
    const humanoid = id !== 'gray_hound', combat = ['christian', 'orc_shieldbearer', 'amara'].includes(id);
    roster.characters[id] = { rig: humanoid ? 'humanoid' : 'hound' };
    const image = 'bodies/' + id + '-loco.png', sha256 = png(image), old = 'bodies/' + id + '-story.png'; png(old, 2, 1);
    const a = (image: string, sourceColumn = 0, frames = 1, directions = 8) => ({ image, sourceColumn, frames, directions,
      frameWidth: 32, frameHeight: 32, worldHeight: 2.2, pivot: [.5, .95], fps: 6, loop: true });
    const c: any = manifest.characters[id] = { frameWidth: 32, frameHeight: 32, worldHeight: 2.2, pivot: [.5, .95],
      unarmed: true, mirror: false, directionOrder: DIRECTIONS, attachmentAliases: { weapon_short: 'legacy_weapon_short' },
      animations: { idle: a(image), run: a(image, 1, 2), cough: a(old, 0, 2, 1), idle_equipped: a(old, 0, 2, 1) },
      animationAliases: { ready: 'idle', cough_story: 'cough' } };
    const canonical = 'signature_' + id, defaults = { manifestPatch: { equipmentLayers: [] }, clearFields: ['jointAttachment'] } as any;
    weapons.characterDefaults[id] = defaults;
    // This report intentionally proposes a cleaver for the legacy grunt;
    // the integrator must override it without modifying ANY grunt body art.
    if (combat || id === 'orc_grunt') {
      weapons.attachments[canonical] = attachment(canonical);
      defaults.manifestPatch = { jointAttachment: canonical, equipmentLayers: [{ id: canonical, slot: 'weapon', kind: 'weapon' }] };
      defaults.clearFields = [];
    }
    if (id === 'orc_grunt') continue;
    packing.images.push({ id: id + '-locomotion', character: id, kind: 'locomotion', image, sha256,
      frameWidth: 32, frameHeight: 32, layout: { directionOrder: DIRECTIONS, rows: 8,
        clips: [{ name: 'idle', frames: 1, startColumn: 0 }, { name: 'run', frames: 2, startColumn: 1 }] }, cells: [] });
    receipts.files.push({ id: id + '-locomotion', selected: true, reviewStatus: 'approved' });
    if (combat) {
      const combatImage = 'bodies/' + id + '-combat.png', combatHash = png(combatImage), source = 'source/' + id + '.png';
      c.animations.light1 = a(combatImage); c.animations.heavy = a(combatImage, 1); c.animations.block = a(combatImage, 2);
      c.animations.block_unarmed = a(combatImage, 2);
      c.animations.heavy_unarmed = a(combatImage, 1); c.animations.heavy_equipped = a(old, 0, 2, 1);
      c.animationAliases.heavy_unarmed = 'heavy_equipped'; c.animationAliases.reload_unarmed = 'heavy_equipped';
      c.animations.light1_weapon_short = a(old, 0, 2, 1);
      const reg: any = { width: 300, height: 800, cells: [] }, cells: any[] = [];
      for (let row = 0; row < 8; row++) for (let column = 0; column < 3; column++) {
        const sourceRow = 7 - row, sourceColumn = [2, 0, 1][column], gx = sourceColumn * 100 + 30, gy = sourceRow * 100 + 40;
        cells.push({ row, column, sourceRow, sourceColumn, sourceAsset: source,
          sourceToFrame: [.2, 0, 0, .2, -sourceColumn * 20, -sourceRow * 20], packedRect: [column * 32, row * 32, 32, 32] });
        reg.cells.push({ row: sourceRow, column: sourceColumn, valid: true, grip: [gx, gy], rotation: .4,
          sourceRect: [sourceColumn * 100, sourceRow * 100, 100, 100], behind: row >= 3 && row <= 5,
          gripCandidates: [{ grip: [gx, gy], rotation: .4, weight: 8, batonWeight: 12, distance: 2 },
            { grip: [gx + 40, gy + 5], rotation: -1.2, weight: 6, batonWeight: 10, distance: 3 }] });
      }
      const registration = 'registration/' + id + '.json'; registrations.set(registration, reg);
      packing.images.push({ id: id + '-combat', character: id, kind: 'combat', image: combatImage, sha256: combatHash,
        source, sources: [{ asset: source, width: 300, height: 800 }], frameWidth: 32, frameHeight: 32,
        layout: { directionOrder: DIRECTIONS, rows: 8, clips: [{ name: 'light1', frames: 1, startColumn: 0 },
          { name: 'heavy', frames: 1, startColumn: 1 }, { name: 'block', frames: 1, startColumn: 2 }] }, cells });
      receipts.files.push({ id: id + '-combat', selected: true, reviewStatus: 'approved', gripRegistration: registration });
      if (id !== 'christian') {
        const offhand = canonical + '_offhand'; weapons.attachments[offhand] = attachment(offhand);
        defaults.manifestPatch.equipmentLayers.push({ id: offhand, slot: 'offhand', kind: 'weapon' });
      }
    }
  }
  const heroPack = packing.images.find((p: any) => p.id === 'christian-locomotion'), maskImage = 'masks/christian.png';
  masks.records.push({ id: 'christian-locomotion', character: 'christian', bodyImage: heroPack.image, bodySha256: heroPack.sha256,
    image: maskImage, sha256: png(maskImage) });
  const inputs = { manifest, weapons, accessories, packing, receipts, roster, masks, expectedRosterCount: count,
    readAsset: (image: string) => { const bytes = assets.get(image); if (!bytes) throw Error('Missing fixture asset ' + image); return bytes; },
    readRegistration: (file: string) => registrations.get(file) };
  return { ...inputs, inputs, assets, registrations, build: (policy: any = {}) => buildModularEquipment({ ...inputs, policy }) };
}
async function runtime(candidate: any, assets: Map<string, Uint8Array>) {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => candidate }));
  vi.stubGlobal('Image', class { width = 0; height = 0; src = ''; async decode() {
    const image = new URL(this.src).pathname.replace(/^\/sprites\//, ''), data = decodePNG(assets.get(image));
    this.width = data.width; this.height = data.height;
  } });
  const lib = new SpriteLibrary(() => ({} as WebGLTexture)); await lib.load('http://fixture.test/sprites/manifest.json'); return lib;
}
function emit(lib: SpriteLibrary, camera = 0) {
  const calls: Parameters<SpriteSink['sprite']>[] = [];
  lib.emit({ sprite: (...args) => { calls.push(args); } }, camera * Math.PI / 4, [0, 2, -10], 'fixture-' + camera); return calls;
}

describe('exact source hand integration', () => {
  it('removes visually rejected slots from every pose and capability without losing species support', () => {
    const f = fixture(), { manifest, report } = f.build({ characters: { gray_hound: { disabledSlots: ['neck'] } } });
    const c = manifest.characters.gray_hound;
    expect(report.readyToApply).toBe(true); expect(c.equipmentSlots.core).toBeTruthy();
    expect(c.equipmentSlots.neck).toBeUndefined();
    for (const a of Object.values<any>(c.animations)) expect(a.anchors?.neck).toBeUndefined();
    expect(() => f.build({ characters: { gray_hound: { disabledSlots: ['../invalid'] } } })).toThrow('Invalid disabled equipment slots');
  });
  it('uses sourceRow/sourceColumn and the FINAL affine, not runtime indices, sourceRect or a scale approximation', () => {
    const cell = { row: 1, sourceRow: 6, sourceColumn: 12, sourceToFrame: [.5, 0, 0, .5, -580, -200] };
    const reg = { cells: [{ row: 6, column: 12, valid: true, grip: [1200, 450], rotation: 1.2 }] };
    expect(sourceGripAnchor(cell, reg, 100, 200)).toMatchObject({ x: .2, y: .125, rotation: 1.2, behind: false });
    expect(sourceGripAnchor(cell, { ...reg, sourceToPackingOffset: [2, 2] }, 100, 200)).toMatchObject({ x: .21, y: .13 });
    expect(() => sourceGripAnchor({ ...cell, sourceToFrame: undefined }, reg, 100, 200)).toThrow('sourceToFrame');
    expect(() => sourceGripAnchor({ ...cell, sourceToFrame: [-.5, 0, 0, .5, 0, 0] }, reg, 100, 200)).toThrow('unmirrored');
    expect(() => sourceGripAnchor(cell, { cells: [{ ...reg.cells[0], valid: false }] }, 100, 200)).toThrow('Unregistered');
  });
  it('uses only a clear second authored palm, never a primary duplicate or an ambiguous candidate', () => {
    const f = fixture(), rec = f.packing.images.find((r: any) => r.id === 'amara-combat'), cell = rec.cells[0];
    const reg = structuredClone(f.registrations.get('registration/amara.json'));
    expect(sourceOffhandAnchor(cell, reg, 32, 32)).toMatchObject({ x: 14 / 32, y: 9 / 32, rotation: -1.2 });
    const g = reg.cells.find((g: any) => g.row === cell.sourceRow && g.column === cell.sourceColumn);
    g.gripCandidates[1].rotation = .4; expect(sourceOffhandAnchor(cell, reg, 32, 32)).toBeNull();
    g.gripCandidates[1].rotation = -1.2; g.gripCandidates.push({ ...g.gripCandidates[1], grip: [g.grip[0] + 30, g.grip[1] + 20] });
    expect(sourceOffhandAnchor(cell, reg, 32, 32)).toBeNull();
    g.hidden = true; expect(sourceOffhandAnchor(cell, reg, 32, 32)).toBeNull();
  });
  it('applies original-to-padded coordinates once for primary AND secondary registrations', () => {
    const f = fixture(), reg = f.registrations.get('registration/amara.json'); reg.sourceToPackingOffset = [2, 2];
    const rec = f.packing.images.find((r: any) => r.id === 'amara-combat'); rec.sources[0].width += 4; rec.sources[0].height += 4;
    const a = f.build().manifest.characters.amara.animations.heavy.anchors;
    expect(a.weapon[0][0].x).toBeCloseTo(6.4 / 32); expect(a.weapon[0][0].y).toBeCloseTo(8.4 / 32);
    expect(a.offhand[0][0].x).toBeCloseTo(14.4 / 32); expect(a.offhand[0][0].y).toBeCloseTo(9.4 / 32);
  });
});

describe('candidate manifest integration', () => {
  it('is pure/idempotent, preserves retained stories and switches all generic weapon routes to joint assets', () => {
    const f = fixture(), before = JSON.stringify([f.manifest, f.weapons, f.accessories, f.packing, f.receipts, f.roster, f.masks]);
    const { manifest, report } = f.build();
    expect(report.readyToApply).toBe(true); expect(report.attachments).toHaveLength(29);
    expect(JSON.stringify([f.manifest, f.weapons, f.accessories, f.packing, f.receipts, f.roster, f.masks])).toBe(before);
    expect(manifest.characters.christian.animations.cough).toMatchObject(f.manifest.characters.christian.animations.cough);
    expect(manifest.characters.christian.animations.heavy_equipped).toBeUndefined();
    expect(manifest.characters.christian.animations.light1_weapon_short).toBeUndefined();
    expect(manifest.characters.christian.animationAliases.reload_unarmed).toBe('block_unarmed');
    for (const id of GENERIC_WEAPONS) expect(manifest.characters.christian.attachmentAliases[id]).toBe(id);
    expect(manifest.untouched).toEqual(f.manifest.untouched);
    expect(buildModularEquipment({ ...f.inputs, manifest }).manifest).toEqual(manifest);
  });
  it('deletes only exact new-pack unarmed copies and resolves their aliases through the actual renderer', async () => {
    const f = fixture(), c = f.manifest.characters.christian;
    c.animations.idle_unarmed = structuredClone(c.animations.idle);
    c.animations.run_unarmed = structuredClone(c.animations.run);
    c.animations.cough_unarmed = structuredClone(c.animations.cough); // Unique retained legacy story art, not this new pack.
    const { manifest, report } = f.build(), result = manifest.characters.christian;
    expect(report.deduplicatedUnarmedClips).toBe(8);
    expect(report.characters.christian.deduplicatedUnarmedClips.sort()).toEqual(['block_unarmed', 'heavy_unarmed', 'idle_unarmed', 'run_unarmed']);
    for (const action of ['idle', 'run', 'heavy', 'block']) {
      expect(result.animations[action + '_unarmed']).toBeUndefined();
      expect(result.animations[action]).toBeTruthy();
      expect(result.animationAliases[action + '_unarmed']).toBe(action);
      expect(resolveAnim(name => !!result.animations[name], action + '_unarmed', result.animationAliases)).toBe(action);
    }
    expect(result.animations.cough_unarmed).toMatchObject(c.animations.cough_unarmed);
    expect(result.animationAliases.cough_unarmed).toBeUndefined();
    const lib = await runtime(manifest, f.assets);
    for (const [index, action] of ['idle', 'run', 'heavy', 'block', 'cough'].entries()) {
      lib.begin(index * .1); lib.actor(1, 'christian', action, 0, 0, 0, 0, undefined, 0, 1, 0, { unarmed: true });
      expect(lib.draws[0].anim).toBe(action === 'cough' ? 'cough_unarmed' : action);
      expect(lib.draws).toHaveLength(1);
      for (let camera = 0; camera < 8; camera++) expect(emit(lib, camera)).toHaveLength(1);
    }
    lib.dispose(); expect(buildModularEquipment({ ...f.inputs, manifest }).manifest).toEqual(manifest);
  });
  it.each(['anchors', 'recolorMask', 'fps', 'footContacts', 'unknownMetadata'])('retains a new unarmed clip with distinct %s metadata', field => {
    const f = fixture(), c = f.manifest.characters.christian;
    delete c.animationAliases.heavy_unarmed;
    const track = Array.from({ length: 8 }, () => [{ x: .3, y: .4, behind: true }]);
    const values: Record<string, any> = { anchors: { waist: track }, recolorMask: 'masks/christian.png',
      fps: 9, footContacts: [.25, .75], unknownMetadata: { authored: 'keep exact metadata, not a field whitelist' } };
    c.animations.heavy_unarmed[field] = values[field];
    const { manifest, report } = f.build(), result = manifest.characters.christian;
    expect(result.animations.heavy_unarmed).toBeTruthy();
    expect(result.animations.heavy_unarmed[field]).toMatchObject(values[field]);
    expect(result.animationAliases.heavy_unarmed).toBeUndefined();
    expect(report.characters.christian.deduplicatedUnarmedClips).not.toContain('heavy_unarmed');
  });
  it('compares final policy anchor overrides and never erases a differently registered unarmed pose', () => {
    const f = fixture(); delete f.manifest.characters.christian.animationAliases.heavy_unarmed;
    const track = Array.from({ length: 8 }, () => [{ x: .3, y: .4, behind: true }]);
    const { manifest } = f.build({ characters: { christian: { anchors: { heavy_unarmed: { waist: track } } } } });
    expect(manifest.characters.christian.animations.heavy_unarmed.anchors.waist).toEqual(track);
    expect(manifest.characters.christian.animations.heavy.anchors.waist).not.toEqual(track);
    expect(manifest.characters.christian.animationAliases.heavy_unarmed).toBeUndefined();
  });
  it('declares all-90 capability without inventing NPC default props or humanoid creature limbs', () => {
    const f = fixture(90), { manifest } = f.build(); expect(Object.keys(manifest.characters)).toHaveLength(90);
    for (const c of Object.values(manifest.characters) as any[]) expect(Object.keys(c.equipmentSlots).length).toBeGreaterThan(0);
    expect(manifest.characters.villager.equipmentLayers).toEqual([]); expect(manifest.characters.villager.jointAttachment).toBeUndefined();
    expect(Object.keys(manifest.characters.gray_hound.equipmentSlots).sort()).toEqual(['core', 'neck']);
    expect(manifest.characters.gray_hound.equipmentLayers).toEqual([]);
    const a = manifest.characters.villager.animations.run.anchors.waist;
    expect(a[0][0].y).not.toBe(a[0][1].y); // Follows actual per-frame silhouette/bob, not a static viewport point.
    expect(boundsSlots({ left: .1, top: .2, width: .6, height: .7 }, 'instrument', 0)).toHaveProperty('core');
  });
  it('preserves EVERY grunt art/alias while suppressing its proposed second weapon and the baked shield offhand', () => {
    const f = fixture(), { manifest } = f.build(), original = f.manifest.characters.orc_grunt, grunt = manifest.characters.orc_grunt;
    expect(Object.keys(grunt.animations)).toEqual(Object.keys(original.animations));
    for (const [name, a] of Object.entries(original.animations) as [string, any][])
      expect({ ...grunt.animations[name], anchors: undefined }).toEqual({ ...a, anchors: undefined });
    expect(grunt.animationAliases).toEqual(original.animationAliases); expect(grunt.attachmentAliases).toEqual(original.attachmentAliases);
    expect(grunt.jointAttachment).toBeUndefined(); expect(grunt.equipmentLayers).toEqual([]);
    const shield = manifest.characters.orc_shieldbearer;
    expect(shield.equipmentSlots.offhand).toEqual([null]);
    for (const a of Object.values(shield.animations) as any[]) expect(a.anchors.offhand.flat().every((a: any) => a === null)).toBe(true);
    expect(manifest.characters.amara.animations.heavy.anchors.offhand[0][0]).not.toEqual(manifest.characters.amara.animations.heavy.anchors.weapon[0][0]);
  });
  it('assigns only hash-bound garment masks to canonical painted images, never legacy story/creature art', () => {
    const f = fixture(), { manifest } = f.build();
    expect(manifest.characters.christian.animations.idle.recolorMask).toBe('masks/christian.png');
    expect(manifest.characters.christian.animations.run.recolorMask).toBe('masks/christian.png');
    expect(manifest.characters.christian.animations.cough.recolorMask).toBeUndefined();
    f.masks.records[0].bodySha256 = 'stale'; expect(() => f.build()).toThrow('stale body');
  });
  it('consumes the real accessory INDEX shape using per-item PNG hash evidence and approved pair flags', () => {
    const f = fixture(); f.accessories.attachments.accessory_boot.manifest.pairable = true;
    const index = { schema: 'modular-accessory-packing-v1', attachments: Object.fromEntries(Object.entries(f.accessories.attachments)
      .map(([id, rec]: [string, any]) => [id, structuredClone(rec.manifest)])) };
    const fromIndex = buildModularEquipment({ ...f.inputs, accessories: index,
      readAccessoryMetadata: (id: string) => f.accessories.attachments[id] });
    expect(fromIndex.manifest).toEqual(f.build().manifest);
    expect(fromIndex.manifest.attachments.accessory_boot.pairable).toBe(true);
    expect(() => buildModularEquipment({ ...f.inputs, accessories: index })).toThrow('unverified attachment');
  });
  it('prunes only unreachable full-frame runtime entries after dependency inspection, never assets or story art', () => {
    const f = fixture(); f.manifest.attachments.legacy_unused = structuredClone(f.manifest.attachments.legacy_weapon_short);
    const beforeAssets = [...f.assets.keys()], before = JSON.stringify(f.manifest);
    const { manifest, report } = f.build();
    expect(report.prunedLegacyAttachments).toEqual(['legacy_unused']);
    expect(manifest.attachments.legacy_unused).toBeUndefined();
    expect(manifest.attachments.legacy_weapon_short).toBeTruthy(); // Explicit retained grunt alias still references it.
    expect(manifest.characters.christian.animations.cough.image).toBe(f.manifest.characters.christian.animations.cough.image);
    expect([...f.assets.keys()]).toEqual(beforeAssets); expect(JSON.stringify(f.manifest)).toBe(before);
    const missing = structuredClone(manifest); delete missing.attachments.weapon_rifle;
    expect(() => pruneUnreachableLegacyAttachments(missing)).toThrow('before all generic');
  });
  it('counts generic full-frame REPLACEMENTS separately and clears unused alias roots after new default loadouts', () => {
    const f = fixture();
    for (const id of GENERIC_WEAPONS) f.manifest.attachments[id] = structuredClone(f.manifest.attachments.legacy_weapon_short);
    f.manifest.attachments.legacy_costume = structuredClone(f.manifest.attachments.legacy_weapon_short);
    const c = f.manifest.characters.christian;
    c.attachmentAliases.obsolete_inventory_style = 'legacy_costume';
    c.equipmentLayers = [{ id: 'obsolete_inventory_style', slot: 'weapon', kind: 'weapon' }];
    const { manifest, report } = f.build();
    expect(report.replacedLegacyAttachments.sort()).toEqual([...GENERIC_WEAPONS].sort());
    expect(report.prunedLegacyAttachments).toEqual(['legacy_costume']);
    expect(report.remainingFullFrameAttachments).toEqual(['legacy_weapon_short']); // Retained grunt reference, not a stale migrated alias.
    expect(manifest.characters.christian.attachmentAliases.obsolete_inventory_style).toBeUndefined();
    expect(report.characters.christian.removedAttachmentAliases).toEqual(['obsolete_inventory_style']);
    for (const id of GENERIC_WEAPONS) expect(manifest.attachments[id]).toMatchObject({ jointLayer: true, mirror: false });
    expect(manifest.characters.orc_grunt.attachmentAliases.weapon_short).toBe('legacy_weapon_short');
  });
  it('keeps asset/policy pair approval explicit and requires separate physical limb anchors for inventory', async () => {
    const f = fixture(), slots = { hands_left: { x: .35, y: .55 }, hands_right: { x: .65, y: .55 },
      feet_left: { x: .42, y: .9 }, feet_right: { x: .58, y: .9 } };
    const { manifest } = f.build({ pairable: { accessory_boot: true }, characters: { christian: { equipmentSlots: slots } } });
    const lib = await runtime(manifest, f.assets), p = newProfile(1);
    for (const [slot, name] of [['hands', 'Work Wraps'], ['feet', 'Road Boots']] as const) {
      const item = { uid: slot, slot, name, rarity: 'common' as const, ilvl: 1, affixes: [], level: 0, rerolls: 0 };
      p.stash.push(item); p.equipped.christian[slot] = item.uid;
    }
    expect(equippedAccessoryLayers(p, 'christian', lib.get('christian'), lib.attachments, { unarmed: true })).toHaveLength(4);
    expect(f.build().manifest.attachments.accessory_boot.pairable).toBe(false);
    f.accessories.attachments.accessory_boot.manifest.pairable = true;
    expect(f.build().manifest.attachments.accessory_boot.pairable).toBe(true); lib.dispose();
  });
  it('loads the candidate through the actual renderer and respects eight views, body identity and baked-prop hides', async () => {
    const f = fixture(), { manifest } = f.build({ characters: { christian: { hideAnimations: { signature_christian: ['idle', 'run'] } } } });
    const lib = await runtime(manifest, f.assets);
    lib.begin(0); lib.actor(1, 'christian', 'idle', 0, 0, 0, 0); expect(lib.draws).toHaveLength(1);
    lib.begin(.05); lib.actor(1, 'christian', 'idle', 0, 0, 0, 0, undefined, 0, 1, 0, { attachment: 'weapon_short' });
    expect(lib.draws.map(d => d.id)).toEqual(['christian', 'weapon_short']);
    expect(lib.draws[1].layer!.slot).toBe('weapon_waist');
    lib.begin(.1); lib.actor(1, 'christian', 'heavy', 0, 0, 0, 0, undefined, 0, 1, 0, { phase: .38, attachment: 'weapon_short' });
    expect(lib.draws.map(d => d.id)).toEqual(['christian', 'weapon_short']); expect(lib.draws[0].anim).toBe('heavy');
    expect(new Set(Array.from({ length: 8 }, (_, camera) => emit(lib, camera)[0][7])).size).toBe(8);
    lib.begin(.2); lib.actor(2, 'orc_grunt', 'idle', 0, 0, 0, 0); expect(lib.draws).toHaveLength(1);
    lib.begin(.3); lib.actor(3, 'orc_shieldbearer', 'heavy', 0, 0, 0, 0); expect(emit(lib)).toHaveLength(2);
    lib.begin(.4); lib.actor(4, 'amara', 'heavy', 0, 0, 0, 0); expect(emit(lib)).toHaveLength(3);
    lib.begin(.5); lib.actor(4, 'amara', 'heavy', 0, 0, 0, 0, undefined, 0, 1, 0, { attachment: 'weapon_short' });
    expect(lib.draws.map(d => d.id)).toEqual(['amara', 'weapon_short']);
    lib.begin(.6); lib.actor(1, 'christian', 'heavy', 0, 0, 0, 0, undefined, 0, 1, 0, { attachment: 'weapon_knives' });
    expect(lib.draws.map(d => d.id)).toEqual(['christian', 'weapon_knives', 'weapon_knives_offhand']);
    expect(emit(lib)).toHaveLength(3); lib.dispose();
  });
  it('preserves authored slots/accessories and validates complete weapon-only loadouts', async () => {
    const f = fixture(); f.manifest.characters.christian.equipmentSlots = { hands_left: { x: .4, y: .6 } };
    f.manifest.characters.christian.equipmentLayers = [{ id: 'accessory_pouch', kind: 'accessory', slot: 'waist' }];
    const { manifest } = f.build(); expect(manifest.characters.christian.equipmentSlots.hands_left).toEqual({ x: .4, y: .6 });
    const lib = await runtime(manifest, f.assets); lib.begin(0);
    lib.actor(1, 'christian', 'heavy', 0, 0, 0, 0, undefined, 0, 1, 0, { attachment: 'weapon_short' });
    expect(lib.draws.map(d => d.id)).toEqual(['christian', 'accessory_pouch', 'weapon_short']); lib.dispose();
    let bad = structuredClone(manifest);
    bad.characters.christian.jointLoadouts.weapon_short = [{ id: 'accessory_pouch', kind: 'accessory', slot: 'waist' }];
    await expect(runtime(bad, f.assets)).rejects.toThrow('weapon loadout slot');
    bad = structuredClone(manifest); bad.characters.christian.jointLoadouts.weapon_short[0].id = 'missing_layer';
    await expect(runtime(bad, f.assets)).rejects.toThrow('missing joint loadout layer');
    bad = structuredClone(manifest); bad.characters.christian.jointLoadouts.weapon_short.push(bad.characters.christian.jointLoadouts.weapon_short[0]);
    await expect(runtime(bad, f.assets)).rejects.toThrow('weapon loadout slot');
  });
  it('rejects missing calibration, stale packed bytes, creature hand guesses, and incomplete publication inputs', () => {
    let f = fixture(); const rec = f.packing.images.find((r: any) => r.id === 'christian-combat');
    delete rec.cells[0].sourceToFrame; expect(() => f.build()).toThrow('sourceToFrame');
    f = fixture(); f.packing.images[0].sha256 = 'stale'; expect(() => f.build()).toThrow('hash mismatch');
    f = fixture(); f.manifest.characters.christian.animations.idle.image = f.manifest.characters.christian.animations.cough.image;
    expect(() => f.build()).toThrow('painted body clips first');
    f = fixture(); expect(() => f.build({ characters: { gray_hound: { equipmentSlots: { hands_left: { x: .5, y: .5 } } } } })).toThrow('fake humanoid');
    f = fixture(); delete f.weapons.attachments.weapon_short; expect(() => f.build()).toThrow('Missing generic');
    f = fixture(); f.receipts.files[0].reviewStatus = 'pending'; expect(f.build().report.readyToApply).toBe(false);
    expect(() => buildModularEquipment({ ...f.inputs, expectedRosterCount: 90 })).toThrow('Incomplete canonical roster');
  });
});

describe('non-writing command guard', () => {
  it('requires a separate explicit main-reviewed apply request and rejects unsafe inputs', () => {
    expect(parseOptions([]).apply).toBe(false); expect(parseOptions(['--check']).apply).toBe(false);
    expect(() => parseOptions(['--apply'])).toThrow('BOTH');
    expect(() => parseOptions(['--check', '--apply', '--reviewed'])).toThrow('mutually exclusive');
    expect(parseOptions(['--apply', '--reviewed']).apply).toBe(true);
    expect(() => inside('C:/project', '../manifest.json')).toThrow('Unsafe');
    expect(() => inside('C:/project', 'C:/other/manifest.json')).toThrow('Unsafe');
  });
});
