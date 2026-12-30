// Economy pass (§13.5): bank a string of bot runs into one profile and check the sources against the sinks.
import { describe, it, expect } from 'vitest';
import { economyPass } from '../../src/game/playtest';
import { SKILLED, AVERAGE } from '../../src/game/bot';
import { price } from '../../src/game/meta/market';
import { upgradeCost } from '../../src/game/meta/loot';
import { ARTS } from '../../src/game/meta/skills';
import { ON } from './shared';
const env = (globalThis as any).process?.env ?? {};
describe.skipIf(!ON)('economy', () => {
  it('Silver income stays proportionate to sinks; prices do not drift upward', async () => {
    const N = Number(env.PLAYTEST_ECON ?? 10); const heroes = ['christian', 'wayward', 'natalie', 'edmund'] as const;
    const runs = Array.from({ length: N }, (_, i) => ({ hero: heroes[i % 4], seed: 9000 + i * 13, skill: i % 3 === 2 ? AVERAGE : SKILLED, maxRounds: 8 }));
    const { profile: p, traj } = economyPass(runs);
    const probe = p.stash[0]; const demandPrices = probe ? [price(p, probe)] : [];
    const earned = traj.reduce((s, t) => s + t.earned, 0); const perRun = earned / N;
    const artsTotal = ARTS.reduce((s, a) => s + a.silver, 0); const forge = probe ? upgradeCost({ ...probe, level: 0 }).silver : 0;
    const report = { runs: N, rank: p.rank, silver: p.silver, perRun: Math.round(perRun), stash: p.stash.length, dust: p.dust, artsTotal, forgeFirst: forge, runsToAllArts: +(artsTotal / perRun).toFixed(1), demand: p.market.demand, traj, demandPrices };
    const fs = await import('node:fs' as string); const dir = env.PLAYTEST_OUT ?? '/tmp/playtest'; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${dir}/economy.json`, JSON.stringify(report, null, 1));
    // no inflation: every demand multiplier stays in its clamp, per-run income is a small fraction of the long sinks
    for (const v of Object.values(p.market.demand)) { expect(v).toBeGreaterThanOrEqual(0.5); expect(v).toBeLessThanOrEqual(2); }
    expect(report.runsToAllArts).toBeGreaterThan(8);
    expect(p.stash.length).toBeLessThan(N * 6);
  }, 3 * 60 * 60 * 1000);
});
