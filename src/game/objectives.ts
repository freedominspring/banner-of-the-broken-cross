import type { Grid } from '../engine/grid';
import type { Sim } from './sim';
import type { CampaignSim } from './campaign-sim';
import { largeCampaignRoute } from './campaign-path';

export type ObjectivePoint = { x: number; z: number };
export interface ObjectiveTarget extends ObjectivePoint {
  y: number; radius: number; kind: 'place' | 'person' | 'enemy' | 'item'; actorId?: string;
}
export interface Objective {
  id: string; title: string; instruction: string; reached: boolean; target?: ObjectiveTarget;
}
export interface ObjectiveGuidance {
  objective: Objective; route: ObjectivePoint[]; distance: number; blocked: boolean;
}

/** Campaign-only objectives feed the HUD, both maps and world highlights.
 * Dialogue markers never impose a new proximity requirement on the story. */
export function currentObjective(sim: Sim): Objective | null {
  if (sim.phase === 'over' || !('storyBeat' in sim)) return null;
  const make = (id: string, title: string, instruction: string, point?: ObjectivePoint, radius = 2.4, kind: ObjectiveTarget['kind'] = 'place', actorId?: string): Objective => {
    const reached = !!point && Math.hypot(point.x - sim.playerTf.x, point.z - sim.playerTf.z) <= radius;
    return { id, title, instruction, reached, ...(point ? { target: { ...point, y: sim.arena.terrainHeight?.(point.x, point.z) ?? 0, radius, kind, actorId } } : {}) };
  };
  if ('storyBeat' in sim) {
    const story = sim as CampaignSim, beat = story.storyBeat;
    const id = `${story.storyScene.id}:${story.storyBeatIndex}`;
    if (story.choreography.active || beat.sequence) return make(`${id}:performance`, 'Watch the scene', 'Scripted performance · the story continues automatically.');
    const hunt = story.hunt.objective();
    if (hunt) return make(hunt.id, hunt.title, hunt.instruction, hunt.x === undefined ? undefined : { x: hunt.x, z: hunt.z! }, hunt.radius, hunt.enemy ? 'enemy' : 'place');
    if (story.vision.active) {
      const v = story.vision, target = v.target;
      const result = make(`${id}:vision:${v.stageIndex}`, v.stage.title, v.instruction, target ?? undefined, target?.radius ?? 4);
      if (target && result.target) result.target.y = target.y;
      return result;
    }
    if (beat.choice) return make(id, 'Choose an objective', 'Choose one route and its item reward. Replay to obtain the other reward.');
    if (beat.visit) {
      const result = make(id, `Reach ${beat.visit.area}`, 'Follow the gold route. Stand in the gold circle, then continue.', beat.visit, beat.visit.radius ?? 2.5);
      if (result.reached) result.instruction = 'Destination reached. Continue the story.';
      if (beat.visit.party) {
        result.reached = result.reached && story.party.ready(!!beat.visit.concealed);
        result.instruction = result.reached ? 'All four friends gathered. Continue the story.' : beat.visit.concealed ? 'Lead all four friends here inside the lit Lothen circle. Blue shelters restore charge.' : 'Lead all four friends here and wait for them to gather.';
      }
      return result;
    }
    if (beat.encounter) {
      const enemies = story.aliveEnemies();
      if (enemies.length) {
        const nearest = enemies.reduce((a, b) => {
          const ta = sim.world.get(a, 'tf')!, tb = sim.world.get(b, 'tf')!, p = sim.playerTf;
          return Math.hypot(ta.x - p.x, ta.z - p.z) < Math.hypot(tb.x - p.x, tb.z - p.z) ? a : b;
        });
        const tf = sim.world.get(nearest, 'tf')!;
        return make(`${id}:enemy:${nearest}`, `Defend yourself · ${enemies.length} remaining`, 'Defeat the attackers to continue.', tf, 1.5, 'enemy');
      }
      const [, x, z] = beat.encounter.enemies[0];
      return make(id, beat.encounter.area, 'Continue to begin the encounter.', { x, z }, 2.5);
    }
    const actor = story.storyActors.find(a => a.name.toLocaleLowerCase() === beat.speaker.toLocaleLowerCase());
    return actor
      ? make(`${id}:${actor.id}`, `Listen to ${actor.name}`, 'Continue when you have finished reading.', actor, 2.5, 'person', actor.id)
      : make(id, beat.speaker === 'Narrator' ? 'Follow the story' : `${beat.speaker} is speaking`, 'Continue when you have finished reading.');
  }
  return null;
}

/** Grid-aware routing: cardinal neighbours cannot cut diagonal wall corners.
 * Recomputed on cell/goal/door changes, not every display frame. An unreachable
 * goal is reported honestly instead of drawing a misleading line through walls. */
export class ObjectiveNavigator {
  private grid?: Grid;
  private key = '';
  private path: ObjectivePoint[] = [];
  update(sim: Sim, objective = currentObjective(sim), from: ObjectivePoint = sim.playerTf): ObjectiveGuidance | null {
    if (!objective) { this.key = ''; this.path = []; return null; }
    const target = objective.target, grid = sim.arena.grid;
    if (target && from !== sim.playerTf) objective = { ...objective, reached: Math.hypot(target.x - from.x, target.z - from.z) <= target.radius };
    if (!target) return { objective, route: [], distance: 0, blocked: false };
    const key = `${grid.cellAt(from.x, from.z)}:${objective.id}:${target.x.toFixed(1)}:${target.z.toFixed(1)}:${target.radius}:${sim.arena.doors.map(d => +d.open).join('')}`;
    if (grid !== this.grid || key !== this.key) {
      this.grid = grid; this.key = key;
      this.path = findObjectiveRoute(grid, from, target, sim.playerActor.radius);
    }
    const route = this.path.length ? [{ x: from.x, z: from.z }, ...this.path.slice(1)] : [];
    let distance = 0;
    for (let i = 1; i < route.length; i++) distance += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
    return { objective, route, distance, blocked: this.path.length === 0 && !objective.reached };
  }
}

export function findObjectiveRoute(grid: Grid, from: ObjectivePoint, target: ObjectivePoint & { radius: number }, bodyRadius = 0.38): ObjectivePoint[] {
  if (grid.w * grid.h > 50000) return largeCampaignRoute(grid, from, target, bodyRadius);
  const start = grid.cellAt(from.x, from.z), size = grid.w * grid.h;
  if (start < 0 || grid.navCost[start] <= 0) return [];
  const parent = new Int32Array(size).fill(-1), queue = new Int32Array(size), depths = new Int32Array(size);
  const point = (i: number) => ({ x: grid.x0 + i % grid.w + 0.5, z: grid.z0 + Math.floor(i / grid.w) + 0.5 });
  const clearance = { x: 0, z: 0, hit: false };
  let head = 0, tail = 1, best = -1, bestD = Infinity;
  parent[start] = start; queue[0] = start;
  while (head < tail) {
    const i = queue[head++], p = point(i), d = Math.hypot(p.x - target.x, p.z - target.z);
    if (d <= target.radius && (d < bestD - 0.001 || Math.abs(d - bestD) < 0.001 && depths[i] < depths[best])) { best = i; bestD = d; }
    const cx = i % grid.w, cz = Math.floor(i / grid.w);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!grid.inside(cx + dx, cz + dz)) continue;
      const next = grid.idx(cx + dx, cz + dz);
      if (parent[next] !== -1 || grid.navCost[next] <= 0) continue;
      const np = point(next); grid.collide(np.x, np.z, bodyRadius, clearance);
      if (clearance.hit) continue;
      parent[next] = i; depths[next] = depths[i] + 1; queue[tail++] = next;
    }
  }
  if (best < 0) return [];
  const reverse: ObjectivePoint[] = [];
  for (let i = best; i !== start; i = parent[i]) reverse.push(point(i));
  // Centre the starting cell before its cardinal neighbour so a player near a
  // wall corner is not asked to diagonally graze it on the first segment.
  reverse.push(point(start));
  reverse.push({ x: from.x, z: from.z }); reverse.reverse();
  // Only use the authored point if it is physically standable; otherwise the
  // accessible approach point within the objective radius is the destination.
  grid.collide(target.x, target.z, bodyRadius, clearance);
  const last = reverse[reverse.length - 1];
  if (!clearance.hit && grid.navCost[grid.cellAt(target.x, target.z)] > 0 && grid.los(last.x, last.z, target.x, target.z, 0.05)) reverse.push({ x: target.x, z: target.z });
  return reverse;
}

/** Next nearby walkable waypoint rather than the destination through a wall. */
export function guidanceWaypoint(guidance: ObjectiveGuidance, grid?: Grid): ObjectivePoint | null {
  const route = guidance.route;
  if (!route.length) return null;
  let distance = 0, last = route[0];
  const clearance = { x: 0, z: 0, hit: false };
  for (let i = 1; i < route.length; i++) {
    if (grid && !grid.los(route[0].x, route[0].z, route[i].x, route[i].z, 0.05)) return last;
    if (grid) {
      const dx = route[i].x - route[0].x, dz = route[i].z - route[0].z, steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
      for (let s = 1; s <= steps; s++) {
        grid.collide(route[0].x + dx * s / steps, route[0].z + dz * s / steps, 0.38, clearance);
        if (clearance.hit) return last;
      }
    }
    distance += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
    if (distance >= 2) return route[i];
    last = route[i];
  }
  return route[route.length - 1];
}
