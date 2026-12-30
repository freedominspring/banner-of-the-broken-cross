// Turns a profile into a run: equipped gear + skill nodes + Wardens' Arts → Mods, flags and Sim options.
import { STARTER_IDS, type HeroId } from '../data/heroes';
import { companionSlots, type CompanionSpec } from '../companions';
import { sanitizeOmens } from './omens';
import { itemMods, type Item } from './loot';
import { NO_MODS, type Mods, type ModKey } from './mods';
import { nodeById, ARTS } from './skills';
import type { Profile } from './save';
import { combatLoadoutFor } from './combat-loadout';
import { equipmentFor, inventoryItems, type InventoryContext } from './mode-inventory';
export function equippedItems(p: Profile, h: HeroId, context: InventoryContext = { mode: 'archive' }): Item[] { const eq = equipmentFor(p, h, context.mode), gear = inventoryItems(p, h, context); return [...new Set(Object.values(eq))].map(uid => gear.find(i => i.uid === uid)).filter((x): x is Item => !!x && (!x.owner || x.owner === h) && (!x.hero || x.hero === h)); }
export function runMods(p: Profile, h: HeroId, context: InventoryContext = { mode: 'archive' }): { mods: Mods; flags: string[] } {
  const m = itemMods(equippedItems(p, h, context)); const flags: string[] = [];
  const add = (mods?: Partial<Record<ModKey, number>>) => { for (const [k, v] of Object.entries(mods ?? {})) (m[k as ModKey] as number) += v!; };
  for (const id of p.heroes[h].nodes) { const n = nodeById(id); if (!n) continue; add(n.mods); if ('flag' in n && n.flag) flags.push(n.flag); }
  for (const id of p.arts) add(ARTS.find(a => a.id === id)?.mods);
  return { mods: m, flags };
}
/** §7: the companions this profile brings when playing `h` (slots by Rank; their Mastery is their level; their own gear's HP and damage) */
export function companionSpecs(p: Profile, h: HeroId, context: InventoryContext = { mode: 'archive' }): CompanionSpec[] {
  const open = companionSlots(p.rank); const have = (x: HeroId) => STARTER_IDS.includes(x) || p.recruits.includes(x);
  return (p.companions ?? []).filter((x, i, a) => x !== h && have(x) && a.indexOf(x) === i).slice(0, open).map(x => {
    const { mods } = runMods(p, x, context), progress = p.heroes[x];
    return { hero: x, level: progress.level, arcana: progress.attributes.magic, hpMul: mods.hpMul, dmgMul: mods.dmgMul };
  });
}
export function simOptionsFor(p: Profile, h: HeroId, context?: InventoryContext) { const at: InventoryContext = context ?? { mode: p.inventory?.session ? 'campaign' : p.inventory?.horde[h]?.started ? 'horde' : 'archive' }; const { mods, flags } = runMods(p, h, at); return { rank: p.rank, heroLevel: p.heroes[h].level, healingXp: p.heroes[h].healingXp, heroAttributes: { ...p.heroes[h].attributes }, combatLoadout: combatLoadoutFor(p, h), skills: flags, persistentBonus: mods, companions: at.mode === 'campaign' ? [] : companionSpecs(p, h, at), duoStrikes: companionSlots(p.rank) >= 2, omens: at.mode === 'campaign' ? [] : sanitizeOmens(p.omens, p.rank), secretsDone: [...(p.secrets ?? [])] }; }
export { NO_MODS };
