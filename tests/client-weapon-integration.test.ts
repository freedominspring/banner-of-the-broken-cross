import { describe, expect, it, vi } from 'vitest';
import { Sim } from '../src/game/sim';
import { CampaignSim } from '../src/game/campaign-sim';
import { emptyCommand } from '../src/game/types';
import { giveWeapon, purchaseWeapon } from '../src/game/player';
import { stepInteract, HOLD_TIME } from '../src/game/interact';
import { applyCompanionLoadout, joinCoopCompanion, removeCompanion, stepCompanions, compTf } from '../src/game/companions';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { newProfile, importProfile, exportProfile } from '../src/game/meta/save';
import { createWeaponItem } from '../src/game/meta/carried-weapons';
import { beginHordeRun, hordeCarryItems, depositHordeItem, equipCharacterItem, equipCharacterWeapon, withdrawArchiveItem } from '../src/game/meta/character-inventory';
import { runMods } from '../src/game/meta/loadout';
import type { Item } from '../src/game/meta/loot';
import { WEAPONS } from '../src/game/data/weapons';
import { HEROES } from '../src/game/data/heroes';
import { playerModelMotion } from '../src/game/render/model-motion';
import { stepRanged } from '../src/game/guns';
import { FIRST_PERSON_EYE_HEIGHT } from '../src/game/render/camera';

const gear = (uid: string): Item => ({ uid, name: uid, owner: 'christian', slot: 'hands', rarity: 'common', ilvl: 1, level: 0, rerolls: 0, affixes: [] });
function game(profile = newProfile(), save = (_p: typeof profile) => {}) {
  const inventory = new GameplayInventory({ profile, hero: 'christian', save });
  const sim = new Sim({ hero: 'christian', ...inventory.options(), seed: 73, startValor: 100000 });
  inventory.bind(sim); return { profile, inventory, sim };
}
function withdrawAndEquip(inventory: GameplayInventory, profile: ReturnType<typeof newProfile>, hero: 'christian' | 'natalie', uid: string, slot: 0 | 1) {
  expect(inventory.transferBankItem(profile, hero, uid, 'withdraw', inventory.runId).ok).toBe(true);
  expect(inventory.equipWeapon(profile, hero, uid, slot)).toBe(true);
}
const gunId = 'service_pistol';
function rack(sim: Sim, kind: 'rack' | 'catalogue' = 'rack') {
  sim.interactables = [{ id: kind === 'catalogue' ? sim.catalogue.desk : 'qa-rack', kind,
    x: sim.playerTf.x, z: sim.playerTf.z, radius: 3, zone: 'bw', ref: gunId }];
  sim.zoneOpen = () => true;
}

describe('Archive-prepared carry', () => {
  it('clears old weapon references from attunement without changing the selected hand', () => {
    const p = newProfile(), staff = createWeaponItem('pilgrim_staff', 'christian', { uid: 'staff' })!;
    staff.weapon!.heldSlot = 1; p.stash.push(staff); p.equipped.christian.attunement = staff.uid;
    beginHordeRun(p, 'christian', { withdraw: [staff.uid] });
    const restored = importProfile(exportProfile(p))!;
    expect(restored.equipped.christian.attunement).toBeUndefined();
    expect(hordeCarryItems(restored, 'christian')).toEqual([staff]);
  });
  it('applies prepared bonuses in previews and restores the staff to its held slot at spawn', () => {
    const p = newProfile(), staff = createWeaponItem('pilgrim_staff', 'christian', { uid: 'staff' })!;
    const token: Item = { ...gear('token'), slot: 'attunement', affixes: [{ id: 'dmgMul', v: .10 }] };
    p.stash.push(staff, token);
    beginHordeRun(p, 'christian', { withdraw: ['staff', 'token'] });
    expect(equipCharacterItem(p, 'christian', token)).toBe(true);
    expect(equipCharacterItem(p, 'christian', staff)).toBe(false);
    expect(equipCharacterWeapon(p, 'christian', 'staff', 1)).toBe(true);
    expect(p.equipped.christian.attunement).toBe('token');
    expect(runMods(p, 'christian').mods.dmgMul).toBeCloseTo(1.10);
    const { sim } = game(importProfile(exportProfile(p))!);
    expect(sim.player.spoils[1]?.inventoryUid).toBe('staff');
  });
  it('adopts a guest’s prepared bag under the host run ID exactly once and banks any firearms', () => {
    const guest = newProfile(), { inventory } = game();
    guest.stash.push({ ...gear('wraps'), owner: 'natalie' }, createWeaponItem('service_pistol', 'natalie', { uid: 'pistol' })!);
    beginHordeRun(guest, 'natalie', { runId: 'prepared', withdraw: ['wraps', 'pistol'] });
    inventory.registerPlayer(guest, 'natalie'); inventory.registerPlayer(guest, 'natalie');
    expect(guest.inventory.horde.natalie).toMatchObject({ runId: inventory.runId, started: true });
    expect(hordeCarryItems(guest, 'natalie').map(it => it.uid)).toEqual(['wraps']);
    expect(guest.stash.map(it => it.uid)).toEqual(['pistol']);
    expect(guest.inventory.receipts).toEqual({});
  });
});

describe('controller drawing a stowed firearm', () => {
  it('draws and fires a single RT tap from the actor eye even without a new camera sample', () => {
    const { sim } = game(), p = sim.player;
    expect(giveWeapon(sim, p, gunId)).toBe(true);
    p.mode = 'melee'; p.swapT = 0;
    const g = p.spoils[p.gunSlot]!.gun!, before = g.mag, t = sim.playerTf;
    sim.drain();
    stepRanged(sim, p, .016, { ...emptyCommand(), device: 'pad', firePress: true,
      eyeX: t.x + .3, eyeY: t.y + FIRST_PERSON_EYE_HEIGHT, eyeZ: t.z });
    expect(p.mode).toBe('gun'); expect(g.mag).toBe(before - 1);
    const [shot] = sim.drain().filter(event => event.t === 'shot');
    expect(shot).toMatchObject({ ox: t.x, oy: t.y + FIRST_PERSON_EYE_HEIGHT, oz: t.z });
    expect(shot.muzzle).toEqual([t.x - .35, t.y + 1.45, t.z + .5]);
    sim.time += .5; stepRanged(sim, p, .5, { ...emptyCommand(), device: 'pad', fireHeld: true });
    expect(g.mag).toBe(before - 1);
    expect(sim.drain().some(event => event.t === 'shot')).toBe(false);
  });

  it('draws with LT alone and leaves reserve unchanged while a radial owns input', () => {
    const { sim } = game(), p = sim.player;
    expect(giveWeapon(sim, p, gunId)).toBe(true);
    p.mode = 'melee'; p.swapT = 0;
    const g = p.spoils[p.gunSlot]!.gun!, { mag, reserve } = g;
    stepRanged(sim, p, .016, { ...emptyCommand(), device: 'pad', aim: true, weaponRadial: true });
    expect(p.mode).toBe('melee');
    stepRanged(sim, p, .016, { ...emptyCommand(), device: 'pad', aim: true });
    expect(p.mode).toBe('gun'); expect(p.aiming).toBe(true);
    expect(g).toMatchObject({ mag, reserve });
  });
});

describe('live Horde Archive Bank transfers', () => {
  it('rejects full withdrawals before snapshotting weapons or changing bank, carry, equipment or purses', () => {
    const save = vi.fn(), { profile, inventory, sim } = game(newProfile(), save);
    giveWeapon(sim, sim.player, gunId);
    sim.pack.push(...Array.from({ length: sim.packMax - sim.pack.length }, (_, i) => gear(`full-${i + 1}`)));
    const bank = gear('bank'); delete bank.owner; profile.stash.push(bank);
    sim.player.spoils[0]!.gun!.mag = 0; sim.player.spoils[0]!.durability = 18;
    save.mockClear(); const before = structuredClone(profile), runtime = structuredClone(sim.player.spoils);
    expect(inventory.transferBankItem(profile, 'christian', bank.uid, 'withdraw', inventory.runId)).toEqual({ ok: false, reason: 'full' });
    expect(profile).toEqual(before); expect(sim.player.spoils).toEqual(runtime); expect(save).not.toHaveBeenCalled();
  });
  it.each(['missing-id', 'wrong-id', 'ended', 'replacement', 'profile-copy', 'carry-array'] as const)('rejects %s callbacks without adopting or changing another run', state => {
    const save = vi.fn(), { profile, inventory, sim } = game(newProfile(), save);
    giveWeapon(sim, sim.player, gunId); const weapon = sim.pack[0]; profile.stash.push(gear('bank'));
    if (state === 'ended') sim.finish('abandoned');
    if (state === 'replacement') beginHordeRun(profile, 'christian', { runId: 'next', withdraw: [], started: true });
    if (state === 'carry-array') profile.inventory.horde.christian!.items = [...sim.pack];
    const target = state === 'profile-copy' ? structuredClone(profile) : profile;
    const runId = state === 'missing-id' ? undefined : state === 'wrong-id' ? 'wrong' : inventory.runId;
    save.mockClear(); const before = structuredClone(target), original = structuredClone(profile), runtime = structuredClone(sim.player.spoils);
    expect(inventory.transferBankItem(target, 'christian', 'bank', 'withdraw', runId)).toEqual({ ok: false, reason: 'no-run' });
    expect(inventory.transferBankItem(target, 'christian', weapon.uid, 'deposit', runId)).toEqual({ ok: false, reason: 'no-run' });
    if (state !== 'wrong-id' && state !== 'missing-id') {
      expect(inventory.equipWeapon(target, 'christian', weapon.uid, 1)).toBe(false);
      expect(inventory.unequipWeapon(target, 'christian', weapon.uid)).toBe(false);
    }
    expect(target).toEqual(before); expect(profile).toEqual(original); expect(sim.player.spoils).toEqual(runtime); expect(save).not.toHaveBeenCalled();
    if (state === 'replacement') { inventory.syncWeapons(); inventory.refreshWeaponSelection(profile); expect(sim.player.spoils).toEqual([null, null]); expect(profile).toEqual(original); }
  });
  it('preserves both heroes’ surviving selected modes and full firearm state on unrelated gear transfers', () => {
    const profile = newProfile(), gunA = createWeaponItem('magisterium_carbine', 'christian')!, gunB = createWeaponItem('checkpoint_shotgun', 'christian')!;
    gunA.weapon!.heldSlot = 0; gunB.weapon!.heldSlot = 1; profile.stash.push(gunA, gunB);
    const { inventory, sim } = game(profile), p2Gun = createWeaponItem(gunId, 'natalie')!, p2Melee = createWeaponItem('orc_cleaver', 'natalie')!;
    p2Gun.weapon!.heldSlot = 0; p2Melee.weapon!.heldSlot = 1; profile.stash.push(p2Gun, p2Melee);
    inventory.registerPlayer(profile, 'natalie'); const c = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    applyCompanionLoadout(sim, c, profile); inventory.bindWeaponPlayer(profile, c.nativeCaster!);
    expect(sim.player.spoils).toEqual([null, null]);
    expect(c.nativeCaster!.spoils[0]).toBeNull();
    withdrawAndEquip(inventory, profile, 'christian', gunA.uid, 0);
    withdrawAndEquip(inventory, profile, 'christian', gunB.uid, 1);
    withdrawAndEquip(inventory, profile, 'natalie', p2Gun.uid, 0);
    sim.player.mode = 'gun'; sim.player.gunSlot = 0; sim.player.lastRanged = 'gun';
    c.nativeCaster!.mode = 'magic'; c.nativeCaster!.lastRanged = 'magic';
    Object.assign(sim.player.spoils[0]!.gun!, { mag: 1, reserve: 2, heat: .2, reloadT: .7, reloadDur: 1, shotIndex: 9, burstLeft: 2 }); sim.player.spoils[0]!.durability = 24;
    Object.assign(c.nativeCaster!.spoils[0]!.gun!, { mag: 0, reserve: 3, reloadT: .3, reloadDur: 1 });
    const p1 = structuredClone(sim.player.spoils), p2 = structuredClone(c.nativeCaster!.spoils);
    profile.stash.push(gear('gloves'));
    expect(inventory.transferBankItem(profile, 'christian', 'gloves', 'withdraw', inventory.runId).ok).toBe(true);
    inventory.refreshWeaponSelection(profile);
    expect(sim.player).toMatchObject({ mode: 'gun', gunSlot: 0, lastRanged: 'gun', spoils: p1 });
    expect(c.nativeCaster).toMatchObject({ mode: 'magic', meleeSlot: 1, gunSlot: 0, lastRanged: 'magic', spoils: p2 });
    expect(inventory.transferBankItem(profile, 'christian', 'gloves', 'deposit', inventory.runId).ok).toBe(true);
    expect(sim.player).toMatchObject({ mode: 'gun', gunSlot: 0, spoils: p1 }); expect(c.nativeCaster).toMatchObject({ mode: 'magic', spoils: p2 });
  });
  it.each(['withdraw', 'deposit'] as const)('rolls a failed-save %s back, including ownership, equipment, weapon state and live selection', direction => {
    let fail = false; const { profile, inventory, sim } = game(newProfile(), () => { if (fail) throw Error('disk'); });
    giveWeapon(sim, sim.player, gunId); const weapon = sim.pack[0];
    profile.equipped.christian.attunement = weapon.uid;
    const neutral = gear('neutral'); delete neutral.owner; profile.stash.push(neutral); profile.equipped.natalie.hands = neutral.uid;
    sim.player.spoils[0]!.gun!.mag = 0; sim.player.spoils[0]!.durability = 19; sim.player.mode = 'magic'; sim.player.lastRanged = 'magic';
    const before = structuredClone(profile), spoils = sim.player.spoils, runtime = structuredClone(spoils); fail = true;
    expect(() => inventory.transferBankItem(profile, 'christian', direction === 'withdraw' ? neutral.uid : weapon.uid, direction, inventory.runId)).toThrow('disk');
    expect(profile).toEqual(before); expect(sim.player.spoils).toBe(spoils); expect(sim.player.spoils).toEqual(runtime);
    expect(sim.player).toMatchObject({ mode: 'magic', lastRanged: 'magic' }); expect(sim.pack).toBe(profile.inventory.horde.christian!.items);
    fail = false; expect(inventory.transferBankItem(profile, 'christian', direction === 'withdraw' ? neutral.uid : weapon.uid, direction, inventory.runId).ok).toBe(true);
  });
  it('rejects a live transfer before the simulation is bound', () => {
    const profile = newProfile(); profile.stash.push(gear('bank'));
    const inventory = new GameplayInventory({ profile, hero: 'christian', save: () => {} }), before = structuredClone(profile);
    expect(inventory.transferBankItem(profile, 'christian', 'bank', 'withdraw', inventory.runId)).toEqual({ ok: false, reason: 'no-run' }); expect(profile).toEqual(before);
  });
  it('keeps exact P2 profiles and firearm state through deposit, withdrawal and replacement of its slot', () => {
    const { profile, inventory, sim } = game(), partner = newProfile(2), replacement = newProfile(3);
    const gun = createWeaponItem(gunId, 'natalie', { uid: 'same-local-uid' })!;
    gun.weapon!.heldSlot = 0; partner.stash.push(gun, { ...gear('partner-gear'), owner: 'natalie' });
    const replacementGun = createWeaponItem(gunId, 'natalie', { uid: gun.uid })!; replacement.stash.push(replacementGun);
    inventory.registerPlayer(partner, 'natalie'); const c = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    applyCompanionLoadout(sim, c, partner); inventory.bindWeaponPlayer(partner, c.nativeCaster!);
    expect(c.nativeCaster!.spoils[0]).toBeNull();
    withdrawAndEquip(inventory, partner, 'natalie', gun.uid, 0);
    Object.assign(c.nativeCaster!.spoils[0]!.gun!, { mag: 0, reserve: 1, reloadT: .6, reloadDur: 1 }); c.nativeCaster!.spoils[0]!.durability = 29;
    const host = structuredClone(profile), other = structuredClone(replacement);
    expect(inventory.transferBankItem(partner, 'natalie', gun.uid, 'deposit', inventory.runId).ok).toBe(true);
    expect(partner.stash.find(it => it.uid === gun.uid)).toBe(gun); expect(gun.weapon).toMatchObject({ durability: 29, gun: { mag: 0, reserve: 1, reloadT: .6 } });
    expect(c.nativeCaster!.spoils).toEqual([null, null]); expect(profile).toEqual(host); expect(replacement).toEqual(other);
    expect(inventory.transferBankItem(partner, 'natalie', gun.uid, 'withdraw', inventory.runId).ok).toBe(true);
    expect(inventory.equipWeapon(partner, 'natalie', gun.uid, 1)).toBe(true);
    expect(c.nativeCaster!.spoils[1]!.gun).toMatchObject({ mag: 0, reserve: 1, reloadT: .6 });
    removeCompanion(sim, c.slot); sim.world.flush(); inventory.registerPlayer(replacement, 'natalie');
    const next = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!; applyCompanionLoadout(sim, next, replacement); inventory.bindWeaponPlayer(replacement, next.nativeCaster!);
    const retained = structuredClone(partner);
    expect(inventory.transferBankItem(replacement, 'natalie', gun.uid, 'withdraw', inventory.runId).ok).toBe(true);
    expect(hordeCarryItems(replacement, 'natalie')[0]).toBe(replacementGun); expect(partner).toEqual(retained); expect(profile).toEqual(host);
    sim.finish('dead');
    expect(partner.stash.find(it => it.uid === gun.uid)!.weapon!.gun).toMatchObject({ mag: 0, reserve: 1 });
    expect(replacement.stash.find(it => it.uid === gun.uid)!.weapon!.durability).toBe(100);
    expect(partner.stash.filter(it => it.uid === gun.uid)).toHaveLength(1); expect(replacement.stash.filter(it => it.uid === gun.uid)).toHaveLength(1);
  });
  it('separates two heroes on the same profile and refuses foreign/campaign deposits', () => {
    const { profile, inventory } = game(); inventory.registerPlayer(profile, 'natalie');
    profile.stash.push(gear('host'), { ...gear('partner'), owner: 'natalie' });
    expect(inventory.transferBankItem(profile, 'natalie', 'host', 'withdraw', inventory.runId)).toEqual({ ok: false, reason: 'wrong-owner' });
    expect(inventory.transferBankItem(profile, 'natalie', 'partner', 'withdraw', inventory.runId).ok).toBe(true);
    expect(hordeCarryItems(profile, 'christian')).toEqual([]); expect(hordeCarryItems(profile, 'natalie').map(it => it.uid)).toEqual(['partner']);
    const foreign = { ...gear('foreign'), owner: 'christian' as const }, story = { ...gear('story'), owner: 'natalie' as const, campaign: { mission: 1, reward: 'story', essential: true } };
    hordeCarryItems(profile, 'natalie').push(foreign, story); const before = structuredClone(profile);
    for (const transfer of [depositHordeItem, (p: typeof profile, hero: 'natalie', uid: string, runId?: string) => inventory.transferBankItem(p, hero, uid, 'deposit', runId)]) {
      expect(transfer(profile, 'natalie', 'foreign', inventory.runId)).toEqual({ ok: false, reason: 'wrong-owner' });
      expect(transfer(profile, 'natalie', 'story', inventory.runId)).toEqual({ ok: false, reason: 'campaign-item' });
    }
    expect(profile).toEqual(before);
  });
  it('refuses receipt-ended carries in both transfer primitives', () => {
    const p = newProfile(); p.stash.push(gear('bank')); const session = beginHordeRun(p, 'christian', { withdraw: [] }); session.items.push(gear('carry'));
    p.inventory.receipts[`christian:${session.runId}`] = { hero: 'christian', items: [] }; const before = structuredClone(p);
    expect(withdrawArchiveItem(p, 'christian', 'bank', session.runId)).toEqual({ ok: false, reason: 'no-run' });
    expect(depositHordeItem(p, 'christian', 'carry', session.runId)).toEqual({ ok: false, reason: 'no-run' }); expect(p).toEqual(before);
  });
  it.each(['training', 'campaign'] as const)('keeps %s gear and profiles untouched by bank callbacks', mode => {
    const profile = newProfile(); profile.stash.push(gear('bank'));
    const inventory = new GameplayInventory({ profile, hero: 'christian', training: mode === 'training', campaign: mode === 'campaign' ? { mission: 1 } : undefined, save: () => {} });
    const before = structuredClone(profile), detached = structuredClone(inventory.profile);
    for (const direction of ['withdraw', 'deposit'] as const) expect(inventory.transferBankItem(profile, 'christian', 'bank', direction, inventory.runId)).toEqual({ ok: false, reason: mode === 'training' ? 'training' : 'campaign-item' });
    expect(profile).toEqual(before); expect(inventory.profile).toEqual(detached);
  });
});

describe('production weapon carry, selection and transactions', () => {
  it('spawns with the blade, then restores the withdrawn gun without refilling it', () => {
    const p = newProfile(), one = createWeaponItem(gunId, 'christian')!, two = createWeaponItem('orc_cleaver', 'christian')!;
    one.weapon!.heldSlot = 0; one.weapon!.tier = 2; one.weapon!.durability = 41;
    Object.assign(one.weapon!.gun!, { mag: 0, reserve: 3, reloadT: .5, reloadDur: 1, reloadEmpty: true, magIn: false });
    two.weapon!.heldSlot = 1; p.stash.push(one, two); p.equipped.christian.attunement = two.uid;
    const { sim, inventory } = game(p);
    expect(sim.player.spoils.map(s => s?.inventoryUid)).toEqual([undefined, two.uid]);
    expect(p.stash.find(item => item.uid === one.uid)).toBe(one);
    withdrawAndEquip(inventory, p, 'christian', one.uid, 0);
    expect(sim.pack).toHaveLength(2); expect(sim.player.spoils.map(s => s?.inventoryUid)).toEqual([one.uid, two.uid]);
    expect(sim.player.spoils[0]).toMatchObject({ tier: 2, durability: 41, gun: { mag: 0, reserve: 3, reloadT: .5 } });
    expect(inventory.unequipWeapon(p, 'christian', one.uid)).toBe(true);
    expect(inventory.equipWeapon(p, 'christian', one.uid, 0)).toBe(true);
    expect(sim.player.spoils[0]!.gun!.mag).toBe(0); expect(sim.player.spoils[0]!.gun!.reserve).toBe(3);
    sim.finish('dead'); const loaded = importProfile(exportProfile(p))!, next = game(loaded);
    expect(next.sim.player.spoils[0]).toBeNull();
    expect(loaded.stash.find(item => item.uid === one.uid)).toBeDefined();
    withdrawAndEquip(next.inventory, loaded, 'christian', one.uid, 0);
    expect(next.sim.pack).toHaveLength(2); expect(next.sim.player.spoils[0]!.gun!.mag).toBe(0);
    expect(next.sim.player.spoils[0]!.gun!.reserve).toBe(3); expect(next.sim.player.spoils[0]!.durability).toBe(41);
    expect(new Set(next.sim.pack.map(i => i.uid)).size).toBe(2);
  });
  it('replacement unequips but retains the old physical weapon in counted carry', () => {
    const { profile, inventory, sim } = game();
    expect(giveWeapon(sim, sim.player, gunId)).toBe(true); const first = sim.pack[0];
    sim.player.spoils[0]!.gun!.mag = 0; sim.player.spoils[0]!.gun!.reserve = 2;
    expect(giveWeapon(sim, sim.player, 'orc_cleaver')).toBe(true);
    expect(giveWeapon(sim, sim.player, 'bell_lance')).toBe(true);
    expect(sim.pack).toHaveLength(3); expect(sim.player.spoils.filter(Boolean)).toHaveLength(2);
    const old = sim.pack.find(i => i.weapon?.id === 'orc_cleaver')!; expect(old.weapon!.heldSlot).toBeUndefined();
    expect(inventory.equipWeapon(profile, 'christian', first.uid, 1)).toBe(true);
    expect(sim.pack).toHaveLength(3); expect(sim.player.spoils[1]!.gun!.reserve).toBe(2);
    expect(sim.player.spoils[1]!.gun!.mag).toBe(0);
  });
  it('full carry refuses paid rack, catalogue order and ground delivery without spending or consuming stock', () => {
    const { profile, sim } = game(); sim.pack.push(...Array.from({ length: sim.packMax }, (_, i) => gear(`full-${i}`)));
    const valor = sim.valor; rack(sim); stepInteract(sim, HOLD_TIME + .1, { ...emptyCommand(), interactHeld: true });
    expect(sim.valor).toBe(valor); expect(sim.player.spoils).toEqual([null, null]);
    rack(sim, 'catalogue'); sim.player.interactTarget = null;
    stepInteract(sim, HOLD_TIME + .1, { ...emptyCommand(), interactHeld: true });
    expect(sim.valor).toBe(valor); expect(sim.catalogue.state).toBe('idle'); expect(sim.catalogue.uses).toBe(0);
    sim.spawnPickup('weapon', sim.playerTf.x, sim.playerTf.z, 0, gunId);
    sim.stepPickups(.1); expect(sim.pack).toHaveLength(sim.packMax); expect(sim.world.query('pickup')).toHaveLength(1);
    expect(depositHordeItem(profile, 'christian', 'full-0').ok).toBe(true);
    sim.stepPickups(.1); sim.world.flush(); expect(sim.pack).toHaveLength(sim.packMax); expect(sim.world.query('pickup')).toHaveLength(0);
    expect(sim.pack.filter(i => i.weapon?.id === gunId)).toHaveLength(1);
  });
  it('a rejected prepaid catalogue delivery refunds once and charges its retained offer only on successful retry', () => {
    const { profile, sim } = game(); rack(sim, 'catalogue');
    sim.catalogue.state = 'ready'; sim.catalogue.weapon = gunId; sim.catalogue.t = 9; sim.catalogue.paid = 950; sim.valor -= 950;
    sim.pack.push(...Array.from({ length: sim.packMax }, (_, i) => gear(`catalogue-${i}`))); const refunded = sim.valor + 950;
    stepInteract(sim, .1, { ...emptyCommand(), interactPress: true });
    expect(sim.valor).toBe(refunded); expect(sim.catalogue.state).toBe('ready'); expect(sim.catalogue.paid).toBe(0);
    stepInteract(sim, .1, { ...emptyCommand(), interactPress: true }); expect(sim.valor).toBe(refunded);
    depositHordeItem(profile, 'christian', 'catalogue-0');
    stepInteract(sim, .1, { ...emptyCommand(), interactPress: true });
    expect(sim.valor).toBe(refunded - 950); expect(sim.catalogue.state).toBe('idle'); expect(sim.pack.filter(i => !!i.weapon)).toHaveLength(1);
  });
  it('save failure rolls back insertion, held slots and equipment before purchaseWeapon refunds Valor', () => {
    let fail = false; const { profile, sim } = game(newProfile(), () => { if (fail) throw Error('disk'); });
    expect(giveWeapon(sim, sim.player, 'orc_cleaver')).toBe(true);
    const before = JSON.stringify(profile), spoilers = sim.player.spoils.map(s => s?.inventoryUid), valor = sim.valor;
    fail = true; expect(() => purchaseWeapon(sim, sim.player, gunId)).toThrow('disk');
    expect(JSON.stringify(profile)).toBe(before); expect(sim.valor).toBe(valor); expect(sim.player.spoils.map(s => s?.inventoryUid)).toEqual(spoilers);
  });
  it('deposited weapons no longer auto-withdraw or appear in runtime, and invalid metadata is stripped without losing its item UID', () => {
    const p = newProfile(), weapon = createWeaponItem(gunId, 'christian')!;
    p.stash.push(weapon); beginHordeRun(p, 'christian', { withdraw: [weapon.uid] });
    equipCharacterWeapon(p, 'christian', weapon.uid, 0, { mode: 'horde' }); depositHordeItem(p, 'christian', weapon.uid);
    const { sim } = game(p); expect(sim.pack).toEqual([]); expect(sim.player.spoils).toEqual([null, null]);
    weapon.weapon = { ...weapon.weapon!, id: 'made-up' }; const loaded = importProfile(exportProfile(p))!;
    expect(loaded.stash[0].uid).toBe(weapon.uid); expect(loaded.stash[0].weapon).toBeUndefined();
  });
  it('retains departed P2 weapon ownership and ammunition through slot reuse and death', () => {
    const { profile, inventory, sim } = game(), partner = newProfile(2), replacement = newProfile(3);
    inventory.registerPlayer(partner, 'natalie'); const c = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    c.rewardProfile = partner.profileId; applyCompanionLoadout(sim, c, partner); inventory.bindWeaponPlayer(partner, c.nativeCaster!);
    expect(giveWeapon(sim, c.nativeCaster!, gunId)).toBe(true); const uid = hordeCarryItems(partner, 'natalie')[0].uid;
    c.nativeCaster!.spoils[0]!.gun!.mag = 0; c.nativeCaster!.spoils[0]!.gun!.reserve = 1;
    removeCompanion(sim, c.slot); sim.world.flush(); inventory.registerPlayer(replacement, 'natalie');
    const next = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!; next.rewardProfile = replacement.profileId;
    applyCompanionLoadout(sim, next, replacement); inventory.bindWeaponPlayer(replacement, next.nativeCaster!);
    sim.finish('dead'); expect(partner.stash.find(i => i.uid === uid)!.weapon!.gun).toMatchObject({ mag: 0, reserve: 1 });
    expect(replacement.stash).toEqual([]); expect(profile.stash).toEqual([]); expect(partner.stash.filter(i => i.uid === uid)).toHaveLength(1);
  });
  it('P2 fires and reloads its selected actual gun using its own body/camera, not P1 spells or ammunition', () => {
    const { inventory, sim } = game(), partner = newProfile(2), gun = createWeaponItem(gunId, 'natalie')!;
    gun.weapon!.heldSlot = 0; Object.assign(gun.weapon!.gun!, { mag: 2, reserve: 3 }); partner.stash.push(gun);
    inventory.registerPlayer(partner, 'natalie');
    const c = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    applyCompanionLoadout(sim, c, partner); inventory.bindWeaponPlayer(partner, c.nativeCaster!);
    withdrawAndEquip(inventory, partner, 'natalie', gun.uid, 0);
    const caster = c.nativeCaster!, radiance = caster.radiance, p1Spoils = [...sim.player.spoils];
    caster.mode = 'melee'; caster.swapT = 0;
    const t = compTf(sim, c); sim.drain();
    stepCompanions(sim, .01, emptyCommand(), { ...emptyCommand(), device: 'pad', firePress: true, fireHeld: true, camYaw: 0, eyeX: t.x, eyeY: t.y + 1.4, eyeZ: t.z - 2 });
    expect(caster.mode).toBe('gun'); expect(sim.player.mode).toBe('melee');
    expect(caster.spoils[0]!.gun!.mag).toBe(1); expect(caster.radiance).toBeGreaterThanOrEqual(radiance);
    expect(sim.player.spoils).toEqual(p1Spoils);
    const events = sim.drain(); expect(events.some(e => e.t === 'shot' && e.gun === gunId)).toBe(true);
    expect(events.some(e => e.t === 'cast')).toBe(false);
    expect(playerModelMotion(caster, false).options.attachment).toBe('weapon_pistol');
    stepCompanions(sim, .01, emptyCommand(), { ...emptyCommand(), device: 'pad', reload: true });
    expect(caster.spoils[0]!.gun!.reloadT).toBeGreaterThan(0);
    for (let i = 0; i < 240; i++) stepCompanions(sim, 1 / 60, emptyCommand(), { ...emptyCommand(), device: 'pad' });
    expect(caster.spoils[0]!.gun).toMatchObject({ mag: 4, reserve: 0 });
    sim.finish('dead'); expect(partner.stash.find(i => i.uid === gun.uid)!.weapon!.gun).toMatchObject({ mag: 4, reserve: 0 });
  });
  it('P2 selected melee uses actual weapon tier/reach/speed, and rejoining cannot revive stale ammo state', () => {
    const { inventory, sim } = game(), partner = newProfile(2), blade = createWeaponItem('orc_cleaver', 'natalie', { tier: 2 })!;
    blade.weapon!.heldSlot = 0; partner.stash.push(blade); inventory.registerPlayer(partner, 'natalie');
    const c = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    applyCompanionLoadout(sim, c, partner); inventory.bindWeaponPlayer(partner, c.nativeCaster!);
    stepCompanions(sim, .01, emptyCommand(), { ...emptyCommand(), light: true });
    expect(c.swingMotion!.damage).toBeCloseTo(WEAPONS.orc_cleaver.dmg * 3 * HEROES.natalie.lights[0].dmg);
    expect(c.swingMotion!.atk.range).toBeCloseTo(HEROES.natalie.lights[0].range * WEAPONS.orc_cleaver.reach);
    expect(c.swingMotion!.startup).toBeCloseTo(HEROES.natalie.lights[0].startup / WEAPONS.orc_cleaver.speed);
    expect(giveWeapon(sim, c.nativeCaster!, gunId)).toBe(true); const gun = hordeCarryItems(partner, 'natalie').find(i => i.weapon?.id === gunId)!;
    c.nativeCaster!.spoils[1]!.gun!.mag = 0; c.nativeCaster!.spoils[1]!.gun!.reserve = 1;
    removeCompanion(sim, c.slot); sim.world.flush();
    const next = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    applyCompanionLoadout(sim, next, partner); inventory.bindWeaponPlayer(partner, next.nativeCaster!);
    expect(next.nativeCaster!.spoils[1]!.gun).toMatchObject({ mag: 0, reserve: 1 });
    next.nativeCaster!.spoils[1]!.gun!.reserve = 0; sim.finish('dead');
    expect(partner.stash.find(i => i.uid === gun.uid)!.weapon!.gun).toMatchObject({ mag: 0, reserve: 0 });
    expect(partner.stash.filter(i => i.uid === gun.uid)).toHaveLength(1);
  });
  it('ammo changes autosave and Campaign/training weapon grants never enter Horde carry', () => {
    const save = vi.fn(), { sim } = game(newProfile(), save); giveWeapon(sim, sim.player, gunId); save.mockClear();
    sim.player.spoils[0]!.gun!.mag = 0; sim.step(.01, emptyCommand()); expect(save).toHaveBeenCalled();
    expect(sim.pack[0].weapon!.gun!.mag).toBe(0);
    const p = newProfile(), inventory = new GameplayInventory({ profile: p, hero: 'christian', training: true, save });
    const practice = new Sim({ hero: 'christian' }); inventory.bind(practice);
    expect(giveWeapon(practice, practice.player, gunId)).toBe(true); practice.finish('dead'); expect(p.stash).toEqual([]); expect(p.inventory.horde).toEqual({});
    const storyProfile = newProfile(), storyInventory = new GameplayInventory({ profile: storyProfile, hero: 'bard', campaign: { mission: 1, start: 'beginning' }, save: () => {} });
    const story = new CampaignSim({ hero: 'bard', campaignMission: 1, campaignProfile: storyProfile, campaignStart: 'beginning' });
    storyInventory.bind(story, story.rewards);
    expect(giveWeapon(story, story.player, 'pilgrim_staff')).toBe(true);
    expect(story.player.spoils[0]!.def.id).toBe('pilgrim_staff'); story.finish('abandoned');
    expect(storyProfile.stash).toEqual([]); expect(storyProfile.inventory.horde).toEqual({});
    expect(Object.values(storyProfile.inventory.campaign).flatMap(i => i.items).some(i => !!i.weapon)).toBe(false);
  });
  it('energy shots and partial-magazine reload starts persist without saving every cooling frame', () => {
    const save = vi.fn(), { sim } = game(newProfile(), save); giveWeapon(sim, sim.player, 'arc_repeater');
    sim.player.swapT = 0; sim.step(.01, emptyCommand()); save.mockClear();
    sim.step(.01, { ...emptyCommand(), firePress: true, fireHeld: true });
    expect(save).toHaveBeenCalled(); expect(sim.pack[0].weapon!.gun!.heat).toBeGreaterThan(0);
    save.mockClear(); sim.hitstop = 0; sim.step(.01, emptyCommand()); expect(save).not.toHaveBeenCalled();
    sim.player.spoils[0]!.gun!.cooldown = 0; sim.step(.01, { ...emptyCommand(), firePress: true, fireHeld: true });
    expect(save).toHaveBeenCalled(); expect(sim.pack[0].weapon!.gun!.heat).toBeCloseTo(6.4);
    giveWeapon(sim, sim.player, gunId); sim.player.swapT = 0;
    sim.player.spoils[1]!.gun!.mag--; sim.hitstop = 0; sim.step(.01, emptyCommand()); save.mockClear();
    sim.step(.01, { ...emptyCommand(), reload: true }); expect(save).toHaveBeenCalled();
    expect(sim.pack.find(i => i.weapon?.id === gunId)!.weapon!.gun!.reloadT).toBeGreaterThan(0);
  });
  it('refuses reentrant insertion and physical weapon selection leaves an unrelated attunement bonus equipped', () => {
    const p = newProfile(); p.stash.push({ ...gear('root-gear'), slot: 'attunement', affixes: [{ id: 'hpMul', v: .2 }] }); p.equipped.christian.attunement = 'root-gear';
    let nested = false, sim: Sim | undefined;
    const running = game(p, () => { if (sim && !nested) { nested = true; expect(purchaseWeapon(sim, sim.player, 'bell_lance', 200)).toBe(false); } }); sim = running.sim;
    const valor = sim.valor; expect(purchaseWeapon(sim, sim.player, gunId)).toBe(true);
    expect(sim.valor).toBe(valor - 1250); expect(sim.pack.filter(i => !!i.weapon)).toHaveLength(1);
    expect(p.equipped.christian.attunement).toBe('root-gear');
    expect(running.inventory.equipWeapon(p, 'christian', sim.pack.find(i => !!i.weapon)!.uid, 1)).toBe(true);
    expect(p.equipped.christian.attunement).toBe('root-gear');
  });
});
