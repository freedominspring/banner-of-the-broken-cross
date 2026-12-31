import { FlowField, Grid } from '../engine/grid';

type Point = { x: number; z: number };
type Guide = { flow: FlowField; goal: Point; until: number };
type Rect = readonly [number, number, number, number];
type Clearance = { grid: Grid; scale: number; guides: Map<string, Guide> };

/** Cover and stairs constrain pathing with the same footprint as movement. */
export class HordePursuit {
  private readonly clearances = new WeakMap<Grid, Map<number, Clearance>>();
  private readonly direction: [number, number] = [0, 0];

  invalidate(grid: Grid, changed?: Rect) {
    if (!changed) { this.clearances.delete(grid); return; }
    // A missing plank does not require re-sampling every wall on the floor.
    // Any route can cross the edit, but only nearby footprints can overlap it.
    const sizes = this.clearances.get(grid);
    if (!sizes) return;
    const [x0, z0, x1, z1] = changed;
    for (const [radius, {grid: walkable, scale, guides}] of sizes) {
      const pad = Math.ceil(radius) + 1;
      walkable.fill((x0 - pad) * scale, (z0 - pad) * scale, (x1 + pad) * scale, (z1 + pad) * scale,
        i => this.sampleCell(grid, walkable, scale, radius, i));
      guides.clear();
    }
  }

  private sampleCell(grid: Grid, walkable: Grid, scale: number, size: number, i: number) {
    if (scale === 1) {
      walkable.navCost[i] = grid.solid[i] <= .05 ? grid.navCost[i] : 0;
      return;
    }
    const x = (walkable.x0 + i % walkable.w + .5) / scale, z = (walkable.z0 + Math.floor(i / walkable.w) + .5) / scale;
    const cell = grid.cellAt(x, z);
    walkable.navCost[i] = grid.navCost[cell] > 0 && grid.solid[cell] <= .05 && !grid.overlapsSolid(x, z, size, .05)
      ? grid.navCost[cell] : 0;
  }

  private clearance(grid: Grid, radius: number) {
    let sizes = this.clearances.get(grid);
    if (!sizes) { sizes = new Map(); this.clearances.set(grid, sizes); }
    // At one-metre cell centres every radius <= .5 fits exactly the same
    // cells. Share their guide while keeping exact radii for movement tests.
    // The half-metre grid samples quarter-cell offsets. The nearest wall
    // distances around these sizes are sqrt(1/8) and .75, so a shieldbearer
    // and a brute share clearance. Movement still checks each exact radius.
    const size = radius > .5 && radius <= .6 ? .6 : Math.max(.5, Math.ceil(radius * 20 - 1e-8) / 20);
    let clearance = sizes.get(size);
    if (!clearance) {
      // A heavy enemy needs the centre of a two-metre opening. The ordinary
      // one-metre samples are all too near its walls for a radius above .5.
      const scale = size > .5 ? 2 : 1;
      const walkable = new Grid(grid.x0 * scale, grid.z0 * scale, grid.w * scale, grid.h * scale);
      for (let i = 0; i < walkable.navCost.length; i++) this.sampleCell(grid, walkable, scale, size, i);
      clearance = { grid: walkable, scale, guides: new Map() };
      sizes.set(size, clearance);
    }
    return clearance;
  }

  private nearby(clearance: Clearance, point: Point, range: number, accept: (point: Point) => boolean) {
    const { grid, scale } = clearance;
    const cx = grid.cx(point.x * scale), cz = grid.cz(point.z * scale), cells = Math.ceil(range * scale);
    let result: Point | undefined, nearest = range ** 2;
    for (let dz = -cells; dz <= cells; dz++) for (let dx = -cells; dx <= cells; dx++) {
      const x = cx + dx, z = cz + dz;
      if (!grid.inside(x, z) || grid.navCost[grid.idx(x, z)] <= 0) continue;
      const candidate = { x: (grid.x0 + x + .5) / scale, z: (grid.z0 + z + .5) / scale };
      const distance = (candidate.x - point.x) ** 2 + (candidate.z - point.z) ** 2;
      if (distance < nearest && accept(candidate)) { result = candidate; nearest = distance; }
    }
    return result;
  }

  private guide(grid: Grid, goal: Point, radius: number, time: number, key: string) {
    const clearance = this.clearance(grid, radius);
    const scale = clearance.scale;
    const cell = (at: Point) => clearance.grid.cellAt(at.x * scale, at.z * scale);
    let guide = clearance.guides.get(key);
    if (!guide || (guide.until <= time && cell(goal) !== cell(guide.goal))
      || Math.hypot(guide.goal.x - goal.x, guide.goal.z - goal.z) >= 4) {
      const target = clearance.grid.navCost[cell(goal)] > 0 ? goal
        : this.nearby(clearance, goal, 4, p => grid.los(p.x, p.z, goal.x, goal.z, .05));
      if (!target) return;
      const flow = guide?.flow ?? new FlowField(clearance.grid);
      // Moving along obstructed cover may still project onto the same goal.
      if (flow.goalCell !== cell(target)) flow.build(target.x * scale, target.z * scale, Infinity);
      guide = { flow, goal: { x: goal.x, z: goal.z }, until: time + .45 };
      if (!clearance.guides.has(key) && clearance.guides.size >= 12) clearance.guides.delete(clearance.guides.keys().next().value!);
      clearance.guides.set(key, guide);
    }
    return { flow: guide.flow, clearance, scale };
  }

  distance(grid: Grid, from: Point, goal: Point, radius: number, time: number, key: string) {
    const guide = this.guide(grid, goal, radius, time, key);
    if (!guide) return Infinity;
    const { flow, clearance, scale } = guide;
    const distance = (p: Point) => flow.distAt(p.x * scale, p.z * scale) / scale;
    const direct = distance(from);
    if (Number.isFinite(direct)) return direct;
    const escape = this.nearby(clearance, from, 1.5, point => Number.isFinite(distance(point)) && this.straight(grid, from, point, radius));
    return escape ? distance(escape) + Math.hypot(escape.x - from.x, escape.z - from.z) : Infinity;
  }

  waypoint(grid: Grid, from: Point, goal: Point, radius: number, time: number, key: string): Point | undefined {
    const guide = this.guide(grid, goal, radius, time, key);
    if (!guide) return;
    const { flow, clearance, scale } = guide, x = from.x * scale, z = from.z * scale;
    if (!Number.isFinite(flow.distAt(x, z)) || !flow.direction(x, z, this.direction)) {
      return this.nearby(clearance, from, 1.5, point => Number.isFinite(flow.distAt(point.x * scale, point.z * scale)) && this.straight(grid, from, point, radius));
    }
    if (Math.hypot(...this.direction) > .1) {
      const stride = .65 / scale;
      const next = { x: from.x + this.direction[0] * stride, z: from.z + this.direction[1] * stride };
      if (this.straight(grid, from, next, radius)) return next;
      const { grid: nav } = clearance;
      return { x: (nav.x0 + nav.cx(x) + .5) / scale, z: (nav.z0 + nav.cz(z) + .5) / scale };
    }
    return this.straight(grid, from, goal, radius) ? goal : undefined;
  }

  canStand(grid: Grid, p: Point, radius: number) {
    return grid.navCost[grid.cellAt(p.x, p.z)] > 0 && !grid.overlapsSolid(p.x, p.z, radius, .05);
  }

  /** Validate only the authored breach segment. Closed doors and props remain solid. */
  breachConnects(grid: Grid, from: Point, to: Point, radius: number, [x0, z0, x1, z1]: Rect) {
    const left = Math.floor(Math.min(from.x, to.x) - radius - 1), back = Math.floor(Math.min(from.z, to.z) - radius - 1);
    const local = new Grid(left, back, Math.ceil(Math.max(from.x, to.x) + radius + 1) - left, Math.ceil(Math.max(from.z, to.z) + radius + 1) - back);
    for (let i = 0; i < local.solid.length; i++) {
      const x = left + i % local.w, z = back + Math.floor(i / local.w), height = grid.solid[grid.cellAt(x, z)] ?? 10;
      local.solid[i] = x >= x0 && x < x1 && z >= z0 && z < z1 && Math.abs(height - 1.2) < 1e-5 ? 0 : height;
    }
    return this.straight(local, from, to, radius);
  }

  /** The caller adds only nonnegative placement penalties. Keep the first tie. */
  spawnPoint(grid: Grid, goal: Point, radius: number, time: number, key: string, penalty: (point: Point) => number) {
    const guide = this.guide(grid, goal, radius, time, key);
    if (!guide) return;
    const { flow, clearance, scale } = guide, nav = clearance.grid;
    let best = Infinity, position: Point | undefined;
    for (let i = 0; i < nav.navCost.length; i++) {
      const base = Math.abs(flow.dist[i] / scale - 16);
      if (base >= best || nav.navCost[i] <= 0) continue;
      const p = { x: (nav.x0 + i % nav.w + .5) / scale, z: (nav.z0 + Math.floor(i / nav.w) + .5) / scale };
      const value = base + penalty(p);
      if (value < best) { best = value; position = p; if (best === 0) break; }
    }
    return position;
  }

  straight(grid: Grid, from: Point, goal: Point, radius: number) {
    if (!grid.los(from.x, from.z, goal.x, goal.z, .05)) return false;
    const dx = goal.x - from.x, dz = goal.z - from.z;
    const length = Math.hypot(dx, dz), samples = Math.ceil(length * (length > 10 ? 2 : 5));
    for (let i = 1; i < samples; i++) {
      if (grid.overlapsSolid(from.x + dx * i / samples, from.z + dz * i / samples, radius, .05)) return false;
    }
    return true;
  }
}
