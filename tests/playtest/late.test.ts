// Past round 10 the curve should bite: skilled bots allowed to play on to round 16.
import { describe, it, expect } from 'vitest';
import { playtestRun } from '../../src/game/playtest';
import { SKILLED } from '../../src/game/bot';
import { ON } from './shared';
const env = (globalThis as any).process?.env ?? {};
describe.skipIf(!ON)('late rounds', () => {
  it('skilled bots past round 10', async () => {
    const runs = [];
    for (const hero of ['christian', 'wayward', 'edmund'] as const) for (let s = 1; s <= 2; s++) runs.push(playtestRun({ hero, seed: 7000 + s * 23, skill: SKILLED, skillName: 'skilled', maxRounds: 16, maxTime: 60 * 90 }).run);
    const fs = await import('node:fs' as string); const dir = env.PLAYTEST_OUT ?? '/tmp/playtest'; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${dir}/late_rounds.json`, JSON.stringify(runs, null, 1));
    for (const r of runs) { expect(r.nanErr).toBe(''); expect(r.softlock).toBe(''); }
  }, 3 * 60 * 60 * 1000);
});
