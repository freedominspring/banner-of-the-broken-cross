// v0.9 recruit parity pass (§28.10). Parameters picked from bot playtests (6 skilled seeds per variant); these pin them.
import { describe, it, expect } from 'vitest';
import { HEROES } from '../src/game/data/heroes';
import { RECRUIT_TUNE, recruitDefense } from '../src/game/recruits';

describe('recruit parity (Amara, Kayfa, Stone)', () => {
  it('ships the tuned HP and damage-taken multipliers', () => {
    expect([HEROES.amara.hp, HEROES.kayfa.hp, HEROES.stone.hp]).toEqual([140, 135, 135]);
    expect(RECRUIT_TUNE).toEqual({ amara: { dr: 0.7 }, kayfa: { dr: 0.8 }, stone: { dr: 0.85 } });
  });
  it('the multiplier applies to incoming damage, and only for those three', () => {
    const p = (hero: string) => ({ hero, ultT: 0 }) as any;
    expect(recruitDefense(p('amara'), 100)).toBeCloseTo(70); expect(recruitDefense(p('kayfa'), 100)).toBeCloseTo(80);
    expect(recruitDefense(p('stone'), 100)).toBeCloseTo(85); expect(recruitDefense(p('christian'), 100)).toBe(100);
  });
});
