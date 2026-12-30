import type { HeroId } from './heroes';

export type SpellShape = 'ward' | 'fan' | 'brand' | 'needle' | 'wave' | 'lattice' | 'rivets';

export interface MasterySpell {
  id: string;
  hero: HeroId;
  name: string;
  description: string;
  level: 5 | 9 | 14 | 20;
  marks: 0 | 1 | 2;
  cost: number;
  cooldown: number;
  shape: SpellShape;
  color: string;
  size: number;
}

export const MASTERY_SPELLS: readonly MasterySpell[] = [
  { id: 'christian:hearth-ward', hero: 'christian', name: 'Hearth Ward', level: 5, marks: 1, cost: 16, cooldown: 7, shape: 'ward', color: '#ffa553', size: 2.4,
    description: 'Gain a short shield that absorbs up to 14 damage. It expires after 4 seconds.' },
  { id: 'christian:furnace-arc', hero: 'christian', name: 'Furnace Arc', level: 9, marks: 2, cost: 19, cooldown: 1.2, shape: 'fan', color: '#ff8640', size: 3.4,
    description: 'Sweep a 4-metre cone of flame that breaks guards and staggers. Gives up Ember Bolt’s range and homing.' },
  { id: 'christian:cinder-seal', hero: 'christian', name: 'Cinder Seal', level: 14, marks: 2, cost: 25, cooldown: 3.4, shape: 'brand', color: '#e54d2f', size: 3.1,
    description: 'Brand a visible cluster at the aim point with a short burn. Burns gain duration from Arcana and do not return Focus.' },
  { id: 'christian:witness-fire', hero: 'christian', name: 'Witness Fire', level: 20, marks: 0, cost: 32, cooldown: 8, shape: 'lattice', color: '#ffcd67', size: 4,
    description: 'Sweep a wider arc that staggers and ignites enemies, then take shelter behind a small shield.' },
  { id: 'natalie:lantern-thread', hero: 'natalie', name: 'Lantern Thread', level: 5, marks: 1, cost: 12, cooldown: .65, shape: 'needle', color: '#71dff5', size: 1.6,
    description: 'Send out a precise low-damage thread that reveals its target for 5 seconds. Follow up on the mark to sever a binding.' },
  { id: 'natalie:shearing-thread', hero: 'natalie', name: 'Shearing Thread', level: 9, marks: 2, cost: 20, cooldown: .95, shape: 'needle', color: '#b3c8ff', size: 2,
    description: 'Fire a needle that pierces twice and severs revealed bindings. It has no charged homing shot.' },
  { id: 'natalie:radiant-peel', hero: 'natalie', name: 'Radiant Peel', level: 14, marks: 2, cost: 32, cooldown: 4, shape: 'wave', color: '#81afff', size: 4,
    description: 'Push visible enemies away in a short ring. Use the opening to move, reload or protect an ally.' },
  { id: 'natalie:binding-lattice', hero: 'natalie', name: 'Binding Lattice', level: 20, marks: 0, cost: 36, cooldown: 7, shape: 'lattice', color: '#d3cbff', size: 4,
    description: 'Mark and briefly slow enemies near the aim point. Already revealed bindings take extra damage.' },
  { id: 'edmund:copper-stitch', hero: 'edmund', name: 'Copper Stitch', level: 5, marks: 1, cost: 16, cooldown: 5, shape: 'rivets', color: '#e19a59', size: 2.4,
    description: 'Aim at a nearby damaged barricade to repair one segment and ward its next breach hit for up to 3 seconds.' },
  { id: 'edmund:rivet-pulse', hero: 'edmund', name: 'Rivet Pulse', level: 9, marks: 2, cost: 18, cooldown: 1.65, shape: 'wave', color: '#f2bd75', size: 3.35,
    description: 'Stagger and push back enemies in a close cone of mechanical sparks.' },
  { id: 'edmund:copper-screen', hero: 'edmund', name: 'Copper Screen', level: 14, marks: 2, cost: 24, cooldown: 4.5, shape: 'ward', color: '#b0e7d6', size: 3,
    description: 'Send a short-range screen forward to catch incoming projectiles. A direct hit staggers enemies but deals little damage.' },
  { id: 'edmund:forge-lock', hero: 'edmund', name: 'Forge Lock', level: 20, marks: 0, cost: 32, cooldown: 8, shape: 'lattice', color: '#ffdf95', size: 4.2,
    description: 'Aim at a nearby damaged barricade to repair two segments, ward up to two hits for 4 seconds and stagger enemies nearby.' },
];

const variants = new Map(MASTERY_SPELLS.map(spell => [spell.id, spell]));
export const masterySpell = (id: string) => variants.get(id);

const NATIVE_PRICES: Record<HeroId, readonly [number, number]> = {
  christian: [12, 0], wayward: [15, 0], natalie: [15, 30], edmund: [10, 0],
  bard: [10, 20], aseel: [14, 25], kayfa: [3, 20], stone: [12, 20], amara: [15, 0], walter: [15, 0],
};

export function nativeSpellPrice(hero: HeroId, slot: 'primary' | 'alternate') {
  return NATIVE_PRICES[hero][slot === 'primary' ? 0 : 1];
}

export const THREAD_CHARGE_COST = 30;
export const THREAD_CHARGE_TIME = .6;

export function arcanaSpellPoints(arcana: number) { return Number.isFinite(arcana) ? Math.max(0, Math.min(10, Math.floor(arcana))) : 0; }
export function arcanaSpellCost(cost: number, arcana: number) { return Math.round(cost * (100 - arcanaSpellPoints(arcana))) / 100; }
export function arcanaSpellDuration(seconds: number, arcana: number) { return seconds * (1 + .02 * arcanaSpellPoints(arcana)); }
