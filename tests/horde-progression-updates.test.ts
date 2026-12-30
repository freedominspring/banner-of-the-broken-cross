import { expect, it, vi } from 'vitest';
import { HordeTowerSim } from '../src/game/horde-tower';
import { applyCompanionLoadout, compTf, joinCoopCompanion, stepCompanions } from '../src/game/companions';
import { createWeaponItem } from '../src/game/meta/carried-weapons';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { planHordeCarry, beginHordeRun } from '../src/game/meta/mode-inventory';
import { grantCharacterXp } from '../src/game/meta/progression';
import { bankRun, type RunOutcome } from '../src/game/meta/rewards';
import { exportProfile, importProfile, newProfile, migrate } from '../src/game/meta/save';
import { signatureFeatId } from '../src/game/meta/hero-specializations';
import { stepProjectiles } from '../src/game/projectiles';
import type { Item, Slot } from '../src/game/meta/loot';
import { emptyCommand } from '../src/game/types';

const gear = (uid: string, slot: Slot = 'body'): Item => ({ uid, name: uid, slot, rarity: 'rare', ilvl: 10, affixes: [], level: 0, rerolls: 0, owner: 'christian' });
function result(runId: string, rounds: number, extra: Partial<RunOutcome> = {}): RunOutcome {
  return { runId, rounds, hero: 'christian', kills: 0, extracted: false, difficulty: 'warden', bestCombo: 0, pack: [], salvaged: 0, ...extra };
}

it('pays the same fixed records through a direct or staggered route and separates the two purses', () => {
  const directProfile = newProfile(), staggered = newProfile();
  const direct = bankRun(directProfile, result('direct', 3));
  const paid = [1, 2, 3].map(round => bankRun(staggered, result(`round-${round}`, round)).record.xp);
  expect(direct.record).toEqual({ rounds: 3, xp: 390, gold: 180 });
  expect(paid).toEqual([190, 80, 120]);
  expect(direct.silver).toBe(167);
  expect(directProfile.heroes.christian.silver).toBe(direct.silver);
  expect(directProfile.silver).toBe(442);
  expect(staggered.silver).toBe(454);
  const legacy = migrate({ ...newProfile(), stats: { ...newProfile().stats, bestRound: 1, firstRecordXpAdvance: 150 } });
  expect(bankRun(legacy, result('legacy', 2)).record.xp).toBe(80);
});

it('caps active catch-up at the target without awarding extra account XP or bench progress', () => {
  const profile = newProfile(); profile.heroes.natalie.level = 15;
  expect(grantCharacterXp(profile, 'wayward', 300, true).catchUpXp).toBe(150);
  expect(profile.xp).toBe(300);
  expect(profile.heroes.wayward.xp).toBe(450);
  expect(profile.heroes.natalie.xp).toBe(0);
  profile.heroes.wayward.level = 9; profile.heroes.wayward.xp = 1900;
  const bonus = grantCharacterXp(profile, 'wayward', 900, true);
  expect(bonus.catchUpXp).toBe(13);
  expect(profile.heroes.wayward.level).toBe(10);
  expect(grantCharacterXp(profile, 'wayward', 300, true).catchUpXp).toBe(0);
});

it('only delivers a Bronze Doors gear choice after a qualifying extraction, once at each milestone', () => {
  let profile = newProfile();
  const early = { round: 5, slot: 'hands', rarity: 'uncommon' } as const;
  expect(bankRun(profile, result('bail', 5, { extractionMilestone: early })).extractionReward).toBeUndefined();
  const first = bankRun(profile, result('bronze', 5, { extracted: true, extractionMilestone: early }));
  expect(first.extractionReward).toMatchObject({ owner: 'christian', slot: 'hands', rarity: 'uncommon' });
  profile = importProfile(exportProfile(profile))!;
  expect(profile.stats.hordeExtractionClaims?.christian).toBe(5);
  expect(bankRun(profile, result('repeat', 5, { extracted: true, extractionMilestone: early })).extractionReward).toBeUndefined();
  expect(bankRun(profile, result('push', 10, { extracted: true, extractionMilestone: { round: 10, slot: 'head', rarity: 'rare' } })).extractionReward).toMatchObject({ rarity: 'rare', slot: 'head', owner: 'christian' });
  expect(profile.stash).toHaveLength(2);
});

it('previews a gun-free start including a prepared firearm and carry overflow', () => {
  const profile = newProfile();
  for (const slot of ['head', 'body', 'hands', 'feet', 'attunement', 'relic1', 'relic2'] as const) {
    profile.stash.push(gear(slot, slot.startsWith('relic') ? 'relic' : slot as Slot));
    profile.equipped.christian[slot] = slot;
  }
  const gun = createWeaponItem('service_pistol', 'christian', { uid: 'pistol' })!;
  const blade = createWeaponItem('silver_blade', 'christian', { uid: 'sword' })!;
  gun.weapon!.heldSlot = 0; blade.weapon!.heldSlot = 1;
  const spare = createWeaponItem('ration_smg', 'christian', { uid: 'banked-smg' })!;
  spare.weapon!.heldSlot = 0;
  profile.stash.push(gun, blade, spare);
  const prepared = beginHordeRun(profile, 'christian', { runId: 'loadout', withdraw: [gun.uid] });
  prepared.items.push(...Array.from({ length: prepared.capacity - 7 }, (_, i) => gear(`prepared-${i}`)));
  const quote = planHordeCarry(profile, 'christian');
  expect(quote.items.some(item => item.weapon?.id === 'service_pistol' || item.weapon?.id === 'ration_smg')).toBe(false);
  expect(quote.items.map(item => item.uid)).toContain('sword');
  expect(quote.leftBehind).toHaveLength(1);
  const run = beginHordeRun(profile, 'christian', { runId: 'loadout', started: true });
  expect(run.items).toEqual(quote.items);
  expect(profile.stash).toEqual(expect.arrayContaining([...quote.leftBehind, gun, spare]));
  expect(profile.stash).toHaveLength(3);
});

it('makes full carry swap and salvage transactional and credits a drop only once', () => {
  const profile = newProfile();
  const save = vi.fn();
  const inventory = new GameplayInventory({ profile, hero: 'christian', runId: 'carry', save });
  const sim = new HordeTowerSim({ hero: 'christian' }); inventory.bind(sim);
  const owner = sim.rewardOwner('christian');
  for (let i = 0; i < sim.packMax; i++) expect(inventory.receive(gear(`old-${i}`), owner)).toBe('accepted');
  profile.equipped.christian.body = 'old-0';
  const replacement = gear('replacement'), salvage = gear('salvage');
  save.mockImplementationOnce(() => { throw Error('unavailable'); });
  expect(() => sim.resolveFullLoot?.(replacement, owner, { swapUid: 'old-0' })).toThrow('unavailable');
  expect(profile.equipped.christian.body).toBe('old-0');
  expect(profile.stash).toHaveLength(0);
  expect(sim.resolveFullLoot?.(replacement, owner, { swapUid: 'old-0' })).toBe(true);
  expect(profile.equipped.christian.body).toBe('replacement');
  expect(profile.stash.map(item => item.uid)).toEqual(['old-0']);
  const quote = inventory.fullLootOptions(salvage, owner)!.salvage;
  expect(sim.resolveFullLoot?.(salvage, owner, 'salvage')).toBe(true);
  expect(profile.dust).toBe(quote.dust);
  expect(sim.resolveFullLoot?.(salvage, owner, 'salvage')).toBe(false);
});

it('credits actual guest gun kills to the guest signature feat only', () => {
  const host = newProfile(), guest = newProfile();
  const inventory = new GameplayInventory({ profile: host, hero: 'christian', runId: 'split', save: () => {} });
  const sim = new HordeTowerSim({ hero: 'christian' }); inventory.bind(sim);
  const companion = joinCoopCompanion(sim, { hero: 'wayward', level: 1 })!;
  companion.rewardProfile = inventory.registerPlayer(guest, 'wayward').profileId;
  for (let i = 0; i < 8; i++) {
    const target = sim.spawnEnemy('orc_grunt', sim.playerTf.x + 1, sim.playerTf.z + 1);
    sim.damageEnemy(target, 1000, { source: 'gun', companion: companion.slot, hero: 'wayward', profileId: guest.profileId, ignoreBlock: true });
  }
  expect(inventory.finish(false)).toBeTruthy();
  expect(guest.challenges.progress[signatureFeatId('wayward')]).toBe(8);
  expect(host.challenges.progress[signatureFeatId('wayward')]).toBeUndefined();
});

it.each(['aseel', 'stone', 'amara'] as const)('credits %s signature kills to the guest profile only', hero => {
  const host = newProfile(), guest = newProfile();
  const inventory = new GameplayInventory({ profile: host, hero, runId: 'signature-owner', save: () => {} });
  const sim = new HordeTowerSim({ hero }); inventory.bind(sim);
  const companion = joinCoopCompanion(sim, { hero, level: 1 })!;
  companion.rewardProfile = inventory.registerPlayer(guest, hero).profileId;
  for (let i = 0; i < 8; i++) {
    const target = sim.spawnEnemy('orc_grunt', sim.playerTf.x + 1, sim.playerTf.z + 1);
    const position = sim.world.get(target, 'tf')!;
    position.yaw = 0;
    if (hero !== 'amara') sim.world.get(target, 'actor')!.reveal = 4;
    sim.damageEnemy(target, 1000, { source: 'melee', companion: companion.slot, hero, profileId: guest.profileId, fromX: position.x, fromZ: position.z - 1, ignoreBlock: true });
  }
  expect(inventory.finish(false)).toBeTruthy();
  expect(guest.challenges.progress[signatureFeatId(hero)]).toBe(8);
  expect(host.challenges.progress[signatureFeatId(hero)]).toBe(0);
});

it('lets a Horde guest playing Aseel mark enemies with primary magic', () => {
  const sim = new HordeTowerSim({ hero: 'christian' });
  sim.round = 2; sim.phase = 'combat';
  const guest = joinCoopCompanion(sim, { hero: 'aseel', level: 1 })!;
  applyCompanionLoadout(sim, guest, newProfile());
  const position = compTf(sim, guest);
  const target = sim.spawnEnemy('orc_grunt', position.x, position.z + 3);
  sim.world.flush();
  sim.rebuildHash();
  const enemy = sim.world.get(target, 'actor')!;
  enemy.hp = enemy.maxHp = 500;
  expect(enemy.reveal).toBe(0);
  stepCompanions(sim, 0, emptyCommand(), { ...emptyCommand(), firePress: true });
  for (let i = 0; i < 30 && !enemy.reveal; i++) stepProjectiles(sim, 1 / 60);
  expect(enemy.hp).toBeLessThan(enemy.maxHp);
  expect(enemy.reveal).toBe(6);
});
