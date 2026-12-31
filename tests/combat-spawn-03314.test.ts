import { describe, expect, it, vi } from 'vitest';
import { FlowField, Grid, SpatialHash } from '../src/engine/grid';
import { CampaignSim } from '../src/game/campaign-sim';
import { spawnProj } from '../src/game/guns';
import { HordePursuit } from '../src/game/horde-pursuit';
import { HordeTowerSim } from '../src/game/horde-tower';
import { migrate, newProfile } from '../src/game/meta/save';
import { emptyCommand } from '../src/game/types';

const tick = (sim: CampaignSim) => sim.step(1 / 60, emptyCommand());
const make = (profile = newProfile()) => new CampaignSim({
  hero: 'christian', campaignMission: 2, campaignProfile: profile, seed: 22, godMode: true,
});
function perform(sim: CampaignSim) {
  for (let i = 0; i < 1_000 && (sim.choreography.active || sim.storyBeat.sequence); i++) tick(sim);
}
function hunt() {
  const sim = make();
  (sim as any).setScene(10, false);
  perform(sim);
  expect(sim.hunt.active).toBe(true);
  return sim;
}
function move(sim: CampaignSim, x: number, z: number) {
  const y = sim.arena.terrainHeight?.(x, z) ?? 0;
  Object.assign(sim.playerTf, { x, z, y, px: x, pz: z, py: y });
}
function defeat(sim: CampaignSim, entity: number) {
  sim.damageEnemy(entity, 10_000, { source: 'other', ignoreBlock: true });
}
function arrow(sim: CampaignSim, owner: number) {
  const { x, y, z } = sim.playerTf;
  return spawnProj(sim, [x, y + 1.25, z + .85], [0, 0, -1], 18,
    { team: 1, kind: 'arrow', dmg: 20, radius: .25, owner });
}

describe('flow field precision', () => {
  it('reuses a stationary field except after terrain changes or moving cells', () => {
    const sim = new HordeTowerSim({ hero: 'christian', seed: 7 });
    const build = vi.spyOn(sim.flow, 'build');
    sim.flowTimer = 0;
    sim.updateFlow(1 / 60);
    for (let i = 0; i < 120; i++) sim.updateFlow(1 / 60);
    expect(build).toHaveBeenCalledTimes(1);
    sim.flowTimer = 0;
    sim.updateFlow(1 / 60);
    expect(build).toHaveBeenCalledTimes(2);
    sim.playerTf.x += 1;
    sim.updateFlow(.2);
    expect(build).toHaveBeenCalledTimes(3);
  });
  it('never queues the same rounded route twice on an open floor', () => {
    const grid = new Grid(0, 0, 32, 32);
    grid.navCost.fill(1);
    const field = new FlowField(grid);
    const queue = field as unknown as { push(index: number): void };
    const push = queue.push.bind(field);
    const seen = new Set<string>();
    queue.push = index => {
      const key = index + ':' + field.dist[index];
      if (seen.has(key)) throw new Error('Requeued unchanged cost ' + key);
      seen.add(key);
      push(index);
    };
    field.build(15.5, 15.5);
    expect(field.dist.every(Number.isFinite)).toBe(true);
    expect(field.distAt(31.5, 31.5)).toBeCloseTo(16 * 1.4142, 4);
  });
});

describe('combat handoffs', () => {
  it('fizzles an intercepted arrow exactly once, then still takes a fresh shot', () => {
    const sim = hunt(), { x, y, z } = sim.playerTf;
    const archer = sim.spawnEnemy('orc_archer', x, z + 10);
    sim.opts.godMode = false;
    sim.player.iframes = 0;
    const hp = sim.playerActor.hp;
    for (let i = 0; i < 2; i++) spawnProj(sim, [x, y + 1.25, z + .54], [0, 0, 1], 24,
      { kind: 'ember', dmg: 20, radius: .35, eatsProjectiles: true });
    const intercepted = arrow(sim, archer);
    tick(sim);
    expect(sim.world.isAlive(intercepted)).toBe(false);
    expect(sim.playerActor.hp).toBe(hp);
    expect(sim.drain().filter(event => event.t === 'cast' && event.kind === 'fizzle')).toHaveLength(1);
    for (let i = 0; i < 5; i++) tick(sim);
    arrow(sim, archer);
    tick(sim);
    expect(sim.playerActor.hp).toBeLessThan(hp);
  });

  it('retires summoned attackers and their arrows before the Ash Witch victory can turn into a death', () => {
    const sim = hunt();
    sim.hunt.actions.add('quarry-winch');
    sim.hunt.actions.add('beacon');
    sim.hunt.cleared.add('abbey');
    move(sim, 30, 600);
    tick(sim);
    const boss = sim.hunt.boss, actor = sim.world.get(boss, 'actor')!;
    actor.hp = actor.maxHp * .65;
    tick(sim);
    perform(sim);
    const archer = sim.aliveEnemies().find(e => sim.world.get(e, 'enemy')!.def.id === 'orc_archer')!;
    expect(archer).toBeDefined();
    const shot = arrow(sim, archer);
    sim.opts.godMode = false;
    sim.playerActor.hp = 1;
    sim.player.iframes = 0;
    defeat(sim, boss);
    // An attack resolving later in the same system must also be harmless.
    expect(sim.hitPlayer(archer, 20, { projectile: true, fromX: 30, fromZ: 608 })).toBe('dodged');
    sim.player.iframes = 0;
    tick(sim);
    expect(sim.hunt.defeated).toBe(true);
    expect(sim.world.isAlive(shot)).toBe(false);
    expect(sim.aliveEnemies()).toHaveLength(0);
    tick(sim);
    expect(sim.playerActor.hp).toBeGreaterThan(0);
    expect(sim.phase).not.toBe('over');
    expect(sim.events.some(event => event.t === 'runOver' || event.t === 'playerDown')).toBe(false);
  });
});

describe('village alarm checkpoints', () => {
  it('keeps only survivors from the current wave even when saving during the last kill', () => {
    const sim = hunt();
    move(sim, 20, 290);
    tick(sim);
    expect(sim.aliveEnemies()).toHaveLength(6);
    for (const e of sim.aliveEnemies()) defeat(sim, e);
    tick(sim);
    for (const e of sim.aliveEnemies().slice(0, 2)) defeat(sim, e);
    sim.step(1 / 60, { ...emptyCommand(), interactPress: true });
    const saved = migrate(JSON.parse(JSON.stringify(sim.rewards.profile)));
    expect(saved.campaign!.checkpoints![2].hunt?.villageGuards).toEqual([8, 9, 10, 11]);
    const resumed = make(saved);
    tick(resumed);
    expect(resumed.hunt.actions.has('bell-rope')).toBe(true);
    expect(resumed.aliveEnemies()).toHaveLength(4);
    for (const e of resumed.aliveEnemies()) defeat(resumed, e);
    const final = make(migrate(JSON.parse(JSON.stringify(resumed.rewards.profile))));
    tick(final);
    expect(final.hunt.cleared.has('village')).toBe(true);
    expect(final.aliveEnemies()).toHaveLength(0);
  });

  it('honors a cut rope in older saves without a survivor list', () => {
    const sim = hunt();
    move(sim, 20, 290);
    sim.step(1 / 60, { ...emptyCommand(), interactPress: true });
    const saved = JSON.parse(JSON.stringify(sim.rewards.profile));
    delete saved.campaign.checkpoints[2].hunt.villageGuards;
    const resumed = make(migrate(saved));
    tick(resumed);
    expect(resumed.aliveEnemies()).toHaveLength(6);
    for (const e of resumed.aliveEnemies()) defeat(resumed, e);
    tick(resumed);
    expect(resumed.hunt.cleared.has('village')).toBe(true);
    expect(resumed.aliveEnemies()).toHaveLength(0);
  });
});

function room() {
  const grid = new Grid(0, 0, 32, 32);
  grid.solid.fill(0);
  grid.navCost.fill(1);
  return grid;
}

describe('Horde route work', () => {
  it('primes the opening route without spawning enemies or advancing the game', () => {
    const sim = new HordeTowerSim({ hero: 'christian', seed: 71, godMode: true });
    const build = vi.spyOn(FlowField.prototype, 'build');
    try {
      sim.prepareOpeningRoutes();
      expect(build).toHaveBeenCalledTimes(2);
      sim.prepareOpeningRoutes();
      expect(build).toHaveBeenCalledTimes(2);
      expect(sim.time).toBe(0);
      expect(sim.aliveEnemies()).toEqual([]);
    } finally { build.mockRestore(); }
  });

  it('updates only nearby clearance samples while matching full route rebuilds on open and repair', () => {
    const grid = room(), pursuit = new HordePursuit();
    grid.fill(16, 0, 17, 32, i => { grid.solid[i] = 9; grid.navCost[i] = 0; });
    const rect = [16, 10, 17, 13] as const;
    const route = (p: HordePursuit, r: number) => p.distance(grid, { x: 8.5, z: 11.5 }, { x: 20.5, z: 11.5 }, r, 0, 'hero');
    const build = vi.spyOn(FlowField.prototype, 'build');
    try {
      for (const r of [.35, .55, .6]) expect(route(pursuit, r)).toBe(Infinity);
      expect(build).toHaveBeenCalledTimes(2);
    } finally { build.mockRestore(); }
    for (const open of [true, false, true]) {
      grid.fill(...rect, i => { grid.solid[i] = open ? 0 : 1.2; grid.navCost[i] = open ? 1 : 3; });
      pursuit.invalidate(grid, rect);
      for (const r of [.35, .55, .6]) {
        const distance = route(pursuit, r);
        expect(distance).toBe(route(new HordePursuit(), r));
        expect(Number.isFinite(distance)).toBe(open);
      }
    }
  });

  it('retains routes while a closed barricade loses planks and invalidates when it opens or closes', () => {
    const sim = new HordeTowerSim({ hero: 'christian', seed: 71, godMode: true });
    const i = sim.arena.thresholds.findIndex(t => t.maxSegments >= 2);
    sim.setBarricade(i, 2);
    sim.flowTimer = .2;
    const invalidate = vi.spyOn(HordePursuit.prototype, 'invalidate');
    try {
      sim.setBarricade(i, 1);
      expect(sim.arena.thresholds[i].segments).toBe(1);
      expect(invalidate).not.toHaveBeenCalled();
      expect(sim.flowTimer).toBe(.2);
      sim.setBarricade(i, 0);
      expect(invalidate).toHaveBeenCalledTimes(1);
      expect(sim.flowTimer).toBe(0);
      sim.setBarricade(i, 1);
      expect(invalidate).toHaveBeenCalledTimes(2);
      sim.setBarricade(i, 2);
      expect(invalidate).toHaveBeenCalledTimes(2);
    } finally { invalidate.mockRestore(); }
  });

  it('shares ordinary routes without sending a wide enemy through a one-metre gap', () => {
    const grid = room(), pursuit = new HordePursuit();
    grid.fill(16, 0, 17, 32, i => { grid.solid[i] = 9; grid.navCost[i] = 0; });
    grid.fill(16, 10, 17, 11, i => { grid.solid[i] = 0; grid.navCost[i] = 1; });
    const distance = (radius: number) => pursuit.distance(grid, { x: 10.5, z: 10.5 }, { x: 20.5, z: 10.5 }, radius, 0, 'actor:0');
    const build = vi.spyOn(FlowField.prototype, 'build');
    try {
      expect(distance(.35)).toBe(10);
      expect(distance(.5)).toBe(10);
      expect(build).toHaveBeenCalledTimes(1);
      expect(distance(.65)).toBe(Infinity);
      expect(build).toHaveBeenCalledTimes(2);
    } finally { build.mockRestore(); }
  });

  it('keeps the exhaustive spawn winner and tie order with fewer placement queries', () => {
    const grid = room(), flow = new FlowField(grid), goal = { x: 15.5, z: 15.5 };
    flow.build(goal.x, goal.z, Infinity);
    const penalty = (p: { x: number; z: number }) => p.x < 4 ? Infinity : p.z < 8 ? 5 : 0;
    let best = Infinity, expected;
    for (let i = 0; i < flow.dist.length; i++) {
      const p = { x: i % grid.w + .5, z: Math.floor(i / grid.w) + .5 };
      const value = Math.abs(flow.dist[i] - 16) + penalty(p);
      if (value < best) { best = value; expected = p; }
    }
    const score = vi.fn(penalty);
    expect(new HordePursuit().spawnPoint(grid, goal, .4, 0, 'actor:0', score)).toEqual(expected);
    expect(score.mock.calls.length).toBeLessThan(flow.dist.length / 2);
  });

  it('clears occupied crowd buckets across floors without reordering or duplicating actors', () => {
    const hash = new SpatialHash(2), out: number[] = [];
    for (let i = 0; i < 100; i++) hash.insert(i, i * 3, i * 4);
    hash.clear();
    for (const z of [0, 5, 0]) {
      hash.insert(8, 1, z); hash.insert(2, 1, z); hash.insert(3, 2, z);
      expect(hash.query(1, z, 1, out)).toEqual([8, 2, 3]);
      hash.clear();
      expect(hash.query(1, z, 1, out)).toEqual([]);
    }
  });
});
