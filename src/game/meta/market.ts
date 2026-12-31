// The Copy Hall Exchange (§13.3–13.5): NPC vendors with fixed-tier stock, dynamic category demand, NPC buyback
// capped at 25–35%, a daily soft cap on Common/Uncommon sales, and the Drift-Market: a simulated auction where
// your listings take bids from NPC traders each market tick (one per run completed or 10 minutes of hub time).
import { Rng } from '../../engine/math';
import { rollItem, baseValue, RARITY_ORDER, type Item, type Slot, type Rarity } from './loot';
import { sellRate, isUnlocked } from './progression';
import type { Profile, Listing } from './save';
import { modeInventories } from './mode-inventory';
export const VENDORS: { id: string; name: string; slots: Slot[]; blurb: string }[] = [
  { id: 'quartermaster', name: "The Wardens' Quartermaster", slots: ['head', 'body', 'hands', 'feet'], blurb: 'Armor for the stacks. Fixed prices, no haggling.' },
  { id: 'kayfa', name: "Kayfa's Workshop", slots: ['relic', 'attunement'], blurb: 'Relics, lamps and attunements, tested against the Great Lothen.' },
  { id: 'stalls', name: "The Farmers' Stalls", slots: [], blurb: 'Bread, oil, salt and water for the belt.' },
  { id: 'salome', name: 'Archivist Salome', slots: ['relic'], blurb: 'Rare lore items. Salome does not sell what she cannot catalogue.' },
];
export const BELT_GOODS: { id: string; name: string; silver: number }[] = [
  { id: 'draught', name: 'Healing Bread (Draught)', silver: 60 }, { id: 'water', name: 'Water Pail', silver: 25 }, { id: 'salt', name: 'Salt Line', silver: 45 }, { id: 'ember_flask', name: 'Black Oil (Ember Flask)', silver: 70 },
];
export const DEMAND_MIN = 0.6, DEMAND_MAX = 1.6, GLUT = 0.03, RECOVER = 0.02, DAILY_CAP = 50, LIST_FEE = 0.05, SALE_TAX = 0.10, HUB_TICK_S = 600;
export const demandOf = (p: Profile, slot: string) => p.market.demand[slot] ?? 1;
/** AffixQuality 0.8–1.4 from how many affixes roll near their top */
export const affixQuality = (it: Item) => Math.max(0.8, Math.min(1.4, 0.8 + 0.15 * it.affixes.length + (it.unique ? 0.2 : 0)));
// Storm-Born has no vendor value. Use the highest priced tier as the auction
// baseline, with the actual item's level, quality and current demand.
export const price = (p: Profile, it: Item) => Math.round(baseValue(it.rarity === 'mythic' ? { ...it, rarity: 'legendary' } : it) * affixQuality(it) * demandOf(p, it.slot));
export function auctionQuote(p: Profile, it: Item) {
  const ask = Math.round(price(p, it) * 1.1);
  return { ask, fee: Math.ceil(ask * LIST_FEE), payout: Math.round(ask * (1 - SALE_TAX)) };
}
/** the max vendor rarity per marketplace tier: Tier 1 Common–Rare (Rank 5), Tier 2 Epic (10), Tier 3 Legendary (20) */
export function vendorMaxRarity(rank: number): Rarity { return rank >= 20 ? 'legendary' : rank >= 10 ? 'epic' : 'rare'; }
const today = (now: number) => new Date(now).toISOString().slice(0, 10);
export function sellPrice(p: Profile, it: Item, now = Date.now()): number {
  if (it.rarity === 'mythic' || it.campaign) return 0;
  let v = price(p, it) * sellRate(p.rank);
  if (p.market.day === today(now) && p.market.daySales >= DAILY_CAP && RARITY_ORDER.indexOf(it.rarity) <= 1) v *= 0.5; // daily soft cap
  return Math.max(1, Math.round(v));
}
export function canSell(p: Profile) { return isUnlocked('market_t1', p.rank); }
export function canAuction(p: Profile) { return isUnlocked('market_t2', p.rank); }
/** sell to a vendor: Silver in, demand gluts for that category, the item leaves the stash (and any loadout) */
export function sellItem(p: Profile, uid: string, now = Date.now(), acknowledged = false): number {
  modeInventories(p);
  if (!canSell(p)) return 0; const i = p.stash.findIndex(x => x.uid === uid); if (i < 0) return 0; const it = p.stash[i];
  const v = sellPrice(p, it, now);
  if (!v || !Number.isSafeInteger(p.silver + v)) return 0;
  p.stash.splice(i, 1); unequip(p, uid); p.silver += v;
  p.market.demand[it.slot] = Math.max(DEMAND_MIN, demandOf(p, it.slot) - GLUT);
  const d = today(now); if (p.market.day !== d) { p.market.day = d; p.market.daySales = 0; } if (RARITY_ORDER.indexOf(it.rarity) <= 1) p.market.daySales++;
  return v;
}
export function unequip(p: Profile, uid: string) { for (const eq of Object.values(p.equipped)) for (const k of Object.keys(eq) as (keyof typeof eq)[]) if (eq[k] === uid) delete eq[k]; }
/** vendor stock refreshes every market tick (deterministic per tick) */
export function vendorStock(p: Profile): Item[] {
  if (p.market.stockTick === p.market.tick && p.market.stock.length) return p.market.stock;
  const rng = new Rng(9001 + p.market.tick * 7919); const max = RARITY_ORDER.indexOf(vendorMaxRarity(p.rank)); const out: Item[] = [];
  for (const v of VENDORS) for (const slot of v.slots) for (let k = 0; k < 2; k++) {
    let it = rollItem(rng, 5 + 2 * Math.min(30, p.rank + 2), { rank: p.rank, slot }); let guard = 0;
    while (RARITY_ORDER.indexOf(it.rarity) > max && guard++ < 20) it = rollItem(rng, 5 + 2 * Math.min(30, p.rank + 2), { rank: p.rank, slot });
    if (RARITY_ORDER.indexOf(it.rarity) <= max) out.push(it);
  }
  p.market.stock = out; p.market.stockTick = p.market.tick; return out;
}
export function buyItem(p: Profile, uid: string, owner?: import('../data/heroes').HeroId): boolean {
  const it = vendorStock(p).find(x => x.uid === uid); if (!it) return false; const c = price(p, it); if (p.silver < c) return false;
  p.silver -= c; p.market.stock = p.market.stock.filter(x => x.uid !== uid); if (owner) it.owner = owner; p.stash.push(it); p.market.demand[it.slot] = Math.min(DEMAND_MAX, demandOf(p, it.slot) + GLUT / 2); return true;
}
/** Drift-Market: list at your ask (5% listing fee, paid now); 10% tax comes off the sale */
export function listItem(p: Profile, uid: string, ask: number, acknowledged = false): boolean {
  modeInventories(p);
  if (!canAuction(p) || !Number.isSafeInteger(ask) || ask <= 0) return false;
  const i = p.stash.findIndex(x => x.uid === uid);
  const fee = Math.ceil(ask * LIST_FEE);
  if (i < 0 || p.silver < fee) return false;
  if (p.stash[i].campaign) return false;
  p.silver -= fee; const [it] = p.stash.splice(i, 1); unequip(p, uid); p.market.listings.push({ item: it, ask, listedTick: p.market.tick, bids: [] }); return true;
}
export function cancelListing(p: Profile, uid: string) { modeInventories(p); const i = p.market.listings.findIndex(l => l.item.uid === uid && l.sold === undefined); if (i < 0) return false; p.stash.push(p.market.listings[i].item); p.market.listings.splice(i, 1); return true; }
/** NPC bid = Price × U(0.7, 1.2) weighted toward 0.9 (mean of two uniforms) */
export function npcBid(rng: Rng, p: Profile, it: Item) { const u = (rng.range(0.7, 1.2) + rng.range(0.7, 1.1)) / 2; return Math.round(price(p, it) * u); }
/** one market tick: demand recovers toward 1.0 by 0.02, listings take 0–2 bids and sell when a bid meets the ask */
export function marketTick(p: Profile, rng = new Rng(77 + p.market.tick * 131)): { sold: Listing[] } {
  modeInventories(p);
  p.market.tick++; const sold: Listing[] = [];
  for (const k of Object.keys(p.market.demand)) { const d = p.market.demand[k]; p.market.demand[k] = d < 1 ? Math.min(1, d + RECOVER) : Math.max(1, d - RECOVER); }
  for (const l of p.market.listings) {
    if (l.sold !== undefined || l.item.campaign) continue; const n = rng.int(0, 2);
    for (let i = 0; i < n; i++) { const b = npcBid(rng, p, l.item); l.bids.push(b); if (b >= l.ask) { l.sold = l.ask; p.silver += Math.round(l.ask * (1 - SALE_TAX)); sold.push(l); break; } }
  }
  p.market.listings = p.market.listings.filter(l => l.sold === undefined || p.market.tick - l.listedTick < 3);
  return { sold };
}
/** hub time also ticks the market (every 10 minutes) */
export function hubTime(p: Profile, seconds: number) { p.market.hubSeconds += seconds; let n = 0; while (p.market.hubSeconds >= HUB_TICK_S) { p.market.hubSeconds -= HUB_TICK_S; marketTick(p); n++; } return n; }
export function buyBelt(p: Profile, id: string, belt: Record<string, number>): boolean { const g = BELT_GOODS.find(x => x.id === id); if (!g || p.silver < g.silver) return false; p.silver -= g.silver; belt[id] = (belt[id] ?? 0) + 1; return true; }
