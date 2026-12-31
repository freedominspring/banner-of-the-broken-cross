import { it, expect } from 'vitest';
import { BattleTally } from '../src/game/battle-tally';
import { Sim } from '../src/game/sim';

it('keeps hero totals separate across swaps, guest changes, traps and ambient kills', () => {
  const tally = new BattleTally();
  const owner = { hero: 'christian' as const, companion: -1 };
  const partner = { ...owner, companion: 0, profileId: 'guest' };
  tally.join({ hero: 'natalie', companion: -1 });
  tally.record(owner, 'melee');
  tally.record(partner, 'gun');
  tally.record({ ...partner, companion: 1 }, 'magic');
  tally.record({ ...partner, profileId: 'replacement' }, 'other', true);
  tally.record(owner, 'other');
  tally.record({ ...owner, companion: 1 }, 'melee');
  const snapshot = tally.snapshot();
  expect(snapshot.map(r => [r.role, r.hero, r.melee, r.ranged, r.magic, r.other])).toEqual([
    ['P1', 'natalie', 0,0,0,0], ['P1', 'christian', 1,0,0,0],
    ['P2', 'christian', 0,1,1,0], ['P2', 'christian', 0,0,0,1],
    ['Ally', 'christian', 1,0,0,0], ['Arena', undefined, 0,0,0,1],
  ]);
  tally.record(owner, 'gun');
  expect(snapshot[1].ranged).toBe(0);
  expect(tally.snapshot()[1].ranged).toBe(1);
});

it('counts a death exactly once in the live sim', () => {
  const sim = new Sim({ hero: 'christian', seed: 7 });
  const foe = sim.spawnEnemy('orc_grunt', 0, 0);
  sim.killEnemy(foe, 'magic', 'burn');
  sim.killEnemy(foe, 'gun', 'headshot');
  expect(sim.battleTally.snapshot()).toEqual([{ role: 'P1', hero: 'christian', melee: 0, ranged: 0, magic: 1, other: 0 }]);
});
