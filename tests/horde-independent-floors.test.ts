import { describe, expect, it } from 'vitest';
import type { Entity } from '../src/engine/ecs';
import { applyCompanionLoadout, compTf, spawnCompanions } from '../src/game/companions';
import { HordeTowerSim } from '../src/game/horde-tower';
import { FLOOR_HEIGHT, STAIR, stairHeight, towerPressure } from '../src/game/horde-tower-map';
import { newProfile } from '../src/game/meta/save';
import { giveWeapon } from '../src/game/player';
import { emptyCommand, type Transform } from '../src/game/types';

const DT = 1 / 30;

function tower() {
  const sim = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000, godMode: true });
  sim.stats.roundsSurvived = 12;
  sim.startRound();
  sim.round = 2;
  sim.spawnTimer = 10000;
  return sim;
}

function place(transform: Transform, x: number, z: number, floor: number) {
  Object.assign(transform, { x, px: x, z, pz: z, y: floor * FLOOR_HEIGHT, py: floor * FLOOR_HEIGHT, vx: 0, vy: 0, vz: 0 });
}

function walkTo(sim: HordeTowerSim, x: number, z: number, afterStep?: () => void) {
  const t = sim.playerTf;
  for (let i = 0; i < 15 / DT; i++) {
    const dx = x - t.x, dz = z - t.z, distance = Math.hypot(dx, dz);
    if (distance <= 0.045) return;
    const magnitude = Math.min(1, distance / (6 * DT));
    sim.step(DT, { ...emptyCommand(), moveX: -dx / distance * magnitude, moveY: dz / distance * magnitude });
    afterStep?.();
  }
  expect(Math.hypot(x - t.x, z - t.z), `did not reach (${x}, ${z}); stopped at (${t.x}, ${t.z})`).toBeLessThan(0.05);
}

function openFlight(sim: HordeTowerSim, to: number) {
  const from = sim.entityFloor(sim.player.e);
  const side = Math.sign(to - from);
  place(sim.playerTf, side * STAIR.x, STAIR.landing, from);
  expect(sim.beginStair(to)).toBe(true);
  return side;
}

function walkFlight(sim: HordeTowerSim, to: number, side: number, afterStep?: () => void) {
  walkTo(sim, side * STAIR.x, STAIR.turn - 2, afterStep);
  walkTo(sim, -side * STAIR.x, STAIR.turn - 2, afterStep);
  walkTo(sim, -side * STAIR.x, STAIR.landing, afterStep);
  expect(sim.entityFloor(sim.player.e)).toBe(to);
  expect(sim.stair).toBeNull();
  expect(sim.playerTf.y).toBeCloseTo(to * FLOOR_HEIGHT, 5);
}

function spawnMelee(sim: HordeTowerSim, x: number, z: number, bound = false): Entity {
  const entity = sim.spawnEnemy('orc_grunt', x, z);
  sim.world.flush();
  Object.assign(sim.world.get(entity, 'enemy')!, { state: 'chase', t: 0 });
  if (bound) Object.assign(sim.world.get(entity, 'actor')!, { bound: 10000, hp: 1000, maxHp: 1000 });
  return entity;
}

describe('Horde floor travel during a shared wave', () => {
  it('lets P1 climb during combat while P2 remains and keeps fighting on the original floor', () => {
    const sim = tower(), guestProfile = newProfile();
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    const guest = sim.companions[0];
    expect(applyCompanionLoadout(sim, guest, guestProfile)).toBe(true);
    const guestTf = compTf(sim, guest);
    place(guestTf, 0, -20, 0);
    const lowerEnemy = spawnMelee(sim, 0, -12, true);
    const lowerActor = sim.world.get(lowerEnemy, 'actor')!;
    const lowerEnemyTime = sim.world.get(lowerEnemy, 'enemy')!.animT;
    walkFlight(sim, 1, openFlight(sim, 1));
    expect(sim.phase).toBe('combat');
    expect(sim.entityFloor(guest.e)).toBe(0);
    expect(guestTf).toMatchObject({ x: 0, y: 0, z: -20 });
    expect(sim.world.get(lowerEnemy, 'enemy')!.animT).toBeGreaterThan(lowerEnemyTime);

    const upperEnemy = spawnMelee(sim, 0, -12, true);
    const upperActor = sim.world.get(upperEnemy, 'actor')!;
    place(sim.playerTf, 0, -20, 1);
    for (const player of [sim.player, guest.nativeCaster!]) {
      expect(giveWeapon(sim, player, 'service_pistol')).toBe(true);
      player.mode = player.lastRanged = 'gun';
      player.swapT = 0;
      player.adsT = 1;
    }
    const fire = (floor: number) => ({
      ...emptyCommand(), aim: true, firePress: true, eyeX: 0, eyeY: floor * FLOOR_HEIGHT + 1.35, eyeZ: -24,
    });
    const firstLowerHp = lowerActor.hp, firstUpperHp = upperActor.hp;
    sim.step(DT, emptyCommand(), fire(0));
    expect(lowerActor.hp).toBeLessThan(firstLowerHp);
    expect(upperActor.hp).toBe(firstUpperHp);
    const afterGuestHp = lowerActor.hp;
    sim.step(DT, fire(1));
    expect(lowerActor.hp).toBe(afterGuestHp);
    expect(upperActor.hp).toBeLessThan(firstUpperHp);
    expect(sim.floorEnemyCount(0)).toBe(1);
    expect(sim.floorEnemyCount(1)).toBe(1);

    place(sim.playerTf, 0.4, -20, 1);
    sim.step(DT);
    expect(guestTf).toMatchObject({ x: 0, y: 0, z: -20 });

    sim.phase = 'intermission'; sim.phaseT = 6;
    const before = sim.time;
    sim.step(DT);
    expect(sim.time - before).toBeCloseTo(DT);
    expect(sim.phaseT).toBeCloseTo(6 - DT);
  });

  it.each([1, -1])('assigns the flight to the lower floor for both directions (%i)', to => {
    const sim = tower();
    const lowerFloor = Math.min(0, to);
    let sawQuarter = false, sawOtherLeg = false;
    walkFlight(sim, to, openFlight(sim, to), () => {
      const crossing = sim.stair;
      if (!crossing?.entered) return;
      expect(sim.combatFloor(sim.player.e)).toBe(lowerFloor);
      expect(sim.incomingDamageMultiplier()).toBe(towerPressure(lowerFloor).damage);
      expect(sim.outgoingDamageMultiplier()).toBe(towerPressure(lowerFloor).damage);
      expect(sim.enemyRewardMultiplier()).toBeCloseTo(1.5 * towerPressure(lowerFloor).reward);
      const { x, z, y } = sim.playerTf;
      expect(Math.abs(y - stairHeight(lowerFloor, x, z))).toBeLessThan(0.6);
      if (crossing.progress > 10 && crossing.progress < 20) sawQuarter = true;
      if (crossing.progress > 55 && crossing.progress < 65) sawOtherLeg = true;
    });
    expect(sawQuarter && sawOtherLeg).toBe(true);
    expect(sim.incomingDamageMultiplier()).toBe(towerPressure(to).damage);
  });

  it.each([1, -1])('lets melee enemies follow a human through the complete flight (%i)', to => {
    const sim = tower(), side = openFlight(sim, to);
    const enemy = spawnMelee(sim, side * STAIR.x, STAIR.landing + 2);
    let entered = false, crossedTurn = false;
    const observeEnemy = () => {
      const flight = sim.stairFor(enemy);
      if (flight?.entered) {
        entered = true;
        if (flight.progress >= 30) crossedTurn = true;
      }
    };
    walkFlight(sim, to, side, observeEnemy);
    // Move farther into the landing so the follower must finish the flight to engage.
    walkTo(sim, -side * STAIR.x, -21, observeEnemy);
    for (let i = 0; i < 65 / DT && (sim.entityFloor(enemy) !== to || sim.onStairs(enemy)); ++i) {
      sim.step(DT);
      observeEnemy();
    }
    expect(entered).toBe(true);
    expect(crossedTurn).toBe(true);
    expect(sim.onStairs(enemy)).toBe(false);
    expect(sim.entityFloor(enemy)).toBe(to);
    expect(sim.world.get(enemy, 'tf')!.y).toBeCloseTo(to * FLOOR_HEIGHT, 5);
  });
});
