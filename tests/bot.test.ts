import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { simulateRun, AVERAGE } from '../src/game/bot';
describe('headless playtest bot', () => {
  for (const hero of ['christian', 'wayward', 'natalie'] as const) {
    it(`${hero}: plays rounds without crashing`, () => {
      const start = performance.now();
      const r = simulateRun({
        hero, seed: 7, skill: AVERAGE, maxTime: 60 * 12,
        onProgress: process.env.BANNER_BOT_TRACE === '1' ? (sim, steps) => {
          console.log(JSON.stringify({ hero, steps, time: sim.time, round: sim.round,
            phase: sim.phase, hitstop: sim.hitstop, wallMs: Math.round(performance.now() - start) }));
        } : undefined,
      }, Sim as any);
      console.log(hero, JSON.stringify({ round: r.round, outcome: r.outcome, t: Math.round(r.time), kills: r.kills, valor: r.valor, doors: r.doors, dmgTaken: Math.round(r.stats.damageTaken), pp: r.stats.perfectParries, fin: r.stats.finishers, hp: Math.round(r.hp) }));
      expect(r.nanErr).toBe('');
      expect(r.kills).toBeGreaterThan(10);
    }, 300000); // a 12-minute sim run: >120 s when the box is busy (other playtests running)
  }
});
