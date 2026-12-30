import { expect, it } from 'vitest';
import { SKILLED } from '../../src/game/bot';
import { newProfile } from '../../src/game/meta/save';
import { createWeaponItem } from '../../src/game/meta/carried-weapons';
import { playtestRun, type PlaytestOptions } from '../../src/game/playtest';

const enabled = !!(globalThis as { process?: { env: { BANNER_TOWER_PLAYTEST?: string } } }).process?.env.BANNER_TOWER_PLAYTEST;
const brackets = [[1, 2, 160], [1, 5, 340], [9, 9, 100], [10, 10, 100], [11, 11, 100], [12, 12, 100], [20, 20, 100]] as const;
for (const [startRound, maxRounds, maxTime] of brackets) {
  it.skipIf(!enabled)(`shipped Tower waves ${startRound}–${maxRounds} · fresh and invested solo and co-op`, () => {
    const observations = [];
    for (const invested of [false, true]) for (const coop of [false, true]) {
      const profile = newProfile(Date.UTC(2026, 10, 25));
      if (invested) {
        profile.rank = startRound >= 9 ? 18 : 8;
        profile.arts.push('art_gun1', 'art_gun2');
        Object.assign(profile.heroes.christian, startRound >= 9
          ? { level: 12, attributes: { hp: 5, magic: 0, damage: 5, speed: 1 } }
          : { level: 8, attributes: { hp: 3, magic: 0, damage: 4, speed: 0 } });
      }
      const guest = coop ? { hero: 'natalie' as const, profile: newProfile(Date.UTC(2026, 10, 25)) } : undefined;
      const { run } = playtestRun({ arena: 'tower', hero: 'christian', seed: 1049, difficulty: 'warden', startRound, maxRounds, maxTime, skill: SKILLED, profile, guest });
      expect(run.roundReached).toBeGreaterThanOrEqual(startRound);
      expect(run.nanErr).toBe('');
      expect(run.softlock).toBe('');
      observations.push({ startRound, maxRounds, invested, coop, reached: run.roundReached,
        cleared: run.roundsSurvived, outcome: run.outcome, seconds: run.time, kills: run.kills, valor: run.grossValor,
        silver: run.killSilver, damage: run.damageByStyle, taken: run.dmgTaken, purchases: run.purchases, floors: run.floors,
        ...(startRound === 1 ? { bankedXp: run.bankedXp, guestXp: run.guestXp } : {}) });
    }
    console.table(observations);
  }, 240_000);
}

// Later brackets start at the chosen wave on the entry floor. Carry comes from
// the Archive through GameplayInventory, the same path used when starting a run.
const lateWaves = [
  { seed: 2718, wave: 12, hero: 'wayward', difficulty: 'warden', melee: 'silver_blade', ranged: 'service_pistol' },
  { seed: 3407, wave: 16, hero: 'natalie', guest: 'christian', difficulty: 'pilgrim', melee: 'warden_sword', ranged: 'arc_repeater' },
  { seed: 7043, wave: 20, hero: 'christian', guest: 'wayward', difficulty: 'vigil', melee: 'iron_maul', ranged: 'checkpoint_shotgun' },
] as const satisfies readonly {
  seed: number; wave: number; hero: PlaytestOptions['hero']; guest?: PlaytestOptions['hero'];
  difficulty: PlaytestOptions['difficulty']; melee: string; ranged: string;
}[];

for (const scenario of lateWaves) {
  it.skipIf(!enabled)(`shipped Tower wave ${scenario.wave} · ${scenario.hero} on ${scenario.difficulty}`, () => {
    const observations = [];
    for (const invested of [false, true]) {
      const profile = newProfile(Date.UTC(2026, 10, 25));
      const { hero, seed, wave, difficulty, melee, ranged } = scenario;
      if (invested) {
        profile.rank = 18;
        profile.arts.push('art_gun1', 'art_gun2');
        Object.assign(profile.heroes[hero], {
          level: 12,
          attributes: { hp: 4, magic: hero === 'natalie' ? 3 : 0, damage: hero === 'natalie' ? 3 : 6, speed: 1 },
        });
        for (const [slot, weapon] of ([melee, ranged] as const).entries()) {
          const item = createWeaponItem(weapon, hero, { uid: `playtest-${seed}-${weapon}`, tier: 1 })!;
          item.weapon!.heldSlot = slot === 0 ? 0 : 1;
          profile.stash.push(item);
        }
      }
      const guest = 'guest' in scenario ? { hero: scenario.guest, profile: newProfile(Date.UTC(2026, 10, 25)) } : undefined;
      const { run } = playtestRun({ arena: 'tower', hero, seed, difficulty, profile, guest,
        startRound: wave, maxRounds: wave, maxTime: 150, skill: SKILLED });
      expect(run.roundReached).toBe(wave);
      expect(run.nanErr).toBe('');
      expect(run.softlock).toBe('');
      if (invested) {
        expect(run.startingWeapons).toEqual(expect.arrayContaining([melee, ranged]));
        expect(Object.values(run.damageByStyle).reduce((sum, damage) => sum + damage, 0)).toBeGreaterThan(0);
      }
      observations.push({ hero, seed, wave, difficulty, invested, guest: guest?.hero, outcome: run.outcome,
        cleared: run.roundsSurvived, kills: run.kills, seconds: run.time, hpLeft: run.hpLeft, earnedValor: run.grossValor,
        silver: run.killSilver, damage: run.damageByStyle });
    }
    const [fresh, invested] = observations;
    expect(invested.kills).toBeGreaterThan(fresh.kills);
    expect(invested.earnedValor).toBeGreaterThan(fresh.earnedValor);
    console.table(observations);
  }, 240_000);
}

function investedRouteProfile(hero: PlaytestOptions['hero'], seed: number, melee: string, ranged: string) {
  const p = newProfile(Date.UTC(2026, 10, 25));
  p.rank = 25; p.belt.draught = 3; p.arts.push('art_gun1', 'art_gun2', 'art_gun3', 'art_finisher', 'art_stamina');
  Object.assign(p.heroes[hero], { level: 20, attributes: hero === 'natalie'
    ? { hp: 6, magic: 5, damage: 6, speed: 2 } : { hp: 7, magic: 1, damage: 9, speed: 2 } });
  for (const [index, id] of [melee, ranged].entries()) {
    const item = createWeaponItem(id, hero, { uid: `returning-${seed}-${hero}-${id}`, tier: 2 })!;
    item.weapon!.heldSlot = index === 0 ? 0 : 1;
    p.stash.push(item);
  }
  const items = [
    { slot: 'body', affixes: [{ id: 'hpMul', v: .2 }] },
    { slot: 'hands', affixes: [{ id: 'meleeDmg', v: .15 }, { id: 'gunDmg', v: .12 }] },
    { slot: 'head', affixes: [{ id: 'magicDmg', v: .16 }] },
    { slot: 'feet', affixes: [{ id: 'staminaMul', v: .14 }] },
  ] as const;
  for (const { slot, affixes } of items) {
    const uid = `returning-${seed}-${hero}-${slot}`;
    p.stash.push({ uid, owner: hero, name: `Archive ${slot}`, slot, rarity: 'rare', level: 3, rerolls: 0, ilvl: 34, affixes: affixes.map(a => ({ ...a })) });
    p.equipped[hero][slot] = uid;
  }
  return p;
}

it.skipIf(!enabled)('plays continuously from Wave 16 to the Masked Eight using Archive gear', () => {
  const observations = [];
  for (const [seed, difficulty] of [[3407, 'pilgrim'], [7043, 'warden']] as const) {
    const { run, sim } = playtestRun({ arena: 'tower', hero: 'natalie', seed, difficulty, startRound: 16, maxRounds: 20, maxTime: 1000,
      skill: SKILLED, profile: investedRouteProfile('natalie', seed, 'warden_sword', 'arc_repeater'),
      guest: { hero: 'christian', profile: investedRouteProfile('christian', seed, 'iron_maul', 'checkpoint_shotgun') },
    });
    expect(run.startingWeapons).toEqual(['warden_sword', 'arc_repeater']);
    expect(run.nanErr).toBe('');
    expect(run.softlock).toBe('');
    observations.push({ seed, difficulty, reached: run.roundReached, cleared: run.roundsSurvived, outcome: run.outcome,
      time: run.time, kills: run.kills, playerHp: run.hpLeft, masksLeft: run.roundReached === 20 ? sim.bossAlive : undefined, floors: run.floors });
  }
  console.table(observations);
}, 240_000);

it.skipIf(!enabled)('takes either paid stair and selects an Archive reward at the Bronze Doors', () => {
  const observations = [];
  for (const floor of [-1, 1] as const) {
    const seed = floor < 0 ? 7043 : 3407;
    const profile = investedRouteProfile('christian', seed, 'iron_maul', 'checkpoint_shotgun');
    const { run, sim } = playtestRun({ arena: 'tower', hero: 'christian', seed, difficulty: 'pilgrim',
      maxRounds: 5, maxTime: 500, skill: SKILLED, profile, towerPlan: { floor, extractAfter: 5 } });
    expect(run.nanErr).toBe('');
    expect(run.softlock).toBe('');
    observations.push({ floor, visited: run.floors, cleared: run.roundsSurvived, outcome: run.outcome, time: run.time,
      choice: sim.extractionMilestone, xp: run.bankedXp, silver: run.bankedSilver, valor: run.grossValor, contracts: sim.stats.contractsCompleted });
    expect(run.floors).toContain(floor);
    expect(run.outcome).toBe('extracted');
    expect(sim.extractionMilestone).toEqual({ round: 5, slot: 'body', rarity: 'uncommon' });
    expect(profile.stats.hordeExtractionClaims?.christian).toBe(5);
    expect(profile.stash.some(item => item.slot === 'body' && item.rarity === 'uncommon' && item.owner === 'christian')).toBe(true);
  }
  console.table(observations);
}, 240_000);
