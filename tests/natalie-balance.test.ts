// v0.9 Natalie balance (CEO-approved, §28.2). The parameters were picked from bot playtests (6 skilled seeds per variant);
// the PLAYTEST-gated tests/playtest/natalie.test.ts re-runs the full sweep. These pin the shipped behaviour.
import { describe, it, expect } from 'vitest';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { HEROES } from '../src/game/data/heroes';
import { NAT_TUNE } from '../src/game/player';

const mk = () => { const s = new Sim({ hero: 'natalie', seed: 3, demo: false }); s.skipIntermission(); s.step(1 / 60, emptyCommand()); return s; }; // mid-round (a cleared round would heal her)
const press = (s: Sim, c: object, frames = 2) => { for (let i = 0; i < frames; i++) s.step(1 / 60, { ...emptyCommand(), ...c }); for (let i = 0; i < 10; i++) s.step(1 / 60, emptyCommand()); };

describe('Natalie v0.9 balance', () => {
  it('120 HP and the shipped knobs', () => {
    expect(HEROES.natalie.hp).toBe(120); expect(NAT_TUNE).toEqual({ stepIframes: 0.35, overloadCost: 0.02, overloadFloor: 0.5, ward: 45 });
  });
  it('Overload costs 2% and never takes her below half health', () => {
    const s = mk(); const a = s.playerActor; s.player.radiance = 150; a.hp = a.maxHp; press(s, { ability1: true });
    expect(s.stats.selfDamage).toBeCloseTo(a.maxHp * 0.02, 1);
    const t = mk(); const b = t.playerActor; t.player.radiance = 150; b.hp = b.maxHp * 0.45; press(t, { ability1: true }); expect(t.stats.selfDamage).toBe(0);
  });
  it('the Lothen Circle raises a 45-point Radiance Ward', () => {
    const s = mk(); s.player.radiance = 60; s.step(1 / 60, { ...emptyCommand(), ability1: true }); expect(s.player.mercyShield).toBeGreaterThan(40);
  });
});
