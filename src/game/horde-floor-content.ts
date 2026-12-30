import type { Affix, Item, Slot } from './meta/loot';
import { MOD_LABEL, type ModKey } from './meta/mods';
import type { HeroId } from './data/heroes';
import type { Mat } from './map';

export const HORDE_ROOM_IDS = ['bw', 'ts', 'pl', 'ch', 'ek', 'bq', 'os', 'eh', 'wr', 'sb', 'vault', 'gallery'] as const;
export type HordeRoomId = typeof HORDE_ROOM_IDS[number];
export type FloorDesign = {
  title: string; accent: [number, number, number]; material: Mat;
  shape: 'cross' | 'basins' | 'alcoves' | 'buttresses' | 'broken' | 'cloister' | 'orbits' | 'baffles' | 'radial';
  rooms: readonly string[]; secret: string; hazard: { name: string; period: number; active: number; damage: number; radius: number };
};
/** Nine authored identities. Shape changes collision/cover, not the floor-risk table. */
export const FLOOR_DESIGNS: readonly FloorDesign[] = [
  { title: 'Unwritten', accent: [.64, .26, .75], material: 1, shape: 'cross', rooms: ['Nameless Landing', 'Negative Testimonies', 'Blank Scriptorium', 'Erased Crossing', 'Lost Dynasties', 'Empty Supper', 'Oblivion Stacks', 'Black-Flame Crucible', 'Silent Machine', 'Unspoken Chapel', 'Absence Vault', 'Unwritten Arsenal'], secret: 'Read the erased margins', hazard: { name: 'Null fissure', period: 11, active: 2, damage: 7, radius: 1.8 } },
  { title: 'Drowned', accent: [.2, .63, .78], material: 8, shape: 'basins', rooms: ['Tide Landing', 'Sunken Testimonies', 'Waterlogged Scriptorium', 'Cistern Rotunda', 'Drowned Kings', 'Salt Banquet', 'Flooded Stacks', 'Steam Font', 'Bilge Engines', 'Pearl Chapel', 'Pressure Vault', 'Drowned Vestment Room'], secret: 'Find the tide marks', hazard: { name: 'Scalding vent', period: 9, active: 2, damage: 6, radius: 1.5 } },
  { title: 'Root', accent: [.32, .68, .38], material: 2, shape: 'alcoves', rooms: ['Root Landing', 'Living Testimonies', 'Seed Scriptorium', 'Heartwood Rotunda', 'Petrified Kingdoms', 'Moss Supper', 'Grafted Stacks', 'Sap Font', 'Root Pumps', 'Seed Chapel', 'Amber Vault', 'Root Meditation Room'], secret: 'Follow the amber sap', hazard: { name: 'Thorn bloom', period: 10, active: 3, damage: 4, radius: 1.6 } },
  { title: 'Foundation', accent: [.72, .48, .25], material: 1, shape: 'buttresses', rooms: ['Mason Landing', 'Load-Bearing Testimonies', 'Survey Scriptorium', 'Keystone Hall', 'Quarried Kingdoms', 'Workers Table', 'Support Stacks', 'Kiln Font', 'Counterweight Works', 'Mortar Chapel', 'Keystone Vault', 'Foundation Outfitter'], secret: 'Trace the masons marks', hazard: { name: 'Falling grit', period: 12, active: 2, damage: 5, radius: 1.4 } },
  { title: 'Threshold', accent: [1, .58, .26], material: 6, shape: 'broken', rooms: ['Burned Wing Threshold', 'Theological Stacks', 'Paper-Bird Loft', 'Central Reading Hall', 'Extinct Kingdoms', 'Banquet Hall', 'Open Stacks', 'Ember-Rain Hollow', 'Sky-Machine Wreck', 'Speaking Book Chamber', 'Witness Vault', 'Pilgrim Supply Room'], secret: 'Read beneath the ash', hazard: { name: 'Ember seam', period: 12, active: 2, damage: 3, radius: 1.2 } },
  { title: 'Witness', accent: [.78, .68, .42], material: 7, shape: 'cloister', rooms: ['Witness Landing', 'Oath Cloister', 'Deposition Scriptorium', 'Testimony Court', 'Portrait Gallery', 'Jurors Table', 'Evidence Stacks', 'Candle Font', 'Seal Presses', 'Vigil Chapel', 'Oath Vault', 'Witness Fencing Room'], secret: 'Compare the paired seals', hazard: { name: 'Pendulum sweep', period: 8, active: 1.5, damage: 5, radius: 1.4 } },
  { title: 'Astral', accent: [.42, .52, .95], material: 4, shape: 'orbits', rooms: ['Star Landing', 'Constellation Walk', 'Ephemeris Scriptorium', 'Orrery Rotunda', 'Celestial Atlas', 'Comet Table', 'Orbital Stacks', 'Prism Font', 'Orrery Engines', 'Eclipse Chapel', 'Meteor Vault', 'Astral Instrument Room'], secret: 'Align the missing stars', hazard: { name: 'Astral arc', period: 9, active: 2, damage: 6, radius: 1.6 } },
  { title: 'Glass', accent: [.38, .83, .88], material: 7, shape: 'baffles', rooms: ['Glass Landing', 'Refraction Walk', 'Lens Scriptorium', 'Resonance Hall', 'Mirror Atlas', 'Crystal Table', 'Prismatic Stacks', 'Annealing Font', 'Choir Bellows', 'Harmonic Chapel', 'Lens Vault', 'Glass Ballistics Room'], secret: 'Find the silent pane', hazard: { name: 'Shard resonance', period: 7, active: 1.5, damage: 7, radius: 1.5 } },
  { title: 'Crown', accent: [.91, .58, .36], material: 4, shape: 'radial', rooms: ['Crown Landing', 'Solar Colonnade', 'Royal Scriptorium', 'Meridian Court', 'Imperial Atlas', 'Coronation Table', 'Zenith Stacks', 'Dawn Font', 'Sun Engines', 'Sky Chapel', 'Regalia Vault', 'Crown Duelist Room'], secret: 'Read the broken meridian', hazard: { name: 'Solar focus', period: 8, active: 2, damage: 8, radius: 1.8 } },
];
export function floorDesign(floor: number): FloorDesign {
  if (!Number.isInteger(floor) || Math.abs(floor) > 4) throw new RangeError('Horde floor must be -4..4');
  return FLOOR_DESIGNS[floor + 4];
}

export type FloorSpecialty = { advantage: string; room: string; stock: string; slot: Slot; affix: ModKey; value: number; cost: number; weapons: readonly string[] };
export const FLOOR_CATALOG: readonly FloorSpecialty[] = [
  { advantage: '+16% all attack damage when equipped', room: 'Unwritten Arsenal', stock: 'Unwritten Name-Stone', slot: 'relic', affix: 'dmgMul', value: .16, cost: 3200, weapons: ['iron_maul', 'magisterium_carbine'] },
  { advantage: '+20% maximum health when equipped', room: 'Drowned Vestment Room', stock: 'Drowned Warden Cloak', slot: 'body', affix: 'hpMul', value: .2, cost: 2800, weapons: ['checkpoint_shotgun', 'oil_flasks'] },
  { advantage: '+18% resource gain when equipped', room: 'Root Meditation Room', stock: 'Root Crystal Wrap', slot: 'attunement', affix: 'resGain', value: .18, cost: 2400, weapons: ['pilgrim_staff', 'arc_repeater'] },
  { advantage: '+16% stamina regeneration when equipped', room: 'Foundation Outfitter', stock: 'Foundation Road Boots', slot: 'feet', affix: 'staminaMul', value: .16, cost: 1800, weapons: ['monument_sledge', 'ration_smg'] },
  { advantage: '+8% earned Valor when equipped', room: 'Pilgrim Supply Room', stock: 'Threshold Pilgrim Token', slot: 'relic', affix: 'valorMul', value: .08, cost: 1400, weapons: ['axe_haft', 'service_pistol'] },
  { advantage: '+18ms parry window when equipped', room: 'Witness Fencing Room', stock: 'Witness Guard-Ring', slot: 'attunement', affix: 'parryMs', value: 18, cost: 1800, weapons: ['warden_sword', 'great_bow'] },
  { advantage: '+18% spell damage when equipped', room: 'Astral Instrument Room', stock: 'Astral Copyist Hood', slot: 'head', affix: 'magicDmg', value: .18, cost: 2400, weapons: ['arc_repeater', 'bell_lance'] },
  { advantage: '+20% firearm damage when equipped', room: 'Glass Ballistics Room', stock: 'Glass Gunner Wraps', slot: 'hands', affix: 'gunDmg', value: .2, cost: 2800, weapons: ['magisterium_carbine', 'ration_smg'] },
  { advantage: '+22% melee damage when equipped', room: 'Crown Duelist Room', stock: 'Crown Brass Guards', slot: 'hands', affix: 'meleeDmg', value: .22, cost: 3200, weapons: ['silver_blade', 'iron_maul'] },
];
export const floorSpecialty = (floor: number) => { floorDesign(floor); return FLOOR_CATALOG[floor + 4]; };

export type HordeOffer = { id: string; floor: number; zone: HordeRoomId; kind: 'equipment' | 'lesson'; name: string; cost: number; description: string; slot: Slot; affixes: readonly Affix[]; cap?: number };
const ROOM_STATS: readonly [Slot, ModKey, number, string][] = [
  ['body', 'hpMul', .08, 'Travel Coat'], ['attunement', 'parryMs', 8, 'Guard Lesson'],
  ['head', 'magicDmg', .07, 'Copyist Hood'], ['relic', 'resGain', .08, 'Reading Stone'],
  ['feet', 'staminaMul', .1, 'Road Boots'], ['body', 'resGain', .06, 'Restoration Lesson'],
  ['hands', 'meleeDmg', .08, 'Stack Guards'], ['attunement', 'magicDmg', .08, 'Font Wrap'],
  ['hands', 'gunDmg', .08, 'Engine Gloves'], ['relic', 'valorMul', .04, 'Witness Lesson'],
  ['relic', 'servantDmg', .12, 'Vault Seal'], ['relic', 'dmgMul', .08, 'Supply Stone'],
];
/** Lessons are once per room per run; the total gain from lessons has a hard cap per stat. */
export const LESSON_CAPS: Partial<Record<ModKey, number>> = { parryMs: 40, resGain: .3, valorMul: .15 };
export function floorOffers(floor: number): readonly HordeOffer[] {
  const design = floorDesign(floor), specialty = floorSpecialty(floor), depth = Math.abs(floor);
  return HORDE_ROOM_IDS.map((zone, i) => {
    const [slot, stat, base, label] = ROOM_STATS[i], lesson = i === 1 || i === 5 || i === 9;
    const value = stat === 'parryMs' ? base + depth : Math.round((base + depth * .015) * 1000) / 1000;
    const affixes: Affix[] = zone === 'gallery' ? [{ id: specialty.affix, v: specialty.value }] : [{ id: stat, v: value }];
    // Armor and weapons' supportive equipment vary by room, not random rolls.
    if (!lesson && zone !== 'gallery' && stat !== specialty.affix) affixes.push({ id: specialty.affix, v: specialty.affix === 'parryMs' ? 6 + depth : Math.round(specialty.value * .4 * 1000) / 1000 });
    const cap = lesson ? LESSON_CAPS[stat] : undefined;
    return { id: `offer:${floor}:${zone}`, floor, zone, kind: lesson ? 'lesson' : 'equipment', name: zone === 'gallery' ? specialty.stock : `${design.rooms[i]} · ${label}`,
      cost: zone === 'gallery' ? specialty.cost : (lesson ? 650 : 900) + depth * 275 + i * 55,
      description: affixes.map(a => MOD_LABEL[a.id](a.v)).join('; ') + (lesson ? ` this run; total lesson cap ${MOD_LABEL[stat](cap!)}` : '; fixed Rare gear; equip in Inventory; one per room per run'),
      slot: zone === 'gallery' ? specialty.slot : slot, affixes, cap };
  });
}
export function floorOffer(floor: number, id: string) { return floorOffers(floor).find(o => o.id === id); }

export function roomStockPreview(floor: number, zone: string, valorAfterDoor: number) {
  const offer = floorOffer(floor, `offer:${floor}:${zone}`);
  if (!offer) return '';
  const missing = offer.cost - Math.max(0, valorAfterDoor);
  return `Stock: ${offer.name}, ${offer.cost} Valor${missing > 0 ? ` · ${missing} more after unlock` : ' · affordable after unlock'}`;
}
let itemSerial = 0;
export function makeFloorItem(offer: HordeOffer, hero: HeroId): Item {
  return { uid: `hf${Date.now().toString(36)}-${itemSerial++}`, name: offer.name, slot: offer.slot, rarity: 'rare', ilvl: 8 + Math.abs(offer.floor) * 6,
    affixes: offer.affixes.map(a => ({ ...a })), level: 0, rerolls: 0, owner: hero, hero: offer.slot === 'attunement' ? hero : undefined };
}
