// §11.1 Arena 1: The Library of Barbelo (design doc v0.6). Data-driven greybox built on a 1 m grid.
import { Grid } from '../engine/grid';
import { buildCampaignCell, type CampaignCellId } from './campaign-cells';
import type { LampId } from './data/lamps';

export type Faction = 'orc' | 'servant';
export interface Zone { id: string; name: string; rect: [number, number, number, number]; floor: Mat; theme: string; light: [number, number, number]; chill?: boolean; /** quiet sanctum: no enemy pathing, no combat, opens during intermissions only */ sanctum?: boolean; }
export type DoorMaterial = 'wood' | 'stone' | 'gate';
export interface Door { id: string; name: string; cost: number; /** door.open.<material> sound (docs/audio-integration.md §3) */ material: DoorMaterial; rect: [number, number, number, number]; zones: [string, string]; link?: string; requires?: 'slip'; theme: string; color: [number, number, number]; open: boolean; /** not purchasable: opens itself during intermissions (Speaking Book sanctum) */ auto?: 'intermission'; }
export interface Threshold { id: string; zone: string; spawn: [number, number]; barricade: [number, number, number, number]; inner: [number, number]; segments: number; maxSegments: number; /** which host prefers this breach (§8.3 faction split); 'any' = both */ faction: Faction | 'any'; }
export type Mat = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 11 | 12 | 13 | 14;
// materials: 0 floor tiles, 1 stone wall, 2 wood, 3 books, 4 bronze, 5 red cloth, 6 charred, 7 marble, 8 water, 9 glowing
export interface Prop { rect: [number, number, number, number]; h: number; mat: Mat; y0?: number; solid?: boolean; color?: [number, number, number]; /** a "record object" Hook-Blade Elites try to corrupt (§8.2) */ record?: string; }
export type InteractKind = 'door' | 'rack' | 'catalogue' | 'font' | 'lamp' | 'trap' | 'slip' | 'scouting' | 'extract' | 'rubble' | 'witness_desk' | 'water' | 'tower';
export interface Interactable { id: string; kind: InteractKind; x: number; z: number; radius: number; zone: string; ref?: string; cost?: number; active?: boolean; }
export interface Light { x: number; y: number; z: number; color: [number, number, number]; radius: number; flicker?: number; }

// ---------------------------------------------------------------------------------------------
// Library of Barbelo, design doc v0.6 §11.1 / §26.8. All layout facts live in this data block so
// the arena can be re-sequenced without touching systems code.
//
//                       [wr Sky-Machine Wreck]──2500──[os Open Stacks (Masked Eight)]
//                              [ek Extinct]──1500──┘   │ (quiet) [sb sanctum]   └──1500──[bq Banquet]
//                                 └────1250──[ch Central Reading Hall]──1250────┘
//                    [ts Theological]──1000──┘                      └──1000──[pl Paper-Bird Loft]
//                          └──750──[bw START: Burned Wing Threshold]──1000──┘
//                                       │ Bronze Doors (extraction)  └──2000 + Slip──[eh Ember-Rain Hollow]
// ---------------------------------------------------------------------------------------------
export const MAP_BOUNDS = { x0: -52, z0: -32, w: 108, h: 108 };
export const START_ZONE = 'bw';
export const START_POS: [number, number] = [0, -20];
export const START_YAW = 0; // facing +Z, inward toward the intact Library, Bronze Doors at your back
/** Masked Eight boss arena (§9.2, §26.13) */
export const BOSS_ZONE = 'os';

export const ZONES: Zone[] = [
  { id: 'bw', name: 'The Burned Wing Threshold', rect: [-14, -26, 14, 0], floor: 6, theme: 'Rain from no visible sky hisses on buried coals; the Bronze Doors at your back', light: [1.0, 0.5, 0.25] },
  { id: 'ts', name: 'The Theological Stacks', rect: [-46, -14, -18, 14], floor: 7, theme: 'A cold current through theological shelves', light: [0.55, 0.7, 1.0], chill: true },
  { id: 'pl', name: 'The Paper-Bird Loft', rect: [18, -14, 46, 14], floor: 2, theme: 'Paper birds and catalogue slips', light: [1.0, 0.95, 0.8] },
  { id: 'ch', name: 'The Central Reading Hall', rect: [-14, 4, 14, 32], floor: 0, theme: 'Reading tables in the very center of the Library', light: [1.0, 0.82, 0.55] },
  { id: 'ek', name: 'The Extinct Kingdoms Wing', rect: [-46, 22, -18, 58], floor: 7, theme: 'Rain on stone, broken statues of unknown kings', light: [0.7, 0.85, 0.8] },
  { id: 'bq', name: 'The Banquet Hall', rect: [18, 22, 46, 58], floor: 2, theme: 'A table set with food that gives no steam', light: [0.9, 0.55, 0.4] },
  { id: 'os', name: 'The Open Stacks & the Grand Bookshelf', rect: [-14, 50, 14, 72], floor: 0, theme: 'The open hall before the grand bookshelf, flying machines overhead', light: [0.85, 0.8, 0.95] },
  { id: 'eh', name: 'Ember-Rain Hollow', rect: [18, -29, 50, -18], floor: 6, theme: 'Fire meeting water: rain hissing on buried coals', light: [1.0, 0.4, 0.15] },
  { id: 'wr', name: 'The Sky-Machine Wreck', rect: [-46, 62, -18, 72], floor: 4, theme: 'A crashed flying machine; its cargo of seized Dominion arms', light: [0.9, 0.7, 0.5] },
  { id: 'sb', name: 'The Chamber of the Speaking Book', rect: [-8, 36, 8, 46], floor: 7, theme: 'A blank book before a pool like polished glass (quiet sanctum)', light: [0.75, 0.8, 1.0], sanctum: true },
];
export const zoneIndex = (id: string) => ZONES.findIndex(z => z.id === id);

export function makeDoors(): Door[] {
  return [
    { id: 'd_ts', material: 'wood', name: 'The Theological Stacks', cost: 750, rect: [-18, -10, -14, -6], zones: ['bw', 'ts'], theme: 'cold', color: [0.45, 0.6, 0.9], open: false },
    { id: 'd_pl', material: 'wood', name: 'The Paper-Bird Loft', cost: 1000, rect: [14, -10, 18, -6], zones: ['bw', 'pl'], theme: 'paper', color: [0.9, 0.88, 0.75], open: false },
    { id: 'd_ch1', material: 'stone', name: 'The Central Reading Hall', cost: 1000, rect: [-18, 8, -14, 12], zones: ['ts', 'ch'], link: 'd_ch2', theme: 'hall', color: [0.75, 0.55, 0.3], open: false },
    { id: 'd_ch2', material: 'stone', name: 'The Central Reading Hall', cost: 1000, rect: [14, 8, 18, 12], zones: ['pl', 'ch'], link: 'd_ch1', theme: 'hall', color: [0.75, 0.55, 0.3], open: false },
    { id: 'd_ek', material: 'stone', name: 'The Extinct Kingdoms Wing', cost: 1250, rect: [-18, 26, -14, 30], zones: ['ch', 'ek'], theme: 'rain', color: [0.5, 0.65, 0.6], open: false },
    { id: 'd_bq', material: 'wood', name: 'The Banquet Hall', cost: 1250, rect: [14, 26, 18, 30], zones: ['ch', 'bq'], theme: 'banquet', color: [0.7, 0.3, 0.2], open: false },
    { id: 'd_os1', material: 'wood', name: 'The Open Stacks', cost: 1500, rect: [-18, 52, -14, 56], zones: ['ek', 'os'], link: 'd_os2', theme: 'stacks', color: [0.6, 0.55, 0.7], open: false },
    { id: 'd_os2', material: 'wood', name: 'The Open Stacks', cost: 1500, rect: [14, 52, 18, 56], zones: ['bq', 'os'], link: 'd_os1', theme: 'stacks', color: [0.6, 0.55, 0.7], open: false },
    { id: 'd_eh', material: 'stone', name: 'Ember-Rain Hollow', cost: 2000, rect: [14, -26, 18, -21], zones: ['bw', 'eh'], requires: 'slip', theme: 'ember', color: [0.35, 0.15, 0.08], open: false },
    { id: 'd_wr', material: 'gate', name: 'The Sky-Machine Wreck', cost: 2500, rect: [-18, 64, -14, 68], zones: ['os', 'wr'], theme: 'wreck', color: [0.6, 0.5, 0.35], open: false },
    // quiet door, not purchasable: opens during intermissions only (§11.1)
    { id: 'd_sb', material: 'stone', name: 'The Chamber of the Speaking Book', cost: 0, rect: [-2, 32, 2, 36], zones: ['ch', 'sb'], theme: 'pool', color: [0.6, 0.7, 0.95], open: false, auto: 'intermission' },
  ];
}
/** purchasable doors as the design doc counts them (linked pairs count once) */
export const purchasableDoors = (d: Door[]) => d.filter(x => !x.auto && !(x.link && d.findIndex(y => y.id === x.link) < d.indexOf(x)));

/** spawn thresholds: barricaded alcoves carved into walls. Orc warbands pour in through the burned wing and the
 *  sky-machine breaches; the Soul's Servants come from the stacks and the shadows between shelves (§8.3). */
export function makeThresholds(): Threshold[] {
  const t = (id: string, zone: string, side: 'n' | 's' | 'e' | 'w', at: number, faction: Faction | 'any'): Threshold => {
    const z = ZONES[zoneIndex(zone)].rect; let bar: [number, number, number, number], spawn: [number, number], inner: [number, number];
    if (side === 'w') { bar = [z[0] - 1, at - 1, z[0], at + 1]; spawn = [z[0] - 2, at]; inner = [z[0] + 1.5, at]; }
    else if (side === 'e') { bar = [z[2], at - 1, z[2] + 1, at + 1]; spawn = [z[2] + 2, at]; inner = [z[2] - 1.5, at]; }
    else if (side === 's') { bar = [at - 1, z[1] - 1, at + 1, z[1]]; spawn = [at, z[1] - 2]; inner = [at, z[1] + 1.5]; }
    else { bar = [at - 1, z[3], at + 1, z[3] + 1]; spawn = [at, z[3] + 2]; inner = [at, z[3] - 1.5]; }
    return { id, zone, spawn, barricade: bar, inner, segments: 5, maxSegments: 5, faction };
  };
  return [
    t('t_bw_w', 'bw', 'w', -20, 'orc'), t('t_bw_s', 'bw', 's', -10, 'orc'), t('t_bw_n', 'bw', 'n', 8, 'servant'),
    t('t_ts_w', 'ts', 'w', -6, 'servant'), t('t_ts_s', 'ts', 's', -36, 'orc'), t('t_ts_n', 'ts', 'n', -32, 'servant'),
    t('t_pl_e', 'pl', 'e', 6, 'servant'), t('t_pl_n', 'pl', 'n', 36, 'any'),
    t('t_ch_w', 'ch', 'w', 19, 'servant'), t('t_ch_e', 'ch', 'e', 19, 'servant'),
    t('t_ek_w', 'ek', 'w', 40, 'servant'), t('t_ek_n', 'ek', 'n', -32, 'orc'),
    t('t_bq_e', 'bq', 'e', 40, 'orc'), t('t_bq_n', 'bq', 'n', 32, 'servant'),
    t('t_os_n', 'os', 'n', 6, 'servant'), t('t_os_w', 'os', 'w', 60, 'servant'), t('t_os_e', 'os', 'e', 64, 'orc'),
    t('t_eh_e', 'eh', 'e', -24, 'orc'), t('t_eh_s', 'eh', 's', 34, 'any'),
    t('t_wr_w', 'wr', 'w', 67, 'orc'), t('t_wr_n', 'wr', 'n', -32, 'orc'),
  ];
}

export function makeProps(): Prop[] {
  const P: Prop[] = [];
  // Burned Wing Threshold (start): the Bronze Doors behind you, collapsed charred shelves, rubble
  P.push({ rect: [-6, -27, 6, -26], h: 9, mat: 4, solid: true }); // Bronze Doors (extraction)
  for (const [x, z, w] of [[-11, -14, 5], [6, -14, 5], [-10, -5, 4], [7, -4, 4]] as const) P.push({ rect: [x, z, x + w, z + 1], h: 2.4, mat: 6 });
  P.push({ rect: [-2, -11, 2, -9], h: 0.6, mat: 6 }); // buried coals mound (vaultable)
  // Theological Stacks: rows of tall shelves (chokepoints)
  for (let x = -42; x <= -24; x += 6) { P.push({ rect: [x, -11, x + 1, -3], h: 7, mat: 3 }); P.push({ rect: [x, 3, x + 1, 11], h: 7, mat: 3 }); }
  // Paper-Bird Loft: catalogue home desk, writing desks, ladder tower, scouting desk
  P.push({ rect: [28, 4, 36, 6], h: 1.0, mat: 2, record: 'catalogue_1' });
  for (const [x, z] of [[24, -8], [40, -8], [24, 8], [40, 8]] as const) P.push({ rect: [x - 1, z - 1, x + 1, z + 1], h: 0.9, mat: 2 });
  P.push({ rect: [30, -12, 34, -10], h: 4, mat: 2 });
  // Central Reading Hall: ring of reading tables (vaultable cover) + the record lectern
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2; const cx = Math.round(Math.sin(a) * 8), cz = Math.round(Math.cos(a) * 8) + 18;
    P.push({ rect: [cx - 1, cz - 1, cx + 1, cz + 1], h: 0.85, mat: 2, record: i === 0 ? 'reading_table' : undefined });
  }
  P.push({ rect: [-1, 17, 1, 19], h: 1.2, mat: 4, record: 'codex_lectern' });
  for (const z of [6, 24]) { P.push({ rect: [-13, z, -12, z + 5], h: 6, mat: 3 }); P.push({ rect: [12, z, 13, z + 5], h: 6, mat: 3 }); }
  // Extinct Kingdoms: broken statues, puddles, the Grand Door (Arena 2, Rank 6+)
  for (const [x, z] of [[-40, 30], [-24, 30], [-40, 46], [-24, 46], [-32, 38]] as const) P.push({ rect: [x - 1, z - 1, x + 1, z + 1], h: x === -32 ? 1.2 : 3.6, mat: 7 });
  P.push({ rect: [-38, 33, -32, 37], h: 0.02, mat: 8, solid: false }); P.push({ rect: [-28, 50, -22, 54], h: 0.02, mat: 8, solid: false });
  P.push({ rect: [-44, 57, -38, 58], h: 7, mat: 4 }); // the Grand Door (sealed in the demo)
  // Banquet Hall: the long table (chokepoint)
  P.push({ rect: [24, 38, 40, 41], h: 0.9, mat: 5 });
  // Open Stacks: the grand bookshelf along the north wall, open floor, low reading benches
  P.push({ rect: [-12, 70, 3, 72], h: 10, mat: 3 }); P.push({ rect: [10, 70, 13, 72], h: 10, mat: 3 });
  for (const [x, z] of [[-6, 58], [6, 58], [0, 64]] as const) P.push({ rect: [x - 2, z, x + 2, z + 1], h: 0.8, mat: 2 });
  // Ember-Rain Hollow: Font basin, Witness-Copy desk, Book-Carved Pillars (Arena 3, Rank 14+)
  P.push({ rect: [42, -28, 44, -26], h: 4, mat: 7 }); P.push({ rect: [46, -28, 48, -26], h: 4, mat: 7 });
  P.push({ rect: [30, -24, 34, -22], h: 0.02, mat: 8, solid: false });
  P.push({ rect: [22, -20, 26, -19], h: 1.1, mat: 2, record: 'witness_copy' });
  // Sky-Machine Wreck: hull fragments
  for (const [x, z, w, d] of [[-40, 64, 6, 2], [-30, 66, 8, 3], [-24, 63, 3, 2]] as const) P.push({ rect: [x, z, x + w, z + d], h: 2.6, mat: 4 });
  // Speaking Book chamber (sanctum): pedestal + still pool. Not interactable (§23 FAITH RULE)
  P.push({ rect: [-1, 43, 1, 45], h: 1.1, mat: 7 });
  P.push({ rect: [-5, 38, 5, 42], h: 0.02, mat: 8, solid: false });
  return P;
}

export function makeInteractables(): Interactable[] {
  const I: Interactable[] = [];
  const rack = (id: string, zone: string, x: number, z: number, ref: string) => I.push({ id, kind: 'rack', x, z, radius: 2.2, zone, ref });
  const lamp = (zone: string, x: number, z: number, ref: LampId) => I.push({ id: 'lamp_' + ref, kind: 'lamp', x, z, radius: 2.2, zone, ref });
  // START: Burned Wing Threshold
  rack('r_axe', 'bw', 13.4, -16, 'axe_haft'); rack('r_staff', 'bw', -13.4, -12, 'pilgrim_staff');
  lamp('bw', 8, -24.6, 'ward');
  I.push({ id: 'extract', kind: 'extract', x: 0, z: -24.5, radius: 3, zone: 'bw' });
  I.push({ id: 'rubble_bw', kind: 'rubble', x: -8, z: -20, radius: 2, zone: 'bw' });
  I.push({ id: 'trap_charred', kind: 'trap', x: 0, z: -1, radius: 2.2, zone: 'bw', ref: 'charred_shelves', cost: 1250 });
  // Theological Stacks
  rack('r_warden', 'ts', -45.4, 0, 'warden_sword'); lamp('ts', -32, -13.4, 'veil');
  // Paper-Bird Loft: Catalogue home, free Catalogue Slip (once), Scouting Slip desk, Great-Bow
  I.push({ id: 'catalogue_1', kind: 'catalogue', x: 32, z: 7, radius: 2.5, zone: 'pl', active: true });
  rack('r_bow', 'pl', 45.4, -6, 'great_bow'); rack('r_knives', 'pl', 18.6, 4, 'throwing_knives');
  I.push({ id: 'slip', kind: 'slip', x: 32, z: -9, radius: 1.8, zone: 'pl' });
  // water barrels and hoses (pails for dousing rite circles): reading hall fountain, rain-filled Extinct Kingdoms, Banquet, Open Stacks hose
  I.push({ id: 'water_ch', kind: 'water', x: 8, z: 20, radius: 1.8, zone: 'ch' });
  I.push({ id: 'water_ek', kind: 'water', x: -40, z: 40, radius: 1.8, zone: 'ek' });
  I.push({ id: 'water_bq', kind: 'water', x: 40, z: 30, radius: 1.8, zone: 'bq' });
  I.push({ id: 'water_os', kind: 'water', x: 10, z: 60, radius: 1.8, zone: 'os' });
  I.push({ id: 'water_bw', kind: 'water', x: -10, z: -18, radius: 1.8, zone: 'bw' });
  I.push({ id: 'scouting', kind: 'scouting', x: 24, z: -6.5, radius: 2.0, zone: 'pl', cost: 500 });
  // Central Reading Hall: Spark Lamp, The Library Closes Ranks
  lamp('ch', 8, 31.4, 'spark');
  I.push({ id: 'trap_ranks', kind: 'trap', x: -12, z: 18, radius: 2.2, zone: 'ch', ref: 'closes_ranks', cost: 1000 });
  // Extinct Kingdoms: Monument Sledge, Catalog Chains, Haste Lamp
  rack('r_sledge', 'ek', -18.6, 40, 'monument_sledge'); lamp('ek', -45.4, 52, 'haste');
  I.push({ id: 'trap_chains', kind: 'trap', x: -32, z: 23, radius: 2.2, zone: 'ek', ref: 'chains', cost: 1000 });
  // Banquet Hall: Shared-Bread Lamp, Orc Cleaver, Iron Maul
  lamp('bq', 45.4, 50, 'bread'); rack('r_cleaver', 'bq', 18.6, 44, 'orc_cleaver'); rack('r_maul', 'bq', 45.4, 26, 'iron_maul');
  // Open Stacks: Arc Repeater forward rack (1,500 door, §26.21), Catalogue relocation desk 2, Waking Lamp
  rack('r_arc', 'os', -13.4, 60, 'arc_repeater');
  I.push({ id: 'catalogue_2', kind: 'catalogue', x: 8, z: 66, radius: 2.5, zone: 'os', active: false });
  lamp('os', 13.4, 68, 'waking');
  // Ember-Rain Hollow: Storm-Tempering Font, Witness-Copy Desk (2× price), Black Oil, Eastern Lamp
  I.push({ id: 'font', kind: 'font', x: 32, z: -23, radius: 2.6, zone: 'eh' });
  I.push({ id: 'witness_desk', kind: 'witness_desk', x: 24, z: -21, radius: 2.4, zone: 'eh' });
  rack('r_oil', 'eh', 49.4, -20, 'oil_flasks'); lamp('eh', 38, -28.4, 'eastern');
  I.push({ id: 'rubble_eh', kind: 'rubble', x: 44, z: -20, radius: 2, zone: 'eh' });
  // Sky-Machine Wreck: the Dominion Armory (2,500 door, §26.21)
  rack('r_pistol', 'wr', -45.4, 64, 'service_pistol'); rack('r_smg', 'wr', -45.4, 69, 'ration_smg');
  rack('r_shotgun', 'wr', -36, 71.4, 'checkpoint_shotgun'); rack('r_carbine', 'wr', -24, 71.4, 'magisterium_carbine');
  // Speaking Book chamber: nothing sold, nothing interactable (§11.1)
  return I;
}

export function makeLights(): Light[] {
  const L: Light[] = [];
  for (const z of ZONES) {
    const [x0, z0, x1, z1] = z.rect; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    L.push({ x: cx, y: 7, z: cz, color: z.light, radius: 26 });
  }
  L.push({ x: 0, y: 4, z: -22, color: [1, 0.6, 0.3], radius: 12, flicker: 0.15 }); // Bronze Doors glow
  L.push({ x: 0, y: 1, z: -10, color: [1, 0.35, 0.08], radius: 9, flicker: 0.35 });  // buried coals
  L.push({ x: 32, y: 2.5, z: -23, color: [0.4, 0.6, 1], radius: 12, flicker: 0.05 }); // Font
  L.push({ x: -30, y: 3, z: 66, color: [1, 0.55, 0.2], radius: 12, flicker: 0.3 });  // wreck fires
  return L;
}

export interface Arena { grid: Grid; doors: Door[]; thresholds: Threshold[]; props: Prop[]; interactables: Interactable[]; lights: Light[]; zones?: Zone[]; startZone?: string; startPos?: [number, number]; startYaw?: number; bossZone?: string; backdrop?: 'library' | 'none'; campaignTheme?: 'mission-one' | 'mission-two'; campaignCell?: CampaignCellId; terrainHeight?: (x: number, z: number) => number; }

/** Compatibility entry point: only the opening tavern cell is allocated. */
export function buildCampaignTavern(): Arena { return buildCampaignCell('tavern'); }

export interface Arena { hordeFloor?: number; hordeStair?: { from: number; to: number }; }

export function buildArena(): Arena {
  const B = MAP_BOUNDS; const g = new Grid(B.x0, B.z0, B.w, B.h);
  ZONES.forEach((z, zi) => g.fill(z.rect[0], z.rect[1], z.rect[2], z.rect[3], i => { g.solid[i] = 0; g.navCost[i] = z.chill ? 1.15 : 1; g.zone[i] = zi; }));
  const doors = makeDoors();
  doors.forEach((d, di) => g.fill(d.rect[0], d.rect[1], d.rect[2], d.rect[3], i => { g.solid[i] = 9; g.navCost[i] = 0; g.tag[i] = di; g.zone[i] = zoneIndex(d.zones[1]); }));
  // quiet sanctum: walkable for the player, never pathed by enemies (navCost 0 = impassable for the flow field)
  ZONES.forEach(z => { if (z.sanctum) g.fill(z.rect[0], z.rect[1], z.rect[2], z.rect[3], i => { g.navCost[i] = 0; }); });
  const thresholds = makeThresholds();
  thresholds.forEach((t, ti) => {
    const zi = zoneIndex(t.zone);
    g.fill(t.barricade[0], t.barricade[1], t.barricade[2], t.barricade[3], i => { g.solid[i] = 1.2; g.navCost[i] = 3; g.tag[i] = 100 + ti; g.zone[i] = zi; });
    // alcove (2x2) beyond barricade
    const [sx, sz] = t.spawn; g.fill(sx - 1, sz - 1, sx + 1, sz + 1, i => { g.solid[i] = 0; g.navCost[i] = 1; g.zone[i] = zi; });
  });
  const props = makeProps();
  for (const p of props) if (p.solid !== false) g.fill(p.rect[0], p.rect[1], p.rect[2], p.rect[3], i => { g.solid[i] = Math.max(g.solid[i], p.h); g.navCost[i] = 0; });
  return { grid: g, doors, thresholds, props, interactables: makeInteractables(), lights: makeLights() };
}

export function setDoorOpen(a: Arena, di: number, open: boolean) {
  const d = a.doors[di]; d.open = open;
  const sanctum = ZONES[zoneIndex(d.zones[1])]?.sanctum;
  a.grid.fill(d.rect[0], d.rect[1], d.rect[2], d.rect[3], i => { a.grid.solid[i] = open ? 0 : 9; a.grid.navCost[i] = open && !sanctum ? 1 : 0; });
}
export function setBarricade(a: Arena, ti: number, segments: number) {
  const t = a.thresholds[ti]; t.segments = segments;
  // Compare actual cells, including a newly constructed or restored arena
  // whose threshold count can be correct before its geometry is installed.
  const height = segments > 0 ? Math.fround(1.2) : 0, cost = segments > 0 ? 3 : 1;
  let changed = false;
  a.grid.fill(...t.barricade, i => {
    if (a.grid.solid[i] === height && a.grid.navCost[i] === cost) return;
    a.grid.solid[i] = height; a.grid.navCost[i] = cost; changed = true;
  });
  return changed;
}
