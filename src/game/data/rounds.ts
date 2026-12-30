// §8.3 round scaling formulas [TUNING]. ENDLESS (v0.8): no final round. Every curve keeps rising forever; only the
// number of enemies on the floor at once (perf) and probabilities (≤ 1) are soft-capped.
export const totalEnemies = (r: number) => Math.floor(10 + 5 * r + 0.12 * Math.min(r, 60) * Math.min(r, 60) + 4 * Math.max(0, r - 60));
/** soft cap on the living horde for performance: the round's count keeps growing, they just queue at the thresholds */
export const maxAlive = (r: number) => Math.min(14 + 2 * r, 44);
const earlyHpMult = (r: number) => 0.33 + 0.1 * (r - 1);
const lateHpGrowth = (r: number) => Math.pow(1.1, Math.min(r - 10, 6000)); // bound the exponent to keep a finite double
/** Keep the first ten waves and blend back into the late endless curve.
 * The first two waves after the boss rise by 10% each. */
export function hpMult(r: number) {
  if (r <= 10) return earlyHpMult(r);
  const catchUp = Math.max(0, Math.min(1, (r - 12) / 12));
  const base = earlyHpMult(10);
  return (base + (1.9 - base) * catchUp) * lateHpGrowth(r);
}
/** Preserve the separate authored boss curve at each return of the Eight. */
export const bossHpMult = (r: number) => r <= 10 ? earlyHpMult(r) : 1.9 * lateHpGrowth(r);
/** no ceiling: linear after round 10 (round 50 ≈ ×4.9, round 100 ≈ ×9.4) */
export const dmgMult = (r: number) => (r <= 10 ? 1 + 0.035 * (r - 1) : 1.315 + 0.09 * (r - 10));
/** speed creeps up without end but slowly (log) once past the tuned first ten: round 20 ×1.15, round 50 ×1.35, round 100 ×1.50 */
export const speedMult = (r: number) => 1 + 0.15 * Math.log2(1 + Math.max(0, r - 10) / 10);
export const spawnInterval = (r: number) => Math.max(2.0 - 0.06 * r, 0.35);
/** elite share rises forever toward (never reaching) 3 in 4 */
export const eliteChance = (r: number) => (r <= 10 ? 0.02 * r : 0.2 + 0.55 * (1 - Math.exp(-(r - 10) / 30)));
/** Orc Brute weight in the orc mix: none before round 6, then grows without bound (relative to the grunt's 10) */
export const bruteWeight = (r: number) => (r < 6 ? 0 : r < 10 ? 0.8 : 1.6 + 0.12 * (r - 10));
export const isSpecialRound = (r: number) => r % 5 === 0 && r % 10 !== 0;
/** the Masked Eight return every 10th round, harder each time */
export const isBossRound = (r: number) => r % 10 === 0;
export const BOSS_EVERY = 10;
/** which return of the Eight this is (1 at round 10, 2 at 20, …) and its extra multiplier on top of the round curve */
export const bossTier = (r: number) => Math.floor(r / BOSS_EVERY);
export const bossExtra = (r: number) => (bossTier(r) <= 1 ? 0.6 : 1 + 0.15 * (bossTier(r) - 2));
export const INTERMISSION = 22; // seconds (20-30 per doc)
