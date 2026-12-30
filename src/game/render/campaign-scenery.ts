import { MeshBuilder } from '../../engine/render/mesh';
import { CAMPAIGN_CELLS } from '../campaign-cells';
import type { Arena } from '../map';
import { buildVisionScenery } from './campaign-vision';
import { buildMissionThreeScenery } from '../mission-three-world';

const wood = [0.34, 0.22, 0.13], stone = [0.46, 0.45, 0.4], iron = [0.22, 0.25, 0.26];
const colors: Record<number, number[]> = { 1: stone, 2: wood, 4: iron, 5: [0.48, 0.12, 0.1], 7: [0.62, 0.58, 0.48], 11: [0.35, 0.53, 0.24], 12: [0.46, 0.44, 0.38], 13: [0.35, 0.28, 0.21], 14: [0.27, 0.31, 0.33] };
const hash = (a: number, b = 0) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };

/** Campaign-only geometry. No shelf, abyss, Library boundary or other cell is
 * ever built into this mesh. Decorative details do not add hidden collision. */
export function buildCampaignScenery(m: MeshBuilder, a: Arena) {
  if (a.campaignCell?.startsWith('m3-')) { buildMissionThreeScenery(m, a); return; }
  const id = a.campaignCell!, plan = CAMPAIGN_CELLS[id], [x0, z0, x1, z1] = plan.bounds;
  if (id === 'storm' || id === 'dream-room') { buildVisionScenery(m, id === 'dream-room'); return; }
  const height = a.terrainHeight ?? (() => 0);
  const floorColor = id === 'tavern' ? [0.4, 0.28, 0.18] : plan.color;
  m.floor(x0 - 80, z0 - 80, x1 + 80, z1 + 80, -0.18, id === 'hillside' ? [0.26, 0.39, 0.22] : [0.23, 0.25, 0.23], id === 'hillside' ? 11 : 13);
  for (const zone of a.zones!) {
    const [lx, lz, rx, rz] = zone.rect;
    const outdoor = zone.name.includes('court') || zone.name.includes('quay');
    if (!a.terrainHeight) m.floor(lx, lz, rx, rz, 0, outdoor ? [0.4, 0.4, 0.34] : floorColor, outdoor ? 1 : zone.floor);
    else for (let z = lz; z < rz; z += 2) for (let x = lx; x < rx; x += 2) {
      const xx = Math.min(x + 2, rx), zz = Math.min(z + 2, rz), slope = (height(x, zz) - height(x, z)) / (zz - z);
      const norm = Math.hypot(1, slope), green = [0.32 + hash(x, z) * 0.06, 0.51 + hash(x, z) * 0.07, 0.24 + hash(z, x) * 0.04];
      m.quad([x, height(x, z), z], [x, height(x, zz), zz], [xx, height(xx, zz), zz], [xx, height(xx, z), z], [0, 1 / norm, -slope / norm], green, 11);
    }
  }
  for (const p of a.props) { const y = p.y0 ?? 0; m.box(p.rect[0], y, p.rect[1], p.rect[2], y + p.h, p.rect[3], p.color ?? colors[p.mat] ?? stone, p.mat); }
  // Real architectural boundaries, not the Library's auto-generated shelves.
  if (id !== 'hillside') {
    const indoor = id === 'tavern' || id === 'council' || id === 'basement', g = a.grid;
    for (let cz = 0; cz < g.h; cz++) {
      let run = -1;
      for (let cx = 0; cx <= g.w; cx++) {
        const edge = cx < g.w && g.solid[g.idx(cx, cz)] >= 9.5 && [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dz]) => g.inside(cx + dx, cz + dz) && g.navCost[g.idx(cx + dx, cz + dz)] > 0);
        if (edge && run < 0) run = cx;
        if (!edge && run >= 0) { m.box(g.x0 + run, 0, g.z0 + cz, g.x0 + cx, indoor ? 5.5 : 1.25, g.z0 + cz + 1, indoor ? [0.43, 0.4, 0.34] : stone, indoor ? 12 : 1); run = -1; }
      }
    }
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c = wood, mat = 2) => m.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, c, mat);
  const roof = (x: number, z: number, w: number, d: number, y: number) => {
    m.quad([x - w / 2, y, z - d / 2], [x, y + 2.3, z - d / 2], [x, y + 2.3, z + d / 2], [x - w / 2, y, z + d / 2], [-0.4, 0.9, 0], [0.29, 0.32, 0.34], 14);
    m.quad([x, y + 2.3, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x, y + 2.3, z + d / 2], [0.4, 0.9, 0], [0.25, 0.28, 0.3], 14);
  };
  const house = (x: number, z: number, w: number, d: number, h: number) => {
    box(x, 0, z, w, h, d, [0.53, 0.48, 0.38], 12); roof(x, z, w + 1, d + 1, h);
    for (let dx = -w / 2 + 1; dx < w / 2; dx += 3) {
      box(x + dx, 0, z - d / 2 - 0.04, 0.18, h, 0.15);
      box(x + dx + 0.8, 2.2, z - d / 2 - 0.07, 1, 1.4, 0.08, [0.75, 0.53, 0.28], 9);
    }
    for (const y of [1.7, h - 0.2]) box(x, y, z - d / 2 - 0.06, w, 0.18, 0.15);
  };
  const crate = (x: number, z: number, scale = 1, y = 0) => {
    box(x, y, z, scale, scale * 0.85, scale, wood);
    for (const dx of [-0.35, 0.35]) box(x + dx * scale, y, z - scale * 0.51, 0.09, scale * 0.85, 0.06, [0.52, 0.35, 0.19]);
  };
  const bench = (x: number, z: number, w = 3) => {
    box(x, 0.65, z, w, 0.16, 0.6);
    for (const dx of [-w * 0.35, w * 0.35]) box(x + dx, 0, z, 0.14, 0.65, 0.5);
  };
  const lamp = (x: number, z: number, y = 2.5, red = false) => {
    box(x, y, z, 0.3, 0.55, 0.3, iron, 4);
    box(x, y + 0.12, z, 0.23, 0.31, 0.32, red ? [0.9, 0.17, 0.07] : [1, 0.73, 0.36], 9);
  };
  const paper = (x: number, z: number, y: number, w = 0.8) => box(x, y, z, w, 0.025, w * 0.7, [0.77, 0.7, 0.52], 12);
  const tree = (x: number, z: number, scale = 1) => {
    const y = height(x, z); box(x, y, z, 0.35 * scale, 2.8 * scale, 0.35 * scale);
    for (let k = 0; k < 3; k++) box(x + Math.sin(k * 2.1) * scale, y + (2 + k * 0.38) * scale, z + Math.cos(k * 2.1) * scale, 2.8 * scale, 1.1 * scale, 2.5 * scale, [0.29, 0.43 + k * 0.03, 0.26], 11);
  };
  const rails = (xa: number, xb: number, za: number, zb: number) => {
    for (const x of [xa, xb]) box(x, 0.06, (za + zb) / 2, 0.1, 0.1, zb - za, iron, 4);
    for (let z = za; z < zb; z += 1.8) box((xa + xb) / 2, 0.02, z, xb - xa + 1, 0.08, 0.3);
  };
  if (id === 'tavern') {
    for (const x of [-27, 27]) { roof(x, 0, 16, 30, 5.5); for (const z of [-8, 8]) { bench(x, z, 6); lamp(x, z, 3); } }
    box(-28, 0, 4, 5, 2, 3, stone, 1); box(-28, 0.4, 2.4, 3, 0.8, 0.08, [1, 0.45, 0.12], 9);
    for (const x of [-30, -25, -21]) { crate(x, -9); paper(x, 6, 1.1); }
    for (const x of [-27, 27]) house(x, 43, 16, 7, 6);
    roof(0, 31, 6, 6, 3.8); box(0, 0.1, 31, 2.7, 0.7, 2.7, stone, 1);
    for (const x of [-2.4, 2.4]) for (const z of [28.6, 33.4]) box(x, 0, z, 0.22, 4.1, 0.22);
    for (const x of [-25, -12, 12, 25]) { lamp(x, 23); tree(x, 35, 0.65); }
    for (const x of [-10, 10]) bench(x, 22, 4);
  } else if (id === 'alley') {
    for (const z of [22, 37, 55, 70]) { house(-38, z, 10, 11, 7 + hash(z) * 4); house(38, z, 10, 12, 7 + hash(z, 2) * 4); }
    for (let z = 26; z < 78; z += 9) { box(-30, 0, z, 0.2, 3.5, 0.2, iron, 4); lamp(-30, z, 3.2); }
    for (let k = 0; k < 12; k++) { const x = k % 2 ? 26 : -25, z = 35 + k * 2.5; crate(x, z, 0.8); }
    m.floor(-70, 81, 70, 160, -0.08, [0.12, 0.26, 0.35], 8);
    for (let x = -30; x <= 30; x += 4) box(x, 0, 79, 0.18, 1.3, 0.18, iron, 4);
    for (const x of [-24, -8, 8, 24]) { box(x, -0.2, 85, 1, 3.2, 1); box(x, 0.2, 86, 6, 0.3, 12); }
    box(0, 6.9, 56, 9, 0.4, 3, stone, 1);
  } else if (id === 'camp-barracks') {
    roof(-23, 109, 13, 14, 4); roof(23, 109, 13, 14, 4);
    for (const x of [-23, 23]) { bench(x, 118, 6); lamp(x, 116, 3, true); }
    bench(9, 111.5, 4); paper(8, 111.5, 0.84);
    for (const x of [-4.5, 4.5]) for (let z = 110; z < 116; z += 1.2) box(x, 2.1, z, 0.16, 0.2, 0.15, iron, 4);
    for (let k = 0; k < 7; k++) box(-4.95, 1.2 + k * 0.07, 114 + hash(k) * 0.7, 0.02, 0.025, 0.4, [0.1, 0.09, 0.07], 12);
    box(23, 0, 132, 10, 6, 8, [0.24, 0.23, 0.21], 1); box(23, 5.5, 132, 1.6, 10, 1.6, iron, 4); lamp(23, 127, 2, true);
    for (const x of [-28, 28]) for (let z = 119; z < 137; z += 3) box(x, 0, z, 0.16, 2.5, 0.16, iron, 4);
    for (const z of [123, 134]) bench(-18, z, 4);
    rails(14, 16, 118, 137);
  } else if (id === 'council') {
    for (const x of [-28, 28]) for (const z of [65, 75, 86, 97]) {
      box(x, 0, z, 1.1, 7, 1.1, [0.65, 0.61, 0.52], 7); box(x, 6.5, z, 1.8, 0.5, 1.8, stone, 1); lamp(x, z, 4.5);
    }
    for (const z of [72, 89]) { box(-32, 0, z, 4, 1, 2); paper(-32, z, 1.05, 2.7); bench(-28, z + 2, 4); }
    for (const x of [-12, 12]) { bench(x, 59, 6); box(x, 4, 53.3, 3, 2.5, 0.12, [0.45, 0.15, 0.12], 5); }
    for (const z of [73, 93]) { tree(31, z, 0.6); bench(24, z, 4); }
    m.floor(-3, 54, 3, 102, 0.012, [0.47, 0.13, 0.12], 5);
    box(28, 0, 83, 5, 0.4, 5, stone, 1); m.floor(25.7, 80.7, 30.3, 85.3, 0.42, [0.22, 0.39, 0.42], 8);
  } else if (id === 'ontario') {
    rails(-37, -35, 110, 162); rails(29, 31, 108, 160);
    for (const x of [-38, 36]) for (const z of [117, 154]) { roof(x, z, 14, 9, 3.5); lamp(x, z, 4, true); }
    for (let k = 0; k < 18; k++) { const x = -42 + hash(k, 6) * 12, z = 128 + hash(k, 8) * 18; crate(x, z, 0.8 + hash(k) * 0.7); }
    for (const x of [-15, 15]) for (const z of [148, 156]) { box(x, 0, z, 4, 1.6, 3, stone, 1); box(x, 1.6, z, 3, 0.6, 2, [0.6, 0.56, 0.46], 7); }
    for (const x of [-43, 43]) for (const z of [111, 157]) { box(x, 0, z, 1.4, 9, 1.4); box(x, 7, z, 5, 0.4, 5); roof(x, z, 6, 6, 9); lamp(x, z, 8, true); }
    for (const z of [113, 158]) box(0, 0, z, 1.8, 6, 0.2, [0.52, 0.08, 0.06], 5);
  } else if (id === 'basement') {
    for (const x of [-34, 34]) for (const z of [149, 163, 183]) { box(x, 0, z, 3, 0.4, 2, stone, 1); crate(x, z, 0.8, 0.4); }
    for (const z of [145, 156, 184]) { box(0, 4.1, z, 72, 0.16, 0.18, iron, 4); for (const x of [-27, 27]) lamp(x, z, 3.5); }
    box(-32, 0, 153, 4, 2.8, 5, iron, 4); box(-32, 2.8, 153, 1.1, 1.3, 1.1, iron, 4);
    for (const z of [148, 157]) box(-32, 1, z, 5, 0.12, 0.2, iron, 4);
    for (let z = 181; z < 193; z += 2) box(0, 0.03, z, 9, 0.02, 0.35, [0.52, 0.51, 0.45], 12);
    bench(25, 170, 5); bench(-25, 170, 5); paper(0, 161, 0.9, 1.1);
    for (const x of [-10, 10]) box(x, 2.3, 195, 2.8, 1.6, 0.12, [0.4, 0.54, 0.61], 8);
  } else {
    for (let k = 0; k < 28; k++) { const x = (k % 2 ? -1 : 1) * (23 + hash(k) * 21), z = 183 + hash(k, 4) * 52; tree(x, z, 0.65 + hash(k, 8) * 0.7); }
    for (let k = 0; k < 380; k++) {
      const x = -46 + hash(k, 9) * 92, z = 182 + hash(k, 13) * 55;
      if (Math.abs(x) < 8 && z > 205 && z < 215) continue;
      const y = height(x, z); box(x, y, z, 0.035, 0.22, 0.035, [0.28, 0.43, 0.19], 11);
      if (k % 3 === 0) box(x, y + 0.19, z, 0.14, 0.08, 0.12, k % 2 ? [0.88, 0.73, 0.46] : [0.74, 0.64, 0.77], 12);
    }
    for (let k = 0; k < 26; k++) {
      const z = 187 + k * 1.8, x = Math.sin(k * 0.28) * 2.5;
      m.floor(x - 1.4, z, x + 1.4, z + 1.4, height(x, z + 0.7) + 0.018, [0.55, 0.48, 0.32], 13);
    }
    m.floor(-160, 241, 160, 430, -0.1, [0.18, 0.4, 0.54], 8);
    for (let k = 0; k < 13; k++) {
      const x = -140 + k * 23, z = 340 + hash(k, 2) * 35, h = 9 + hash(k, 5) * 21;
      m.quad([x - 24, -0.1, z], [x, h, z], [x + 24, -0.1, z], [x - 24, -0.1, z], [0, 0, -1], [0.39, 0.53, 0.59], 12);
    }
    for (const x of [-16, 16]) { const z = 224; box(x, height(x, z), z, 4, 0.55, 2, [0.63, 0.61, 0.5], 1); }
  }
  // Expansion landmarks and long sight lines are authored per setting. These
  // details surround the collision-authored cover above; no Library set is reused.
  if (id === 'tavern') {
    roof(-34, 50, 12, 8, 3.6); roof(34, 49, 13, 8, 3.6);
    for (const x of [-38, -28, 28, 38]) { tree(x, 61, 0.9); lamp(x, 53, 2.8); }
    for (const x of [-20, 20]) { bench(x, 58, 5); for (let k = 0; k < 5; k++) box(x - 2 + k, 0.05, 63, 0.35, 0.3, 0.4, [0.36, 0.52, 0.24], 11); }
    for (const x of [-40, -29, 29, 40]) crate(x, 47, 0.8);
    m.floor(-4, 36, 4, 64, 0.012, [0.45, 0.4, 0.3], 13);
  } else if (id === 'alley') {
    for (const x of [-50, 50]) for (const z of [89, 103]) house(x, z, 7, 10, 8);
    for (let z = 84; z < 108; z += 5) for (const x of [-43, 43]) { box(x, 0, z, 0.16, 1.4, 0.16, iron, 4); lamp(x, z, 2.4); }
    for (const x of [-34, -22, 22, 34]) { bench(x, 101, 3); crate(x, 85, 0.7); }
    m.floor(-55, 109, 55, 180, -0.12, [0.12, 0.26, 0.35], 8);
    paper(-27, 96, 0.05); lamp(-27, 96, 0.15);
  } else if (id === 'camp-barracks') {
    rails(-34, -31, 139, 166); roof(-30, 151, 12, 6.8, 3.1);
    for (const x of [-35, -26]) for (const z of [149, 153]) box(x, 0.1, z, 0.7, 0.7, 0.3, iron, 4);
    for (const z of [141, 146, 156, 162]) { lamp(39, z, 3.5, true); box(39, 0, z, 0.1, 3.8, 0.1, iron, 4); }
    for (const x of [-18, 18]) { bench(x, 160, 5); crate(x, 144, 1.1); }
    paper(24, 153, 0.05); box(24, 0, 153, 0.8, 0.3, 0.6, [0.47, 0.35, 0.2], 2);
  } else if (id === 'council') {
    for (const x of [-44, 44]) for (const z of [108, 118, 127]) { lamp(x, z, 4); roof(x, z, 8, 10, 6); }
    for (const x of [-36, 36]) { paper(x, 114, 1.15, 2); bench(x, 120, 5); }
    for (const x of [-18, 18]) tree(x, 125, 0.85);
    m.floor(-4, 101, 4, 128, 0.015, [0.48, 0.16, 0.13], 5);
    for (const x of [-25, 25]) { paper(x, 119, 0.04); lamp(x, 119, 0.2); }
  } else if (id === 'ontario') {
    rails(-55, -53, 108, 163);
    for (let z = 124; z < 164; z += 7) { lamp(-58, z, 2.7, true); crate(-49, z, 0.7); }
    roof(39, 173, 11, 10, 3.6);
    for (const z of [167, 180, 188]) box(14, 0.2, z, 28, 0.15, 0.2, iron, 4);
    box(32, 0, 182, 0.12, 0.8, 0.12, iron, 4); box(32, 0.65, 182, 0.6, 0.12, 0.6, [0.64, 0.17, 0.09], 4);
    for (const x of [-45, -18, 18, 46]) { bench(x, 188, 5); lamp(x, 187, 3.5, true); }
  } else if (id === 'basement') {
    for (const z of [215, 228, 238]) box(0, 4.4, z, 80, 0.25, 0.25, iron, 4);
    for (let x = -34; x < -18; x += 1.4) paper(x, 233, 1.09, 0.9);
    for (let x = 14; x < 34; x += 1.5) { box(x, 1.2, 219, 0.75, 0.13, 3.8, iron, 4); paper(x, 219, 1.36, 0.7); }
    for (const x of [-45, 45]) house(x, 202, 6, 14, 7);
    for (const z of [200, 208]) { lamp(-39, z, 3, true); lamp(39, z, 3, true); }
    for (const [x, z] of [[-27, 212], [25, 175], [-26, 175]]) { bench(x + 2, z, 2.5); lamp(x, z, 2.3); }
    paper(-22, 228, 0.045, 0.65); paper(26, 229, 0.045, 0.65);
  } else if (id === 'hillside') {
    for (const x of [-66, 66]) for (const z of [188, 202, 228, 250]) tree(x, z, 0.8 + hash(x, z) * 0.5);
    for (let k = 0; k < 270; k++) { const x = (k % 2 ? -1 : 1) * (50 + hash(k, 21) * 25), z = 185 + hash(k, 22) * 72; box(x, height(x, z), z, 0.045, 0.25, 0.045, [0.38, 0.57, 0.25], 11); if (k % 4 === 0) box(x, height(x, z) + 0.22, z, 0.18, 0.09, 0.15, [0.91, 0.8, 0.6], 12); }
    m.floor(-60, 192, -54, 196, height(-57, 194) + 0.03, [0.3, 0.54, 0.62], 8);
  }
}
