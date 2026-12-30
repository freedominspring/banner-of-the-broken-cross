import { expect, it } from 'vitest';
import { Grid } from '../src/engine/grid';
import { joinCoopCompanion, compTf } from '../src/game/companions';
import type { EnemyId } from '../src/game/data/enemies';
import { HordeTowerSim } from '../src/game/horde-tower';
import { emptyCommand, type Transform } from '../src/game/types';

const DT = 1 / 30;
const SHUTTER_Z = 6;
const OPEN_END_Z = 9;

function place(t: Transform, x: number, z: number) {
  Object.assign(t, { x, px: x, z, pz: z, y: 0, py: 0, vx: 0, vy: 0, vz: 0 });
}

function room(closed: boolean) {
  const sim = new HordeTowerSim({ hero: 'christian', seed: 71, godMode: true, startValor: 50_000 });
  const grid = new Grid(-22, -19, 44, 38);
  grid.fill(-18, -13, 18, 14, i => { grid.solid[i] = 0; grid.navCost[i] = 1; grid.zone[i] = 0; });
  grid.fill(0, -13, 1, closed ? 14 : SHUTTER_Z, i => { grid.solid[i] = 9; grid.navCost[i] = 0; });
  grid.fill(0, OPEN_END_Z, 1, 14, i => { grid.solid[i] = 9; grid.navCost[i] = 0; });
  const arena = sim.arena;
  arena.grid = grid;
  arena.doors = closed ? [{ id: 'fixture-gate', name: 'Fixture Gate', material: 'wood', cost: 0,
    rect: [0, SHUTTER_Z, 1, OPEN_END_Z], zones: ['bw', 'ts'], theme: 'test', color: [1, 1, 1], open: false }] : [];
  // Previously the director could send a waiting enemy here after 45 seconds.
  arena.thresholds = [{ id: 'fixture-wrong-side', zone: 'bw', spawn: [10, -5], inner: [9, -5],
    barricade: [10, -5, 11, -4], segments: 0, maxSegments: 5, faction: 'any' }];
  sim.useArena(arena);
  sim.startRound();
  sim.spawnTimer = 10_000;
  return sim;
}

function enemy(sim: HordeTowerSim, id: EnemyId, elite = false) {
  const e = sim.spawnEnemy(id, -.75, -5, { elite });
  sim.world.flush();
  const tf = sim.world.get(e, 'tf')!;
  const state = sim.world.get(e, 'enemy')!;
  Object.assign(state, { state: 'chase', t: 0 });
  return { e, tf, state };
}

function recordStep(sim: HordeTowerSim, tf: Transform, speed: number) {
  const { x, z } = tf;
  sim.step(DT, emptyCommand(), emptyCommand());
  const displacement = Math.hypot(tf.x - x, tf.z - z);
  expect(displacement, `spawned enemy jumped from (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeLessThanOrEqual(speed * DT + .04);
  if (x < 0 && tf.x >= 0 || x <= 1 && tf.x > 1) {
    expect(tf.z, 'must cross through the doorway').toBeGreaterThan(SHUTTER_Z);
    expect(tf.z, 'must cross through the doorway').toBeLessThan(OPEN_END_Z);
  }
}

it('routes a close ranged enemy around a wall to its actual P2 target', () => {
  const sim = room(false);
  place(sim.playerTf, -15, -6);
  const guest = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
  place(compTf(sim, guest), 1.9, -5);
  const foe = enemy(sim, 'orc_archer');
  expect(sim.arena.grid.los(foe.tf.x, foe.tf.z, 1.9, -5)).toBe(false);
  expect(Math.hypot(1.9 - foe.tf.x, -5 - foe.tf.z)).toBeLessThan(3.5);
  let sawDoorway = false, foundGuest = false;
  for (let i = 0; i < 22 / DT; i++) {
    recordStep(sim, foe.tf, foe.state.speed);
    sawDoorway ||= foe.tf.z > SHUTTER_Z - .3;
    foundGuest ||= sawDoorway && ['aim', 'strike'].includes(foe.state.state)
      && foe.state.tgt === guest.slot && sim.arena.grid.los(foe.tf.x, foe.tf.z, 1.9, -5);
    if (foundGuest) break;
  }
  expect(sawDoorway).toBe(true);
  expect(foundGuest).toBe(true);
});

it('does not relocate a waiting enemy through a closed gate and walks it through after the gate opens', () => {
  const sim = room(true);
  place(sim.playerTf, 6, -5);
  const foe = enemy(sim, 'orc_grunt');
  sim.spawned = sim.toSpawn;
  for (let i = 0; i < 52 / DT; i++) {
    recordStep(sim, foe.tf, foe.state.speed);
    expect(foe.tf.x).toBeLessThan(0);
    expect(foe.state.state).not.toBe('windup');
  }
  sim.openDoor(0);
  expect(sim.arena.doors[0].open).toBe(true);
  for (let i = 0; i < 25 / DT; i++) {
    recordStep(sim, foe.tf, foe.state.speed);
    if (foe.tf.x > 1.5 && Math.hypot(foe.tf.x - sim.playerTf.x, foe.tf.z - sim.playerTf.z) < 4) break;
  }
  expect(foe.tf.x).toBeGreaterThan(1.5);
  expect(Math.hypot(foe.tf.x - sim.playerTf.x, foe.tf.z - sim.playerTf.z)).toBeLessThan(4);
});

it('walks a wide elite through the middle of a two-metre opening', () => {
  const sim = room(false);
  sim.arena.grid.fill(0, 8, 1, OPEN_END_Z, i => { sim.arena.grid.solid[i] = 9; sim.arena.grid.navCost[i] = 0; });
  place(sim.playerTf, 6, -5);
  const foe = enemy(sim, 'orc_shieldbearer', true);
  expect(sim.world.get(foe.e, 'actor')!.radius).toBeGreaterThan(.5);
  for (let i = 0; i < 30 / DT; i++) {
    recordStep(sim, foe.tf, foe.state.speed);
    if (foe.tf.x >= 0 && foe.tf.x <= 1) expect(foe.tf.z).toBeLessThan(8);
    if (foe.tf.x > 3 && foe.state.state === 'windup') break;
  }
  expect(foe.tf.x).toBeGreaterThan(3);
  expect(foe.state.state).toBe('windup');
});

it('keeps a large spawn at the authored Burned Wing breach and walks it into combat', () => {
  class WideTower extends HordeTowerSim {
    protected override directorComposition(): [EnemyId, number][] { return [['orc_shieldbearer', 1]]; }
  }
  const sim = new WideTower({ hero: 'christian', seed: 71, godMode: true });
  const west = sim.arena.thresholds.find(th => th.id === 't_bw_w')!;
  sim.arena.thresholds = [west];
  sim.startRound(); sim.spawnTimer = 10_000;
  expect(sim.spawnFromDirector()).toBe(true);
  sim.world.flush();
  const [e] = sim.aliveEnemies(), tf = sim.world.get(e, 'tf')!, state = sim.world.get(e, 'enemy')!;
  expect(state.threshold).toBe(0);
  expect(sim.world.get(e, 'actor')!.radius).toBeGreaterThan(.5);
  expect(state.state).toBe('emerge');
  for (let i = 0; i < 28 / DT; i++) {
    const { x, z } = tf;
    sim.step(DT, emptyCommand(), emptyCommand());
    expect(Math.hypot(tf.x - x, tf.z - z)).toBeLessThanOrEqual(state.speed * DT + .04);
    if (state.state === 'windup') break;
  }
  expect(west.segments).toBe(0);
  expect(state.state).toBe('windup');
});

it('spawns every expected wave member on a reachable side when its only authored threshold is cut off', () => {
  const sim = room(true);
  place(sim.playerTf, -12, -5);
  const expected = sim.toSpawn;
  for (let i = 0; i < expected; i++) {
    expect(sim.spawnFromDirector()).toBe(true);
    sim.world.flush();
  }
  expect(sim.spawned).toBe(expected);
  const host = sim.aliveEnemies();
  expect(host).toHaveLength(expected);
  for (const e of host) {
    const t = sim.world.get(e, 'tf')!, state = sim.world.get(e, 'enemy')!;
    expect(t.x).toBeLessThan(0);
    expect(Math.hypot(t.x - sim.playerTf.x, t.z - sim.playerTf.z)).toBeGreaterThan(2);
    expect(state.threshold).toBe(-1);
  }
  for (let i = 0; i < 20 / DT; i++) {
    sim.step(DT, emptyCommand(), emptyCommand());
    if (host.some(e => sim.world.get(e, 'enemy')!.state === 'windup')) break;
  }
  expect(host.some(e => sim.world.get(e, 'enemy')!.state === 'windup')).toBe(true);
  expect(sim.arena.doors[0].open).toBe(false);
});

it('routes to a distant barricade, breaks it in melee range, and then reaches the player', () => {
  const sim = room(true), arena = sim.arena;
  arena.doors.length = 0;
  arena.thresholds = [{ id: 'repairable', zone: 'bw', spawn: [-1, 7], inner: [2, 7], barricade: [0, 6, 1, 8], segments: 2, maxSegments: 2, faction: 'any' }];
  sim.setBarricade(0, 2);
  place(sim.playerTf, 6, -5);
  const foe = enemy(sim, 'orc_shieldbearer', true);
  let reachedBreach = false, hitBreach = false;
  for (let i = 0; i < 35 / DT; i++) {
    const before = arena.thresholds[0].segments;
    recordStep(sim, foe.tf, foe.state.speed);
    if (arena.thresholds[0].segments > 0) expect(foe.tf.x).toBeLessThan(0);
    reachedBreach ||= foe.state.state === 'breach';
    if (arena.thresholds[0].segments < before) {
      hitBreach = true;
      expect(Math.hypot(foe.tf.x - .5, foe.tf.z - 7)).toBeLessThan(1.7);
    }
    if (foe.tf.x > 3 && foe.state.state === 'windup') break;
  }
  expect(reachedBreach && hitBreach).toBe(true);
  expect(arena.thresholds[0].segments).toBe(0);
  expect(foe.tf.x).toBeGreaterThan(3);
});
