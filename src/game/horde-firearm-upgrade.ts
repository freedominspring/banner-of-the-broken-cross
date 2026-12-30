import { FIREARM_TEMPER_LIMIT, firearmTierMul, isFirearm } from './data/weapons';
import { weaponHandling } from './gun-tuning';
import type { Sim } from './sim';
import type { GunState, Player, Spoil } from './types';

export const FIREARM_STATION_NAME = 'The Powderwright’s Bench';
export const FIREARM_STATION_ID = 'powderwright-bench';
export const FIREARM_STATION_REF = 'firearm-temper';
export const FIREARM_STATION_COSTS = [4000, 7500, 12000, 18000] as const;
const tierNames = ['0', 'I', 'II', 'III', 'IV'] as const;

export type FirearmUpgradeQuote = {
  cost: number; description: string;
} & ({ reason: string; complete?: true; weapon?: never; tier?: never }
  | { weapon: Spoil & { gun: GunState }; tier: number; reason?: never; complete?: never });

export function firearmUpgradeQuote(player: Player): FirearmUpgradeQuote {
  const selected = player.mode === 'gun' || player.aiming && player.lastRanged === 'gun' ? player.spoils[player.gunSlot] : undefined;
  const overview = `Four firearm tiers · ${FIREARM_STATION_COSTS.join(' / ')} Run Valor`;
  if (!selected?.gun || !selected.inventoryUid || !isFirearm(selected.def.id) || (selected.durability ?? 100) <= 0) {
    return { cost: FIREARM_STATION_COSTS[0], description: overview, reason: 'Hold a working firearm first' };
  }
  const tier = selected.tier;
  if (tier === FIREARM_TEMPER_LIMIT) return { cost: 0, description: `${selected.def.name} · Tier IV · ×4.8 base damage`, reason: 'This firearm is fully upgraded', complete: true };
  const cost = FIREARM_STATION_COSTS[tier];
  if (cost === undefined) return { cost: 0, description: overview, reason: 'This firearm’s current tier is invalid' };
  const service = selected.def.gun?.heat ? 'Full vent' : 'Magazine and standard reserve refilled';
  return { cost, weapon: selected as Spoil & { gun: GunState }, tier,
    description: `${selected.def.name} · Tier ${tierNames[tier + 1]} · damage ×${firearmTierMul(tier)} → ×${firearmTierMul(tier + 1)} · ${service}` };
}

/** One service refill per purchased tier. Preserve excess ammunition already
 * earned through the ordinary Font or other upgrades. */
export function applyFirearmUpgrade(sim: Sim, buyer: Player, quote: Extract<FirearmUpgradeQuote, { weapon: Spoil }>) {
  const { weapon, tier } = quote, { gun } = weapon, stats = weapon.def.gun!;
  const options = sim.companions.find(c => c.nativeCaster === buyer)?.combatOptions ?? sim.opts;
  const handling = weaponHandling(weapon.def, buyer.hero, options.rank, options.persistentBonus.gunnery);
  weapon.tier = gun.tier = tier + 1;
  if (!stats.heat) {
    gun.mag = stats.mag;
    gun.reserve = Math.max(gun.reserve, Math.round(stats.reserve * handling.reserveMul));
  }
  Object.assign(gun, { heat: 0, overheat: 0, reloadT: 0, reloadDur: 0, reloadEmpty: false, magIn: true,
    activeTried: false, bloom: 0, dmgBuff: 1, burstLeft: 0 });
  delete gun.fireBufferedUntil;
}
