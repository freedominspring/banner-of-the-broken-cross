import { describe, it, expect } from 'vitest';
import { playtestRun } from '../../src/game/playtest';
import { SKILLED, AVERAGE } from '../../src/game/bot';
import type { HeroId } from '../../src/game/data/heroes';
const env = (globalThis as any).process?.env ?? {};
export const ON = !!env.PLAYTEST; const SEEDS = Number(env.PLAYTEST_SEEDS ?? 6);
export function heroPlaytest(hero: HeroId) {
  describe.skipIf(!ON)(`playtest ${hero}`, () => {
    it(`${hero}: ${SEEDS} skilled + ${Math.ceil(SEEDS / 2)} average seeds to round 10`, async () => {
      const runs = [];
      for (let s = 1; s <= SEEDS; s++) runs.push(playtestRun({ hero, seed: 1000 + s * 17, skill: SKILLED, skillName: 'skilled', maxRounds: 10 }).run);
      for (let s = 1; s <= Math.ceil(SEEDS / 2); s++) runs.push(playtestRun({ hero, seed: 5000 + s * 31, skill: AVERAGE, skillName: 'average', maxRounds: 10 }).run);
      const fs = await import('node:fs' as string); const dir = env.PLAYTEST_OUT ?? '/tmp/playtest'; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${dir}/${hero}.json`, JSON.stringify(runs, null, 1));
      for (const r of runs) { expect(r.nanErr).toBe(''); expect(r.softlock).toBe(''); }
    }, 60 * 60 * 1000);
  });
}
