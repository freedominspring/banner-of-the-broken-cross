import type { AttackDef } from './data/heroes';

export const COMBAT_BUFFER_SECONDS = 0.15;
export const SPRINT_TO_FIRE_SECONDS = 0.075;

export interface AttackPhases { s: number; a: number; r: number }

export function meleePhases(attack: AttackDef, agility: number, baseRate = 1): AttackPhases {
  const points = Math.max(0, Math.min(6, agility));
  const startupRate = 1 + points * (attack.kind === 'light' ? 0.02 : 0.01);
  const recoveryRate = 1 + points * 0.04;
  return { s: attack.startup / (baseRate * startupRate), a: attack.active / baseRate, r: attack.recovery / (baseRate * recoveryRate) };
}

export function meleeImpactSeconds(attack: AttackDef) {
  return Math.min(attack.hitstop, attack.kind === 'light' ? 0.04 : 0.08);
}

/** A successful hit allows a cancel as soon as active frames end. A whiff commits to more recovery. */
export function meleeDefenseReady(elapsed: number, phases: AttackPhases, landed: boolean) {
  return elapsed >= phases.s + phases.a + (landed ? 0 : phases.r * 0.5);
}

export function meleeDurationMs(attack: AttackDef, agility: number) {
  const { s, a, r } = meleePhases(attack, agility);
  return Math.round((s + a + r) * 1000);
}
