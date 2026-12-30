import type { Profile } from './save';

export type HordeFirearmsRule = 'enabled' | 'disabled';

/** Older saves with a recorded match keep Standard rules. Prepared Archive
 * carry and Campaign progress do not count as a Horde entry. */
export function hordeFirearmRule(profile: Profile): HordeFirearmsRule | undefined {
  const choice = profile.hordeFirearms;
  if (choice === 'enabled' || choice === 'disabled') return choice;
  const { runs, extractions, bestRound, kills } = profile.stats;
  if (runs > 0 || extractions > 0 || bestRound > 0 || kills > 0
    || Object.values(profile.inventory.horde).some(carry => carry?.started)
    || Object.values(profile.inventory.receipts).some(receipt => receipt.banked)) return 'enabled';
}
