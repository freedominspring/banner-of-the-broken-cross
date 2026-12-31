import { describe, expect, it, vi } from 'vitest';
import { Sim } from '../src/game/sim';
import { CampaignSim } from '../src/game/campaign-sim';
import { campaignCheckpoint, missionIsUnlocked } from '../src/game/campaign';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import type { Item } from '../src/game/meta/loot';
import { bankRun } from '../src/game/meta/rewards';
import { beginHordeRun, hordeRunReceipt } from '../src/game/meta/mode-inventory';
import {
  SAVE_KEY, SAVE_SLOTS_KEY, SaveSlotConflict, createSaveSlot, createProfileInSlot,
  loadProfile, loadSaveSlots, newProfile, saveProfile, exportProfile, importProfile, type Profile,
} from '../src/game/meta/save';

const memory = () => {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, text: string) => { entries.set(key, text); },
  };
};
const gear = (uid: string): Item => ({
  uid, name: uid, owner: 'christian', slot: 'hands', rarity: 'common', ilvl: 5, level: 0, rerolls: 0, affixes: [],
});
function horde(save: (p: Profile) => void, profile = newProfile()) {
  const inventory = new GameplayInventory({ hero: 'christian', profile, save });
  const sim = new Sim({ hero: 'christian', seed: 17 });
  inventory.bind(sim);
  sim.startRound();
  return { profile, sim, inventory };
}

describe('Combat persistence', () => {
  it('coalesces Silver, drops and weapon snapshots once per affected profile and tick', () => {
    const store = memory(), host = createSaveSlot(0, store), guest = createProfileInSlot(1, store);
    const persist = vi.fn((p: Profile) => saveProfile(p, store));
    const { sim, inventory } = horde(persist, host);
    inventory.registerPlayer(guest, 'natalie');
    persist.mockClear();
    inventory.combatTick(() => {
      for (let i = 0; i < 12; i++) {
        sim.onSilverDrop!('christian', 3, -1);
        sim.onSilverDrop!('natalie', 2, 0, guest.profileId);
      }
      sim.bankLoot(gear('first'));
      sim.bankLoot(gear('second'));
      sim.onWeaponStateChanged!();
      expect(persist).not.toHaveBeenCalled();
      expect(inventory.hordeReceipt!.snapshot().waves[0].currencies).toEqual([]);
    });
    expect(persist.mock.calls.map(([p]) => p.profileId)).toEqual([host.profileId, guest.profileId]);
    const slots = loadSaveSlots(store);
    expect(slots.active).toBe(0);
    expect(slots.profiles[0]!.heroes.christian.silver).toBe(36);
    expect(slots.profiles[1]!.heroes.natalie.silver).toBe(24);
    expect(slots.profiles[0]!.inventory.horde.christian!.items.map(item => item.uid)).toEqual(['first', 'second']);
    expect(inventory.hordeReceipt!.snapshot().waves[0].currencies.map(row => row.amounts.silver)).toEqual([36, 24]);
    expect(inventory.hasPendingRewards).toBe(false);
    inventory.combatTick(() => {});
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('completes an enemy death on a failed write and retries only the same wallet snapshot', () => {
    let blocked = false;
    const persist = vi.fn(() => { if (blocked) throw Error('full'); });
    const { sim, profile, inventory } = horde(persist);
    const enemy = sim.spawnEnemy('orc_grunt', sim.playerTf.x + 1, sim.playerTf.z);
    blocked = true;
    persist.mockClear();
    inventory.combatTick(() => sim.killEnemy(enemy, 'melee', 'light'));
    expect(persist).toHaveBeenCalledTimes(1);
    expect(sim.stats.kills).toBe(1);
    expect(sim.drain().filter(event => event.t === 'enemyDeath')).toHaveLength(1);
    const earned = profile.heroes.christian.silver;
    expect(earned).toBeGreaterThan(0);
    expect(inventory.hasPendingRewards).toBe(true);
    expect(inventory.hordeReceipt!.snapshot().waves[0].currencies).toEqual([]);
    expect(inventory.flushRewards()).toBe(false);
    blocked = false;
    expect(inventory.flushRewards()).toBe(true);
    expect(inventory.flushRewards()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(3);
    expect(profile.heroes.christian.silver).toBe(earned);
    expect(inventory.hordeReceipt!.snapshot().waves[0].currencies[0].amounts.silver).toBe(earned);
  });

  it('still commits a paid item synchronously and rolls it back on a rejected purchase', () => {
    let blocked = false;
    const persist = vi.fn(() => { if (blocked) throw Error('full'); });
    const { sim, inventory } = horde(persist);
    const buyer = { hero: 'christian', companion: -1 } as const;
    persist.mockClear();
    inventory.combatTick(() => {
      sim.onSilverDrop!('christian', 1, -1);
      expect(sim.onInventoryPickup!(gear('bought'), buyer, 'purchase')).toBe('accepted');
      expect(persist).toHaveBeenCalledTimes(1);
      expect(inventory.hasPendingRewards).toBe(false);
      blocked = true;
      expect(() => sim.onInventoryPickup!(gear('rejected'), buyer, 'purchase')).toThrow('full');
    });
    expect(sim.pack.map(item => item.uid)).toEqual(['bought']);
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('seals a co-op run once and retries only the guest after partial storage failure', () => {
    const guest = newProfile();
    let blocked = false;
    const persist = vi.fn((p: Profile) => { if (p === guest && blocked) throw Error('full'); });
    const { sim, profile, inventory } = horde(persist);
    inventory.registerPlayer(guest, 'natalie');
    sim.endRound();
    persist.mockClear();
    blocked = true;
    inventory.combatTick(() => sim.finish('abandoned'));
    expect(inventory.hasPendingRewards).toBe(true);
    expect(inventory.primaryBanked).toBeNull();
    expect(inventory.hordeReceipt!.snapshot().banked).toEqual([]);
    const before = JSON.stringify([profile, guest]);
    blocked = false;
    expect(inventory.finishSafely(false)).toBe(true);
    expect(inventory.finishSafely(false)).toBe(true);
    expect(persist.mock.calls.map(([p]) => p.profileId)).toEqual([profile.profileId, guest.profileId, guest.profileId]);
    expect(JSON.stringify([profile, guest])).toBe(before);
    expect(inventory.primaryBanked).toBeTruthy();
    expect(inventory.hordeReceipt!.snapshot().banked).toHaveLength(2);
  });

  it('saves an unlocked mission, cleared checkpoint and completion payout together after a failed final write', () => {
    const store = memory(), profile = createSaveSlot(0, store);
    let blocked = false;
    const persist = vi.fn((p: Profile) => {
      if (blocked) throw Error('full');
      saveProfile(p, store);
    });
    const inventory = new GameplayInventory({ profile, hero: 'bard', save: persist, campaign: { mission: 1, start: 'beginning' } });
    const checkpoint = () => { inventory.syncCampaign(); inventory.saveReward(profile); };
    const sim = new CampaignSim({ hero: 'bard', difficulty: 'pilgrim', campaignMission: 1, campaignStart: 'beginning',
      campaignProfile: profile, onCampaignCheckpoint: checkpoint, onCampaignReward: checkpoint });
    inventory.bind(sim, sim.rewards);
    expect(campaignCheckpoint(loadProfile(store), 1)).toBeDefined();
    persist.mockClear();
    const enemy = sim.spawnEnemy('orc_grunt', sim.playerTf.x + 1, sim.playerTf.z);
    sim.damageOwners.set(enemy, { hero: sim.player.hero, companion: -1, profileId: profile.profileId });
    inventory.combatTick(() => sim.killEnemy(enemy, 'melee', 'light'));
    expect(sim.rewards.receipts.filter(r => r.label === 'Enemy defeated')).toHaveLength(1);
    expect(persist).toHaveBeenCalledTimes(1);
    const oldGold = profile.silver;
    blocked = true;
    sim.completed = true;
    inventory.combatTick(() => sim.finish('extracted'));
    expect(persist).toHaveBeenCalledTimes(2);
    expect(campaignCheckpoint(loadProfile(store), 1)).toBeDefined();
    expect(missionIsUnlocked(loadProfile(store), 2)).toBe(false);
    blocked = false;
    expect(inventory.flushRewards()).toBe(true);
    expect(inventory.finishSafely(true)).toBe(true);
    expect(persist).toHaveBeenCalledTimes(3);
    const committed = loadProfile(store);
    expect(missionIsUnlocked(committed, 2)).toBe(true);
    expect(campaignCheckpoint(committed, 1)).toBeUndefined();
    expect(committed.silver).toBe(oldGold + 100);
    expect(committed.inventory.session).toBeUndefined();
  });
});

describe('Long-lived save slots', () => {
  it('reuses only committed encoded slots and invalidates the cache after a different writer replaces a slot', () => {
    const store = memory(), other = { ...store };
    const first = createSaveSlot(0, store), second = createProfileInSlot(1, store);
    second.silver = 888;
    first.codex = ['a "quoted" record · chapter 1'];
    saveProfile(first, store);
    expect(loadSaveSlots(store).profiles[1]!.silver).toBe(250);
    expect(store.getItem(SAVE_KEY)).toBe(JSON.stringify(first));
    const replacement = createSaveSlot(0, other);
    const text = store.getItem(SAVE_SLOTS_KEY);
    expect(() => saveProfile(first, store)).toThrow(SaveSlotConflict);
    expect(store.getItem(SAVE_SLOTS_KEY)).toBe(text);
    saveProfile(second, store);
    expect(loadProfile(store).profileId).toBe(replacement.profileId);
    expect(loadSaveSlots(store).profiles[1]!.silver).toBe(888);
  });

  it('compacts historical gear snapshots without deleting banked gear, original receipts or replay protection', () => {
    const p = newProfile();
    const outcome = (id: string) => ({ runId: id, hero: 'christian' as const, rounds: 1, kills: 3, difficulty: 'pilgrim',
      extracted: false, bestCombo: 0, salvaged: 0, pack: [gear('tool-' + id)] });
    const first = bankRun(p, outcome('run-0'));
    for (let i = 1; i <= 16; i++) bankRun(p, outcome('run-' + i));
    expect(first.items).toHaveLength(1);
    expect(hordeRunReceipt(p, 'christian', 'run-0')!.banked!.leaderboard).toBeUndefined();
    expect(hordeRunReceipt(p, 'christian', 'run-16')!.banked!.leaderboard).toBeDefined();
    const copy = importProfile(exportProfile(p))!;
    expect(hordeRunReceipt(copy, 'christian', 'run-0')).toMatchObject({ items: ['tool-run-0'], banked: { items: [], xp: first.xp } });
    expect(hordeRunReceipt(copy, 'christian', 'run-16')!.banked!.items).toHaveLength(1);
    expect(copy.stash.filter(item => item.uid === 'tool-run-0')).toHaveLength(1);
    const before = JSON.stringify(copy);
    expect(bankRun(copy, outcome('run-0')).xp).toBe(first.xp);
    expect(() => beginHordeRun(copy, 'christian', { runId: 'run-0' })).toThrow('already ended');
    expect(JSON.stringify(copy)).toBe(before);
  });
});
