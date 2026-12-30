// Local leaderboards (v0.8 §27.3): saved in the profile, no server. Three boards (highest round, total kills, score),
// all heroes combined with a per-hero filter, top 20 kept per board AND per hero (a hero's entries are never crowded out).
// Entries are flat, versioned, serialisable records so an online board can accept them unchanged later (submitted: false).
import { HERO_IDS, type HeroId } from '../data/heroes';
import {
  HORDE_ENEMY_IDS, hordeEnemyLabel, sanitizeHordeEnemyKillCounts, sanitizeHordeKillBreakdown,
  type HordeEnemyId, type HordeEnemyKillCounts, type HordeKillBreakdown,
} from '../horde-kills';
import { omenMul } from './omens';
export const LB_VERSION = 1, LB_KEEP = 20;
export type LbBoard = 'round' | 'kills' | 'score';
export const LB_BOARDS: { id: LbBoard; label: string }[] = [{ id: 'round', label: 'Highest round' }, { id: 'kills', label: 'Total kills' }, { id: 'score', label: 'Score' }];
export interface LbEntry {
  v: number; id: string; profileId: string; build: string; mode: 'horde'; arena: string; seed: number;
  hero: HeroId; difficulty: string; round: number; kills: number; score: number; bestCombo: number; extracted: boolean; date: number;
  /** v0.9: §16 Omens in force (score × their reward multiplier) */ omens?: string[];
  /** Older runs did not store per-enemy identities. */
  enemyKills?: HordeKillBreakdown;
  /** for a future online board: nothing is uploaded in this build */ submitted: false;
}
export interface Leaderboards {
  v: number;
  boards: Record<LbBoard, LbEntry[]>;
  /** Exact human-owned kills across all tracked runs, even if a run did not place. */
  enemyKillsByHero?: Partial<Record<HeroId, HordeEnemyKillCounts>>;
}
export const emptyLeaderboards = (): Leaderboards => ({ v: LB_VERSION, boards: { round: [], kills: [], score: [] } });
export function recordCareerHordeKill(lb: Leaderboards, hero: HeroId, enemy: HordeEnemyId) {
  const roster = lb.enemyKillsByHero ??= {};
  const counts = roster[hero] ??= {};
  counts[enemy] = Math.min(Number.MAX_SAFE_INTEGER, (counts[enemy] ?? 0) + 1);
}
export interface HordeCareerKillRow { id: HordeEnemyId; name: string; total: number }
export function careerHordeKills(lb: Leaderboards, hero: HeroId | 'all' = 'all'): HordeCareerKillRow[] {
  const heroes = hero === 'all' ? HERO_IDS : [hero];
  return HORDE_ENEMY_IDS.map(id => ({
    id, name: hordeEnemyLabel(id),
    total: Math.min(Number.MAX_SAFE_INTEGER, heroes.reduce((sum, h) => sum + (lb.enemyKillsByHero?.[h]?.[id] ?? 0), 0)),
  }));
}
function exactKillBreakdown(raw: unknown, total: number) {
  const counts = sanitizeHordeKillBreakdown(raw);
  const counted = Object.values(counts).reduce((sum, bucket) => bucket ? sum + bucket[0] + bucket[1] + bucket[2] : sum, 0);
  return counted && counted === total ? counts : undefined;
}
const DIFF_SCORE: Record<string, number> = { pilgrim: 0.75, warden: 1, vigil: 1.15, legend: 1.5 };
/** kills × 10 + Σ 100 × each round survived + 25 × best combo, ×1.25 extracted, × difficulty */
export function runScore(r: { round: number; kills: number; bestCombo: number; extracted: boolean; difficulty: string; omens?: string[] }): number {
  const rounds = Math.max(0, r.round); return Math.round((r.kills * 10 + 50 * rounds * (rounds + 1) + 25 * r.bestCombo) * (r.extracted ? 1.25 : 1) * (DIFF_SCORE[r.difficulty] ?? 1) * omenMul(r.omens ?? []));
}
const key = (b: LbBoard) => (e: LbEntry) => (b === 'round' ? e.round : b === 'kills' ? e.kills : e.score);
/** best first; ties go to the other two measures, then the earlier date */
export function sortBoard(b: LbBoard, xs: LbEntry[]): LbEntry[] {
  const k = key(b); return [...xs].sort((x, y) => k(y) - k(x) || y.score - x.score || y.round - x.round || y.kills - x.kills || x.date - y.date);
}
export function view(lb: Leaderboards, b: LbBoard, hero?: HeroId | 'all'): LbEntry[] {
  const xs = lb.boards[b].filter(e => !hero || hero === 'all' || e.hero === hero); return sortBoard(b, xs).slice(0, LB_KEEP);
}
export interface LbResult { entry: LbEntry; rank: Record<LbBoard, number | null>; heroRank: Record<LbBoard, number | null>; best: Record<LbBoard, boolean>; heroBest: Record<LbBoard, boolean> }
/** add a finished run to every board; returns its 1-based ranks (null if it did not place) and personal-best flags */
export function recordRun(lb: Leaderboards, r: Omit<LbEntry, 'v' | 'id' | 'mode' | 'submitted' | 'score'> & { score?: number }): LbResult {
  const { enemyKills: rawKills, ...run } = r;
  const enemyKills = exactKillBreakdown(rawKills, r.kills);
  const entry: LbEntry = { v: LB_VERSION, mode: 'horde', submitted: false, ...run, ...(enemyKills ? { enemyKills } : {}),
    score: r.score ?? runScore(r), id: `${r.profileId}-${r.date.toString(36)}-${r.seed.toString(36)}` };
  const res: LbResult = { entry, rank: { round: null, kills: null, score: null }, heroRank: { round: null, kills: null, score: null }, best: { round: false, kills: false, score: false }, heroBest: { round: false, kills: false, score: false } };
  for (const { id: b } of LB_BOARDS) {
    const k = key(b); const prevAll = lb.boards[b].length ? Math.max(...lb.boards[b].map(k)) : -1; const mine = lb.boards[b].filter(e => e.hero === entry.hero); const prevHero = mine.length ? Math.max(...mine.map(k)) : -1;
    const all = [...lb.boards[b].filter(e => e.id !== entry.id), entry];
    // keep: overall top 20, plus each hero's own top 20
    const overall = sortBoard(b, all); const keep = new Set(overall.slice(0, LB_KEEP).map(e => e.id));
    const heroes = new Set(all.map(e => e.hero)); for (const h of heroes) for (const e of sortBoard(b, all.filter(x => x.hero === h)).slice(0, LB_KEEP)) keep.add(e.id);
    lb.boards[b] = overall.filter(e => keep.has(e.id));
    const ri = overall.slice(0, LB_KEEP).findIndex(e => e.id === entry.id); res.rank[b] = ri >= 0 ? ri + 1 : null;
    const hi = sortBoard(b, lb.boards[b].filter(e => e.hero === entry.hero)).slice(0, LB_KEEP).findIndex(e => e.id === entry.id); res.heroRank[b] = hi >= 0 ? hi + 1 : null;
    res.best[b] = k(entry) > prevAll && k(entry) > 0; res.heroBest[b] = k(entry) > prevHero && k(entry) > 0;
  }
  return res;
}
/** repair a stored board (migration / corrupted saves): drop malformed entries, re-sort, re-prune */
export function sanitizeLeaderboards(raw: any): Leaderboards {
  const lb = emptyLeaderboards(); if (!raw || typeof raw !== 'object' || !raw.boards) return lb;
  const ok = (e: any): e is LbEntry => e && typeof e.id === 'string' && typeof e.hero === 'string' && [e.round, e.kills, e.score, e.date].every(Number.isFinite);
  for (const { id: b } of LB_BOARDS) {
    const xs: LbEntry[] = Array.isArray(raw.boards[b]) ? raw.boards[b].filter(ok) : [];
    lb.boards[b] = sortBoard(b, xs).slice(0, LB_KEEP * 12).map(entry => {
      if (entry.enemyKills === undefined) return entry;
      const { enemyKills: rawKills, ...legacy } = entry;
      const enemyKills = exactKillBreakdown(rawKills, entry.kills);
      return enemyKills ? { ...legacy, enemyKills } : legacy;
    });
  }
  for (const hero of HERO_IDS) {
    const counts = sanitizeHordeEnemyKillCounts(raw.enemyKillsByHero?.[hero]);
    if (Object.keys(counts).length) (lb.enemyKillsByHero ??= {})[hero] = counts;
  }
  return lb;
}
