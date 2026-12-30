// The Library beyond the arena: "as deep and wide as the sea… towers of shelves seemed to be endless" (B1 ch7).
// A procedurally placed canyon of shelf-towers that rise out of sight and fall into the abyss, with galleries,
// bridges, ladders and lanterns on the near ring and cheap single-box impostors on the far ring. A cylinder of
// shelving closes the horizon like a skybox. All books are the procedural spine shader (material 3), so the
// whole backdrop is one static, batched draw.
import { MeshBuilder } from '../../engine/render/mesh';
import { MAP_BOUNDS } from '../map';
import { h01, ladder } from './world-mesh';

export interface BackdropStats { near: number; far: number; bridges: number; galleries: number; lanterns: number }
export const BACKDROP = { top: 300, bottom: -420, nearR: 140, farR: 330, wallR: 420, spacing: 24 };
const BOOK = [0.5, 0.5, 0.5], WOOD = [0.36, 0.24, 0.14], BRASS = [0.6, 0.46, 0.22], LAMP = [1, 0.7, 0.36];

export function buildBackdrop(m: MeshBuilder = new MeshBuilder()): { mesh: MeshBuilder; stats: BackdropStats } {
  const st: BackdropStats = { near: 0, far: 0, bridges: 0, galleries: 0, lanterns: 0 };
  const cx = MAP_BOUNDS.x0 + MAP_BOUNDS.w / 2, cz = MAP_BOUNDS.z0 + MAP_BOUNDS.h / 2; const keep = MAP_BOUNDS.w / 2 + 16;
  const towers: { x0: number; z0: number; x1: number; z1: number; near: boolean }[] = [];
  const S = BACKDROP.spacing; const R = BACKDROP.farR;
  for (let gz = -R; gz <= R; gz += S) for (let gx = -R; gx <= R; gx += S) {
    const jx = (h01(gx, gz, 1) - 0.5) * S * 0.5, jz = (h01(gx, gz, 2) - 0.5) * S * 0.5; const x = cx + gx + jx, z = cz + gz + jz;
    const dist = Math.hypot(x - cx, z - cz); if (dist > R) continue;
    if (Math.abs(x - cx) < keep && Math.abs(z - cz) < keep) continue; // the arena's own walkway stacks live here
    if (h01(gx, gz, 3) < 0.18) continue; // gaps reveal deeper rows and the abyss
    const w = 7 + 11 * h01(gx, gz, 4), d = 7 + 11 * h01(gx, gz, 5);
    towers.push({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, near: dist < BACKDROP.nearR });
  }
  for (const t of towers) {
    const top = BACKDROP.top * (0.6 + 0.4 * h01(t.x0, t.z0, 6)); // tops vanish into darkness well above the fog ceiling
    if (!t.near) { m.box(t.x0, BACKDROP.bottom, t.z0, t.x1, top, t.z1, BOOK, 3, [1, 1, 0, 0, 1, 1]); st.far++; continue; }
    st.near++; m.box(t.x0, BACKDROP.bottom, t.z0, t.x1, top, t.z1, BOOK, 3, [1, 1, 0, 0, 1, 1]);
    // galleries at irregular storeys (wooden walkway + brass rail), lanterns hung from some
    let y = -90 + 30 * h01(t.x0, 7);
    while (y < 110) {
      const dd = 1.4; m.box(t.x0 - dd, y - 0.5, t.z0 - dd, t.x1 + dd, y, t.z1 + dd, WOOD, 2, [1, 1, 1, 1, 1, 1]);
      m.box(t.x0 - dd, y + 1.1, t.z0 - dd, t.x1 + dd, y + 1.3, t.z1 + dd, BRASS, 4, [1, 1, 0, 0, 1, 1]); st.galleries++;
      if (h01(t.x0, y, 8) > 0.55) { const lx = t.x0 + (t.x1 - t.x0) * h01(y, t.z0), lz = t.z0 - dd - 0.2; m.box(lx - 0.35, y + 1.3, lz - 0.35, lx + 0.35, y + 2.1, lz + 0.35, LAMP, 9, [1, 1, 1, 1, 1, 1]); st.lanterns++; }
      if (h01(t.x1, y, 9) > 0.6) ladder(m, t.x0 + 2 + (t.x1 - t.x0 - 4) * h01(y, 10), t.z0 - 0.1, y, y + 14 + 10 * h01(y, 11), true, 1.6);
      y += 16 + 18 * h01(t.z1, y, 12);
    }
  }
  // bridges between neighbouring near towers that face each other along an axis
  const near = towers.filter(t => t.near);
  for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
    const a = near[i], b = near[j]; const ox0 = Math.max(a.x0, b.x0), ox1 = Math.min(a.x1, b.x1), oz0 = Math.max(a.z0, b.z0), oz1 = Math.min(a.z1, b.z1);
    const gapX = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), gapZ = Math.max(a.z0, b.z0) - Math.min(a.z1, b.z1);
    for (let k = 0; k < 2; k++) {
      if (h01(i, j, 20 + k) < 0.45) continue; const y = -70 + 170 * h01(i, j, 30 + k);
      if (oz1 - oz0 > 3 && gapX > 0 && gapX < 34) { const zc = (oz0 + oz1) / 2; const xa = Math.min(a.x1, b.x1), xb = Math.max(a.x0, b.x0); m.box(xa, y - 0.5, zc - 1.2, xb, y, zc + 1.2, WOOD, 2, [1, 1, 1, 1, 1, 1]); m.box(xa, y + 1, zc - 1.2, xb, y + 1.15, zc - 1.05, BRASS, 4); m.box(xa, y + 1, zc + 1.05, xb, y + 1.15, zc + 1.2, BRASS, 4); st.bridges++; }
      else if (ox1 - ox0 > 3 && gapZ > 0 && gapZ < 34) { const xc = (ox0 + ox1) / 2; const za = Math.min(a.z1, b.z1), zb = Math.max(a.z0, b.z0); m.box(xc - 1.2, y - 0.5, za, xc + 1.2, y, zb, WOOD, 2, [1, 1, 1, 1, 1, 1]); m.box(xc - 1.2, y + 1, za, xc - 1.05, y + 1.15, zb, BRASS, 4); m.box(xc + 1.05, y + 1, za, xc + 1.2, y + 1.15, zb, BRASS, 4); st.bridges++; }
    }
  }
  // horizon: an unbroken ring of shelving, inward-facing (skybox-like; almost fully fogged)
  const N = 36; const Rw = BACKDROP.wallR;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    const p0 = [cx + Math.cos(a0) * Rw, cz + Math.sin(a0) * Rw], p1 = [cx + Math.cos(a1) * Rw, cz + Math.sin(a1) * Rw]; const am = (a0 + a1) / 2; const n = [-Math.cos(am), 0, -Math.sin(am)];
    // books shader picks its uv from the dominant normal axis; fine for an almost-fogged wall
    m.quad([p0[0], BACKDROP.bottom, p0[1]], [p0[0], BACKDROP.top, p0[1]], [p1[0], BACKDROP.top, p1[1]], [p1[0], BACKDROP.bottom, p1[1]], n, BOOK, 3);
  }
  // void shell (material 10 renders the elevation-graded fog colour): no clear colour ever shows through
  const E = Rw + 20, T = BACKDROP.top + 40, B = BACKDROP.bottom - 40, V = [0, 0, 0];
  m.quad([cx - E, T, cz - E], [cx + E, T, cz - E], [cx + E, T, cz + E], [cx - E, T, cz + E], [0, -1, 0], V, 10);
  m.quad([cx - E, B, cz - E], [cx - E, B, cz + E], [cx + E, B, cz + E], [cx + E, B, cz - E], [0, 1, 0], V, 10);
  for (const [ax, az, bx, bz] of [[-E, -E, E, -E], [E, -E, E, E], [E, E, -E, E], [-E, E, -E, -E]]) m.quad([cx + ax, B, cz + az], [cx + ax, T, cz + az], [cx + bx, T, cz + bz], [cx + bx, B, cz + bz], [0, 0, 1], V, 10);
  return { mesh: m, stats: st };
}
