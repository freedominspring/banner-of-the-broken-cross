// Bot playtest found stragglers wedged far from the player (soft-lock). The director herds them back in.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
describe('anti-soft-lock', () => {
  it('a wedged last enemy is walked back in through the threshold nearest the player', () => {
    const sim = new Sim({ hero: 'christian', seed: 11, godMode: true }); sim.skipIntermission(); sim.step(1 / 60, emptyCommand());
    for (const e of sim.aliveEnemies()) sim.world.destroy(e);
    sim.spawned = sim.toSpawn; const e = sim.spawnEnemy('orc_shieldbearer', -24, 65); const tf = sim.world.get(e, 'tf')!; const pt = sim.playerTf;
    const d0 = Math.hypot(tf.x - pt.x, tf.z - pt.z); let msg = false;
    for (let t = 0; t < 50 && !msg; t += 1 / 30) { tf.x = -24; tf.z = 65; sim.step(1 / 30, emptyCommand()); msg = sim.drain().some(ev => ev.t === 'message' && /come hunting/.test(ev.text)); }
    expect(msg).toBe(true); expect(Math.hypot(tf.x - pt.x, tf.z - pt.z)).toBeLessThan(d0 - 20);
  });
});
describe('barricades are not an exit', () => {
  it('running and jumping at a window never puts the player inside or beyond the barricade', async () => {
    const { Sim } = await import('../src/game/sim'); const { emptyCommand } = await import('../src/game/types');
    const s = new Sim({ hero: 'edmund', seed: 5, godMode: true }); const th = s.arena.thresholds.find(t => t.id === 't_bw_w')!;
    for (const seg of [5, 0]) { s.setBarricade(s.arena.thresholds.indexOf(th), seg); const t = s.playerTf; t.x = t.px = th.inner[0]; t.z = t.pz = th.inner[1];
      const yaw = Math.atan2(th.spawn[0] - th.inner[0], th.spawn[1] - th.inner[1]);
      for (let i = 0; i < 240; i++) { const c = { ...emptyCommand(), camYaw: yaw, moveY: 1, jump: i % 20 === 0 }; s.step(1 / 60, c); s.drain();
        const [x0, z0, x1, z1] = th.barricade; expect(t.x > x0 && t.x < x1 && t.z > z0 && t.z < z1, `inside at seg ${seg}`).toBe(false); expect(t.x).toBeGreaterThan(x0 - 0.01); } }
  });
});
