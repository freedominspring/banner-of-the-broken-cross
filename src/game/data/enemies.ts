import { bruteWeight } from './rounds';
// §8.2 enemy roster (M1 slice). v0.7: two parallel Library factions, the Orc warbands and the Soul's Servants,
// who answer the Ship-wrecked Soul [B1 ch32] (§8.1, §8.3, §26.11).
export type EnemyId = 'orc_grunt' | 'orc_spearman' | 'orc_shieldbearer' | 'orc_archer' | 'cultist_invoker' | 'masked_servant' | 'gray_hound' | 'borrowed_courier' | 'masked_eight'
  | 'hooded_servant' | 'hook_blade' | 'shadow_binder' | 'bead_thrower' | 'orc_brute';
export type EnemyFaction = 'orc' | 'servant';
export type Role = 'melee' | 'ranged' | 'caster' | 'flanker' | 'runner' | 'sapper' | 'boss';
export interface EnemyDef {
  /** §8.3 Library faction split. Cultists march with the Soul's Servants (both answer the Ship-wrecked Soul) */
  faction?: EnemyFaction;
  id: EnemyId; name: string; role: Role; hp: number; dmg: number; speed: number; radius: number;
  weight: number;            // knockback resistance class 0..3
  reach: number; windup: number; strikeTime: number; recover: number; // melee timings (s)
  unblockable?: boolean; frontalBlock?: boolean; armor: number; valor: number;
  color: [number, number, number]; accent: [number, number, number]; height: number;
  minRound: number; bodyless?: boolean; // servants burst into smoke, not blood (§4.5)
  range?: number; projSpeed?: number; projKind?: 'arrow' | 'sphere' | 'knife' | 'chain' | 'bead';
  guardBreak?: boolean; elite?: boolean; /** hide or wings: burns from within; triggers Natalie's self-burn */ hide?: boolean;
}
export const ENEMIES: Record<EnemyId, EnemyDef> = {
  orc_grunt: { id: 'orc_grunt', faction: 'orc', name: 'Orc Grunt', role: 'melee', hp: 40, dmg: 8, speed: 3.4, radius: 0.45, weight: 1, reach: 1.7, windup: 0.42, strikeTime: 0.12, recover: 0.6, armor: 0, valor: 60, color: [0.42, 0.48, 0.22], accent: [0.55, 0.3, 0.15], height: 2.1, minRound: 1 },
  orc_spearman: { id: 'orc_spearman', faction: 'orc', name: 'Orc Spearman', role: 'melee', hp: 55, dmg: 12, speed: 3.2, radius: 0.45, weight: 1, reach: 2.6, windup: 0.5, strikeTime: 0.14, recover: 0.7, armor: 5, valor: 70, color: [0.38, 0.42, 0.2], accent: [0.6, 0.6, 0.62], height: 2.2, minRound: 2 },
  orc_shieldbearer: { id: 'orc_shieldbearer', faction: 'orc', name: 'Orc Shieldbearer', role: 'melee', hp: 70, dmg: 8, speed: 2.8, radius: 0.55, weight: 2, reach: 1.7, windup: 0.5, strikeTime: 0.12, recover: 0.7, frontalBlock: true, armor: 15, valor: 90, color: [0.35, 0.4, 0.18], accent: [0.5, 0.35, 0.2], height: 2.2, minRound: 4 },
  orc_archer: { id: 'orc_archer', faction: 'orc', name: 'Orc Archer', role: 'ranged', hp: 35, dmg: 10, speed: 3.0, radius: 0.45, weight: 1, reach: 1.5, windup: 0.8, strikeTime: 0.1, recover: 1.2, armor: 0, valor: 70, color: [0.45, 0.45, 0.25], accent: [0.15, 0.12, 0.1], height: 2.1, minRound: 4, range: 18, projSpeed: 22, projKind: 'arrow' },
  cultist_invoker: { id: 'cultist_invoker', faction: 'servant', name: 'Cultist Invoker', role: 'caster', hp: 45, dmg: 15, speed: 2.9, radius: 0.45, weight: 1, reach: 1.5, windup: 0.9, strikeTime: 0.1, recover: 1.5, armor: 0, valor: 90, color: [0.6, 0.08, 0.08], accent: [0.15, 0.02, 0.02], height: 2.0, minRound: 5, range: 15, projSpeed: 11, projKind: 'sphere' },
  masked_servant: { id: 'masked_servant', faction: 'servant', name: 'Masked Servant', role: 'flanker', hp: 60, dmg: 20, speed: 4.6, radius: 0.45, weight: 1, reach: 1.8, windup: 0.45, strikeTime: 0.1, recover: 0.8, armor: 5, valor: 110, color: [0.08, 0.08, 0.1], accent: [0.72, 0.52, 0.2], height: 2.2, minRound: 7, bodyless: true },
  gray_hound: { id: 'gray_hound', faction: 'servant', name: 'Gray Hound', role: 'runner', hp: 30, dmg: 10, speed: 7.2, radius: 0.4, weight: 0, reach: 1.5, windup: 0.32, strikeTime: 0.1, recover: 0.55, armor: 0, valor: 50, color: [0.45, 0.46, 0.5], accent: [0.7, 0.15, 0.15], height: 1.2, minRound: 7, bodyless: true, hide: true },
  borrowed_courier: { id: 'borrowed_courier', faction: 'servant', name: 'Borrowed Courier', role: 'sapper', hp: 70, dmg: 30, speed: 2.6, radius: 0.45, weight: 1, reach: 2.2, windup: 1.0, strikeTime: 0.1, recover: 0.5, unblockable: true, armor: 0, valor: 100, color: [0.7, 0.1, 0.1], accent: [0.05, 0.05, 0.05], height: 2.0, minRound: 8, bodyless: true },
  // ---- the Soul's Servants, Library faction (§8.2, v0.7 naming) ----
  hooded_servant: { id: 'hooded_servant', faction: 'servant', name: 'Hooded Servant', role: 'melee', hp: 40, dmg: 8, speed: 3.5, radius: 0.45, weight: 1, reach: 1.7, windup: 0.42, strikeTime: 0.12, recover: 0.6, armor: 0, valor: 60, color: [0.1, 0.09, 0.11], accent: [0.5, 0.48, 0.5], height: 2.1, minRound: 1, bodyless: true },
  shadow_binder: { id: 'shadow_binder', faction: 'servant', name: 'Shadow-Chain Binder', role: 'caster', hp: 70, dmg: 6, speed: 3.0, radius: 0.45, weight: 1, reach: 1.5, windup: 0.9, strikeTime: 0.1, recover: 3.0, armor: 0, valor: 100, color: [0.12, 0.1, 0.16], accent: [0.35, 0.2, 0.55], height: 2.1, minRound: 3, bodyless: true, range: 13, projSpeed: 16, projKind: 'chain' },
  bead_thrower: { id: 'bead_thrower', faction: 'servant', name: 'Bead-Thrower', role: 'caster', hp: 50, dmg: 4, speed: 3.2, radius: 0.45, weight: 1, reach: 1.5, windup: 0.7, strikeTime: 0.1, recover: 2.0, armor: 0, valor: 80, color: [0.14, 0.12, 0.1], accent: [0.85, 0.7, 0.3], height: 2.0, minRound: 4, bodyless: true, range: 14, projSpeed: 12, projKind: 'bead' },
  // [INVENTED] not in the §8.2 roster: added with the orc_brute sprite sheet. A slow heavy-hitter of the Orc line: long
  // telegraphs, guard-breaking blows, shrugs off light knockback. Kill it with heavies, parries or a flank.
  orc_brute: { id: 'orc_brute', faction: 'orc', name: 'Orc Brute', role: 'melee', hp: 130, dmg: 20, speed: 2.9, radius: 0.6, weight: 3, reach: 2.3, windup: 0.75, strikeTime: 0.14, recover: 1.0, armor: 6, valor: 200, color: [0.36, 0.42, 0.2], accent: [0.45, 0.25, 0.12], height: 2.9, minRound: 6, guardBreak: true },
  hook_blade: { id: 'hook_blade', faction: 'servant', name: 'Hook-Blade Elite', role: 'melee', hp: 160, dmg: 22, speed: 3.6, radius: 0.5, weight: 2, reach: 2.1, windup: 0.55, strikeTime: 0.12, recover: 0.8, armor: 10, valor: 180, color: [0.08, 0.07, 0.09], accent: [0.7, 0.72, 0.78], height: 2.4, minRound: 6, bodyless: true, guardBreak: true, elite: true },
  masked_eight: { id: 'masked_eight', faction: 'servant', name: 'The Masked Eight', role: 'boss', hp: 400, dmg: 16, speed: 5.0, radius: 0.5, weight: 2, reach: 2.0, windup: 0.5, strikeTime: 0.12, recover: 0.7, armor: 10, valor: 250, color: [0.1, 0.08, 0.1], accent: [0.85, 0.75, 0.6], height: 2.4, minRound: 10, bodyless: true, range: 16, projSpeed: 20, projKind: 'knife' },
};
/** composition by round band §8.3 (weights), per faction. The Library splits each round ~50/50 (§26.11). */
export function compositionFor(r: number, faction?: EnemyFaction): [EnemyId, number][] {
  const orc: [EnemyId, number][] = [['orc_grunt', 10]];
  if (r >= 2) orc.push(['orc_spearman', r >= 4 ? 4 : 2]);
  if (r >= 4) orc.push(['orc_archer', 2], ['orc_shieldbearer', 2]);
  if (r >= 6) orc.push(['orc_brute', bruteWeight(r)]);
  const sv: [EnemyId, number][] = [['hooded_servant', 10]];
  if (r >= 3) sv.push(['shadow_binder', 1.2]);
  if (r >= 4) sv.push(['bead_thrower', 1.2]);
  if (r >= 5) sv.push(['cultist_invoker', 1.5]);
  if (r >= 6) sv.push(['hook_blade', 0.7]);
  if (r >= 7) sv.push(['masked_servant', 1.2], ['gray_hound', 2], ['borrowed_courier', 0.8]);
  return faction === 'orc' ? orc : faction === 'servant' ? sv : [...orc, ...sv];
}
/** which faction leads round r: waves alternate the lead (§8.3). Lead faction gets 55% of the budget. */
export function leadFaction(r: number): EnemyFaction { return r % 2 === 1 ? 'orc' : 'servant'; }
export const FACTION_LEAD_SHARE = 0.55;
/** Masked Eight mask roles §9.2 */
export type MaskId = 'hare' | 'bull' | 'owl' | 'wolf' | 'ram' | 'serpent' | 'raven' | 'boar';
export const MASKS: Record<MaskId, { name: string; speedMul: number; dmgMul: number; guard: boolean; ranged: boolean; tint: [number, number, number] }> = {
  hare: { name: 'Hare', speedMul: 1.5, dmgMul: 0.7, guard: false, ranged: false, tint: [0.9, 0.85, 0.75] },
  bull: { name: 'Bull', speedMul: 0.8, dmgMul: 1.3, guard: true, ranged: false, tint: [0.55, 0.25, 0.15] },
  owl: { name: 'Owl', speedMul: 0.9, dmgMul: 1.0, guard: false, ranged: true, tint: [0.6, 0.5, 0.3] },
  wolf: { name: 'Wolf', speedMul: 1.2, dmgMul: 1.1, guard: false, ranged: false, tint: [0.5, 0.5, 0.55] },
  ram: { name: 'Ram', speedMul: 1.0, dmgMul: 1.2, guard: true, ranged: false, tint: [0.75, 0.7, 0.55] },
  serpent: { name: 'Serpent', speedMul: 1.1, dmgMul: 1.0, guard: false, ranged: true, tint: [0.3, 0.5, 0.3] },
  raven: { name: 'Raven', speedMul: 1.3, dmgMul: 0.9, guard: false, ranged: true, tint: [0.15, 0.15, 0.2] },
  boar: { name: 'Boar', speedMul: 1.0, dmgMul: 1.4, guard: false, ranged: false, tint: [0.45, 0.3, 0.25] },
};

/** faction display names (v0.7 §26.11): the servants answer the Ship-wrecked Soul, not Paimon */
export const FACTIONS = {
  orc: { name: 'the Orc warbands', answers: 'the Dominion' },
  servant: { name: "the Soul's Servants", answers: 'the Ship-wrecked Soul' },
} as const;
