import { describe, expect, it, vi } from 'vitest';
import { applyCompanionLoadout, compTf, spawnCompanions } from '../src/game/companions';
import { HORDE_AMMO_STATION_COST } from '../src/game/horde-ammo';
import { hordeInteractionDisplay } from '../src/game/horde-prices';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor } from '../src/game/horde-tower-map';
import { newProfile } from '../src/game/meta/save';
import { giveWeapon } from '../src/game/player';
import { emptyCommand, type Player } from '../src/game/types';

function setup() {
  const sim = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 3000, godMode: true });
  sim.phase = 'intermission'; sim.phaseT = 1000;
  return sim;
}

function wield(sim: HordeTowerSim, buyer: Player, id: string) {
  expect(giveWeapon(sim, buyer, id)).toBe(true);
  const gun = buyer.spoils[buyer.gunSlot]!.gun!;
  return { gun, capacity: gun.def.gun!.mag, reserve: gun.reserve };
}

function addGuest(sim: HordeTowerSim) {
  spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
  const guest = sim.companions[0], profile = newProfile();
  expect(applyCompanionLoadout(sim, guest, profile)).toBe(true);
  return guest;
}

describe('Horde ammunition', () => {
  it.each([['orc_grunt', false], ['orc_grunt', true], ['gray_hound', false], ['masked_eight', false]] as const)
    ('emits one generic ammo drop per actual %s death (elite=%s)', (id, elite) => {
    const sim = setup();
    if (id === 'masked_eight') { sim.round = 9; sim.startRound(); }
    if (id === 'gray_hound') sim.special = 'hound_night';
    const enemy = sim.spawnEnemy(id, 0, -18, { elite });
    vi.spyOn(sim.rng, 'chance').mockReturnValue(true);
    expect(sim.damageEnemy(enemy, 100000, { source: 'melee', heavy: true, ignoreBlock: true })).toBe(true);
    sim.killEnemy(enemy, 'gun', 'gun');
    sim.world.flush();
    const ammo = sim.world.query('pickup').filter(e => sim.world.get(e, 'pickup')!.kind === 'ammo');
    expect(ammo).toHaveLength(1);
    expect(sim.world.get(ammo[0], 'tf')).toMatchObject({ x: 0, z: -18 });
  });

  it('does not emit ammo from a despawn without a death', () => {
    const sim = setup(), foe = sim.spawnEnemy('gray_hound', 0, -18);
    sim.world.destroy(foe); sim.world.flush();
    expect(sim.world.query('pickup')).toHaveLength(0);
  });

  it('tops up the active firearm or bow reserve once without loading the weapon', () => {
    const sim = setup(), guest = addGuest(sim);
    const pistol = wield(sim, sim.player, 'service_pistol').gun;
    const bow = wield(sim, guest.nativeCaster!, 'great_bow').gun;
    pistol.mag = pistol.reserve = bow.mag = bow.reserve = 0;
    const p1 = sim.playerTf, p2 = compTf(sim, guest);
    Object.assign(p1, { x: 0, z: -18 }); Object.assign(p2, { x: 3, z: -18 });
    sim.spawnPickup('ammo', p1.x, p1.z, 1);
    sim.stepPickups(0); sim.world.flush();
    expect(pistol.reserve).toBe(Math.ceil(pistol.def.gun!.mag / 4));
    expect(bow.reserve).toBe(0); expect(pistol.mag).toBe(0);
    sim.spawnPickup('ammo', p2.x, p2.z, 1);
    sim.stepPickups(0); sim.world.flush();
    expect(bow.reserve).toBe(1); expect(bow.mag).toBe(0);
    expect(sim.world.query('pickup')).toHaveLength(0);
  });

  it('leaves world ammo available when the nearby player’s reserves are full', () => {
    const sim = setup(), guest = addGuest(sim);
    const pistol = wield(sim, sim.player, 'service_pistol');
    const bow = wield(sim, guest.nativeCaster!, 'great_bow').gun; bow.reserve = 0;
    const p1 = sim.playerTf, p2 = compTf(sim, guest);
    Object.assign(p1, { x: 0, z: -18 }); Object.assign(p2, { x: 3, z: -18 });
    sim.spawnPickup('ammo', p1.x, p1.z, 1);
    sim.stepPickups(0); sim.world.flush();
    expect(sim.world.query('pickup')).toHaveLength(1);
    Object.assign(p2, { x: 0.6, z: -18 });
    sim.stepPickups(0); sim.world.flush();
    expect(pistol.gun.reserve).toBe(pistol.reserve);
    expect(bow.reserve).toBe(1);
    expect(sim.world.query('pickup')).toHaveLength(0);
  });

  it('displays the price on all floors and refills both weapons from only the buyer’s wallet', () => {
    const sim = setup(), guest = addGuest(sim), caster = guest.nativeCaster!;
    for (let floor = -4; floor <= 4; floor++) {
      const arena = buildTowerFloor(floor, 71), station = arena.interactables.find(i => i.ref === 'ammo')!;
      expect(station?.id).toBe('ammo-station');
      expect(hordeInteractionDisplay(sim, station, arena)?.cost).toBe(HORDE_AMMO_STATION_COST);
    }
    const station = sim.interactables.find(i => i.ref === 'ammo')!;
    const pistol = wield(sim, caster, 'service_pistol'), bow = wield(sim, caster, 'great_bow');
    const host = wield(sim, sim.player, 'service_pistol').gun; host.reserve = 1;
    for (const { gun } of [pistol, bow]) { gun.mag = gun.reserve = 0; gun.reloadT = gun.reloadDur = 1; }
    const owner = sim.ownerForPlayer(caster), hostBalance = sim.valor;
    const unfunded = sim.towerPrompt(station, caster)!;
    expect(unfunded.cost).toBe(HORDE_AMMO_STATION_COST);
    unfunded.run();
    expect(pistol.gun.mag).toBe(0); expect(bow.gun.reserve).toBe(0);
    sim.refundValor(HORDE_AMMO_STATION_COST * 2, owner);
    const balance = sim.valorFor(owner);
    const guestTf = compTf(sim, guest);
    Object.assign(guestTf, { x: station.x, px: station.x, z: station.z, pz: station.z });
    for (let i = 0; i < 40; i++) sim.step(1 / 60, emptyCommand(), { ...emptyCommand(), interactHeld: true });
    for (const { gun, capacity, reserve } of [pistol, bow]) {
      expect(gun.mag).toBe(capacity);
      expect(gun.reserve).toBe(reserve);
      expect(gun.reloadT).toBe(0);
    }
    expect(host.reserve).toBe(1);
    expect(sim.valor).toBe(hostBalance); expect(sim.valorFor(owner)).toBe(balance - HORDE_AMMO_STATION_COST);
    const full = sim.towerPrompt(station, caster)!;
    expect(full.hold).toBe(false); expect(full.text).toContain('Ammunition already full');
    full.run();
    expect(sim.valorFor(owner)).toBe(balance - HORDE_AMMO_STATION_COST);
  });
});
