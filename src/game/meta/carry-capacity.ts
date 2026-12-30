import { MAX_RANK } from './progression';
import type { Profile } from './save';

export const BASE_CARRY_CAPACITY = 1000;
const SLOTS_PER_RANK = 10;
const SLOTS_PER_PURCHASE = 100;
const EXPANSION_COSTS = [200, 400, 800, 1400, 2400] as const;

export function sanitizeCarryCapacityTiers(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(EXPANSION_COSTS.length, Math.floor(value))) : 0;
}

export function carryCapacity(profile: Pick<Profile, 'rank' | 'carryCapacityTiers'>): number {
  const rank = Number.isFinite(profile.rank) ? Math.max(1, Math.min(MAX_RANK, Math.floor(profile.rank))) : 1;
  return BASE_CARRY_CAPACITY + (rank - 1) * SLOTS_PER_RANK + sanitizeCarryCapacityTiers(profile.carryCapacityTiers) * SLOTS_PER_PURCHASE;
}

export function carryCapacityUpgrade(profile: Pick<Profile, 'carryCapacityTiers'>) {
  const cost: number | undefined = EXPANSION_COSTS[sanitizeCarryCapacityTiers(profile.carryCapacityTiers)];
  return cost === undefined ? undefined : { slots: SLOTS_PER_PURCHASE, cost };
}

export function buyCarryCapacity(profile: Profile, persist?: (profile: Profile) => void): boolean {
  const offer = carryCapacityUpgrade(profile);
  if (!offer || !Number.isFinite(profile.silver) || profile.silver < offer.cost) return false;
  const { carryCapacityTiers, silver, updated } = profile;
  profile.carryCapacityTiers = sanitizeCarryCapacityTiers(carryCapacityTiers) + 1;
  profile.silver -= offer.cost;
  try {
    persist?.(profile);
    return true;
  } catch {
    Object.assign(profile, { carryCapacityTiers, silver, updated });
    return false;
  }
}
