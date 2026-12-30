import { describe, expect, it } from 'vitest';
import { FIREARMS } from '../src/game/data/weapons';
import { stepRanged } from '../src/game/guns';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { giveWeapon, purchaseWeapon } from '../src/game/player';
import { createWeaponItem, restoreWeaponItem } from '../src/game/meta/carried-weapons';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { beginHordeRun, withdrawArchiveItem } from '../src/game/meta/mode-inventory';
import {
  chooseHordeFirearms, createSaveSlot, exportProfile, hordeFirearmRule, importProfile,
  loadSaveSlots, migrate, newProfile, restoreSlotBackup, saveProfile, slotBackupKey,
} from '../src/game/meta/save';

const memoryStore = () => {
  const entries = new Map<string, string>();
  return { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => { entries.set(key, value); } };
};

describe('permanent Horde firearms choice', () => {
  it('preserves the first choice across slots, stale saves, backups and export', () => {
    const store = memoryStore();
    const first = createSaveSlot(0, store), stale = loadSaveSlots(store).profiles[0]!;
    const persist = (profile: typeof first) => saveProfile(profile, store);
    store.setItem(slotBackupKey(0), JSON.stringify(stale));
    expect(chooseHordeFirearms(first, 'disabled', persist)).toBe(true);
    expect(chooseHordeFirearms(first, 'enabled', persist)).toBe(false);
    expect(chooseHordeFirearms(stale, 'enabled', persist)).toBe(false);
    expect(hordeFirearmRule(stale)).toBe('disabled');
    expect(hordeFirearmRule(restoreSlotBackup(0, store)!)).toBe('disabled');
    expect(hordeFirearmRule(importProfile(exportProfile(first))!)).toBe('disabled');
    expect(hordeFirearmRule(createSaveSlot(1, store))).toBeUndefined();
  });

  it('recognizes older Horde experience without counting prepared gear or Campaign', () => {
    const profile = newProfile();
    profile.campaign = { completed: [1] };
    beginHordeRun(profile, 'christian', { runId: 'prepared' });
    expect(hordeFirearmRule(migrate(profile))).toBeUndefined();
    profile.stats.kills = 1;
    expect(hordeFirearmRule(migrate(profile))).toBe('enabled');
    expect(chooseHordeFirearms(profile, 'disabled', () => {})).toBe(false);
    const interrupted = newProfile();
    beginHordeRun(interrupted, 'christian', { runId: 'already-entered', started: true });
    expect(hordeFirearmRule(migrate(interrupted))).toBe('enabled');
  });

  it('does not consume a new choice through practice, Campaign or a failed save', () => {
    const profile = newProfile();
    new GameplayInventory({ profile, hero: 'christian', training: true });
    new GameplayInventory({ profile, hero: 'christian', campaign: { mission: 1 }, save: () => {} });
    expect(hordeFirearmRule(profile)).toBeUndefined();
    expect(chooseHordeFirearms(profile, 'disabled', () => { throw Error('disk'); })).toBe(false);
    expect(hordeFirearmRule(profile)).toBeUndefined();
    new GameplayInventory({ profile, hero: 'christian', save: () => {} });
    expect(hordeFirearmRule(profile)).toBe('enabled');
  });

  it('rejects all five firearms from a locked Horde run and preserves normal ranged gear', () => {
    const profile = newProfile();
    expect(chooseHordeFirearms(profile, 'disabled', () => {})).toBe(true);
    const inventory = new GameplayInventory({ profile, hero: 'christian', save: () => {} });
    const sim = new Sim({ hero: 'christian', startValor: 20000, ...inventory.options() });
    inventory.bind(sim);
    expect(sim.opts.noHordeFirearms).toBe(true);
    for (const id of FIREARMS) {
      const item = createWeaponItem(id, 'christian')!;
      profile.stash.push(item);
      expect(purchaseWeapon(sim, sim.player, id)).toBe(false);
      expect(giveWeapon(sim, sim.player, id)).toBe(false);
      expect(inventory.transferBankItem(profile, 'christian', item.uid, 'withdraw', inventory.runId)).toEqual({ ok: false, reason: 'firearms-disabled' });
      expect(withdrawArchiveItem(profile, 'christian', item.uid, inventory.runId)).toEqual({ ok: false, reason: 'firearms-disabled' });
      sim.spawnPickup('weapon', 0, 0, 0, id);
    }
    expect(sim.valor).toBe(20000);
    expect(sim.world.query('pickup')).toHaveLength(0);
    expect(giveWeapon(sim, sim.player, 'great_bow')).toBe(true);
    expect(sim.player.spoils.some(spoil => spoil?.def.id === 'great_bow')).toBe(true);
    sim.spawnPickup('weapon', 0, 0, 0, 'great_bow');
    expect(sim.world.query('pickup')).toHaveLength(1);
    const campaign = new GameplayInventory({ profile, hero: 'christian', campaign: { mission: 1 }, save: () => {} });
    expect(campaign.options()?.noHordeFirearms).toBe(false);
  });

  it('keeps no-firearms restrictions on a standard guest in a restricted lobby', () => {
    const host = newProfile(), guest = newProfile();
    chooseHordeFirearms(host, 'disabled', () => {});
    chooseHordeFirearms(guest, 'enabled', () => {});
    const item = createWeaponItem('service_pistol', 'natalie')!;
    guest.stash.push(item);
    const restricted = new GameplayInventory({ profile: host, hero: 'christian', save: () => {} });
    const sim = new Sim({ hero: 'christian', ...restricted.options() });
    restricted.bind(sim);
    expect(restricted.registerPlayer(guest, 'natalie')).toBe(guest);
    expect(restricted.transferBankItem(guest, 'natalie', item.uid, 'withdraw', restricted.runId)).toEqual({ ok: false, reason: 'firearms-disabled' });
    expect(hordeFirearmRule(guest)).toBe('enabled');
    const standard = new GameplayInventory({ profile: newProfile(), hero: 'christian', save: () => {} });
    expect(() => standard.registerPlayer(host, 'natalie')).toThrow('No Firearms');
  });

  it('blocks a stale physical firearm in the active ranged slot', () => {
    const sim = new Sim({ hero: 'christian', noHordeFirearms: true });
    const pistol = restoreWeaponItem(createWeaponItem('service_pistol', 'christian')!, 'christian')!;
    sim.player.spoils[0] = pistol;
    sim.player.mode = 'gun'; sim.player.lastRanged = 'gun';
    const ammo = pistol.gun!.mag;
    stepRanged(sim, sim.player, 1 / 60, { ...emptyCommand(), firePress: true, fireHeld: true, firstPerson: true });
    expect(pistol.gun!.mag).toBe(ammo);
    expect(sim.drain().some(event => event.t === 'shot')).toBe(false);
  });
});
