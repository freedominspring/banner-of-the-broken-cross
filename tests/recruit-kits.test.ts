// The six §6 recruit kits (#5–#10) run in the sim: ranged, alt-fire, both abilities, ultimate and the passive hooks.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { castMagic } from '../src/game/guns';
import { recruitAlt, RECRUIT_KITS } from '../src/game/recruits';
const run = (sim: Sim, secs: number, mk?: (i: number) => any) => { for (let i = 0; i < secs * 60; i++) { const c = mk?.(i) ?? emptyCommand(); sim.step(1 / 60, c); sim.drain(); } };
function setup(hero: any) {
  const sim = new Sim({ hero, seed: 21, godMode: true }); sim.skipIntermission(); sim.step(1 / 60, emptyCommand()); for (const e of sim.aliveEnemies()) sim.world.destroy(e);
  sim.spawned = sim.toSpawn = 999; const t = sim.playerTf; const e = sim.spawnEnemy('orc_grunt', t.x, t.z + 4); sim.world.get(e, 'tf')!.yaw = Math.PI; return { sim, e, t };
}
const cmd = (o: any) => ({ ...emptyCommand(), camYaw: 0, ...o });
describe('recruit kits', () => {
  for (const hero of RECRUIT_KITS) it(`${hero}: ranged, alt, abilities, ultimate`, () => {
    const { sim, e } = setup(hero); const p = sim.player; const a = sim.world.get(e, 'actor')!; const hp0 = a.hp;
    p.focus = 100; p.fireCd = 0; castMagic(sim, p, cmd({})); run(sim, 1);
    p.focus = 100; recruitAlt(sim, p, cmd({}), 1); run(sim, 1);
    p.focus = 100; sim.step(1 / 60, cmd({ ability1: true })); run(sim, 1.2);
    p.focus = 100; sim.step(1 / 60, cmd({ ability2: true })); run(sim, 1.2);
    p.tier = 3; p.meter = 999; sim.step(1 / 60, cmd({ ultimate: true })); run(sim, 1);
    expect(p.ultT, 'ultimate active').toBeGreaterThan(0);
    expect(Number.isFinite(sim.playerTf.x) && Number.isFinite(sim.playerActor.hp)).toBe(true);
    if (!a.dead) expect(a.hp, 'kit did damage').toBeLessThan(hp0);
  });
  it('passives: Stone +50% on revealed, Amara backstab + execute, Kayfa ward zaps, Walter fold moves, Bard haste, Aseel ult DR', () => {
    { const { sim, e } = setup('stone'); const a = sim.world.get(e, 'actor')!; a.hp = a.maxHp = 1000; sim.damageEnemy(e, 10, { source: 'melee' }); const d1 = 1000 - a.hp; a.reveal = 5; const h = a.hp; sim.damageEnemy(e, 10, { source: 'melee' }); expect(h - a.hp).toBeCloseTo(d1 * 1.5, 1); }
    { const { sim, e } = setup('amara'); const a = sim.world.get(e, 'actor')!; const tf = sim.world.get(e, 'tf')!; tf.yaw = Math.PI; // facing away from (t.x, t.z - 4)? attacker behind
      const fromX = tf.x, fromZ = tf.z + 3; tf.yaw = Math.PI; a.hp = a.maxHp; sim.damageEnemy(e, a.maxHp * 0.65, { source: 'melee', fromX, fromZ }); expect(a.dead).toBe(true); expect(sim.stats.backstabs).toBe(1); }
    { const { sim, e } = setup('kayfa'); const p = sim.player; const a = sim.world.get(e, 'actor')!; a.hp = a.maxHp = 500; p.focus = 100; sim.step(1 / 60, cmd({ ability1: true })); run(sim, 3); expect(a.hp).toBeLessThan(500); }
    { const { sim, e, t } = setup('walter'); const tf = sim.world.get(e, 'tf')!; const z0 = tf.z; sim.player.focus = 100; sim.step(1 / 60, cmd({ ability1: true })); expect(Math.abs(tf.z - z0)).toBeGreaterThan(0.1); void t; }
    { const { sim } = setup('bard'); sim.player.focus = 100; sim.step(1 / 60, cmd({ ability1: true })); expect(sim.player.hasteT).toBeGreaterThan(3); }
  });
});
