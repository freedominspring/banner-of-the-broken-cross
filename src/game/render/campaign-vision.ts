import { MeshBuilder } from '../../engine/render/mesh';
import type { Renderer, SceneU } from '../../engine/render/renderer';
import type { ModelLibrary } from '../../engine/render/models';
import type { CampaignVision } from '../campaign-vision';
import { stormHeight } from '../campaign-vision';
type V = [number, number, number];
const TAU = Math.PI * 2;
const sea = [0.09, 0.28, 0.37];
const hash = (n: number) => { const h = Math.sin(n * 127.1) * 43758.5453; return h - Math.floor(h); };

function oval(m: MeshBuilder, center: V, size: V, color: number[], mat = 16, sides = 12, rings = 7) {
  const p = (a: number, b: number): V => [center[0] + Math.cos(a) * Math.sin(b) * size[0], center[1] + Math.cos(b) * size[1], center[2] + Math.sin(a) * Math.sin(b) * size[2]];
  for (let j = 0; j < rings; j++) for (let i = 0; i < sides; i++) {
    const a = i * TAU / sides, b = j * Math.PI / rings, c = (i + 1) * TAU / sides, d = (j + 1) * Math.PI / rings;
    const n = [Math.cos((a + c) / 2) * Math.sin((b + d) / 2) / size[0], Math.cos((b + d) / 2) / size[1], Math.sin((a + c) / 2) * Math.sin((b + d) / 2) / size[2]], l = Math.hypot(...n);
    m.quad(p(a, b), p(a, d), p(c, d), p(c, b), n.map(v => v / l), color, mat);
  }
}

function tube(m: MeshBuilder, points: V[], radius: number | number[], color: number[], mat = 16, sides = 10) {
  const ring = (k: number, i: number): V => {
    const p = points[k], next = points[Math.min(points.length - 1, k + 1)], prev = points[Math.max(0, k - 1)];
    const delta = next.map((v, j) => v - prev[j]), length = Math.hypot(...delta) || 1, d = delta.map(v => v / length);
    const raw = Math.abs(d[1]) > 0.9 ? [d[1], -d[0], 0] : [-d[2], 0, d[0]], l = Math.hypot(...raw) || 1;
    const right = raw.map(v => v / l), up = [right[1] * d[2] - right[2] * d[1], right[2] * d[0] - right[0] * d[2], right[0] * d[1] - right[1] * d[0]];
    const a = i * TAU / sides, r = typeof radius === 'number' ? radius : radius[k];
    return [0, 1, 2].map(axis => p[axis] + (right[axis] * Math.cos(a) + up[axis] * Math.sin(a)) * r) as V;
  };
  for (let k = 0; k < points.length - 1; k++) for (let i = 0; i < sides; i++) {
    const p = ring(k, i), n = p.map((v, axis) => v - points[k][axis]), l = Math.hypot(...n) || 1;
    m.quad(p, ring(k + 1, i), ring(k + 1, i + 1), ring(k, i + 1), n.map(v => v / l), color, mat);
  }
}

/** Complete stand-alone dream geometry, not scenery placed over the Library. */
export function buildVisionScenery(m: MeshBuilder, room: boolean) {
  if (!room) {
    // Displacement is in the vertex shader: the immense sea costs one upload,
    // not a rebuilt hundred-thousand-vertex mesh on every frame.
    for (let z = -600; z < 600; z += 12) for (let x = -600; x < 600; x += 12) {
      const step = Math.abs(x) < 108 && z >= -48 && z < 132 ? 2 : 12;
      for (let zz = z; zz < z + 12; zz += step) for (let xx = x; xx < x + 12; xx += step) m.floor(xx, zz, xx + step, zz + step, 0, sea, 15);
    }
    for (let k = 0; k < 32; k++) {
      const a = k * TAU / 32, b = (k + 1) * TAU / 32;
      m.quad([Math.cos(a) * 550, 85, Math.sin(a) * 550], [Math.cos(a) * 550, 220, Math.sin(a) * 550], [Math.cos(b) * 550, 220, Math.sin(b) * 550], [Math.cos(b) * 550, 85, Math.sin(b) * 550], [0, -0.2, 0], [0.15, 0.19, 0.27], 17);
    }
    return;
  }
  const wood = [0.34, 0.24, 0.16], wall = [0.38, 0.35, 0.29], old = [0.2, 0.16, 0.12], iron = [0.22, 0.24, 0.26];
  m.floor(-5, 110, 5, 116, 0, wood, 2);
  for (const x of [-5.5, 5]) {
    m.box(x, 0, 110, x + 0.5, 1.05, 116, wall, 12);
    m.box(x, 2.8, 110, x + 0.5, 4.8, 116, wall, 12);
    for (const [a, b] of [[110, 112.2], [114.8, 116]]) m.box(x, 1, a, x + 0.5, 2.8, b, wall, 12);
    for (const z of [112.2, 113.5, 114.8]) m.box(x - 0.04, 1.03, z - 0.07, x + 0.54, 2.86, z + 0.07, old, 2);
    m.box(x, 1.82, 112.2, x + 0.5, 1.94, 114.8, old, 2);
  }
  m.box(-5, 0, 109.5, 5, 4.8, 110, wall, 12);
  m.box(-5, 0, 116, -1, 4.8, 116.5, wall, 12); m.box(1, 0, 116, 5, 4.8, 116.5, wall, 12);
  m.box(-1, 0, 116, 1, 3, 116.2, old, 2); m.box(-1, 3, 116, 1, 4.8, 116.5, wall, 12);
  m.quad([-5, 4.8, 110], [5, 4.8, 110], [5, 4.8, 116], [-5, 4.8, 116], [0, -1, 0], [0.23, 0.2, 0.16], 12);
  for (const z of [110.3, 112.4, 114.5, 115.8]) m.box(-5, 4.5, z, 5, 4.8, z + 0.15, old, 2);
  for (const x of [-4.95, 4.8]) for (const z of [110.1, 115.75]) m.box(x, 0, z, x + 0.15, 4.7, z + 0.15, old, 2);
  m.box(-1.2, 1.3, 115.92, 1.2, 1.46, 116, iron, 4);
  m.box(-4.8, 0.12, 110.4, -2.6, 0.5, 112.4, old, 2); m.box(-4.8, 0.5, 110.4, -2.6, 0.66, 112.4, [0.49, 0.43, 0.33], 5);
  m.box(-1.1, 0, 110.4, 1.1, 0.72, 111.4, old, 2);
  oval(m, [0.6, 0.85, 111], [0.12, 0.15, 0.12], iron, 4);
  m.box(-0.7, 0.72, 110.8, -0.57, 1.07, 110.93, [0.69, 0.61, 0.43], 12);
  for (let k = 0; k < 22; k++) m.box(-4.99, 1.1 + k * 0.045, 110.5 + hash(k) * 0.7, -4.96, 1.12 + k * 0.045, 111.5 + hash(k) * 0.6, [0.1, 0.09, 0.07], 12);
  for (let k = 0; k < 14; k++) {
    const x = -4.6 + k * 0.68;
    m.box(x, 2.9, 110.05, x + 0.06, 3.1, 110.18, iron, 4);
  }
}

export function visionScene(v: CampaignVision, flashes: boolean): SceneU {
  const f = flashes ? v.lightning * 0.5 : 0;
  return { library: false, sunDir: [0.2, -0.8, -0.3], sunCol: [0.22 + f, 0.32 + f, 0.46 + f], skyCol: [0.19 + f * 0.3, 0.27 + f * 0.3, 0.37 + f * 0.3], groundCol: [0.13, 0.19, 0.23], fogCol: [0.09, 0.15, 0.23], fogDensity: v.swimming ? 0.0023 : 0.006, fogHeight: 100 };
}


function gate(m: MeshBuilder, x: number, z: number, time: number, goal: boolean, factory: boolean) {
  const y = stormHeight(x, z, time), col = goal ? [1, 0.77, 0.32] : [0.32, 0.64, 0.84];
  const ring: V[] = Array.from({ length: 41 }, (_, i) => { const a = i * TAU / 40; return [x + Math.cos(a) * 5, y + 7 + Math.sin(a) * 7, z]; });
  tube(m, ring, 0.12, col, 9, 6);
  m.quad([x - 4, y + 1, z + 0.1], [x + 4, y + 1, z + 0.1], [x + 4, y + 13, z + 0.1], [x - 4, y + 13, z + 0.1], [0, 0, -1], factory ? [0.21, 0.26, 0.29] : [0.38, 0.63, 0.72], 9);
  m.quad([x - 4, y + 1, z], [x + 4, y + 1, z], [x + 4, y + 5, z], [x - 4, y + 5, z], [0, 0, -1], factory ? [0.3, 0.27, 0.22] : [0.3, 0.53, 0.23], 12);
  for (let k = 0; k < 4; k++) {
    const dx = x - 3 + k * 2, h = factory ? 5 + (k % 2) * 4 : 2.3;
    m.box(dx - 0.18, y + 3, z - 0.3, dx + 0.18, y + 3 + h, z, [0.24, 0.25, 0.2], 12);
    if (!factory) oval(m, [dx, y + 5.3, z - 0.3], [0.8, 1.1, 0.15], [0.23, 0.42, 0.19], 12, 8, 4);
  }
}

export function appendVisionMesh(m: MeshBuilder, v: CampaignVision, time: number, player: { x: number; y: number; z: number; yaw: number; vx: number; vz: number }, flashes = true, partner?: { x: number; y: number; z: number; yaw: number; vx: number; vz: number; hero: string }) {
  if (!v.active) return;
  if (!v.swimming) {
    const y = v.waterLevel;
    for (let z = 110; z < 116; z += 0.5) for (let x = -5; x < 5; x += 0.5) {
      const wave = (a: number, b: number) => y + Math.sin(a * 3 + b * 2 + time * 3) * Math.min(0.065, y * 0.1);
      m.quad([x, wave(x, z), z], [x, wave(x, z + 0.5), z + 0.5], [x + 0.5, wave(x + 0.5, z + 0.5), z + 0.5], [x + 0.5, wave(x + 0.5, z), z], [0, 1, 0], [0.15, 0.37, 0.46], 8);
    }
    for (const side of [-1, 1]) for (let k = 0; k < 7; k++) {
      const z = 112.3 + k * 0.35, width = Math.min(0.3, 0.025 + v.elapsed * 0.025), bottom = Math.max(y, 0.05);
      m.quad([side * 4.96, bottom, z], [side * 4.96, 1.1 + Math.min(1.5, v.elapsed * 0.12), z], [side * (4.96 - width), 1.13 + Math.min(1.5, v.elapsed * 0.12), z + width], [side * (4.96 - width * 5), bottom, z + width], [-side, 0.3, 0], [0.24, 0.55, 0.65], 8);
    }
    if (v.elapsed < 10) oval(m, [-0.64, 1.12, 110.86], [0.04, 0.09, 0.04], [1, 0.6, 0.2], 9, 7, 4);
    // Dreamers carry no combat weapon; use the same unarmed model/palette that
    // becomes the swimming rig when the walls vanish.
    return;
  }
  gate(m, 0, 94, time, true, v.kind === 'natalie');
  if (v.lightning > 0.05) { gate(m, -48, 110, time, false, false); gate(m, 50, 140, time, false, true); }
  if (v.lightning > 0.02) {
    const bolt: V[] = Array.from({ length: 14 }, (_, k) => [28 + Math.sin(k * 1.8) * 6, 150 - k * 10, 190 + Math.cos(k * 2) * 4]);
    tube(m, bolt, flashes ? 0.35 : 0.15, flashes ? [1.1, 1.2, 1.4] : [0.3, 0.39, 0.5], 9, 5);
    tube(m, [bolt[4], [55, 80, 185], [65, 60, 183]], 0.17, [0.58, 0.72, 0.88], 9, 5);
  }
}

/** The v0.14.0 skeletal Leviathan and its original three Storm placements. */
export function drawVisionLeviathans(models: Pick<ModelLibrary, 'actor'>, v: CampaignVision, time: number) {
  if (!v.active || !v.swimming) return;
  const rise = ['leviathan', 'woman', 'separation', 'portal'].includes(v.phase) ? Math.min(1, v.elapsed / 5) : 0;
  for (const [i, x, z, scale, lift] of [[0, -38, 78, 2.3, rise], [1, 77, 160, 3.2, .5], [2, -140, 230, 4.2, .3]])
    models.actor(900010 + i, 'leviathan', 'idle', Math.PI, x, -9 + lift * 16 + Math.sin(time * .3 + i) * 2, z, [1, 1, 1, 1], 0, scale);
}

export function emitVisionWeather(r: Renderer, v: CampaignVision, time: number, x: number, y: number, z: number, density = 1) {
  if (!v.active || !v.swimming) return;
  for (let k = 0; k < Math.round(130 * density); k++) {
    const px = x - 22 + hash(k * 3) * 44, pz = z - 16 + hash(k * 3 + 1) * 40, py = y + ((hash(k * 3 + 2) * 22 - time * 13) % 22 + 22) % 22;
    r.particlesAlpha.push(px, py, pz, 0.025, 0.55, 0.72, 0.84, 0.32, -0.3, -1, 0.2, 1.2);
  }
  for (let k = 0; k < 28; k++) {
    const a = k * 2.4 + time * 0.7, d = 0.5 + (k % 7) * 0.18, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    r.particlesAlpha.push(px, stormHeight(px, pz, time) + 0.07, pz, 0.07, 0.8, 0.91, 0.94, 0.48, 0.1, 0.1, 0.1, 0.05);
  }
}
