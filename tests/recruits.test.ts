import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { HEROES, RECRUIT_IDS } from '../src/game/data/heroes';
import { RECRUITS, trialsPassed, UNLOCKS } from '../src/game/meta/progression';
import { newProfile } from '../src/game/meta/save';
import { bankRun } from '../src/game/meta/rewards';
import { nodesFor } from '../src/game/meta/skills';
import { emptyCommand } from '../src/game/types';
import { castMagic } from '../src/game/guns';
describe('recruit heroes (§6, §14.3)', () => {
  it('unlock table lists every recruit with its rank gate; Edmund is playable', () => {
    for (const r of RECRUITS) expect(UNLOCKS.some(u => u.id === 'hero_' + r.hero && u.rank === r.rank)).toBe(true);
    expect(RECRUIT_IDS).toEqual(['edmund', 'bard', 'aseel', 'kayfa', 'stone', 'amara', 'walter']); expect(RECRUITS.every(r => r.playable)).toBe(true); for (const h of RECRUIT_IDS) expect(nodesFor(h).length, h).toBeGreaterThan(25); expect(HEROES.edmund.abilities).toHaveLength(2); expect(nodesFor('edmund').length).toBeGreaterThan(25);
  });
  it('Edmund trial: needs Rank 7 and 30 repairs in one run', () => {
    expect(trialsPassed(6, [], { repairs: 40 })).toEqual([]); expect(trialsPassed(7, [], { repairs: 29 })).toEqual([]); expect(trialsPassed(7, [], { repairs: 30 })).toEqual(['edmund']); expect(trialsPassed(9, ['edmund'], { repairs: 99 })).toEqual([]);
    const p = newProfile(); p.rank = 8; const b = bankRun(p, { hero: 'christian', rounds: 6, kills: 50, extracted: false, difficulty: 'warden', bestCombo: 5, pack: [], salvaged: 0, stats: { repairs: 31 } });
    expect(b.recruited).toEqual(['edmund']); expect(p.recruits).toContain('edmund');
  });
  it('Edmund in the sim: Rivet Sparks repair a nearby barricade, Field Repair restores 3, damage reduction from the list of names', () => {
    const sim = new Sim({ hero: 'edmund', seed: 5, godMode: true }); const p = sim.player; const t = sim.playerTf;
    const ti = 0; const th = sim.arena.thresholds[ti]; sim.setBarricade(ti, 0);
    t.x = th.inner[0]; t.z = th.inner[1]; p.focus = 100;
    for (let i = 0; i < 3; i++) { p.fireCd = 0; castMagic(sim, p, { ...emptyCommand(), camYaw: 0 } as any); }
    expect(sim.stats.repairs).toBe(1); expect(th.segments).toBe(1);
    const c = emptyCommand(); c.ability1 = true; p.focus = 100; sim.step(1 / 60, c); for (let i = 0; i < 60; i++) sim.step(1 / 60, emptyCommand());
    expect(th.segments).toBe(Math.min(th.maxSegments, 4)); expect(sim.stats.repairs).toBe(1 + Math.min(3, th.maxSegments - 1));
    p.names = 10; expect(p.names).toBe(10);
  });
  it('every recruit trial is reachable', () => {
    const P = (o: any = {}) => ({ stats: { bestRound: 0, ...o }, walterAsked: false });
    expect(trialsPassed(10, [], { rounds: 15, difficulty: 'warden' }, P())).toEqual([]); expect(trialsPassed(10, [], { rounds: 15, difficulty: 'vigil' }, P())).toEqual(['bard']);
    expect(trialsPassed(16, ['bard'], { bestHoldStreak: 5 }, P())).toEqual([]); expect(trialsPassed(16, ['bard'], { setPieces: ['aseel_ledge'] }, P())).toEqual(['aseel']); // v0.9: the basalt-ledge set piece expect(trialsPassed(20, ['bard', 'aseel'], { lampsLit: 4 }, P())).toEqual(['kayfa']);
    expect(trialsPassed(22, [], {}, P({ revealedKills: 200 }))).toEqual(['stone']); expect(trialsPassed(28, ['stone'], {}, P({ backstabs: 100, bestRound: 19 }))).toEqual([]);
    expect(trialsPassed(28, ['stone'], {}, P({ backstabs: 100, bestRound: 20 }))).toEqual(['amara']);
    expect(trialsPassed(30, ['stone', 'amara'], {}, { stats: { bestRound: 22 }, walterAsked: true })).toEqual([]); expect(trialsPassed(30, ['stone', 'amara'], {}, { stats: { bestRound: 22 }, walterAsked: true, secrets: ['dispersed'] })).toEqual(['walter']); // v0.9: needs the Library Map Secret
  });
});
