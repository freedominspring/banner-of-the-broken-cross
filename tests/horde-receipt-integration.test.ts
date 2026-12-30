import { expect, it } from 'vitest';
import { createWeaponItem } from '../src/game/meta/carried-weapons';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { bankRun } from '../src/game/meta/rewards';
import { exportProfile, importProfile, migrate, newProfile } from '../src/game/meta/save';
import { Sim } from '../src/game/sim';

it('records actual wave earnings, excluding the opening purse and Valor spent', () => {
  const p = newProfile(), inventory = new GameplayInventory({ profile: p, hero: 'christian', save: () => {} });
  const sim = new Sim({ hero: 'christian', startValor: 800 });
  inventory.bind(sim);
  expect(inventory.hordeReceipt?.snapshot()).toEqual({ waves: [], banked: [] });
  sim.startRound();
  const { x, z } = sim.playerTf;
  sim.addValor(29, x, z);
  expect(sim.spend(16)).toBe(true);
  const e = sim.spawnEnemy('orc_grunt', x + 1, z);
  sim.damageEnemy(e, 1_000, { source: 'melee', ignoreBlock: true });
  const credited = p.heroes.christian.silver;
  sim.endRound();
  const first = sim.stats.valorEarned;
  sim.startRound();
  sim.addValor(13, x, z);
  expect(inventory.hordeReceipt?.snapshot().waves).toEqual([
    { wave: 1, started: true, cleared: true, valor: first, currencies: [
      { owner: { profileId: p.profileId, hero: 'christian', role: 'P1' }, amounts: { silver: credited, gold: 0, dust: 0, glass: 0, marks: 0, attributePoints: 0 } },
    ] },
    { wave: 2, started: true, cleared: false, valor: sim.stats.valorEarned - first, currencies: [] },
  ]);
  expect(p.stats.savedValor).toBe(0);
  const earned = sim.stats.valorEarned;
  expect(inventory.finish(false)).toMatchObject({ savedValor: earned });
  expect(p.stats.savedValor).toBe(earned);
  const reloaded = importProfile(exportProfile(p))!;
  expect(reloaded.stats.savedValor).toBe(earned);
  bankRun(reloaded, { hero: 'christian', runId: inventory.runId, rounds: 1, kills: 1, extracted: false,
    difficulty: 'pilgrim', bestCombo: 0, pack: [], salvaged: 0, savedValorEarned: earned });
  expect(reloaded.stats.savedValor).toBe(earned);
});

it('retries a failed settlement save without publishing extra Gold or losing a returning guest weapon', () => {
  const host = newProfile(), guest = newProfile();
  const ownWeapon = createWeaponItem('service_pistol', 'christian', { uid: 'own-weapon', tier: 2 })!;
  ownWeapon.weapon!.heldSlot = 0;
  host.stash.push(ownWeapon);
  const guestWeapon = createWeaponItem('great_bow', 'natalie', { uid: 'guest-weapon', tier: 3 })!;
  guestWeapon.weapon!.heldSlot = 0;
  guest.stash.push(guestWeapon);
  let failGuest = false;
  const inventory = new GameplayInventory({ profile: host, hero: 'christian', save: p => {
    if (failGuest && p === guest) throw new Error('temporary save failure');
  } });
  const sim = new Sim({ hero: 'christian' }); inventory.bind(sim);
  sim.startRound();
  sim.endRound();
  const previousGold = host.silver;
  const previousMarks = host.heroes.christian.marks;
  expect(sim.player.spoils[0]).toBeNull();
  expect(inventory.transferBankItem(host, 'christian', ownWeapon.uid, 'withdraw', inventory.runId).ok).toBe(true);
  expect(inventory.transferBankItem(host, 'christian', ownWeapon.uid, 'deposit', inventory.runId).ok).toBe(true);
  expect(inventory.transferBankItem(host, 'christian', ownWeapon.uid, 'withdraw', inventory.runId).ok).toBe(true);
  inventory.registerPlayer(guest, 'natalie');
  const { x, z } = sim.playerTf;
  const guestOwner = { hero: 'natalie', companion: 0, profileId: guest.profileId } as const;
  sim.addValor(31, x, z, '', guestOwner);
  failGuest = true;
  expect(() => inventory.finish(false)).toThrow('temporary save failure');
  expect(inventory.hordeReceipt?.snapshot().banked).toEqual([]);
  failGuest = false;
  const result = inventory.finish(false)!;
  expect(inventory.finish(false)).toBe(result);
  const receipts = inventory.hordeReceipt!.snapshot().banked;
  const hostReceipt = receipts.find(row => row.owner.profileId === host.profileId)!;
  const guestReceipt = receipts.find(row => row.owner.profileId === guest.profileId)!;
  expect(host.silver - previousGold).toBe(64);
  expect(hostReceipt.goldBreakdown.newRecords).toBe(60);
  expect(hostReceipt.goldBreakdown.difficulty).toBe(4);
  expect(hostReceipt.currencies.gold).toBe(64);
  expect(hostReceipt.currencies.marks).toBe(host.heroes.christian.marks - previousMarks);
  expect(hostReceipt.weapons).toEqual([expect.objectContaining({ uid: ownWeapon.uid, weaponId: 'service_pistol', tier: 2 })]);
  expect(guestReceipt.owner.role).toBe('P2');
  expect(guestReceipt.weapons).toEqual([expect.objectContaining({ uid: guestWeapon.uid, weaponId: 'great_bow', tier: 3 })]);
  expect(guestReceipt.currencies.gold).toBe(0);
  expect(guest.stats.savedValor).toBe(31);
  expect(host.stats.savedValor + guest.stats.savedValor).toBe(sim.stats.valorEarned);
});

it('credits active guest actions once and leaves shared and disconnected gains with the host', () => {
  const host = newProfile(), guest = newProfile();
  const inventory = new GameplayInventory({ profile: host, hero: 'christian', save: () => {} });
  const sim = new Sim({ hero: 'christian', startValor: 800 });
  inventory.bind(sim);
  const { x, z } = sim.playerTf;
  sim.addValor(17, x, z);
  inventory.registerPlayer(guest, 'natalie');
  sim.addValor(23, x, z, '', { hero: 'natalie', companion: 0, profileId: guest.profileId });
  inventory.disconnectPlayer(guest, 'natalie');
  sim.addValor(29, x, z, '', { hero: 'natalie', companion: 0, profileId: guest.profileId });
  inventory.registerPlayer(guest, 'wayward');
  sim.addValor(31, x, z, '', { hero: 'wayward', companion: 0, profileId: guest.profileId });
  expect(sim.spend(200)).toBe(true);
  inventory.finish(false);
  expect(host.stats.savedValor).toBe(46);
  expect(guest.stats.savedValor).toBe(54);
  expect(host.stats.savedValor + guest.stats.savedValor).toBe(sim.stats.valorEarned);
});

it('initializes old saves safely and leaves practice Valor out of the record', () => {
  const old = migrate({ version: 4, stats: { runs: 19 } });
  expect(old.stats).toMatchObject({ savedValor: 0, runs: 19 });
  expect(migrate({ stats: { savedValor: -25 } }).stats.savedValor).toBe(0);
  expect(migrate({ stats: { savedValor: Infinity } }).stats.savedValor).toBe(0);
  const inventory = new GameplayInventory({ profile: old, hero: 'christian', training: true });
  const sim = new Sim({ hero: 'christian' });
  inventory.bind(sim);
  sim.addValor(60, sim.playerTf.x, sim.playerTf.z);
  inventory.finish(false);
  expect(old.stats.savedValor).toBe(0);
});

it('tracks the shared run in unprofiled Horde but makes no training receipt', () => {
  const sim = new Sim({ hero: 'christian' });
  const inventory = new GameplayInventory({ hero: 'christian' });
  inventory.bind(sim);
  sim.startRound();
  sim.addValor(20, sim.playerTf.x, sim.playerTf.z);
  expect(inventory.hordeReceipt?.snapshot()).toEqual({ waves: [{ wave: 1, started: true, cleared: false, valor: 20, currencies: [] }], banked: [] });
  expect(new GameplayInventory({ hero: 'christian', training: true }).hordeReceipt).toBeUndefined();
});
