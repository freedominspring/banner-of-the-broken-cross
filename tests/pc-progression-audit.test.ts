import { describe, expect, it } from 'vitest';
import { HordeTowerSim } from '../src/game/horde-tower';
import { gunHandling } from '../src/game/data/weapons';
import { retrainAttributes } from '../src/game/meta/end-level-progression';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { newProfile } from '../src/game/meta/save';
import { ARTS } from '../src/game/meta/skills';

describe('PC progression audit', () => {
  function setup() {
    const profile = newProfile(), guest = newProfile();
    const inventory = new GameplayInventory({ profile, hero: 'christian', save: () => {} });
    const sim = new HordeTowerSim({ ...inventory.options(), hero: 'christian', floorPurchaseHooks: inventory.floorPurchaseHooks });
    inventory.bind(sim);
    return { profile, guest, inventory, sim };
  }

  it('does not give late guests pre-join XP or the host leaderboard record', () => {
    const { guest, inventory, sim } = setup();
    sim.round = 10; sim.stats.roundsSurvived = 9; sim.bonusXp = 4000;
    inventory.registerPlayer(guest, 'natalie');
    inventory.finish(false);
    expect(guest.rank).toBe(1);
    expect(guest.heroes.natalie.xp).toBe(0);
    expect(guest.leaderboards.boards.round).toEqual([]);
  });

  it('counts guest activity across joins, skipping disconnected wave bonuses', () => {
    const { guest, inventory, sim } = setup();
    sim.stats.roundsSurvived = 9; sim.bonusXp = 4000;
    inventory.registerPlayer(guest, 'natalie');
    sim.stats.roundsSurvived++; sim.bonusXp += 200;
    inventory.disconnectPlayer(guest, 'natalie');
    sim.stats.roundsSurvived++; sim.bonusXp += 3000;
    inventory.registerPlayer(guest, 'natalie');
    sim.stats.roundsSurvived++; sim.bonusXp += 200;
    inventory.finish(false);
    expect(guest.heroes.natalie).toMatchObject({ level: 2, xp: 150 });
    expect(guest.stats.bestRound).toBe(2);
    expect(guest.silver).toBe(250 + 2 * 60 + 2 * 4);
    expect(guest.leaderboards.boards.round).toEqual([]);
  });

  it('refunds all assigned attributes once without disturbing mastery or Marks', () => {
    const hero = newProfile().heroes.wayward;
    hero.level = 10; hero.xp = 14; hero.marks = 4; hero.attributePoints = 2;
    hero.attributes = { hp: 2, magic: 0, damage: 1, speed: 4 };
    expect(retrainAttributes(hero)).toBe(7);
    expect(retrainAttributes(hero)).toBe(0);
    expect(hero).toMatchObject({ level: 10, xp: 14, marks: 4, attributePoints: 9, attributes: { hp: 0, magic: 0, damage: 0, speed: 0 } });
  });

  it('makes the first and final Gunnery investments materially change live handling', () => {
    const gunnery = ARTS.filter(art => art.id.startsWith('art_gun'));
    const points = gunnery.reduce((sum, art) => sum + (art.mods.gunnery ?? 0), 0);
    expect(gunHandling(gunnery[0].mods.gunnery ?? 0).reloadMul).toBeLessThan(.98);
    expect(gunHandling(points).reloadMul).toBeLessThan(.9);
    expect(gunHandling(points).damageMul).toBeGreaterThan(1.05);
  });
});
