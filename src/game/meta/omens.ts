// §16 Omens (v0.9): run modifiers that stack for reward, Hades "Heat" style. Tier I at Warden Rank 15 (incl. the optional
// Hardcore Pilgrim mode), Tier II at Rank 45. Picked at the Bronze Doors; the reward bonus multiplies run XP and Silver and
// the leaderboard score. Tier II intensities are [INVENTED] (the doc names the tier, not its contents) and [TUNING].
export type OmenId = 'lamp_failing' | 'endless_brethren' | 'forgetting' | 'masks' | 'no_bread' | 'hardcore' | 'all_eight'
  | 'lamp_failing_2' | 'endless_brethren_2' | 'no_bread_2';
export interface OmenDef { id: OmenId; name: string; desc: string; reward: number; tier: 1 | 2; /** a Tier II omen replaces its Tier I form */ base?: OmenId }
export const OMENS: OmenDef[] = [
  { id: 'lamp_failing', name: 'The Lamp Is Failing', desc: 'Your Lamps flicker off for 5 s every minute', reward: 0.10, tier: 1 },
  { id: 'endless_brethren', name: 'Endless Brethren', desc: '+25% Orcs each round', reward: 0.15, tier: 1 },
  { id: 'forgetting', name: 'The Forgetting', desc: 'No map: the forgetting charm', reward: 0.10, tier: 1 },
  { id: 'masks', name: 'Masks in the Stacks', desc: 'Masked Servants appear from round 1', reward: 0.15, tier: 1 },
  { id: 'no_bread', name: 'No Bread Shared', desc: 'Healing drops −50%', reward: 0.20, tier: 1 },
  { id: 'all_eight', name: 'The Eight Unbound', desc: 'From Wave 20, all masks can hunt at once with their full health and reinforcement host.', reward: 0.15, tier: 1 },
  { id: 'hardcore', name: 'Hardcore Pilgrim', desc: 'Optional mode: the Pack is lost if you fall (extract to keep it)', reward: 0.35, tier: 1 },
  { id: 'lamp_failing_2', name: 'The Lamp Has Failed', desc: 'Your Lamps go dark for 10 s every minute. Learn the aisles by heart', reward: 0.20, tier: 2, base: 'lamp_failing' },
  { id: 'endless_brethren_2', name: 'More and More Arriving', desc: '+50% Orcs each round. Their numbers are endless', reward: 0.25, tier: 2, base: 'endless_brethren' },
  { id: 'no_bread_2', name: 'Not a Crumb Shared', desc: 'Healing drops −75%. Hunger walks with you', reward: 0.30, tier: 2, base: 'no_bread' },
];
export const omenTiers = (rank: number) => (rank >= 45 ? 2 : rank >= 15 ? 1 : 0);
/** keep only known omens the rank allows; a Tier II omen drops its Tier I form */
export function sanitizeOmens(ids: unknown, rank: number): OmenId[] {
  const t = omenTiers(rank); if (!Array.isArray(ids)) return [];
  const ok = OMENS.filter(o => o.tier <= t && ids.includes(o.id)); const bases = new Set(ok.map(o => o.base).filter(Boolean));
  return ok.filter(o => !bases.has(o.id)).map(o => o.id);
}
/** reward multiplier: 1 + Σ bonuses (stacking additively) */
export const omenMul = (ids: readonly string[]) => 1 + OMENS.filter(o => ids.includes(o.id)).reduce((s, o) => s + o.reward, 0);
export const has = (ids: readonly string[], base: 'lamp_failing' | 'endless_brethren' | 'no_bread') => ids.includes(base) || ids.includes(`${base}_2`);
/** effect sizes the sim reads */
export function omenEffects(ids: readonly string[]) {
  return {
    lampOffSecs: ids.includes('lamp_failing_2') ? 10 : ids.includes('lamp_failing') ? 5 : 0,
    orcMul: ids.includes('endless_brethren_2') ? 1.5 : ids.includes('endless_brethren') ? 1.25 : 1,
    healMul: ids.includes('no_bread_2') ? 0.25 : ids.includes('no_bread') ? 0.5 : 1,
    noMap: ids.includes('forgetting'), masks: ids.includes('masks'), hardcore: ids.includes('hardcore'),
  };
}
