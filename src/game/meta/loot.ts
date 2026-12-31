// Persistent loot (§12): gear slots, rarity tiers, affixes, unique Legendaries, item level, drops, sell value,
// and the Forge (Kayfa's Lamp Vault: upgrade / salvage / reroll). Pure and seeded so tests and the bot are stable.
import { Rng } from '../../engine/math';
import type { HeroId } from '../data/heroes';
import { NO_MODS, type Mods, type ModKey, MOD_LABEL } from './mods';

export type Slot = 'attunement' | 'head' | 'body' | 'hands' | 'feet' | 'relic';
export const EQUIP_SLOTS = ['attunement', 'head', 'body', 'hands', 'feet', 'relic1', 'relic2'] as const;
export type EquipSlot = typeof EQUIP_SLOTS[number];
export const slotOf = (s: EquipSlot): Slot => (s === 'relic1' || s === 'relic2' ? 'relic' : s);
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export const RARITIES: Record<Rarity, { name: string; color: string; affixes: [number, number]; weight: number; sell: [number, number]; minRank: number }> = {
  common: { name: 'Worn', color: '#e8e2d4', affixes: [0, 1], weight: 60, sell: [5, 15], minRank: 1 },
  uncommon: { name: 'Pilgrim', color: '#6fcf6a', affixes: [1, 2], weight: 25, sell: [20, 50], minRank: 1 },
  rare: { name: 'Warden', color: '#5aa2ff', affixes: [2, 3], weight: 11, sell: [80, 200], minRank: 1 },
  epic: { name: 'Archive', color: '#b46cff', affixes: [3, 4], weight: 3.5, sell: [300, 800], minRank: 1 },
  legendary: { name: 'Relic of the Merged Realm', color: '#ff9a2a', affixes: [4, 4], weight: 0.45, sell: [1500, 2500], minRank: 1 },
  mythic: { name: 'Storm-Born', color: '#ff3a3a', affixes: [5, 5], weight: 0.05, sell: [0, 0], minRank: 40 },
};
export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
/** base names per slot (flavour from §12.2) */
const BASES: Record<Slot, string[]> = {
  attunement: ['Hilt-Wrap', 'Guard-Ring', 'Lothen Crystal', 'Pommel-Stone'],
  head: ['Warden Hood', 'Pilgrim Cowl', 'Archivist Cap', 'Courier Mask'],
  body: ['Warden Leathers', 'Pilgrim Cloak', 'Patched Coat of Three Fabrics', 'Copyist Robe'],
  hands: ['Laborer Gloves', 'Binding Wraps', 'Ink-Stained Gloves', 'Brass Knuckle-Guards'],
  feet: ['Road Boots', 'Stack-Climber Shoes', 'Warden Greaves', 'Pilgrim Sandals'],
  relic: ['Pilgrim Token', 'Carved Name-Stone', 'Fellowship Clock', 'Catalogue Slip Charm'],
};
const SIG: Record<HeroId, string> = { christian: 'Sword of Isaiah', wayward: "Father's Sword", natalie: 'Blue Light', edmund: "Edmund's Maul", bard: "Bard-prophet's Sword", aseel: 'Silver Orb', kayfa: 'Hand Lamp', stone: 'Blue Lamp', amara: 'Black Shard', walter: 'Stone Dagger' };
export interface AffixDef { id: ModKey; slots: Slot[] | 'any'; base: number; perIlvl: number; round?: boolean }
/** affix pool (§12.3 examples). Values scale with item level and Forge upgrades */
export const AFFIXES: AffixDef[] = [
  { id: 'dmgMul', slots: ['attunement', 'hands', 'relic'], base: 0.03, perIlvl: 0.0015 },
  { id: 'meleeDmg', slots: ['attunement', 'hands'], base: 0.04, perIlvl: 0.002 },
  { id: 'gunDmg', slots: ['hands', 'relic'], base: 0.04, perIlvl: 0.002 },
  { id: 'magicDmg', slots: ['attunement', 'head', 'relic'], base: 0.04, perIlvl: 0.002 },
  { id: 'orcDmg', slots: 'any', base: 0.05, perIlvl: 0.0025 },
  { id: 'servantDmg', slots: 'any', base: 0.05, perIlvl: 0.0025 },
  { id: 'hpMul', slots: ['head', 'body', 'feet'], base: 0.04, perIlvl: 0.002 },
  { id: 'parryMs', slots: ['hands', 'attunement'], base: 6, perIlvl: 0.3, round: true },
  { id: 'valorFinisher', slots: 'any', base: 10, perIlvl: 1, round: true },
  { id: 'valorMul', slots: ['relic', 'head'], base: 0.03, perIlvl: 0.0015 },
  { id: 'resGain', slots: ['attunement', 'relic', 'body'], base: 0.05, perIlvl: 0.002 },
  { id: 'staminaMul', slots: ['body', 'feet'], base: 0.05, perIlvl: 0.002 },
];
/** unique Legendaries (§12.3). Effects resolve in the Sim via mods.uniques */
export const UNIQUES: { id: string; name: string; slot: Slot; text: string; implemented: boolean }[] = [
  { id: 'half_moon', name: 'The Half-Moon Palm-Cut', slot: 'relic', text: 'A perfect dodge next to a companion grants both of you 3 s of invulnerability.', implemented: true },
  { id: 'charcoal', name: 'Charcoal Under the Nail', slot: 'hands', text: 'Every 10th hit writes a "line": +15% damage for 5 s.', implemented: true },
  { id: 'caiaphas', name: "Caiaphas's Strip of Names", slot: 'relic', text: 'Heavy elites arrive in sequence, never together.', implemented: true },
];
export interface Affix { id: ModKey; v: number }
export interface Item { uid: string; name: string; slot: Slot; rarity: Rarity; ilvl: number; affixes: Affix[]; unique?: string; level: number; rerolls: number; locked?: number; hero?: HeroId; owner?: HeroId; campaign?: { mission: number; reward: string; essential: boolean }; weapon?: import('./carried-weapons').CarriedWeapon;
  /** Repair only the displayable copy. Keep the source record in profile exports. */
  recovery?: { fields: string; original: string };
}
export const itemLevel = (round: number, difficulty = 'warden') => 5 + 2 * round + ({ pilgrim: 0, warden: 2, vigil: 5, legend: 10 } as Record<string, number>)[difficulty];
export function rollRarity(rng: Rng, rank: number, min: Rarity = 'common'): Rarity {
  const pool = RARITY_ORDER.filter(r => RARITY_ORDER.indexOf(r) >= RARITY_ORDER.indexOf(min) && rank >= RARITIES[r].minRank);
  const tot = pool.reduce((a, r) => a + RARITIES[r].weight, 0); let x = rng.next() * tot;
  for (const r of pool) { x -= RARITIES[r].weight; if (x <= 0) return r; } return pool[pool.length - 1];
}
const affixValue = (d: AffixDef, ilvl: number, q: number) => { const v = (d.base + d.perIlvl * ilvl) * q; return d.round ? Math.max(1, Math.round(v)) : Math.round(v * 1000) / 1000; };
function rollAffix(rng: Rng, slot: Slot, ilvl: number, taken: Set<string>): Affix | null {
  const pool = AFFIXES.filter(a => (a.slots === 'any' || a.slots.includes(slot)) && !taken.has(a.id)); if (!pool.length) return null;
  const d = rng.pick(pool); taken.add(d.id); return { id: d.id, v: affixValue(d, ilvl, rng.range(0.8, 1.2)) };
}
let uidN = 0;
export function rollItem(rng: Rng, ilvl: number, o: { rank?: number; min?: Rarity; exactRarity?: Rarity; hero?: HeroId; slot?: Slot } = {}): Item {
  const rarity = o.exactRarity ?? rollRarity(rng, o.rank ?? 1, o.min); let slot: Slot = o.slot ?? rng.pick(['attunement', 'head', 'body', 'hands', 'feet', 'relic'] as Slot[]);
  let unique: string | undefined; let name: string;
  if (rarity === 'legendary' || rarity === 'mythic') {
    const matching = o.exactRarity && o.slot ? UNIQUES.filter(u => u.slot === o.slot) : UNIQUES;
    if (!matching.length) throw new RangeError('No unique gear exists for this slot');
    const u = rng.pick(matching); unique = u.id; slot = u.slot; name = u.name;
  }
  else { const base = rng.pick(BASES[slot]); name = slot === 'attunement' && o.hero ? `${SIG[o.hero]} ${base}` : base; }
  const [a0, a1] = RARITIES[rarity].affixes; const n = rng.int(a0, a1); const taken = new Set<string>(); const affixes: Affix[] = [];
  for (let i = 0; i < n; i++) { const a = rollAffix(rng, slot, ilvl, taken); if (a) affixes.push(a); }
  return { uid: `i${Date.now().toString(36)}${(uidN++).toString(36)}${rng.nextU32().toString(36)}`, name, slot, rarity, ilvl, affixes, unique, level: 0, rerolls: 0, hero: slot === 'attunement' ? o.hero : undefined };
}
/** drop rules (§12.3): elites 25% gear, bosses guaranteed Rare+, a round-clear chest every 5 rounds */
export const ELITE_DROP = 0.25;
export function dropFor(rng: Rng, kind: 'elite' | 'boss' | 'chest', ilvl: number, rank: number, hero: HeroId): Item | null {
  if (kind === 'elite' && !rng.chance(ELITE_DROP)) return null;
  return rollItem(rng, ilvl, { rank, hero, min: kind === 'boss' ? 'rare' : kind === 'chest' ? 'uncommon' : 'common' });
}
const FORGE_BREAKPOINTS = [3, 6, 10] as const;
/** Old intermediate levels retain their existing power and progress toward the next breakpoint. */
export const upgradeMul = (lvl: number) => (100 + 4 * lvl + (lvl >= 3 ? 13 : 0) + (lvl >= 6 ? 13 : 0) + (lvl >= 10 ? 14 : 0)) / 100;
export function nextGearUpgrade(item: Pick<Item, 'level' | 'weapon' | 'affixes' | 'campaign'>, maxLevel: number) {
  return item.weapon || item.campaign || !item.affixes.some(affix => affix.v !== 0) ? undefined : FORGE_BREAKPOINTS.find(level => level > item.level && level <= maxLevel);
}
/** Mods from a set of equipped items */
export function itemMods(items: Item[]): Mods {
  const m = NO_MODS();
  for (const it of items) { const k = upgradeMul(it.level); for (const a of it.affixes) (m[a.id] as number) += a.v * k; if (it.unique) m.uniques.push(it.unique); }
  return m;
}
export const affixText = (a: Affix, lvl = 0) => MOD_LABEL[a.id](a.v * upgradeMul(lvl));
/** base Silver value; NPC buy = price, NPC sell = 25–35% (§13.4) */
export function baseValue(it: Item): number { const [a, b] = RARITIES[it.rarity].sell; return Math.round(((a + b) / 2) * 4 * (1 + it.ilvl / 60) * upgradeMul(it.level)); }
export const salvageYield = (it: Item, rng: Rng) => ({ dust: Math.round((RARITY_ORDER.indexOf(it.rarity) + 1) * 6 * (1 + it.ilvl / 40)), glass: RARITY_ORDER.indexOf(it.rarity) >= 3 || rng.chance(0.08 * (RARITY_ORDER.indexOf(it.rarity) + 1)) ? 1 : 0 });
/** Forge upgrade cost: Silver × (1.35^level × base) + Battle-Dust. Failure is impossible */
export const upgradeCost = (it: Item, target = it.level + 1) => ({
  silver: Math.round(Math.pow(1.35, it.level) * (40 + 30 * RARITY_ORDER.indexOf(it.rarity)) * (1 + it.ilvl / 50) * (1 + .22 * Math.max(0, target - it.level - 1))),
  dust: 4 + 3 * it.level + Math.max(0, target - it.level - 1),
});
/** reroll one affix: Silver + Storm Glass, cost doubles per reroll; one affix stays locked per item */
export const rerollCost = (it: Item) => ({ silver: 150 * Math.pow(2, it.rerolls), glass: 1 });
export function rerollAffix(rng: Rng, it: Item, idx: number): boolean {
  if (it.locked !== undefined && it.locked !== idx) return false; if (!it.affixes[idx]) return false;
  const taken = new Set(it.affixes.map(a => a.id as string)); taken.delete(it.affixes[idx].id); taken.add(it.affixes[idx].id);
  const a = rollAffix(rng, it.slot, it.ilvl, taken); if (!a) return false; it.affixes[idx] = a; it.locked = idx; it.rerolls++; return true;
}
