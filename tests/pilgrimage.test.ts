// Weekly Pilgrimage (seeded weekly run with fixed Omens) and §13.3 Commissions (v0.9).
import { describe, it, expect } from 'vitest';
import { pilgrimageFor, currentPilgrimage, pilgrimOptions, bankPilgrimage, PILGRIMAGE_REWARD, canPilgrimage } from '../src/game/meta/pilgrimage';
import { orderCommission, tickCommissions, commissionSlots, COMMISSION_FEES, canCommission } from '../src/game/meta/commissions';
import { newProfile, migrate } from '../src/game/meta/save';
import { bankRun } from '../src/game/meta/rewards';
import { weekKey } from '../src/game/meta/challenges';
import { UNIQUES } from '../src/game/meta/loot';

const ranked = (rank: number) => { const p = newProfile(); p.rank = rank; p.silver = 50000; return p; };
const out = (rounds: number, extra = {}) => ({ hero: 'christian' as const, rounds, kills: 50, extracted: false, difficulty: 'vigil', bestCombo: 3, pack: [], salvaged: 0, ...extra });

describe('Weekly Pilgrimage', () => {
  it('is the same seeded run with fixed Omens for everyone in a week, and changes with the week', () => {
    const a = pilgrimageFor('2026-W40'), b = pilgrimageFor('2026-W40'), c = pilgrimageFor('2026-W41');
    expect(a).toEqual(b); expect(a.omens.length).toBe(2); expect(a.omens).not.toContain('hardcore'); expect(new Set(a.omens).size).toBe(2);
    expect([c.seed, c.omens.join()]).not.toEqual([a.seed, a.omens.join()]);
    const now = Date.UTC(2026, 9, 4); expect(currentPilgrimage(now).week).toBe(weekKey(now));
  });
  it('opens at Rank 20; signing up applies the seed, Omens and Vigil; a turned week does not', () => {
    const now = Date.UTC(2026, 9, 4); const p = ranked(19); p.pilgrimNext = weekKey(now); expect(canPilgrimage(p)).toBe(false); expect(pilgrimOptions(p, now)).toEqual({});
    p.rank = 20; const o = pilgrimOptions(p, now); const pg = currentPilgrimage(now);
    expect(o).toEqual({ seed: pg.seed, omens: pg.omens, difficulty: 'vigil', pilgrimage: pg.week });
    expect(pilgrimOptions(p, now + 8 * 864e5)).toEqual({});
  });
  it('keeps the best round for the week and pays the contract once', () => {
    const p = ranked(20); const s0 = p.silver;
    expect(bankPilgrimage(p, '2026-W40', 6)).toEqual({ best: 6, newBest: true }); expect(p.silver).toBe(s0);
    expect(bankPilgrimage(p, '2026-W40', 11).reward).toEqual(PILGRIMAGE_REWARD); expect(p.silver).toBe(s0 + PILGRIMAGE_REWARD.silver);
    expect(bankPilgrimage(p, '2026-W40', 12).reward).toBeUndefined(); expect(p.pilgrimage).toEqual({ week: '2026-W40', best: 12, attempts: 3, rewarded: true });
    bankPilgrimage(p, '2026-W41', 3); expect(p.pilgrimage).toEqual({ week: '2026-W41', best: 3, attempts: 1, rewarded: false });
  });
  it('bankRun records a Pilgrimage run (and only one)', () => {
    const p = ranked(20); const b = bankRun(p, out(10, { pilgrimage: '2026-W40', omens: ['masks', 'no_bread'] }));
    expect(b.pilgrimage?.reward).toBeTruthy(); expect(bankRun(p, out(10)).pilgrimage).toBeUndefined(); expect(p.pilgrimage?.attempts).toBe(1);
  });
});

describe('Commissions', () => {
  it('open Rare orders at Rank 3 and higher rarities at Rank 20, charge the fee and cap orders', () => {
    const p = ranked(2); expect(canCommission(p)).toBe(false); expect(orderCommission(p, 'head', 'rare')).toBe(false);
    p.rank = 3; expect(canCommission(p)).toBe(true); expect(orderCommission(p, 'feet', 'epic')).toBe(false);
    const s0 = p.silver; expect(orderCommission(p, 'head', 'rare', 'natalie')).toBe(true); expect(p.silver).toBe(s0 - COMMISSION_FEES.rare); p.rank = 20;
    expect(orderCommission(p, 'feet', 'epic')).toBe(true); expect(orderCommission(p, 'body', 'rare')).toBe(false); expect(p.commissions!.length).toBe(2);
    p.silver = 10; p.commissions = []; expect(orderCommission(p, 'head', 'rare')).toBe(false);
    expect(commissionSlots('legendary').every(s => UNIQUES.some(u => u.slot === s))).toBe(true);
  });
  it('arrive after three banked runs at the exact slot and rarity', () => {
    const p = ranked(20); orderCommission(p, 'hands', 'epic'); const leg = commissionSlots('legendary')[0]; orderCommission(p, leg, 'legendary');
    expect(bankRun(p, out(5)).commissions).toEqual([]); expect(bankRun(p, out(5)).commissions).toEqual([]);
    const got = bankRun(p, out(5)).commissions!; expect(got.map(i => [i.slot, i.rarity])).toEqual([['hands', 'epic'], [leg, 'legendary']]);
    expect(p.commissions).toEqual([]); for (const i of got) expect(p.stash).toContain(i);
    expect(tickCommissions(p, 30)).toEqual([]);
  });
  it('old saves migrate cleanly', () => {
    const p = newProfile() as any; delete p.commissions; p.pilgrimage = { week: 3 }; const q = migrate(p); expect(q.commissions).toEqual([]); expect(q.pilgrimage).toBeUndefined();
  });
});
