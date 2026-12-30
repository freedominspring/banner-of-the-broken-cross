// The Half-Moon Palm-Cut (unique relic, v0.9): a perfect dodge next to a companion gives both of you 3 s of invulnerability.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { playerTakeHit } from '../src/game/player';
import { compActor, compTf, hitCompanion, HALF_MOON_SECS } from '../src/game/companions';
import { UNIQUES } from '../src/game/meta/loot';

const mk = (uniques: string[]) => new Sim({ hero: 'christian', seed: 4, companions: [{ hero: 'natalie', level: 1 }], persistentBonus: { uniques } });
function perfectDodge(s: Sim, compDist: number) {
  const c = s.companions[0]; const t = compTf(s, c); t.x = s.playerTf.x + compDist; t.z = s.playerTf.z;
  s.player.state = 'dodge'; s.player.iframes = 0.2; s.player.perfectDodgeCd = 0;
  return playerTakeHit(s, null, 20, { fromX: s.playerTf.x + 1, fromZ: s.playerTf.z });
}
describe('The Half-Moon Palm-Cut', () => {
  it('is marked implemented', () => { expect(UNIQUES.find(u => u.id === 'half_moon')!.implemented).toBe(true); });
  it('a perfect dodge beside a companion makes both invulnerable for 3 s', () => {
    const s = mk(['half_moon']); expect(perfectDodge(s, 2)).toBe('dodged');
    const c = s.companions[0]; expect(c.invulnT).toBe(HALF_MOON_SECS); expect(s.player.iframes).toBeGreaterThanOrEqual(HALF_MOON_SECS);
    const hp = compActor(s, c).hp; hitCompanion(s, c, 50, 0, 0); expect(compActor(s, c).hp).toBe(hp);
    s.player.state = 'free'; const php = s.playerActor.hp; expect(playerTakeHit(s, null, 30, { fromX: 0, fromZ: 0 })).toBe('dodged'); expect(s.playerActor.hp).toBe(php);
  });
  it('needs the relic, and the companion close by', () => {
    const a = mk([]); perfectDodge(a, 2); expect(a.companions[0].invulnT).toBeLessThanOrEqual(0); expect(a.player.iframes).toBeLessThan(1);
    const b = mk(['half_moon']); perfectDodge(b, 9); expect(b.companions[0].invulnT).toBeLessThanOrEqual(0); expect(b.player.iframes).toBeLessThan(1);
  });
  it('wears off', () => {
    const s = mk(['half_moon']); perfectDodge(s, 2); s.skipIntermission(); for (let i = 0; i < 200; i++) s.step(1 / 60, emptyCommand());
    expect(s.companions[0].invulnT).toBeLessThan(0);
  });
});
