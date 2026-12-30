import { describe, expect, it } from 'vitest';
import { applyCompanionLoadout, compActor, compTf, joinCoopCompanion } from '../src/game/companions';
import { FIREARMS, isFirearm, WEAPONS } from '../src/game/data/weapons';
import { fieldPerkForRef, INACTIVE_FIREARM_BENCH } from '../src/game/horde-field-perks';
import { FIREARM_STATION_ID, FIREARM_STATION_REF } from '../src/game/horde-firearm-upgrade';
import { hordeInteractionDisplay } from '../src/game/horde-prices';
import { buildTowerFloor } from '../src/game/horde-tower-map';
import { HordeTowerSim } from '../src/game/horde-tower';
import { newProfile } from '../src/game/meta/save';
import { giveWeapon, playerTakeHit, stepPlayer } from '../src/game/player';
import { emptyCommand, type Player } from '../src/game/types';

function setup(noHordeFirearms = true) {
  const sim = new HordeTowerSim({ hero: 'christian', seed: 70, startValor: 30000, noHordeFirearms });
  sim.phase = 'intermission'; sim.phaseT = 100; sim.round = 3; sim.stats.roundsSurvived = 2;
  sim.arena.doors.forEach((_, i) => sim.openDoor(i));
  return sim;
}

function station(sim: HordeTowerSim, weapon: string, buyer = sim.player) {
  const it = sim.interactables.find(it => it.ref === `field-perk:${weapon}`)!;
  expect(it).toBeDefined();
  Object.assign(sim.world.get(buyer.e, 'tf')!, { x: it.x, z: it.z });
  return it;
}

function buy(sim: HordeTowerSim, weapon: string, buyer: Player = sim.player) {
  const it = station(sim, weapon, buyer);
  const prompt = sim.towerPrompt(it, buyer)!;
  expect(prompt.hold).toBe(true);
  prompt.run();
  return it;
}

describe('No Firearms Horde field perks', () => {
  it('replaces all and only firearm racks, preserving room, price, positions, collision and the ordinary mode', () => {
    const seen = new Set<string>();
    for (let floor = -4; floor <= 4; floor++) {
      const normal = buildTowerFloor(floor, 70), no = buildTowerFloor(floor, 70, true);
      expect(no.grid.solid).toEqual(normal.grid.solid);
      expect(no.grid.navCost).toEqual(normal.grid.navCost);
      expect(no.interactables.find(item => item.id === FIREARM_STATION_ID)?.ref).toBe(INACTIVE_FIREARM_BENCH);
      expect(normal.interactables.find(item => item.id === FIREARM_STATION_ID)?.ref).toBe(FIREARM_STATION_REF);
      for (const rack of normal.interactables.filter(it => it.kind === 'rack')) {
        const sameSite = no.interactables.find(it => it.id === rack.id)!;
        const perk = fieldPerkForRef(sameSite.ref);
        if (isFirearm(rack.ref!)) {
          expect(sameSite).toEqual({ ...rack, kind: 'tower', ref: `field-perk:${rack.ref}` });
          expect(perk?.cost).toBe(WEAPONS[rack.ref!].cost);
          seen.add(rack.ref!);
        } else expect(sameSite).toEqual(rack);
      }
    }
    expect([...seen].sort()).toEqual([...FIREARMS].sort());
  });

  it('uses one truthful price and effect for every plaque and purchase, and pays once per perk', () => {
    const sim = setup(), original = sim.valor;
    for (const weapon of FIREARMS) {
      const it = station(sim, weapon);
      const offer = fieldPerkForRef(it.ref)!;
      const display = hordeInteractionDisplay(sim, it)!;
      const prompt = sim.towerPrompt(it)!;
      expect(display.name).toBe(offer.name);
      expect(display.icon.glyph).toBe(offer.glyph);
      expect(display.price).toBe(`${offer.cost} Valor`);
      expect(prompt.cost).toBe(offer.cost);
      expect(prompt.text).toContain(offer.effect);
      const funds = sim.valor;
      sim.playerTf.x += it.radius + .1;
      prompt.run(); expect(sim.valor).toBe(funds);
      sim.playerTf.x = it.x;
      prompt.run(); prompt.run();
      expect(sim.valor).toBe(funds - offer.cost);
      expect(sim.towerPrompt(it)?.hold).toBe(false);
      expect(hordeInteractionDisplay(sim, it)).toMatchObject({ state: 'owned' });
    }
    expect(sim.valor).toBe(original - FIREARMS.reduce((sum, id) => sum + WEAPONS[id].cost, 0));
    expect(sim.pack).toHaveLength(0);
    const bench = sim.interactables.find(it => it.id === FIREARM_STATION_ID)!;
    expect(sim.towerPrompt(bench)).toMatchObject({ cost: 0, hold: false });
    expect(sim.towerPrompt(bench)?.text).toContain('No Firearms');
    expect(hordeInteractionDisplay(sim, bench)).toMatchObject({ price: 'Inactive', state: 'locked' });
  });

  it('keeps home, guest, and replacement AI purchases separate', () => {
    const sim = setup(), guest = newProfile();
    const c = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    applyCompanionLoadout(sim, c, guest);
    const buyer = c.nativeCaster!, guestOwner = sim.ownerForPlayer(buyer);
    const it = station(sim, 'service_pistol', buyer);
    const hostFunds = sim.valor;
    const prompt = sim.towerPrompt(it, buyer)!;
    prompt.run(); expect(sim.valor).toBe(hostFunds);
    sim.refundValor(1250, guestOwner);
    prompt.run();
    expect(sim.hordeFieldPerks?.bonus(sim.valorPool(guestOwner), 'melee')).toBe(.12);
    expect(sim.valorFor(guestOwner)).toBe(0);
    expect(sim.hordeFieldPerks?.bonus(sim.valorPool(), 'melee')).toBe(0);
    expect(sim.valor).toBe(hostFunds);

    c.human = false; c.order = 'explore'; c.hordeTraining = 2;
    const aiOwner = sim.rewardOwner(c.hero, c.slot, null);
    sim.refundValor(1250, aiOwner);
    sim.companionTravelTarget(c);
    expect(sim.hordeFieldPerks?.bonus(sim.valorPool(aiOwner), 'melee')).toBe(.12);
    expect(sim.valorFor(aiOwner)).toBe(0);
    expect(sim.valorFor(guestOwner)).toBe(0);
    expect(sim.valor).toBe(hostFunds);

    const replacement = newProfile();
    c.human = true; applyCompanionLoadout(sim, c, replacement);
    const newOwner = sim.ownerForPlayer(buyer);
    sim.refundValor(1250, newOwner);
    prompt.run();
    expect(sim.valorFor(newOwner)).toBe(1250);
    expect(sim.hordeFieldPerks?.bonus(sim.valorPool(newOwner), 'melee')).toBe(0);
    expect(sim.hordeFieldPerks?.bonus(sim.valorPool(guestOwner), 'melee')).toBe(.12);
  });

  it('applies the actual melee, stamina and defensive effects to the buyer', () => {
    const sim = setup(), normal = setup(false);
    for (const weapon of FIREARMS) buy(sim, weapon);
    for (const run of [sim, normal]) {
      Object.assign(run.playerTf, { x: 0, z: -18, yaw: 0 });
      run.player.stamina = 5;
      stepPlayer(run, .1, emptyCommand());
    }
    expect(sim.player.stamina - 5).toBeCloseTo((normal.player.stamina - 5) * 1.15);

    const hit = (run: HordeTowerSim, source: 'melee' | 'magic') => {
      const enemy = run.spawnEnemy('orc_grunt', 0, -17);
      const target = run.world.get(enemy, 'actor')!;
      const hp = target.hp;
      run.damageEnemy(enemy, 13, { source, ignoreBlock: true });
      return hp - target.hp;
    };
    expect(hit(sim, 'melee')).toBeCloseTo(hit(normal, 'melee') * 1.12);
    expect(hit(sim, 'magic')).toBeCloseTo(hit(normal, 'magic'));

    sim.player.parryT = .17;
    expect(playerTakeHit(sim, null, 20, { fromX: 0, fromZ: -17 })).toBe('perfect');
    sim.player.parryT = 99; sim.player.iframes = 0;
    const enemy = sim.spawnEnemy('orc_grunt', 0, -17), actor = sim.playerActor;
    const hp = actor.hp;
    expect(playerTakeHit(sim, enemy, 20, { fromX: 0, fromZ: -17, knock: 1, unblockable: true })).toBe('hit');
    expect(hp - actor.hp).toBeCloseTo(18);
    expect(Math.hypot(actor.knockX, actor.knockZ)).toBeCloseTo(3);
  });

  it('keeps bows, thrown weapons, and non-firearm projectile magic usable', () => {
    const sim = setup();
    for (const id of ['great_bow', 'throwing_knives', 'oil_flasks', 'word_of_heat', 'catalog_chains']) {
      expect(giveWeapon(sim, sim.player, id)).toBe(true);
    }
    expect(sim.wallDisplays().some(display => display.id === 'powderwright-bench' && display.state === 'locked')).toBe(true);
    const guest = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    expect(compTf(sim, guest)).toBeDefined();
    expect(compActor(sim, guest).hp).toBeGreaterThan(0);
  });
});
