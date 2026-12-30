import { describe, it, expect } from 'vitest';
import { newProfile, migrate } from '../src/game/meta/save';
import { SAVE_VERSION } from '../src/game/meta/save';
import { rotate, trackRun, claim, activeChallenges, isComplete, weekKey, DAILY_POOL } from '../src/game/meta/challenges';
import { bankRun } from '../src/game/meta/rewards';
const run = { kills: 400, meleeKills: 300, gunKills: 60, magicKills: 40, finishers: 30, perfectParries: 40, rounds: 14, extracted: true, bestCombo: 45 };
describe('challenges (§17.1)', () => {
  it('3 daily + 3 weekly, seeded by date, stable within a day and rotating across days', () => {
    const p = newProfile(); const t = Date.UTC(2026, 9, 4, 12); rotate(p.challenges, t);
    expect(p.challenges.daily).toHaveLength(3); expect(p.challenges.weekly).toHaveLength(3); expect(new Set(p.challenges.daily).size).toBe(3);
    const q = newProfile(); rotate(q.challenges, t + 3600e3); expect(q.challenges.daily).toEqual(p.challenges.daily);
    const days = new Set<string>(); for (let d = 0; d < 7; d++) { const r = newProfile(); rotate(r.challenges, t + d * 864e5); days.add(r.challenges.daily.join()); } expect(days.size).toBeGreaterThan(3);
    expect(weekKey(Date.UTC(2026, 0, 1))).toBe('2026-W01'); expect(DAILY_POOL.length).toBeGreaterThan(6);
  });
  it('a big run completes boards; claim pays once; progress resets next day', () => {
    const p = newProfile(); const t = Date.UTC(2026, 9, 4, 12); const done = trackRun(p.challenges, 'christian', run, t);
    expect(done.length).toBeGreaterThan(0); const c = done.find(x => x.kind !== 'hero')!; const s0 = p.silver;
    expect(claim(p, c.id)).toBe(true); expect(p.silver).toBe(s0 + c.silver); expect(claim(p, c.id)).toBe(false);
    rotate(p.challenges, t + 864e5); const d = activeChallenges(p.challenges).filter(x => x.kind === 'daily'); expect(d.every(x => (p.challenges.progress[x.id] ?? 0) === 0 && !isComplete(p.challenges, x))).toBe(true); expect(p.challenges.claimed).not.toContain(c.kind === 'daily' ? c.id : '__');
  });
  it('hero tracks only count for that hero and persist; banking feeds challenges and the codex', () => {
    const p = newProfile(); trackRun(p.challenges, 'wayward', run); expect(p.challenges.progress['h_ch_melee'] ?? 0).toBe(0); expect(p.challenges.progress['h_wp_parry']).toBe(40);
    const b = bankRun(p, { hero: 'natalie', rounds: 7, kills: 90, extracted: false, difficulty: 'warden', bestCombo: 12, pack: [], salvaged: 0, stats: { magicKills: 50 }, codex: ['codex_enemy_orc_grunt'] });
    expect(p.challenges.progress['h_na_magic']).toBe(50); expect(p.codex).toContain('codex_enemy_orc_grunt'); expect(Array.isArray(b.challenges)).toBe(true);
  });
  it('v2 profiles migrate to v3 with codex / challenges / recruits', () => {
    const raw: any = { ...newProfile(), version: 2 }; delete raw.codex; delete raw.challenges; delete raw.recruits; const p = migrate(raw);
    expect(p.version).toBe(SAVE_VERSION); expect(p.codex).toEqual([]); expect(p.challenges.claimed).toEqual([]); expect(p.recruits).toEqual([]);
  });
});
