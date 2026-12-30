import { describe, expect, it } from 'vitest';
import { HordeTowerSim } from '../src/game/horde-tower';
import { STAIR, setTowerStairAccess, stairHeight } from '../src/game/horde-tower-map';
import { hordeInteractionDisplay } from '../src/game/horde-prices';
import { INTERMISSION, bossHpMult, hpMult } from '../src/game/data/rounds';
import { WEAPONS } from '../src/game/data/weapons';
import { compositionFor } from '../src/game/data/enemies';
import type { Faction } from '../src/game/map';
import { createHordeFloorPurchaseHooks } from '../src/game/horde-floor-inventory';
import { floorOffer } from '../src/game/horde-floor-content';
import { beginHordeRun } from '../src/game/meta/mode-inventory';
import { emptyCommand } from '../src/game/types';
import { spawnCompanions } from '../src/game/companions';
import { exportProfile, importProfile, newProfile } from '../src/game/meta/save';
import { bankRun, previewBankedHordeExtraction, type RunOutcome } from '../src/game/meta/rewards';
import { orderCommission } from '../src/game/meta/commissions';

const outcome = (runId: string, extra: Partial<RunOutcome> = {}): RunOutcome => ({
  runId, hero: 'christian', rounds: 0, kills: 0, extracted: false, difficulty: 'warden',
  bestCombo: 0, pack: [], salvaged: 0, ...extra,
});

function crossing() {
  const sim = new HordeTowerSim({ hero: 'christian', seed: 71 });
  spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
  const companion = sim.companions[0];
  const second = sim.world.get(companion.e, 'tf')!;
  const secondActor = sim.world.get(companion.e, 'actor')!;
  sim.stats.roundsSurvived = 1;
  sim.round = 2; sim.phase = 'combat'; sim.toSpawn = sim.spawned = 1;
  sim.unlocked.add(1); setTowerStairAccess(sim.arena, sim.unlocked);
  Object.assign(sim.playerTf, { x: STAIR.x, px: STAIR.x, z: -24, pz: -24 });
  Object.assign(second, { x: STAIR.x, px: STAIR.x, z: -24, pz: -24 });
  const finalEnemy = sim.spawnEnemy('orc_grunt', 0, -15);
  expect(sim.beginStair(1)).toBe(true);
  const z = -30, y = stairHeight(0, STAIR.x, z);
  Object.assign(sim.playerTf, { z, pz: z, y, py: y });
  Object.assign(second, { z: z - .25, pz: z - .25, y, py: y });
  companion.state = 'downed'; companion.downT = 30; secondActor.hp = 0;
  sim.killEnemy(finalEnemy, 'melee', 'heavy');
  sim.step(1 / 60);
  expect(sim.phase).toBe('intermission');
  expect(sim.phaseT).toBe(INTERMISSION);
  return { sim, companion };
}

describe('Horde balance regressions', () => {
  it('keeps revive interaction and bleed-out advancing while the shared intermission keeps counting down', () => {
    const { sim, companion } = crossing();
    for (let i = 0; i < 15; i++) sim.step(1 / 60, { ...emptyCommand(), interactHeld: true });
    expect(companion.downT).toBeLessThan(29.9);
    expect(sim.promptId).toBe('revive_' + companion.slot);
    for (let i = 0; i < 180; i++) sim.step(1 / 60, { ...emptyCommand(), interactHeld: true });
    expect(companion.state).toBe('active');
    expect(sim.phaseT).toBeLessThan(INTERMISSION);
  });

  it('lets the standing player return to the source landing after a stair bleed-out', () => {
    const { sim, companion } = crossing();
    companion.downT = .15;
    for (let i = 0; i < 120 && sim.stair; i++) sim.step(1 / 60, { ...emptyCommand(), moveY: 1 });
    expect(companion.state).toBe('out');
    expect(sim.stair).toBeNull();
    expect(sim.floor).toBe(0);
    expect(sim.phaseT).toBeLessThan(INTERMISSION);
  });

  it('preserves the first mastery point and pays fixed new records and Gold', () => {
    let profile = newProfile();
    const first = outcome('first', { rounds: 1, kills: 15, hordeBonusXp: 220, difficulty: 'pilgrim' });
    expect(bankRun(profile, first).masteryUps).toBe(1);
    expect(profile.heroes.christian.attributePoints).toBe(1);
    expect(profile.silver).toBe(310);
    profile = importProfile(exportProfile(profile))!;
    expect(bankRun(profile, first).xp).toBe(506);
    expect(profile.heroes.christian.attributePoints).toBe(1);
    expect(bankRun(profile, outcome('second', { rounds: 2 })).record.xp).toBe(80);
    expect(bankRun(profile, outcome('third', { rounds: 3 })).record.xp).toBe(120);
    expect(profile.silver).toBe(450);
    expect(bankRun(newProfile(), outcome('direct', { rounds: 2 })).record.xp).toBe(270);
  });

  it('quotes the exact extraction payout differential with run modifiers and first-record XP', () => {
    const profile = newProfile(); profile.rank = 3;
    const run = outcome('extraction', { rounds: 3, kills: 61, hordeBonusXp: 1088, companions: ['natalie'], difficulty: 'pilgrim' });
    const bonus = previewBankedHordeExtraction(profile, run);
    const ordinary = bankRun(structuredClone(profile), run);
    const extracted = bankRun(structuredClone(profile), { ...run, extracted: true });
    expect(bonus).toEqual({ xp: extracted.xp - ordinary.xp, silver: extracted.silver - ordinary.silver });
  });

  it('counts qualifying combat for commerce, excludes passive guests and still awards their earned XP', () => {
    const profile = newProfile(); profile.rank = 20; profile.silver = 2000;
    expect(orderCommission(profile, 'hands', 'rare')).toBe(true);
    for (let i = 0; i < 3; i++) bankRun(profile, outcome('empty-' + i, { reached: 10 }));
    expect(profile.market.tick).toBe(0);
    expect(profile.commissions?.[0].runsLeft).toBe(3);
    expect(profile.leaderboards.boards.round).toHaveLength(0);
    const guest = bankRun(profile, outcome('guest', { rounds: 1, kills: 7, reached: 10, leaderboardEligible: false }));
    expect(guest.xp).toBeGreaterThan(0);
    expect(guest.record.rounds).toBe(0);
    expect(profile.stats.bestRound).toBe(0);
    expect(guest.leaderboard.rank.round).toBeNull();
    expect(profile.leaderboards.boards.round).toHaveLength(0);
    expect(profile.market.tick).toBe(1);
    expect(profile.commissions?.[0].runsLeft).toBe(3);
    bankRun(profile, outcome('qualifies', { rounds: 2, kills: 15 }));
    expect(profile.commissions?.[0].runsLeft).toBe(2);
  });

  it('uses round reached for the Bard recruitment trial', () => {
    const profile = newProfile(); profile.rank = 10;
    const result = bankRun(profile, outcome('bard', { rounds: 14, reached: 15, kills: 51, difficulty: 'vigil' }));
    expect(result.recruited).toContain('bard');
  });

  it('offers two affordable threshold upgrades and shows locked room stock', () => {
    const sim = new HordeTowerSim({ hero: 'christian', seed: 71 });
    sim.floorState.clears = 1; sim.round = 1; sim.valor = 1850;
    const rack = sim.interactables.find(i => i.id === 'r_sledge')!;
    const coat = sim.interactables.find(i => i.id === 'offer:0:bw')!;
    expect(rack.zone).toBe(sim.arena.zones?.[0].id);
    expect(hordeInteractionDisplay(sim, rack)).toMatchObject({ cost: WEAPONS.monument_sledge.cost, state: 'available' });
    expect(hordeInteractionDisplay(sim, coat)).toMatchObject({ cost: 900, state: 'available' });
    const door = sim.interactables.find(i => i.kind === 'door' && i.zone === 'bw')!;
    expect(hordeInteractionDisplay(sim, door)?.description).toContain('Stock:');
  });

  it('shows the actually worn forged gear and carry count beside an offered replacement', () => {
    const profile = newProfile();
    profile.stash.push({ uid: 'old-coat', name: 'Old Coat', slot: 'body', rarity: 'rare', ilvl: 8,
      owner: 'christian', level: 5, rerolls: 0, affixes: [{ id: 'hpMul', v: .1 }] });
    profile.equipped.christian.body = 'old-coat';
    const session = beginHordeRun(profile, 'christian', { runId: 'compare' });
    const hooks = createHordeFloorPurchaseHooks(profile, session);
    expect(hooks.describeComparison?.(floorOffer(0, 'offer:0:bw')!)).toBe('Equipped Old Coat: +13% health · Loadout max health 170 → 162 · Carry 1/1000');
    expect(profile.equipped.christian.body).toBe('old-coat');
  });

  it('varies ordinary threat groups and signals their counterplay at wave start', () => {
    class DirectorProbe extends HordeTowerSim {
      mix(round: number, faction: Faction) { return new Map(this.directorComposition(round, faction)); }
    }
    const sim = new DirectorProbe({ hero: 'christian', seed: 71 });
    expect(sim.mix(4, 'orc').get('orc_shieldbearer')).toBeGreaterThan(new Map(compositionFor(4, 'orc')).get('orc_shieldbearer')!);
    expect(sim.mix(6, 'orc').get('orc_archer')).toBeGreaterThan(new Map(compositionFor(6, 'orc')).get('orc_archer')!);
    expect(sim.mix(8, 'servant').get('cultist_invoker')).toBeGreaterThan(new Map(compositionFor(8, 'servant')).get('cultist_invoker')!);
    expect([...sim.mix(10, 'orc')]).toEqual(compositionFor(10, 'orc'));
    sim.round = 10; sim.startRound();
    expect(sim.events.some(event => event.t === 'message' && event.text.includes('Shield Line'))).toBe(true);
  });

  it('smooths the two post-boss waves and preserves the separate late boss curve', () => {
    expect(hpMult(11) / hpMult(10)).toBeCloseTo(1.1);
    expect(hpMult(12) / hpMult(11)).toBeCloseTo(1.1);
    expect(hpMult(24)).toBeCloseTo(bossHpMult(24));
    expect(bossHpMult(20)).toBeCloseTo(4.928);
  });
});
