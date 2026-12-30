// v0.8 ENDLESS horde: no final round, curves rise forever, the Masked Eight recur harder, late rounds stay stable.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { PlaytestBot, SKILLED } from '../src/game/bot';
import { totalEnemies, maxAlive, hpMult, dmgMult, speedMult, eliteChance, bruteWeight, isBossRound, bossExtra } from '../src/game/data/rounds';
import { newProfile } from '../src/game/meta/save';
import { bankRun } from '../src/game/meta/rewards';
const clearRound = (s: Sim) => {
  const stagedMasks = s.special === 'masked_eight' && s.round >= 20;
  if (!stagedMasks) s.spawned = s.toSpawn;
  for (let i = 0; i < (stagedMasks ? 60 * 60 : 120) && s.phase === 'combat'; i++) {
    for (const e of s.aliveEnemies()) {
      if (stagedMasks) s.killEnemy(e, 'other', 'test');
      else s.world.destroy(e);
    }
    s.hitstop = 0;
    s.step(1 / 60, emptyCommand());
  }
};
describe('endless horde', () => {
  it('gives the opening round an onboarding grace period, then resumes the rising curve', () => {
    expect(hpMult(1)).toBeLessThan(hpMult(2)); expect(hpMult(10)).toBeGreaterThan(hpMult(2));
    const s = new Sim({ hero: 'natalie', seed: 12 }); s.skipIntermission(); s.step(1 / 60, emptyCommand());
    const e = s.spawnEnemy('orc_grunt', s.playerTf.x + 2, s.playerTf.z); const before = s.playerActor.maxHp;
    expect(s.damageEnemy(e, 14, { source: 'melee', fromX: s.playerTf.x, fromZ: s.playerTf.z })).toBe(true);
    expect(s.playerActor.maxHp).toBeGreaterThan(0); expect(before).toBeGreaterThan(0);
  });
  it('every curve rises without a ceiling and stays finite (rounds 1–2000)', () => {
    for (let r = 2; r <= 2000; r++) {
      for (const f of [totalEnemies, hpMult, dmgMult, speedMult, bruteWeight]) { expect(Number.isFinite(f(r)), `${f.name}(${r})`).toBe(true); expect(f(r), `${f.name}(${r})`).toBeGreaterThanOrEqual(f(r - 1)); }
      expect(eliteChance(r)).toBeLessThan(1); expect(eliteChance(r)).toBeGreaterThanOrEqual(eliteChance(r - 1));
      expect(maxAlive(r)).toBeLessThanOrEqual(44); // the only cap: bodies on the floor at once
    }
    expect(hpMult(50)).toBeGreaterThan(hpMult(40) * 2); expect(dmgMult(100)).toBeGreaterThan(dmgMult(50)); expect(speedMult(200)).toBeGreaterThan(speedMult(100));
    expect(totalEnemies(100)).toBeGreaterThan(totalEnemies(50)); expect(eliteChance(100)).toBeGreaterThan(eliteChance(50));
  });
  it('no final round: the run keeps going past the old demo cap (12)', () => {
    const s = new Sim({ hero: 'christian', seed: 3, godMode: true, startRound: 11 });
    s.skipIntermission(); s.step(1 / 60, emptyCommand());
    for (let i = 0; i < 4; i++) { clearRound(s); expect(s.outcome).toBeNull(); expect(s.phase).toBe('intermission'); s.skipIntermission(); s.step(1 / 60, emptyCommand()); }
    expect(s.round).toBe(15); expect(s.phase).toBe('combat');
  });
  it('the Masked Eight recur every 10th round and harder each time', () => {
    const pools: number[] = [];
    for (const r of [10, 20, 30, 50]) { expect(isBossRound(r)).toBe(true); const s = new Sim({ hero: 'wayward', seed: 4, godMode: true, startRound: r }); s.skipIntermission(); s.step(1 / 60, emptyCommand()); expect(s.special).toBe('masked_eight'); pools.push(s.bossMax); }
    for (let i = 1; i < pools.length; i++) expect(pools[i]).toBeGreaterThan(pools[i - 1]);
    expect(bossExtra(30)).toBeGreaterThan(bossExtra(20));
  });
  it('rewards scale with the round reached and a new best round pays a record bonus', () => {
    const p = newProfile(); const a = bankRun(p, { hero: 'christian', rounds: 10, kills: 200, extracted: false, difficulty: 'warden', bestCombo: 10, pack: [], salvaged: 0, now: Date.UTC(2026, 9, 4) } as any);
    const q = newProfile(); const b = bankRun(q, { hero: 'christian', rounds: 30, kills: 200, extracted: false, difficulty: 'warden', bestCombo: 10, pack: [], salvaged: 0, now: Date.UTC(2026, 9, 4) } as any);
    expect(b.silver).toBeGreaterThan(a.silver * 2); expect(b.xp).toBeGreaterThan(a.xp * 3); expect(a.record.rounds).toBe(10);
    const c = bankRun(q, { hero: 'christian', rounds: 30, kills: 200, extracted: false, difficulty: 'warden', bestCombo: 10, pack: [], salvaged: 0, now: Date.UTC(2026, 9, 5) } as any); expect(c.record.rounds).toBe(0); expect(c.gold).toBe(120); expect(b.record.gold).toBe(1800); expect(b.gold).toBe(1920);
  });
  it('late rounds (50, 51, 60, 100) are stable: no NaN, bounded horde, bot keeps playing, step time sane', () => {
    for (const start of [50, 60, 100]) {
      const s = new Sim({ hero: 'christian', seed: 50 + start, godMode: true, startRound: start }); const bot = new PlaytestBot(SKILLED); s.skipIntermission();
      let worst = 0, total = 0, n = 0; const trace: string[] = [];
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < 60 * 40; i++) { const t0 = performance.now(); s.step(1 / 60, bot.command(s, 1 / 60)); s.drain(); const dtm = performance.now() - t0; total += dtm; n++; if (i > 60) worst = Math.max(worst, dtm); }
        const t = s.playerTf; expect(Number.isFinite(t.x) && Number.isFinite(t.z) && Number.isFinite(s.playerActor.hp) && Number.isFinite(s.valor), `round ${s.round}`).toBe(true);
        expect(s.aliveEnemies().length).toBeLessThanOrEqual(maxAlive(s.round) + 8);
        for (const e of s.aliveEnemies()) { const a = s.world.get(e, 'actor')!; expect(Number.isFinite(a.hp) && a.hp > 0 && Number.isFinite(s.world.get(e, 'enemy')!.dmg)).toBe(true); }
        expect(s.world.query('proj').length).toBeLessThan(400);
        trace.push(`pre ${s.round} ${s.phase} ${s.spawned}/${s.toSpawn}`); clearRound(s); trace.push(`clr ${s.round} ${s.phase} alive ${s.aliveEnemies().map(e => s.world.get(e, "enemy")!.def.id + ":" + s.world.get(e, "enemy")!.state).join(",")}`); s.skipIntermission(); s.step(1 / 60, emptyCommand()); trace.push(`nx ${s.round} ${s.phase}`);
      }
      expect(s.round, JSON.stringify(trace)).toBe(start + 2); expect(s.outcome).toBeNull();
      console.log(`round ${start}: mean ${(total / n).toFixed(2)} ms/step, worst ${worst.toFixed(1)} ms`);
      expect(total / n).toBeLessThan(12);
    }
  }, 600000);
});
describe('HUD counters (v0.8)', () => {
  it('enemies left counts the unspawned too (round total − kills) and run kills accumulate across rounds', () => {
    const s = new Sim({ hero: 'christian', seed: 9, godMode: true }); s.skipIntermission(); s.step(1 / 60, emptyCommand());
    expect(s.enemiesLeft()).toBe(s.toSpawn); const total = s.toSpawn;
    for (let i = 0; i < 600; i++) s.step(1 / 60, emptyCommand());
    expect(s.spawned).toBeLessThan(total); expect(s.enemiesLeft()).toBe(total - s.killsRound);
    let killed = 0; for (const e of s.aliveEnemies().slice(0, 3)) { s.damageEnemy(e, 1e6, { source: 'melee' }); killed++; }
    expect(s.kills).toBe(killed); expect(s.enemiesLeft()).toBe(total - killed);
    clearRound(s); expect(s.enemiesLeft()).toBe(0); s.skipIntermission(); s.step(1 / 60, emptyCommand());
    for (let i = 0; i < 240; i++) s.step(1 / 60, emptyCommand()); const k0 = s.kills; const two = s.aliveEnemies().slice(0, 2); expect(two.length).toBe(2); for (const e of two) s.damageEnemy(e, 1e6, { source: 'melee' }); expect(s.kills).toBe(k0 + 2); expect(k0).toBeGreaterThanOrEqual(killed);
  });
});
