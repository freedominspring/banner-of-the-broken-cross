import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
describe('sim smoke', () => {
  it('runs round 1 with an idle player', () => {
    const sim = new Sim({ hero: 'christian', godMode: true });
    for (let i = 0; i < 60 * 40; i++) sim.step(1 / 60, emptyCommand());
    expect(sim.round).toBe(1);
    expect(sim.aliveEnemies().length).toBeGreaterThan(0);
  });
});
