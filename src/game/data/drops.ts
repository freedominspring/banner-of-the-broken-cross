/**
 * Enemy healing-drop balance.
 *
 * Healing drops are deliberately steady on regular enemies and more likely,
 * but not guaranteed, on elites and bosses. Bread improves sustain without
 * allowing stacked modifiers to flood the arena with healing.
 */
export const HEALING_DRAUGHT_DROP = {
  regularChance: 0.07,
  eliteBonus: 0.13,
  breadMultiplier: 1.5,
  maxChance: 0.30,
  value: 25,
} as const;

export function healthDropChance(elite: boolean, bread: boolean, healMultiplier: number): number {
  const enemyChance = HEALING_DRAUGHT_DROP.regularChance + (elite ? HEALING_DRAUGHT_DROP.eliteBonus : 0);
  const breadMultiplier = bread ? HEALING_DRAUGHT_DROP.breadMultiplier : 1;
  return Math.min(HEALING_DRAUGHT_DROP.maxChance, Math.max(0, enemyChance * breadMultiplier * healMultiplier));
}

export function healthDropValue(bread: boolean): number {
  return HEALING_DRAUGHT_DROP.value * (bread ? HEALING_DRAUGHT_DROP.breadMultiplier : 1);
}
