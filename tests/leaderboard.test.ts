// v0.8 §27.3 local leaderboards: profile-persistent, three boards, per-hero filter, top 20, personal bests, online-ready records.
import { describe, it, expect } from 'vitest';
import { emptyLeaderboards, recordRun, view, runScore, sanitizeLeaderboards, LB_KEEP } from '../src/game/meta/leaderboard';
import { newProfile, migrate, exportProfile, importProfile } from '../src/game/meta/save';
import { bankRun } from '../src/game/meta/rewards';
const run = (o: any) => ({ profileId: 'pX', build: 'test', arena: 'library', seed: o.seed ?? 1, hero: o.hero ?? 'christian', difficulty: o.difficulty ?? 'warden', round: o.round ?? 5, kills: o.kills ?? 50, bestCombo: 0, extracted: false, date: o.date ?? 1000 });
describe('leaderboards', () => {
  it('score formula: kills × 10 + Σ 100·round + 25 × combo, extraction and difficulty factors', () => {
    expect(runScore({ round: 3, kills: 10, bestCombo: 4, extracted: false, difficulty: 'warden' })).toBe(100 + 600 + 100);
    expect(runScore({ round: 3, kills: 10, bestCombo: 4, extracted: true, difficulty: 'legend' })).toBe(Math.round(800 * 1.25 * 1.5));
  });
  it('ranks each board, flags personal bests overall and per hero', () => {
    const lb = emptyLeaderboards();
    const a = recordRun(lb, run({ round: 10, kills: 100, date: 1 })); expect(a.rank).toEqual({ round: 1, kills: 1, score: 1 }); expect(a.best.round).toBe(true);
    const b = recordRun(lb, run({ round: 8, kills: 300, date: 2 })); expect(b.rank.round).toBe(2); expect(b.rank.kills).toBe(1); expect(b.best.round).toBe(false); expect(b.best.kills).toBe(true);
    const c = recordRun(lb, run({ hero: 'natalie', round: 4, kills: 20, date: 3 })); expect(c.best.round).toBe(false); expect(c.heroBest.round).toBe(true); expect(c.heroRank.round).toBe(1);
    expect(view(lb, 'round').map(e => e.round)).toEqual([10, 8, 4]); expect(view(lb, 'round', 'natalie').map(e => e.hero)).toEqual(['natalie']);
    expect(view(lb, 'kills')[0].kills).toBe(300);
  });
  it('keeps the top 20 overall, and a hero is never crowded out of their own filter', () => {
    const lb = emptyLeaderboards();
    for (let i = 0; i < 40; i++) recordRun(lb, run({ round: 20 + i, kills: 100 + i, date: 10 + i, seed: i }));
    for (let i = 0; i < 3; i++) recordRun(lb, run({ hero: 'walter', round: 1 + i, kills: 1, date: 100 + i, seed: 99 + i }));
    expect(view(lb, 'round').length).toBe(LB_KEEP); expect(view(lb, 'round')[0].round).toBe(59); expect(view(lb, 'round').every(e => e.hero === 'christian')).toBe(true);
    expect(view(lb, 'round', 'walter').length).toBe(3); expect(view(lb, 'round', 'christian').length).toBe(LB_KEEP);
    const low = recordRun(lb, run({ round: 2, kills: 1, date: 500, seed: 7 })); expect(low.rank.round).toBeNull();
  });
  it('entries are flat versioned records ready for a future online board', () => {
    const lb = emptyLeaderboards(); const { entry } = recordRun(lb, run({ round: 12 }));
    expect(entry).toMatchObject({ v: 1, mode: 'horde', arena: 'library', submitted: false, profileId: 'pX', build: 'test', hero: 'christian', difficulty: 'warden', round: 12 });
    expect(typeof entry.id).toBe('string'); expect(JSON.parse(JSON.stringify(entry))).toEqual(entry);
  });
  it('persists in the profile: bankRun records, migration adds boards to old saves, export/import keeps them, junk is dropped', () => {
    const p = newProfile(); expect(p.profileId).toMatch(/^p/);
    const b = bankRun(p, { hero: 'wayward', rounds: 14, reached: 15, kills: 321, extracted: false, difficulty: 'vigil', bestCombo: 12, pack: [], salvaged: 0, seed: 77, now: Date.UTC(2026, 9, 4) } as any);
    expect(b.leaderboard.entry.round).toBe(15); expect(b.leaderboard.best.score).toBe(true); expect(p.leaderboards.boards.kills[0].kills).toBe(321);
    const q = importProfile(exportProfile(p))!; expect(q.leaderboards.boards.round[0].hero).toBe('wayward'); expect(q.profileId).toBe(p.profileId);
    const old = migrate({ version: 3, rank: 5, stats: { runs: 2, extractions: 0, bestRound: 9, kills: 10, bestCombo: 1 } }); expect(old.leaderboards.boards.round).toEqual([]); expect(old.version).toBe(4);
    const junk = sanitizeLeaderboards({ boards: { round: [{ id: 'x', hero: 'christian', round: NaN, kills: 1, score: 1, date: 1 }, null, 'bad'] } }); expect(junk.boards.round).toEqual([]);
  });
});
