// Seeded runs that once soft-locked (PLAYTEST=1): each must finish without a soft-lock.
import { describe, it, expect } from 'vitest';
import { playtestRun } from '../../src/game/playtest';
import { SKILLED } from '../../src/game/bot';
import { ON } from './shared';
describe.skipIf(!ON)('playtest regressions', () => {
  it('Aseel seed 1051 (round 5 Hound Night, walled-off alcove)', () => {
    const { run } = playtestRun({ hero: 'aseel', seed: 1051, skill: SKILLED, skillName: 'skilled', maxRounds: 10 });
    expect(run.softlock).toBe(''); expect(run.roundReached).toBeGreaterThan(5);
  }, 3600000);
});
