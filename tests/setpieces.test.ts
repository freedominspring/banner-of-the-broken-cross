// §6 recruitment set pieces (v0.9): Aseel's Last Stand on the basalt ledge; Walter's trial needs the Library Map Secret.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { LEDGE, LINE, WAVES, LEDGE_GRACE } from '../src/game/setpieces';
import { RECRUITS } from '../src/game/meta/progression';
import { newProfile } from '../src/game/meta/save';
import { bankRun } from '../src/game/meta/rewards';

const DT = 1 / 60;
const mk = () => { const s = new Sim({ hero: 'christian', seed: 8, godMode: true, setPiece: 'aseel_ledge' }); s.playerTf.x = LEDGE.x; s.playerTf.z = LEDGE.z; return s; };
const begin = (s: Sim) => { s.skipIntermission(); s.step(DT, emptyCommand()); };
const clear = (s: Sim) => { for (const e of s.aliveEnemies()) s.world.destroy(e); s.world.flush(); s.endRound(); };

describe("Aseel's Last Stand", () => {
  it('the run opens with the eleven-sword Orc line instead of the director host', () => {
    const s = mk(); begin(s); const al = s.aliveEnemies(); expect(al.length).toBe(LINE); expect(s.spawned).toBe(s.toSpawn);
    for (const e of al) expect(s.world.get(e, 'enemy')!.def.faction).toBe('orc');
    for (let i = 0; i < 120; i++) s.step(DT, emptyCommand()); expect(s.aliveEnemies().length).toBeLessThanOrEqual(LINE);
  });
  it('holding the ledge through three waves completes the set piece and recruits Aseel', () => {
    const s = mk(); for (let w = 0; w < WAVES; w++) { begin(s); expect(s.setPiece.wave).toBe(w); if (w === 2) expect(s.aliveEnemies().some(e => s.world.get(e, 'enemy')!.elite)).toBe(true); clear(s); }
    expect(s.setPiece.phase).toBe('done'); expect(s.stats.setPieces).toEqual(['aseel_ledge']);
    begin(s); expect(s.toSpawn).toBeGreaterThan(LINE); // back to the normal director
    const p = newProfile(); p.rank = 16; const b = bankRun(p, { hero: 'christian', rounds: 3, kills: 33, extracted: false, difficulty: 'warden', bestCombo: 3, pack: [], salvaged: 0, setPieces: s.stats.setPieces });
    expect(b.recruited).toContain('aseel');
  });
  it('stepping off the ledge too long breaks the trial', () => {
    const s = mk(); begin(s); s.playerTf.x = LEDGE.x + 9; for (let i = 0; i < (LEDGE_GRACE + 0.5) * 60; i++) { s.playerTf.x = LEDGE.x + 9; s.step(DT, emptyCommand()); }
    expect(s.setPiece.phase).toBe('failed'); clear(s); expect(s.stats.setPieces).toEqual([]);
  });
  it('normal runs never see it', () => { const s = new Sim({ hero: 'christian', seed: 8 }); expect(s.setPiece.phase).toBe('idle'); begin(s); expect(s.toSpawn).toBeGreaterThan(LINE); });
  it("the old 'hold 5 rounds' proxy is gone", () => {
    const a = RECRUITS.find(r => r.hero === 'aseel')!; expect(a.proxy).toBeUndefined(); expect(a.check({ bestHoldStreak: 9 }, { stats: { bestRound: 0 } })).toBe(false);
    expect(a.check({ setPieces: ['aseel_ledge'] }, { stats: { bestRound: 0 } })).toBe(true);
  });
});
describe("Walter's trial", () => {
  it('needs the PERSON choice, the Library Map Secret and round 20', () => {
    const w = RECRUITS.find(r => r.hero === 'walter')!;
    expect(w.check({}, { stats: { bestRound: 25 }, walterAsked: true })).toBe(false);
    expect(w.check({}, { stats: { bestRound: 25 }, walterAsked: true, secrets: ['dispersed'] })).toBe(true);
    expect(w.check({}, { stats: { bestRound: 25 }, walterAsked: false, secrets: ['dispersed'] })).toBe(false);
  });
});
