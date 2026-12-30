import { describe, expect, it } from 'vitest';
import type { MeshBuilder } from '../src/engine/render/mesh';
import { buildArena, setDoorOpen } from '../src/game/map';
import { buildTowerFloor, buildTowerStair, FLOOR_HEIGHT, towerSceneFloors } from '../src/game/horde-tower-map';
import { HordeTowerSim } from '../src/game/horde-tower';
import { buildWorldMesh, buildDynamicMesh } from '../src/game/render/world-mesh';
import { roomWallMaterial } from '../src/game/render/horde-wall-materials';
import { ROOM_WALL_ATLAS } from '../src/engine/render/shaders';
import { emptyCommand } from '../src/game/types';
import { HEROES } from '../src/game/data/heroes';

// Point-in-triangle checks actual opaque mesh faces, not merely bounding boxes.
function faceAt(mesh: MeshBuilder, axis: number, p: number[]) {
  const other = [0, 1, 2].filter(n => n !== axis), cross = (a: number[], b: number[], c: number[]) => (b[other[0]] - a[other[0]]) * (c[other[1]] - a[other[1]]) - (b[other[1]] - a[other[1]]) * (c[other[0]] - a[other[0]]);
  for (let i = 0; i < mesh.data.length; i += 33) {
    const a = mesh.data.slice(i, i + 3), b = mesh.data.slice(i + 11, i + 14), c = mesh.data.slice(i + 22, i + 25);
    if ([a, b, c].some(v => Math.abs(v[axis] - p[axis]) > 1e-6) || Math.abs(cross(a, b, c)) < 1e-8) continue;
    const signs = [cross(a, b, p), cross(b, c, p), cross(c, a, p)];
    if (signs.every(n => n >= -1e-6) || signs.every(n => n <= 1e-6)) return true;
  }
  return false;
}
function signature(mesh: MeshBuilder) {
  let hash = 2166136261;
  for (const value of mesh.data) hash = Math.imul(hash ^ Math.round(value * 1e6), 16777619);
  return [mesh.count, hash];
}
function walkFlights(s: HordeTowerSim) {
  const side = Math.sign(s.stair!.to - s.stair!.from);
  for (const [x, z] of [[side * 8, -54], [-side * 8, -54], [-side * 8, -23.8]]) {
    for (let i = 0; i < 1100 && s.stair && Math.hypot(s.playerTf.x - x, s.playerTf.z - z) > .025; i++) {
      const speed = HEROES[s.player.hero].speed * s.player.speedMul;
      const dx = x - s.playerTf.x, dz = z - s.playerTf.z, distance = Math.hypot(dx, dz), factor = Math.min(1, distance / (speed / 60));
      s.step(1 / 60, { ...emptyCommand(), moveX: -dx / distance * factor, moveY: dz / distance * factor });
    }
  }
  expect(s.stair).toBeNull();
}

describe('physical Horde floor composition', () => {
  it.each([-4, -3, -2, -1, 0, 1, 2, 3, 4])('uses the facing room material on real vertical walls of floor %i', floor => {
    const arena = buildTowerFloor(floor, 71), mesh = buildWorldMesh(arena), grid = arena.grid;
    const expected = arena.zones!.map((_, zone) => roomWallMaterial(floor, zone));
    const drawn = new Set<number>(), invalid: number[] = [];
    for (let offset = 0; offset < mesh.data.length; offset += 66) {
      const material = mesh.data[offset + 10] & 255;
      if (material < ROOM_WALL_ATLAS.firstMaterial) continue;
      drawn.add(material);
      const [x, y, z, nx, ny, nz] = mesh.data.slice(offset, offset + 6);
      const opposite = offset + 22;
      const facingX = (x + mesh.data[opposite]) / 2 + nx * .25;
      const facingZ = (z + mesh.data[opposite + 2]) / 2 + nz * .25;
      if (ny !== 0 || y < floor * FLOOR_HEIGHT || y > floor * FLOOR_HEIGHT + 11
        || roomWallMaterial(floor, grid.zoneAt(facingX, facingZ)) !== material) invalid.push(material);
    }
    expect(invalid).toEqual([]);
    expect([...drawn].sort((a, b) => a - b)).toEqual(expected);
    expect(buildDynamicMesh(arena, 0).data.filter((value, i) => i % 11 === 10 && (value & 255) >= ROOM_WALL_ATLAS.firstMaterial)).toEqual([]);
  });
  const pairs = Array.from({ length: 8 }, (_, i) => i - 4).flatMap(lower => [{ from: lower, to: lower + 1 }, { from: lower + 1, to: lower }]);
  it.each(pairs)('renders every source and destination room before arrival ($from -> $to)', ({ from, to }) => {
    const source = buildTowerFloor(from, 71), destination = buildTowerFloor(to, 71);
    const soloCount = buildWorldMesh(source).count + buildWorldMesh(destination).count;
    const travel = buildTowerStair(from, to, source, destination), mesh = buildWorldMesh(travel);
    for (const floor of [source, destination]) for (const zone of floor.zones!) {
      const [x0, z0, x1, z1] = zone.rect;
      expect(faceAt(mesh, 1, [(x0 + x1) / 2, floor.hordeFloor! * FLOOR_HEIGHT, (z0 + z1) / 2]), `${floor.hordeFloor}: ${zone.id} must exist during travel`).toBe(true);
    }
    expect(mesh.count).toBeLessThanOrEqual(soloCount); // Shared flights are emitted once, not recursively.
    const x = to > from ? -8 : 8, y = to * FLOOR_HEIGHT + 1.5;
    expect(faceAt(mesh, 2, [x, y, -27]), 'no abyss-column wall across the destination doorway').toBe(false);
    expect(faceAt(buildDynamicMesh(travel, 0), 2, [x, y, -26]), 'destination return gate must be open during travel').toBe(false);
    expect(travel.grid.raycast(x, -28, x, -24, .05)).toBe(1);
  });
  it.each([-4, -3, -2, -1, 0, 1, 2, 3, 4])('bounds floor %i interior to a thin deck and one storey', floor => {
    const mesh = buildWorldMesh(buildTowerFloor(floor, 71)), base = floor * FLOOR_HEIGHT;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < mesh.data.length; i += 11) if (mesh.data[i + 2] > -21.9) { lo = Math.min(lo, mesh.data[i + 1]); hi = Math.max(hi, mesh.data[i + 1]); }
    expect(lo).toBeGreaterThanOrEqual(base - .4 - 1e-6); expect(hi).toBeLessThanOrEqual(base + FLOOR_HEIGHT - 1 + 1e-6);
    expect(faceAt(mesh, 2, [8, base - 10.5, -27])).toBe(false);
  });
  it.each([1, -1])('preserves independent closed doors and live dressing on both levels (%i)', to => {
    const source = buildTowerFloor(0, 71), destination = buildTowerFloor(to, 71);
    setDoorOpen(source, 0, true);
    source.props.push({ rect: [1, -18, 2, -17], h: 50, mat: 8 });
    destination.props.push({ rect: [3, -18, 4, -17], h: 50, mat: 8 });
    const travel = buildTowerStair(0, to, source, destination), mesh = buildWorldMesh(travel);
    expect(faceAt(mesh, 0, [1, 10.5, -17.5])).toBe(true); expect(faceAt(mesh, 0, [3, to * 12 + 10.5, -17.5])).toBe(true);
    const closedFace = (floor: number) => [-16.4, floor * 12 + 2, -8];
    let dynamic = buildDynamicMesh(travel, 0);
    expect(faceAt(dynamic, 0, closedFace(0))).toBe(false); expect(faceAt(dynamic, 0, closedFace(to))).toBe(true);
    setDoorOpen(source, 0, false); setDoorOpen(destination, 0, true);
    dynamic = buildDynamicMesh(travel, 0);
    expect(faceAt(dynamic, 0, closedFace(0))).toBe(true); expect(faceAt(dynamic, 0, closedFace(to))).toBe(false);
  });
  it.each([1, -1])('keeps identical static geometry through physical arrival and return (%i)', to => {
    const s = new HordeTowerSim({ hero: 'christian', seed: 71, startValor: 100000 });
    s.phase = 'intermission'; s.phaseT = 22; s.stats.roundsSurvived = 12;
    Object.assign(s.playerTf, { x: Math.sign(to) * 8, px: Math.sign(to) * 8, z: -22, pz: -22 });
    const source = s.arena; setDoorOpen(source, 0, true); expect(s.beginStair(to)).toBe(true);
    const destination = s.floors.get(to)!.arena, before = signature(buildWorldMesh(s.arena));
    const floors = [source.hordeFloor!, destination.hordeFloor!].sort((a, b) => a - b);
    expect(towerSceneFloors(s.arena).map(floor => floor.hordeFloor)).toEqual(floors);
    walkFlights(s); expect(s.arena.hordeFloor).toBe(to); expect(signature(buildWorldMesh(s.arena))).toEqual(before);
    expect(s.beginStair(0, true)).toBe(true);
    expect(towerSceneFloors(s.arena).map(floor => floor.hordeFloor)).toEqual(floors);
    expect(signature(buildWorldMesh(s.arena))).toEqual(before);
    walkFlights(s); expect(s.arena).toBe(source); expect(source.doors[0].open).toBe(true);
    expect(signature(buildWorldMesh(s.arena))).toEqual(before);
  });
  it('never follows peer chains beyond two floors, and leaves the non-Horde abyss intact', () => {
    const a = buildTowerFloor(0, 71), b = buildTowerFloor(1, 71), c = buildTowerFloor(2, 71);
    buildTowerStair(0, 1, a, b); const travel = buildTowerStair(1, 2, b, c);
    expect(towerSceneFloors(travel)).toEqual([b, c]); expect(towerSceneFloors(a)).toEqual([a, b]);
    const ordinary = buildWorldMesh(buildArena()); expect(faceAt(ordinary, 2, [8, -10.5, -27])).toBe(true);
  });
});
