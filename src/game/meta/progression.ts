// Warden Rank (account level) and Hero Mastery (§14): XP curves, run XP, Silver per run and the unlock table.
import type { HeroId } from '../data/heroes';
import type { Profile } from './save';
export const MAX_RANK = 60, MAX_MASTERY = 30;
export const wardenXpToNext = (rank: number) => 800 + 220 * (rank - 1) + 6 * (rank - 1) ** 2;
export const masteryXpToNext = (lvl: number) => 500 + 180 * (lvl - 1);
export const masteryCap = (_rank?: number) => MAX_MASTERY;
export const masterySkillTiers = [2, 5, 9, 14, 20] as const;
const DIFF_XP: Record<string, number> = { pilgrim: 0.8, warden: 1, vigil: 1.25, legend: 1.6 };
export const hordeRewardMultiplier = (difficulty: string) => DIFF_XP[difficulty] ?? 1;
export const hordeDifficultyGold = (difficulty: string, rounds: number) => {
  const perWave = difficulty === 'legend' ? 24 : difficulty === 'vigil' ? 10 : difficulty === 'warden' ? 4 : 0;
  return perWave * Math.max(0, Math.floor(rounds));
};
export interface RunResult { hero?: HeroId; rounds: number; kills: number; extracted: boolean; difficulty: string; challengeXp?: number }
/** Run XP ≈ Σ over rounds (60 × r) + kills × 4 + challenge XP, × difficulty multiplier (+25% on extraction, §12.5) */
export function runXp(r: RunResult): number {
  const rounds = Math.max(0, Math.floor(r.rounds));
  const xp = 30 * rounds * (rounds + 1) + r.kills * 4 + (r.challengeXp ?? 0);
  return Math.round(xp * hordeRewardMultiplier(r.difficulty) * (r.extracted ? 1.25 : 1));
}
/** Silver per run grows with each completed round (≈ 40 × r^1.3), +25% on extraction (§13.5) */
export const runSilver = (r: RunResult) => Math.round(40 * Math.pow(Math.max(0, r.rounds), 1.3) * hordeRewardMultiplier(r.difficulty) * (r.extracted ? 1.25 : 1));
export type HordeExtractionInput = Pick<RunResult, 'rounds' | 'kills' | 'difficulty' | 'challengeXp'>;
export function previewHordeExtraction(run: HordeExtractionInput) {
  const ordinary: RunResult = { ...run, extracted: false };
  const extracted = { ...ordinary, extracted: true };
  return { xp: runXp(extracted) - runXp(ordinary), silver: runSilver(extracted) - runSilver(ordinary) };
}
export interface Level { level: number; xp: number }
/** add XP to a level track; returns levels gained (respects a cap) */
export function addXp(t: Level, xp: number, toNext: (l: number) => number, cap: number): number {
  let ups = 0; t.xp += xp;
  while (t.level < cap && t.xp >= toNext(t.level)) { t.xp -= toNext(t.level); t.level++; ups++; }
  if (t.level >= cap) t.xp = Math.min(t.xp, toNext(t.level) - 1);
  return ups;
}
/** Both modes advance these same persisted tracks. Attribute training is earned
 * by real mastery levels, never by treating campaign scenes as Horde rounds. */
function catchUpMastery(p: Profile, hero: HeroId, earnedXp: number) {
  const current = p.heroes[hero];
  const rosterLevel = Math.max(...Object.values(p.heroes).map(h => h.level));
  const target = Math.min(10, rosterLevel - 4);
  if (current.level >= target) return 0;
  let remaining = -current.xp;
  for (let level = current.level; level < target; level++) remaining += masteryXpToNext(level);
  return Math.max(0, Math.min(Math.floor(earnedXp / 2), Math.floor(remaining / 3)));
}

export function grantCharacterXp(p: Profile, hero: HeroId, amount: number, withCatchUp = false) {
  const xp = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  const rank = { level: p.rank, xp: p.xp };
  const rankUps = addXp(rank, xp, wardenXpToNext, MAX_RANK);
  p.rank = rank.level; p.xp = rank.xp;
  const h = p.heroes[hero], mastery = { level: h.level, xp: h.xp };
  const catchUpXp = withCatchUp ? catchUpMastery(p, hero, xp) : 0;
  const masteryUps = addXp(mastery, xp + catchUpXp, masteryXpToNext, MAX_MASTERY);
  h.level = mastery.level; h.xp = mastery.xp; h.marks += masteryUps; h.attributePoints += masteryUps;
  return { xp, catchUpXp, rankUps, masteryUps, mastery: h.level, rank: p.rank };
}
export type UnlockKind = 'hero' | 'arena' | 'difficulty' | 'system' | 'market' | 'tree' | 'mode' | 'pack';
export interface Unlock { rank: number; id: string; kind: UnlockKind; label: string; available: boolean }
/** §14.3. `available` = implemented in this build; the rest show as "coming" in the hub's unlock table */
export const UNLOCKS: Unlock[] = [
  { rank: 1, id: 'hero_christian', kind: 'hero', label: 'Christian Ehrlichman', available: true },
  { rank: 1, id: 'hero_natalie', kind: 'hero', label: 'Natalie Gabler', available: true },
  { rank: 1, id: 'hero_wayward', kind: 'hero', label: 'The Wayward Prince', available: true },
  { rank: 1, id: 'arena_library', kind: 'arena', label: 'The Library of Barbelo', available: true },
  { rank: 1, id: 'diff_pilgrim', kind: 'difficulty', label: 'Difficulty: Pilgrim and Warden', available: true },
  { rank: 1, id: 'vendors_buy', kind: 'market', label: 'Copy Hall vendors (buy only)', available: true },
  { rank: 1, id: 'pack_8', kind: 'pack', label: 'Carry: 1,000 gear slots · grows with Warden Rank', available: true },
  { rank: 2, id: 'companion_1', kind: 'system', label: 'Companion slot 1', available: true },
  { rank: 3, id: 'tree_t1', kind: 'tree', label: 'Gunnery I', available: true },
  { rank: 3, id: 'forge_upgrade', kind: 'system', label: "Kayfa's Lamp Vault · +3 upgrades · Rare commissions", available: true },
  { rank: 4, id: 'font_runs', kind: 'system', label: 'Storm-Tempering Font in runs (Tier I–II)', available: true },
  { rank: 5, id: 'market_t1', kind: 'market', label: 'Marketplace Tier 1: sell to vendors (Common–Rare)', available: true },
  { rank: 6, id: 'arena_castle', kind: 'arena', label: 'The Tree and the Remembered Castle', available: false },
  { rank: 7, id: 'hero_edmund', kind: 'hero', label: "Edmund's Recruitment Trial", available: true },
  { rank: 8, id: 'tree_t2', kind: 'tree', label: 'Gunnery II', available: true },
  { rank: 10, id: 'hero_bard', kind: 'hero', label: "The Bard-prophet's Recruitment Trial", available: true },
  { rank: 10, id: 'diff_vigil', kind: 'difficulty', label: 'Difficulty: Vigil', available: true },
  { rank: 10, id: 'market_t2', kind: 'market', label: 'Marketplace Tier 2: Drift-Market auctions, Epic items', available: true },
  { rank: 12, id: 'companion_2', kind: 'system', label: 'Companion slot 2 · Duo Strikes', available: true },
  { rank: 14, id: 'arena_road', kind: 'arena', label: 'The Pilgrim Road and the Desert of Barbelo', available: false },
  { rank: 15, id: 'omens_1', kind: 'mode', label: 'Omens tier 1 · Hardcore Pilgrim', available: true },
  { rank: 15, id: 'forge_reroll', kind: 'system', label: 'Forge: reroll an affix', available: true },
  { rank: 16, id: 'hero_aseel', kind: 'hero', label: "Aseel's Recruitment Trial", available: true },
  { rank: 18, id: 'tree_t3', kind: 'tree', label: 'Gunnery III · 5th Lamp slot', available: true },
  { rank: 20, id: 'hero_kayfa', kind: 'hero', label: "Kayfa's Recruitment Trial", available: true },
  { rank: 20, id: 'market_t3', kind: 'market', label: 'Marketplace Tier 3: Legendary listings, Epic and Legendary commissions · Weekly Pilgrimage', available: true },
  { rank: 22, id: 'hero_stone', kind: 'hero', label: "Stone's Recruitment Trial", available: true },
  { rank: 25, id: 'diff_legend', kind: 'difficulty', label: 'Difficulty: Legend · Set items', available: true },
  { rank: 28, id: 'hero_amara', kind: 'hero', label: "Amara's Recruitment Trial", available: true },
  { rank: 30, id: 'tree_t4', kind: 'tree', label: 'Gunnery IV · Trusted Trader', available: true },
  { rank: 30, id: 'hero_walter', kind: 'hero', label: "Walter World-Bender's Recruitment Trial", available: true },
  { rank: 40, id: 'tree_cap', kind: 'tree', label: 'Mythic drops', available: true },
  { rank: 45, id: 'omens_2', kind: 'mode', label: 'Omens tier 2', available: true },
  { rank: 45, id: 'arena_bridge', kind: 'arena', label: 'The Bridge over the Flaming Pool', available: false },
  { rank: 60, id: 'keeper', kind: 'system', label: '"Keeper of the Great Lothen" title', available: true },
];
/** §6 recruits: a hard Warden Rank gate, then a Recruitment Trial. Trials marked `proxy` stand in for set pieces or Map
 *  Secrets this build doesn't have yet; the text says so. */
export interface TrialRun { setPieces?: string[]; repairs?: number; rounds?: number; reached?: number; difficulty?: string; bestHoldStreak?: number; lampsLit?: number }
export interface TrialProfile { stats: { revealedKills?: number; backstabs?: number; bestRound: number }; walterAsked?: boolean; secrets?: string[] }
export interface Recruit { hero: string; name: string; rank: number; trial: string; playable: boolean; proxy?: string; check(run: TrialRun, p: TrialProfile): boolean; progress?(p: TrialProfile): string }
export const RECRUITS: Recruit[] = [
  { hero: 'edmund', name: 'Edmund, the Mechanic', rank: 7, trial: 'Repair 30 barricade segments in one run', playable: true, check: r => (r.repairs ?? 0) >= 30 },
  { hero: 'bard', name: 'The Bard-prophet', rank: 10, trial: 'Reach round 15 in the Library of Barbelo on Vigil (or Legend)', playable: true, check: r => (r.reached ?? r.rounds ?? 0) >= 15 && (r.difficulty === 'vigil' || r.difficulty === 'legend') },
  { hero: 'aseel', name: 'Aseel, Steward of the Eternal City', rank: 16, trial: "Aseel's Last Stand: sign up at the Bronze Doors, then hold the basalt ledge against three waves of an eleven-sword Orc line", playable: true, check: r => (r.setPieces ?? []).includes('aseel_ledge') },
  { hero: 'kayfa', name: 'Kayfa, engineer of the Great Lothen', rank: 20, trial: 'Light 4 Lothen Lamps in one run', playable: true, check: r => (r.lampsLit ?? 0) >= 4 },
  { hero: 'stone', name: 'Stone, the storyteller with the blue lamp', rank: 22, trial: 'Kill 200 enemies through revealed weak points (across runs)', playable: true, check: (_r, p) => (p.stats.revealedKills ?? 0) >= 200, progress: p => `${p.stats.revealedKills ?? 0}/200` },
  { hero: 'amara', name: 'Amara, who counted exits', rank: 28, trial: '100 backstab kills (across runs) and round 20 on any map', playable: true, check: (_r, p) => (p.stats.backstabs ?? 0) >= 100 && p.stats.bestRound >= 20, progress: p => `${p.stats.backstabs ?? 0}/100 backstabs · best round ${p.stats.bestRound}` },
  { hero: 'walter', name: 'Walter World-Bender', rank: 30, trial: 'Complete the Library Map Secret (Restoration by Dispersed Word) and reach round 20, then ask him at Cage Fourteen: set the lock wheel to PERSON', playable: true, proxy: 'the Map Secrets of the two unbuilt arenas are not in this build; round 20 stands in for them', check: (_r, p) => !!p.walterAsked && (p.secrets ?? []).includes('dispersed') && p.stats.bestRound >= 20, progress: p => `Library secret ${(p.secrets ?? []).includes('dispersed') ? '✓' : '·'} · best round ${p.stats.bestRound}/20` },
];
/** recruits whose gate is met and whose trial is now satisfied */
export function trialsPassed(rank: number, have: string[], run: TrialRun, p: TrialProfile = { stats: { bestRound: 0 } }): string[] {
  return RECRUITS.filter(r => r.playable && !have.includes(r.hero) && rank >= r.rank && r.check(run, p)).map(r => r.hero);
}
export const isUnlocked = (id: string, rank: number) => { const u = UNLOCKS.find(x => x.id === id); return !!u && rank >= u.rank; };
export const sellRate = (rank: number) => rank >= 30 ? 0.35 : 0.25;
export const forgeMaxLevel = (rank: number) => rank >= 15 ? 10 : rank >= 8 ? 6 : rank >= 3 ? 3 : 0;
