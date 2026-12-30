import { afterEach, describe, expect, it, vi } from 'vitest';
import { Rng } from '../src/engine/math';
import { Sim } from '../src/game/sim';
import { CampaignSim } from '../src/game/campaign-sim';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor, FLOOR_HEIGHT, TOWER_FLOORS, towerPressure } from '../src/game/horde-tower-map';
import { ENEMIES, MASKS, type EnemyId, type MaskId } from '../src/game/data/enemies';
import { HERO_IDS, type HeroId } from '../src/game/data/heroes';
import { emptyCommand, type Projectile } from '../src/game/types';
import { applyCompanionLoadout, compTf, joinCoopCompanion, removeCompanion, spawnCompanions, stepCompanions } from '../src/game/companions';
import { spawnProj, stepRanged } from '../src/game/guns';
import { stepProjectiles, resolveDeflect } from '../src/game/projectiles';
import { stepEnemies } from '../src/game/enemy';
import { stepPlayer, giveWeapon } from '../src/game/player';
import { stepInteract, HOLD_TIME } from '../src/game/interact';
import { onPerfectParry } from '../src/game/talents';
import { recruitAlt } from '../src/game/recruits';
import { newProfile, migrate, saveProfile, loadProfile, exportProfile, importProfile, createSaveSlot, createProfileInSlot, loadSaveSlots } from '../src/game/meta/save';
import { RewardRecipients } from '../src/game/meta/reward-recipients';
import { bankRun } from '../src/game/meta/rewards';
import { buyItem, price, vendorStock } from '../src/game/meta/market';
import { baseValue, rollItem } from '../src/game/meta/loot';
import {
  enemySilver, exchangeSilver, SILVER_PER_GOLD, CAMPAIGN_GOODS,
  buyCampaignItem, sellCharacterItem,
  campaignInventory, grantCampaignItem, creditCharacterSilver,
} from '../src/game/meta/character-inventory';

const SEED = 0x51a7, NOW = 1_700_000_000_000;
const enemyIds = Object.keys(ENEMIES) as EnemyId[];
const floors = TOWER_FLOORS.map((_, i) => i - 4);
type Drop = { hero: HeroId; amount: number; companion: number };
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

function observe(sim: Sim) {
  const drops: Drop[] = [];
  sim.onSilverDrop = (hero, amount, companion) => drops.push({ hero, amount, companion });
  return drops;
}
function makeSim(hero: HeroId = 'christian') {
  const sim = new Sim({ hero, seed: SEED, godMode: true });
  sim.round = 5; // Avoid the opening-round instant-kill assist in ownership tests.
  return sim;
}
function target(sim: Sim, hp = 1, x = sim.playerTf.x, z = sim.playerTf.z + 1) {
  const e = sim.spawnEnemy('orc_grunt', x, z);
  sim.world.get(e, 'actor')!.hp = hp;
  sim.rebuildHash();
  return e;
}
function expectDrop(sim: Sim, drops: Drop[], hero: HeroId, companion = -1) {
  expect(drops).toHaveLength(1);
  expect(drops[0]).toMatchObject({ hero, companion });
  expect(Number.isSafeInteger(drops[0].amount)).toBe(true);
  expect(drops[0].amount).toBeGreaterThanOrEqual(1);
  expect(sim.silverEarned).toEqual({ [hero]: drops[0].amount });
  const events = sim.events.filter(e => e.t === 'silver');
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ hero, amount: drops[0].amount });
  expect(sim.events.filter(e => e.t === 'enemyDeath')).toHaveLength(1);
}
function onFloor(floor: number) {
  const sim = new HordeTowerSim({ hero: 'christian', seed: SEED, godMode: true });
  const arena = buildTowerFloor(floor, SEED);
  sim.floor = floor;
  sim.floors.set(floor, sim.newState(arena));
  sim.useArena(arena);
  sim.playerTf.y = sim.playerTf.py = floor * FLOOR_HEIGHT;
  // Exercise each requested archetype through the real tower spawn method,
  // while disabling its random replacement with a named floor variant.
  vi.spyOn(sim.rng, 'chance').mockReturnValue(false);
  return sim;
}

describe('enemy Silver distribution', () => {
  it.each([
    [0, 1], [.549999, 1], [.55, 2], [.849999, 2], [.85, 3], [.969999, 3], [.97, 5], [.999999, 5],
  ])('maps roll %s to %s Silver at round one', (roll, expected) => {
    const rng = new Rng(SEED), next = vi.spyOn(rng, 'next').mockReturnValue(roll);
    expect(enemySilver(rng, 1, false)).toBe(expected);
    expect(enemySilver(rng, 1, true)).toBe(expected * 3);
    expect(next).toHaveBeenCalledTimes(2);
  });
  it.each([-10, 0, 1, 2, 10, 31, 32, 1000])('guarantees bounded integer drops at round %i', round => {
    for (const elite of [false, true]) {
      const rng = new Rng(SEED);
      for (let n = 0; n < 512; n++) {
        const coins = enemySilver(rng, round, elite);
        expect(Number.isSafeInteger(coins)).toBe(true);
        expect(coins).toBeGreaterThanOrEqual(1);
        expect(coins).toBeLessThanOrEqual(elite ? 33 : 11);
      }
    }
  });
  it('caps round scaling and floors fractional rewards without losing the minimum', () => {
    const rng = new Rng(SEED);
    vi.spyOn(rng, 'next').mockReturnValue(.97);
    expect(enemySilver(rng, 2, true)).toBe(15);
    expect(enemySilver(rng, 31, false)).toBe(11);
    expect(enemySilver(rng, 10000, true)).toBe(33);
  });
  it('is reproducible and independent of combat and loot RNG', () => {
    const a = makeSim(), b = makeSim(), da = observe(a), db = observe(b);
    for (let i = 0; i < 80; i++) {
      for (let n = 0; n < i % 7; n++) { b.rng.next(); b.lootRng.next(); }
      a.killEnemy(target(a), 'other', 'trap');
      b.killEnemy(target(b), 'other', 'trap');
    }
    expect(da).toEqual(db);
    expect(a.silverEarned).toEqual(b.silverEarned);
  });
});

describe('guaranteed drops across modes and the complete enemy roster', () => {
  it.each(['legacy Horde', 'Campaign 1', 'Campaign 2'] as const)('%s pays every archetype and elite exactly once', mode => {
    const profile = newProfile(NOW), gold = profile.silver;
    const sim = mode === 'legacy Horde' ? makeSim() : new CampaignSim({
      hero: 'christian', seed: SEED, campaignMission: mode === 'Campaign 1' ? 1 : 2, campaignProfile: profile,
    });
    const drops = observe(sim);
    for (const id of enemyIds) for (const elite of [false, true]) {
      const before = drops.length, e = sim.spawnEnemy(id, sim.playerTf.x, sim.playerTf.z + 1, { elite });
      expect(sim.damageEnemy(e, 1e9, { source: 'other', ignoreBlock: true })).toBe(true);
      sim.killEnemy(e, 'magic', 'burn');
      expect(sim.damageEnemy(e, 1e9, { source: 'gun' })).toBe(false);
      expect(drops).toHaveLength(before + 1);
      expect(drops.at(-1)!.amount).toBeGreaterThanOrEqual(1);
      expect(drops.at(-1)!.hero).toBe(sim.player.hero);
    }
    expect(sim.kills).toBe(enemyIds.length * 2);
    expect(sim.events.filter(e => e.t === 'silver')).toHaveLength(sim.kills);
    expect(Object.values(sim.silverEarned).reduce((a, b) => a + b, 0)).toBe(drops.reduce((n, d) => n + d.amount, 0));
    expect(profile.silver).toBe(gold);
  });

  it.each(floors)('floor %i pays every archetype, elite and boss with its reward multiplier', floor => {
    const sim = onFloor(floor), drops = observe(sim), coins = new Rng((SEED ^ 0xc01a) >>> 0);
    sim.round = 10;
    for (const id of enemyIds) for (const elite of [false, true]) {
      const e = sim.spawnEnemy(id, 0, -10, { elite }), en = sim.world.get(e, 'enemy')!;
      expect(en.def.id).toBe(id);
      const expected = Math.max(1, Math.round(enemySilver(coins, sim.round, elite || !!en.def.elite || id === 'masked_eight') * 1.5 * towerPressure(floor).reward));
      sim.damageEnemy(e, 1e9, { source: 'other', ignoreBlock: true });
      expect(drops.at(-1)).toEqual({ hero: 'christian', companion: -1, amount: expected });
      sim.killEnemy(e, 'other', 'trap');
    }
    expect(drops).toHaveLength(enemyIds.length * 2);
    expect(sim.floorState.metrics.kills).toBe(drops.length);
    expect(sim.silverEarned.christian).toBe(drops.reduce((n, d) => n + d.amount, 0));
  });

  it.each(Object.keys(MASKS) as MaskId[])('the %s boss mask receives the elite Silver roll', mask => {
    const sim = makeSim(), drops = observe(sim), coins = new Rng((SEED ^ 0xc01a) >>> 0);
    const e = sim.spawnEnemy('masked_eight', sim.playerTf.x, sim.playerTf.z + 1, { mask });
    sim.damageEnemy(e, 1e9, { source: 'magic', ignoreBlock: true });
    expectDrop(sim, drops, 'christian');
    expect(drops[0].amount).toBe(enemySilver(coins, sim.round, true));
  });
  it.each(['pilgrim', 'warden', 'vigil', 'legend'] as const)('difficulty %s preserves the guaranteed Silver payout', difficulty => {
    const sim = new Sim({ hero: 'christian', seed: SEED, difficulty }), drops = observe(sim);
    const coins = new Rng((SEED ^ 0xc01a) >>> 0);
    sim.round = 10;
    for (const id of enemyIds) {
      const e = sim.spawnEnemy(id, sim.playerTf.x, sim.playerTf.z + 1);
      sim.damageEnemy(e, 1e9, { source: 'other', ignoreBlock: true });
      expect(drops.at(-1)!.amount).toBe(enemySilver(coins, sim.round, !!ENEMIES[id].elite || id === 'masked_eight'));
    }
  });
});

describe('Silver ownership and death idempotence', () => {
  it.each(HERO_IDS)('attributes an unassisted kill to %s', hero => {
    const sim = makeSim(hero), drops = observe(sim);
    sim.damageEnemy(target(sim), 1e6, { source: 'melee' });
    expectDrop(sim, drops, hero);
  });
  it.each(['melee', 'gun', 'magic', 'other'] as const)('%s final damage replaces the previous attacker', source => {
    const sim = makeSim(), drops = observe(sim), e = target(sim, 1000);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1 }]);
    sim.damageEnemy(e, 1, { source: 'melee' });
    expect(drops).toHaveLength(0);
    sim.damageEnemy(e, 1e6, { source, companion: sim.companions[0].slot });
    expectDrop(sim, drops, 'natalie', sim.companions[0].slot);
  });
  it.each([false, true])('real companion combat supplies the correct slot (human=%s)', human => {
    const sim = makeSim(), drops = observe(sim);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human }]);
    const c = sim.companions[0], t = compTf(sim, c);
    // Aim the human fixture down Natalie's offset Thread muzzle; the AI aims for itself.
    target(sim, 1, human ? t.x - .35 : t.x, t.z + (human ? 2 : 1));
    const command = { ...emptyCommand(), firePress: true, camYaw: 0 };
    // Step the real companion and projectile paths without starting the wave director.
    for (let i = 0; i < 120 && !drops.length; i++) {
      stepCompanions(sim, 1 / 60, emptyCommand(), i === 0 ? command : emptyCommand());
      stepProjectiles(sim, 1 / 60);
    }
    expectDrop(sim, drops, 'natalie', c.slot);
  });
  it('preserves the recorded burn owner across a hero switch and companion removal', () => {
    const sim = makeSim(), drops = observe(sim);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    const c = sim.companions[0], e = target(sim, 100), a = sim.world.get(e, 'actor')!;
    sim.damageEnemy(e, 1, { source: 'magic', companion: c.slot });
    a.burn = 2; a.burnDps = 1000;
    removeCompanion(sim, c.slot); sim.world.flush();
    sim.player.hero = 'wayward';
    sim.stepStatus(.2);
    expectDrop(sim, drops, 'natalie', c.slot);
    expect(sim.damageOwners.has(e)).toBe(false);
  });
  it('pays once for direct death, later damage, burn, corpse cleanup and stale entity IDs', () => {
    const sim = makeSim(), drops = observe(sim), e = target(sim);
    const a = sim.world.get(e, 'actor')!; a.burn = 2; a.burnDps = 1000;
    sim.damageEnemy(e, 1e6, { source: 'melee' });
    sim.killEnemy(e, 'other', 'trap');
    sim.damageEnemy(e, 1e6, { source: 'gun', hero: 'natalie' });
    sim.stepStatus(2); sim.world.flush();
    sim.killEnemy(e, 'magic', 'burn');
    expectDrop(sim, drops, 'christian');
    const next = target(sim);
    expect(next).not.toBe(e);
    sim.damageEnemy(e, 1e6, { source: 'gun' });
    expect(drops).toHaveLength(1);
    sim.damageEnemy(next, 1e6, { source: 'melee' });
    expect(drops).toHaveLength(2);
  });
  it('a real charred-shelves purchase kills and pays every crushed enemy', () => {
    const sim = makeSim(), drops = observe(sim), { x, z } = sim.playerTf;
    sim.valor = 10000;
    sim.interactables = [{ id: 'currency-trap', kind: 'trap', ref: 'charred_shelves', zone: sim.zones[0].id, x, z, radius: 3, cost: 100 }];
    for (const id of ['orc_grunt', 'hooded_servant', 'gray_hound'] as const) sim.spawnEnemy(id, x, z + 1);
    sim.rebuildHash();
    stepInteract(sim, HOLD_TIME + .01, { ...emptyCommand(), interactHeld: true });
    expect(drops).toHaveLength(3);
    expect(drops.every(d => d.hero === 'christian' && d.amount >= 1)).toBe(true);
    expect(sim.kills).toBe(3);
    expect(sim.valor).toBeGreaterThan(9900); // The trap spends Valor and kill rewards remain independent.
  });
  it.each(['fire', 'road'] as const)('%s hazard kills pay without any previous weapon hit', kind => {
    const sim = makeSim(), drops = observe(sim), e = target(sim);
    const t = sim.world.get(e, 'tf')!;
    sim.hazards.push({ kind, x: t.x, z: t.z - .5, r: 2, yaw: 0, len: 5, life: 3, maxLife: 3, dps: 100, team: 0 });
    sim.stepHazards(.1); sim.stepStatus(.2);
    expectDrop(sim, drops, 'christian');
  });
  it('a Borrowed Courier’s actual self-detonation still pays Silver', () => {
    const sim = makeSim(), drops = observe(sim);
    const e = sim.spawnEnemy('borrowed_courier', sim.playerTf.x, sim.playerTf.z + 1);
    const enemy = sim.world.get(e, 'enemy')!;
    enemy.state = 'windup'; enemy.t = 0;
    sim.rebuildHash(); stepEnemies(sim, .01);
    expectDrop(sim, drops, 'christian');
    expect(sim.hazards.some(h => h.kind === 'fire' && h.team === 1)).toBe(true);
    expect(sim.hazards.find(h => h.kind === 'fire')).toMatchObject({ team: 1 });
    expect(sim.hazards.find(h => h.kind === 'fire')!.ownerHero).toBeUndefined();
    expect(sim.hazards.find(h => h.kind === 'fire')!.spell).toBeUndefined();
  });
});

describe('delayed projectile Silver ownership', () => {
  it.each(floors)('floor %i resolves projectile collisions in its local height frame and pays the original caster', floor => {
    const sim = onFloor(floor), drops = observe(sim), e = target(sim), t = sim.world.get(e, 'tf')!;
    sim.round = 5; sim.phaseT = 100;
    sim.world.get(e, 'actor')!.stun = 1;
    spawnProj(sim, [t.x, floor * FLOOR_HEIGHT + 1, t.z - .1], [0, 0, 1], 1, { kind: 'ember', dmg: 1e6 });
    sim.player.hero = 'wayward';
    sim.step(.1, emptyCommand());
    expectDrop(sim, drops, 'christian');
  });
  it.each(['ember', 'garrow', 'gknife', 'thread', 'rubble', 'tankard'] as Projectile['kind'][])('%s retains its original hero after a switch', kind => {
    const sim = makeSim(), drops = observe(sim), e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, 1, t.z - .1], [0, 0, 1], 1, { kind, dmg: 1e6 });
    sim.player.hero = 'wayward';
    stepProjectiles(sim, .1);
    expectDrop(sim, drops, 'christian');
  });
  it('preserves a human P2 slot and hero even if their body is removed before impact', () => {
    const sim = makeSim(), drops = observe(sim);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    const c = sim.companions[0], e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, 1, t.z - .1], [0, 0, 1], 1, { kind: 'bolt', dmg: 1e6, owner: c.e, ownerHero: c.hero, ownerCompanion: c.slot });
    removeCompanion(sim, c.slot); sim.world.flush();
    stepProjectiles(sim, .1);
    expectDrop(sim, drops, 'natalie', c.slot);
  });
  it('chain damage pays the caster for both targets after a switch', () => {
    const sim = makeSim(), drops = observe(sim), e = target(sim), t = sim.world.get(e, 'tf')!;
    target(sim, 1, t.x + 2, t.z);
    const projectile = spawnProj(sim, [t.x, 1, t.z - .1], [0, 0, 1], 1, { kind: 'bolt', dmg: 1e6 });
    Object.assign(sim.world.get(projectile, 'proj')!, { chainTo: 1 });
    sim.player.hero = 'wayward';
    stepProjectiles(sim, .1);
    expect(drops).toHaveLength(2);
    expect(drops.every(d => d.hero === 'christian' && d.companion === -1)).toBe(true);
    expect(sim.silverEarned.wayward).toBeUndefined();
  });
  it.each(['rubble', 'tankard'] as const)('%s ground-impact splash pays its original caster', kind => {
    const sim = makeSim(), drops = observe(sim), e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, .06, t.z], [0, -1, 0], 1, { kind, dmg: 1e6 });
    sim.player.hero = 'wayward';
    stepProjectiles(sim, .1);
    expectDrop(sim, drops, 'christian');
  });
  it.each(['knife', 'Turn Aside', 'Send Back'] as const)('%s reflection pays the parrying hero after a later switch', reflection => {
    const sim = makeSim('wayward'), drops = observe(sim), enemy = target(sim), et = sim.world.get(enemy, 'tf')!;
    const e = spawnProj(sim, [sim.playerTf.x, 1, sim.playerTf.z], [0, 0, -1], 1, {
      kind: reflection === 'knife' ? 'knife' : 'sphere', dmg: 1e6, team: 1,
      owner: enemy, ownerHero: undefined, ownerCompanion: undefined, reflectable: true,
    });
    vi.spyOn(sim, 'hitPlayer').mockReturnValue('perfect');
    stepProjectiles(sim, .01);
    const pr = sim.world.get(e, 'proj')!, t = sim.world.get(e, 'tf')!;
    expect(pr.team).toBe(0);
    if (reflection !== 'knife') resolveDeflect(sim, e, pr, t, reflection === 'Send Back');
    // Position the returned shot immediately before contact, avoiding aim or
    // navigation noise while retaining the real reflection's ownership data.
    Object.assign(t, { x: et.x, y: 1, z: et.z - .1, vx: 0, vy: 0, vz: 1 });
    pr.homing = -1; pr.turn = 0;
    sim.player.hero = 'christian';
    stepProjectiles(sim, .1);
    expectDrop(sim, drops, 'wayward');
  });
});

describe('character Silver, profile Gold and shops', () => {
  it.each(HERO_IDS)('%s exchanges only their own Silver into profile Gold at 1:1', hero => {
    const p = newProfile(NOW);
    for (const h of HERO_IDS) p.heroes[h].silver = 23;
    const gold = p.silver;
    expect(SILVER_PER_GOLD).toBe(1);
    expect(exchangeSilver(p, hero, 10)).toBe(true);
    expect(p.silver).toBe(gold + 10);
    expect(p.heroes[hero].silver).toBe(13);
    for (const other of HERO_IDS.filter(h => h !== hero)) expect(p.heroes[other].silver).toBe(23);
    expect(exchangeSilver(p, hero, 13)).toBe(true);
    expect(p.heroes[hero].silver).toBe(0);
    expect(p.silver).toBe(gold + 23);
    expect(exchangeSilver(p, hero, 1)).toBe(false);
  });
  it.each([0, -1, .5, NaN, Infinity, -Infinity, 24])('rejects invalid or unaffordable exchange %s atomically', amount => {
    const p = newProfile(NOW); p.heroes.christian.silver = 23;
    const before = structuredClone(p);
    expect(exchangeSilver(p, 'christian', amount)).toBe(false);
    expect(p).toEqual(before);
  });
  it('a kill callback credits Silver once and does not mint profile Gold', () => {
    const sim = makeSim(), p = newProfile(NOW), gold = p.silver;
    const callback = vi.fn((hero: HeroId, amount: number) => { p.heroes[hero].silver += amount; });
    sim.onSilverDrop = callback;
    const e = target(sim); sim.damageEnemy(e, 1e6, { source: 'melee' }); sim.killEnemy(e, 'magic', 'burn');
    expect(callback).toHaveBeenCalledTimes(1);
    expect(p.heroes.christian.silver).toBe(sim.silverEarned.christian);
    expect(p.silver).toBe(gold);
    expect(exchangeSilver(p, 'christian', p.heroes.christian.silver)).toBe(true);
    expect(p.silver).toBe(gold + sim.silverEarned.christian!);
    expect(p.heroes.christian.silver).toBe(0);
  });
  it.each(CAMPAIGN_GOODS)('$id spends the buyer’s Silver and creates owned gear without Gold', good => {
    vi.useFakeTimers(); vi.setSystemTime(NOW); vi.spyOn(Math, 'random').mockReturnValue(.25);
    const p = newProfile(NOW), gold = p.silver;
    const story = campaignInventory(p, 'christian'); story.silver = good.price; p.heroes.natalie.silver = 99;
    expect(buyCampaignItem(p, 'christian', good.id)).toBe(true);
    expect(story.silver).toBe(0); expect(p.heroes.christian.silver).toBe(0);
    expect(p.heroes.natalie.silver).toBe(99);
    expect(p.silver).toBe(gold);
    expect(story.items).toHaveLength(1); expect(p.stash).toEqual([]);
    expect(story.items[0]).toMatchObject({ owner: 'christian', name: good.name, slot: good.slot, affixes: good.affixes });
    expect(story.items[0].affixes).not.toBe(good.affixes);
    const after = structuredClone(p);
    expect(buyCampaignItem(p, 'christian', good.id)).toBe(false);
    expect(buyCampaignItem(p, 'christian', 'missing')).toBe(false);
    expect(p).toEqual(after);
  });
  it('another character’s Silver and profile Gold cannot fund a Campaign shop purchase', () => {
    const p = newProfile(NOW); p.silver = 1e6; p.heroes.natalie.silver = 1e6;
    const before = structuredClone(p);
    expect(buyCampaignItem(p, 'christian', CAMPAIGN_GOODS[0].id)).toBe(false);
    expect(p).toEqual(before);
  });
  it('Archive vendors spend profile Gold after conversion and preserve both character purses', () => {
    const p = newProfile(NOW); p.rank = 5;
    const item = vendorStock(p)[0], cost = price(p, item);
    p.silver = 0; p.heroes.christian.silver = cost; p.heroes.natalie.silver = cost;
    expect(buyItem(p, item.uid)).toBe(false);
    expect(exchangeSilver(p, 'christian', cost)).toBe(true);
    expect(buyItem(p, item.uid)).toBe(true);
    expect(p.silver).toBe(0);
    expect(p.heroes.christian.silver).toBe(0);
    expect(p.heroes.natalie.silver).toBe(cost);
    expect(p.stash).toContain(item);
    expect(buyItem(p, item.uid)).toBe(false);
  });
  it('selling owned gear credits its character once, with the story-item confirmation intact', () => {
    const p = newProfile(NOW), gold = p.silver;
    const item = rollItem(new Rng(SEED), 5, { slot: 'hands' });
    item.owner = 'natalie'; item.campaign = { mission: 1, reward: 'currency-test', essential: true };
    const point = { mission: 1, scene: 0, beat: 0 }, context = { mode: 'campaign' as const, point }, story = campaignInventory(p, 'natalie');
    grantCampaignItem(p, 'natalie', item, point); story.equipped.hands = item.uid;
    expect(sellCharacterItem(p, 'christian', item.uid, true, [], context)).toBe(false);
    expect(sellCharacterItem(p, 'natalie', item.uid, false, [], context)).toBe(false);
    expect(sellCharacterItem(p, 'natalie', item.uid, true, [], context)).toBe(true);
    expect(story.silver).toBe(Math.max(1, Math.round(baseValue(item) * .25))); expect(p.heroes.natalie.silver).toBe(0);
    expect(p.heroes.christian.silver).toBe(0);
    expect(story.equipped.hands).toBeUndefined();
    expect(sellCharacterItem(p, 'natalie', item.uid, true, [], context)).toBe(false);
    expect(p.silver).toBe(gold);
  });
  it('banks Horde Silver separately from new-record and difficulty Gold', () => {
    const sim = makeSim(), p = newProfile(NOW), gold = p.silver;
    sim.onSilverDrop = (hero, amount) => { p.heroes[hero].silver += amount; };
    sim.damageEnemy(target(sim), 1e6, { source: 'melee' });
    const earned = p.heroes.christian.silver;
    expect(p.silver).toBe(gold);
    const banked = bankRun(p, { hero: 'christian', rounds: 1, kills: 1, extracted: false, difficulty: 'warden', bestCombo: 1, pack: [], salvaged: 0, now: NOW });
    expect(p.heroes.christian.silver).toBe(earned + banked.silver);
    expect(banked.record.gold).toBe(60);
    expect(banked.goldBreakdown).toEqual({ newRecords: 60, difficulty: 4, pilgrimage: 0, market: 0 });
    expect(banked.gold).toBe(64);
    expect(p.silver).toBe(gold + 64);
    expect(migrate(structuredClone(p)).heroes.christian.silver).toBe(p.heroes.christian.silver);
  });
  it('Campaign finish banks separate Silver and awards first-clear Gold once', () => {
    const p = newProfile(NOW), sim = new CampaignSim({ hero: 'christian', seed: SEED, campaignProfile: p }), gold = p.silver;
    sim.onSilverDrop = (hero, amount) => { creditCharacterSilver(p, hero, amount, 'campaign'); };
    sim.damageEnemy(target(sim), 1e6, { source: 'melee' });
    const earned = campaignInventory(p, sim.player.hero).silver;
    const banked = sim.rewards.finish(sim.player.hero, true, [], 0);
    expect(campaignInventory(p, sim.player.hero).silver).toBe(earned + banked.silver);
    expect(banked.gold).toBe(100);
    expect(p.silver).toBe(gold + 100);
    expect(sim.rewards.finish(sim.player.hero, true, [], 0)).toBe(banked);
    expect(campaignInventory(p, sim.player.hero).silver).toBe(earned + banked.silver);
    expect(p.heroes[sim.player.hero].silver).toBe(0);
    expect(p.silver).toBe(gold + 100);
  });
  it('save reload and BARBELO1 export preserve character purses and converted Gold', () => {
    vi.useFakeTimers(); vi.setSystemTime(NOW);
    const p = newProfile(NOW), gold = p.silver;
    p.heroes.christian.silver = 17; p.heroes.natalie.silver = 31;
    expect(exchangeSilver(p, 'christian', 10)).toBe(true);
    const values = new Map<string, string>();
    const store = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    saveProfile(p, store);
    for (const restored of [loadProfile(store), importProfile(exportProfile(p))!]) {
      expect(restored.silver).toBe(gold + 10);
      expect(restored.heroes.christian.silver).toBe(7);
      expect(restored.heroes.natalie.silver).toBe(31);
      expect(restored.profileId).toBe(p.profileId);
    }
  });
});

describe('burn source ownership and payout regressions', () => {
  it('a later non-burning hit must not steal a companion’s lethal burn', () => {
    const sim = makeSim(), drops = observe(sim);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1 }]);
    const c = sim.companions[0], e = target(sim, 100);
    sim.damageEnemy(e, 1, { source: 'magic', companion: c.slot });
    sim.applyBurn(e, 2, 1000, { hero: c.hero, companion: c.slot });
    sim.damageEnemy(e, 1, { source: 'melee' });
    sim.stepStatus(.2);
    expectDrop(sim, drops, 'natalie', c.slot);
  });
  it('Ember Parry burn must replace an earlier attacker with the parrying hero', () => {
    const sim = makeSim(), drops = observe(sim);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1 }]);
    const e = target(sim, 4);
    sim.damageEnemy(e, 1, { source: 'melee', companion: sim.companions[0].slot });
    sim.opts.skills.push('christian_ember_parry');
    onPerfectParry(sim, e);
    sim.stepStatus(.5);
    expectDrop(sim, drops, 'christian');
  });
  it('Bard’s fire line must retain the caster after a hero switch', () => {
    const sim = makeSim('bard'), drops = observe(sim);
    const e = target(sim, 1, sim.playerTf.x, sim.playerTf.z + 1.3);
    expect(recruitAlt(sim, sim.player, emptyCommand(), 1)).toBe(true);
    expect(sim.hazards.some(h => h.kind === 'fire')).toBe(true);
    sim.player.hero = 'christian';
    sim.stepHazards(.1); sim.stepStatus(.2);
    expect(sim.world.get(e, 'actor')!.dead).toBe(true);
    expectDrop(sim, drops, 'bard');
  });
  it('Remembered Road must retain Wayward’s burn credit after a hero switch', () => {
    const sim = makeSim('wayward'), drops = observe(sim);
    const e = target(sim, 1, sim.playerTf.x, sim.playerTf.z + 2);
    sim.player.tier = 3;
    stepPlayer(sim, .01, { ...emptyCommand(), ultimate: true });
    expect(sim.hazards.some(h => h.kind === 'road')).toBe(true);
    expect(sim.hazards.find(h => h.kind === 'road')).toMatchObject({ spell: 'wayward:ultimate', ownerHero: 'wayward', ownerCompanion: -1 });
    sim.player.hero = 'christian';
    sim.stepHazards(.1); sim.stepStatus(.2);
    expect(sim.world.get(e, 'actor')!.dead).toBe(true);
    expectDrop(sim, drops, 'wayward');
  });
  it('oil ground-impact fire must retain its projectile caster through the burn kill', () => {
    const sim = makeSim(), drops = observe(sim), e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, .06, t.z], [0, -1, 0], 1, { kind: 'oil', dmg: 1 });
    sim.player.hero = 'wayward';
    stepProjectiles(sim, .1); sim.world.flush();
    expect(sim.hazards.some(h => h.kind === 'fire')).toBe(true);
    sim.stepHazards(.1); sim.stepStatus(.2);
    expect(sim.world.get(e, 'actor')!.dead).toBe(true);
    expectDrop(sim, drops, 'christian');
  });
  it.each([false, true])('a weaker fire source must not steal the strongest active burn’s owner (reverse=%s)', reverse => {
    const sim = makeSim(), drops = observe(sim), e = target(sim, 100), t = sim.world.get(e, 'tf')!;
    spawnCompanions(sim, [{ hero: 'natalie', level: 1 }, { hero: 'wayward', level: 1 }]);
    const sources = [['natalie', 0, 1000], ['wayward', 1, 10]] as const;
    for (const [hero, slot, dps] of reverse ? [...sources].reverse() : sources) {
      sim.hazards.push({ kind: 'fire', x: t.x, z: t.z, r: 2, life: 3, maxLife: 3, dps, team: 0, ownerHero: hero, ownerCompanion: slot });
    }
    sim.stepHazards(.1); sim.stepStatus(.2);
    expect(sim.world.get(e, 'actor')!.dead).toBe(true);
    expectDrop(sim, drops, 'natalie', 0);
  });
  it('a kill callback must observe an already-dead enemy to prevent reentrant duplicate payment', () => {
    const sim = makeSim(), e = target(sim), drops: Drop[] = [];
    sim.onSilverDrop = (hero, amount, companion) => {
      expect(sim.world.get(e, 'actor')!.dead).toBe(true);
      drops.push({ hero, amount, companion });
      if (drops.length === 1) sim.killEnemy(e, 'other', 'trap');
    };
    sim.killEnemy(e, 'melee', 'light');
    expectDrop(sim, drops, 'christian');
  });
  it('equal-strength refreshes retain the first owner; stronger fire replaces them', () => {
    const sim = makeSim(), e = target(sim, 1000), a = sim.world.get(e, 'actor')!;
    sim.applyBurn(e, 1, 10, { hero: 'natalie', companion: 0 });
    sim.applyBurn(e, 2, 10, { hero: 'wayward', companion: 1 });
    expect(a.burnOwner).toEqual({ hero: 'natalie', companion: 0 });
    expect(a.burn).toBe(2);
    sim.applyBurn(e, 1, 20, { hero: 'wayward', companion: 1 });
    expect(a.burnDps).toBe(20);
    expect(a.burnOwner).toEqual({ hero: 'wayward', companion: 1 });
  });
  it('a lethal direct hit still belongs to its attacker while the target is burning', () => {
    const sim = makeSim(), drops = observe(sim), e = target(sim, 1000);
    sim.applyBurn(e, 2, 100, { hero: 'natalie', companion: 0 });
    sim.damageEnemy(e, 1e6, { source: 'melee' });
    sim.stepStatus(.2);
    expectDrop(sim, drops, 'christian');
  });
  it('burn death uses one owner for Silver, boss gear and Perfect scoring', () => {
    const sim = makeSim(), drops = observe(sim);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    const c = sim.companions[0], e = sim.spawnEnemy('masked_eight', sim.playerTf.x, sim.playerTf.z + 1);
    sim.addMeter(450, c.hero, c.slot);
    sim.applyBurn(e, 2, 1e9, { hero: c.hero, companion: c.slot });
    sim.damageEnemy(e, 1, { source: 'melee' });
    sim.stepStatus(.01);
    expectDrop(sim, drops, 'natalie', c.slot);
    expect(sim.pack).toHaveLength(1);
    expect(sim.pack[0].owner).toBe('natalie');
    expect(sim.perfectState(c.hero, c.slot).perfectKills).toBe(1);
    expect(sim.player.perfectKills).toBe(0);
  });
  it('captures burn owner values rather than retaining a mutable caller object', () => {
    const sim = makeSim(), drops = observe(sim), e = target(sim);
    const owner: { hero: HeroId; companion: number } = { hero: 'natalie', companion: 0 };
    sim.applyBurn(e, 2, 100, owner);
    owner.hero = 'christian'; owner.companion = -1;
    sim.stepStatus(.2);
    expectDrop(sim, drops, 'natalie', 0);
  });
  it('expiry clears old strength and owner so a later weaker burn starts afresh', () => {
    const sim = makeSim(), drops = observe(sim), e = target(sim, 1000), a = sim.world.get(e, 'actor')!;
    sim.applyBurn(e, .1, 100, { hero: 'natalie', companion: 0 });
    sim.stepStatus(.1);
    expect(a.burn).toBe(0); expect(a.burnDps).toBe(0); expect(a.burnOwner).toBeUndefined();
    a.hp = 1;
    sim.applyBurn(e, 1, 10, { hero: 'wayward', companion: 1 });
    expect(a.burnDps).toBe(10);
    sim.stepStatus(.2);
    expectDrop(sim, drops, 'wayward', 1);
    expect(a.burnOwner).toBeUndefined();
  });
  it.each([false, true])('oil fire retains a companion’s slot even after removal (human=%s)', human => {
    const sim = makeSim(), drops = observe(sim);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human }]);
    const c = sim.companions[0], e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, .06, t.z], [0, -1, 0], 1, { kind: 'oil', dmg: 1, owner: c.e, ownerHero: c.hero, ownerCompanion: c.slot });
    removeCompanion(sim, c.slot); sim.world.flush();
    stepProjectiles(sim, .1); sim.world.flush();
    sim.stepHazards(.1); sim.stepStatus(.2);
    expectDrop(sim, drops, 'natalie', c.slot);
  });
  it('Christian’s anchor and return trail retain spell art and reward identity', () => {
    const sim = makeSim(), drops = observe(sim), e = target(sim);
    sim.player.focus = 100;
    stepPlayer(sim, .01, { ...emptyCommand(), ability2: true });
    expect(sim.hazards.find(h => h.kind === 'anchor')).toMatchObject({ spell: 'christian:ability2', ownerHero: 'christian', ownerCompanion: -1 });
    sim.player.state = 'free'; sim.playerTf.z += 2;
    stepPlayer(sim, .01, { ...emptyCommand(), ability2: true });
    const fires = sim.hazards.filter(h => h.kind === 'fire');
    expect(fires).toHaveLength(9);
    expect(fires.every(h => h.spell === 'christian:ability2' && h.ownerHero === 'christian' && h.ownerCompanion === -1)).toBe(true);
    sim.player.hero = 'wayward';
    sim.rebuildHash(); sim.stepHazards(.1); sim.stepStatus(.2);
    expect(sim.world.get(e, 'actor')!.dead).toBe(true);
    expectDrop(sim, drops, 'christian');
  });
  it('Natalie’s circle has its persistent spell identity, and flame burn resists later hits', () => {
    const sim = makeSim('natalie'), drops = observe(sim), e = target(sim, 1000), a = sim.world.get(e, 'actor')!;
    sim.player.radiance = 100;
    stepPlayer(sim, .01, { ...emptyCommand(), ability1: true });
    expect(sim.hazards.find(h => h.kind === 'circle')).toMatchObject({ spell: 'natalie:ability1', ownerHero: 'natalie', ownerCompanion: -1 });
    sim.player.state = 'free'; sim.player.radiance = 100;
    stepPlayer(sim, .01, { ...emptyCommand(), ability2: true });
    expect(a.burnOwner).toEqual({ hero: 'natalie', companion: -1 });
    sim.player.hero = 'christian'; sim.damageEnemy(e, 1, { source: 'melee' });
    a.hp = 1; sim.stepStatus(.2);
    expectDrop(sim, drops, 'natalie');
  });
  it('Orc Cleaver bleed retains the original wielder after another hero hits', () => {
    const sim = makeSim(), drops = observe(sim), e = target(sim, 1000), a = sim.world.get(e, 'actor')!;
    giveWeapon(sim, sim.player, 'orc_cleaver');
    for (let i = 0; i < 120 && !a.burn; i++) stepPlayer(sim, 1 / 60, { ...emptyCommand(), light: true });
    expect(a.burnOwner).toEqual({ hero: 'christian', companion: -1 });
    sim.player.hero = 'natalie'; sim.damageEnemy(e, 1, { source: 'other' });
    a.hp = 1; sim.stepStatus(.3);
    expectDrop(sim, drops, 'christian');
  });
  it('Word of Heat hitscan burn retains the original wielder after another hero hits', () => {
    const sim = makeSim('bard'), drops = observe(sim), e = target(sim, 1000, sim.playerTf.x - .35, sim.playerTf.z + 3), a = sim.world.get(e, 'actor')!;
    giveWeapon(sim, sim.player, 'word_of_heat');
    sim.player.swapT = 0; sim.player.lastRanged = 'gun';
    stepRanged(sim, sim.player, .01, { ...emptyCommand(), firePress: true });
    expect(a.burn).toBeGreaterThan(0);
    expect(a.burnOwner).toEqual({ hero: 'bard', companion: -1 });
    sim.player.hero = 'christian'; sim.damageEnemy(e, 1, { source: 'other' });
    a.hp = 1; sim.stepStatus(.2);
    expectDrop(sim, drops, 'bard');
  });
});

/** These are the same callbacks installed by client.runGame, with only storage
 * injected. No DOM, live controller, current co-op session, or save re-load is
 * involved in deciding which retained profile receives a delayed reward. */
function recipientRun(mission?: 1 | 2, suppliedSim?: Sim) {
  const primary = newProfile(NOW), former = newProfile(NOW + 1), replacement = newProfile(NOW + 2);
  primary.profileId = 'currency-p1'; former.profileId = 'currency-former-p2'; replacement.profileId = 'currency-new-p2';
  const sim = suppliedSim ?? (mission ? new CampaignSim({ hero: 'christian', seed: SEED, campaignMission: mission, campaignProfile: primary }) : makeSim());
  sim.round = 5;
  const save = vi.fn();
  const recipients = new RewardRecipients({ profile: primary, save,
    campaign: mission ? { missionId: mission, killIndex: () => sim.stats.kills } : undefined });
  recipients.register(former); recipients.register(replacement);
  sim.onSilverDrop = recipients.onSilverDrop; sim.onLootDrop = recipients.onLootDrop;
  function join(profile = former, hero: HeroId = 'natalie') {
    const companion = joinCoopCompanion(sim, { hero, level: 1 })!;
    companion.rewardProfile = recipients.register(profile).profileId;
    return companion;
  }
  function reuse() {
    const old = sim.companions[0];
    if (old) { removeCompanion(sim, old.slot); sim.world.flush(); }
    return join(replacement, 'wayward');
  }
  return { sim, primary, former, replacement, recipients, save, join, reuse };
}

describe('stable profile recipients through production purse and loot callbacks', () => {
  it('retains a canonical profile and XP ledger instead of a stale join-picker copy', () => {
    const { former, recipients } = recipientRun(1);
    const stale = structuredClone(former), ledger = recipients.campaignRewards(former);
    recipients.onSilverDrop('natalie', 7, 0, former.profileId);
    expect(recipients.register(stale)).toBe(former);
    expect(recipients.campaignRewards(stale)).toBe(ledger);
    expect(former.heroes.natalie).toMatchObject({ silver: 0, xp: 4 }); expect(campaignInventory(former, 'natalie').silver).toBe(7);
    expect(stale.heroes.natalie).toMatchObject({ silver: 0, xp: 0 });
  });
  it.each([-1, 0, 1])('tokenless P1/AI slot %i pays the earned character in P1, not a currently joined P2', slot => {
    const { primary, former, recipients, join, save } = recipientRun();
    join(); recipients.onSilverDrop('bard', 5, slot);
    expect(primary.heroes.bard.silver).toBe(5);
    expect(former.heroes.bard.silver).toBe(0);
    expect(save).toHaveBeenCalledExactlyOnceWith(primary);
  });
  it('training callbacks mutate and save neither profile and do not intercept the practice pack', () => {
    const primary = newProfile(NOW), former = newProfile(NOW + 1), save = vi.fn();
    const recipients = new RewardRecipients({ profile: primary, training: true, save });
    recipients.register(former);
    recipients.onSilverDrop('natalie', 7, 0, former.profileId);
    const item = rollItem(new Rng(SEED), 1, { hero: 'natalie' });
    expect(recipients.onLootDrop(item, 0, former.profileId)).toBe(false);
    expect(former.heroes.natalie.silver).toBe(0); expect(former.stash).toHaveLength(0);
    expect(save).not.toHaveBeenCalled();
  });
  it('captures a direct-hit recipient before removal and slot reuse', () => {
    const { sim, primary, former, replacement, join, reuse, save } = recipientRun();
    const c = join(), e = target(sim, 1000);
    sim.damageEnemy(e, 1, { source: 'melee', companion: c.slot });
    expect(sim.damageOwners.get(e)).toEqual({ hero: 'natalie', companion: c.slot, profileId: former.profileId });
    reuse(); sim.killEnemy(e, 'other', 'trap');
    expect(former.heroes.natalie.silver).toBeGreaterThanOrEqual(1);
    expect(primary.heroes.natalie.silver).toBe(0); expect(replacement.heroes.natalie.silver).toBe(0);
    expect(former.heroes.wayward.silver).toBe(0); expect(save).toHaveBeenCalledExactlyOnceWith(former);
  });
  it('the real human companion controller sends its profile with direct magic damage', () => {
    const { sim, primary, former, join } = recipientRun();
    const c = join(), t = compTf(sim, c), e = target(sim, 1, t.x, t.z + 2);
    expect(applyCompanionLoadout(sim, c, former)).toBe(true);
    c.abilityCd = 0;
    c.nativeCaster!.radiance = c.nativeCaster!.radianceMax;
    stepCompanions(sim, .01, emptyCommand(), { ...emptyCommand(), ability2: true, camYaw: 0 });
    expect(sim.world.get(e, 'actor')!.dead).toBe(true);
    expect(former.heroes.natalie.silver).toBeGreaterThanOrEqual(1);
    expect(primary.heroes.natalie.silver).toBe(0);
  });
  it('disconnected AI fallback retains the former human’s profile until the body is replaced', () => {
    const { sim, primary, former, join } = recipientRun();
    const c = join(), e = target(sim); c.human = false;
    sim.damageEnemy(e, 1e6, { source: 'melee', companion: c.slot });
    expect(former.heroes.natalie.silver).toBeGreaterThanOrEqual(1);
    expect(primary.heroes.natalie.silver).toBe(0);
  });
  it.each(['bolt', 'ember', 'garrow', 'gknife', 'thread', 'chain'] as Projectile['kind'][])('%s snapshots the P2 profile and hero at launch, not impact', kind => {
    const { sim, primary, former, replacement, join, reuse } = recipientRun();
    const c = join(), e = target(sim), t = sim.world.get(e, 'tf')!;
    const shot = spawnProj(sim, [t.x, 1, t.z - .1], [0, 0, 1], 1, { kind, dmg: 1e6, owner: c.e });
    expect(sim.world.get(shot, 'proj')).toMatchObject({ ownerHero: c.hero, ownerCompanion: c.slot, ownerProfile: former.profileId });
    reuse(); stepProjectiles(sim, .1);
    expect(former.heroes.natalie.silver).toBeGreaterThanOrEqual(1);
    expect(primary.heroes.natalie.silver).toBe(0); expect(replacement.heroes.wayward.silver).toBe(0);
  });
  it('a delayed AI shot explicitly retains no P2 profile when that slot later becomes human', () => {
    const { sim, primary, former, join } = recipientRun();
    spawnCompanions(sim, [{ hero: 'bard', level: 1 }]);
    const ai = sim.companions[0], e = target(sim), t = sim.world.get(e, 'tf')!;
    const shot = spawnProj(sim, [t.x, 1, t.z - .1], [0, 0, 1], 1, { kind: 'bolt', dmg: 1e6, owner: ai.e });
    expect(sim.world.get(shot, 'proj')!.ownerProfile).toBeNull();
    join(); stepProjectiles(sim, .1);
    expect(primary.heroes.bard.silver).toBeGreaterThanOrEqual(1);
    expect(former.heroes.bard.silver).toBe(0); expect(former.heroes.natalie.silver).toBe(0);
  });
  it('chain jumps keep the old P2 recipient for both targets after slot reuse', () => {
    const { sim, former, replacement, join, reuse, save } = recipientRun();
    const c = join(), e = target(sim), t = sim.world.get(e, 'tf')!;
    target(sim, 1, t.x + 2, t.z);
    const shot = spawnProj(sim, [t.x, 1, t.z - .1], [0, 0, 1], 1, { kind: 'bolt', dmg: 1e6, owner: c.e });
    Object.assign(sim.world.get(shot, 'proj')!, { chainTo: 1 });
    reuse(); stepProjectiles(sim, .1);
    expect(sim.stats.kills).toBe(2); expect(former.heroes.natalie.silver).toBe(sim.silverEarned.natalie);
    expect(replacement.heroes.wayward.silver).toBe(0);
    expect(save).toHaveBeenCalledTimes(2); expect(save.mock.calls.every(([p]) => p === former)).toBe(true);
  });
  it.each(['rubble', 'tankard'] as const)('%s ground splash retains P2’s original profile', kind => {
    const { sim, former, replacement, join, reuse } = recipientRun();
    const c = join(), e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, .06, t.z], [0, -1, 0], 1, { kind, dmg: 1e6, owner: c.e });
    reuse(); stepProjectiles(sim, .1);
    expect(former.heroes.natalie.silver).toBeGreaterThanOrEqual(1); expect(replacement.heroes.wayward.silver).toBe(0);
  });
  it.each([false, true])('oil retains its profile through impact, later burn and reuse (reuse after impact=%s)', afterImpact => {
    const { sim, primary, former, replacement, join, reuse } = recipientRun();
    const c = join(), e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, .06, t.z], [0, -1, 0], 1, { kind: 'oil', dmg: 1, owner: c.e });
    if (!afterImpact) reuse();
    stepProjectiles(sim, .1); sim.world.flush();
    expect(sim.hazards.find(h => h.kind === 'fire')).toMatchObject({ ownerHero: 'natalie', ownerProfile: former.profileId });
    if (afterImpact) reuse();
    sim.stepHazards(.1); sim.stepStatus(.2);
    expect(former.heroes.natalie.silver).toBeGreaterThanOrEqual(1);
    expect(primary.heroes.natalie.silver).toBe(0); expect(replacement.heroes.natalie.silver).toBe(0);
  });
  it('tokenless AI oil cannot be claimed by a human who takes its slot before impact', () => {
    const { sim, primary, former, join } = recipientRun();
    spawnCompanions(sim, [{ hero: 'bard', level: 1 }]);
    const c = sim.companions[0], e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, .06, t.z], [0, -1, 0], 1, { kind: 'oil', dmg: 1, owner: c.e });
    join(); stepProjectiles(sim, .1); sim.world.flush(); sim.stepHazards(.1); sim.stepStatus(.2);
    expect(primary.heroes.bard.silver).toBeGreaterThanOrEqual(1); expect(former.heroes.bard.silver).toBe(0);
  });
  it('boss loot uses the same captured profile as burn Silver after slot reuse', () => {
    const { sim, primary, former, replacement, join, reuse } = recipientRun();
    const c = join(), e = sim.spawnEnemy('masked_eight', sim.playerTf.x, sim.playerTf.z + 1);
    sim.applyBurn(e, 3, 1e9, { hero: c.hero, companion: c.slot });
    reuse(); sim.damageEnemy(e, 1, { source: 'gun', companion: c.slot }); sim.stepStatus(.01);
    expect(former.stash).toHaveLength(1); expect(former.stash[0].owner).toBe('natalie');
    expect(former.heroes.natalie.silver).toBeGreaterThanOrEqual(1);
    expect(primary.stash).toHaveLength(0); expect(replacement.stash).toHaveLength(0); expect(sim.pack).toHaveLength(0);
  });
  it('Horde floor bonus loot propagates the stable recipient, not just elite/boss loot', () => {
    const { sim, former, replacement, join, reuse } = recipientRun(undefined, onFloor(-4));
    const c = join(), e = target(sim, 1000);
    sim.damageEnemy(e, 1, { source: 'melee', companion: c.slot });
    reuse(); vi.spyOn(sim.lootRng, 'chance').mockReturnValue(true); sim.killEnemy(e, 'other', 'trap');
    expect(former.stash).toHaveLength(1); expect(former.stash[0].owner).toBe('natalie');
    expect(replacement.stash).toHaveLength(0); expect(sim.pack).toHaveLength(0);
  });
  it('raw environment fire inherits the already captured hit profile without re-reading the reused slot', () => {
    const { sim, former, replacement, join, reuse } = recipientRun();
    const c = join(), e = target(sim, 1000), t = sim.world.get(e, 'tf')!;
    sim.damageEnemy(e, 1, { source: 'melee', companion: c.slot }); reuse();
    sim.hazards.push({ kind: 'fire', x: t.x, z: t.z, r: 2, life: 3, maxLife: 3, dps: 10000, team: 0 });
    sim.stepHazards(.1); sim.stepStatus(.2);
    expect(former.heroes.natalie.silver).toBeGreaterThanOrEqual(1); expect(replacement.heroes.natalie.silver).toBe(0);
  });
  it('saveProfile writes late rewards to their original inactive slot without replacing the active profile', () => {
    vi.useFakeTimers(); vi.setSystemTime(NOW);
    const values = new Map<string, string>();
    const store = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    const primary = createSaveSlot(0, store), former = createProfileInSlot(1, store), other = createProfileInSlot(2, store);
    const before = loadSaveSlots(store);
    const stale = structuredClone(former);
    const recipients = new RewardRecipients({ profile: primary, save: p => saveProfile(p, store) });
    recipients.register(former); recipients.register(other);
    recipients.onSilverDrop('natalie', 17, 0, former.profileId);
    expect(recipients.register(stale)).toBe(former);
    const item = rollItem(new Rng(SEED), 1, { hero: 'natalie' }); item.owner = 'natalie';
    expect(recipients.onLootDrop(item, 0, former.profileId)).toBe(true);
    expect(exchangeSilver(former, 'natalie', 7)).toBe(true); saveProfile(former, store);
    const slots = loadSaveSlots(store);
    expect(slots.active).toBe(0); expect(loadProfile(store).profileId).toBe(primary.profileId);
    expect(slots.profiles[0]).toEqual(before.profiles[0]); expect(slots.profiles[2]).toEqual(before.profiles[2]);
    expect(slots.profiles[1]!.heroes.natalie.silver).toBe(10);
    expect(slots.profiles[1]!.silver).toBe(former.silver); expect(former.silver).toBe(primary.silver + 7);
    expect(slots.profiles[1]!.stash.map(it => it.uid)).toEqual([item.uid]);
  });
});

describe.each([1, 2] as const)('Campaign %i XP follows the authoritative lethal owner', mission => {
  it('a P1 burn credits its original hero instead of the later direct-hit hero or current viewpoint', () => {
    const { sim, primary } = recipientRun(mission), campaign = sim as CampaignSim;
    const e = target(sim, 1000), a = sim.world.get(e, 'actor')!;
    sim.applyBurn(e, 2, 10000, { hero: 'natalie', companion: -1 });
    sim.damageEnemy(e, 1, { source: 'gun', hero: 'wayward' }); sim.player.hero = 'christian';
    sim.stepStatus(.2);
    expect(primary.heroes.natalie.xp).toBe(4); expect(primary.heroes.wayward.xp).toBe(0); expect(primary.heroes.christian.xp).toBe(0);
    expect(campaign.rewards.receipts.filter(r => !r.valor)).toMatchObject([{ hero: 'natalie', xp: 4 }]);
    expect(a.dead).toBe(true);
  });
  it('a removed P2 burn defeats a later P1 hit and pays XP/Silver to the original profile and hero once', () => {
    const { sim, primary, former, replacement, recipients, join, reuse } = recipientRun(mission), campaign = sim as CampaignSim;
    const c = join(), e = target(sim, 1000);
    sim.applyBurn(e, 2, 10000, { hero: c.hero, companion: c.slot });
    sim.damageEnemy(e, 1, { source: 'gun', hero: 'christian' }); reuse(); sim.stepStatus(.2);
    sim.killEnemy(e, 'magic', 'burn'); sim.damageEnemy(e, 1e6, { source: 'gun' }); sim.stepStatus(.2);
    expect(primary.xp).toBe(0); expect(campaign.rewards.receipts).toHaveLength(0);
    expect(former.heroes.natalie.xp).toBe(4); expect(former.heroes.wayward.xp).toBe(0);
    expect(replacement.xp).toBe(0); expect(campaignInventory(former, 'natalie').silver).toBe(sim.silverEarned.natalie); expect(former.heroes.natalie.silver).toBe(0);
    const ledger = recipients.campaignRewards(former);
    expect(ledger.receipts).toHaveLength(1); expect(ledger.finish('wayward', false, [], 0).heroXp).toEqual({ natalie: 4 });
  });
  it('a P1 burn still earns P1 XP after the last nonlethal direct hit came from P2', () => {
    const { sim, primary, former, join } = recipientRun(mission);
    const c = join(), e = target(sim, 1000);
    sim.applyBurn(e, 2, 10000, { hero: 'bard', companion: -1 });
    sim.damageEnemy(e, 1, { source: 'melee', companion: c.slot }); sim.stepStatus(.2);
    expect(primary.heroes.bard.xp).toBe(4); expect(former.xp).toBe(0);
  });
  it('a lethal P2 direct hit overrides P1 burn and never grants duplicate P1 XP', () => {
    const { sim, primary, former, join } = recipientRun(mission);
    const c = join(), e = target(sim, 1000);
    sim.applyBurn(e, 2, 10, { hero: 'bard', companion: -1 });
    sim.damageEnemy(e, 1e6, { source: 'melee', companion: c.slot }); sim.stepStatus(.2);
    expect(former.heroes.natalie.xp).toBe(4); expect(primary.xp).toBe(0);
  });
  it('a lethal P1 direct hit overrides P2 burn and awards only the direct attacker', () => {
    const { sim, primary, former, join } = recipientRun(mission);
    const c = join(), e = target(sim, 1000);
    sim.applyBurn(e, 2, 10, { hero: c.hero, companion: c.slot });
    sim.damageEnemy(e, 1e6, { source: 'gun', hero: 'wayward' }); sim.stepStatus(.2);
    expect(primary.heroes.wayward.xp).toBe(4); expect(former.xp).toBe(0);
  });
  it('a delayed projectile after a same-profile hero change credits the earned hero, not the new co-op hero', () => {
    const { sim, primary, former, recipients, join } = recipientRun(mission);
    const c = join(), e = target(sim), t = sim.world.get(e, 'tf')!;
    spawnProj(sim, [t.x, 1, t.z - .1], [0, 0, 1], 1, { kind: 'bolt', dmg: 1e6, owner: c.e });
    removeCompanion(sim, c.slot); sim.world.flush(); join(structuredClone(former), 'wayward');
    stepProjectiles(sim, .1);
    expect(primary.xp).toBe(0); expect(former.heroes.natalie.xp).toBe(4); expect(former.heroes.wayward.xp).toBe(0);
    expect(recipients.campaignRewards(former).receipts[0]).toMatchObject({ hero: 'natalie', xp: 4 });
  });
  it('stronger burn replacement updates the captured profile as well as hero before death', () => {
    const { sim, primary, former, replacement, join, reuse } = recipientRun(mission);
    const c = join(), e = target(sim, 1000);
    sim.applyBurn(e, 2, 10, { hero: c.hero, companion: c.slot });
    const next = reuse(); sim.applyBurn(e, 2, 10000, { hero: next.hero, companion: next.slot });
    sim.damageEnemy(e, 1, { source: 'gun', hero: 'christian' }); sim.stepStatus(.2);
    expect(replacement.heroes.wayward.xp).toBe(4); expect(former.xp).toBe(0); expect(primary.xp).toBe(0);
  });
});
