// Regression: the Aseel seed 1051 round-5 soft-lock (v0.9 playtest). Hounds that came out of the north alcove of the
// Burned Wing (t_bw_n, a dead end on the bw side of the wall) sat 2 m from the player through the wall, circling for
// ever; the herd skipped big hosts and sent stragglers back to that same alcove. The full seeded run is in
// tests/playtest/regressions.test.ts (PLAYTEST=1).
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';

const DT = 1 / 60;
function setup(n: number) {
  const s = new Sim({ hero: 'aseel', seed: 1051, godMode: true, demo: false }); for (const d of s.arena.doors) if (d.zones.join() === 'ts,ch' || d.zones.join() === 'bw,ts') d.open = true;
  s.skipIntermission(); s.step(DT, emptyCommand()); for (const e of s.aliveEnemies()) s.world.destroy(e); s.world.flush(); s.spawned = s.toSpawn = 999;
  const ti = s.arena.thresholds.findIndex(t => t.id === 't_bw_n'); s.setBarricade(ti, 0);
  s.playerTf.x = 9.3; s.playerTf.z = 4.4; const hs = Array.from({ length: n }, (_, i) => s.spawnEnemy('gray_hound', 7.4 + (i % 3) * 0.6, 1.2 + Math.floor(i / 3) * 0.4));
  for (const e of hs) s.world.get(e, 'enemy')!.state = 'chase';
  return { s, hs, ti };
}
const pin = (s: Sim) => { s.playerTf.x = 9.3; s.playerTf.z = 4.4; };
describe('walled-off enemies (Aseel seed 1051 R5)', () => {
  it('do not circle or swing at a player on the other side of a wall', () => {
    const { s, hs } = setup(3); for (let i = 0; i < 120; i++) { pin(s); s.step(DT, emptyCommand()); }
    for (const e of hs) expect(['circle', 'windup', 'strike']).not.toContain(s.world.get(e, 'enemy')!.state);
  });
  it('a big wedged host is herded to a threshold the path reaches, not back into the dead end', () => {
    const { s, hs } = setup(14); for (let i = 0; i < 50 * 60; i++) { pin(s); s.step(DT, emptyCommand()); }
    expect(s.herds).toBeGreaterThan(0);
    for (const e of hs) { const t = s.world.get(e, 'tf')!; expect(t.x >= 7 && t.x <= 9 && t.z >= 0 && t.z <= 3, `still in the alcove at ${t.x.toFixed(1)},${t.z.toFixed(1)}`).toBe(false); }
  });
  it('a repair never walls an enemy into the window', () => {
    const { s, ti } = setup(0); const th = s.arena.thresholds[ti]; const e = s.spawnEnemy('orc_grunt', 8, 0.5);
    s.setBarricade(ti, 1); const t = s.world.get(e, 'tf')!; expect([t.x, t.z]).not.toEqual([8, 0.5]); expect(Math.hypot(t.x - th.spawn[0], t.z - th.spawn[1])).toBeLessThan(1);
  });
});
