// Uniform grid world: collision (circle vs cells), line of sight, and flow-field navigation.
export const SOLID_NONE = 0;
export class Grid {
  readonly w: number; readonly h: number; readonly x0: number; readonly z0: number;
  /** solid height per cell (0 = walkable). >= 1.5 blocks line of sight */
  solid: Float32Array;
  /** cost multiplier for nav (1 normal, >1 slow) ; 0 = impassable for nav */
  navCost: Float32Array;
  zone: Int16Array;     // zone index (-1 none)
  tag: Int16Array;      // door/barricade id (-1 none)
  constructor(x0: number, z0: number, w: number, h: number) {
    this.x0 = x0; this.z0 = z0; this.w = w; this.h = h;
    this.solid = new Float32Array(w * h).fill(10);
    this.navCost = new Float32Array(w * h).fill(0);
    this.zone = new Int16Array(w * h).fill(-1);
    this.tag = new Int16Array(w * h).fill(-1);
  }
  idx(cx: number, cz: number) { return cz * this.w + cx; }
  cx(x: number) { return Math.floor(x - this.x0); }
  cz(z: number) { return Math.floor(z - this.z0); }
  inside(cx: number, cz: number) { return cx >= 0 && cz >= 0 && cx < this.w && cz < this.h; }
  cellAt(x: number, z: number) { const cx = this.cx(x), cz = this.cz(z); return this.inside(cx, cz) ? this.idx(cx, cz) : -1; }
  solidAt(x: number, z: number) { const i = this.cellAt(x, z); return i < 0 ? 10 : this.solid[i]; }
  zoneAt(x: number, z: number) { const i = this.cellAt(x, z); return i < 0 ? -1 : this.zone[i]; }
  /** fill a rect (world coords, inclusive-exclusive) */
  fill(x0: number, z0: number, x1: number, z1: number, fn: (i: number) => void) {
    const a = Math.max(0, this.cx(x0)), b = Math.min(this.w, this.cx(x1 - 1e-6) + 1);
    const c = Math.max(0, this.cz(z0)), d = Math.min(this.h, this.cz(z1 - 1e-6) + 1);
    for (let z = c; z < d; z++) for (let x = a; x < b; x++) fn(this.idx(x, z));
  }

  /** Whether a circle initially overlaps a blocking cell, without resolving its position. */
  overlapsSolid(x: number, z: number, r: number, maxH = 0.05): boolean {
    const a = this.cx(x - r), b = this.cx(x + r), c = this.cz(z - r), d = this.cz(z + r);
    const radiusSquared = r * r;
    for (let cz = c; cz <= d; cz++) for (let cx = a; cx <= b; cx++) {
      const solid = this.inside(cx, cz) ? this.solid[this.idx(cx, cz)] : 10;
      if (solid === SOLID_NONE || solid <= maxH) continue;
      const minX = this.x0 + cx, minZ = this.z0 + cz;
      const dx = x - Math.max(minX, Math.min(x, minX + 1)), dz = z - Math.max(minZ, Math.min(z, minZ + 1));
      if (dx * dx + dz * dz >= radiusSquared) continue;
      return true;
    }
    return false;
  }

  /** resolve a circle against solid cells (height > footY+0.3). Returns pushed position + whether collided */
  collide(x: number, z: number, r: number, out: { x: number; z: number; hit: boolean }, maxH = 0.05) {
    out.hit = false;
    for (let it = 0; it < 3; it++) {
      const a = this.cx(x - r), b = this.cx(x + r), c = this.cz(z - r), d = this.cz(z + r);
      let moved = false;
      for (let cz = c; cz <= d; cz++) for (let cx = a; cx <= b; cx++) {
        const s = this.inside(cx, cz) ? this.solid[this.idx(cx, cz)] : 10;
        if (s === SOLID_NONE || s <= maxH) continue;
        const minX = this.x0 + cx, minZ = this.z0 + cz;
        const px = Math.max(minX, Math.min(x, minX + 1)), pz = Math.max(minZ, Math.min(z, minZ + 1));
        let dx = x - px, dz = z - pz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 < 1e-10) { // center inside cell: push out along shortest axis
          const l = x - minX, rr = minX + 1 - x, t = z - minZ, bb = minZ + 1 - z; const m = Math.min(l, rr, t, bb);
          if (m === l) x = minX - r; else if (m === rr) x = minX + 1 + r; else if (m === t) z = minZ - r; else z = minZ + 1 + r;
        } else { const dd = Math.sqrt(d2); x = px + (dx / dd) * r; z = pz + (dz / dd) * r; }
        moved = true; out.hit = true;
      }
      if (!moved) break;
    }
    out.x = x; out.z = z; return out;
  }

  /** grid DDA line of sight at a given height */
  los(ax: number, az: number, bx: number, bz: number, height = 1.5): boolean {
    return this.raycast(ax, az, bx, bz, height) >= 1;
  }
  /** returns fraction t (0..1) of first blocking cell along segment; 1 if clear */
  raycast(ax: number, az: number, bx: number, bz: number, height = 1.5): number {
    const dx = bx - ax, dz = bz - az; const len = Math.hypot(dx, dz); if (len < 1e-6) return 1;
    let cx = this.cx(ax), cz = this.cz(az); const ex = this.cx(bx), ez = this.cz(bz);
    // Treat effectively axis-aligned rays as such. Floating-point sin(PI), for
    // example, is not zero; stepping hundreds of cells along that axis can
    // escape the grid and produce a bogus camera collision fraction.
    const sx = Math.abs(dx) < 1e-8 ? 0 : Math.sign(dx), sz = Math.abs(dz) < 1e-8 ? 0 : Math.sign(dz);
    const tdx = sx !== 0 ? Math.abs(1 / dx) : Infinity, tdz = sz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tmx = sx > 0 ? (this.x0 + cx + 1 - ax) / dx : sx < 0 ? (this.x0 + cx - ax) / dx : Infinity;
    let tmz = sz > 0 ? (this.z0 + cz + 1 - az) / dz : sz < 0 ? (this.z0 + cz - az) / dz : Infinity;
    let enteredAt = 0;
    for (let n = 0; n < 400; n++) {
      const s = this.inside(cx, cz) ? this.solid[this.idx(cx, cz)] : 10;
      if (s > height) return Math.max(0, Math.min(1, enteredAt));
      if (cx === ex && cz === ez) return 1;
      if (tmx < tmz) { if (tmx > 1) return 1; enteredAt = tmx; cx += sx; tmx += tdx; }
      else { if (tmz > 1) return 1; enteredAt = tmz; cz += sz; tmz += tdz; }
    }
    return 1;
  }
}

/** Dijkstra flow field toward a goal; dist[i] = path cost to goal (Infinity unreachable). */
export class FlowField {
  dist: Float32Array; private heap: Int32Array; private hs = 0; private grid: Grid;
  goalCell = -1;
  constructor(grid: Grid) {
    this.grid = grid;
    this.dist = new Float32Array(grid.w * grid.h);
    // Only the current frontier is queued. Keep its high-water capacity for
    // subsequent builds instead of reserving eight entries for every cell.
    this.heap = new Int32Array(Math.min(2048, this.dist.length));
  }
  build(gx: number, gz: number, maxCost = 400) {
    const g = this.grid; const dist = this.dist; dist.fill(Infinity);
    const start = g.cellAt(gx, gz); this.goalCell = start; if (start < 0) return;
    this.hs = 0; dist[start] = 0; this.push(start);
    const W = g.w;
    while (this.hs > 0) {
      const i = this.pop(); const d = dist[i]; if (d > maxCost) break;
      const x = i % W, z = (i / W) | 0;
      for (let k = 0; k < 8; k++) {
        const ox = DX[k], oz = DZ[k]; const nx = x + ox, nz = z + oz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= g.h) continue;
        const ni = nz * W + nx; const c = g.navCost[ni]; if (c <= 0) continue;
        if (ox !== 0 && oz !== 0) { if (g.navCost[z * W + nx] <= 0 || g.navCost[nz * W + x] <= 0) continue; }
        // Compare at the precision we store. If Float32 rounded a cost up,
        // equal routes otherwise enqueue that cell again, multiplying work
        // across wide rooms even though the stored distance never improves.
        const nd = Math.fround(d + (ox !== 0 && oz !== 0 ? 1.4142 : 1) * c);
        if (nd < dist[ni]) { dist[ni] = nd; this.push(ni); }
      }
    }
  }
  /** steering direction (unit) toward goal from world pos, via lowest neighbouring cell (with interpolation) */
  direction(x: number, z: number, out: [number, number]): boolean {
    const g = this.grid; const cx = g.cx(x), cz = g.cz(z);
    if (!g.inside(cx, cz)) { out[0] = out[1] = 0; return false; }
    const i = g.idx(cx, cz); const d0 = this.dist[i];
    let best = d0, bx = 0, bz = 0;
    for (let k = 0; k < 8; k++) {
      const nx = cx + DX[k], nz = cz + DZ[k]; if (!g.inside(nx, nz)) continue;
      if (DX[k] !== 0 && DZ[k] !== 0) { if (g.navCost[g.idx(nx, cz)] <= 0 || g.navCost[g.idx(cx, nz)] <= 0) continue; }
      const d = this.dist[g.idx(nx, nz)]; if (d < best) { best = d; bx = DX[k]; bz = DZ[k]; }
    }
    if (best === d0 || !isFinite(best)) { out[0] = out[1] = 0; return isFinite(d0); }
    // aim at the neighbour cell centre for smooth steering
    const tx = g.x0 + cx + bx + 0.5, tz = g.z0 + cz + bz + 0.5; const dx = tx - x, dz = tz - z; const l = Math.hypot(dx, dz) || 1;
    out[0] = dx / l; out[1] = dz / l; return true;
  }
  distAt(x: number, z: number) { const i = this.grid.cellAt(x, z); return i < 0 ? Infinity : this.dist[i]; }
  private push(i: number) {
    if (this.hs === this.heap.length) {
      const grown = new Int32Array(Math.max(1, this.hs * 2));
      grown.set(this.heap);
      this.heap = grown;
    }
    const h = this.heap, d = this.dist; let n = this.hs++; h[n] = i;
    while (n > 0) { const p = (n - 1) >> 1; if (d[h[p]] <= d[h[n]]) break; const t = h[p]; h[p] = h[n]; h[n] = t; n = p; }
  }
  private pop() {
    const h = this.heap, d = this.dist; const top = h[0]; h[0] = h[--this.hs]; let n = 0;
    for (;;) { const l = 2 * n + 1, r = l + 1; let m = n; if (l < this.hs && d[h[l]] < d[h[m]]) m = l; if (r < this.hs && d[h[r]] < d[h[m]]) m = r; if (m === n) break; const t = h[m]; h[m] = h[n]; h[n] = t; n = m; }
    return top;
  }
}
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/** spatial hash for dynamic actors (2m cells) */
export class SpatialHash {
  private cells = new Map<number, number[]>(); constructor(public size = 2) {}
  private occupied: number[][] = [];
  clear() {
    for (const bucket of this.occupied) bucket.length = 0;
    this.occupied.length = 0;
  }
  private key(cx: number, cz: number) { return ((cx + 1000) << 12) ^ (cz + 1000); }
  insert(id: number, x: number, z: number) {
    const k = this.key(Math.floor(x / this.size), Math.floor(z / this.size));
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    if (!c.length) this.occupied.push(c);
    c.push(id);
  }
  query(x: number, z: number, r: number, out: number[]) {
    out.length = 0; const s = this.size; const a = Math.floor((x - r) / s), b = Math.floor((x + r) / s), c = Math.floor((z - r) / s), d = Math.floor((z + r) / s);
    for (let cz = c; cz <= d; cz++) for (let cx = a; cx <= b; cx++) { const l = this.cells.get(this.key(cx, cz)); if (l) for (const id of l) out.push(id); }
    return out;
  }
}
