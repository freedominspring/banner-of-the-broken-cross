import { describe, expect, it, vi } from 'vitest';
import { FIREARMS, WEAPONS } from '../src/game/data/weapons';
import { applyCompanionLoadout, compTf, joinCoopCompanion } from '../src/game/companions';
import { gunBaseDamage } from '../src/game/gun-tuning';
import { FIREARM_STATION_COSTS, FIREARM_STATION_ID } from '../src/game/horde-firearm-upgrade';
import { hordeInteractionDisplay } from '../src/game/horde-prices';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor } from '../src/game/horde-tower-map';
import { HOLD_TIME, stepInteract } from '../src/game/interact';
import { archiveWeaponServices, serviceArchiveWeapon } from '../src/game/meta/character-inventory';
import { createWeaponItem, sanitizeCarriedWeapon } from '../src/game/meta/carried-weapons';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { exportProfile, importProfile, newProfile } from '../src/game/meta/save';
import { giveWeapon } from '../src/game/player';
import { emptyCommand, type Player } from '../src/game/types';

function fixture() {
  const profile = newProfile();
  const save = vi.fn((_profile: typeof profile) => {});
  const inventory = new GameplayInventory({ profile, hero: 'christian', save });
  const sim = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000, godMode: true });
  inventory.bind(sim);
  sim.phase = 'intermission'; sim.phaseT = 1000;
  const station = sim.interactables.find(it => it.id === FIREARM_STATION_ID)!;
  Object.assign(sim.playerTf, { x: station.x, z: station.z });
  return { profile, inventory, save, sim, station };
}

function holdWeapon(sim: HordeTowerSim, buyer: Player, id = 'service_pistol', tier = 0) {
  expect(giveWeapon(sim, buyer, id, { item: createWeaponItem(id, buyer.hero, { tier })! })).toBe(true);
  const current = buyer.spoils[buyer.gunSlot]!;
  expect(current.def.id).toBe(id);
  return current;
}

describe('The Powderwright’s Bench', () => {
  it('has a safe site and a catalog-backed sign on every floor', () => {
    const { sim } = fixture();
    for (let floor = -4; floor <= 4; floor++) {
      const arena = buildTowerFloor(floor, 71);
      const sites = arena.interactables.filter(item => item.id === FIREARM_STATION_ID);
      expect(sites).toHaveLength(1);
      const [site] = sites;
      expect(arena.grid.solidAt(site.x, site.z)).toBe(0);
      expect(arena.zones?.[arena.grid.zoneAt(site.x, site.z)].id).toBe('bw');
      const display = hordeInteractionDisplay(sim, site, arena)!;
      expect(display.icon).toMatchObject({ glyph: 'anvil', badges: ['pistol'] });
      expect(display.price).toBe('4000 Valor');
    }
  });

  it.each(FIREARMS)('upgrades %s through four shared-price visits and keeps Tier IV through banking and save reload', id => {
    const { profile, inventory, sim, station } = fixture();
    const weapon = holdWeapon(sim, sim.player, id), g = weapon.gun!, original = sim.valor;
    const untouched = holdWeapon(sim, sim.player, 'great_bow').gun!;
    sim.player.gunSlot = 0;
    for (const [tier, expectedCost] of FIREARM_STATION_COSTS.entries()) {
      const quote = sim.towerPrompt(station)!;
      const wall = hordeInteractionDisplay(sim, station)!;
      expect(quote.hold).toBe(true);
      expect(quote.cost).toBe(wall.cost);
      expect(wall.cost).toBe(expectedCost);
      expect(quote.text).toContain(`${expectedCost} Valor`);
      g.mag = g.reserve = 0;
      Object.assign(g, { heat: 88, overheat: 3, reloadT: .4, reloadDur: .7, burstLeft: 1 });
      quote.run(); quote.run();
      expect(weapon.tier).toBe(tier + 1);
      expect(g).toMatchObject({ tier: tier + 1, heat: 0, overheat: 0, reloadT: 0, reloadDur: 0, burstLeft: 0 });
      if (!weapon.def.gun!.heat) expect(g.mag).toBe(weapon.def.gun!.mag);
      expect(sim.pack.find(item => item.uid === weapon.inventoryUid)?.weapon?.tier).toBe(tier + 1);
    }
    expect(untouched.tier).toBe(0);
    expect(sim.valor).toBe(original - FIREARM_STATION_COSTS.reduce((n, cost) => n + cost, 0));
    expect(sim.towerPrompt(station)).toMatchObject({ hold: false, cost: 0 });
    expect(gunBaseDamage(g.def.gun!, 4, 1)).toBeCloseTo(g.def.gun!.dmg * 4.8);
    inventory.finish(false);
    const restored = importProfile(exportProfile(profile))!;
    expect(restored.stash.find(item => item.uid === weapon.inventoryUid)?.weapon?.tier).toBe(4);
    expect(archiveWeaponServices(restored, 'christian', weapon.inventoryUid!)?.temper).toBeUndefined();
    expect(serviceArchiveWeapon(restored, 'christian', weapon.inventoryUid!, 'temper')).toBe(false);
  });

  it('requires a new physical hold for each tier and rejects moving, changing weapon or lacking Valor', () => {
    const { sim, station } = fixture();
    const pistol = holdWeapon(sim, sim.player);
    const old = sim.towerPrompt(station)!;
    const other = holdWeapon(sim, sim.player, 'ration_smg');
    const before = sim.valor;
    old.run();
    expect([pistol.tier, other.tier, sim.valor]).toEqual([0, 0, before]);
    const offer = sim.towerPrompt(station)!;
    sim.playerTf.x += station.radius + .5;
    offer.run();
    expect(other.tier).toBe(0);
    sim.playerTf.x = station.x;
    sim.valor = 3999;
    offer.run();
    expect(other.tier).toBe(0);
    sim.valor = before;
    for (let frame = 0; frame < 4; frame++) stepInteract(sim, HOLD_TIME, { ...emptyCommand(), interactHeld: true });
    expect(other.tier).toBe(1);
    stepInteract(sim, HOLD_TIME, emptyCommand());
    stepInteract(sim, HOLD_TIME, { ...emptyCommand(), interactHeld: true });
    expect(other.tier).toBe(2);
  });

  it('uses the guest profile and its personal Valor, leaving P1 alone', () => {
    const { sim, inventory, profile, station, save } = fixture();
    const guest = newProfile(), companion = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    inventory.registerPlayer(guest, 'natalie');
    applyCompanionLoadout(sim, companion, guest);
    const p = companion.nativeCaster!;
    inventory.bindWeaponPlayer(guest, p);
    Object.assign(compTf(sim, companion), { x: station.x, z: station.z });
    const weapon = holdWeapon(sim, p, 'arc_repeater', 3);
    const owner = sim.ownerForPlayer(p), startingValor = sim.valor;
    sim.refundValor(18000, owner);
    save.mockClear();
    sim.towerPrompt(station, p)!.run();
    expect(weapon.tier).toBe(4);
    expect(sim.valorFor(owner)).toBe(0);
    expect(sim.valor).toBe(startingValor);
    expect(profile.inventory.horde.christian?.items).toEqual([]);
    expect(guest.inventory.horde.natalie?.items[0].weapon?.tier).toBe(4);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(guest);
  });

  it('charges an AI’s own runtime purse and blocks an AI holding a disconnected guest weapon', () => {
    const sim = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 5000 });
    const ai = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!, p = newProfile();
    applyCompanionLoadout(sim, ai, p);
    ai.human = false;
    const station = sim.interactables.find(it => it.id === FIREARM_STATION_ID)!;
    Object.assign(compTf(sim, ai), { x: station.x, z: station.z });
    const weapon = holdWeapon(sim, ai.nativeCaster!);
    const host = sim.valor;
    const auto = sim.towerPrompt(station, ai.nativeCaster!)!;
    sim.refundValor(8000, sim.ownerForPlayer(ai.nativeCaster!));
    auto.run();
    expect(weapon.tier).toBe(0);
    delete ai.rewardProfile;
    const owner = sim.ownerForPlayer(ai.nativeCaster!);
    const aiBefore = sim.valorFor(owner) + 8000;
    sim.refundValor(8000, owner);
    auto.run();
    expect(weapon.tier).toBe(1);
    expect(sim.valorFor(owner)).toBe(aiBefore - 4000);
    expect(sim.valor).toBe(host);
  });

  it('rolls back the gun and exactly one payment on save failure, while rejecting bows and Wonders', () => {
    const { profile, save, sim, station } = fixture();
    const weapon = holdWeapon(sim, sim.player);
    const before = { ...weapon.gun! }, balance = sim.valor;
    save.mockImplementationOnce(() => { throw new Error('Storage unavailable'); });
    const offer = sim.towerPrompt(station)!;
    offer.run();
    expect(weapon.tier).toBe(0);
    expect(weapon.gun).toEqual(expect.objectContaining(before));
    expect(sim.valor).toBe(balance);
    expect(profile.inventory.horde.christian?.items[0].weapon?.tier).toBe(0);
    for (const id of ['great_bow', 'word_of_heat', 'catalog_chains', 'oil_flasks']) {
      holdWeapon(sim, sim.player, id);
      expect(sim.towerPrompt(station)).toMatchObject({ hold: false });
      expect(sanitizeCarriedWeapon({ schema: 1, id, tier: 4, durability: 100 })!.tier).toBe(3);
      expect(gunBaseDamage(WEAPONS[id].gun!, 4, 1)).toBe(WEAPONS[id].gun!.dmg * 4);
    }
  });
});
