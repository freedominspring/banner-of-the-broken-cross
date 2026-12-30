import type { MaskId } from './data/enemies';
import { totalEnemies } from './data/rounds';

export const MASK_RETURN_PAIRS: readonly { masks: readonly [MaskId, MaskId]; advice: string }[] = [
  { masks: ['bull', 'owl'], advice: 'Break the Bull’s guard and close on the Owl.' },
  { masks: ['hare', 'serpent'], advice: 'Use cover against the Serpent. Interrupt a charging Hare.' },
  { masks: ['ram', 'raven'], advice: 'Break the Ram’s guard, then punish the Raven from cover.' },
  { masks: ['wolf', 'boar'], advice: 'Parry or interrupt a windup to expose the mask.' },
];

export const MASK_RETURN_HEALTH_SCALE = .5;
export const MASK_OPEN_DAMAGE_SCALE = 1.3;
export const maskReinforcements = (round: number) => Math.min(42, Math.floor(totalEnemies(round) * .14));
export const maskThreatBudget = (companions: number) => companions > 0 ? 6 : 5;
