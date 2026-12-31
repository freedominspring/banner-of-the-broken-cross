import { describe, expect, it, vi } from 'vitest';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor, FLOOR_HEIGHT } from '../src/game/horde-tower-map';
import { HERO_IDS, type HeroId } from '../src/game/data/heroes';
import { emptyCommand, type PlayerCommand } from '../src/game/types';
import { applyCompanionLoadout, spawnCompanions, compTf } from '../src/game/companions';
import { newProfile } from '../src/game/meta/save';
import { giveWeapon } from '../src/game/player';
import { TowerCamera } from '../src/game/client';

const FLOORS = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
const DT = 1 / 120;
function tower(floor: number, hero: HeroId = 'christian') {
  const s = new HordeTowerSim({ hero, seed: 71, companions: [], godMode: true });
  if (floor) {
    s.floor = floor; s.floors.set(floor, s.newState(buildTowerFloor(floor, 71)));
    s.useArena(s.floorState.arena);
  }
  s.phase = 'intermission'; s.phaseT = 3600; s.round = 2;
  Object.assign(s.playerTf, { x: 0, px: 0, y: floor * FLOOR_HEIGHT, py: floor * FLOOR_HEIGHT, z: -20, pz: -20 });
  s.player.mode = 'magic'; s.player.lastRanged = 'magic';
  s.player.focus = s.player.focusMax = s.player.radiance = s.player.radianceMax = 1000;
  s.drain(); return s;
}
function cameraCommand(floor: number, changes: Partial<PlayerCommand> = {}): PlayerCommand {
  // The live camera exports world coordinates. Its eye need not be at the
  // muzzle, and can still be smoothing from the preceding stair landing.
  return { ...emptyCommand(), eyeX: 0, eyeY: floor * FLOOR_HEIGHT + 1.35, eyeZ: -24, ...changes };
}
function cast(s: HordeTowerSim, command = cameraCommand(s.floor)) {
  if (s.player.hero === 'natalie') {
    s.step(DT, { ...command, fireHeld: true }); s.step(DT, command);
  } else s.step(DT, { ...command, firePress: true });
  return s.world.query('proj').map(e => ({ ...s.world.get(e, 'tf')!, kind: s.world.get(e, 'proj')!.kind }));
}
function target(s: HordeTowerSim, x = 0, z = -13) {
  const e = s.spawnEnemy('orc_grunt', x, z), a = s.world.get(e, 'actor')!;
  a.hp = a.maxHp = 10000; a.bound = 100; return e;
}

describe('Horde camera aim and projectiles on every storey', () => {
  for (const pitch of [-.22, .07, .45]) it.each(FLOORS)(`real TowerCamera pitch ${pitch}: identical local trajectory on floor %i`, floor => {
    const fire = (floor: number) => {
      const s = tower(floor), camera = new TowerCamera(() => floor * FLOOR_HEIGHT);
      camera.snap(0, floor * FLOOR_HEIGHT, -20, .25); camera.pitch = pitch;
      for (let i = 0; i < 10; i++) camera.update(DT, 0, floor * FLOOR_HEIGHT, -20, s.arena.grid,
        { ads: .5, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0], fovPunch: 0, aspect: 16 / 9 });
      return cast(s, cameraCommand(floor, { eyeX: camera.eye[0], eyeY: camera.eye[1], eyeZ: camera.eye[2], camYaw: camera.aimYaw, camPitch: camera.aimPitch }))[0];
    };
    const shot = fire(floor), baseline = fire(0);
    expect(shot).toBeDefined();
    for (const key of ['vx', 'vy', 'vz'] as const) expect(shot[key]).toBeCloseTo(baseline[key], 8);
    expect(shot.y - floor * FLOOR_HEIGHT).toBeCloseTo(baseline.y, 8);
  });
  for (const hero of HERO_IDS) {
    it.each(FLOORS)(`${hero}: camera-relative launch matches floor zero on floor %i`, floor => {
      const baseline = cast(tower(0, hero)), shots = cast(tower(floor, hero));
      expect(shots.length).toBeGreaterThan(0); expect(shots).toHaveLength(baseline.length);
      shots.forEach((shot, i) => {
        const original = baseline[i]; expect(shot.kind).toBe(original.kind);
        for (const key of ['x', 'z', 'vx', 'vy', 'vz'] as const) expect(shot[key], key).toBeCloseTo(original[key], 8);
        expect(shot.y - floor * FLOOR_HEIGHT).toBeCloseTo(original.y, 8);
        expect(shot.py - floor * FLOOR_HEIGHT).toBeCloseTo(original.py, 8);
      });
    });
  }
  it.each(FLOORS)('a precisely aimed non-homing Natalie thread damages an enemy on floor %i', floor => {
    const s = tower(floor, 'natalie'), e = target(s), before = s.world.get(e, 'actor')!.hp;
    cast(s);
    for (let i = 0; i < 40; i++) s.step(DT, cameraCommand(floor));
    expect(s.world.get(e, 'actor')!.hp).toBeLessThan(before);
    expect(s.playerTf.y).toBe(floor * FLOOR_HEIGHT);
    expect(s.world.get(e, 'tf')!.y).toBe(floor * FLOOR_HEIGHT);
  });
  it.each(FLOORS)('hitscan also follows the camera on floor %i', floor => {
    const s = tower(floor), e = target(s), before = s.world.get(e, 'actor')!.hp;
    giveWeapon(s, s.player, 'service_pistol'); s.player.mode = 'gun'; s.player.lastRanged = 'gun'; s.player.swapT = 0;
    s.player.adsT = 1;
    s.step(DT, cameraCommand(floor, { aim: true, firePress: true }));
    expect(s.world.get(e, 'actor')!.hp).toBeLessThan(before);
    const shot = s.drain().find(ev => ev.t === 'shot' && ev.gun === 'service_pistol');
    expect(shot?.t).toBe('shot');
    if (shot?.t === 'shot') expect(shot.oy).toBeCloseTo(floor * FLOOR_HEIGHT + 1.45);
  });
  it.each([-4, -1, 1, 4])('P2 relocated native Thread uses P2 camera and reward ownership on floor %i', floor => {
    const s = tower(floor); spawnCompanions(s, [{ hero: 'natalie', level: 5, human: true }]);
    const c = s.companions[0], profile = newProfile(71);
    profile.heroes.natalie.level = 5;
    applyCompanionLoadout(s, c, profile);
    c.combatLoadout!.spells.main = 'natalie:alternate'; c.combatLoadout!.spells.alternate = 'natalie:primary';
    const t = compTf(s, c); Object.assign(t, { x: -3, px: -3, z: -20, pz: -20, y: floor * FLOOR_HEIGHT, py: floor * FLOOR_HEIGHT });
    const e = target(s, -3), before = s.world.get(e, 'actor')!.hp;
    const p1 = cameraCommand(floor, { camYaw: Math.PI / 2 });
    const p2 = cameraCommand(floor, { eyeX: -3, alt: true });
    s.step(DT, p1, p2);
    const projectile = s.world.query('proj').find(e => s.world.get(e, 'proj')!.kind === 'thread');
    expect(projectile).toBeDefined();
    expect(s.world.get(projectile!, 'proj')).toMatchObject({ ownerHero: 'natalie', ownerCompanion: c.slot });
    for (let i = 0; i < 40; i++) s.step(DT, p1, { ...p2, alt: false });
    expect(s.world.get(e, 'actor')!.hp).toBeLessThan(before);
    expect(p2.eyeY).toBe(floor * FLOOR_HEIGHT + 1.35);
  });
  it('does not mutate/rebase cached world commands, preserves smoothing and muzzle fallback', () => {
    const s = tower(-4), p1 = cameraCommand(-4, { eyeY: -43.7 }), p2 = cameraCommand(-4, { eyeY: -45.1 });
    s.step(DT, p1, p2); s.step(DT, p1, p2);
    expect(p1.eyeY).toBe(-43.7); expect(p2.eyeY).toBe(-45.1);
    expect(s.cmd).toBe(p1); expect(s.humanCmd).toBe(p2);
    const original = cast(tower(0), emptyCommand()), fallback = cast(tower(-4), emptyCommand());
    expect(fallback[0].vy).toBeCloseTo(original[0].vy, 8);
  });
  it('restores world commands and heights when the local simulation throws', () => {
    const s = tower(2), command = cameraCommand(2);
    vi.spyOn(s, 'stepDirector').mockImplementation(() => { throw new Error('test interruption'); });
    const guest = cameraCommand(2, { eyeY: 25.7 });
    expect(() => s.step(DT, command, guest)).toThrow('test interruption');
    expect(s.cmd).toBe(command); expect(command.eyeY).toBe(25.35);
    expect(s.humanCmd).toBe(guest); expect(guest.eyeY).toBe(25.7);
    expect(s.playerTf.y).toBe(24); expect(s.arena.terrainHeight!(0, -20)).toBe(24);
  });
});
