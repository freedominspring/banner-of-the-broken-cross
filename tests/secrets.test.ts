// §17.2 Map Secrets in the Library (v0.9): the citation trail, the Flight-from-the-Flames defend round, Caiaphas's Strip, payouts.
import { describe, it, expect } from 'vitest';
import { Sim, type SimOptions } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { secretPrompts, SLIPS, READING_TABLE, STRIP_POS, stepSecret } from '../src/game/secrets';
import { wonderPool } from '../src/game/data/weapons';
import { newProfile } from '../src/game/meta/save';
import { simOptionsFor } from '../src/game/meta/loadout';
import { bankRun } from '../src/game/meta/rewards';
import codex from '../content/writing/codex.json';

const DT = 1 / 60;
const mk = (o: Partial<SimOptions> = {}) => { const s = new Sim({ hero: 'christian', seed: 9, godMode: true, ...o }); for (const d of s.arena.doors) d.open = true; return s; };
const at = (s: Sim, x: number, z: number) => { s.playerTf.x = x; s.playerTf.z = z; };
const prompt = (s: Sim, id: string) => secretPrompts(s).find(c => c.p.id.startsWith(id))?.p;

describe('Restoration by Dispersed Word', () => {
  it('the reading table starts the trail; each citation leads to the next slip; seven slips go back to the table', () => {
    const s = mk(); expect(prompt(s, 'secret_table')).toBeUndefined(); // not near it
    at(s, READING_TABLE[0], READING_TABLE[1] - 1.5); prompt(s, 'secret_table')!.run(); expect(s.secret.phase).toBe('trail');
    for (let i = 0; i < SLIPS.length; i++) {
      at(s, 0, 0); expect(prompt(s, 'secret_slip')).toBeUndefined();
      at(s, SLIPS[i].x, SLIPS[i].z); const p = prompt(s, 'secret_slip')!; expect(p.id).toBe('secret_slip_' + i); p.run();
    }
    expect(s.secret.phase).toBe('return');
  });
  it('the slips can only be laid down between rounds; the next round defends the table; surviving it completes the secret', () => {
    const s = mk(); s.secret.phase = 'return'; at(s, READING_TABLE[0], READING_TABLE[1] - 1.5);
    s.skipIntermission(); s.step(DT, emptyCommand()); expect(s.phase).toBe('combat');
    prompt(s, 'secret_return')!.run(); expect(s.secret.phase).toBe('return'); // denied mid-round
    s.endRound(); expect(s.phase).toBe('intermission'); prompt(s, 'secret_return')!.run(); expect(s.secret.phase).toBe('defend');
    expect(s.secret.tableMax).toBeGreaterThan(600); // scales with the round
    s.startRound(); expect(s.fireFront).not.toBeNull();
    s.endRound(); expect(s.secret.phase).toBe('done'); expect(s.stats.secrets).toContain('dispersed'); expect(s.fireFront).toBeNull();
    expect(wonderPool(s.stats.secrets)).toContain('catalog_chains');
  });
  it('the table burns if the hosts and the fire get to it, and the secret is lost for the run', () => {
    const s = mk(); s.secret.phase = 'defend'; s.secret.tableHp = 5; s.skipIntermission(); s.step(DT, emptyCommand());
    s.fireFront = { x: 0, z: READING_TABLE[1], dx: 0, dz: -1, t: 0, next: 0, width: 20 };
    for (let i = 0; i < 60; i++) stepSecret(s, DT);
    expect(s.secret.phase).toBe('failed'); expect(s.fireFront).toBeNull(); s.endRound(); expect(s.stats.secrets).not.toContain('dispersed');
  });
  it('profiles that finished it get no prompts, and Catalog Chains stays in the Catalogue', () => {
    const s = mk({ secretsDone: ['dispersed'] }); at(s, READING_TABLE[0], READING_TABLE[1] - 1.5); expect(prompt(s, 'secret_table')).toBeUndefined();
    expect(wonderPool([])).not.toContain('catalog_chains'); expect(wonderPool(['dispersed'])).toContain('catalog_chains');
  });
  it('idle secrets do not change a seeded run', () => {
    const a = mk(), b = mk(); a.skipIntermission(); b.skipIntermission();
    for (let i = 0; i < 600; i++) { a.step(DT, emptyCommand()); b.step(DT, emptyCommand()); }
    expect(a.kills).toBe(b.kills); expect(a.playerTf.x).toBe(b.playerTf.x);
  });
});

describe("Caiaphas's Strip", () => {
  it('can only be seen (and lifted) while revealed', () => {
    const s = mk(); at(s, STRIP_POS[0], STRIP_POS[1] + 1); expect(prompt(s, 'secret_strip')).toBeUndefined();
    s.player.saltT = 5; const p = prompt(s, 'secret_strip')!; p.run(); expect(s.stats.secrets).toContain('strip_library'); expect(prompt(s, 'secret_strip')).toBeUndefined();
  });
});

describe('payouts and persistence', () => {
  it('first completion grants the Dispersed Word skin and codex entries, once', () => {
    const p = newProfile(); const out = { hero: 'christian' as const, rounds: 8, kills: 100, extracted: false, difficulty: 'warden', bestCombo: 5, pack: [], salvaged: 0, secrets: ['dispersed', 'strip_library'] };
    const b = bankRun(p, out); expect(b.secrets).toEqual(['dispersed', 'strip_library']);
    expect(p.skins).toContain('bard_dispersed'); expect(p.codex).toContain('codex_feature_dispersed_word'); expect(p.codex).toContain('codex_feature_caiaphas_strip');
    expect(bankRun(p, out).secrets).toEqual([]); expect(p.secrets).toEqual(['dispersed', 'strip_library']);
    expect(simOptionsFor(p, 'christian').secretsDone).toEqual(['dispersed', 'strip_library']);
  });
  it('the codex entries exist', () => {
    const ids = (codex as { id: string }[]).map(e => e.id);
    for (const id of ['codex_feature_dispersed_word', 'codex_feature_caiaphas_strip', 'codex_enemy_orc_brute']) expect(ids).toContain(id);
  });
});
