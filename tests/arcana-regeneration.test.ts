import { describe, expect, it } from 'vitest';
import { arcanaHealthRegenFraction, regenerateArcanaHealth } from '../src/game/arcana-regeneration';
import { applyCompanionLoadout, compActor, compTf, spawnCompanions } from '../src/game/companions';
import { HordeTowerSim } from '../src/game/horde-tower';
import { STAIR } from '../src/game/horde-tower-map';
import { simOptionsFor } from '../src/game/meta/loadout';
import { newProfile } from '../src/game/meta/save';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';

const wounded = () => ({ team: 0 as const, dead: false, maxHp: 100, hp: 50 });
const silenceWaves = (sim: Sim) => { sim.phase = 'combat'; sim.round = 2; sim.spawnTimer = 10000; sim.toSpawn = 10000; };

describe('passive Arcana health regeneration', () => {
  it('gives 0.02% max HP/s at zero points, 0.043% at one, and caps at 0.25% at ten', () => {
    expect(arcanaHealthRegenFraction(0)).toBeCloseTo(0.0002, 10);
    expect(arcanaHealthRegenFraction(1)).toBeCloseTo(0.00043, 10);
    expect(arcanaHealthRegenFraction(10)).toBeCloseTo(0.0025, 10);
    expect(arcanaHealthRegenFraction(120)).toBe(arcanaHealthRegenFraction(10));
    expect(arcanaHealthRegenFraction(NaN)).toBe(arcanaHealthRegenFraction(0));
    const low = wounded(), capped = wounded();
    regenerateArcanaHealth(low, 0, 60);
    regenerateArcanaHealth(capped, 120, 60);
    expect(low.hp).toBeCloseTo(51.2);
    expect(capped.hp).toBeCloseTo(65);
  });

  it('caps at full health and ignores enemies, defeated bodies, and paused time', () => {
    const actor = { ...wounded(), hp: 99 };
    const enemy = { ...wounded(), team: 1 as const }, dead = { ...wounded(), dead: true }, out = { ...wounded(), hp: 0 }, paused = wounded();
    regenerateArcanaHealth(actor, 10, 60);
    regenerateArcanaHealth(enemy, 10, 60);
    regenerateArcanaHealth(dead, 10, 60);
    regenerateArcanaHealth(out, 10, 60);
    regenerateArcanaHealth(paused, 10, 0);
    expect(actor.hp).toBe(100);
    expect([enemy.hp, dead.hp, out.hp, paused.hp]).toEqual([50, 50, 0, 50]);
  });

  it('uses actual profile values for P1, P2 and AI at the normal simulation entry point', () => {
    const host = newProfile(), guest = newProfile();
    host.rank = 12; host.companions = ['natalie'];
    host.heroes.christian.attributes.magic = 1;
    host.heroes.natalie.attributes.magic = 10;
    guest.heroes.edmund.attributes.magic = 5;
    const sim = new Sim({ hero: 'christian', ...simOptionsFor(host, 'christian') });
    spawnCompanions(sim, [{ hero: 'edmund', level: 1, human: true }]);
    const [ai, playerTwo] = sim.companions;
    expect(applyCompanionLoadout(sim, playerTwo, guest)).toBe(true);
    const actors = [sim.playerActor, compActor(sim, playerTwo), compActor(sim, ai)];
    actors.forEach(actor => { actor.hp = actor.maxHp / 2; });
    const enemy = sim.spawnEnemy('orc_grunt', 35, 35);
    const enemyBody = sim.world.get(enemy, 'actor')!;
    enemyBody.hp = enemyBody.maxHp / 2;
    const before = enemyBody.hp;
    silenceWaves(sim);
    sim.step(.5);
    for (const [index, points] of [1, 5, 10].entries()) {
      const actor = actors[index];
      expect(actor.hp / actor.maxHp - .5).toBeCloseTo(.5 * arcanaHealthRegenFraction(points), 10);
    }
    expect(enemyBody.hp).toBe(before);
  });

  it('skips downed and spectator states even if a positive HP value remains', () => {
    const sim = new Sim({ hero: 'christian', companions: [{ hero: 'natalie', level: 1, arcana: 10 }, { hero: 'edmund', level: 1, arcana: 10 }] });
    silenceWaves(sim);
    sim.player.state = 'dead'; sim.playerActor.hp = 0;
    const [down, watching] = sim.companions;
    down.state = 'downed'; down.downT = 60; watching.spectator = true;
    compActor(sim, down).hp = 1;
    compActor(sim, watching).hp = 20;
    sim.step(.5);
    expect(sim.playerActor.hp).toBe(0);
    expect(compActor(sim, down).hp).toBe(1);
    expect(compActor(sim, watching).hp).toBe(20);
  });

  it('does not multiply the rate when two Horde floors tick in the same frame', () => {
    const sim = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000, godMode: true });
    sim.stats.roundsSurvived = 12;
    silenceWaves(sim);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    const guest = sim.companions[0], profile = newProfile();
    profile.heroes.natalie.attributes.magic = 10;
    expect(applyCompanionLoadout(sim, guest, profile)).toBe(true);
    const place = (x: number, z: number) => Object.assign(sim.playerTf, { x, z, px: x, pz: z });
    place(STAIR.x, STAIR.landing);
    Object.assign(compTf(sim, guest), { x: 0, px: 0, z: -20, pz: -20 });
    expect(sim.beginStair(1)).toBe(true);
    const dt = 1 / 30;
    for (const [x, z] of [[STAIR.x, STAIR.turn - 2], [-STAIR.x, STAIR.turn - 2], [-STAIR.x, STAIR.landing]]) {
      for (let i = 0; i < 15 / dt; i++) {
        const dx = x - sim.playerTf.x, dz = z - sim.playerTf.z, distance = Math.hypot(dx, dz);
        if (distance <= .045) break;
        const speed = Math.min(1, distance / (6 * dt));
        sim.step(dt, { ...emptyCommand(), moveX: -dx / distance * speed, moveY: dz / distance * speed });
      }
    }
    expect(sim.entityFloor(sim.player.e)).toBe(1);
    expect(sim.entityFloor(guest.e)).toBe(0);
    const player = sim.playerActor, playerTwo = compActor(sim, guest);
    player.hp = player.maxHp / 2;
    playerTwo.hp = playerTwo.maxHp / 2;
    sim.step(dt);
    expect(player.hp / player.maxHp - .5).toBeCloseTo(dt * arcanaHealthRegenFraction(0), 10);
    expect(playerTwo.hp / playerTwo.maxHp - .5).toBeCloseTo(dt * arcanaHealthRegenFraction(10), 10);
  });
});
