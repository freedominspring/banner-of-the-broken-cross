// §16 Omens (v0.9): run modifiers that stack for reward, with the optional Hardcore Pilgrim mode.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { OMENS, omenMul, sanitizeOmens, omenTiers, omenEffects } from '../src/game/meta/omens';
import { newProfile, migrate } from '../src/game/meta/save';
import { simOptionsFor } from '../src/game/meta/loadout';
import { bankRun } from '../src/game/meta/rewards';
import { runScore } from '../src/game/meta/leaderboard';
const DT = 1 / 60;
const start = (omens: string[], seed = 5) => { const s = new Sim({ hero: 'christian', seed, godMode: true, omens }); s.skipIntermission(); s.step(DT, emptyCommand()); return s; };

describe('Omens: the table', () => {
  it('has all seven Tier I Omens with their rewards, and stacks additively', () => {
    expect(OMENS.filter(o => o.tier === 1).map(o => [o.name, o.reward])).toEqual([['The Lamp Is Failing', 0.1], ['Endless Brethren', 0.15], ['The Forgetting', 0.1], ['Masks in the Stacks', 0.15], ['No Bread Shared', 0.2], ['The Eight Unbound', 0.15], ['Hardcore Pilgrim', 0.35]]);
    expect(omenMul(['hardcore', 'no_bread'])).toBeCloseTo(1.55); expect(omenMul([])).toBe(1);
  });
  it('Tier I opens at Rank 15, Tier II at 45; a Tier II Omen replaces its Tier I form; unknown ids are dropped', () => {
    expect([14, 15, 44, 45].map(omenTiers)).toEqual([0, 1, 1, 2]);
    expect(sanitizeOmens(['hardcore'], 14)).toEqual([]); expect(sanitizeOmens(['hardcore', 'bogus'], 15)).toEqual(['hardcore']);
    expect(sanitizeOmens(['endless_brethren_2'], 30)).toEqual([]); expect(sanitizeOmens(['endless_brethren', 'endless_brethren_2'], 45)).toEqual(['endless_brethren_2']);
  });
  it('the profile carries them into the run, gated by Rank', () => {
    const p = newProfile(1); p.omens = ['hardcore', 'forgetting']; expect(simOptionsFor(p, 'christian').omens).toEqual([]);
    p.rank = 15; expect(simOptionsFor(p, 'christian').omens).toEqual(['forgetting', 'hardcore']);
    expect(migrate({ ...p, omens: 'junk' }).omens).toEqual([]);
  });
});

describe('Omens: effects in the run', () => {
  it('Endless Brethren adds 25% (II: 50%) to the Orc share of a round', () => {
    const a = start([]), b = start(['endless_brethren']), c = start(['endless_brethren_2']);
    expect(b.factionBudget.orc).toBe(a.factionBudget.orc + Math.round(a.factionBudget.orc * 0.25)); expect(b.toSpawn - a.toSpawn).toBe(b.factionBudget.orc - a.factionBudget.orc);
    expect(c.factionBudget.orc).toBe(a.factionBudget.orc + Math.round(a.factionBudget.orc * 0.5)); expect(b.factionBudget.servant).toBe(a.factionBudget.servant);
  });
  it('Masks in the Stacks brings Masked Servants before round 7', () => {
    const s = start(['masks'], 12); let masks = 0;
    for (let i = 0; i < 1500 && s.spawned < s.toSpawn; i++) { s.spawnFromDirector(); }
    for (const e of s.world.query('enemy')) if (s.world.get(e, 'enemy')!.def.id === 'masked_servant') masks++;
    expect(s.round).toBeLessThan(7); expect(masks).toBeGreaterThan(0);
  });
  it('The Lamp Is Failing turns your Lamps off for the last 5 s of each minute, then back on', () => {
    const s = start(['lamp_failing']); s.player.lamps = ['bread', 'eastern'] as never; s.time = 54; s.step(DT, emptyCommand()); expect(s.player.lamps.length).toBe(2);
    s.time = 55.5; s.step(DT, emptyCommand()); expect(s.player.lamps.length).toBe(0);
    s.time = 60.5; s.step(DT, emptyCommand()); expect(s.player.lamps).toEqual(['bread', 'eastern']);
  });
  it('No Bread Shared halves health drops (II: a quarter)', () => {
    expect(omenEffects(['no_bread']).healMul).toBe(0.5); expect(omenEffects(['no_bread_2']).healMul).toBe(0.25);
    const drops = (omens: string[]) => { const s = start(omens, 3); let n = 0; for (let i = 0; i < 1500; i++) { const e = s.spawnEnemy('orc_grunt', 0, 0); s.killEnemy(e, 'melee', 'melee'); } for (const e of s.world.query('pickup')) if (s.world.get(e, 'pickup')!.kind === 'health') n++; return n; };
    const base = drops([]), half = drops(['no_bread']); expect(half).toBeLessThan(base * 0.7); expect(half).toBeGreaterThan(base * 0.3);
  });
  it('The Forgetting is flagged for the client (no map)', () => { expect(start(['forgetting']).omen.noMap).toBe(true); });
  it('Hardcore Pilgrim: the Pack is lost on death but kept on extraction', () => {
    const it = { uid: 'x', name: 'Test Relic', slot: 'relic', rarity: 'rare', ilvl: 5, affixes: [], level: 0 } as never;
    const a = start(['hardcore']); a.pack.push(it); a.finish('dead'); expect(a.pack.length).toBe(0); expect(a.hardcoreLost).toBe(1);
    const b = start(['hardcore']); b.pack.push(it); b.finish('extracted'); expect(b.pack.length).toBe(1);
    const c = start([]); c.pack.push(it); c.finish('dead'); expect(c.pack.length).toBe(1);
  });
});

describe('Omens: rewards and score', () => {
  it('multiply banked XP and Silver and the leaderboard score, and are recorded on the entry', () => {
    const run = { hero: 'christian' as const, rounds: 8, kills: 200, extracted: false, difficulty: 'warden', bestCombo: 10, pack: [], salvaged: 0, now: 1 };
    const a = newProfile(1); a.stats.bestRound = 99; const ba = bankRun(a, run);
    const b = newProfile(1); b.stats.bestRound = 99; const bb = bankRun(b, { ...run, omens: ['hardcore', 'masks'] });
    expect(bb.xp / ba.xp).toBeCloseTo(1.5, 2); expect(bb.leaderboard.entry.omens).toEqual(['hardcore', 'masks']);
    expect(runScore({ round: 8, kills: 200, bestCombo: 10, extracted: false, difficulty: 'warden', omens: ['hardcore'] })).toBe(Math.round(runScore({ round: 8, kills: 200, bestCombo: 10, extracted: false, difficulty: 'warden' }) * 1.35));
  });
});
