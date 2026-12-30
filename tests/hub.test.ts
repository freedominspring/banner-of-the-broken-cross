// The Threshold Archive hub: every station is reachable on foot from the start, the mesh builds, lights exist.
import { describe, it, expect } from 'vitest';
import { buildArchiveGrid, buildArchiveMesh, STATIONS, ROOMS, archiveLights, stationNear } from '../src/game/hub/archive';
const START: [number, number] = [0, 8];
describe('Threshold Archive', () => {
  it('every station is reachable from the start', () => {
    const g = buildArchiveGrid(); const seen = new Uint8Array(g.w * g.h); const q = [g.idx(g.cx(START[0]), g.cz(START[1]))]; expect(g.solid[q[0]]).toBe(0); seen[q[0]] = 1;
    while (q.length) { const i = q.pop()!; const cx = i % g.w, cz = (i / g.w) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = cx + dx, z = cz + dz; if (!g.inside(x, z)) continue; const j = g.idx(x, z); if (!seen[j] && g.solid[j] < 0.05) { seen[j] = 1; q.push(j); } } }
    for (const s of STATIONS) {
      let ok = false; for (let a = 0; a < 32 && !ok; a++) for (let rr = 0.3; rr < s.r - 0.45 && !ok; rr += 0.3) { const x = s.x + Math.cos(a) * rr, z = s.z + Math.sin(a) * rr; const i = g.cellAt(x, z); if (i >= 0 && seen[i]) ok = stationNear(x, z)?.id === s.id || Math.hypot(x - s.x, z - s.z) < s.r; }
      expect(ok, s.id).toBe(true);
    }
    for (const r of ROOMS) { const i = g.cellAt((r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2 + 0.5); expect(seen[i] || g.solid[i] > 0, r.id).toBeTruthy(); }
  });
  it('builds the mesh and lights', () => { const m = buildArchiveMesh(); expect(m.count).toBeGreaterThan(2000); expect(archiveLights().length).toBeGreaterThanOrEqual(8); expect(STATIONS.length).toBe(11); });
});
