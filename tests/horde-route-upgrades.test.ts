import { describe, expect, it, vi } from 'vitest';
import { Sim } from '../src/game/sim';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor, FLOOR_HEIGHT } from '../src/game/horde-tower-map';
import { MASK_RETURN_PAIRS, maskReinforcements, maskThreatBudget } from '../src/game/horde-mask-plan';
import { extractAtBronzeDoors, hordeExtractionOffer, type HordeExtractionChoice } from '../src/game/horde-extraction';
import { nearestFullHordeLoot, requestFullHordeLoot, type HordeLootChoice } from '../src/game/horde-loot-choice';
import { roomHazardPhase } from '../src/game/horde-floor-layout';
import { setDoorOpen } from '../src/game/map';
import { emptyCommand } from '../src/game/types';
import type { Item } from '../src/game/meta/loot';
import { joinCoopCompanion } from '../src/game/companions';

describe('returning Masked Eight in Horde', () => {
  it('keeps Wave 10 and the opt-in full-return Omen, with a lighter normal Wave 20 pool', () => {
    const wave10 = new Sim({ hero: 'christian', startRound: 10 });
    const wave20 = new Sim({ hero: 'christian', startRound: 20 });
    const allEight = new Sim({ hero: 'christian', startRound: 20, omens: ['all_eight'] });
    for (const sim of [wave10, wave20, allEight]) sim.startRound();
    expect(wave10.toSpawn).toBe(22);
    expect(wave10.bossMax / 8).toBe(295);
    expect(wave20.toSpawn).toBe(8 + maskReinforcements(20));
    expect(wave20.bossMax / 8).toBe(Math.round(allEight.bossMax / 16));
    for (let i = 0; i < 20; i++) {
      wave10.stepDirector(2);
      allEight.stepDirector(2);
    }
    expect(wave10.aliveEnemies()).toHaveLength(4);
    expect(allEight.aliveEnemies().filter(e => allEight.world.get(e, 'enemy')?.mask)).toHaveLength(8);
  });

  it.each([false, true])('announces each pair and queues support under a single threat cap (co-op %s)', coop => {
    const sim = new HordeTowerSim({ hero: 'christian', startRound: 20, seed: 8, godMode: true });
    if (coop) joinCoopCompanion(sim, { hero: 'natalie', level: 6 });
    sim.startRound();
    const observedGroups: string[][] = [];
    let supports = 0;
    for (let i = 0; i < 160 && sim.phase === 'combat'; i++) {
      sim.stepDirector(2);
      const alive = sim.aliveEnemies();
      const masks = alive.filter(e => sim.world.get(e, 'enemy')!.mask);
      const reinforcements = alive.filter(e => !masks.includes(e));
      const threats = alive.reduce((total, e) => {
        const enemy = sim.world.get(e, 'enemy')!;
        return total + (enemy.mask || enemy.elite || enemy.def.elite ? 2 : 1);
      }, 0);
      expect(threats).toBeLessThanOrEqual(maskThreatBudget(sim.companions.length));
      expect(masks.length).toBeLessThanOrEqual(2);
      if (masks.length) expect(reinforcements).toHaveLength(0);
      if (masks.length === 2) {
        observedGroups.push(masks.map(e => sim.world.get(e, 'enemy')!.mask!));
        masks.forEach(e => sim.damageEnemy(e, 10_000, { source: 'magic', ignoreBlock: true }));
      }
      if (reinforcements.length && i % 3 === 0) {
        supports += reinforcements.length;
        reinforcements.forEach(e => sim.damageEnemy(e, 10_000, { source: 'magic', ignoreBlock: true }));
      }
    }
    expect(observedGroups).toEqual(MASK_RETURN_PAIRS.map(pair => [...pair.masks]));
    expect(supports).toBe(sim.toSpawn - 8);
    expect(sim.bossAlive).toBe(0);
    expect(sim.bossTotal).toBe(0);
    expect(sim.stats.roundsSurvived).toBe(20);
  });

  it('interrupts a mask windup, reveals it once, and increases damage during that opening', () => {
    const sim = new Sim({ hero: 'christian', startRound: 20 });
    sim.startRound(); sim.stepDirector(2);
    const mask = sim.aliveEnemies()[0], en = sim.world.get(mask, 'enemy')!, actor = sim.world.get(mask, 'actor')!;
    const before = actor.hp;
    sim.damageEnemy(mask, 20, { source: 'melee', heavy: true, ignoreBlock: true });
    const ordinary = before - actor.hp;
    en.state = 'windup'; en.t = .5;
    const atWindup = actor.hp;
    sim.damageEnemy(mask, 20, { source: 'melee', heavy: true, ignoreBlock: true });
    expect(en.state).toBe('stagger');
    expect(actor.reveal).toBeGreaterThan(2);
    expect(atWindup - actor.hp).toBeGreaterThan(ordinary * 1.3);
    expect(sim.drain().some(event => event.t === 'message' && event.text.includes('mask exposed'))).toBe(true);
  });
});

describe('tower route decisions and extraction', () => {
  it('forecasts the next wave and distinct objectives on both gate sides before spending', () => {
    const sim = new HordeTowerSim({ hero: 'christian', seed: 7, startValor: 4000 });
    sim.round = 3; sim.stats.roundsSurvived = 3;
    const up = sim.interactables.find(i => i.ref === 'up')!;
    const down = sim.interactables.find(i => i.ref === 'down')!;
    const upPrompt = sim.towerPrompt(up)!, downPrompt = sim.towerPrompt(down)!;
    expect(upPrompt.text).toContain('Wave 4 · Shield Line');
    expect(upPrompt.text).toContain('Witness Cache');
    expect(downPrompt.text).toContain('Mason’s Cache');
    expect(upPrompt.cost).toBe(1250);
    expect(sim.valor).toBe(4000);
  });

  it('counts three distinct vented enemies and awards the named cache once', () => {
    const sim = new HordeTowerSim({ hero: 'christian', seed: 71, godMode: true });
    sim.floor = -3;
    sim.floors.set(-3, sim.newState(buildTowerFloor(-3, 71)));
    sim.useArena(sim.floorState.arena);
    sim.arena.doors.forEach((_, index) => setDoorOpen(sim.arena, index, true));
    sim.startRound(); sim.spawnTimer = 1000;
    sim.playerTf.y = sim.playerTf.py = sim.floor * FLOOR_HEIGHT;
    const vent = sim.arena.hordeHazards![0];
    for (let t = 0; roomHazardPhase(vent, t) !== 'active'; t += .05) sim.time = t + .05;
    const first = sim.spawnEnemy('orc_grunt', vent.x, vent.z);
    sim.step(.01, emptyCommand()); sim.step(.01, emptyCommand());
    expect(sim.routeProgress().progress).toBe(1);
    expect(sim.world.get(first, 'actor')!.stun).toBeGreaterThan(0);
    sim.spawnEnemy('orc_grunt', vent.x, vent.z); sim.spawnEnemy('orc_grunt', vent.x, vent.z);
    sim.step(.01, emptyCommand());
    expect(sim.routeProgress()).toMatchObject({ name: 'Vent Ward', done: true, progress: 3 });
    expect(sim.stats.contractsCompleted).toBe(1);
    expect(sim.drain().some(event => event.t === 'message' && event.text.includes('Vent Ward Cache'))).toBe(true);
    sim.spawnEnemy('orc_grunt', vent.x, vent.z); sim.step(.01, emptyCommand());
    expect(sim.stats.contractsCompleted).toBe(1);
  });

  it('offers exact slot choices at Wave 5 and Rare at Wave 10, and rejects a stale modal', () => {
    const sim = new Sim({ hero: 'christian' });
    sim.extractionMilestoneClaimed = () => false;
    const onChoice = vi.fn<(choice: HordeExtractionChoice) => void>();
    sim.onExtractionChoice = onChoice;
    sim.stats.roundsSurvived = 5; sim.extractOpen = true;
    expect(hordeExtractionOffer(sim)).toHaveLength(6);
    extractAtBronzeDoors(sim);
    const early = onChoice.mock.calls[0][0];
    expect(early.choices[0]).toMatchObject({ round: 5, rarity: 'uncommon' });
    expect(sim.outcome).toBeNull();
    sim.stats.roundsSurvived = 10;
    sim.extractionMilestoneClaimed = round => round === 10;
    expect(hordeExtractionOffer(sim)[0]).toMatchObject({ round: 5, rarity: 'uncommon' });
    sim.extractionMilestoneClaimed = () => false;
    expect(early.extract('body')).toBe(false);
    extractAtBronzeDoors(sim);
    const later = onChoice.mock.calls[1][0];
    expect(later.extract('hands')).toBe(true);
    expect(later.extract('feet')).toBe(false);
    expect(sim.outcome).toBe('extracted');
    expect(sim.extractionMilestone).toEqual({ round: 10, rarity: 'rare', slot: 'hands' });
  });

  it('makes full ground loot actionable only for its owner and consumes it only after a successful choice', () => {
    const sim = new Sim({ hero: 'christian' });
    sim.primaryProfileId = 'host';
    const owned: Item = { uid: 'pickup', name: 'Found coat', owner: 'christian', slot: 'body', rarity: 'common', ilvl: 4, affixes: [], level: 0, rerolls: 0 };
    const onChoice = vi.fn<(choice: HordeLootChoice) => void>();
    sim.onFullLootChoice = onChoice;
    sim.onInventoryPickup = () => 'full';
    const apply = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    sim.resolveFullLoot = apply;
    sim.receiveInventoryLoot(owned, { hero: 'christian', companion: -1, profileId: 'host' });
    sim.stepPickups(.01);
    const found = nearestFullHordeLoot(sim)!;
    expect(found.item).toBe(owned);
    expect(requestFullHordeLoot(sim, sim.player, found.e)).toBe(true);
    const choice = onChoice.mock.calls[0][0];
    expect(choice.resolve({ swapUid: 'unset' })).toBe(false);
    expect(nearestFullHordeLoot(sim)?.item).toBe(owned);
    expect(choice.resolve('salvage')).toBe(true);
    expect(choice.resolve('salvage')).toBe(false);
    expect(nearestFullHordeLoot(sim)).toBeUndefined();
  });
});
