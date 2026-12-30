import { describe, expect, it, vi } from 'vitest';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildTowerFloor, FLOOR_HEIGHT, setTowerStairAccess, STAIR, stairHeight } from '../src/game/horde-tower-map';
import { emptyCommand } from '../src/game/types';
import { spawnCompanions } from '../src/game/companions';
import { HEROES } from '../src/game/data/heroes';

function setup(from = 0, direction = 1, combat = false) {
  const s = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000, godMode: true });
  if (from) {
    s.floor = from; s.floors.set(from, s.newState(buildTowerFloor(from, 71))); s.useArena(s.floorState.arena);
  }
  s.stats.roundsSurvived = 12; s.phase = combat ? 'combat' : 'intermission';
  s.phaseT = 10000; s.spawnTimer = 10000; s.toSpawn = 100;
  s.unlocked.add(from); s.unlocked.add(from + direction); setTowerStairAccess(s.arena, s.unlocked);
  Object.assign(s.playerTf, { x: direction * STAIR.x, px: direction * STAIR.x, z: -24.9, pz: -24.9, y: from * FLOOR_HEIGHT, py: from * FLOOR_HEIGHT });
  return s;
}
function lockNext(s: HordeTowerSim, to: number) {
  s.unlocked.delete(to);
  setTowerStairAccess(s.arena, s.unlocked);
}
function walkTo(s: HordeTowerSim, x: number, z: number) {
  const speed = HEROES[s.player.hero].speed * s.player.speedMul;
  for (let i = 0; i < 1400 && s.stair && Math.hypot(s.playerTf.x - x, s.playerTf.z - z) > .03; i++) {
    const dx = x - s.playerTf.x, dz = z - s.playerTf.z, n = Math.hypot(dx, dz), gain = Math.min(1, n / (speed / 60));
    s.step(1 / 60, { ...emptyCommand(), moveX: -dx / n * gain, moveY: dz / n * gain });
    if (s.stair?.entered) expect(Math.abs(s.playerTf.y - stairHeight(Math.min(s.stair.from, s.stair.to), s.playerTf.x, s.playerTf.z))).toBeLessThanOrEqual(STAIR.rise * 2);
  }
}
function complete(s: HordeTowerSim, to: number) {
  const side = Math.sign(to - s.stair!.from);
  walkTo(s, side * 8, -54); walkTo(s, -side * 8, -54); walkTo(s, -side * 8, -23.8);
  expect(s.floor).toBe(to); expect(s.stair).toBeNull(); expect(s.playerTf.y).toBe(to * FLOOR_HEIGHT);
}
function enter(s: HordeTowerSim) {
  for (let i = 0; i < 45 && !s.stair; i++) s.step(1 / 60, { ...emptyCommand(), moveY: -1 });
  expect(s.stair).not.toBeNull();
}

describe('Horde stair services and safe physical entrances', () => {
  it.each([false, true])('a full carry / refunded Catalogue offer never traps a hero on the current floor (combat=%s)', combat => {
    const s = setup(0, 1, combat), valor = s.valor;
    s.canReceiveWeapon = () => false;
    Object.assign(s.catalogue, { state: 'ready', weapon: 'service_pistol', t: Infinity, paid: 0 });
    const waiting = s.catalogue;
    enter(s); complete(s, 1);
    expect(s.floors.get(0)!.runtime!.catalogue).toBe(waiting);
    expect(waiting).toMatchObject({ state: 'ready', t: Infinity, paid: 0 });
    // Return to the original desk without silently claiming or duplicating it.
    Object.assign(s.playerTf, { x: -8, px: -8, z: -22, pz: -22 });
    expect(s.beginStair(0)).toBe(true); complete(s, 0);
    expect(s.catalogue).toBe(waiting); expect(s.player.spoils.every(w => !w)).toBe(true);
    expect(s.valor).toBeGreaterThanOrEqual(valor);
  });
  it.each(['ready', 'rolling'] as const)('paid %s delivery pauses on the flight and survives return without a refund or missing-desk crash', state => {
    const s = setup(0, -1, true);
    Object.assign(s.catalogue, { state, weapon: 'service_pistol', t: 2, paid: 950 });
    s.valor -= 950; const waiting = s.catalogue;
    enter(s); const remaining = waiting.t;
    walkTo(s, -8, -40); expect(waiting.t).toBe(remaining);
    complete(s, -1); expect(s.floors.get(0)!.runtime!.catalogue).toBe(waiting);
    expect(waiting.paid).toBe(950); expect(waiting.state).toBe(state);
    Object.assign(s.playerTf, { x: 8, px: 8, z: -22, pz: -22 });
    expect(s.beginStair(0)).toBe(true); complete(s, 0);
    expect(s.catalogue).toBe(waiting); expect(waiting.t).toBe(remaining);
    s.step(1 / 60); expect(waiting.t).toBeLessThan(remaining);
  });
  it('a stale tempering channel is refunded once, not mistaken for an active attack or completed upgrade', () => {
    const s = setup(), apply = vi.fn();
    Object.assign(s.playerTf, { z: -25.3, pz: -25.3 });
    s.fontChannel = { t: 1, dur: 3, cost: 5000, apply }; s.valor -= 5000;
    const reserved = s.valor;
    expect(s.beginStair(1, true)).toBe(true);
    s.step(1 / 60);
    expect(s.fontChannel).toBeNull(); expect(s.valor).toBe(reserved + 5000);
    expect(apply).not.toHaveBeenCalled(); complete(s, 1);
    expect(s.fontChannel).toBeNull(); expect(apply).not.toHaveBeenCalled();
  });
  it('a genuine vulnerable tempering channel still blocks travel with an accurate message', () => {
    const s = setup(); s.player.state = 'font';
    Object.assign(s.playerTf, { z: -25.3, pz: -25.3 });
    s.fontChannel = { t: 1, dur: 3, cost: 5000, apply: vi.fn() };
    expect(s.stairDenial(1)).toContain('tempering');
    expect(s.beginStair(1, true)).toBe(false); expect(s.fontChannel).not.toBeNull();
  });
  it.each([{ from: 0, direction: 1 }, { from: 0, direction: -1 }, { from: 2, direction: -1 }, { from: -2, direction: 1 }])('a locked gate stops at the solid landing at any elevation ($from / $direction)', ({ from, direction }) => {
    const s = setup(from, direction); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]);
    lockNext(s, from + direction);
    const p2 = s.world.get(s.companions[0].e, 'tf')!;
    Object.assign(p2, { x: 0, px: 0, z: -12, pz: -12, y: from * FLOOR_HEIGHT, py: from * FLOOR_HEIGHT });
    const grid = s.arena.grid, before = { solid: [...grid.solid], nav: [...grid.navCost] }, valor = s.valor;
    for (let i = 0; i < 180; i++) {
      s.step(1 / 60, { ...emptyCommand(), moveY: -1, sprint: true });
      expect(s.stair).toBeNull(); expect(s.playerTf.z - s.playerActor.radius).toBeGreaterThanOrEqual(STAIR.entry - 1e-6);
      expect(s.playerTf.y).toBe(from * FLOOR_HEIGHT);
    }
    expect([...grid.solid]).toEqual(before.solid); expect([...grid.navCost]).toEqual(before.nav);
    expect(s.valor).toBe(valor);
    // Once the gate is purchased, P1 walks through with P2 still elsewhere.
    s.unlocked.add(from + direction); setTowerStairAccess(s.arena, s.unlocked);
    for (let i = 0; i < 30 && !s.stair?.entered; i++) s.step(1 / 60, { ...emptyCommand(), moveY: -1 });
    expect(s.stair?.to).toBe(from + direction);
    expect(s.stairFor(s.companions[0].e)).toBeNull();
  });
  it('P2 respects a locked gate and can cross after it opens with P1 elsewhere', () => {
    const s = setup(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]);
    lockNext(s, 1);
    Object.assign(s.playerTf, { x: 0, px: 0, z: -12, pz: -12 });
    const p2 = s.world.get(s.companions[0].e, 'tf')!;
    Object.assign(p2, { x: 8, px: 8, z: -24.9, pz: -24.9 });
    for (let i = 0; i < 120; i++) s.step(1 / 60, emptyCommand(), { ...emptyCommand(), moveY: -1, sprint: true });
    expect(s.stair).toBeNull(); expect(p2.z - s.world.get(s.companions[0].e, 'actor')!.radius).toBeGreaterThanOrEqual(STAIR.entry - 1e-6);
    expect(p2.y).toBe(0);
    s.unlocked.add(1); setTowerStairAccess(s.arena, s.unlocked);
    for (let i = 0; i < 30; i++) s.step(1 / 60, emptyCommand(), { ...emptyCommand(), moveY: -1 });
    expect(s.stairFor(s.companions[0].e)?.entered).toBe(true);
    expect(p2.y).toBeGreaterThan(0); expect(s.stair).toBeNull();
  });
  it.each([1, -1])('a downed AI follower stays behind without blocking a purchased flight (%s)', direction => {
    const s = setup(0, direction); spawnCompanions(s, [{ hero: 'natalie', level: 1 }]);
    const c = s.companions[0]; c.state = 'downed'; c.downT = 10000;
    const transform = s.world.get(c.e, 'tf')!;
    Object.assign(transform, { x: 0, px: 0, z: -12, pz: -12 });
    const before = { x: transform.x, y: transform.y, z: transform.z };
    enter(s); complete(s, direction);
    expect(s.entityFloor(c.e)).toBe(0); expect(transform).toMatchObject(before);
    expect(c.state).toBe('downed'); expect(s.stairFor(c.e)).toBeNull();
  });
  it('an exception restores the grid and global elevations instead of leaving invisible stair gates behind', () => {
    const s = setup(2, -1), grid = s.arena.grid, before = { solid: [...grid.solid], nav: [...grid.navCost], collide: grid.collide };
    vi.spyOn(s, 'stepStatus').mockImplementation(() => { throw Error('test floor update failure'); });
    expect(() => s.step(1 / 60)).toThrow('test floor update failure');
    expect([...grid.solid]).toEqual(before.solid); expect([...grid.navCost]).toEqual(before.nav);
    expect(grid.collide).toBe(before.collide);
    expect(s.playerTf.y).toBe(2 * FLOOR_HEIGHT);
  });
  it.each(['sprint', 'dodge', 'knockback'] as const)('a fast %s cannot tunnel through a denied entrance on a slow frame', motion => {
    const s = setup(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]);
    lockNext(s, 1);
    Object.assign(s.world.get(s.companions[0].e, 'tf')!, { x: 0, px: 0, z: -12, pz: -12 });
    if (motion === 'knockback') s.playerActor.knockZ = -40;
    s.step(.25, { ...emptyCommand(), moveY: -1, sprint: motion === 'sprint', dodge: motion === 'dodge' });
    expect(s.stair).toBeNull(); expect(s.playerTf.z - s.playerActor.radius).toBeGreaterThanOrEqual(STAIR.entry - 1e-6);
    expect(s.playerTf.y).toBe(0);
  });
});
