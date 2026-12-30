import { describe, expect, it } from 'vitest';
import { applyCompanionLoadout, compTf, hitCompanion, spawnCompanions } from '../src/game/companions';
import { HERO_IDS } from '../src/game/data/heroes';
import { EXECUTION_UNLOCK_LEVELS, getExecutionStatus } from '../src/game/execution';
import { HordeTowerSim } from '../src/game/horde-tower';
import { STAIR } from '../src/game/horde-tower-map';
import { newProfile } from '../src/game/meta/save';
import { giveWeapon } from '../src/game/player';
import { playerModelMotion } from '../src/game/render/model-motion';
import { Sim } from '../src/game/sim';
import { emptyCommand, type PlayerCommand } from '../src/game/types';

const DT = 1 / 60;
const execute = () => ({ ...emptyCommand(), execution: true });
function setup(heroLevel = 5, godMode = true) {
  const sim = new Sim({ hero: 'christian', heroLevel, seed: 19, godMode });
  sim.round = 2; sim.phase = 'combat'; sim.spawnTimer = 10000; sim.toSpawn = 100;
  return sim;
}
function target(sim: Sim, dx: number, dz: number, id: 'orc_grunt' | 'masked_eight' = 'orc_grunt', elite = false) {
  const e = sim.spawnEnemy(id, sim.playerTf.x + dx, sim.playerTf.z + dz, { elite });
  const actor = sim.world.get(e, 'actor')!;
  actor.hp = actor.maxHp = 1000; actor.bound = 10000;
  return e;
}
function streak(sim: Sim, count = 5, companion = -1) {
  for (let i = 0; i < count; i++) {
    const e = target(sim, 8 + i * .1, 2);
    expect(sim.damageEnemy(e, 10000, { source: 'gun', companion, ignoreBlock: true })).toBe(true);
  }
  sim.drain();
}
function tick(sim: Sim, steps: number, primary?: PlayerCommand, guest?: PlayerCommand) {
  for (let i = 0; i < steps; i++) sim.step(DT, i === 0 ? primary ?? emptyCommand() : emptyCommand(), i === 0 ? guest ?? emptyCommand() : emptyCommand());
}
const dead = (sim: Sim, entity: number) => !sim.world.isAlive(entity) || sim.world.get(entity, 'actor')!.dead;

describe('personal melee Execution streak', () => {
  it('has distinct unlock levels and requires Christian Mastery 5 and five owned kills', () => {
    expect(EXECUTION_UNLOCK_LEVELS.christian).toBe(5);
    expect(new Set(HERO_IDS.map(hero => EXECUTION_UNLOCK_LEVELS[hero])).size).toBe(HERO_IDS.length);
    const sim = setup(4);
    const e = target(sim, 0, 2);
    streak(sim, 4);
    expect(getExecutionStatus(sim.player, 5).ready).toBe(false);
    streak(sim, 1);
    expect(getExecutionStatus(sim.player, 4)).toMatchObject({ ready: false, kills: 5, maxTargets: 1 });
    tick(sim, 20, execute());
    expect(dead(sim, e)).toBe(false);
    expect(getExecutionStatus(sim.player, 5).ready).toBe(true);
    sim.opts.heroLevel = 5;
    tick(sim, 1, execute());
    expect(sim.player.execution).toBeDefined();
    expect(dead(sim, e)).toBe(false);
    tick(sim, 40);
    expect(dead(sim, e)).toBe(true);
    expect(getExecutionStatus(sim.player, 5).kills).toBe(0);
  });

  it('resolves each tempered strike separately through its authored animation and genuine death path', () => {
    const sim = setup();
    sim.player.signatureTier = 1;
    expect(giveWeapon(sim, sim.player, 'warden_sword')).toBe(true);
    sim.player.spoils[sim.player.meleeSlot]!.tier = 3;
    streak(sim);
    const enemies = [[0, 1.5], [.6, 1.7], [-.7, 1.8], [1.2, 1.8], [-1.5, 1.7]]
      .map(([x, z], index) => target(sim, x, z, 'orc_grunt', index === 1));
    const first = sim.stats.meleeKills;
    expect(getExecutionStatus(sim.player, 5).maxTargets).toBe(4);
    tick(sim, 1, execute());
    const stages = new Map<number, string>();
    const framesWithDeaths: number[] = [];
    for (let frame = 0; frame < 130 && sim.player.execution; frame++) {
      const chain = sim.player.execution;
      const motion = playerModelMotion(sim.player, false);
      stages.set(chain.index, motion.anim);
      tick(sim, 1);
      const events = sim.drain().filter(event => event.t === 'enemyDeath');
      expect(events.length).toBeLessThanOrEqual(1);
      if (events.length) framesWithDeaths.push(frame);
    }
    expect(framesWithDeaths).toHaveLength(4);
    expect([...stages.values()]).toEqual(['light1', 'light2', 'light3', 'light4']);
    expect(enemies.filter(e => dead(sim, e))).toHaveLength(4);
    expect(sim.stats.meleeKills - first).toBe(4);
    expect(getExecutionStatus(sim.player, 5).kills).toBe(0);
  });

  it('keeps a full streak without a legal target and rechecks range at contact', () => {
    const sim = setup();
    streak(sim);
    const boss = target(sim, 0, 2, 'masked_eight');
    const remote = target(sim, 0, 8);
    tick(sim, 1, execute());
    expect(sim.player.execution).toBeUndefined();
    expect(getExecutionStatus(sim.player, 5).ready).toBe(true);
    expect(dead(sim, boss) || dead(sim, remote)).toBe(false);
    const e = target(sim, 0, 1.8);
    tick(sim, 1, execute());
    expect(sim.player.execution).toBeDefined();
    sim.world.get(e, 'tf')!.z += 12;
    tick(sim, 40);
    expect(dead(sim, e)).toBe(false);
    expect(dead(sim, boss)).toBe(false);
  });

  it('keeps P1, P2 and AI streaks independent and resets only the human who loses HP', () => {
    const sim = setup(5, false), profile = newProfile();
    profile.heroes.natalie.level = 8;
    spawnCompanions(sim, [{ hero: 'natalie', level: 8, human: true }, { hero: 'wayward', level: 12 }]);
    const [guest, ai] = sim.companions;
    expect(applyCompanionLoadout(sim, guest, profile)).toBe(true);
    const caster = guest.nativeCaster!;
    streak(sim, 5, ai.slot);
    expect(getExecutionStatus(sim.player, 5).kills).toBe(0);
    expect(getExecutionStatus(caster, 8).kills).toBe(0);
    streak(sim, 5);
    streak(sim, 5, guest.slot);
    const p1 = sim.playerTf, p2 = compTf(sim, guest);
    Object.assign(p2, { x: p1.x, z: p1.z + 7 });
    const e = target(sim, 0, 8.5);
    tick(sim, 1, emptyCommand(), execute());
    expect(sim.player.execution).toBeUndefined();
    expect(caster.execution).toBeDefined();
    tick(sim, 40);
    expect(dead(sim, e)).toBe(true);
    expect(getExecutionStatus(caster, 8).kills).toBe(0);
    expect(getExecutionStatus(sim.player, 5).ready).toBe(true);
    streak(sim, 3, guest.slot);
    hitCompanion(sim, guest, 10, p2.x, p2.z - 2, 0, { unblockable: true });
    expect(getExecutionStatus(caster, 8).kills).toBe(0);
    expect(getExecutionStatus(sim.player, 5).ready).toBe(true);
    sim.hitPlayer(null, 10, { fromX: p1.x, fromZ: p1.z + 2, unblockable: true });
    expect(getExecutionStatus(sim.player, 5).kills).toBe(0);
  });

  it('rejects a vertical overlap on another actual Horde floor', () => {
    const sim = new HordeTowerSim({ hero: 'christian', heroLevel: 5, seed: 19, startValor: 10000, godMode: true });
    sim.stats.roundsSurvived = 12; sim.phase = 'intermission'; sim.phaseT = 10000;
    const p = sim.playerTf;
    const downstairs = target(sim, 0, 2);
    const victim = sim.world.get(downstairs, 'tf')!;
    streak(sim);
    Object.assign(p, { x: STAIR.x, px: STAIR.x, z: STAIR.landing, pz: STAIR.landing });
    expect(sim.beginStair(1)).toBe(true);
    for (const [x, z] of [[8, -54], [-8, -54], [-8, -22]]) {
      for (let i = 0; i < 620; i++) {
        const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
        if (d < .04) break;
        const gain = Math.min(1, d / (5 * DT));
        sim.step(DT, { ...emptyCommand(), moveX: -dx / d * gain, moveY: dz / d * gain });
      }
    }
    expect(sim.entityFloor(sim.player.e)).toBe(1);
    Object.assign(p, { x: victim.x, px: victim.x, z: victim.z - 1.7, pz: victim.z - 1.7 });
    tick(sim, 1, execute());
    expect(sim.player.execution).toBeUndefined();
    expect(getExecutionStatus(sim.player, 5).ready).toBe(true);
    expect(dead(sim, downstairs)).toBe(false);
  });
});
