// M2 meta core: save data, progression curves / unlock table, loot and the forge.
import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/math';
import { newProfile, migrate, loadProfile, saveProfile, exportProfile, importProfile, SAVE_KEY, BACKUP_KEY } from '../src/game/meta/save';
import { SAVE_VERSION } from '../src/game/meta/save';
import { wardenXpToNext, masteryCap, runXp, runSilver, addXp, UNLOCKS, isUnlocked, wardenXpToNext as wx } from '../src/game/meta/progression';
import { bankRun, type RunOutcome } from '../src/game/meta/rewards';
import { rollItem, rollRarity, itemMods, RARITIES, dropFor, itemLevel, upgradeCost, rerollAffix, rerollCost, baseValue, RARITY_ORDER } from '../src/game/meta/loot';
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };
describe('save data', () => {
  it('round-trips through storage and the export code', () => {
    const s = mem(); const p = newProfile(1); p.silver = 1234; p.stash.push(rollItem(new Rng(1), 20)); saveProfile(p, s);
    const q = loadProfile(s); expect(q.silver).toBe(1234); expect(q.stash.length).toBe(1);
    const code = exportProfile(q); expect(importProfile(code)?.silver).toBe(1234);
    expect(importProfile(code.slice(0, -4) + 'AAAA')).toBeNull(); expect(importProfile('nonsense')).toBeNull();
  });
  it('migrates v1 and recovers from corruption', () => {
    const v1 = migrate({ version: 1, rank: 7, silver: -5, heroes: { christian: { level: 4 } } }); expect(v1.version).toBe(SAVE_VERSION); expect(v1.rank).toBe(7); expect(v1.silver).toBe(250); expect(v1.heroes.christian.level).toBe(4); expect(v1.heroes.natalie.level).toBe(1); expect(v1.market.listings).toEqual([]);
    const s = mem(); s.setItem(SAVE_KEY, '{broken'); const p = loadProfile(s); expect(p.rank).toBe(1); expect(s.m.get(BACKUP_KEY)).toBe('{broken');
  });
});
describe('progression', () => {
  it('follows the §14.2 curves', () => {
    expect(wardenXpToNext(1)).toBe(800); expect(wardenXpToNext(11)).toBe(800 + 2200 + 600); expect(masteryCap(1)).toBe(30); expect(masteryCap(20)).toBe(30); expect(masteryCap(60)).toBe(30);
    const xp15 = runXp({ hero: 'christian', rounds: 15, kills: 150, extracted: false, difficulty: 'warden' }); expect(xp15).toBeGreaterThan(7000); expect(xp15).toBeLessThan(10000);
    const t = { level: 1, xp: 0 }; const ups = addXp(t, xp15, wx, 60); expect(ups).toBeGreaterThanOrEqual(2); expect(ups).toBeLessThanOrEqual(5);
    expect(runSilver({ hero: 'christian', rounds: 10, kills: 0, extracted: true, difficulty: 'warden' })).toBe(Math.round(40 * Math.pow(10, 1.3) * 1.25));
  });
  it('scales Horde XP, Silver and first-clear Gold, then still pays harder repeat clears once each', () => {
    const run: RunOutcome = { hero: 'christian', rounds: 5, kills: 15, extracted: true,
      difficulty: 'warden', bestCombo: 1, pack: [], salvaged: 0, hordeBonusXp: 200 };
    const profiles = Array.from({ length: 4 }, () => newProfile());
    const [pilgrim, warden, vigil, legend] = ['pilgrim', 'warden', 'vigil', 'legend'].map((difficulty, i) =>
      bankRun(profiles[i], { ...run, difficulty, runId: 'first' }));
    for (const reward of ['xp', 'silver', 'gold'] as const) {
      expect(pilgrim[reward]!).toBeLessThan(warden[reward]!);
      expect(warden[reward]!).toBeLessThan(vigil[reward]!);
      expect(vigil[reward]!).toBeLessThan(legend[reward]!);
    }
    expect(vigil.goldBreakdown?.difficulty).toBe(50);
    expect(legend.goldBreakdown?.difficulty).toBe(120);
    expect(legend.xpSources?.floor).toBeGreaterThan(warden.xpSources!.floor);
    const repeat = { ...run, difficulty: 'legend', runId: 'repeat' };
    const startingGold = profiles[3].silver;
    bankRun(profiles[3], repeat);
    bankRun(profiles[3], repeat);
    expect(profiles[3].silver - startingGold).toBe(120);
    expect(bankRun(profiles[0], { ...run, rounds: 0, difficulty: 'legend', runId: 'quit' }).gold).toBe(0);
  });
  it('has the unlock table with gates', () => {
    expect(UNLOCKS.filter(u => u.rank === 1 && u.kind === 'hero').length).toBe(3); expect(isUnlocked('market_t1', 4)).toBe(false); expect(isUnlocked('market_t1', 5)).toBe(true);
    expect(UNLOCKS.find(u => u.kind === 'pack')?.label).toContain('1,000');
    const ranks = UNLOCKS.map(u => u.rank); expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
  });
});
describe('loot', () => {
  it('rarity weights match §12.3 and mythic needs Rank 40', () => {
    const rng = new Rng(9); const n: Record<string, number> = {}; for (let i = 0; i < 20000; i++) { const r = rollRarity(rng, 1); n[r] = (n[r] ?? 0) + 1; }
    expect(n.common / 20000).toBeGreaterThan(0.57); expect(n.common / 20000).toBeLessThan(0.63); expect(n.rare / 20000).toBeGreaterThan(0.09); expect(n.mythic ?? 0).toBe(0);
  });
  it('items carry the right affix counts, uniques, and stack into mods', () => {
    const rng = new Rng(3); for (let i = 0; i < 300; i++) { const it = rollItem(rng, itemLevel(10), { rank: 50 }); const [a, b] = RARITIES[it.rarity].affixes; expect(it.affixes.length).toBeGreaterThanOrEqual(Math.min(a, 1)); expect(it.affixes.length).toBeLessThanOrEqual(b); if (it.rarity === 'legendary') expect(it.unique).toBeTruthy(); expect(new Set(it.affixes.map(x => x.id)).size).toBe(it.affixes.length); }
    const it = rollItem(new Rng(5), 30, { min: 'epic' }); const m = itemMods([it]); const tot = it.affixes.length; expect(tot).toBeGreaterThanOrEqual(3);
    const lvl = { ...it, level: 5 }; const m5 = itemMods([lvl]); const a0 = it.affixes[0].id; expect((m5[a0] as number) - (a0.endsWith('Mul') ? 1 : 0)).toBeCloseTo(((m[a0] as number) - (a0.endsWith('Mul') ? 1 : 0)) * 1.33, 5);
  });
  it('bosses drop Rare+, elites ~25%', () => {
    const rng = new Rng(11); let e = 0; for (let i = 0; i < 4000; i++) if (dropFor(rng, 'elite', 20, 1, 'natalie')) e++; expect(e / 4000).toBeGreaterThan(0.22); expect(e / 4000).toBeLessThan(0.28);
    for (let i = 0; i < 50; i++) expect(RARITY_ORDER.indexOf(dropFor(rng, 'boss', 25, 1, 'christian')!.rarity)).toBeGreaterThanOrEqual(2);
  });
  it('forge costs scale 1.35× per level and rerolls double, one affix locked', () => {
    const it = rollItem(new Rng(2), 20, { min: 'rare' }); const c0 = upgradeCost(it).silver; it.level = 1; expect(upgradeCost(it).silver / c0).toBeCloseTo(1.35, 1);
    expect(rerollCost(it).silver).toBe(150); expect(rerollAffix(new Rng(4), it, 0)).toBe(true); expect(rerollCost(it).silver).toBe(300); expect(rerollAffix(new Rng(4), it, 1)).toBe(false);
    expect(baseValue(it)).toBeGreaterThan(0);
  });
});
