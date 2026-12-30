import type { Grid } from '../engine/grid';

/** Bounded A* for the large country. Small original cells retain their tested
 * breadth-first objective routes. Work scales with the route, not the world. */
export function largeCampaignRoute(grid: Grid, from: { x: number; z: number }, target: { x: number; z: number; radius: number }, bodyRadius: number) {
  const start = grid.cellAt(from.x, from.z), goal = grid.cellAt(target.x, target.z);
  if (start < 0 || goal < 0 || grid.navCost[start] <= 0) return [];
  const parent = new Map<number, number>([[start, start]]), costs = new Map<number, number>([[start, 0]]);
  const heap: { cell: number; priority: number; cost: number }[] = [], clear = { x: 0, z: 0, hit: false };
  const point = (cell: number) => ({ x: grid.x0 + cell % grid.w + .5, z: grid.z0 + Math.floor(cell / grid.w) + .5 });
  const estimate = (cell: number) => { const p = point(cell); return Math.abs(p.x - target.x) + Math.abs(p.z - target.z); };
  const push = (entry: typeof heap[number]) => { heap.push(entry); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].priority <= entry.priority) break; heap[i] = heap[p]; i = p; } heap[i] = entry; };
  const pop = () => { const first = heap[0], last = heap.pop()!; if (heap.length) { let i = 0; heap[0] = last; for (;;) { let best = i; const l = i * 2 + 1, r = l + 1; if (l < heap.length && heap[l].priority < heap[best].priority) best = l; if (r < heap.length && heap[r].priority < heap[best].priority) best = r; if (best === i) break; [heap[i], heap[best]] = [heap[best], heap[i]]; i = best; } } return first; };
  push({ cell: start, cost: 0, priority: estimate(start) }); let end = -1, expanded = 0;
  while (heap.length && expanded++ < 100000) {
    const entry = pop(), cell = entry.cell;
    if (entry.cost !== costs.get(cell)) continue;
    const p = point(cell);
    if (Math.hypot(p.x - target.x, p.z - target.z) <= Math.max(.85, target.radius)) { end = cell; break; }
    const cx = cell % grid.w, cz = Math.floor(cell / grid.w);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!grid.inside(cx + dx, cz + dz)) continue;
      const next = grid.idx(cx + dx, cz + dz); if (grid.navCost[next] <= 0) continue;
      const np = point(next); grid.collide(np.x, np.z, bodyRadius, clear); if (clear.hit) continue;
      const cost = entry.cost + grid.navCost[next]; if (cost >= (costs.get(next) ?? Infinity)) continue;
      // Tiny deterministic goal bias breaks the broad equal-cost rectangles
      // of an open field without allocating a world-sized BFS every metre.
      costs.set(next, cost); parent.set(next, cell); push({ cell: next, cost, priority: cost + estimate(next) * 1.001 });
    }
  }
  if (end < 0) return [];
  const reverse = []; for (let cell = end; cell !== start; cell = parent.get(cell)!) reverse.push(point(cell));
  reverse.push(point(start)); reverse.push({ x: from.x, z: from.z }); reverse.reverse();
  grid.collide(target.x, target.z, bodyRadius, clear);
  const last = reverse[reverse.length - 1];
  if (!clear.hit && grid.navCost[goal] > 0 && grid.los(last.x, last.z, target.x, target.z, .05)) reverse.push({ x: target.x, z: target.z });
  return reverse;
}
