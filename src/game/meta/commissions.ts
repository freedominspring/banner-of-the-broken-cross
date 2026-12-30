// Archive orders target a gear slot for one character. Existing untargeted orders stay valid.
import { Rng } from '../../engine/math';
import { HERO_IDS, STARTER_IDS, type HeroId } from '../data/heroes';
import { rollItem, UNIQUES, type Item, type Rarity, type Slot } from './loot';
import type { Profile } from './save';

export const COMMISSION_RUNS = 3, COMMISSION_MAX = 2;
export const COMMISSION_FEES = { rare: 450, epic: 4000, legendary: 9000 } as const;
export const COMMISSION_RANK = { rare: 3, epic: 20, legendary: 20 } as const;
export type CommissionRarity = keyof typeof COMMISSION_FEES;
export const extractionCommissionSlots = ['attunement', 'head', 'body', 'hands', 'feet', 'relic'] as const satisfies readonly Slot[];
export const COMMISSION_SLOTS = extractionCommissionSlots;
export interface Commission { id: string; slot: Slot; rarity: Rarity; runsLeft: number; hero?: HeroId }
export interface CommissionActivity { hero: HeroId; rounds: number; contracts?: number }
const isCommissionRarity = (rarity: string): rarity is CommissionRarity => Object.hasOwn(COMMISSION_FEES, rarity);
export const canCommission = (p: Pick<Profile, 'rank'>, rarity: CommissionRarity = 'rare') => p.rank >= COMMISSION_RANK[rarity];
export const commissionSlots = (rarity: Rarity): readonly Slot[] => rarity === 'legendary'
  ? COMMISSION_SLOTS.filter(slot => UNIQUES.some(unique => unique.slot === slot)) : COMMISSION_SLOTS;
const validHero = (p: Profile, hero: HeroId) => STARTER_IDS.includes(hero) || HERO_IDS.includes(hero) && p.recruits.includes(hero);

export function orderCommission(p: Profile, slot: Slot, rarity: Rarity, hero?: HeroId): boolean {
  if (!isCommissionRarity(rarity) || !canCommission(p, rarity) || !commissionSlots(rarity).includes(slot) || hero && !validHero(p, hero)) return false;
  const fee = COMMISSION_FEES[rarity], orders = p.commissions ??= [];
  if (p.silver < fee || orders.length >= COMMISSION_MAX) return false;
  let serial = 0;
  const prefix = `c${p.stats.runs}_${slot}_`;
  while (orders.some(order => order.id === prefix + serial)) serial++;
  orders.push({ id: prefix + serial, slot, rarity, runsLeft: COMMISSION_RUNS, ...(hero ? { hero } : {}) });
  p.silver -= fee;
  return true;
}

/** Advance after two clears or a genuine floor contract during the qualifying run. */
export function tickCommissions(p: Profile, ilvl: number, rng = new Rng(911 + p.stats.runs * 37), run?: CommissionActivity): Item[] {
  const out: Item[] = [], pending: Commission[] = [];
  for (const order of p.commissions ?? []) {
    if (!order || !isCommissionRarity(order.rarity) || !commissionSlots(order.rarity).includes(order.slot)) continue;
    if (!run || (run.rounds < 2 && (run.contracts ?? 0) < 1) || order.hero && run.hero !== order.hero) { pending.push(order); continue; }
    order.runsLeft = Math.max(0, (Number.isFinite(order.runsLeft) ? order.runsLeft : COMMISSION_RUNS) - 1);
    if (order.runsLeft) { pending.push(order); continue; }
    const gear = rollItem(rng, ilvl, { exactRarity: order.rarity, slot: order.slot, hero: order.hero });
    gear.owner = order.hero;
    out.push(gear);
    p.stash.push(gear);
  }
  p.commissions = pending;
  return out;
}

/** The run receipt owns eligibility and duplicate prevention. Delivery is directly to the owner’s Archive. */
export function grantExtractionCommission(p: Profile, hero: HeroId, slot: Slot, milestone: 5 | 10, ilvl: number,
  rng = new Rng(1979 + p.stats.runs * 53 + milestone)): Item {
  const gear = rollItem(rng, ilvl, { exactRarity: milestone === 10 ? 'rare' : 'uncommon', slot, hero });
  gear.owner = hero;
  p.stash.push(gear);
  return gear;
}
