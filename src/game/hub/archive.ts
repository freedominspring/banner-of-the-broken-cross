// The Threshold Archive (§13.1): the Eternal City's forbidden library on the city side of the Bronze Doors. It
// "survived by refusing grandeur": compact stone halls, copy desks, lamp vaults and caged stacks. Pure layout data,
// a walk grid and the static mesh (no GL), so it is tested headless.
import { Grid } from '../../engine/grid';
import { MeshBuilder } from '../../engine/render/mesh';
import type { LightU } from '../../engine/render/renderer';
export type StationId = 'doors' | 'kit' | 'salome' | 'board' | 'wardrobe' | 'exchange' | 'vault' | 'cage' | 'gallery' | 'infirmary' | 'leaderboard';
export interface Station { id: StationId; name: string; verb: string; x: number; z: number; r: number; npc?: string; desc: string }
export interface Room { id: string; name: string; rect: [number, number, number, number] }
export const ARCHIVE_BOUNDS = { x0: -24, z0: -20, w: 48, h: 44 };
export const ROOMS: Room[] = [
  { id: 'hall', name: 'The Reading Nave', rect: [-10, -6, 10, 14] },
  { id: 'vestibule', name: 'The Bronze Door Vestibule', rect: [-5, 14, 5, 21] },
  { id: 'copy', name: 'The Copy Hall', rect: [11, -3, 22, 12] },
  { id: 'cages', name: 'The Copper Cages', rect: [-22, -3, -11, 12] },
  { id: 'gallery', name: "The Wardens' Gallery", rect: [-17, -18, -5, -7] },
  { id: 'infirmary', name: 'The Infirmary', rect: [-3, -15, 3, -7] },
  { id: 'vault', name: "Kayfa's Lamp Vault", rect: [5, -18, 17, -7] },
];
/** openings between rooms (walkable rects through the 1-cell walls) */
export const OPENINGS: [number, number, number, number][] = [
  [-3, 13, 3, 15], [9, 2, 12, 8], [-12, 2, -9, 8], [-10, -8, -7, -5], [-2, -8, 2, -5], [7, -8, 10, -5],
];
export const STATIONS: Station[] = [
  { id: 'doors', name: 'The Bronze Doors', verb: 'Step through', x: 0, z: 19.6, r: 2.6, desc: 'Every run begins in the Library of Barbelo. Salome opens the city side.' },
  { id: 'kit', name: 'Kit Chest', verb: 'Open', x: -3.6, z: 17, r: 1.8, desc: 'Gear, the Pack you brought home, and the belt.' },
  { id: 'salome', name: "Archivist Salome's Desk", verb: 'Speak with Salome', x: 3.6, z: 17, r: 2.0, npc: 'salome', desc: 'Records, the unlock ledger, and your profile.' },
  { id: 'board', name: "Parliament's Notice Board", verb: 'Read', x: -9.2, z: 10, r: 1.8, desc: 'Challenges and Pilgrimage contracts.' },
  { id: 'wardrobe', name: "The Tailor's Alcove", verb: 'Change', x: 9.2, z: 10, r: 1.8, desc: 'Skins earned in play.' },
  { id: 'exchange', name: 'The Copy Hall Exchange', verb: 'Trade', x: 18, z: 5, r: 2.6, npc: 'copyist', desc: "Vendors, the Farmers' Stalls and the Drift-Market board." },
  { id: 'vault', name: "Kayfa's Lamp Vault", verb: 'Work the forge', x: 11, z: -14, r: 2.4, npc: 'kayfa', desc: 'Upgrade, salvage, reroll.' },
  { id: 'cage', name: 'Cage Fourteen, aisle nine', verb: 'Look', x: -18, z: 5, r: 2.4, npc: 'nicanor', desc: 'The copper cages and the catalog circle. Brother Nicanor keeps the witness-copy.' },
  { id: 'gallery', name: "The Wardens' Gallery", verb: 'Train', x: -11, z: -14, r: 2.4, desc: "Skill trees and the Wardens' Arts." },
  { id: 'infirmary', name: 'The Infirmary', verb: 'Visit', x: 0, z: -12.5, r: 2.0, desc: 'Respec a hero.' },
  { id: 'leaderboard', name: 'The Leaderboard', verb: 'Read', x: -9.2, z: -2.6, r: 1.8, desc: 'Highest round, total kills and score: all heroes, or one at a time.' },
];
export const HUB_START: [number, number, number] = [0, 8, Math.PI]; // facing the Bronze Doors (+Z)... yaw π looks −Z; see hub.ts
export function buildArchiveGrid(): Grid {
  const B = ARCHIVE_BOUNDS; const g = new Grid(B.x0, B.z0, B.w, B.h);
  const open = (r: [number, number, number, number]) => g.fill(r[0], r[1], r[2], r[3], i => { g.solid[i] = 0; g.navCost[i] = 1; });
  ROOMS.forEach((rm, k) => { open(rm.rect); g.fill(rm.rect[0], rm.rect[1], rm.rect[2], rm.rect[3], i => { g.zone[i] = k; }); }); OPENINGS.forEach(open);
  for (const [x0, z0, x1, z1, h] of PROPS) g.fill(x0, z0, x1, z1, i => { g.solid[i] = Math.max(g.solid[i], h); });
  return g;
}
/** solid set dressing: copy desks, cages, forge, beds, dummies, the board, the wardrobe (x0 z0 x1 z1 height) */
export const PROPS: [number, number, number, number, number][] = [
  // reading nave: two rows of long copy tables
  [-7, 0, -3, 1.4, 1.0], [3, 0, 7, 1.4, 1.0], [-7, 5, -3, 6.4, 1.0], [3, 5, 7, 6.4, 1.0],
  // vestibule desks either side of the doors
  [-5, 16.2, -2.6, 17.6, 1.1], [2.6, 16.2, 5, 17.6, 1.1],
  // copy hall: vendor counters
  [20, 0, 21.6, 10, 1.1], [13, 10.2, 19, 11.6, 1.1],
  // copper cages: caged stacks in aisles
  [-21.6, -2, -19, 1, 4], [-21.6, 9, -19, 11.6, 4], [-16, -2.6, -14, 0.5, 4], [-16, 9, -14, 11.6, 4],
  // gallery: practice dummies and racks
  [-15, -16, -14, -15, 1.8], [-12, -16, -11, -15, 1.8], [-16.6, -12, -16, -8, 2],
  // infirmary cots
  [-2.6, -14.6, -1, -13, 0.6], [1, -14.6, 2.6, -13, 0.6],
  // lamp vault: forge, workbench, lamp racks
  [9.5, -16.5, 12.5, -15.2, 1.2], [15, -17.6, 16.6, -9, 2.5],
  // the board and the wardrobe
  [-9.95, 9, -9.6, 11, 2.2], [9.6, 9, 9.95, 11, 2.2],
  // the Leaderboard: a tall slate on the nave's west wall
  [-9.95, -3.8, -9.6, -1.4, 2.6],
];
const STONE = [0.42, 0.39, 0.36], DARK = [0.25, 0.22, 0.2], WOOD = [0.42, 0.28, 0.16], BRASS = [0.66, 0.5, 0.24], COPPER = [0.62, 0.36, 0.2], LAMP = [1, 0.74, 0.4], LOTHEN = [0.55, 0.75, 1];
export const WALL_H = 6.5;
export function buildArchiveMesh(g = buildArchiveGrid()): MeshBuilder {
  const m = new MeshBuilder();
  for (const rm of ROOMS) { const [x0, z0, x1, z1] = rm.rect; m.floor(x0, z0, x1, z1, 0, rm.id === 'vault' ? DARK : STONE, rm.id === 'hall' || rm.id === 'vestibule' ? 7 : 0); }
  for (const o of OPENINGS) m.floor(o[0], o[1], o[2], o[3], 0.002, STONE, 0);
  // walls: every solid cell next to a walkable one, greedy-merged along x; book-lined in the nave and cages
  const W = g.w, H = g.h; const isWall = (cx: number, cz: number) => !g.inside(cx, cz) || g.solid[g.idx(cx, cz)] >= 9.5;
  const edge = (cx: number, cz: number) => isWall(cx, cz) && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dz]) => !isWall(cx + dx, cz + dz));
  for (let cz = 0; cz < H; cz++) { let cx = 0; while (cx < W) { if (!edge(cx, cz)) { cx++; continue; } const zn = nearestZone(g, cx, cz); let ex = cx + 1; while (ex < W && edge(ex, cz) && nearestZone(g, ex, cz) === zn) ex++;
    const x0 = g.x0 + cx, x1 = g.x0 + ex, z0 = g.z0 + cz; const books = zn === 0 || zn === 3; m.box(x0, 0, z0, x1, WALL_H, z0 + 1, books ? [0.5, 0.5, 0.5] : STONE, books ? 3 : 1);
    m.box(x0 - 0.05, WALL_H, z0 - 0.05, x1 + 0.05, WALL_H + 0.35, z0 + 1.05, DARK, 1); cx = ex; } }
  // vaulted ribs over the nave (open ceiling into darkness) and the Great Lothen's glow through high windows
  for (let z = -6; z <= 14; z += 4) { m.box(-10.5, WALL_H, z - 0.2, 10.5, WALL_H + 0.6, z + 0.2, DARK, 1); }
  for (const z of [-2, 2, 6, 10]) { m.box(-10.6, 4.2, z - 0.7, -10.4, 6.0, z + 0.7, LOTHEN, 9); m.box(10.4, 4.2, z - 0.7, 10.6, 6.0, z + 0.7, LOTHEN, 9); }
  // the Bronze Doors: two tall leaves, a lintel, and a sliver of the Library's warm dark between them
  m.box(-3.2, 0, 20.6, -0.08, 7.5, 21, BRASS, 4); m.box(0.08, 0, 20.6, 3.2, 7.5, 21, BRASS, 4); m.box(-3.8, 7.5, 20.4, 3.8, 8.4, 21.1, DARK, 1);
  m.box(-0.08, 0, 20.9, 0.08, 7.4, 21, [1, 0.55, 0.25], 9);
  for (const [x0, z0, x1, z1, h] of PROPS) {
    const cage = h === 4; m.box(x0, 0, z0, x1, h, z1, cage ? [0.5, 0.5, 0.5] : h > 2 ? WOOD : WOOD, cage ? 3 : 2);
    if (cage) for (let x = x0; x <= x1; x += 0.4) { m.box(x - 0.03, 0, z0 - 0.08, x + 0.03, h + 0.1, z0 - 0.02, COPPER, 4); m.box(x - 0.03, 0, z1 + 0.02, x + 0.03, h + 0.1, z1 + 0.08, COPPER, 4); }
  }
  // the catalog circle before Cage Fourteen, the forge glow, lamp racks, candles on the copy tables
  m.box(-19.5, 0.003, 3.5, -16.5, 0.02, 6.5, COPPER, 4); m.box(10, 1.2, -16.2, 12, 1.5, -15.5, [1, 0.45, 0.15], 9);
  for (let z = -17; z < -9; z += 1.3) m.box(15.2, 2.5, z, 15.6, 2.9, z + 0.4, LAMP, 9);
  for (const [x, z] of [[-5, 0.7], [5, 0.7], [-5, 5.7], [5, 5.7], [-3.8, 16.9], [3.8, 16.9], [16, 10.9]]) m.box(x - 0.08, 1.1, z - 0.08, x + 0.08, 1.4, z + 0.08, LAMP, 9);
  return m;
}
function nearestZone(g: Grid, cx: number, cz: number) { for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const x = cx + dx, z = cz + dz; if (g.inside(x, z) && g.solid[g.idx(x, z)] < 9.5) return g.zone[g.idx(x, z)]; } return -1; }
export function archiveLights(): LightU[] {
  const L: LightU[] = [];
  const add = (x: number, y: number, z: number, r: number, c: number[], i: number) => L.push({ x, y, z, r, cr: c[0], cg: c[1], cb: c[2], i });
  for (const [x, z] of [[-5, 3], [5, 3], [0, 10], [0, -3]]) add(x, 3, z, 9, [1, 0.78, 0.5], 1.2);
  add(0, 4, 18, 9, [1, 0.6, 0.3], 1.5); add(16.5, 3, 5, 10, [1, 0.8, 0.55], 1.3); add(-16.5, 3, 5, 10, [0.6, 0.75, 1], 1.1);
  add(11, 2.2, -14, 8, [1, 0.45, 0.15], 1.8); add(-11, 3, -12.5, 9, [0.95, 0.85, 0.7], 1.1); add(0, 3, -11, 7, [0.85, 0.9, 1], 1.0);
  add(-10, 5, 6, 8, [0.55, 0.75, 1], 0.8); add(10, 5, 6, 8, [0.55, 0.75, 1], 0.8);
  return L;
}
export function stationNear(x: number, z: number): Station | null { let best: Station | null = null, bd = 1e9; for (const s of STATIONS) { const d = Math.hypot(s.x - x, s.z - z); if (d < s.r && d < bd) { bd = d; best = s; } } return best; }
