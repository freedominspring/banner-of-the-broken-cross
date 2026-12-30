import { describe, expect, it } from 'vitest';
import { Grid } from '../src/engine/grid';
import { CampaignSim } from '../src/game/campaign-sim';
import { CAMPAIGN_ROUTE } from '../src/game/campaign-story';
import { Sim } from '../src/game/sim';
import { currentObjective, findObjectiveRoute, guidanceWaypoint, ObjectiveNavigator } from '../src/game/objectives';
import { drawObjectiveGlow } from '../src/game/render/objective';
import { emptyCommand } from '../src/game/types';
import { HordeTowerSim } from '../src/game/horde-tower';
import { drawObjectiveHud } from '../src/game/ui/objective-guidance';

const storyAt = (scene: number, beat = 0) => {
  const sim = new CampaignSim({ hero: 'bard', seed: 7, godMode: true });
  (sim as any).setScene(scene, false); sim.storyBeatIndex = beat; return sim;
};
const originalAt = (scene: number, original: number) => storyAt(scene, CAMPAIGN_ROUTE[scene].beats.findIndex(b => b.id === `original-${original}`));
const gridRoom = () => { const grid = new Grid(0, 0, 12, 12); grid.fill(0, 0, 12, 12, i => { grid.navCost[i] = 1; grid.solid[i] = 0; }); return grid; };

describe('objective guidance', () => {
  it('does not point at future locations or invent proximity gates during narration', () => {
    const sim = storyAt(0), nav = new ObjectiveNavigator();
    expect(currentObjective(sim)).toMatchObject({ title: 'Follow the story', reached: false });
    expect(nav.update(sim)?.route).toEqual([]);
    const command = emptyCommand(); command.interactPress = true; sim.step(1 / 60, command);
    expect(currentObjective(sim)?.target).toMatchObject({ x: -25, z: 2, kind: 'place', radius: 2.3 });
    expect(nav.update(sim)?.route.length).toBeGreaterThan(2);
    expect(sim.storyBeatIndex).toBe(1);
  });
  it('identifies the speaking NPC and follows actors that move', () => {
    const sim = originalAt(0, 2), oldBeat = sim.storyBeatIndex, first = currentObjective(sim)!;
    expect(first.title).toBe('Listen to The seamstress');
    expect(first.target?.actorId).toBe('tavern_seamstress');
    sim.storyActors[0].x -= 3;
    expect(currentObjective(sim)?.target?.x).toBe(first.target!.x - 3);
    // Guidance remains informational: no new forced walk before advancing.
    const cmd = emptyCommand(); cmd.interactPress = true; sim.step(1 / 60, cmd);
    expect(sim.storyBeatIndex).toBe(oldBeat + 1);
  });
  it('uses the authored radius and requires confirmation after reaching a place', () => {
    const sim = originalAt(0, 1), oldBeat = sim.storyBeatIndex;
    sim.playerTf.x = -10; sim.playerTf.z = 4;
    expect(currentObjective(sim)).toMatchObject({ reached: true, instruction: 'Destination reached. Continue the story.' });
    sim.step(1 / 60, emptyCommand()); expect(sim.storyBeatIndex).toBe(oldBeat);
    const cmd = emptyCommand(); cmd.interactPress = true; sim.step(1 / 60, cmd); expect(sim.storyBeatIndex).toBe(oldBeat + 1);
  });
  it.each(CAMPAIGN_ROUTE.map((scene, index) => [scene.zone, index] as const))('routes every visit objective in %s through walkable floor', (_cell, index) => {
    const sim = storyAt(index), nav = new ObjectiveNavigator();
    for (let i = 0; i < sim.storyScene.beats.length; i++) {
      if (!sim.storyScene.beats[i].visit) continue;
      sim.storyBeatIndex = i;
      const guide = nav.update(sim)!;
      expect(guide.blocked, `${sim.storyScene.id}:${i}`).toBe(false);
      expect(guide.route.length).toBeGreaterThan(0);
      for (const p of guide.route) expect(sim.arena.grid.navCost[sim.arena.grid.cellAt(p.x, p.z)]).toBeGreaterThan(0);
      const end = guide.route.at(-1)!, target = guide.objective.target!;
      expect(Math.hypot(end.x - target.x, end.z - target.z)).toBeLessThanOrEqual(target.radius);
    }
  });
  it('rebuilds routes when scene, goal, player cell or door state changes', () => {
    const sim = storyAt(0, 1), nav = new ObjectiveNavigator();
    const first = nav.update(sim)!; sim.playerTf.x += 1;
    expect(nav.update(sim)!.route[0].x).not.toBe(first.route[0].x);
    (sim as any).setScene(2, false);
    sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.visit?.area.includes('bench'));
    const camp = nav.update(sim)!;
    expect(camp.objective.id).toContain('christian-room');
    expect(camp.route.some(p => p.x > -1 && p.x < 1 && p.z >= 117)).toBe(true);
    // No shortcut through the solid east wall separating room and bench.
    const g = sim.arena.grid;
    for (let i = 1; i < camp.route.length; i++) expect(g.los(camp.route[i - 1].x, camp.route[i - 1].z, camp.route[i].x, camp.route[i].z, 0.05)).toBe(true);
    for (const p of camp.route.slice(1)) {
      for (let frame = 0; frame < 180; frame++) {
        const dx = p.x - sim.playerTf.x, dz = p.z - sim.playerTf.z, distance = Math.hypot(dx, dz);
        if (distance < 0.1) break;
        const cmd = emptyCommand(); cmd.moveX = -dx / distance; cmd.moveY = dz / distance; sim.step(1 / 60, cmd);
      }
      expect(Math.hypot(p.x - sim.playerTf.x, p.z - sim.playerTf.z)).toBeLessThan(0.1);
    }
    expect(currentObjective(sim)?.reached).toBe(true);
  });
  it('switches encounter guidance to live enemies and removes dead enemy targets', () => {
    const beat = CAMPAIGN_ROUTE[1].beats.findIndex(b => b.encounter), sim = storyAt(1, beat);
    expect(currentObjective(sim)?.instruction).toContain('begin the encounter');
    const command = emptyCommand(); command.interactPress = true; sim.step(1 / 60, command);
    const fighting = currentObjective(sim)!; expect(fighting.target?.kind).toBe('enemy'); expect(fighting.title).toContain('2 remaining');
    for (const e of sim.aliveEnemies()) sim.damageEnemy(e, 10000, { source: 'other' });
    sim.hitstop = 0; sim.step(1 / 60, emptyCommand());
    expect(currentObjective(sim)?.id).not.toBe(fighting.id);
    expect(currentObjective(sim)?.target?.kind).not.toBe('enemy');
  });
  it('grounds gold effects on the hillside and clears them when the match ends', () => {
    const sim = storyAt(3); sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.visit && b.visit.z >= 207);
    const guide = new ObjectiveNavigator().update(sim)!;
    expect(guide.objective.target!.y).toBeGreaterThan(4);
    const decals: number[][] = [], particles: number[][] = [];
    const sink = { decals: { push: (...v: number[]) => { decals.push(v); } }, particles: { push: (...v: number[]) => { particles.push(v); } } };
    const light = drawObjectiveGlow(sink, guide, 2)!;
    expect(light.y).toBeGreaterThan(5); expect(decals[0][1]).toBeGreaterThan(4); expect(particles).toHaveLength(12);
    expect(decals[0][3]).toBe(guide.objective.target!.radius);
    expect(drawObjectiveGlow(sink, null, 2)).toBeNull();
    sim.finish('extracted'); expect(currentObjective(sim)).toBeNull();
  });
  it('never supplies mission guidance for Horde, even during optional secrets, extraction or set pieces', () => {
    const nav = new ObjectiveNavigator(); expect(nav.update(storyAt(0, 1))).not.toBeNull();
    for (const sim of [new Sim({ hero: 'bard', seed: 2 }), new HordeTowerSim({ hero: 'bard', seed: 2 })]) {
      for (const phase of ['idle', 'trail', 'return', 'defend', 'done'] as const) {
        sim.secret.phase = phase; sim.extractOpen = true;
        expect(currentObjective(sim)).toBeNull(); expect(nav.update(sim)).toBeNull();
      }
      sim.setPiece.phase = 'active'; expect(currentObjective(sim)).toBeNull();
    }
    expect(nav.update(storyAt(0, 1))).not.toBeNull();
  });
  it('does not draw a Horde objective HUD even if a stale Campaign guide is supplied', () => {
    const guide = new ObjectiveNavigator().update(storyAt(0, 1))!;
    const sim = new HordeTowerSim({ hero: 'bard', seed: 2 });
    // Any attempted canvas operation throws: this must return at the mode gate.
    const canvas = new Proxy({} as CanvasRenderingContext2D, { get() { throw new Error('Horde objective drawing'); } });
    expect(() => drawObjectiveHud(canvas, sim, guide, new Float32Array(16), 0, 1280, 720, 1, { map: 'M', confirm: 'A' })).not.toThrow();
  });
  it('routes each split-screen player from their own position toward the shared objective', () => {
    const sim = storyAt(0, 1), objective = currentObjective(sim)!;
    const primary = new ObjectiveNavigator().update(sim, objective)!;
    const secondaryFrom = { x: objective.target!.x, z: objective.target!.z };
    const secondary = new ObjectiveNavigator().update(sim, objective, secondaryFrom)!;
    expect(primary.objective.reached).toBe(false); expect(secondary.objective.reached).toBe(true);
    expect(secondary.route[0]).toEqual(secondaryFrom);
    expect(primary.route[0]).toEqual({ x: sim.playerTf.x, z: sim.playerTf.z });
    expect(primary.objective.id).toBe(secondary.objective.id);
  });
});

describe('objective path safety', () => {
  it('routes around a wall through its real doorway, with an arrow on the next step', () => {
    const grid = gridRoom(); grid.fill(6, 0, 7, 9, i => { grid.solid[i] = 10; grid.navCost[i] = 0; });
    const from = { x: 3.5, z: 3.5 }, target = { x: 9.5, z: 3.5, radius: 1 };
    const route = findObjectiveRoute(grid, from, target);
    expect(route.some(p => p.z >= 9)).toBe(true);
    for (let i = 1; i < route.length; i++) expect(grid.los(route[i - 1].x, route[i - 1].z, route[i].x, route[i].z, 0.05)).toBe(true);
    const waypoint = guidanceWaypoint({ objective: { id: 'test', title: '', instruction: '', reached: false }, route, distance: 20, blocked: false }, grid)!;
    expect(grid.los(from.x, from.z, waypoint.x, waypoint.z, 0.05)).toBe(true);
  });
  it('reports sealed and out-of-world goals instead of drawing through walls', () => {
    const grid = gridRoom(); grid.fill(6, 0, 7, 12, i => { grid.solid[i] = 10; grid.navCost[i] = 0; });
    expect(findObjectiveRoute(grid, { x: 2, z: 2 }, { x: 9, z: 2, radius: 1 })).toEqual([]);
    expect(findObjectiveRoute(grid, { x: 2, z: 2 }, { x: 1000, z: 2, radius: 1 })).toEqual([]);
    expect(findObjectiveRoute(grid, { x: -5, z: -5 }, { x: 2, z: 2, radius: 1 })).toEqual([]);
  });
  it('ends at an accessible approach point for an item occupying solid scenery', () => {
    const grid = gridRoom(); grid.fill(5, 5, 6, 6, i => { grid.solid[i] = 2; grid.navCost[i] = 0; });
    const target = { x: 5.5, z: 5.5, radius: 1.5 }, route = findObjectiveRoute(grid, { x: 2.5, z: 2.5 }, target);
    const last = route.at(-1)!;
    expect(grid.solidAt(last.x, last.z)).toBe(0); expect(Math.hypot(last.x - target.x, last.z - target.z)).toBeLessThanOrEqual(target.radius);
  });
});
