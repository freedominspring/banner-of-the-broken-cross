// Challenges (§17.1): 3 Daily and 3 Weekly Parliament Contracts drawn from seeded pools (same set for every player on a
// given day / ISO week), plus per-hero mastery tracks. Progress is fed from each banked run; rewards are claimed at
// Parliament's Notice Board. Rewards are Silver + XP and deliberately small next to run income (§13.5 sources vs sinks).
import { HERO_IDS, type HeroId } from '../data/heroes';
import { signatureFeatId, signatureFor } from './hero-specializations';
import type { Profile } from './save';
import { addXp, wardenXpToNext, MAX_RANK } from './progression';
export type ChallengeStat = 'kills' | 'meleeKills' | 'gunKills' | 'magicKills' | 'finishers' | 'perfectParries' | 'rounds' | 'extractions' | 'bestCombo' | 'runs' | 'bestRound' | 'blueChains' | 'revealedKills' | 'backstabs';
export interface RunStatsLite { blueChains?: number; repairs?: number; revealedKills?: number; backstabs?: number; bestHoldStreak?: number; lampsLit?: number; kills: number; meleeKills: number; gunKills: number; magicKills: number; finishers: number; perfectParries: number; rounds: number; extracted: boolean; bestCombo: number }
export interface Challenge { id: string; kind: 'daily' | 'weekly' | 'hero'; hero?: HeroId; label: string; stat: ChallengeStat; goal: number; silver: number; xp: number;
  signatureFeat?: true;
  /** 'sum' accumulates over runs; 'max' needs it in a single run */ mode: 'sum' | 'max' }
export interface ChallengeState { day: string; week: string; daily: string[]; weekly: string[]; progress: Record<string, number>; claimed: string[]; bronzeDoorsCount?: 1 }
const D = (id: string, label: string, stat: ChallengeStat, goal: number, mode: 'sum' | 'max' = 'sum', silver = 120, xp = 300): Challenge => ({ id, kind: 'daily', label, stat, goal, mode, silver, xp });
const W = (id: string, label: string, stat: ChallengeStat, goal: number, mode: 'sum' | 'max' = 'sum', silver = 450, xp = 1200): Challenge => ({ id, kind: 'weekly', label, stat, goal, mode, silver, xp });
export const DAILY_POOL: Challenge[] = [
  D('d_kills150', 'Put down 150 of the horde', 'kills', 150), D('d_melee80', 'Win 80 kills at blade-length', 'meleeKills', 80), D('d_guns40', 'Drop 40 with a firearm', 'gunKills', 40),
  D('d_magic30', 'Unmake 30 with words and fire', 'magicKills', 30), D('d_parry15', 'Land 15 perfect parries', 'perfectParries', 15), D('d_fin12', 'Perform 12 finishers', 'finishers', 12),
  D('d_round6', 'Survive to round 6 in one run', 'rounds', 6, 'max'), D('d_combo20', 'Chain a 20-hit combo', 'bestCombo', 20, 'max'), D('d_runs3', 'Step through the Bronze Doors 3 times', 'extractions', 3),
];
export const WEEKLY_POOL: Challenge[] = [
  W('w_round12', 'Reach round 12 in the Library', 'rounds', 12, 'max'), W('w_extract', 'Extract through the Bronze Doors twice', 'extractions', 2), W('w_kills1k', 'A thousand of the horde', 'kills', 1000),
  W('w_parry60', '60 perfect parries', 'perfectParries', 60), W('w_fin50', '50 finishers', 'finishers', 50), W('w_combo40', 'A 40-hit combo', 'bestCombo', 40, 'max'),
];
const H = (hero: HeroId, id: string, label: string, stat: ChallengeStat, goal: number): Challenge => ({ id, kind: 'hero', hero, label, stat, goal, mode: 'sum', silver: 300, xp: 800 });
export const HERO_TRACKS: Challenge[] = [
  H('christian', 'h_ch_melee', 'Christian: 500 melee kills', 'meleeKills', 500), H('christian', 'h_ch_fin', 'Christian: 100 finishers', 'finishers', 100),
  H('wayward', 'h_wp_parry', 'The Wayward Prince: 200 perfect parries', 'perfectParries', 200), H('wayward', 'h_wp_guns', 'The Wayward Prince: 300 gun kills', 'gunKills', 300),
  H('natalie', 'h_na_magic', 'Natalie: 400 kills with Gift and spell', 'magicKills', 400), H('natalie', 'h_na_rounds', 'Natalie: 100 rounds survived', 'rounds', 100),
];
const signatureFeats = Object.fromEntries(HERO_IDS.map(hero => {
  const { label, stat, goal } = signatureFor(hero).feat;
  const challenge: Challenge = { ...H(hero, signatureFeatId(hero), label, stat, goal), silver: 0, xp: 0, signatureFeat: true };
  return [hero, challenge];
})) as Record<HeroId, Challenge>;
export const ALL_CHALLENGES = [...DAILY_POOL, ...WEEKLY_POOL, ...HERO_TRACKS];
export const dayKey = (now: number) => new Date(now).toISOString().slice(0, 10);
export function weekKey(now: number) { const d = new Date(now); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return `${t.getUTCFullYear()}-W${String(Math.ceil(((+t - +y0) / 864e5 + 1) / 7)).padStart(2, '0')}`; }
function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function pick(pool: Challenge[], n: number, seed: string) { const ids = pool.map(c => c.id); let h = hashStr(seed); const out: string[] = [];
  while (out.length < n && ids.length) { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; out.push(ids.splice(h % ids.length, 1)[0]); } return out; }
export const emptyChallenges = (): ChallengeState => ({ day: '', week: '', daily: [], weekly: [], progress: {}, claimed: [] });
/** roll the day / week over (resets those boards' progress and claims; hero tracks persist) */
export function rotate(s: ChallengeState, now = Date.now()) {
  // Older saves counted any run as a Bronze Doors visit. Keep claimed rewards,
  // but unclaimed legacy progress cannot establish an actual extraction.
  if (s.bronzeDoorsCount !== 1) {
    if (!s.claimed.includes('d_runs3')) delete s.progress.d_runs3;
    s.bronzeDoorsCount = 1;
  }
  const d = dayKey(now), w = weekKey(now);
  if (s.day !== d) { for (const id of s.daily) { delete s.progress[id]; s.claimed = s.claimed.filter(x => x !== id); } s.day = d; s.daily = pick(DAILY_POOL, 3, 'day:' + d); }
  if (s.week !== w) { for (const id of s.weekly) { delete s.progress[id]; s.claimed = s.claimed.filter(x => x !== id); } s.week = w; s.weekly = pick(WEEKLY_POOL, 3, 'week:' + w); }
  return s;
}
export const activeChallenges = (s: ChallengeState): Challenge[] => [...s.daily, ...s.weekly].map(id => ALL_CHALLENGES.find(c => c.id === id)!).filter(Boolean).concat(HERO_TRACKS);
const statOf = (r: RunStatsLite, st: ChallengeStat) => st === 'extractions' ? (r.extracted ? 1 : 0) : st === 'runs' ? 1 : st === 'bestRound' ? r.rounds : r[st] ?? 0;
/** feed one finished run; returns challenges newly completed by it */
export function trackRun(s: ChallengeState, hero: HeroId, r: RunStatsLite, now = Date.now()): Challenge[] {
  rotate(s, now); const done: Challenge[] = [];
  for (const c of [...activeChallenges(s), signatureFeats[hero]]) { if (c.hero && c.hero !== hero) continue; const before = s.progress[c.id] ?? 0; const v = statOf(r, c.stat);
    const after = c.mode === 'max' ? Math.max(before, v) : before + v; s.progress[c.id] = Math.min(c.goal, after); if (before < c.goal && after >= c.goal) done.push(c); }
  return done;
}
export const isComplete = (s: ChallengeState, c: Challenge) => (s.progress[c.id] ?? 0) >= c.goal;
export function claim(p: Profile & { challenges: ChallengeState }, id: string): boolean {
  const s = p.challenges; const c = ALL_CHALLENGES.find(x => x.id === id); if (!c || !isComplete(s, c) || s.claimed.includes(id)) return false;
  if (c.kind !== 'hero' && !s.daily.includes(id) && !s.weekly.includes(id)) return false;
  s.claimed.push(id); p.silver += c.silver; const w = { level: p.rank, xp: p.xp }; addXp(w, c.xp, wardenXpToNext, MAX_RANK); p.rank = w.level; p.xp = w.xp; return true;
}
