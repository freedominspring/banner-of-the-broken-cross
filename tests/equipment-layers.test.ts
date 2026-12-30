import { afterEach, describe, expect, it, vi } from 'vitest';
import { equippedAccessoryLayers, itemAccessoryVisual, companionEquipmentProfile } from '../src/game/render/equipment-layers';
import { SpriteLibrary, type CharSprites, type ManifestChar, type SpritePoseOptions, type SpriteSink } from '../src/engine/render/sprites';
import { DIRS } from '../src/engine/render/direction';
import { HERO_IDS, type HeroId } from '../src/game/data/heroes';
import { newProfile } from '../src/game/meta/save';
import { CAMPAIGN_GOODS, buyCampaignItem, campaignInventory, equipCharacterItem } from '../src/game/meta/character-inventory';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { runMods } from '../src/game/meta/loadout';
import type { EquipSlot, Item, Slot } from '../src/game/meta/loot';

afterEach(() => vi.unstubAllGlobals());
const propIds = ['pouch', 'satchel', 'scarf', 'pauldron', 'bracer', 'boot', 'collar', 'pendant'];
function fixture(hero: HeroId = 'christian') {
  const profile = newProfile(1);
  const body: CharSprites = { id: hero, pivot: [.5, .9], worldHeight: 2.2, aspect: 1, mirror: false, order: DIRS,
    procedural: false, unarmed: true, aliases: { idle_unarmed: 'idle_equipped' }, jointAttachment: 'weapon_signature',
    equipmentSlots: Object.fromEntries(['weapon', 'waist', 'back', 'chest', 'shoulder', 'neck', 'hands_left', 'hands_right', 'feet_left', 'feet_right']
      .map((slot, i) => [slot, { x: .1 + i * .08, y: .5, behind: slot === 'back' }])),
    anims: new Map([['idle', { tex: {} as WebGLTexture, frames: 1, fps: 12, loop: true, rows: 8, fw: 16, fh: 16, w: 16, h: 128 }]]) };
  const lib = new SpriteLibrary(() => ({} as WebGLTexture)); lib.chars.set(hero, body); lib.ready = true;
  for (const id of [...propIds.map(id => 'accessory_' + id), 'weapon_signature'])
    lib.attachments.set(id, { ...body, id, aliases: {}, jointAttachment: undefined, equipmentSlots: undefined,
      jointLayer: true, pairable: id === 'accessory_bracer' || id === 'accessory_boot', grip: { x: .5, y: .5 }, worldHeight: .3 });
  const add = (slot: Slot, name: string, dest: EquipSlot = slot === 'relic' ? 'relic1' : slot, extra: Partial<Item> = {}) => {
    const item: Item = { uid: 'item-' + profile.stash.length, slot, name, rarity: 'common', ilvl: 5,
      affixes: [{ id: 'hpMul', v: .04 }], level: 0, rerolls: 0, ...extra };
    profile.stash.push(item); profile.equipped[hero][dest] = item.uid; return item;
  };
  const layers = (options: SpritePoseOptions = {}) => equippedAccessoryLayers(profile, hero, body, lib.attachments, options);
  return { profile, body, lib, add, layers };
}

describe('explicit inventory accessory mapping', () => {
  it.each([
    ['hands', 'Reinforced Work Wraps', 'accessory_bracer', ['hands_left', 'hands_right']],
    ['hands', 'Ropekeeper’s Gloves', 'accessory_bracer', ['hands_left', 'hands_right']],
    ['feet', 'Quiet Road Boots', 'accessory_boot', ['feet_left', 'feet_right']],
    ['feet', 'Foundation Road Boots', 'accessory_boot', ['feet_left', 'feet_right']],
    ['attunement', 'Root Crystal Wrap', 'accessory_pouch', ['waist']],
    ['relic', 'North-Road Token', 'accessory_pendant', ['chest']],
    ['relic', 'Surviving Manuscript', 'accessory_satchel', ['back']],
  ] as const)('maps %s / %s deterministically to %s', (slot, name, id, slots) => {
    const f = fixture(); f.add(slot, name);
    expect(itemAccessoryVisual({ slot, name })).toMatchObject({ id, slots });
    expect(f.layers()).toEqual(slots.map(slot => ({ id, slot, kind: 'accessory' })));
  });

  it('protects head/face art and does not turn a nail mark into gloves', () => {
    for (const name of ['Archivist Cap', 'Courier Mask']) {
      const f = fixture(); f.add('head', name); expect(f.layers()).toEqual([]);
    }
    const f = fixture(); f.add('hands', 'Charcoal Under the Nail', 'hands', { unique: 'charcoal' });
    expect(f.layers()).toEqual([]); expect(runMods(f.profile, 'christian').mods.uniques).toContain('charcoal');
  });

  it('reads only genuinely equipped, compatible owned gear, never stash/pack contents or another hero', () => {
    const f = fixture(), body = f.add('attunement', 'Hilt-Wrap');
    delete f.profile.equipped.christian.attunement; expect(f.layers()).toEqual([]);
    f.profile.equipped.christian.attunement = 'missing'; expect(f.layers()).toEqual([]);
    f.profile.equipped.christian.head = body.uid; expect(f.layers()).toEqual([]);
    delete f.profile.equipped.christian.body; f.profile.equipped.christian.attunement = body.uid; body.owner = 'natalie'; expect(f.layers()).toEqual([]);
    body.owner = 'christian'; body.hero = 'wayward'; expect(f.layers()).toEqual([]);
    body.hero = 'christian'; expect(f.layers()).toHaveLength(1);
    expect(equippedAccessoryLayers(f.profile, 'natalie', f.body, f.lib.attachments)).toEqual([]);
  });

  it('deduplicates relic UIDs/visual slots with stable body-first, relic1-first priority', () => {
    const f = fixture(), a = f.add('relic', 'Pilgrim Token'), b = f.add('relic', 'Carved Name-Stone', 'relic2');
    expect(f.layers()).toEqual([{ id: 'accessory_pendant', slot: 'chest', kind: 'accessory' }]);
    f.profile.equipped.christian.relic2 = a.uid; expect(f.layers()).toHaveLength(1);
    f.profile.equipped.christian.relic2 = b.uid;
    f.add('body', 'Pilgrim Cloak'); expect(f.layers()).toEqual([{ id: 'accessory_pendant', slot: 'chest', kind: 'accessory' }]);
    expect(runMods(f.profile, 'christian').mods.hpMul).toBeCloseTo(1.12);
  });

  it('is pure and updates immediately on equip/unequip, without modifying stats, saves, skins or inventory', () => {
    const f = fixture(), item = f.add('attunement', 'Hilt-Wrap');
    f.profile.heroes.christian.skin = 'christian_worn';
    const before = JSON.stringify(f.profile), mods = runMods(f.profile, 'christian');
    const first = f.layers(), second = f.layers();
    expect(second).toEqual(first); expect(second[0]).not.toBe(first[0]);
    expect(JSON.stringify(f.profile)).toBe(before); expect(runMods(f.profile, 'christian')).toEqual(mods);
    first[0].id = 'changed-output'; expect(f.layers()[0].id).toBe('accessory_pouch');
    delete f.profile.equipped.christian.attunement; expect(f.layers()).toEqual([]);
    f.profile.equipped.christian.attunement = item.uid; expect(f.layers()).toHaveLength(1);
    const random = vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('Visual mapping used RNG'); });
    expect(() => f.layers()).not.toThrow(); random.mockRestore();
  });

  it.each(HERO_IDS)('projects real Campaign shop equipment without sharing the Archive stash for %s', hero => {
    const f = fixture(hero), inventory = new GameplayInventory({ profile: f.profile, hero,
      campaign: { mission: 1, start: 'beginning' }, save: () => {} });
    const story = campaignInventory(f.profile, hero), context = inventory.context(f.profile, hero);
    story.silver = 100;
    for (const good of CAMPAIGN_GOODS) {
      expect(buyCampaignItem(f.profile, hero, good.id, context.point)).toBe(true);
      expect(equipCharacterItem(f.profile, hero, story.items.at(-1)!, undefined, context)).toBe(true);
    }
    expect(f.profile.stash).toEqual([]); expect(f.profile.heroes[hero].silver).toBe(0);
    expect(f.layers()).toEqual([]);
    const before = JSON.stringify(f.profile), mods = runMods(f.profile, hero, context);
    const projected = inventory.visualProfile(f.profile);
    expect(equippedAccessoryLayers(projected, hero, f.body, f.lib.attachments).map(l => l.id))
      .toEqual(['accessory_bracer', 'accessory_bracer', 'accessory_boot', 'accessory_boot']);
    expect(JSON.stringify(f.profile)).toBe(before); expect(runMods(f.profile, hero, context)).toEqual(mods);
  });

  it('projects equipped carried gear while leaving unequipped Archive gear out of the Horde renderer', () => {
    const f = fixture(), carried = f.add('hands', 'Reinforced Work Wraps');
    const archived = f.add('body', 'Warden Leathers'); delete f.profile.equipped.christian.body;
    const inventory = new GameplayInventory({ profile: f.profile, hero: 'christian', runId: 'visual-run', save: () => {} });
    expect(f.profile.stash.map(item => item.uid)).toEqual([archived.uid]);
    expect(f.layers()).toEqual([]);
    const carry = f.profile.inventory.horde.christian!;
    carry.items.push(...Array.from({ length: carry.capacity - carry.items.length }, (_, i) => ({
      ...carried, uid: `unequipped-${i}`,
    })));
    const view = inventory.visualProfile(f.profile)!;
    expect(view.stash.map(item => item.uid)).toEqual([carried.uid]);
    expect(inventory.visualProfile(f.profile)).toBe(view);
    const before = JSON.stringify(f.profile);
    expect(equippedAccessoryLayers(inventory.visualProfile(f.profile), 'christian', f.body, f.lib.attachments)).toHaveLength(2);
    expect(JSON.stringify(f.profile)).toBe(before);
    delete f.profile.equipped.christian.hands;
    expect(equippedAccessoryLayers(inventory.visualProfile(f.profile), 'christian', f.body, f.lib.attachments)).toEqual([]);
  });

  it('does not project Archive gear or future story rewards into Mission One replay', () => {
    const f = fixture(); f.add('body', 'Warden Leathers');
    const inventory = new GameplayInventory({ profile: f.profile, hero: 'christian',
      campaign: { mission: 1, start: 'beginning' }, save: () => {} });
    const story = campaignInventory(f.profile, 'christian');
    story.items.push({ uid: 'future-boots', slot: 'feet', name: 'Foundation Road Boots', rarity: 'common', ilvl: 5,
      affixes: [], level: 0, rerolls: 0, owner: 'christian', campaign: { mission: 3, reward: 'future-boots', essential: false } });
    story.origins['future-boots'] = { mission: 3, scene: 0, beat: 0 }; story.equipped.feet = 'future-boots';
    expect(inventory.visualProfile(f.profile)!.stash).toEqual([]);
    expect(equippedAccessoryLayers(inventory.visualProfile(f.profile), 'christian', f.body, f.lib.attachments)).toEqual([]);
  });
});

describe('authored capability and migration gates', () => {
  it('requires artist-approved individual props and two distinct authored limb anchors', () => {
    const f = fixture(); f.add('feet', 'Road Boots'); f.add('hands', 'Binding Wraps');
    expect(f.layers()).toHaveLength(4);
    f.lib.attachments.get('accessory_boot')!.pairable = false; expect(f.layers()).toHaveLength(2);
    f.lib.attachments.get('accessory_boot')!.pairable = true;
    delete f.body.equipmentSlots!.feet_right; expect(f.layers()).toHaveLength(2);
    f.body.equipmentSlots!.feet_right = { x: .74, y: .5 }; // Same position as feet_left, even if flags differ.
    f.body.equipmentSlots!.feet_left = { x: .74, y: .5, behind: true }; expect(f.layers()).toHaveLength(2);
    f.body.equipmentSlots!.feet_right = Array.from({ length: 8 }, () => ({ x: .74, y: .5 }));
    expect(f.layers()).toHaveLength(2);
    f.body.equipmentSlots!.feet_right[0] = { x: .2, y: .5 }; expect(f.layers()).toHaveLength(4);
  });

  it('does not mistake a lone generic hands/feet slot for a pair', () => {
    const f = fixture(); f.add('feet', 'Road Boots'); f.add('hands', 'Binding Wraps');
    f.body.equipmentSlots = { hands: { x: .5, y: .5 }, feet: { x: .5, y: .9 } };
    expect(f.layers()).toEqual([]);
  });

  it('handles pending assets and missing anchors without a render failure', () => {
    const f = fixture(); f.add('attunement', 'Hilt-Wrap');
    const prop = f.lib.attachments.get('accessory_pouch')!;
    f.lib.attachments.delete('accessory_pouch'); expect(f.layers()).toEqual([]);
    f.lib.attachments.set('accessory_pouch', { ...prop, jointLayer: false }); expect(f.layers()).toEqual([]);
    f.lib.attachments.set('accessory_pouch', prop);
    f.body.equipmentSlots!.waist = [null]; expect(f.layers()).toEqual([]);
    f.body.equipmentSlots!.waist = { x: .7, y: .4 }; f.body.jointAttachment = undefined;
    expect(f.layers()).toHaveLength(1);
    f.body.equipmentSlots = {}; expect(f.layers()).toEqual([]);
    expect(equippedAccessoryLayers(undefined, 'christian', f.body, f.lib.attachments)).toEqual([]);
    expect(equippedAccessoryLayers(f.profile, 'christian', undefined, f.lib.attachments)).toEqual([]);
  });

  it.each([undefined, []])('uses slots alone with default layers %j, without inventing any props', defaults => {
    const f = fixture(); f.body.jointAttachment = undefined; f.body.equipmentLayers = defaults;
    const draw = () => {
      f.lib.begin(0); f.lib.actor(1, 'christian', 'idle', 0, 0, 0, 0, undefined, 0, 1, 0,
        { unarmed: true, layers: f.layers({ unarmed: true }) });
      return f.lib.draws.map(d => d.id);
    };
    expect(f.layers()).toEqual([]); expect(draw()).toEqual(['christian']);
    f.add('body', 'Warden Leathers'); f.add('feet', 'Road Boots'); f.add('hands', 'Binding Wraps');
    expect(f.layers()).toEqual([
      { id: 'accessory_bracer', slot: 'hands_left', kind: 'accessory' },
      { id: 'accessory_bracer', slot: 'hands_right', kind: 'accessory' },
      { id: 'accessory_boot', slot: 'feet_left', kind: 'accessory' },
      { id: 'accessory_boot', slot: 'feet_right', kind: 'accessory' },
    ]);
    expect(draw()).toEqual(['christian', 'accessory_bracer', 'accessory_bracer', 'accessory_boot', 'accessory_boot']);
    f.lib.attachments.get('accessory_boot')!.pairable = false;
    f.lib.attachments.get('accessory_bracer')!.pairable = false;
    expect(f.layers()).toEqual([]);
    expect(draw()).toEqual(['christian']);
  });

  it('resolves per-identity accessory aliases and keeps legacy full-frame weapon paths isolated', () => {
    const f = fixture(); f.add('attunement', 'Hilt-Wrap');
    f.body.attachmentAliases = { accessory_pouch: 'christian_pouch' };
    f.lib.attachments.set('christian_pouch', f.lib.attachments.get('accessory_pouch')!);
    f.lib.attachments.delete('accessory_pouch'); expect(f.layers()).toHaveLength(1);
    f.lib.attachments.set('old_weapon', { ...f.lib.attachments.get('weapon_signature')!, jointLayer: false, fullFrame: true });
    expect(f.layers({ attachment: 'old_weapon' })).toEqual([]);
    expect(f.layers({ attachment: 'old_weapon', unarmed: true })).toHaveLength(1);
  });

  it('keeps accessories visible with unarmed stories, skin identities and manifest signature/default layers', () => {
    const f = fixture(); f.add('body', 'Warden Leathers'); f.add('feet', 'Road Boots');
    f.body.anims.set('talk', f.body.anims.get('idle')!);
    f.body.equipmentLayers = [{ id: 'accessory_pouch', kind: 'accessory', slot: 'waist' }];
    const skinned = { ...f.body, id: 'christian@cloth' }; f.lib.chars.set(skinned.id, skinned);
    const layers = equippedAccessoryLayers(f.profile, 'christian', skinned, f.lib.attachments, { unarmed: true });
    f.lib.begin(0); f.lib.actor(1, 'christian', 'talk', 0, 0, 0, 0, undefined, 0, 1, 0,
      { layers, unarmed: true, skin: 'cloth', recolor: () => {} });
    expect(f.lib.draws.map(d => d.id)).toEqual(['christian@cloth', 'accessory_pouch', 'accessory_boot', 'accessory_boot']);
    const calls: Parameters<SpriteSink['sprite']>[] = [];
    f.lib.emit({ sprite: (...args) => { calls.push(args); } }, 0, [0, 2, -10]);
    expect(calls).toHaveLength(4); expect(calls[2][1]).not.toBe(calls[3][1]);
    expect(f.lib.draws[0].anim).toBe('talk');
  });

  it('does not restart displacement gait or catch up frozen motion when inventory layers change', () => {
    const f = fixture(); f.body.strideLength = 4;
    f.body.anims.set('run', { ...f.body.anims.get('idle')!, frames: 6, w: 96 });
    const draw = (time: number, z: number, freeze = false) => {
      f.lib.begin(time); f.lib.actor(1, 'christian', 'run', 0, 0, 0, z, undefined, 0, 1, 0, { layers: f.layers(), freeze });
    };
    draw(0, 0); draw(.1, 1); expect(f.lib.draws[0].frame).toBe(1);
    f.add('feet', 'Road Boots'); f.add('body', 'Warden Leathers');
    draw(.2, 2); expect(f.lib.draws[0].frame).toBe(3); expect(f.lib.draws).toHaveLength(4);
    delete f.profile.equipped.christian.body;
    draw(.3, 3, true); expect(f.lib.draws[0].frame).toBe(3);
    draw(.4, 4); expect(f.lib.draws[0].frame).toBe(4); expect(f.lib.draws).toHaveLength(4);
    expect(f.lib.draws[0].anim).toBe('run');
  });

  it('loads the explicit pairable declaration and rejects non-boolean metadata', async () => {
    const c: ManifestChar = { frameWidth: 8, frameHeight: 8, animations: { idle: { image: 'a.png', frames: 1, directions: 8 } } };
    vi.stubGlobal('Image', class { width = 8; height = 64; src = ''; async decode() {} });
    const load = async (pairable: unknown) => {
      vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ characters: { christian: c }, attachments: { accessory_boot: { ...c, jointLayer: true, pairable } } }) }));
      const lib = new SpriteLibrary(() => ({} as WebGLTexture)); await lib.load(); return lib;
    };
    const lib = await load(true); expect(lib.attachments.get('accessory_boot')!.pairable).toBe(true); lib.dispose();
    await expect(load('yes')).rejects.toThrow('invalid pairable equipment metadata');
  });
});

describe('companion equipment profile ownership', () => {
  it('uses primary gear for AI and the actual joined profile for P2', () => {
    const primary = newProfile(1), partner = newProfile(2), registered = new Map([[partner.profileId, partner]]);
    expect(companionEquipmentProfile(primary, { human: false }, registered, partner)).toBe(primary);
    expect(companionEquipmentProfile(primary, { human: true }, registered, partner)).toBe(partner);
    expect(companionEquipmentProfile(primary, { human: true }, registered)).toBeUndefined();
  });
  it('retains disconnected P2 ownership and never substitutes another profile for an unknown token', () => {
    const primary = newProfile(1), original = newProfile(2), replacement = newProfile(3);
    const registered = new Map([[original.profileId, original]]), companion = { human: false, rewardProfile: original.profileId };
    expect(companionEquipmentProfile(primary, companion, registered, replacement)).toBe(original);
    expect(companionEquipmentProfile(primary, companion, new Map(), replacement)).toBeUndefined();
    expect(companionEquipmentProfile(primary, companion, new Map(), original)).toBe(original);
  });
});
