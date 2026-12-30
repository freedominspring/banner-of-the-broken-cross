import { describe, expect, it } from 'vitest';
import { Grid } from '../src/engine/grid';
import { buildTowerFloor, setTowerStairAccess, STAIR } from '../src/game/horde-tower-map';

const openGrid = () => {
  const grid = new Grid(-2, -2, 4, 4);
  grid.solid.fill(0);
  return grid;
};

describe('grid collision hit checks', () => {
  it('keeps exact face and corner contact clear and detects a slight overlap', () => {
    const grid = openGrid();
    grid.solid[grid.cellAt(1.5, 1.5)] = 1.2;
    expect(grid.overlapsSolid(0.5, 1.5, 0.5)).toBe(false);
    expect(grid.overlapsSolid(0.500001, 1.5, 0.5)).toBe(true);
    expect(grid.overlapsSolid(0.625, 0.5, 0.625)).toBe(false);
    expect(grid.overlapsSolid(0.625, 0.5, 0.625001)).toBe(true);
  });

  it('keeps the solid height threshold and world-edge collision behavior', () => {
    const grid = openGrid();
    const obstacle = grid.cellAt(1.5, 1.5);
    const height = grid.solid[obstacle] = 1.25;
    expect(grid.overlapsSolid(1.5, 1.5, 0.25, height - 0.001)).toBe(true);
    expect(grid.overlapsSolid(1.5, 1.5, 0.25, height)).toBe(false);
    expect(grid.overlapsSolid(1.75, 0, 0.3, 9)).toBe(true);
    expect(grid.overlapsSolid(1.75, 0, 0.3, 10)).toBe(false);
  });

  it('agrees with the position solver on degenerate inputs that still terminate', () => {
    const grid = openGrid();
    grid.solid[grid.cellAt(0.5, 0.5)] = 1;
    const out = { x: 0, z: 0, hit: false };
    for (const [x, z, r] of [[0.5, 0.5, 0], [0.5, 0.5, -0.125], [0.5, 0.5, NaN], [0.5, 0.5, -Infinity], [NaN, 0.5, 0.4], [0.5, NaN, 0.4]]) {
      for (const height of [undefined, NaN, Infinity, -Infinity]) {
        expect(grid.overlapsSolid(x, z, r, height)).toBe(grid.collide(x, z, r, out, height).hit);
      }
    }
  });

  it('matches the position solver around Tower gates, barricades and stairs', () => {
    const out = { x: 0, z: 0, hit: false };
    const radii = [0.4, 0.5, 0.6, 0.69];
    const heights = [0.05, 0.6, 1.25, 9];
    for (const floor of [-1, 1]) {
      const arena = buildTowerFloor(floor, 71);
      for (const openUpper of [false, true]) {
        setTowerStairAccess(arena, new Set(openUpper ? [floor - 1, floor, floor + 1] : [floor]));
        const points = [
          [STAIR.x, STAIR.entry], [-STAIR.x, STAIR.entry], [0, STAIR.landing],
          ...arena.thresholds.map(({ barricade: [x0, z0, x1, z1] }) => [(x0 + x1) / 2, (z0 + z1) / 2]),
          ...arena.doors.map(({ rect: [x0, z0, x1, z1] }) => [(x0 + x1) / 2, (z0 + z1) / 2]),
        ];
        for (const [x, z] of points) for (const dx of [-0.6, 0.1, 0.55]) for (const dz of [-0.55, 0.05, 0.7]) {
          for (let i = 0; i < radii.length; i++) {
            const args = [x + dx, z + dz, radii[i]] as const;
            expect(arena.grid.overlapsSolid(...args, heights[i])).toBe(arena.grid.collide(...args, out, heights[i]).hit);
          }
        }
      }
    }
  });
});
