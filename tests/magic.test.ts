import { describe, expect, it } from 'vitest';
import { MAGIC_MASTERY_CAP, MAGIC_SCHOOLS, HERO_MAGIC_SCHOOLS, magicLevelMultiplier } from '../src/game/data/magic';
import { HERO_IDS } from '../src/game/data/heroes';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';

describe('magic schools and mastery scaling', () => {
  it('gives every hero one named school with two spells', () => {
    expect(new Set(HERO_IDS.map(h => HERO_MAGIC_SCHOOLS[h])).size).toBe(HERO_IDS.length);
    for (const id of Object.values(HERO_MAGIC_SCHOOLS)) expect(MAGIC_SCHOOLS[id].spells).toHaveLength(2);
  });

  it('uses a gradual, capped level curve', () => {
    expect(magicLevelMultiplier(1)).toBe(1);
    expect(magicLevelMultiplier(15)).toBeCloseTo(1.105);
    expect(magicLevelMultiplier(MAGIC_MASTERY_CAP)).toBeCloseTo(1.2175);
    expect(magicLevelMultiplier(999)).toBe(magicLevelMultiplier(MAGIC_MASTERY_CAP));
    expect(magicLevelMultiplier(0)).toBe(1);
  });

  it('applies the school level to spell damage while leaving the level-one baseline intact', () => {
    const damageAt = (heroLevel: number) => {
      const sim = new Sim({ hero: 'christian', heroLevel, seed: 12, godMode: true });
      sim.skipIntermission(); sim.step(1 / 60, emptyCommand());
      const e = sim.spawnEnemy('orc_grunt', sim.playerTf.x, sim.playerTf.z + 4);
      const actor = sim.world.get(e, 'actor')!; const before = actor.hp;
      sim.damageEnemy(e, 10, { source: 'magic', fromX: sim.playerTf.x, fromZ: sim.playerTf.z });
      return before - actor.hp;
    };
    expect(damageAt(1)).toBeCloseTo(10);
    expect(damageAt(30) / damageAt(1)).toBeCloseTo(1.2175, 3);
  });
});
