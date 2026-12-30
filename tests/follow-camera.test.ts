import { describe, expect, it } from 'vitest';
import { Grid } from '../src/engine/grid';
import { wrapAngle } from '../src/engine/math';
import { FIRST_PERSON_EYE_HEIGHT, OrbitCamera, worldToScreen } from '../src/game/render/camera';
import { applyCombatView } from '../src/game/command';
import { TowerCamera } from '../src/game/client';
import { FIREARMS } from '../src/game/data/weapons';
import { firearmInHand, stepRanged } from '../src/game/guns';
import { giveWeapon } from '../src/game/player';
import { emptyCommand } from '../src/game/types';
import { gameplayCameraContext } from '../src/game/render/camera-context';
import { Sim } from '../src/game/sim';

const shot = { ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0] as [number, number, number], fovPunch: 0, aspect: 16 / 9 };
const frame = 1 / 60;

function openGrid() {
  const grid = new Grid(-20, -20, 40, 40);
  grid.solid.fill(0);
  return grid;
}

function focusX(cam: OrbitCamera) { return cam.eye[0] + cam.fwd[0] * cam.dist; }

describe('third-person follow camera', () => {
  it('follows the player position from a centered and elevated angle without free look', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    const followYaw = Math.PI / 4;
    cam.snap(0, 0, 0, followYaw);
    for (let i = 0; i < 120; i++) {
      cam.orientAim(false, [0.6, -0.4]);
      cam.update(frame, 0, 0, 0, grid, { ...shot, followYaw });
    }
    expect(cam.yaw).toBeCloseTo(followYaw, 6);
    expect(cam.pitch).toBeCloseTo(0.42);
    expect(cam.eye[1]).toBeGreaterThan(3);
    expect(cam.dist).toBeGreaterThan(cam.settings.distance);
    // There is no lateral shoulder offset once ordinary framing settles.
    expect(cam.eye[0] * cam.right[0] + cam.eye[2] * cam.right[2]).toBeCloseTo(0);
    const before = [...cam.eye];
    for (let i = 0; i < 120; i++) cam.update(frame, 3, 0, 2, grid, { ...shot, followYaw });
    expect(cam.eye[0] - before[0]).toBeCloseTo(3);
    expect(cam.eye[2] - before[2]).toBeCloseTo(2);
    expect(cam.yaw).toBeCloseTo(followYaw, 6);
  });

  it('uses the current input and recoil for aim, then returns across the shortest yaw arc', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    const followYaw = Math.PI - 0.1;
    cam.snap(0, 0, 0, followYaw);
    cam.update(frame, 0, 0, 0, grid, { ...shot, followYaw, kick: { yaw: 0.04, pitch: 0.03 } });
    const pitchBefore = cam.pitch;
    cam.orientAim(true, [0.4, -0.16]);
    const aimedYaw = cam.yaw;
    expect(aimedYaw).toBeLessThan(0);
    expect(wrapAngle(cam.aimYaw - followYaw)).toBeCloseTo(0.44);
    expect(cam.aimPitch).toBeCloseTo(pitchBefore - 0.19);
    cam.update(frame, 0, 0, 0, grid, { ...shot, ads: 1 });
    expect(cam.yaw).toBe(aimedYaw);
    expect(cam.dist).toBeLessThan(2);

    cam.orientAim(false, [0.8, -0.7]);
    expect(cam.yaw).toBe(aimedYaw);
    cam.update(0.05, 0, 0, 0, grid, { ...shot, followYaw });
    const returning = wrapAngle(cam.yaw - followYaw);
    expect(returning).toBeGreaterThan(0.2);
    expect(returning).toBeLessThan(0.4);
    cam.orientAim(true, [0, 0]);
    cam.update(frame, 0, 0, 0, grid, { ...shot, ads: 1 });
    expect(wrapAngle(cam.yaw - followYaw)).toBeCloseTo(returning, 6);
    for (let i = 0; i < 120; i++) cam.update(frame, 0, 0, 0, grid, { ...shot, followYaw });
    expect(wrapAngle(cam.yaw - followYaw)).toBeCloseTo(0);
  });

  it('still pulls in at walls and eases back out', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    cam.snap(0, 0, 0.5, 0);
    for (let i = 0; i < 120; i++) cam.update(frame, 0, 0, 0.5, grid, { ...shot, followYaw: 0 });
    const unobstructed = cam.dist;
    grid.fill(-5, -3, 5, -2, cell => { grid.solid[cell] = 10; });
    cam.update(frame, 0, 0, 0.5, grid, { ...shot, followYaw: 0 });
    const blocked = cam.dist;
    expect(blocked).toBeLessThan(3);
    expect(cam.eye[2]).toBeGreaterThan(-2);
    grid.solid.fill(0);
    cam.update(frame, 0, 0, 0.5, grid, { ...shot, followYaw: 0 });
    expect(cam.dist).toBeGreaterThan(blocked);
    expect(cam.dist).toBeLessThan(unobstructed);
  });

  it('respects authored view angles and explicit enemy lock-on', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    cam.snap(0, 0, 0, -0.4);
    cam.pitch = -0.14;
    cam.update(frame, 0, 0, 0, grid, shot);
    expect(cam.yaw).toBe(-0.4);
    expect(cam.pitch).toBe(-0.14);
    cam.update(0.1, 0, 0, 0, grid, { ...shot, followYaw: -0.4, lockAt: [5, 0] });
    expect(cam.yaw).toBeGreaterThan(0);
  });

  it('leads movement and nearby points of interest without pushing the focus through a wall', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    const motion = { ...shot, followYaw: 0, follow: { velocity: [7, 0] as const, interest: [3, 0] as const } };
    cam.snap(0.5, 0, 0, 0);
    for (let i = 0; i < 80; i++) cam.update(frame, 0.5, 0, 0, grid, motion);
    expect(focusX(cam)).toBeGreaterThan(1.5);
    expect(cam.yaw).toBeCloseTo(0);

    grid.fill(1, -1, 2, 1, cell => { grid.solid[cell] = 10; });
    cam.update(frame, 0.5, 0, 0, grid, motion);
    const againstWall = focusX(cam);
    expect(againstWall).toBeGreaterThan(0.5);
    expect(againstWall).toBeLessThan(0.9);
    grid.solid.fill(0);
    cam.update(frame, 0.5, 0, 0, grid, motion);
    expect(focusX(cam)).toBeGreaterThan(againstWall);
    expect(focusX(cam)).toBeLessThan(1);
  });

  it('backs up and lifts for combat pressure, with a calmer view in tight spaces', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    const calm = { ...shot, followYaw: 0, follow: { pressure: 0 } };
    const combat = { ...calm, follow: { pressure: 1 } };
    for (let i = 0; i < 120; i++) cam.update(frame, 0, 0, 0, grid, calm);
    const quiet = { distance: cam.dist, height: cam.eye[1], pitch: cam.pitch };
    for (let i = 0; i < 120; i++) cam.update(frame, 0, 0, 0, grid, combat);
    const busy = { distance: cam.dist, height: cam.eye[1], pitch: cam.pitch };
    expect(busy.distance).toBeGreaterThan(quiet.distance + 1.4);
    expect(busy.height).toBeGreaterThan(quiet.height + 1);
    expect(busy.pitch).toBeGreaterThan(quiet.pitch + 0.1);
    for (let i = 0; i < 120; i++) cam.update(frame, 0, 0, 0, grid, { ...combat, follow: { pressure: 1, constrained: true } });
    expect(cam.dist).toBeLessThan(busy.distance - 0.7);
    expect(cam.pitch).toBeLessThan(busy.pitch - 0.05);
  });

  it('can use an authored resting pitch in ordinary follow', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    for (let i = 0; i < 90; i++) cam.update(frame, 0, 0, 0, grid, { ...shot, followYaw: 0, follow: { basePitch: -0.06 } });
    expect(cam.pitch).toBeCloseTo(-0.06, 3);
  });

  it('detects a grazing wall the center ray misses and keeps the bearing in constrained travel', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    const hallway = { ...shot, followYaw: 0, follow: { constrained: true } };
    cam.snap(0.08, 0, 2, 0);
    for (let i = 0; i < 80; i++) cam.update(frame, 0.08, 0, 2, grid, hallway);
    grid.fill(-1, -1, 0, 0, cell => { grid.solid[cell] = 10; });
    expect(grid.raycast(0.08, 2, 0.08, -4)).toBe(1);
    for (let i = 0; i < 120; i++) cam.update(frame, 0.08, 0, 2, grid, hallway);
    expect(cam.dist).toBeLessThan(2.2);
    expect(cam.eye[2]).toBeGreaterThan(0);
    expect(cam.yaw).toBeCloseTo(0);
  });

  it('gives severe obstruction time to justify a nearby heading and returns only after a steady opening', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    const normal = { ...shot, followYaw: 0, follow: {} };
    const placeWall = () => grid.fill(0, -1, 2, 0, cell => { grid.solid[cell] = 10; });
    const update = () => cam.update(frame, 0.2, 0, 2, grid, normal);
    cam.snap(0.2, 0, 2, 0);
    for (let i = 0; i < 80; i++) update();
    placeWall();
    for (let i = 0; i < 6; i++) update();
    expect(cam.yaw).toBeCloseTo(0);
    const stopped = cam.dist;
    for (let i = 0; i < 65; i++) update();
    expect(cam.yaw).toBeGreaterThan(0.15);
    expect(cam.yaw).toBeLessThanOrEqual(Math.PI / 6);
    expect(cam.dist).toBeGreaterThan(stopped + 1);

    const aroundCorner = cam.yaw;
    grid.solid.fill(0);
    for (let i = 0; i < 12; i++) update();
    expect(cam.yaw).toBeCloseTo(aroundCorner, 2);
    placeWall();
    for (let i = 0; i < 12; i++) update();
    expect(cam.yaw).toBeCloseTo(aroundCorner, 2);
    grid.solid.fill(0);
    for (let i = 0; i < 90; i++) update();
    expect(cam.yaw).toBeCloseTo(0, 2);
  });

  it('never changes the world bearing of a movement gesture held through an automatic turn', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    const normal = { ...shot, followYaw: 0, follow: {} };
    cam.snap(.2, 0, 2, 0);
    expect(cam.followInputYaw(0, 1, 0)).toBe(0);
    grid.fill(0, -1, 2, 0, cell => { grid.solid[cell] = 10; });
    for (let i = 0; i < 100; i++) cam.update(frame, .2, 0, 2, grid, normal);
    expect(cam.yaw).toBeGreaterThan(.15);
    expect(cam.followInputYaw(0, 1, 0)).toBe(0);
    cam.followInputYaw(0, 0, 0);
    expect(cam.followInputYaw(0, 1, 0)).toBeCloseTo(cam.yaw, 2);
    cam.snap(.2, 0, 2, 0);
    expect(cam.followInputYaw(0, 1, 0)).toBe(0);
  });

  it('frames visible threats without reacting to enemies through walls or on another level', () => {
    const sim = new Sim({ hero: 'christian', seed: 18 });
    const grid = openGrid(), player = sim.playerTf;
    Object.assign(player, { x: 0.3, px: 0.3, y: 0, z: 0.3, pz: 0.3 });
    const seen = sim.spawnEnemy('orc_grunt', 1, 4);
    const walled = sim.spawnEnemy('orc_grunt', 5, .3);
    const upstairs = sim.spawnEnemy('orc_grunt', 2, 2);
    sim.world.get(upstairs, 'tf')!.y = 12;
    sim.world.flush();
    sim.rebuildHash();
    grid.fill(3, -1, 4, 1, cell => { grid.solid[cell] = 10; });
    const visible = gameplayCameraContext(sim, player, grid, null, false, -1, walled);
    expect(visible.interest).toEqual([1, 4]);
    expect(visible.pressure).toBeGreaterThan(.2);
    expect(visible.pressure).toBeLessThan(.4);
    sim.world.get(seen, 'actor')!.dead = true;
    expect(gameplayCameraContext(sim, player, grid, null, false, -1, walled)).toMatchObject({ pressure: 0 });
    expect(gameplayCameraContext(sim, player, grid, null, true, -1, seen)).toMatchObject({ constrained: true });
  });
});

describe('controller orbit', () => {
  it('holds a chosen view and lets simultaneous stick input intentionally steer held movement', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    cam.snap(0, 0, 0, 0);
    const normal = { ...shot, followYaw: 0, follow: {} };
    for (let i = 0; i < 60; i++) cam.update(frame, 0, 0, 0, grid, normal);
    expect(cam.followInputYaw(0, 1, 0)).toBe(0);
    expect(cam.orbitWithStick([0, 0])).toBe(false);
    expect(cam.orbitWithStick([.75, -.3])).toBe(true);
    const pitch = cam.pitch;
    expect(cam.followInputYaw(0, 1, 0, true)).toBeCloseTo(.75);
    for (let i = 0; i < 240; i++) cam.update(frame, 0, 0, 0, grid, normal);
    expect(cam.yaw).toBeCloseTo(.75, 6);
    expect(cam.pitch).toBeCloseTo(pitch, 6);
    cam.recenterOrbit();
    cam.followInputYaw(0, 0, 0);
    cam.update(frame, 0, 0, 0, grid, normal);
    const firstStep = cam.followInputYaw(0, 1, 0);
    expect(firstStep).toBeCloseTo(cam.yaw, 6);
    for (let i = 0; i < 120; i++) cam.update(frame, 0, 0, 0, grid, normal);
    expect(cam.yaw).toBeCloseTo(0);
    expect(cam.followInputYaw(0, 1, 0)).toBeCloseTo(firstStep, 6);
  });

  it('retains movement lead, combat widening and obstruction at the manual angle', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    cam.snap(0, 0, 0, 0);
    cam.orbitWithStick([.75, 0]);
    const normal = { ...shot, followYaw: 0, follow: {} };
    for (let i = 0; i < 90; i++) cam.update(frame, 0, 0, 0, grid, normal);
    const calmBoom = cam.dist, calmX = focusX(cam);
    const fighting = { ...normal, follow: { pressure: 1, velocity: [6, 0] as const } };
    for (let i = 0; i < 90; i++) cam.update(frame, 0, 0, 0, grid, fighting);
    expect(cam.dist).toBeGreaterThan(calmBoom + 1.4);
    expect(focusX(cam)).toBeGreaterThan(calmX + 1);
    expect(cam.yaw).toBeCloseTo(.75, 6);
    const obstructed = { raycast: () => .2 } as unknown as Grid;
    cam.update(frame, 0, 0, 0, obstructed, fighting);
    expect(cam.dist).toBeLessThan(calmBoom / 2);
    expect(cam.yaw).toBeCloseTo(.75, 6);
  });

  it('hands controller aim back to orbit and clears it on an authored cut', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    cam.snap(0, 0, 0, 0);
    cam.orbitWithStick([.3, .1]);
    cam.update(frame, 0, 0, 0, grid, { ...shot, followYaw: 0, follow: {} });
    cam.orientAim(true, [.6, -.15], true);
    cam.update(frame, 0, 0, 0, grid, { ...shot, ads: 1 });
    const aimingPitch = cam.pitch;
    for (let i = 0; i < 120; i++) cam.update(frame, 0, 0, 0, grid, { ...shot, followYaw: 0, follow: {} });
    expect(cam.yaw).toBeCloseTo(.9, 6);
    expect(cam.pitch).toBeCloseTo(aimingPitch, 6);
    cam.snap(1, 0, 2, -1);
    for (let i = 0; i < 120; i++) cam.update(frame, 1, 0, 2, grid, { ...shot, followYaw: -1, follow: {} });
    expect(cam.yaw).toBeCloseTo(-1, 6);
    cam.orbitWithStick([.4, 0]);
    for (let i = 0; i < 120; i++) cam.update(frame, 1, 0, 2, grid, { ...shot, followYaw: -1, follow: { constrained: true }, allowControllerOrbit: false });
    expect(cam.yaw).toBeCloseTo(-1);
    for (let i = 0; i < 120; i++) cam.update(frame, 1, 0, 2, grid, { ...shot, followYaw: -1, follow: {} });
    expect(cam.yaw).toBeCloseTo(-.6);
  });
});


describe('first-person firearm camera', () => {
  it('keeps the selected bearing on stow when requested by the Android camera', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    cam.setFirstPerson(true, 0); cam.look(1.3, -.4);
    cam.setFirstPerson(false, 0, true);
    for (let i = 0; i < 120; i++) cam.update(frame, 0, 0, 0, grid, { ...shot, followYaw: 0, follow: {} });
    expect(cam.yaw).toBeCloseTo(1.3);
    expect(cam.pitch).toBeCloseTo(.42);
  });

  it('keeps free look through follow updates and restores third-person framing when stowed', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    cam.snap(0, 0, 0, -1);
    cam.setFirstPerson(true, .3);
    expect(cam.aimEye[0]).toBeNaN();
    cam.orientAim(true, [.25, -.4], true);
    expect(cam.orbitWithStick([.8, .4])).toBe(false);
    for (let i = 0; i < 40; i++) {
      cam.setFirstPerson(true, .3);
      cam.update(frame, 2, 3, 4, grid, { ...shot, followYaw: -1, follow: { pressure: 1 } });
    }
    expect(cam.firstPerson).toBe(true);
    expect(cam.yaw).toBeCloseTo(.55);
    expect(cam.pitch).toBeCloseTo(-.4);
    expect(cam.aimEye).toEqual(cam.eye);
    expect(cam.eye[1]).toBeCloseTo(3 + FIRST_PERSON_EYE_HEIGHT);
    expect(Math.hypot(cam.eye[0] - 2, cam.eye[2] - 4)).toBeLessThan(.2);
    expect(cam.dist).toBe(0);
    cam.setFirstPerson(false, .3);
    for (let i = 0; i < 100; i++) cam.update(frame, 2, 3, 4, grid, { ...shot, followYaw: -1 });
    expect(cam.firstPerson).toBe(false);
    expect(cam.yaw).toBeCloseTo(-1, 3);
    expect(cam.dist).toBeGreaterThan(4);
  });

  it('keeps each viewport independent and supports an explicit authored override', () => {
    const primary = new OrbitCamera(), guest = new OrbitCamera(), grid = openGrid();
    primary.setFirstPerson(true, 1);
    primary.orientAim(true, [0, 4]);
    primary.update(frame, 2, 0, 3, grid, shot);
    guest.snap(0, 0, 0, -.7);
    guest.update(frame, 0, 0, 0, grid, shot);
    expect(primary.pitch).toBeLessThan(Math.PI / 2);
    expect(guest.firstPerson).toBe(false);
    expect(guest.yaw).toBeCloseTo(-.7);
    primary.update(frame, 2, 0, 3, grid, { ...shot, firstPerson: false });
    expect(primary.firstPerson).toBe(false);
    expect(primary.dist).toBeGreaterThan(3);
  });

  it('keeps the eye and projection in front of a nearby wall', () => {
    const cam = new OrbitCamera(), grid = openGrid();
    cam.setFirstPerson(true, Math.PI / 2);
    cam.update(frame, .92, 0, .5, grid, shot);
    expect(cam.eye[0]).toBeGreaterThan(1);
    grid.fill(1, 0, 2, 1, cell => { grid.solid[cell] = 10; });
    cam.update(frame, .92, 0, .5, grid, shot);
    expect(cam.eye[0]).toBeGreaterThanOrEqual(.92);
    expect(cam.eye[0]).toBeLessThan(1);
    const screen = worldToScreen(cam.vp, cam.target[0], cam.target[1], cam.target[2], 800, 400);
    expect(screen[0]).toBeCloseTo(400, 3);
    expect(screen[1]).toBeCloseTo(200, 3);
    expect(screen[2]).toBe(true);
  });

  it('tracks the world-space eye through a tower flight without changing free-look angles', () => {
    const grid = openGrid();
    const cam = new TowerCamera(y => Math.round(y / 12) * 12);
    cam.setFirstPerson(true, -.75);
    cam.orientAim(true, [0, .16]);
    for (let y = -12; y <= 12; y += .25) {
      cam.update(frame, .5, y, .5, grid, shot);
      expect(cam.aimEye[1]).toBeCloseTo(y + FIRST_PERSON_EYE_HEIGHT);
      expect(cam.yaw).toBeCloseTo(-.75);
      expect(cam.pitch).toBeCloseTo(.16);
    }
  });

  it.each(FIREARMS)('selects %s only while actually held', firearm => {
    const sim = new Sim({ hero: 'christian', seed: 73 });
    expect(giveWeapon(sim, sim.player, firearm)).toBe(true);
    expect(firearmInHand(sim.player)?.def.id).toBe(firearm);
    sim.player.mode = 'melee';
    expect(firearmInHand(sim.player)).toBeUndefined();
  });

  it.each(['great_bow', 'throwing_knives', 'oil_flasks', 'word_of_heat', 'catalog_chains'])('keeps %s in third person', weapon => {
    const sim = new Sim({ hero: 'christian', seed: 73 });
    expect(giveWeapon(sim, sim.player, weapon)).toBe(true);
    expect(firearmInHand(sim.player)).toBeUndefined();
  });

  it.each([false, true])('aims a real pistol shot from its eye and stops it at a nearby wall (ADS %s)', aiming => {
    const fire = (wall: boolean) => {
      const sim = new Sim({ hero: 'christian', seed: 73 }), cam = new OrbitCamera(), grid = openGrid();
      sim.arena.grid = grid;
      Object.assign(sim.playerTf, { x: .5, y: 0, z: .8, yaw: Math.PI / 2 });
      expect(giveWeapon(sim, sim.player, 'service_pistol')).toBe(true);
      sim.player.swapT = 0;
      sim.player.adsT = aiming ? 1 : 0;
      const target = sim.spawnEnemy('orc_grunt', .5, 3);
      const enemy = sim.world.get(target, 'actor')!, before = enemy.hp;
      if (wall) grid.fill(0, 1, 1, 2, cell => { grid.solid[cell] = 10; });
      cam.setFirstPerson(true, 0);
      cam.update(frame, .5, 0, .8, grid, shot);
      const cmd = { ...emptyCommand(), aim: aiming, firePress: true };
      applyCombatView(cmd, cam, Math.PI / 2, Math.PI / 2, true);
      stepRanged(sim, sim.player, 0, cmd);
      const event = sim.drain().find(event => event.t === 'shot');
      expect(event).toMatchObject({ t: 'shot', ox: cam.eye[0], oy: cam.eye[1], oz: cam.eye[2] });
      return { hit: enemy.hp < before, end: event?.ez };
    };
    expect(fire(false).hit).toBe(true);
    const blocked = fire(true);
    expect(blocked.hit).toBe(false);
    expect(blocked.end).toBeCloseTo(1);
  });

  it('falls back to the current actor if a stale rendered eye crosses a wall corner', () => {
    const sim = new Sim({ hero: 'christian', seed: 73 }), grid = openGrid();
    sim.arena.grid = grid;
    Object.assign(sim.playerTf, { x: .9, y: 0, z: 1.3 });
    grid.fill(1, 1, 2, 2, cell => { grid.solid[cell] = 10; });
    expect(giveWeapon(sim, sim.player, 'service_pistol')).toBe(true);
    sim.player.swapT = 0;
    stepRanged(sim, sim.player, 0, {
      ...emptyCommand(), firstPerson: true, firePress: true, camYaw: Math.PI / 2,
      eyeX: 1.3, eyeY: FIRST_PERSON_EYE_HEIGHT, eyeZ: .9,
    });
    const shot = sim.drain().find(event => event.t === 'shot');
    expect(shot).toMatchObject({ t: 'shot', ox: .9, oy: FIRST_PERSON_EYE_HEIGHT, oz: 1.3 });
    expect(shot?.ex).toBeCloseTo(1);
  });
});
