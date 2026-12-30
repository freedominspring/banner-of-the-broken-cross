// Builds greybox world geometry from the arena grid + prop data (floors per zone, greedy-merged wall runs,
// props, doors and barricades). Pure (no GL) so it can be tested headless.
import { MeshBuilder } from '../../engine/render/mesh';
import type { Arena } from '../map';
import { ZONES } from '../map';
import { buildCampaignScenery } from './campaign-scenery';
import { towerFloorDressing, towerStairFrames } from './horde-tower';
import { roomWallMaterial } from './horde-wall-materials';
import { towerRoomDetail } from './horde-room-detail';
import { FLOOR_HEIGHT, STAIR, stairHeight, towerSceneFloors } from '../horde-tower-map';
import type { CampaignCellId } from '../campaign-cells';
import { buildMissionTwoScenery } from '../mission-two-world';
import { buildMissionThreeScenery } from '../mission-three-world';

/** gameplay-relevant wall height (camera collision, tests). The rendered stacks rise far beyond it, out of sight. */
export const WALL_H = 7.5;
/** rendered height of the Library's shelf-towers: "towers of shelves seemed to be endless" (B1 ch7) */
export const STACK_H = 64;
/** walkway decks are the tops of stacks that fall away into the abyss below */
export const ABYSS_Y = -240;
const MAT_COLOR: Record<number, number[]> = {
  0: [0.42, 0.36, 0.3], 1: [0.36, 0.34, 0.32], 2: [0.42, 0.28, 0.16], 3: [0.5, 0.5, 0.5], 4: [0.55, 0.42, 0.22],
  5: [0.55, 0.12, 0.1], 6: [0.2, 0.16, 0.14], 7: [0.62, 0.6, 0.56], 8: [0.18, 0.24, 0.3], 9: [1, 0.8, 0.5],
};
const ZONE_WALL: Record<string, number> = { bw: 6, eh: 6, ts: 3, pl: 3, ch: 3, ek: 3, bq: 3, os: 3, wr: 4, sb: 7, tavern: 2 };
/** zones whose shelves burned: "Shelves that once rose four stories ended in charred spears" (B2) */
export const BURNED = new Set(['bw', 'eh']);
const RAIL = [0.3, 0.24, 0.18], BRASS = [0.62, 0.48, 0.24], LAMP = [1, 0.72, 0.38];
/** deterministic hash for set dressing (identical every build so screenshots and tests are stable) */
/** low-shelf height: above the gameplay wall (camera collision) but far below the towers either side */
export const LOW_SHELF = 10;
/** rendered height of the shelf-tower a wall cell belongs to (6 m chunks): ~25% are low shelves, gaps between towers */
export function towerH(wx: number, wz: number): number { const a = Math.floor(wx / 6), b = Math.floor(wz / 6); const r = h01(a, b, 41); return r < 0.25 ? LOW_SHELF : Math.round(40 + 75 * h01(a, b, 42)); }
export function h01(a: number, b = 0, c = 0) { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); }

export interface WorldStats { railCells: number; chasmCells: number; lowCells: number; tallCells: number; charredCells: number; galleries: number; bridges: number; ladders: number }
export const lastWorldStats: WorldStats = { railCells: 0, chasmCells: 0, lowCells: 0, tallCells: 0, charredCells: 0, galleries: 0, bridges: 0, ladders: 0 };

export function buildWorldMesh(a: Arena): MeshBuilder {
  if (a.hordeFloor === undefined) return buildFloorMesh(a);
  const scene = new MeshBuilder(), flights = new Set<number>();
  for (const floor of towerSceneFloors(a)) {
    appendMesh(scene, buildFloorMesh(floor));
    if (floor.hordeFloor! < 4) flights.add(floor.hordeFloor!);
    if (floor.hordeFloor! > -4) flights.add(floor.hordeFloor! - 1);
  }
  for (const lower of [...flights].sort((x, y) => x - y)) connectedStairMesh(scene, lower);
  return scene;
}

function buildFloorMesh(a: Arena): MeshBuilder {
  const m = new MeshBuilder(); const g = a.grid; const st = lastWorldStats; Object.assign(st, { railCells: 0, chasmCells: 0, lowCells: 0, tallCells: 0, charredCells: 0, galleries: 0, bridges: 0, ladders: 0 });
  if (a.campaignCell) {
    if (a.campaignCell.startsWith('m3-')) { buildMissionThreeScenery(m, a); return m; }
    if (a.campaignCell.startsWith('m2-')) { buildMissionTwoScenery(m, a); return m; }
    buildCampaignScenery(m, a);
    if (a.campaignCell !== 'storm' && a.campaignCell !== 'dream-room') buildMissionOneDressing(m, a.campaignCell);
    return m;
  }
  const zones = a.zones ?? ZONES;
  const tower = a.hordeFloor !== undefined;
  const wallHeight = (cx: number, cz: number) => Math.min(tower ? FLOOR_HEIGHT - 1 : Infinity, a.backdrop === 'none' ? WALL_H : towerH(g.x0 + cx + .5, g.z0 + cz + .5));
  // floors: one quad per zone (tiling done in shader); each walkway deck is the top of a stack that drops into the abyss
  for (const z of zones) {
    const [x0, z0, x1, z1] = z.rect; m.floor(x0, z0, x1, z1, 0, MAT_COLOR[z.floor], z.floor);
    const burned = BURNED.has(z.id); const sm = burned ? 6 : 3;
    if (tower) {
      // Real storeys have thin decks, not solid columns extending through all
      // basements. Keep the north edge flush with the attached stair mouths.
      m.box(x0, -.4, z0, x1, -.02, z1, MAT_COLOR[sm], sm, [1, 1, 0, 1, 1, 1]);
      continue;
    }
    m.box(x0 - 1, ABYSS_Y, z0 - 1, x1 + 1, -0.6, z1 + 1, MAT_COLOR[sm], sm, [1, 1, 0, 0, 1, 1]);
    m.box(x0 - 1.4, -0.6, z0 - 1.4, x1 + 1.4, -0.02, z1 + 1.4, MAT_COLOR[2], 2, [1, 1, 0, 1, 1, 1]); // carved deck lip
    // lower walkways ring the stack below: the arena's other levels, seen over the balustrades
    for (const ly of [-9, -22, -41]) { gallery(m, x0 - 1, z0 - 1, x1 + 1, z1 + 1, ly, 1.6, burned); st.galleries++; }
  }
  for (const d of a.doors) m.floor(d.rect[0], d.rect[1], d.rect[2], d.rect[3], 0.001, MAT_COLOR[0], 0);
  for (const t of a.thresholds) { m.floor(t.barricade[0], t.barricade[1], t.barricade[2], t.barricade[3], 0.001, MAT_COLOR[6], 6); m.floor(t.spawn[0] - 1, t.spawn[1] - 1, t.spawn[0] + 1, t.spawn[1] + 1, 0.001, [0.08, 0.06, 0.06], 6); }
  // walls: boundary cells (solid outside walkable). Each is classified as a towering stack, an open balustrade on
  // the outer edge (looking out over the canyon of shelves) or, in the burned wing, a charred spear.
  const W = g.w, H = g.h; const wallMat = new Int8Array(W * H).fill(-1); const kind = new Int8Array(W * H); const elig = new Uint8Array(W * H); // kind: 0 tall, 1 rail, 2 charred; elig: chasm-window candidate
  const roomFaces = tower ? new Int16Array(W * H * 4).fill(-1) : undefined;
  const roomFacing = (cx: number, cz: number) => {
    if (!g.inside(cx, cz)) return -1;
    const cell = g.idx(cx, cz);
    return g.solid[cell] <= .05 && g.navCost[cell] > 0 && g.tag[cell] < 0 ? roomWallMaterial(a.hordeFloor!, g.zone[cell]) ?? -1 : -1;
  };
  const sameRoomFaces = (left: number, right: number) => !roomFaces || (
    roomFaces[4 * left] === roomFaces[4 * right] && roomFaces[4 * left + 1] === roomFaces[4 * right + 1]
    && roomFaces[4 * left + 2] === roomFaces[4 * right + 2] && roomFaces[4 * left + 3] === roomFaces[4 * right + 3]);
  const isWall = (cx: number, cz: number) => {
    const z = g.z0 + cz + .5, x = g.x0 + cx + .5;
    // The connected stair tower has its own physical rails; generic shelf
    // walls here would close the mouths or intersect the elevated flights.
    if (tower && z < STAIR.entry && Math.abs(x) < 14) return false;
    return !g.inside(cx, cz) || (g.solid[g.idx(cx, cz)] >= 9.5 && g.tag[g.idx(cx, cz)] < 0);
  };
  const walk = (cx: number, cz: number) => g.inside(cx, cz) && !isWall(cx, cz);
  const nearSpawn = (x: number, z: number) => a.thresholds.some(t => Math.abs(t.spawn[0] - x) < 5 && Math.abs(t.spawn[1] - z) < 5) || a.doors.some(d => x > d.rect[0] - 3 && x < d.rect[2] + 3 && z > d.rect[1] - 3 && z < d.rect[3] + 3);
  for (let cz = 0; cz < H; cz++) for (let cx = 0; cx < W; cx++) {
    if (!isWall(cx, cz)) continue; let zi = -1; let ox = 0, oz = 0;
    for (let dz = -1; dz <= 1 && zi < 0; dz++) for (let dx = -1; dx <= 1 && zi < 0; dx++) { const nx = cx + dx, nz = cz + dz; if (walk(nx, nz)) { zi = g.zone[g.idx(nx, nz)]; ox = -dx; oz = -dz; } }
    if (!(zi >= 0 || (zi === -1 && hasOpenNeighbor(g, cx, cz, isWall)))) continue;
    const zid = zones[zi]?.id ?? '';
    // This chapter's Beatitudes stage is an open hillside; enclosing the map
    // with the generic room walls makes it read like another indoor library.
    if (a.campaignTheme === 'mission-one' && zid === 'hillside') continue;
    const i = g.idx(cx, cz); wallMat[i] = ZONE_WALL[zid] ?? 1;
    if (roomFaces) {
      roomFaces[4 * i] = roomFacing(cx + 1, cz); roomFaces[4 * i + 1] = roomFacing(cx - 1, cz);
      roomFaces[4 * i + 2] = roomFacing(cx, cz + 1); roomFaces[4 * i + 3] = roomFacing(cx, cz - 1);
    }
    const wx = g.x0 + cx + 0.5, wz = g.z0 + cz + 0.5; ox = 0; oz = 0; // outward = away from a cardinal walkable neighbour
    if (walk(cx + 1, cz)) ox = -1; else if (walk(cx - 1, cz)) ox = 1; else if (walk(cx, cz + 1)) oz = -1; else if (walk(cx, cz - 1)) oz = 1;
    // outer edge: nothing walkable for 10 cells beyond, i.e. the deck's rim above the abyss
    let outer = a.backdrop !== 'none' && (ox !== 0 || oz !== 0) && !nearSpawn(wx, wz);
    for (let k = 1; k <= 6 && outer; k++) for (let s = -2; s <= 2 && outer; s++) { const qx = cx + ox * k + (oz ? s : 0), qz = cz + oz * k + (ox ? s : 0); if (walk(qx, qz)) outer = false; }
    // chasm window: an inter-deck gap (2+ open cells beyond) where some stretches open onto the drop between stacks
    let chasm = (ox !== 0 || oz !== 0) && !nearSpawn(wx, wz);
    for (let k = 1; k <= 2 && chasm; k++) { const qx = cx + ox * k, qz = cz + oz * k; if (walk(qx, qz)) chasm = false; }
    if (chasm && !outer && !BURNED.has(zid)) elig[i] = 1;
    if (BURNED.has(zid)) { kind[i] = 2; st.charredCells++; }
    else if (outer && h01(Math.floor(wx / 7), Math.floor(wz / 7), 3) < 0.9) { kind[i] = 1; st.railCells++; }
    else if (chasm && !outer && h01(Math.floor(wx / 8), Math.floor(wz / 8), 13) < 0.5) { kind[i] = 1; st.railCells++; st.chasmCells++; }
    else { st.tallCells++; if (towerH(wx, wz) <= LOW_SHELF) st.lowCells++; }
  }
  // every zone side that faces a chasm opens at least once: a balustraded window over the drop between stacks
  for (const zn of zones) {
    if (BURNED.has(zn.id)) continue; const [x0, z0, x1, z1] = zn.rect;
    const sides: [number, number][][] = [[], [], [], []];
    for (let x = x0; x < x1; x++) { sides[0].push([g.cx(x + 0.5), g.cz(z0 - 0.5)]); sides[1].push([g.cx(x + 0.5), g.cz(z1 + 0.5)]); }
    for (let z = z0; z < z1; z++) { sides[2].push([g.cx(x0 - 0.5), g.cz(z + 0.5)]); sides[3].push([g.cx(x1 + 0.5), g.cz(z + 0.5)]); }
    for (const side of sides) {
      const cells = side.filter(([cx, cz]) => g.inside(cx, cz)).map(([cx, cz]) => g.idx(cx, cz));
      if (cells.some(i => kind[i] === 1)) continue;
      // longest run of eligible tall cells; open its middle (up to 8 cells)
      let best = [0, 0], s0 = -1;
      for (let k = 0; k <= cells.length; k++) { const ok = k < cells.length && elig[cells[k]] && kind[cells[k]] === 0; if (ok && s0 < 0) s0 = k; if (!ok && s0 >= 0) { if (k - s0 > best[1] - best[0]) best = [s0, k]; s0 = -1; } }
      const len = best[1] - best[0]; if (len < 4) continue; const n = Math.min(8, len), a = best[0] + Math.floor((len - n) / 2);
      for (let k = a; k < a + n; k++) { kind[cells[k]] = 1; st.railCells++; st.chasmCells++; st.tallCells--; }
    }
  }
  for (let cz = 0; cz < H; cz++) {
    let cx = 0;
    while (cx < W) {
      const i0 = g.idx(cx, cz); const mat = wallMat[i0]; if (mat < 0) { cx++; continue; }
      const k = kind[i0]; const th = wallHeight(cx, cz); let ex = cx + 1;
      while (ex < W && wallMat[g.idx(ex, cz)] === mat && kind[g.idx(ex, cz)] === k && k !== 2
        && (k !== 0 || (wallHeight(ex, cz) === th && sameRoomFaces(i0, g.idx(ex, cz))))) ex++;
      const x0 = g.x0 + cx, x1 = g.x0 + ex, z0 = g.z0 + cz, z1 = z0 + 1;
      const legacy = k === 2 ? 6 : mat;
      const faces = roomFaces && k !== 1 ? Array.from(roomFaces.subarray(4 * i0, 4 * i0 + 4), slot => slot < 0 ? legacy : legacy * 256 + slot) : undefined;
      if (k === 0) {
        // individual shelf-towers of differing height; low stretches are gaps you see the soaring stacks through
        m.box(x0, 0, z0, x1, th, z1, MAT_COLOR[mat], mat, undefined, faces);
        for (let y = 9; y < Math.min(th - 1, 60); y += 9.5) m.box(x0 - 0.06, y, z0 - 0.06, x1 + 0.06, y + 0.22, z1 + 0.06, BRASS, 4);
        if (th <= LOW_SHELF) { m.box(x0 - 0.15, th, z0 - 0.15, x1 + 0.15, th + 0.35, z1 + 0.15, MAT_COLOR[2], 2); if (h01(x0, z0, 17) < 0.35) m.box((x0 + x1) / 2 - 0.2, th + 0.35, z0 + 0.3, (x0 + x1) / 2 + 0.2, th + 0.8, z1 - 0.3, LAMP, 9); }
      } else if (k === 1) balustrade(m, x0, z0, x1, z1);
      else charred(m, x0, z0, x1, z1, faces);
      cx = ex;
    }
  }
  if (tower) towerRoomDetail(m, a, (x, z) => {
    const cell = g.cellAt(x, z);
    return cell >= 0 && wallMat[cell] >= 0 && (kind[cell] === 2 || (kind[cell] === 0 && wallHeight(g.cx(x), g.cz(z)) >= 4.3));
  });
  if (!tower && a.backdrop !== 'none') upperGalleries(m, a, wallMat, kind);
  if (!tower && a.backdrop !== 'none') burnedRoof(m, zones);
  // props
  for (const p of a.props) { const y0 = p.y0 ?? 0; m.box(p.rect[0], y0, p.rect[1], p.rect[2], y0 + Math.max(0.03, p.h), p.rect[3], p.color ?? MAT_COLOR[p.mat], p.mat); }
  if (a.hordeFloor !== undefined) towerFloorDressing(m, a);
  if (a.hordeFloor !== undefined) {
    for (const [x0, x1] of [[-14, -11], [-5, 5], [11, 14]]) m.box(x0, 0, -26.15, x1, 1.2, -26, BRASS, 4);
    // Giant props, shelf caps and authored dressing cannot penetrate the next
    // storey. Campaign keeps its original abyss, roofs and towering shelves.
    for (let i = 1; i < m.data.length; i += 11) m.data[i] = Math.min(m.data[i], FLOOR_HEIGHT - 1);
    translateMeshY(m, a.hordeFloor * FLOOR_HEIGHT);
  }
  return m;
}

function appendMesh(target: MeshBuilder, source: MeshBuilder) {
  // Avoid spread's argument-count limit on complete two-floor libraries.
  for (const value of source.data) target.data.push(value);
  target.count += source.count;
}
function translateMeshY(m: MeshBuilder, y: number) { if (y) for (let i = 1; i < m.data.length; i += 11) m.data[i] += y; }
function connectedStairMesh(m: MeshBuilder, lower: number) {
  const stone = [.36, .34, .43], brass = [.7, .52, .25], base = lower * FLOOR_HEIGHT;
  for (const x of [-8, 8]) {
    const landing = base + (x < 0 ? 12 : 0);
    m.box(x - 3, landing - .3, -26, x + 3, landing, -22, stone, 7);
    for (let i = 0; i < 52; i++) {
      const z1 = STAIR.entry - i * STAIR.tread, z0 = z1 - STAIR.tread, y = stairHeight(lower, x, (z0 + z1) / 2);
      m.box(x - 3, y - .35, z0, x + 3, y, z1, stone, 7);
      m.box(x - 3, y + .002, z1 - .045, x + 3, y + .018, z1, brass, 4);
      for (const edge of [x - 3, x + 3]) {
        m.box(edge - .065, y + 1.1, z0, edge + .065, y + 1.2, z1, brass, 4);
        if (i % 4 === 0) m.box(edge - .07, y, z0, edge + .07, y + 1.2, z0 + .12, brass, 4);
        if (i % 16 === 0 && Math.abs(edge) === 11) m.box(edge - .15, y + 1.25, z0, edge + .15, y + 1.6, z0 + .3, [.7, .6, 1], 9);
      }
    }
  }
  m.box(-11, base + 5.65, -58, 11, base + 6, -52, stone, 7);
  // Back and side rails leave both turning corners and floor mouths open.
  m.box(-11, base + 7.1, -58, 11, base + 7.2, -57.85, brass, 4);
  for (const x of [-11, 11]) m.box(x - .07, base + 7.1, -58, x + .07, base + 7.2, -52, brass, 4);
  for (let x = -10; x <= 10; x += 2) m.box(x - .07, base + 6, -58, x + .07, base + 7.2, -57.85, brass, 4);
}

/** Mission-specific set dressing. Kept as authored geometry, not a flat backdrop,
 * so the player can move through each location with the same camera and cast. */
function buildMissionOneDressing(m: MeshBuilder, cell: CampaignCellId) {
  const timber = [0.29, 0.17, 0.095], oldTimber = [0.19, 0.13, 0.085], paleStone = [0.48, 0.44, 0.37], darkStone = [0.24, 0.23, 0.21];
  const addBarrel = (x: number, z: number, y = 0, r = 0.42, h = 1.05, color = [0.32, 0.19, 0.11]) => {
    cylinderY(m, x, z, y, r, h, color, 2, 9);
    cylinderY(m, x, z, y + 0.16, r + 0.035, 0.075, [0.35, 0.34, 0.29], 4, 9);
    cylinderY(m, x, z, y + h - 0.22, r + 0.035, 0.075, [0.35, 0.34, 0.29], 4, 9);
  };
  const addCrate = (x: number, z: number, w = 1, d = 0.8, h = 0.8, y = 0) => {
    m.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, timber, 2);
    m.box(x - w / 2, y + h - 0.1, z - d / 2 - 0.035, x + w / 2, y + h, z + d / 2 + 0.035, [0.42, 0.28, 0.16], 4);
    m.box(x - w / 2 + 0.12, y + h + 0.01, z - 0.035, x + w / 2 - 0.12, y + h + 0.07, z + 0.035, oldTimber, 2);
  };
  const addLantern = (x: number, z: number, y = 2.7, color = [1, 0.58, 0.2]) => {
    m.box(x - 0.08, y - 0.3, z - 0.08, x + 0.08, y + 0.35, z + 0.08, darkStone, 6);
    m.box(x - 0.22, y - 0.14, z - 0.22, x + 0.22, y + 0.14, z + 0.22, color, 9);
    m.box(x - 0.27, y + 0.14, z - 0.27, x + 0.27, y + 0.21, z + 0.27, [0.12, 0.1, 0.08], 6);
  };
  const addOlive = (x: number, z: number, scale = 1) => {
    cylinderY(m, x, z, 0, 0.25 * scale, 2.4 * scale, [0.31, 0.24, 0.15], 2, 7);
    m.box(x - 1.25 * scale, 2 * scale, z - 0.85 * scale, x + 1.1 * scale, 3.6 * scale, z + 0.8 * scale, [0.22, 0.32, 0.2], 0);
    m.box(x - 0.9 * scale, 2.8 * scale, z - 0.65 * scale, x + 1.4 * scale, 4.1 * scale, z + 0.45 * scale, [0.29, 0.38, 0.24], 0);
    m.box(x - 1.55 * scale, 2.4 * scale, z - 0.2 * scale, x + 0.3 * scale, 3.55 * scale, z + 0.95 * scale, [0.26, 0.36, 0.23], 0);
  };
  const addPillar = (x: number, z: number, h: number, color = paleStone) => {
    m.box(x - 0.58, 0, z - 0.58, x + 0.58, 0.35, z + 0.58, darkStone, 6);
    m.box(x - 0.38, 0.35, z - 0.38, x + 0.38, h - 0.4, z + 0.38, color, 7);
    m.box(x - 0.62, h - 0.4, z - 0.62, x + 0.62, h, z + 0.62, [0.58, 0.52, 0.42], 4);
  };
  const floorStones = (x0: number, z0: number, x1: number, z1: number, step = 1.35, col = [0.38, 0.34, 0.29]) => {
    for (let z = z0 + 0.25; z < z1 - 0.25; z += step) for (let x = x0 + 0.25; x < x1 - 0.25; x += step) {
      const jitter = h01(x, z, 17); const w = step * (0.92 + jitter * 0.06), d = step * (0.92 + h01(z, x, 21) * 0.06);
      const c = 0.88 + h01(x, z, 23) * 0.22;
      m.box(x, 0.012, z, Math.min(x + w, x1), 0.026, Math.min(z + d, z1), [col[0] * c, col[1] * c, col[2] * c], 12);
    }
  };

  // London tavern: irregular flagstones, framed shutters, cross-beams, bar clutter and a deep hearth.
  if (cell === 'tavern') {
  floorStones(-18, -14, 18, 14, 2, [0.31, 0.24, 0.17]);
  for (const x of [-16, -11, -6, 0, 6, 11, 16]) {
    m.box(x - 0.16, 0, -13.8, x + 0.16, 6.6, -13.45, oldTimber, 2);
    m.box(x - 0.16, 0, 13.45, x + 0.16, 6.6, 13.8, timber, 2);
    m.box(x - 0.11, 6.25, -13.8, x + 0.11, 6.75, 13.8, timber, 2);
  }
  for (const z of [-10, -5, 0, 5, 10]) m.box(-18, 6.35, z - 0.12, 18, 6.65, z + 0.12, oldTimber, 2);
  for (const x of [-14, -9, 9, 14]) {
    m.box(x - 1.2, 3.3, -14.1, x + 1.2, 5.5, -13.9, [0.15, 0.11, 0.08], 6);
    m.box(x - 1.04, 3.55, -13.85, x + 1.04, 5.25, -13.7, [0.34, 0.42, 0.43], 8);
    for (const y of [3.6, 4.45, 5.2]) m.box(x - 1.05, y, -13.68, x + 1.05, y + 0.06, -13.55, timber, 2);
    m.box(x - 0.05, 3.55, -13.65, x + 0.05, 5.25, -13.54, timber, 2);
    addLantern(x, -12.9, 4.1, [1, 0.62, 0.28]);
  }
  // rafters and hanging iron chandelier
  for (const z of [-11, -7, -3, 1, 5, 9, 12]) m.box(-18, 6.55, z - 0.14, 18, 6.86, z + 0.14, [0.25, 0.15, 0.09], 2);
  cylinderY(m, 0, 0, 5.4, 1.15, 0.08, [0.12, 0.1, 0.08], 6, 8);
  for (const [x, z] of [[-0.95, 0], [0.95, 0], [0, -0.95], [0, 0.95]] as const) addLantern(x, z, 5.05, [1, 0.63, 0.28]);
  // hearth flue, dressed stone mantle and iron pot
  m.box(11.7, 0, 9, 17.5, 4.8, 13.5, [0.31, 0.28, 0.24], 7);
  m.box(12.4, 0, 9.7, 16.8, 3.2, 12.85, [0.08, 0.065, 0.045], 6);
  m.box(11.4, 3.1, 9.2, 17.8, 3.45, 13.2, [0.52, 0.43, 0.31], 4);
  m.box(12.8, 3.45, 10.15, 16.4, 6.7, 12.6, [0.29, 0.25, 0.21], 7);
  cylinderY(m, 14.6, 11.4, 1.1, 0.62, 0.62, [0.14, 0.12, 0.09], 6, 10);
  for (const [x, z] of [[-10, -7], [10, -7], [-10, 7], [10, 7]] as const) {
    m.box(x - 0.12, 0, z - 0.12, x + 0.12, 0.82, z + 0.12, oldTimber, 2);
    m.box(x - 0.9, 0.82, z - 0.52, x + 0.9, 1, z + 0.52, timber, 2);
    addCrate(x + (x < 0 ? 1 : -1), z, 0.55, 0.55, 0.5);
  }
  for (const [x, z] of [[-6, -5], [6, -5], [-6, 5], [6, 5]] as const) addBarrel(x, z, 0, 0.38, 0.9);
  for (const [x, z] of [[-3.1, -10.1], [3.1, -10.1], [-11, 2.5], [11, 2.5]] as const) {
    m.box(x - 0.06, 1.55, z - 0.06, x + 0.06, 2.0, z + 0.06, [0.14, 0.1, 0.06], 6);
    m.box(x - 0.13, 1.94, z - 0.13, x + 0.13, 2.05, z + 0.13, [1, 0.7, 0.3], 9);
  }
  for (const [x, z] of [[-2.8, -9.6], [0, -9.6], [2.8, -9.6], [-10, 0], [10, 0]] as const) {
    cylinderY(m, x, z, 1.38, 0.11, 0.14, [0.55, 0.36, 0.15], 4, 8);
  }

  // Rain alley: cobbles, wall buttresses, barred windows, drain channels, refuse and street lamps.
  }
  if (cell === 'alley') {
  floorStones(-15, 30, 15, 52, 1.05, [0.28, 0.29, 0.3]);
  for (const z of [32, 38, 44, 50]) for (const x of [-15.45, 15.45]) {
    m.box(x - 0.4, 0, z - 0.42, x + 0.4, 4.8, z + 0.42, [0.33, 0.3, 0.27], 7);
    m.box(x - 0.52, 4.8, z - 0.5, x + 0.52, 5.1, z + 0.5, [0.42, 0.37, 0.31], 7);
  }
  for (const [x, z] of [[-14.7, 36], [15, 46]] as const) {
    m.box(x - 0.09, 1, z - 0.09, x + 0.09, 4, z + 0.09, oldTimber, 2);
    m.box(x - 0.7, 3.4, z - 0.08, x + 0.08, 3.55, z + 0.08, oldTimber, 2);
    addLantern(x - 0.5, z, 3.1, [0.78, 0.69, 0.47]);
  }
  for (const [x, z] of [[-10, 34], [10, 39], [-12, 47], [7, 50]] as const) addCrate(x, z, 0.9, 0.8, 0.85);
  addBarrel(-9, 45, 0, 0.42, 1.0, [0.2, 0.22, 0.24]); addBarrel(12, 33, 0, 0.42, 1.0, [0.2, 0.22, 0.24]);
  for (const [x, z] of [[-2, 34], [3, 43], [0, 49]] as const) m.box(x - 1.8, 0.018, z - 0.7, x + 1.8, 0.035, z + 0.7, [0.1, 0.17, 0.21], 8);
  m.box(-15, 5.2, 29.4, 15, 5.5, 29.8, paleStone, 7); // entry lintel
  m.box(-15, 5.15, 52.6, 15, 5.45, 53, darkStone, 6); // tight old-city arch silhouette

  // Council chamber: formal processional floor, high piers, colored windows, standards and reliquary.
  }
  if (cell === 'council') {
  floorStones(-17, 68, 17, 92, 2, [0.38, 0.35, 0.3]);
  for (const x of [-15, -9, 9, 15]) for (const z of [70, 90]) {
    addPillar(x, z, 7.8, paleStone);
    m.box(x - 0.75, 4.2, z - 0.18, x + 0.75, 6.9, z + 0.18, [0.43, 0.12, 0.1], 5);
    m.box(x - 0.52, 4.55, z - 0.2, x + 0.52, 6.7, z + 0.2, [0.58, 0.42, 0.2], 4);
  }
  for (const x of [-6, 0, 6]) {
    m.box(x - 1.1, 2.0, 93.5, x + 1.1, 6.0, 93.8, [0.08, 0.12, 0.15], 12);
    for (const y of [2.3, 3.2, 4.1, 5.0]) m.box(x - 1, y, 93.45, x + 1, y + 0.55, 93.5, y % 2 ? [0.5, 0.22, 0.12] : [0.18, 0.3, 0.39], 4);
  }
  // raised speaking dais, carved bands, and the vessel that focuses the debate
  m.box(-4, 0.04, 82.5, 4, 0.26, 87.5, darkStone, 6);
  m.box(-3.7, 0.26, 82.8, 3.7, 0.42, 87.2, [0.48, 0.39, 0.25], 4);
  m.box(-1.7, 1.18, 77.4, 1.7, 1.28, 79.7, [0.56, 0.42, 0.18], 4);
  cylinderY(m, 0, 78.5, 1.28, 0.55, 0.52, [0.55, 0.37, 0.11], 4, 10);
  cylinderY(m, 0, 78.5, 1.82, 0.18, 0.48, [0.77, 0.63, 0.34], 4, 10);
  m.box(-0.75, 2.25, 78.25, 0.75, 2.38, 78.75, [1, 0.82, 0.4], 9);
  for (const [x, z] of [[-14, 79], [14, 79], [-10, 84], [10, 84]] as const) addLantern(x, z, 3.0, [0.95, 0.7, 0.36]);
  for (const x of [-11, 11]) {
    m.box(x - 0.45, 0, 85, x + 0.45, 1.4, 86, timber, 2);
    m.box(x - 0.65, 1.4, 84.8, x + 0.65, 1.6, 86.2, [0.43, 0.32, 0.2], 4);
    m.box(x - 0.12, 1.62, 85.2, x + 0.12, 2.5, 85.8, [0.69, 0.61, 0.48], 7);
  }

  // Labor camp barracks: bunk room cutaway, inspection bell and camp hardware.
  }
  if (cell === 'camp-barracks') {
  floorStones(-5, 109, 5, 116, 1.45, [0.28, 0.25, 0.21]);
  // roof remains open in the center so the room reads as a playable cutaway
  m.box(-6.3, 3.35, 108.8, -5.7, 4.15, 117.2, oldTimber, 2);
  m.box(5.7, 3.35, 108.8, 6.3, 4.15, 117.2, oldTimber, 2);
  m.box(-6.3, 3.35, 108.8, 6.3, 4.15, 109.4, oldTimber, 2);
  m.box(-6.3, 3.35, 116.8, -1.15, 4.15, 117.4, oldTimber, 2); m.box(1.15, 3.35, 116.8, 6.3, 4.15, 117.4, oldTimber, 2);
  // East-facing window: an accessible interior marker looks out toward the furnace yard.
  m.box(5.2, 2.35, 112.5, 6, 3.3, 114.5, oldTimber, 2);
  m.box(5.12, 1.05, 112.42, 5.34, 2.4, 112.68, oldTimber, 2);
  m.box(5.12, 1.05, 114.32, 5.34, 2.4, 114.58, oldTimber, 2);
  m.box(5.12, 2.28, 112.5, 5.34, 2.42, 114.5, oldTimber, 2);
  m.box(5.12, 1.05, 112.5, 5.34, 1.2, 114.5, oldTimber, 2);
  m.box(5.12, 1.2, 113.45, 5.34, 2.28, 113.55, [0.24, 0.21, 0.16], 6);
  m.box(-6.3, 4.15, 108.8, 6.3, 4.45, 117.4, [0.24, 0.18, 0.12], 2);
  m.box(-6.2, 2.95, 108.95, 6.2, 3.15, 117.1, [0.39, 0.28, 0.18], 2);
  // visible bunks, rolled blankets, footlockers and personal scraps
  for (const x of [-4.35, -2.6, 2.6, 4.35]) {
    m.box(x - 0.72, 0, 110.3, x + 0.72, 0.48, 112.9, [0.29, 0.2, 0.13], 2);
    m.box(x - 0.62, 0.5, 110.42, x + 0.62, 0.68, 112.78, [0.39, 0.32, 0.25], 6);
    m.box(x - 0.56, 0.69, 110.5, x + 0.56, 0.8, 111.6, x < 0 ? [0.36, 0.31, 0.25] : [0.31, 0.34, 0.32], 6);
    addCrate(x, 113.3, 0.8, 0.7, 0.5);
  }
  // Match the relocated collision prop and leave the doorway approach clear.
  m.box(-1.1, 0, 111, 1.1, 0.74, 111.8, [0.32, 0.22, 0.14], 2);
  m.box(-0.8, 0.78, 111, 0.8, 0.84, 111.8, [0.45, 0.38, 0.27], 4);
  for (const x of [-4.6, 4.6]) { m.box(x - 0.28, 2.1, 116.1, x + 0.28, 2.65, 116.22, [0.34, 0.19, 0.1], 5); m.box(x - 0.34, 2.64, 116.08, x + 0.34, 2.72, 116.25, [0.65, 0.47, 0.2], 4); }
  addLantern(0, 110.2, 2.45, [0.96, 0.43, 0.14]);
  // Yard rails, sleepers, a hand cart, tool racks and the monumental worksite.
  }
  if (cell === 'ontario') {
  floorStones(-20, 119, 20, 135, 1.65, [0.27, 0.25, 0.22]);
  for (const x of [-16.5, -14.8]) {
    m.box(x - 0.09, 0.04, 119, x + 0.09, 0.2, 135, [0.17, 0.17, 0.16], 6);
    for (let z = 120; z < 135; z += 1.7) m.box(x - 0.95, 0.03, z, x + 0.95, 0.18, z + 0.34, [0.22, 0.15, 0.09], 2);
  }
  addCrate(-18, 127, 1.2, 1.4, 1.1); addCrate(-12, 131, 1.4, 1.2, 1.3); addBarrel(-9, 123, 0, 0.45, 1.15, [0.22, 0.2, 0.17]);
  // monumental scaffold uprights and cross-braces
  for (const x of [-7, 7]) for (const z of [126, 135]) {
    m.box(x - 0.28, 0, z - 0.28, x + 0.28, 7.5, z + 0.28, timber, 2);
    for (const y of [2.4, 4.8, 7.1]) m.box(x - 0.5, y, z - 0.38, x + 0.5, y + 0.2, z + 0.38, oldTimber, 2);
  }
  for (const y of [2.4, 4.8, 7.1]) {
    m.box(-7, y, 125.8, 7, y + 0.22, 126.2, timber, 2); m.box(-7, y, 134.8, 7, y + 0.22, 135.2, timber, 2);
  }
  // rope hoist, hanging stone block, winch and chains
  m.box(-0.12, 7.1, 128.8, 0.12, 10.5, 129.2, [0.19, 0.16, 0.12], 6);
  m.box(-1.4, 10.2, 128.5, 1.4, 10.5, 129.5, timber, 2);
  m.box(-0.55, 7.5, 128.6, 0.55, 8.7, 129.4, [0.5, 0.47, 0.42], 7);
  for (const x of [-1.4, 1.4]) m.box(x - 0.08, 5.5, 129, x + 0.08, 9.2, 129.15, [0.15, 0.13, 0.12], 6);
  // furnace chimney, glowing mouth and coal heaps
  m.box(13, 0, 122, 19, 6.6, 128, [0.18, 0.16, 0.15], 6);
  m.box(13.8, 0.2, 121.8, 18.2, 4.1, 122.3, [0.95, 0.25, 0.04], 9);
  for (const x of [14, 16, 18]) m.box(x, 6.5, 123.2, x + 0.55, 10, 123.8, [0.16, 0.15, 0.14], 6);
  for (let i = 0; i < 7; i++) m.box(12 + i * 0.48, 0.04, 129 + (i % 2) * 0.55, 12.4 + i * 0.48, 0.35 + h01(i, 4) * 0.35, 130 + (i % 2) * 0.55, [0.13, 0.12, 0.11], 6);
  // Tall, deliberately faceless memorial stone with broken-cross silhouette and warning pennants.
  m.box(-3.5, 0, 128.5, 3.5, 4.8, 131.8, [0.43, 0.41, 0.37], 7);
  m.box(-2.6, 4.8, 129.1, 2.6, 8.2, 131.2, [0.49, 0.46, 0.4], 7);
  m.box(-0.55, 8.2, 129.65, 0.55, 10.8, 130.65, [0.53, 0.48, 0.39], 7);
  m.box(-2.1, 9.0, 129.8, 2.1, 9.7, 130.5, [0.53, 0.48, 0.39], 7);
  m.box(-0.3, 1.2, 128.25, 0.3, 3.55, 128.38, [0.55, 0.1, 0.08], 5);
  m.box(-1.1, 2.8, 128.2, 1.1, 3.25, 128.38, [0.55, 0.1, 0.08], 5);
  // guard tower, inspection platform and warning lamps
  for (const [x, z] of [[-19, 133], [19, 120]] as const) {
    for (const dx of [-1.2, 1.2]) for (const dz of [-1.2, 1.2]) m.box(x + dx - 0.12, 0, z + dz - 0.12, x + dx + 0.12, 7.5, z + dz + 0.12, oldTimber, 2);
    m.box(x - 1.8, 5.7, z - 1.8, x + 1.8, 6.0, z + 1.8, timber, 2); m.box(x - 1.4, 6, z - 1.4, x + 1.4, 7.7, z + 1.4, oldTimber, 2);
    m.box(x - 1.65, 7.7, z - 1.65, x + 1.65, 8.0, z + 1.65, timber, 2); addLantern(x, z + 1.3, 7.2, [0.92, 0.18, 0.12]);
  }
  // ruined New York basement: broken masonry, stair run, exposed pipes, shelves and a crowded reading table.
  }
  if (cell === 'basement') {
  floorStones(-18, 153, 18, 175, 1.2, [0.25, 0.25, 0.25]);
  for (const x of [-16.5, -11, 11, 16.5]) for (const z of [154, 173.5]) {
    m.box(x - 0.48, 0, z - 0.48, x + 0.48, 4.8, z + 0.48, [0.34, 0.33, 0.31], 1);
    for (const y of [0.5, 1.1, 1.8, 2.5, 3.2, 3.9]) m.box(x - 0.52, y, z - 0.52, x + 0.52, y + 0.1, z + 0.52, [0.42, 0.39, 0.36], 1);
  }
  // stairs rising from the basement to the watchful street
  for (let i = 0; i < 8; i++) m.box(-18 + i * 1.6, i * 0.38, 171 + i * 0.5, -16.4 + i * 1.6, i * 0.38 + 0.4, 173.2 + i * 0.5, [0.29, 0.27, 0.24], 6);
  // overhead steam pipes and hangers
  for (const z of [155, 158, 174]) {
    m.box(-17, 4.65, z, 17, 4.85, z + 0.22, [0.19, 0.2, 0.2], 6);
    for (const x of [-14, -7, 0, 7, 14]) m.box(x - 0.04, 4.1, z + 0.03, x + 0.04, 4.68, z + 0.19, [0.28, 0.27, 0.24], 4);
  }
  for (const [x, z] of [[-13, 165], [13, 161], [-15, 160], [15, 169]] as const) addCrate(x, z, 1.1, 1.1, 1.0);
  // Mission ledger and reading table: books, papers, a lantern and ink bottles.
  m.box(-8.5, 0.8, 159.5, 8.5, 1.05, 162.5, [0.28, 0.18, 0.12], 2);
  for (const [x, z, c] of [[-6, 160.4, [0.47, 0.27, 0.16]], [-5.8, 160.2, [0.3, 0.39, 0.38]], [5.5, 161, [0.48, 0.4, 0.26]], [1.4, 160.5, [0.68, 0.61, 0.47]]] as const) m.box(x, 1.07, z, x + 1.25, 1.2, z + 0.9, [...c], 4);
  addLantern(0, 160.7, 1.65, [0.78, 0.7, 0.48]);
  for (const x of [-8, 8]) for (const z of [160, 162]) m.box(x - 0.12, 0, z - 0.12, x + 0.12, 0.82, z + 0.12, oldTimber, 2);
  m.box(10.5, 3.2, 173.8, 13.5, 3.35, 174.0, [0.34, 0.05, 0.035], 5); // dark red Lothen lens housing
  m.box(11.55, 3.45, 173.78, 12.45, 4.2, 174.0, [0.16, 0.12, 0.1], 6);

  }
}

function cylinderY(m: MeshBuilder, x: number, z: number, y: number, r: number, h: number, color: number[], mat: number, sides = 10) {
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2;
    const p0 = [x + Math.cos(a) * r, y, z + Math.sin(a) * r], p1 = [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r];
    const p2 = [x + Math.cos(b) * r, y + h, z + Math.sin(b) * r], p3 = [x + Math.cos(b) * r, y, z + Math.sin(b) * r];
    const mid = (a + b) / 2, tint = 0.88 + 0.18 * h01(i, x + z, mat);
    m.quad(p0, p1, p2, p3, [Math.cos(mid), 0, Math.sin(mid)], color.map(v => v * tint), mat);
    m.quad([x, y + h, z], p2, p1, [x, y + h, z], [0, 1, 0], color, mat);
  }
}
/** a stone balustrade on the deck rim: plinth, balusters, handrail and the odd lantern post */
function balustrade(m: MeshBuilder, x0: number, z0: number, x1: number, z1: number) {
  m.box(x0, 0, z0, x1, 0.25, z1, MAT_COLOR[1], 1);
  m.box(x0 - 0.05, 1.0, z0 + 0.25, x1 + 0.05, 1.15, z1 - 0.25, RAIL, 2);
  const along = x1 - x0 >= z1 - z0; const L = along ? x1 - x0 : z1 - z0;
  for (let t = 0.25; t < L; t += 0.5) { const x = along ? x0 + t : (x0 + x1) / 2, z = along ? (z0 + z1) / 2 : z0 + t; m.box(x - 0.07, 0.25, z - 0.07, x + 0.07, 1.0, z + 0.07, MAT_COLOR[7], 7); }
  for (let t = 0; t <= L; t += 6) { const x = along ? x0 + t : (x0 + x1) / 2, z = along ? (z0 + z1) / 2 : z0 + t; if (h01(x, z, 9) < 0.5) continue; m.box(x - 0.12, 0.25, z - 0.12, x + 0.12, 2.2, z + 0.12, BRASS, 4); m.box(x - 0.2, 2.2, z - 0.2, x + 0.2, 2.55, z + 0.2, LAMP, 9); }
}
/** a burned shelf: stumps of differing height, ending in thin charred spears */
function charred(m: MeshBuilder, x0: number, z0: number, x1: number, z1: number, faces?: readonly number[]) {
  const r = h01(x0, z0, 5); const hgt = 6 + r * 9 + (h01(x0 * 0.3, z0 * 0.3, 2) > 0.7 ? 8 : 0);
  m.box(x0, 0, z0, x1, hgt, z1, MAT_COLOR[6], 6, undefined, faces);
  // two or three splintered uprights, each narrower as it climbs
  for (let s = 0; s < 3; s++) {
    if (h01(x0, z0, 11 + s) < 0.35) continue; let w = 0.18 + 0.12 * h01(x0, z0, 20 + s); let y = hgt; const ox = x0 + 0.2 + 0.6 * h01(x0, z0, 30 + s), oz = z0 + 0.2 + 0.6 * h01(x0, z0, 40 + s);
    const tall = 1.5 + 5 * h01(x0, z0, 50 + s);
    for (let k = 0; k < 4; k++) { const dy = tall / 4; m.box(ox - w, y, oz - w, ox + w, y + dy, oz + w, [0.1, 0.08, 0.07], 6); y += dy; w *= 0.62; }
  }
}
/** a walkway ring around a stack at height y: deck slab, railing posts and a handrail, lanterns at intervals */
function gallery(m: MeshBuilder, x0: number, z0: number, x1: number, z1: number, y: number, depth: number, burned: boolean) {
  const col = burned ? [0.16, 0.12, 0.1] : MAT_COLOR[2]; const mat = burned ? 6 : 2;
  m.box(x0 - depth, y - 0.35, z0 - depth, x1 + depth, y, z0, col, mat, [1, 1, 1, 1, 1, 1]);
  m.box(x0 - depth, y - 0.35, z1, x1 + depth, y, z1 + depth, col, mat, [1, 1, 1, 1, 1, 1]);
  m.box(x0 - depth, y - 0.35, z0, x0, y, z1, col, mat, [1, 1, 1, 1, 1, 1]);
  m.box(x1, y - 0.35, z0, x1 + depth, y, z1, col, mat, [1, 1, 1, 1, 1, 1]);
  const e = depth - 0.1; // handrail on the outside edge
  m.box(x0 - depth, y + 1, z0 - depth, x1 + depth, y + 1.12, z0 - e, RAIL, 2); m.box(x0 - depth, y + 1, z1 + e, x1 + depth, y + 1.12, z1 + depth, RAIL, 2);
  m.box(x0 - depth, y + 1, z0 - depth, x0 - e, y + 1.12, z1 + depth, RAIL, 2); m.box(x1 + e, y + 1, z0 - depth, x1 + depth, y + 1.12, z1 + depth, RAIL, 2);
  for (let x = x0; x <= x1; x += 4) { post(m, x, z0 - depth + 0.05, y); post(m, x, z1 + depth - 0.05, y); if (!burned && h01(x, y, z0) > 0.7) m.box(x - 0.15, y + 1.12, z0 - depth, x + 0.15, y + 1.45, z0 - depth + 0.3, LAMP, 9); }
  for (let z = z0; z <= z1; z += 4) { post(m, x0 - depth + 0.05, z, y); post(m, x1 + depth - 0.05, z, y); }
}
function post(m: MeshBuilder, x: number, z: number, y: number) { m.box(x - 0.06, y, z - 0.06, x + 0.06, y + 1.0, z + 0.06, RAIL, 2); }
/** galleries cling to the inside faces of the tall stacks at the second and fourth storeys, linked by ladders
 *  ("ladders climbed without visible ropes") and by bridges that span the halls high overhead */
function upperGalleries(m: MeshBuilder, a: Arena, wallMat: Int8Array, kind: Int8Array) {
  const g = a.grid; const st = lastWorldStats;
  const zones = a.zones ?? ZONES;
  const tallAt = (x: number, z: number, y: number) => { const cx = g.cx(x), cz = g.cz(z); if (!g.inside(cx, cz)) return false; const i = g.idx(cx, cz); return wallMat[i] >= 0 && kind[i] === 0 && towerH(g.x0 + cx + 0.5, g.z0 + cz + 0.5) > y + 3; };
  for (const z of zones) {
    if (BURNED.has(z.id) || z.id === 'sb') continue; const [x0, z0, x1, z1] = z.rect;
    for (const y of [11, 22.5]) {
      // north/south faces: runs of cells whose outside neighbour is a tall stack
      for (const [zz, dir] of [[z0, -1], [z1, 1]] as const) {
        let s = -1;
        for (let x = x0; x <= x1; x++) {
          const ok = x < x1 && tallAt(x + 0.5, zz + dir * 0.5, y);
          if (ok && s < 0) s = x; if (!ok && s >= 0) { if (x - s >= 3) { const za = dir < 0 ? zz : zz - 1.3, zb = dir < 0 ? zz + 1.3 : zz; ledge(m, s, za, x, zb, y, true, dir < 0 ? zb : za); st.galleries++; if (h01(s, y, zz) > 0.45) ladder(m, s + 1.2, dir < 0 ? zz + 0.12 : zz - 0.12, y - 11, y, true); } s = -1; }
        }
      }
      for (const [xx, dir] of [[x0, -1], [x1, 1]] as const) {
        let s = -1;
        for (let zq = z0; zq <= z1; zq++) {
          const ok = zq < z1 && tallAt(xx + dir * 0.5, zq + 0.5, y);
          if (ok && s < 0) s = zq; if (!ok && s >= 0) { if (zq - s >= 3) { const xa = dir < 0 ? xx : xx - 1.3, xb = dir < 0 ? xx + 1.3 : xx; ledge(m, xa, s, xb, zq, y, false, dir < 0 ? xb : xa); st.galleries++; if (h01(xx, y, s) > 0.45) ladder(m, dir < 0 ? xx + 0.12 : xx - 0.12, s + 1.2, y - 11, y, false); } s = -1; }
        }
      }
    }
    // a bridge high across the hall's short axis
    const w = x1 - x0, d = z1 - z0; const by = 17 + 10 * h01(x0, z0, 77);
    if (w <= d) { const zc = (z0 + z1) / 2 + (h01(x0, 1) - 0.5) * d * 0.4; bridge(m, x0, zc - 1, x1, zc + 1, by, true); }
    else { const xc = (x0 + x1) / 2 + (h01(z0, 2) - 0.5) * w * 0.4; bridge(m, xc - 1, z0, xc + 1, z1, by, false); }
    st.bridges++;
  }
}
function ledge(m: MeshBuilder, x0: number, z0: number, x1: number, z1: number, y: number, alongX: boolean, rimAt: number) {
  m.box(x0, y - 0.3, z0, x1, y, z1, MAT_COLOR[2], 2, [1, 1, 1, 1, 1, 1]);
  for (let b = 0; b < (alongX ? x1 - x0 : z1 - z0); b += 3) { const p = (alongX ? x0 : z0) + b + 0.5; if (alongX) m.box(p - 0.08, y - 1.1, Math.min(z0, z1), p + 0.08, y - 0.3, Math.max(z0, z1), RAIL, 2); else m.box(Math.min(x0, x1), y - 1.1, p - 0.08, Math.max(x0, x1), y - 0.3, p + 0.08, RAIL, 2); }
  if (alongX) { m.box(x0, y + 1, rimAt - 0.06, x1, y + 1.1, rimAt + 0.06, BRASS, 4); for (let x = x0; x <= x1; x += 1.5) m.box(x - 0.05, y, rimAt - 0.05, x + 0.05, y + 1, rimAt + 0.05, RAIL, 2); }
  else { m.box(rimAt - 0.06, y + 1, z0, rimAt + 0.06, y + 1.1, z1, BRASS, 4); for (let z = z0; z <= z1; z += 1.5) m.box(rimAt - 0.05, y, z - 0.05, rimAt + 0.05, y + 1, z + 0.05, RAIL, 2); }
}
export function ladder(m: MeshBuilder, x: number, z: number, y0: number, y1: number, alongX: boolean, rung = 0.4) {
  lastWorldStats.ladders++;
  const ox = alongX ? 0.32 : 0, oz = alongX ? 0 : 0.32;
  m.box(x - ox - 0.04, y0, z - oz - 0.04, x - ox + 0.04, y1 + 0.9, z - oz + 0.04, BRASS, 4); m.box(x + ox - 0.04, y0, z + oz - 0.04, x + ox + 0.04, y1 + 0.9, z + oz + 0.04, BRASS, 4);
  for (let y = y0 + 0.35; y < y1; y += rung) m.box(x - ox - 0.02, y, z - oz - 0.02, x + ox + 0.02, y + 0.05, z + oz + 0.02, BRASS, 4, [0, 0, 1, 0, 1, 1]);
}
function bridge(m: MeshBuilder, x0: number, z0: number, x1: number, z1: number, y: number, alongX: boolean) {
  m.box(x0, y - 0.4, z0, x1, y, z1, MAT_COLOR[2], 2, [1, 1, 1, 1, 1, 1]);
  // arched stringers underneath, rails on both sides
  const L = alongX ? x1 - x0 : z1 - z0;
  for (let t = 0; t < L; t += 1) { const f = t / L; const sag = Math.sin(f * Math.PI) * 1.4; if (alongX) { m.box(x0 + t, y - 0.4 - (1.6 - sag), z0, x0 + t + 1, y - 0.4, z0 + 0.15, RAIL, 2); m.box(x0 + t, y - 0.4 - (1.6 - sag), z1 - 0.15, x0 + t + 1, y - 0.4, z1, RAIL, 2); } else { m.box(x0, y - 0.4 - (1.6 - sag), z0 + t, x0 + 0.15, y - 0.4, z0 + t + 1, RAIL, 2); m.box(x1 - 0.15, y - 0.4 - (1.6 - sag), z0 + t, x1, y - 0.4, z0 + t + 1, RAIL, 2); } }
  if (alongX) { m.box(x0, y + 1, z0, x1, y + 1.1, z0 + 0.1, BRASS, 4); m.box(x0, y + 1, z1 - 0.1, x1, y + 1.1, z1, BRASS, 4); for (let x = x0; x <= x1; x += 2) { post(m, x, z0 + 0.05, y); post(m, x, z1 - 0.05, y); } }
  else { m.box(x0, y + 1, z0, x0 + 0.1, y + 1.1, z1, BRASS, 4); m.box(x1 - 0.1, y + 1, z0, x1, y + 1.1, z1, BRASS, 4); for (let z = z0; z <= z1; z += 2) { post(m, x0 + 0.05, z, y); post(m, x1 - 0.05, z, y); } }
}
/** the burned wing: "half the roof had fallen" — a broken ceiling over one half, beams hanging into the gap */
function burnedRoof(m: MeshBuilder, zones: typeof ZONES) {
  for (const z of zones) {
    if (!BURNED.has(z.id)) continue; const [x0, z0, x1, z1] = z.rect; const xm = (x0 + x1) / 2;
    for (let x = x0 - 1; x < xm; x += 1) { const jag = 2 + 6 * h01(x, z0, 61); m.box(x, 18.5, z0 - 1, x + 1, 19.4, z0 + (z1 - z0) * 0.35 + jag, [0.12, 0.1, 0.09], 6, [1, 1, 1, 1, 1, 1]); }
    for (let x = x0 + 1; x < x1; x += 3.2) { const len = 2 + 9 * h01(x, z1, 63); const zc = z0 + (z1 - z0) * (0.4 + 0.5 * h01(x, 64)); m.box(x, 18.5 - len, zc - 0.2, x + 0.35, 18.5, zc + 0.2, [0.09, 0.07, 0.06], 6, [1, 1, 1, 1, 1, 1]); }
    for (let x = x0; x <= x1; x += 4) m.box(x - 0.25, 18.6, z0 - 1, x + 0.25, 19.3, z1 + 1, [0.1, 0.08, 0.07], 6, [1, 1, 1, 1, 1, 1]);
  }
}
function hasOpenNeighbor(g: Arena['grid'], cx: number, cz: number, isWall: (x: number, z: number) => boolean) {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (g.inside(cx + dx, cz + dz) && !isWall(cx + dx, cz + dz)) return true; return false;
}
/** dynamic geometry: closed doors and barricade planks */
export function buildDynamicMesh(a: Arena, time: number): MeshBuilder {
  if (a.hordeFloor === undefined) return buildFloorDynamicMesh(a, time);
  const scene = new MeshBuilder();
  for (const floor of towerSceneFloors(a)) {
    const activeX = a.hordeStair ? (a.hordeStair.to > a.hordeStair.from ? 8 : -8) * (floor.hordeFloor === a.hordeStair.from ? 1 : -1) : 0;
    appendMesh(scene, buildFloorDynamicMesh(floor, time, activeX));
  }
  return scene;
}

function buildFloorDynamicMesh(a: Arena, time: number, activeX = 0): MeshBuilder {
  const m = new MeshBuilder();
  if (a.hordeFloor !== undefined) {
    towerFloorDressing(m, { ...a, interactables: a.interactables.filter(i => i.ref !== 'up' && i.ref !== 'down') }, true);
    for (const it of a.interactables.filter(i => i.ref === 'stock' || i.id.startsWith('floor-rack-'))) {
      const { x, z } = it, stock = it.ref === 'stock';
      m.box(x - 1, 0, z - .5, x + 1, stock ? .8 : 1.8, z + .5, MAT_COLOR[2], 2);
      if (stock) {
        m.box(x - .65, .8, z - .3, x + .65, 1.15, z + .3, it.active === false ? MAT_COLOR[1] : BRASS, 4);
        if (it.active !== false) m.box(x - .16, 1.15, z - .16, x + .16, 1.55, z + .16, [.7, .6, 1], 9);
      } else {
        m.box(x - .08, .35, z - .6, x + .08, 2, z - .5, BRASS, 4);
        m.box(x - .5, .65, z - .62, x + .5, .8, z - .48, BRASS, 4);
      }
    }
    towerStairFrames(m, a, activeX);
  }
  for (const d of a.doors) {
    if (d.open) continue; const [x0, z0, x1, z1] = d.rect; const cxm = (x0 + x1) / 2, czm = (z0 + z1) / 2;
    // a slab across the middle of the cut, plus a glowing price strip
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0) && false; void alongX;
    const mat = d.material === 'gate' ? 4 : d.material === 'wood' ? 2 : 1; const col = d.color;
    m.box(cxm - 0.4, 0, z0, cxm + 0.4, 5.5, z1, col, mat); m.box(x0, 0, czm - 0.4, x1, 5.5, czm + 0.4, col, mat);
    if (d.auto) continue;
    // Material 18 retains the original price pulse on the GPU; structural
    // geometry is now cached until a door/plank/stock/stair actually changes.
    m.box(cxm - 0.45, 2.6, czm - 0.45, cxm + 0.45, 2.9, czm + 0.45, [1, 0.8, 0.3], 18);
  }
  for (const t of a.thresholds) {
    const [x0, z0, x1, z1] = t.barricade; const horiz = x1 - x0 > z1 - z0;
    for (let i = 0; i < t.segments; i++) { const y = 0.25 + i * 0.22; if (horiz) m.box(x0, y, z0 + 0.35, x1, y + 0.14, z1 - 0.35, [0.45, 0.3, 0.16], 2); else m.box(x0 + 0.35, y, z0, x1 - 0.35, y + 0.14, z1, [0.45, 0.3, 0.16], 2); }
  }
  if (a.hordeFloor !== undefined) translateMeshY(m, a.hordeFloor * FLOOR_HEIGHT);
  return m;
}
