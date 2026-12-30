// Weekly Pilgrimage (§13.1 Parliament's Notice Board, §14 Rank 20): one seeded run per ISO week with fixed modifiers, the
// same for every Warden. Same seed, same two Omens, same difficulty: the board keeps your best round for the week, and the
// first time you reach the posted goal it pays a contract reward. [INVENTED] the contract names, the goal (round 10) and
// the reward sizes; the doc only says "a seeded run with fixed modifiers". [TUNING]
import { weekKey } from './challenges';
import type { OmenId } from './omens';
import type { Profile } from './save';
import { isUnlocked } from './progression';
export const PILGRIMAGE_RANK = 20;
export const PILGRIMAGE_GOAL = 10;
export const PILGRIMAGE_REWARD = { silver: 1500, xp: 4000 };
export interface Pilgrimage { week: string; name: string; seed: number; omens: OmenId[]; difficulty: 'vigil'; goal: number }
export interface PilgrimageState { week: string; best: number; attempts: number; rewarded: boolean }
const NAMES = ['The Black Dust Road', 'The Eastern Footpath', 'Rain on Buried Coals', 'The Wrong Century', 'The Charred Spears', 'The Doors at Your Back', 'The Cold Current', 'The Silent Hall'];
const POOL: OmenId[] = ['lamp_failing', 'endless_brethren', 'forgetting', 'masks', 'no_bread']; // never Hardcore: the pack is the player's choice
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
export function pilgrimageFor(week: string): Pilgrimage {
  let h = hash('pilgrimage:' + week); const next = () => (h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0);
  const pool = [...POOL]; const omens: OmenId[] = []; for (let i = 0; i < 2; i++) omens.push(pool.splice(next() % pool.length, 1)[0]);
  return { week, name: NAMES[next() % NAMES.length], seed: 1 + (next() % 99991), omens: omens.sort(), difficulty: 'vigil', goal: PILGRIMAGE_GOAL };
}
/** sim options for the Pilgrimage run the player has signed up for (empty when none, or when the week has turned) */
export function pilgrimOptions(p: Profile, now = Date.now()): { seed?: number; omens?: OmenId[]; difficulty?: 'vigil'; pilgrimage?: string } {
  const pg = currentPilgrimage(now); if (p.pilgrimNext !== pg.week || !canPilgrimage(p)) return {};
  return { seed: pg.seed, omens: [...pg.omens], difficulty: pg.difficulty, pilgrimage: pg.week };
}
export const currentPilgrimage = (now = Date.now()) => pilgrimageFor(weekKey(now));
export const canPilgrimage = (p: Pick<Profile, 'rank'>) => isUnlocked('market_t3', p.rank) && p.rank >= PILGRIMAGE_RANK;
export const pilgrimageState = (p: Profile, week: string): PilgrimageState => (p.pilgrimage?.week === week ? p.pilgrimage : { week, best: 0, attempts: 0, rewarded: false });
/** bank a Pilgrimage run: best round for the week, and the contract reward the first time the goal is reached */
export function bankPilgrimage(p: Profile, week: string, rounds: number): { best: number; newBest: boolean; reward?: { silver: number; xp: number } } {
  const s = pilgrimageState(p, week); s.attempts++; const newBest = rounds > s.best; s.best = Math.max(s.best, rounds); p.pilgrimage = s;
  if (!s.rewarded && rounds >= pilgrimageFor(week).goal) { s.rewarded = true; p.silver += PILGRIMAGE_REWARD.silver; return { best: s.best, newBest, reward: { ...PILGRIMAGE_REWARD } }; }
  return { best: s.best, newBest };
}
