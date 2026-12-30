import { Grid } from '../engine/grid';
import { Rng } from '../engine/math';
import { buildArena, setDoorOpen, ZONES, type Arena, type Zone } from './map';
import { floorDesign, floorSpecialty, floorOffers, HORDE_ROOM_IDS } from './horde-floor-content';
import { dressFloorLayout } from './horde-floor-layout';
import { FIREARM_STATION_ID, FIREARM_STATION_REF } from './horde-firearm-upgrade';
import { fieldPerkForRef, firearmRackToFieldPerk, INACTIVE_FIREARM_BENCH } from './horde-field-perks';
export { FLOOR_CATALOG, floorSpecialty, type FloorSpecialty } from './horde-floor-content';

export const FLOOR_HEIGHT = 12;
export const STAIR = { x: 8, halfWidth: 3, entry: -26, turn: -52, back: -58, landing: -22, tread: .5, rise: 6 / 52 } as const;
declare module './map' { interface Arena { sourceGrid?: Grid; hordeSeed?: number; hordePeer?: Arena; hordeSource?: Arena; hordeDestination?: Arena; hordeUnlocked?: ReadonlySet<number>; hordeScene?: Arena[] } }
/** Actual floor arenas visible to the local cameras. */
export function towerSceneFloors(a: Arena): Arena[] {
  if (a.hordeScene) return a.hordeScene;
  const source = a.hordeSource ?? a, destination = a.hordeDestination ?? source.hordePeer;
  return (destination && destination !== source ? [source, destination] : [source]).sort((x, y) => x.hordeFloor! - y.hordeFloor!);
}
/** Shared coordinates at both storeys. No arrival placement or coordinate rebasing. */
export function stairHeight(lower: number, x: number, z: number) {
  const n = Math.max(0, Math.min(52, Math.ceil((STAIR.entry - z) / STAIR.tread - 1e-8)));
  return lower * FLOOR_HEIGHT + (z <= STAIR.turn ? 6 : x > 0 ? n * STAIR.rise : 12 - n * STAIR.rise);
}
export function stairProgress(from: number, to: number, x: number, z: number) {
  const side = to > from ? 1 : -1, along = Math.max(0, Math.min(26, STAIR.entry - z));
  return z <= STAIR.turn ? 26 + Math.max(0, Math.min(16, 8 - side * x)) : side * x >= 0 ? along : 68 - along;
}
export function stairPoint(from: number, to: number, progress: number) {
  const p = Math.max(0, Math.min(68, progress)), side = to > from ? 1 : -1;
  return p < 26 ? { x: side * 8, z: STAIR.entry - p } : p < 42 ? { x: side * (8 - (p - 26)), z: STAIR.turn - 2 } : { x: -side * 8, z: STAIR.turn + p - 42 };
}

export const TOWER_FLOORS = [
  'The Unwritten Deep', 'Drowned Reliquaries', 'The Root Archive', 'Forgotten Foundations',
  'Burned Wing · Library Threshold', 'Galleries of Witness', 'The Astral Catalogue', 'Choirs of Glass', 'The Crown Observatory',
] as const;
export const floorName = (n: number) => TOWER_FLOORS[n + 4] ?? 'Unknown floor';
export const floorLabel = (n: number) => n === 0 ? '0 · Threshold' : `${n > 0 ? '+' : ''}${n} · ${floorName(n)}`;
// Deliberately symmetric. No horizontal coordinate enters this calculation.
export function towerPressure(floor: number) {
  const d = Math.min(4, Math.abs(floor));
  return { distance: d, damage: [1, 1.5, 2.25, 3.25, 4.5][d], reward: [1, 1.5, 2.1, 2.9, 4][d],
    label: ['Sheltered', 'Exposed', 'Danger', 'Severe danger', 'Extreme danger'][d] };
}
export const stairCost = (to: number) => [0, 1250, 2500, 4500, 7000][Math.abs(to)];
export const stairRound = (to: number) => [0, 1, 3, 6, 10][Math.abs(to)];

/** Independent room plans retain their purchased door/content state on return. */
export function buildTowerFloor(floor: number, seed: number, noFirearms = false): Arena {
  const design = floorDesign(floor);
  const a = buildArena(), old = a.grid, g = new Grid(-70, -62, 144, 142);
  for (let z = 0; z < old.h; z++) for (let x = 0; x < old.w; x++) {
    const i = old.idx(x, z), j = g.cellAt(old.x0 + x, old.z0 + z);
    g.solid[j] = old.solid[i]; g.navCost[j] = old.navCost[i]; g.zone[j] = old.zone[i]; g.tag[j] = old.tag[i];
  }
  a.grid = g; a.hordeFloor = floor; a.hordeSeed = seed;
  a.terrainHeight = () => floor * FLOOR_HEIGHT;
  const specialty = floorSpecialty(floor);
  if (floor !== 0) a.interactables = a.interactables.filter(i => i.kind !== 'rack' && i.kind !== 'slip');
  else {
    // The start room offers a guard-breaking sidegrade alongside its existing
    // Travel Coat, within reach of the first clear's Valor.
    const starterRack = a.interactables.find(i => i.id === 'r_sledge');
    if (starterRack) Object.assign(starterRack, { zone: 'bw', x: 8, z: -4 });
  }
  // The original slip puzzle remains on the threshold floor. Other storeys
  // offer their own purchasable Font door without consuming that one-shot slip.
  if (floor) a.doors.forEach(d => { if (d.requires === 'slip') delete d.requires; });
  const color = design.accent;
  a.zones = ZONES.map((z, i) => ({ ...z, rect: [...z.rect], name: design.rooms[i], theme: `${design.title} ${design.shape}`, sanctum: false, light: color, floor: floor === 0 ? z.floor : design.material }));
  const speakingRoom = a.zones.find(z => z.id === 'sb')!;
  speakingRoom.rect[1] = 32; // a broad, permanently walkable threshold
  g.fill(...speakingRoom.rect, i => { g.solid[i] = 0; g.navCost[i] = 1; g.zone[i] = a.zones!.indexOf(speakingRoom); });
  // Horde rooms stay open across automatic round transitions, including the
  // formerly auto-closing Speaking Book room. Campaign's sanctum is untouched.
  a.doors.forEach((d, i) => { if (d.auto) { setDoorOpen(a, i, true); } else if (floor) d.name = design.rooms[HORDE_ROOM_IDS.indexOf(d.zones[1] as typeof HORDE_ROOM_IDS[number])]; });
  a.lights.forEach(l => { l.color = [...color]; });
  const annexes: Zone[] = [
    { id: 'vault', name: design.rooms[10], rect: [-66, -12, -52, 16], floor: design.material, theme: 'vault', light: color },
    { id: 'gallery', name: specialty.room, rect: [52, 22, 68, 58], floor: 4, theme: 'gallery', light: color },
  ];
  for (const z of annexes) { const zi = a.zones.length; a.zones.push(z); g.fill(...z.rect, i => { g.solid[i] = 0; g.navCost[i] = 1; g.zone[i] = zi; }); }
  for (const [id, from, to, rect, cost] of [
    ['vault-gate', 'ts', 'vault', [-52, -2, -46, 4], 1400],
    ['gallery-gate', 'bq', 'gallery', [46, 36, 52, 42], 1800],
  ] as const) {
    const di = a.doors.length;
    a.doors.push({ id, name: `${floorName(floor)} · ${to === 'vault' ? design.rooms[10] : specialty.room}`, material: 'gate', rect: [...rect], zones: [from, to], cost: Math.round(cost * (1 + Math.abs(floor) * .1)), color, theme: to, open: false });
    g.fill(rect[0], rect[1], rect[2], rect[3], i => { g.solid[i] = 9; g.navCost[i] = 0; g.zone[i] = a.zones!.findIndex(z => z.id === to); g.tag[i] = di; });
  }
  for (const [zone, x, z, innerZ] of [['vault', -60, 17, 14], ['gallery', 60, 59, 56]] as const) {
    const ti = a.thresholds.length, zi = a.zones.findIndex(v => v.id === zone);
    a.thresholds.push({ id: `${zone}-breach`, zone, spawn: [x, z], inner: [x, innerZ], barricade: [x - 1, z - 1, x + 1, z], segments: 4, maxSegments: 4, faction: 'any' });
    g.fill(x - 1, z - 1, x + 1, z + 1, i => { g.solid[i] = 0; g.navCost[i] = 1; g.zone[i] = zi; });
    g.fill(x - 1, z - 1, x + 1, z, i => { g.solid[i] = 1.2; g.navCost[i] = 3; g.tag[i] = 100 + ti; });
  }
  const add = (id: string, zone: string, x: number, z: number, ref: string, radius = 2.5) => a.interactables.push({ id, kind: 'tower', zone, x, z, radius, ref });
  if (floor < 4) add('stairs-up', 'bw', 8, -22, 'up');
  if (floor > -4) add('stairs-down', 'bw', -8, -22, 'down');
  add('tower-vendor', 'bw', 10, -8, 'vendor');
  add('ammo-station', 'bw', -10, -4, 'ammo');
  add(FIREARM_STATION_ID, 'bw', 0, -16, noFirearms ? INACTIVE_FIREARM_BENCH : FIREARM_STATION_REF, 2.3);
  add('signature-lesson', 'bw', -5, -10, 'signature-lesson');
  add('floor-stock', 'gallery', 60, 46, 'stock');
  for (const offer of floorOffers(floor).filter(o => o.zone !== 'gallery')) {
    const room = a.zones.find(z => z.id === offer.zone)!;
    const x = room.rect[0] + 4, z = (room.rect[1] + room.rect[3]) / 2;
    add(offer.id, offer.zone, x, z, offer.id);
  }
  for (const room of a.zones) add(`secret:${floor}:${room.id}`, room.id, room.rect[2] - 4, room.rect[1] + 4, 'room-secret', 1.8);
  specialty.weapons.forEach((weapon, i) => a.interactables.push({ id: `floor-rack-${i}`, kind: 'rack', zone: 'gallery', x: 56 + i * 8, z: 52, radius: 2.5, ref: weapon }));
  if (noFirearms) a.interactables = a.interactables.map(firearmRackToFieldPerk);
  const rng = new Rng((seed ^ ((floor + 5) * 0x193acf)) >>> 0);
  const cachePlaces: [string, number, number][] = [['bw', 4, -12], ['ek', -28, 54], ['bq', 30, 52], ['gallery', 60, 30]];
  cachePlaces.forEach(([zone, x, z], i) => add(`cache-${i}`, zone, x + rng.range(-1, 1), z, 'cache'));
  for (const [zone, x, z] of [['ts', -24, 10], ['pl', 40, 10], ['ch', -8, 27]] as const) add(`rune-${zone}`, zone, x, z, 'rune');
  add('sealed-cache', 'vault', -60, 7, 'sealed');
  dressFloorLayout(a, floor);
  // Reserve each library landmark's approach from shelf/table collisions.
  for (const it of a.interactables.filter(i => i.kind === 'tower' && !fieldPerkForRef(i.ref) || i.id === 'r_sledge')) {
    a.props = a.props.filter(p => !(p.rect[0] < it.x + 2 && p.rect[2] > it.x - 2 && p.rect[1] < it.z + 2 && p.rect[3] > it.z - 2));
    g.fill(it.x - 2, it.z - 2, it.x + 2, it.z + 2, i => { g.solid[i] = 0; g.navCost[i] = 1; });
  }
  for (const z of annexes) {
    a.lights.push({ x: (z.rect[0] + z.rect[2]) / 2, z: (z.rect[1] + z.rect[3]) / 2, y: 5, color, radius: 22 });
    for (let k = 0; k < 6; k++) a.props.push({ rect: [z.rect[0] + 1, z.rect[1] + k * 4 + 1, z.rect[0] + 2, z.rect[1] + k * 4 + 3], h: 4 + Math.abs(floor), mat: 3, solid: false });
  }
  // Purchased stair mouths remain open in every phase. Unpurchased floors and
  // the tower boundaries are the only physical stair barriers.
  for (const rect of [[5, -56, 11, -26], [-11, -56, -5, -26], [-11, -58, 11, -52]]) {
    g.fill(...rect as [number, number, number, number], i => { g.solid[i] = 0; g.navCost[i] = 1; g.zone[i] = 0; });
  }
  for (const x of [8, -8]) {
    a.props = a.props.filter(p => !(p.rect[0] < x + 3 && p.rect[2] > x - 3 && p.rect[1] < -20 && p.rect[3] > -27));
    g.fill(x - 3, -26, x + 3, -20, i => { g.solid[i] = 0; g.navCost[i] = 1; });
    g.fill(x - 3, -27, x + 3, -26, i => { g.solid[i] = 1000; g.navCost[i] = 0; });
  }
  a.lights.forEach(l => { l.y += floor * FLOOR_HEIGHT; });
  return a;
}

export function towerStairGateClosed(a: Arena, direction: 'up' | 'down') {
  const floor = a.hordeFloor!, to = floor + (direction === 'up' ? 1 : -1);
  return Math.abs(to) > 4 || !(a.hordeUnlocked?.has(to) || a.hordeStair && (a.hordeStair.from === to || a.hordeStair.to === to));
}
export function setTowerStairAccess(a: Arena, unlocked: ReadonlySet<number>) {
  a.hordeUnlocked = unlocked;
  for (const [x, direction] of [[8, 'up'], [-8, 'down']] as const) a.grid.fill(x - 3, -27, x + 3, -26, i => {
    const closed = towerStairGateClosed(a, direction); a.grid.solid[i] = closed ? 1000 : 0; a.grid.navCost[i] = closed ? 0 : 1;
  });
}

export function buildTowerStair(from: number, to: number, source = buildTowerFloor(from, 1234), destination = source.hordePeer?.hordeFloor === to ? source.hordePeer : buildTowerFloor(to, source.hordeSeed ?? 1234)): Arena {
  // Keep the library and its doors in the scene, with an attached U staircase.
  // Its collision corridor meets the two real library landings at z=-22.
  const g = new Grid(-70, -62, 144, 142); g.solid.fill(1000);
  for (const rect of [[5, -56, 11, -18], [-11, -56, -5, -18], [-11, -58, 11, -52]]) {
    g.fill(...rect as [number, number, number, number], i => { g.solid[i] = 0; g.navCost[i] = 1; g.zone[i] = 0; });
  }
  // Retain this pair on both real floors too: arriving or reversing must not
  // replace the destination placeholder with a newly appearing library.
  source.hordePeer = destination; destination.hordePeer = source;
  return { ...source, grid: g, sourceGrid: source.grid, hordeStair: { from, to }, hordeSource: source, hordeDestination: destination,
    lights: [...source.lights, ...destination.lights, ...[[8, -36], [8, -50], [-8, -50], [-8, -36]].map(([x, z]) => ({ x, z, y: stairHeight(Math.min(from, to), x, z) + 2.5, color: [.7, .6, 1] as [number, number, number], radius: 15 }))],
    terrainHeight: (x, z) => stairHeight(Math.min(from, to), x, z) };
}
